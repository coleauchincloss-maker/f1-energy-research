"""Lap simulator with known answers.

A quasi-steady-state lap simulation on a 1 m distance grid. The car has a fixed
combustion-engine power plus an MGU-K that deploys while the battery holds
energy. When the battery empties on a straight, power drops by the MGU-K's
output: that is "clipping". The simulator records the true drag area, the true
power and where each straight's deployment ended, so the analysis engine can be
checked against answers that are known exactly.

Mirrored line for line in src/engine/sim.ts.
"""
import math

from .rng import Rng, round_half_up

G = 9.81

# A Monza-like layout, starting at the lap line partway down the main straight.
# Lengths in metres; corner speeds in km/h. Illustrative, not surveyed.
MONZA_SIM = {
    "name": "Monza (simulated)",
    "segments": [
        {"kind": "straight", "length": 500.0},
        {"kind": "corner", "length": 150.0, "name": "Rettifilo", "v_kmh": 85.0},
        {"kind": "straight", "length": 1000.0},
        {"kind": "corner", "length": 150.0, "name": "Roggia", "v_kmh": 125.0},
        {"kind": "straight", "length": 350.0},
        {"kind": "corner", "length": 120.0, "name": "Lesmo 1", "v_kmh": 185.0},
        {"kind": "straight", "length": 250.0},
        {"kind": "corner", "length": 100.0, "name": "Lesmo 2", "v_kmh": 170.0},
        {"kind": "straight", "length": 800.0},
        {"kind": "corner", "length": 350.0, "name": "Ascari", "v_kmh": 195.0},
        {"kind": "straight", "length": 950.0},
        {"kind": "corner", "length": 400.0, "name": "Parabolica", "v_kmh": 210.0},
        {"kind": "straight", "length": 700.0},
    ],
}

# Illustrative car presets. These are simulator inputs only, NOT regulation
# values; the analysis of real laps takes its parameters from src/config/regs.ts.
PRESETS = {
    2025: {
        "mass": 800.0, "cda": 1.05, "rho": 1.18, "cla": 3.0, "mu": 1.5, "mu_brake": 1.8,
        "p_ice_kw": 560.0, "p_k_kw": 120.0,
        "battery_start_mj": 4.0, "battery_max_mj": 4.0, "deploy_cap_mj": 7.5,
        "harvest_kw": 120.0, "harvest_part_kw": 0.0, "harvest_cap_mj": 2.0,
        "noise_kmh": 0.6, "seed": 7,
    },
    2026: {
        "mass": 770.0, "cda": 1.15, "rho": 1.18, "cla": 2.6, "mu": 1.5, "mu_brake": 1.8,
        "p_ice_kw": 400.0, "p_k_kw": 350.0,
        "battery_start_mj": 4.0, "battery_max_mj": 4.0, "deploy_cap_mj": 9.0,
        "harvest_kw": 350.0, "harvest_part_kw": 250.0, "harvest_cap_mj": 8.5,
        "noise_kmh": 0.6, "seed": 7,
    },
}


def corner_list(track):
    """Corner names with the lap-distance fraction where each corner starts."""
    total = 0.0
    for s in track["segments"]:
        total += s["length"]
    out = []
    d = 0.0
    for s in track["segments"]:
        if s["kind"] == "corner":
            out.append({"name": s["name"], "frac": d / total})
        d += s["length"]
    return out


def _grid(track):
    """Per-metre arrays: corner speed limit (m/s, inf on straights) and segment index."""
    vlim = []
    seg = []
    for k, s in enumerate(track["segments"]):
        n = int(s["length"])
        for _ in range(n):
            vlim.append(s["v_kmh"] / 3.6 if s["kind"] == "corner" else math.inf)
            seg.append(k)
    return vlim, seg


def _brake_decel(p, v):
    q = 0.5 * p["rho"] * v * v
    return (p["mu_brake"] * (p["mass"] * G + p["cla"] * q) + p["cda"] * q) / p["mass"]


def _brake_envelope(p, vlim):
    """Highest speed at each point from which the car can still make every corner ahead."""
    n = len(vlim)
    vb = list(vlim)
    # Two passes backwards so the envelope wraps across the lap line.
    for _ in range(2):
        for i in range(n - 1, -1, -1):
            nxt = vb[(i + 1) % n]
            if nxt == math.inf:
                continue
            reach = math.sqrt(nxt * nxt + 2.0 * _brake_decel(p, nxt) * 1.0)
            if reach < vb[i]:
                vb[i] = reach
    return vb


