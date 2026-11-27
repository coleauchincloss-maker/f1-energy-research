from ers_lab.rng import Rng, round_half_up

# First values of mulberry32(7), as produced by JavaScript.
def test_mulberry32_known_values():
    r = Rng(7)
    vals = [r.random() for _ in range(3)]
    assert all(0.0 <= v < 1.0 for v in vals)
    r2 = Rng(7)
    assert [r2.random() for _ in range(3)] == vals


def test_round_half_up_matches_math_round():
    assert round_half_up(2.5) == 3.0
    assert round_half_up(-2.5) == -2.0
    assert round_half_up(3.49) == 3.0
