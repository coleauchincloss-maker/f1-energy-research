"""ERS Clipping Lab analysis engine.

From speed telemetry alone, estimate the car's drag area (C_dA) and the power on
each straight using the power balance

    P = m*a*v + 0.5*rho*C_dA*v^3

then test whether power fades late on each straight: the sign of the battery
running out ("clipping").

Written in plain Python loops on purpose: src/engine/*.ts repeats every
operation in the same order, so both give the same numbers.
"""
import math

G = 9.81

DEFAULTS = {
    "mass": 800.0,            # kg, car + driver + fuel (see src/config/regs.ts)
    "rho": 1.18,              # kg/m^3, air density
    "smooth_window": 5,       # samples, centred moving average (odd)
    "min_speed_kmh": 180.0,   # samples slower than this are not used in the fit
    "min_duration_s": 3.0,    # shortest full-throttle run that counts as a straight
    "full_throttle": 98.0,    # throttle % that counts as flat out
    "min_fit_samples": 6,     # fewer usable samples than this and the straight is skipped
    "cda": None,              # drag area (m^2); set it to skip the drag fit and fit power only
    "min_drag_straights": 2,  # fewer clean straights than this -> drag area marked unreliable
    "min_drag_samples": 40,   # fewer clean samples than this -> drag area marked unreliable
    "max_drag_spread": 1.25,  # straights' own drag areas differ by more than this ratio -> unreliable
    "spread_min_samples": 20, # straights with fewer samples are left out of that check
    "min_radius_m": 1500.0,   # with car positions: samples on a tighter curve are left out of the fit
    "slow_min_speed_kmh": 200.0,  # "slowing at full throttle": only above this speed
    "slow_accel": -0.3,       # ...and decelerating harder than this (m/s^2)
    "slow_min_s": 0.7,        # ...for at least this long
    "slow_unreliable_s": 1.0, # more slowing than this per lap: power wasn't steady, so the drag fit can't be trusted
    "min_confident_samples": 20,  # fewer usable samples -> verdict shown but left out of the headline
    "mguk_kw": None,          # MGU-K power for the season; sets the two defaults below
    "clip_threshold_kw": None,  # late-minus-early drop that counts as clipping (default 0.25 x MGU-K, else 50)
    "low_power_gap_kw": None,   # this far below the lap's best power gets a note (default 0.5 x MGU-K, else 100)
}


def _param(params, key):
    if params is not None and key in params and params[key] is not None:
        return params[key]
    return DEFAULTS[key]


def clean(t, speed, throttle, brake, radius=None):
    """Drop samples whose time does not move forward (OpenF1 has occasional repeats)."""
    ot, os_, oth, ob, orad = [], [], [], [], []
    last = -math.inf
    for i in range(len(t)):
        if t[i] > last:
            ot.append(float(t[i]))
            os_.append(float(speed[i]))
            oth.append(float(throttle[i]))
            ob.append(float(brake[i]))
            orad.append(float(radius[i]) if radius is not None else math.inf)
            last = t[i]
    return ot, os_, oth, ob, orad


def smooth(x, window):
    """Centred moving average; the window shrinks symmetrically near the ends."""
    n = len(x)
    h = window // 2
    out = [0.0] * n
    for i in range(n):
        k = min(h, i, n - 1 - i)
        s = 0.0
        for j in range(i - k, i + k + 1):
            s += x[j]
        out[i] = s / (2 * k + 1)
    return out


def derivative(t, x):
    """Central differences inside, one-sided at the ends."""
    n = len(x)
    out = [0.0] * n
    if n < 2:
        return out
    for i in range(n):
        if i == 0:
            out[i] = (x[1] - x[0]) / (t[1] - t[0])
        elif i == n - 1:
            out[i] = (x[n - 1] - x[n - 2]) / (t[n - 1] - t[n - 2])
        else:
            out[i] = (x[i + 1] - x[i - 1]) / (t[i + 1] - t[i - 1])
    return out


def distance(t, v):
    """Cumulative distance (m) by the trapezoid rule."""
    n = len(v)
    d = [0.0] * n
    for i in range(1, n):
        d[i] = d[i - 1] + 0.5 * (v[i] + v[i - 1]) * (t[i] - t[i - 1])
    return d