def _run_lap(p, vlim, vb, v0):
    """One forward pass. Returns per-node time, speed, state and battery traces."""
    n = len(vlim)
    m = p["mass"]
    p_ice = p["p_ice_kw"] * 1000.0
    p_k = p["p_k_kw"] * 1000.0
    e = p["battery_start_mj"] * 1e6
    e_max = p["battery_max_mj"] * 1e6
    deploy_left = p["deploy_cap_mj"] * 1e6
    harvest_left = p["harvest_cap_mj"] * 1e6
    t = [0.0] * (n + 1)
    v = [0.0] * (n + 1)
    state = [""] * n
    k_on = [False] * n
    v[0] = v0
    for i in range(n):
        vi = v[i]
        nxt = vb[(i + 1) % n]
        q = 0.5 * p["rho"] * vi * vi
        deploying = e > 0.0 and deploy_left > 0.0
        power = p_ice + (p_k if deploying else 0.0)
        f_trac = p["mu"] * (m * G + p["cla"] * q)
        f = min(power / vi, f_trac) - p["cda"] * q
        v2 = vi * vi + 2.0 * (f / m) * 1.0
        v_acc = math.sqrt(v2) if v2 > 0.0 else 0.0
        if v_acc <= nxt:
            vn = v_acc
            st = "full"
        elif nxt < vi - 1e-9:
            vn = nxt
            st = "brake"
        else:
            vn = nxt
            st = "part"
        dt = 2.0 / (vi + vn)
        if st == "full" and deploying:
            used = min(p_k * dt, e, deploy_left)
            e -= used
            deploy_left -= used
            k_on[i] = True
        elif st == "brake" or st == "part":
            rate = p["harvest_kw"] if st == "brake" else p["harvest_part_kw"]
            got = min(rate * 1000.0 * dt, harvest_left, e_max - e)
            if got > 0.0:
                e += got
                harvest_left -= got
        state[i] = st
        v[i + 1] = vn
        t[i + 1] = t[i] + dt
    return t, v, state, k_on


def simulate(params=None, track=None):
    """Simulate a flying lap and sample it the way OpenF1 car_data looks (~3.7 Hz)."""
    p = dict(PRESETS[2026] if params is None else params)
    track = MONZA_SIM if track is None else track
    vlim, seg = _grid(track)
    vb = _brake_envelope(p, vlim)
    # Warm-up lap fixes the speed at the lap line; the battery is reset after it.
    t, v, state, k_on = _run_lap(p, vlim, vb, 300.0 / 3.6)
    t, v, state, k_on = _run_lap(p, vlim, vb, v[len(v) - 1])
    n = len(vlim)
    lap_time = t[n]

    rng = Rng(int(p["seed"]))
    samples = {"t": [], "speed": [], "throttle": [], "brake": []}
    ts = rng.uniform(0.0, 0.27)
    j = 0
    while ts < lap_time:
        while t[j + 1] < ts:
            j += 1
        w = (ts - t[j]) / (t[j + 1] - t[j])
        vk = (v[j] + (v[j + 1] - v[j]) * w) * 3.6
        vk = round_half_up(vk + p["noise_kmh"] * rng.gauss())
        st = state[j]
        samples["t"].append(ts)
        samples["speed"].append(vk)
        samples["throttle"].append(100.0 if st == "full" else (25.0 if st == "part" else 0.0))
        samples["brake"].append(100.0 if st == "brake" else 0.0)
        ts += 0.27 + rng.uniform(-0.04, 0.04)

    # Truth for each full-throttle run: where it starts and ends, and where the
    # MGU-K stopped deploying (if it stopped during the run).
    truth = []
    i = 0
    while i < n:
        if state[i] != "full":
            i += 1
            continue
        a = i
        while i < n and state[i] == "full":
            i += 1
        b = i  # exclusive
        cut = None
        for k in range(a + 1, b):
            if k_on[k - 1] and not k_on[k]:
                cut = k
                break
        nxt_corner = None
        for kk in range(b, b + n):
            s = track["segments"][seg[kk % n]]
            if s["kind"] == "corner":
                nxt_corner = s["name"]
                break
        cut_kmh = v[cut] * 3.6 if cut is not None else None
        truth.append({
            "leads_into": nxt_corner,
            "t_start": t[a], "t_end": t[b],
            "d_start": float(a), "d_end": float(b),
            "k_cut_t": t[cut] if cut is not None else None,
            "k_cut_kmh": cut_kmh,
            "clipped": cut is not None and cut_kmh >= 180.0,
            "k_from_start": k_on[a],
        })

    return {
        "params": p,
        "track": track["name"],
        "corners": corner_list(track),
        "lap_time": lap_time,
        "lap_length": float(n),
        "samples": samples,
        "truth": {"cda": p["cda"], "p_full_kw": p["p_ice_kw"] + p["p_k_kw"],
                  "p_ice_kw": p["p_ice_kw"], "runs": truth},
    }
