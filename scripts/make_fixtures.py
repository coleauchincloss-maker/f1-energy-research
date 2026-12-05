"""Write golden fixtures for the TypeScript parity tests.

Runs the Python simulator and engine on the 2025 and 2026 presets (seed 7) and
saves inputs plus outputs to fixtures/. Run from the repo root:

    python scripts/make_fixtures.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from ers_lab.engine import analyze, session_drag, summary  # noqa: E402
from ers_lab.sim import PRESETS, simulate  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), "..", "fixtures")


def main():
    os.makedirs(OUT, exist_ok=True)
    cases = [(2025, "sim_2025_seed7", {}), (2026, "sim_2026_seed7", {}),
             # Battery nearly empty: exercises the drag-fit guard (fallback to all straights).
             (2026, "sim_2026_lowbattery_seed7", {"battery_start_mj": 1.5, "harvest_part_kw": 0.0})]
    for year, name, tweak in cases:
        p = dict(PRESETS[year])
        p["seed"] = 7
        p.update(tweak)
        sim = simulate(p)
        s = sim["samples"]
        params = {"mass": p["mass"], "rho": p["rho"], "mguk_kw": p["p_k_kw"]}
        res = analyze(s["t"], s["speed"], s["throttle"], s["brake"], params, sim["corners"])
        doc = {
            "generated_by": "scripts/make_fixtures.py",
            "year": year,
            "sim_params": p,
            "sim": sim,
            "analyze_params": params,
            "result": res,
            "summary": summary(res, "SIM · Monza %d Q" % year),
        }
        path = os.path.join(OUT, name + ".json")
        with open(path, "w") as f:
            json.dump(doc, f, indent=1, allow_nan=False)
        print("wrote", path, "-", doc["summary"])

    # Car slowing at full throttle after its battery runs out, plus a synthetic
    # curved section (radius 900 m for 3 s) to exercise the curve filter.
    p = dict(PRESETS[2026])
    p.update({"seed": 7, "p_ice_kw": 400.0, "battery_start_mj": 2.0})
    sim = simulate(p)
    s = sim["samples"]
    s["radius"] = [900.0 if 30.0 <= ti <= 33.0 else 1e9 for ti in s["t"]]
    params = {"mass": p["mass"], "rho": p["rho"], "mguk_kw": p["p_k_kw"]}
    res = analyze(s["t"], s["speed"], s["throttle"], s["brake"], params, sim["corners"], s["radius"])
    path = os.path.join(OUT, "sim_2026_slowing_seed7.json")
    with open(path, "w") as f:
        json.dump({"generated_by": "scripts/make_fixtures.py", "sim_params": p, "samples": s, "corners": sim["corners"],
                   "analyze_params": params, "result": res}, f, indent=1, allow_nan=False)
    print("wrote", path, "- slowing %.2f s" % res["slowing"]["seconds"])

    # One drag area from five laps (seeds 1-5) of a 2025-style car.
    laps = []
    results = []
    for seed in range(1, 6):
        p = dict(PRESETS[2025])
        p["seed"] = seed
        sim = simulate(p)
        s = sim["samples"]
        params = {"mass": p["mass"], "rho": p["rho"], "mguk_kw": p["p_k_kw"]}
        laps.append({"samples": s, "corners": sim["corners"]})
        results.append(analyze(s["t"], s["speed"], s["throttle"], s["brake"], params, sim["corners"]))
    sd = session_drag(results, params)
    path = os.path.join(OUT, "session_2025_seeds1to5.json")
    with open(path, "w") as f:
        json.dump({"generated_by": "scripts/make_fixtures.py", "analyze_params": params, "laps": laps, "session_drag": sd},
                  f, indent=1, allow_nan=False)
    print("wrote", path, "- session drag", sd)


if __name__ == "__main__":
    main()