def runs(flags):
    """[start, end] index pairs (inclusive) of consecutive True values."""
    out = []
    i = 0
    n = len(flags)
    while i < n:
        if not flags[i]:
            i += 1
            continue
        a = i
        while i + 1 < n and flags[i + 1]:
            i += 1
        out.append([a, i])
        i += 1
    return out


def corner_after(frac, corners, max_gap=0.08):
    """Name of the first corner starting at or after `frac` (wrapping the lap line)."""
    best = None
    best_gap = math.inf
    for c in corners:
        gap = c["frac"] - frac
        if gap < -0.02:
            gap += 1.0
        if gap < best_gap:
            best_gap = gap
            best = c["name"]
    if best is not None and best_gap <= max_gap:
        return best
    return None


def corner_near(frac, corners, max_gap=0.04):
    """Name of the corner whose start is nearest to `frac` (wrapping), if within max_gap."""
    best = None
    best_gap = math.inf
    for c in corners:
        gap = abs(c["frac"] - frac)
        if gap > 0.5:
            gap = 1.0 - gap
        if gap < best_gap:
            best_gap = gap
            best = c["name"]
    if best is not None and best_gap <= max_gap:
        return best
    return None


def path_radius(t, loc_t, loc_x, loc_y, scale=1.0, half_window=1.0):
    """Turning radius (m) at each time in t, from car positions.

    Uses the circle through the positions half_window seconds before, at, and
    after each time (linear interpolation between position samples).
    scale converts position units to metres. Straight = inf.
    """
    n = len(loc_t)
    out = []

    def at(tt):
        if n == 0 or tt < loc_t[0] or tt > loc_t[n - 1]:
            return None
        lo = 0
        hi = n - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if loc_t[mid] <= tt:
                lo = mid
            else:
                hi = mid
        if loc_t[hi] == loc_t[lo]:
            w = 0.0
        else:
            w = (tt - loc_t[lo]) / (loc_t[hi] - loc_t[lo])
        return (loc_x[lo] + (loc_x[hi] - loc_x[lo]) * w, loc_y[lo] + (loc_y[hi] - loc_y[lo]) * w)

    for ti in t:
        a = at(ti - half_window)
        b = at(ti)
        c = at(ti + half_window)
        if a is None or b is None or c is None:
            out.append(math.inf)
            continue
        ab = math.hypot(b[0] - a[0], b[1] - a[1])
        bc = math.hypot(c[0] - b[0], c[1] - b[1])
        ca = math.hypot(a[0] - c[0], a[1] - c[1])
        area2 = abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
        if area2 <= 0.0:
            out.append(math.inf)
        else:
            out.append(scale * ab * bc * ca / (2.0 * area2))
    return out


def fit_power(groups):
    """Least squares with one power line per straight and one shared drag area.

    For sample i on straight j:  m*a_i*v_i = P_j - C_dA * (0.5*rho*v_i^3).
    Written y_i + c*x_i = P_j, removing each straight's own mean leaves a single
    slope, c = C_dA.  Returns (c, [P_j]) in watts, or (None, None).
    """
    sxx = 0.0
    sxy = 0.0
    means = []
    for g in groups:
        n = len(g["x"])
        mx = 0.0
        my = 0.0
        for k in range(n):
            mx += g["x"][k]
            my += g["y"][k]
        mx /= n
        my /= n
        means.append((mx, my))
        for k in range(n):
            dx = g["x"][k] - mx
            sxx += dx * dx
            sxy += dx * (g["y"][k] - my)
    if sxx <= 0.0:
        return None, None
    c = -sxy / sxx
    powers = []
    for (mx, my) in means:
        powers.append(my + c * mx)
    return c, powers


def _halves(g, c, t):
    """Mean power (W) over the first and second half (by time) of a straight's fit samples."""
    idx = g["idx"]
    t_mid = 0.5 * (t[idx[0]] + t[idx[len(idx) - 1]])
    se = 0.0
    ne = 0
    sl = 0.0
    nl = 0
    for k in range(len(idx)):
        pk = g["y"][k] + c * g["x"][k]
        if t[idx[k]] < t_mid:
            se += pk
            ne += 1
        else:
            sl += pk
            nl += 1
    return se / ne, sl / nl


