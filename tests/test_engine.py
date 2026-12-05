import pytest

from ers_lab.engine import analyze, smooth, derivative, fit_power, runs, summary, corner_after
from ers_lab.sim import simulate, PRESETS


def _run(year, seed=7):
    p = dict(PRESETS[year]); p["seed"] = seed
    sim = simulate(p)
    s = sim["samples"]
    res = analyze(s["t"], s["speed"], s["throttle"], s["brake"],
                  {"mass": p["mass"], "rho": p["rho"], "mguk_kw": p["p_k_kw"]}, sim["corners"])
    return sim, res


def test_smooth_and_derivative():
    assert smooth([0, 0, 3, 0, 0], 3) == [0, 1, 1, 1, 0]
    assert derivative([0, 1, 2], [0, 2, 4]) == [2, 2, 2]


def test_runs():
    assert runs([True, True, False, True]) == [[0, 1], [3, 3]]


def test_fit_power_recovers_exact_line():
    # y = P_j - c*x with c = 1.2 and two straights.
    g1 = {"x": [1.0, 2.0, 3.0], "y": [700 - 1.2 * 1, 700 - 1.2 * 2, 700 - 1.2 * 3]}
    g2 = {"x": [2.0, 4.0], "y": [500 - 1.2 * 2, 500 - 1.2 * 4]}
    c, p = fit_power([g1, g2])
    assert c == pytest.approx(1.2)
    assert p == pytest.approx([700, 500])


@pytest.mark.parametrize("seed", [7, 1, 2, 3])
def test_finds_known_drag_and_power(seed):
    for year in (2025, 2026):
        sim, res = _run(year, seed)
        assert res["cda"] == pytest.approx(sim["truth"]["cda"], rel=0.05)
        assert res["p_best_kw"] == pytest.approx(sim["truth"]["p_full_kw"], rel=0.05)


def test_2025_late_clip_into_parabolica():
    _, res = _run(2025)
    clipped = [s["corner"] for s in res["straights"] if s["clipping"]]
    assert clipped == ["Parabolica"]


def test_2026_clip_and_early_depletion():
    _, res = _run(2026)
    by = {s["corner"]: s for s in res["straights"] if s["status"] == "used"}
    assert by["Ascari"]["clipping"]
    assert not by["Roggia"]["clipping"]
    # Battery emptied at the very start of the straight: no fade, but flagged low.
    assert not by["Parabolica"]["clipping"] and by["Parabolica"]["low_power"]


def test_lap_line_straights_dropped():
    _, res = _run(2026)
    first, last = res["straights"][0], res["straights"][-1]
    assert first["status"] == "cut_by_lap_line" and last["status"] == "cut_by_lap_line"


def test_summary_sentence():
    _, res = _run(2026)
    text = summary(res, "SIM · Monza 2026 Q")
    assert text.startswith("SIM · Monza 2026 Q · clipping on 1 of 3 straights, worst −")
    assert text.endswith("kW into Ascari")


def test_corner_after_wraps():
    cs = [{"name": "A", "frac": 0.05}, {"name": "B", "frac": 0.5}]
    assert corner_after(0.45, cs) == "B"
    assert corner_after(0.99, cs) == "A"
    assert corner_after(0.2, cs) is None


def test_duplicate_timestamps_are_dropped():
    sim, _ = _run(2025)
    s = sim["samples"]
    t = list(s["t"]); t[50] = t[49]
    res = analyze(t, s["speed"], s["throttle"], s["brake"], {"mass": 800})
    assert len(res["series"]["t"]) == len(t) - 1


def test_corner_near_wraps():
    from ers_lab.engine import corner_near
    cs = [{"name": "A", "frac": 0.01}, {"name": "B", "frac": 0.5}]
    assert corner_near(0.99, cs) == "A"
    assert corner_near(0.47, cs) == "B"
    assert corner_near(0.3, cs) is None


def test_drag_fit_guard_flags_unreliable_when_everything_clips():
    # Empty battery that refills only a little: most straights fade, so too
    # little clean data is left for the drag fit.
    p = dict(PRESETS[2026]); p["battery_start_mj"] = 1.5; p["harvest_part_kw"] = 0.0; p["harvest_kw"] = 350.0
    sim = simulate(p)
    s = sim["samples"]
    res = analyze(s["t"], s["speed"], s["throttle"], s["brake"],
                  {"mass": p["mass"], "rho": p["rho"], "mguk_kw": p["p_k_kw"]}, sim["corners"])
    df = res["drag_fit"]
    assert df["source"] == "fit"
    # The fitted drag area is far off (power fades on every straight), and the
    # straights disagree, so it must not be presented as reliable.
    assert abs(res["cda"] - 1.15) > 0.2
    assert not df["reliable"]
    assert df["spread"] is not None and df["spread"] > 1.25