def session_drag(results, params=None):
    """One drag area from several laps of the same session (e.g. every driver's best).

    In 2026 almost every straight fades on any single lap, so one lap rarely
    has enough clean data to separate drag from power. Pooling every driver's
    fastest lap gives many more straights. Each straight still gets its own
    power line; the same two-pass exclusion and guards as a single lap apply,
    and the result is checked by fitting each lap's kept straights alone.

    results: analyze() outputs (each carries series and straights[].fit_idx).
    Returns {"cda", "laps", "straights", "samples", "spread", "reliable"}.
    """
    mass = float(_param(params, "mass"))
    rho = float(_param(params, "rho"))
    mguk = _param(params, "mguk_kw")
    thr_kw = _param(params, "clip_threshold_kw")
    if thr_kw is None:
        thr_kw = 0.25 * mguk if mguk is not None else 50.0
    thr_kw = float(thr_kw)
    groups = []
    for li, r in enumerate(results):
        ser = r["series"]
        for st in r["straights"]:
            if st["status"] != "used" or len(st["fit_idx"]) < int(_param(params, "min_fit_samples")):
                continue
            idx = st["fit_idx"]
            vs = [ser["speed_smooth_kmh"][i] / 3.6 for i in idx]
            groups.append({
                "lap": li,
                "idx": idx,
                "t": ser["t"],
                "x": [0.5 * rho * v * v * v for v in vs],
                "y": [mass * ser["accel"][i] * vs[k] for k, i in enumerate(idx)],
            })
    out = {"cda": None, "laps": 0, "straights": 0, "samples": 0, "spread": None, "reliable": False}
    if not groups:
        return out
    keep = list(range(len(groups)))
    for _ in range(4):
        c, _p = fit_power([groups[j] for j in keep])
        if c is None:
            break
        nk = []
        for j in range(len(groups)):
            early, late = _halves(groups[j], c, groups[j]["t"])
            if late - early >= -0.5 * thr_kw * 1000.0:
                nk.append(j)
        if len(nk) == 0 or nk == keep:
            break
        keep = nk
    cda, _p = fit_power([groups[j] for j in keep])
    n_keep = 0
    laps = []
    for j in keep:
        n_keep += len(groups[j]["idx"])
        if groups[j]["lap"] not in laps:
            laps.append(groups[j]["lap"])
    # Cross-check: each lap's kept straights fitted alone (laps with 2+ kept straights).
    per_lap = []
    for li in laps:
        gl = [groups[j] for j in keep if groups[j]["lap"] == li]
        if len(gl) < 2:
            continue
        cj, _pj = fit_power(gl)
        if cj is not None:
            per_lap.append(cj)
    spread = None
    reliable = cda is not None and len(keep) >= 4 and n_keep >= 120
    if len(per_lap) >= 3:
        per_lap.sort()
        lo = per_lap[len(per_lap) // 4]
        hi = per_lap[(3 * len(per_lap)) // 4]
        if lo > 0.0:
            spread = hi / lo
            if spread > float(_param(params, "max_drag_spread")):
                reliable = False
        else:
            reliable = False
    else:
        reliable = False
    if cda is not None and (cda < 0.5 or cda > 2.0):
        reliable = False
    # Same check as a single lap: if the typical lap slowed at full throttle,
    # power wasn't steady and the pooled drag area absorbed the loss.
    slows = sorted(r["slowing"]["seconds"] for r in results)
    if slows[len(slows) // 2] > float(_param(params, "slow_unreliable_s")):
        reliable = False
    out.update({"cda": cda, "laps": len(laps), "straights": len(keep), "samples": n_keep,
                "spread": spread, "reliable": reliable})
    return out


def analyze(t, speed, throttle, brake, params=None, corners=None, radius=None):
    """Analyse one lap.

    t: seconds from the lap start; speed: km/h; throttle: %; brake: 0/100 or 0/1.
    corners: optional [{"name", "frac"}] where frac is the lap-distance fraction
    at which each corner starts.
    radius: optional turning radius (m) at each sample, from car positions
    (see path_radius); samples in tighter curves than min_radius_m are left
    out of the fit, because cornering costs power the model doesn't include.
    Returns plain dicts/lists of floats.
    """
    corners = corners or []
    mass = float(_param(params, "mass"))
    rho = float(_param(params, "rho"))
    window = int(_param(params, "smooth_window"))
    if window < 1:
        window = 1
    if window % 2 == 0:
        window += 1
    vmin = float(_param(params, "min_speed_kmh"))
    min_dur = float(_param(params, "min_duration_s"))
    full = float(_param(params, "full_throttle"))
    min_fit = int(_param(params, "min_fit_samples"))
    min_drag_straights = int(_param(params, "min_drag_straights"))
    min_drag_samples = int(_param(params, "min_drag_samples"))
    max_spread = float(_param(params, "max_drag_spread"))
    spread_min_samples = int(_param(params, "spread_min_samples"))
    min_conf = int(_param(params, "min_confident_samples"))
    min_radius = float(_param(params, "min_radius_m"))
    slow_v = float(_param(params, "slow_min_speed_kmh"))
    slow_a = float(_param(params, "slow_accel"))
    slow_s = float(_param(params, "slow_min_s"))
    mguk = _param(params, "mguk_kw")
    thr_kw = _param(params, "clip_threshold_kw")
    if thr_kw is None:
        thr_kw = 0.25 * mguk if mguk is not None else 50.0
    thr_kw = float(thr_kw)
    gap_kw = _param(params, "low_power_gap_kw")
    if gap_kw is None:
        gap_kw = 0.5 * mguk if mguk is not None else 100.0
    gap_kw = float(gap_kw)

    t, speed, throttle, brake, rad = clean(t, speed, throttle, brake, radius)
    n = len(t)
    if n < 10:
        raise ValueError("Not enough telemetry samples to analyse this lap.")

    v = [s / 3.6 for s in speed]
    vs = smooth(v, window)
    a = derivative(t, vs)
    d = distance(t, v)
    lap_len = d[n - 1]
    trim = window // 2 + 1  # samples at each end of a run touched by smoothing/derivative

    flat = [throttle[i] >= full and brake[i] < 1.0 for i in range(n)]
    straights = []
    groups = []
    for (s0, s1) in runs(flat):
        dur = t[s1] - t[s0]
        if dur < min_dur:
            continue
        idx = len(straights) + 1
        length = d[s1] - d[s0]
        v_max = 0.0
        for i in range(s0, s1 + 1):
            if speed[i] > v_max:
                v_max = speed[i]
        name = corner_after(d[s1] / lap_len, corners)
        st = {
            "index": idx,
            "name": name if name is not None else "Straight %d · %.1f km" % (idx, length / 1000.0),
            "corner": name,
            "i_start": s0, "i_end": s1,
            "t_start": t[s0], "t_end": t[s1],
            "d_start": d[s0], "d_end": d[s1],
            "length_m": length,
            "entry_kmh": speed[s0], "max_kmh": v_max,
            "status": "used",
            "n_fit": 0,
            "power_kw": None, "early_kw": None, "late_kw": None, "delta_kw": None,
            "clipping": False, "low_power": False, "in_drag_fit": False, "confident": False,
            "fit_idx": [],
        }
        if s0 == 0 or s1 == n - 1:
            st["status"] = "cut_by_lap_line"
            straights.append(st)
            continue
        fit_idx = []
        for i in range(s0 + trim, s1 - trim + 1):
            if vs[i] * 3.6 >= vmin and rad[i] >= min_radius:
                fit_idx.append(i)
        st["n_fit"] = len(fit_idx)
        st["fit_idx"] = fit_idx
        if len(fit_idx) < min_fit:
            st["status"] = "too_few_fast_samples"
            straights.append(st)
            continue
        x = [0.5 * rho * vs[i] * vs[i] * vs[i] for i in fit_idx]
        y = [mass * a[i] * vs[i] for i in fit_idx]
        groups.append({"x": x, "y": y, "idx": fit_idx, "st": st})
        straights.append(st)

    # Drag fit, two passes. A straight that clips loses power late, which the
    # fit would otherwise read as extra drag. So: fit on every straight, test
    # each for a late fade, refit leaving out straights fading by more than
    # half the threshold, and repeat until the set stops changing (max 4).
    #
    # Guard: if that leaves too little clean data (fewer than 2 straights or
    # 40 samples), fit on all straights instead and mark the drag area
    # unreliable. It is also marked unreliable outside 0.5-2.0 m^2.
    # A drag area given in params ("cda") skips the fit altogether.
    cda_fixed = _param(params, "cda")
    keep = list(range(len(groups)))
    cda = None
    drag = {"source": "fit", "straights": 0, "samples": 0, "spread": None, "reliable": False}
    if cda_fixed is not None:
        cda = float(cda_fixed)
        drag = {"source": "set", "straights": 0, "samples": 0, "spread": None, "reliable": True}
    elif groups:
        for _ in range(4):
            c, _p = fit_power([groups[j] for j in keep])
            if c is None:
                break
            nk = []
            for j in range(len(groups)):
                early, late = _halves(groups[j], c, t)
                if late - early >= -0.5 * thr_kw * 1000.0:
                    nk.append(j)
            if len(nk) == 0 or nk == keep:
                break
            keep = nk
        reliable = True
        n_keep = 0
        for j in keep:
            n_keep += len(groups[j]["idx"])
        if len(keep) < min_drag_straights or n_keep < min_drag_samples:
            keep = list(range(len(groups)))
            reliable = False
        cda, _p = fit_power([groups[j] for j in keep])
        n_keep = 0
        for j in keep:
            n_keep += len(groups[j]["idx"])
        if cda is not None and (cda < 0.5 or cda > 2.0):
            reliable = False
        # Consistency: each kept straight (with enough samples) fitted on its
        # own should give about the same drag area. A wide spread means the
        # power was changing within the straights (energy-limited), which the
        # model can't separate from drag.
        lo = math.inf
        hi = -math.inf
        n_check = 0
        for j in keep:
            if len(groups[j]["idx"]) < spread_min_samples:
                continue
            cj, _pj = fit_power([groups[j]])
            if cj is None:
                continue
            n_check += 1
            if cj < lo:
                lo = cj
            if cj > hi:
                hi = cj
        spread = None
        if n_check < 2:
            reliable = False  # nothing to cross-check against
        else:
            if lo <= 0.0:
                reliable = False
            else:
                spread = hi / lo
                if spread > max_spread:
                    reliable = False
        drag = {"source": "fit", "straights": len(keep), "samples": n_keep,
                "spread": spread, "reliable": reliable and cda is not None}

    p_series = [None] * n
    used = []
    if cda is not None:
        for j, g in enumerate(groups):
            st = g["st"]
            idx = g["idx"]
            total = 0.0
            for k in range(len(idx)):
                pk = g["y"][k] + cda * g["x"][k]
                p_series[idx[k]] = pk / 1000.0
                total += pk
            early, late = _halves(g, cda, t)
            st["power_kw"] = total / len(idx) / 1000.0
            st["early_kw"] = early / 1000.0
            st["late_kw"] = late / 1000.0
            st["delta_kw"] = st["late_kw"] - st["early_kw"]
            st["clipping"] = st["delta_kw"] < -thr_kw
            st["in_drag_fit"] = drag["source"] == "fit" and j in keep
            used.append(st)
    else:
        for g in groups:
            g["st"]["status"] = "fit_failed"

    # Confidence: a straight with few usable samples (short, or flat-out
    # through curves) gives a noisy verdict. It keeps its verdict in the
    # table but is left out of the headline counts, best power and worst.
    confident = []
    for st in used:
        st["confident"] = st["n_fit"] >= min_conf
        if st["confident"]:
            confident.append(st)

    p_best = None
    for st in confident:
        if p_best is None or st["power_kw"] > p_best:
            p_best = st["power_kw"]
    for st in used:
        st["low_power"] = (not st["clipping"]) and p_best is not None and st["power_kw"] < p_best - gap_kw

    worst = None
    n_clip = 0
    for st in confident:
        if st["clipping"]:
            n_clip += 1
            if worst is None or st["delta_kw"] < worst["delta_kw"]:
                worst = {"name": st["name"], "corner": st["corner"], "delta_kw": st["delta_kw"]}

    # Slowing at full throttle on a straight. A car at a steady power level
    # accelerates toward its top speed; it can only slow down with the pedal
    # flat if its power has dropped. So this needs no drag area at all.
    # -m*a*v during the event is a lower bound on the missing power.
    slow_flag = []
    for i in range(n):
        slow_flag.append(throttle[i] >= full and brake[i] < 1.0 and vs[i] * 3.6 >= slow_v
                         and rad[i] >= min_radius and a[i] < slow_a)
    slow_events = []
    slow_total = 0.0
    for (e0, e1) in runs(slow_flag):
        if t[e1] - t[e0] < slow_s:
            continue
        kw = 0.0
        for i in range(e0, e1 + 1):
            kw += -mass * a[i] * vs[i]
        kw = kw / (e1 - e0 + 1) / 1000.0
        name = corner_after(d[e1] / lap_len, corners)
        slow_events.append({
            "t_start": t[e0], "t_end": t[e1], "d_start": d[e0], "d_end": d[e1],
            "duration_s": t[e1] - t[e0],
            "from_kmh": vs[e0] * 3.6, "to_kmh": vs[e1] * 3.6,
            "kw": kw,
            "name": name if name is not None else "%.1f km" % (d[e0] / 1000.0),
            "corner": name,
        })
        slow_total += t[e1] - t[e0]

    # The drag fit assumes steady power on each straight. Slowing at full
    # throttle proves power dropped, and a gradual drop looks just like extra
    # drag, so too much of it means the fitted drag area can't be trusted.
    if drag["source"] == "fit" and slow_total > float(_param(params, "slow_unreliable_s")):
        drag["reliable"] = False

    braking = []
    for (b0, b1) in runs([brake[i] >= 1.0 for i in range(n)]):
        end = b1
        while end + 1 < n and throttle[end + 1] < full:
            end += 1
        vlow = speed[b0]
        for i in range(b0, end + 1):
            if speed[i] < vlow:
                vlow = speed[i]
        peak = 0.0
        for i in range(b0, b1 + 1):
            if -a[i] > peak:
                peak = -a[i]
        name = corner_near(d[b0] / lap_len, corners)
        braking.append({
            "index": len(braking) + 1,
            "name": name if name is not None else "Braking %d · %.1f km" % (len(braking) + 1, d[b0] / 1000.0),
            "corner": name,
            "t_start": t[b0], "d_start": d[b0],
            "entry_kmh": speed[b0], "min_kmh": vlow,
            "peak_decel_g": peak / G,
            "distance_m": d[b1] - d[b0],
            "duration_s": t[b1] - t[b0],
        })

    return {
        "params": {"mass": mass, "rho": rho, "smooth_window": window, "min_speed_kmh": vmin,
                   "min_duration_s": min_dur, "full_throttle": full, "min_fit_samples": min_fit,
                   "clip_threshold_kw": thr_kw, "low_power_gap_kw": gap_kw},
        "cda": cda,
        "drag_fit": drag,
        "p_best_kw": p_best,
        "n_straights": len(straights),
        "n_used": len(confident),
        "n_short": len(used) - len(confident),
        "n_clipping": n_clip,
        "worst": worst,
        "lap_length_m": lap_len,
        "lap_time_s": t[n - 1] - t[0],
        "straights": straights,
        "braking": braking,
        "slowing": {"seconds": slow_total, "events": slow_events},
        "series": {
            "t": t, "d": d, "speed_kmh": speed,
            "speed_smooth_kmh": [x * 3.6 for x in vs],
            "accel": a, "power_kw": p_series,
        },
    }


def summary(result, label=""):
    """One-sentence answer, e.g. 'VER · Monza 2026 Q · clipping on 3 of 4 straights, worst −180 kW into Rettifilo'."""
    head = (label + " · ") if label else ""
    if result["n_used"] == 0:
        return head + "no straight long and fast enough to test"
    if result["n_clipping"] == 0:
        return head + "no clipping on any of %d straights" % result["n_used"]
    w = result["worst"]
    where = (" into " + w["corner"]) if w["corner"] else (" on " + w["name"])
    return head + "clipping on %d of %d straights, worst −%d kW%s" % (
        result["n_clipping"], result["n_used"], int(math.floor(-w["delta_kw"] + 0.5)), where)