def test_clean_laps_are_reliable():
    for year in (2025, 2026):
        _, res = _run(year)
        assert res["drag_fit"]["reliable"]


def test_cda_override_skips_the_fit():
    sim, _ = _run(2026)
    s = sim["samples"]
    res = analyze(s["t"], s["speed"], s["throttle"], s["brake"], {"mass": 770, "mguk_kw": 350, "cda": 1.15}, sim["corners"])
    assert res["cda"] == 1.15
    assert res["drag_fit"] == {"source": "set", "straights": 0, "samples": 0, "spread": None, "reliable": True}
    assert not any(x["in_drag_fit"] for x in res["straights"])


def test_short_straights_are_left_out_of_the_headline():
    _, res = _run(2026)
    short = [s for s in res["straights"] if s["status"] == "used" and not s["confident"]]
    assert [s["corner"] for s in short] == ["Lesmo 1"]
    assert res["n_short"] == 1 and res["n_used"] == 3


def test_path_radius_of_a_circle():
    import math as m
    from ers_lab.engine import path_radius
    lt = [i * 0.1 for i in range(200)]
    R = 500.0
    lx = [R * m.cos(0.05 * x) for x in lt]
    ly = [R * m.sin(0.05 * x) for x in lt]
    r = path_radius([5.0, 10.0], lt, lx, ly)
    assert r[0] == pytest.approx(R, rel=1e-3)
    assert path_radius([5.0], lt, [float(x) for x in lt], [0.0] * len(lt))[0] == float("inf")


def test_slowing_at_full_throttle_needs_no_drag_area():
    p = dict(PRESETS[2026]); p.update({"p_ice_kw": 400.0, "battery_start_mj": 2.0})
    sim = simulate(p)
    s = sim["samples"]
    for cda in (None, 0.6, 2.0):  # the measure must not depend on the drag area
        res = analyze(s["t"], s["speed"], s["throttle"], s["brake"], {"mass": 770, "mguk_kw": 350, "cda": cda}, sim["corners"])
        ev = res["slowing"]["events"]
        assert [e["corner"] for e in ev] == ["Roggia"]
        assert 0 < ev[0]["kw"] < 350  # a lower bound on the 350 kW really lost
    clean = analyze(*(sim_samples := _run(2025)[0]["samples"]).values(), {"mass": 800})
    assert clean["slowing"]["seconds"] == 0


def test_curves_are_left_out_of_the_fit():
    sim, base = _run(2026)
    s = sim["samples"]
    radius = [300.0] * len(s["t"])  # every sample on a tight curve
    res = analyze(s["t"], s["speed"], s["throttle"], s["brake"], {"mass": 770, "mguk_kw": 350}, sim["corners"], radius)
    assert all(x["n_fit"] == 0 for x in res["straights"])
    assert res["slowing"]["seconds"] == 0


def test_session_drag_recovers_true_drag():
    from ers_lab.engine import session_drag
    results = []
    for seed in range(1, 6):
        p = dict(PRESETS[2025]); p["seed"] = seed
        sim = simulate(p)
        s = sim["samples"]
        results.append(analyze(s["t"], s["speed"], s["throttle"], s["brake"], {"mass": 800, "mguk_kw": 120}, sim["corners"]))
    sd = session_drag(results, {"mass": 800, "mguk_kw": 120})
    assert sd["reliable"] and sd["cda"] == pytest.approx(1.05, rel=0.05)


def test_slowing_marks_the_drag_fit_unreliable():
    # A car that visibly loses speed at full throttle didn't have steady power,
    # so its drag fit (which assumes steady power) must not be trusted.
    p = dict(PRESETS[2026]); p.update({"p_ice_kw": 400.0, "battery_start_mj": 2.0})
    sim = simulate(p)
    s = sim["samples"]
    res = analyze(s["t"], s["speed"], s["throttle"], s["brake"], {"mass": 770, "mguk_kw": 350}, sim["corners"])
    assert res["slowing"]["seconds"] > 1.0
    assert not res["drag_fit"]["reliable"]
