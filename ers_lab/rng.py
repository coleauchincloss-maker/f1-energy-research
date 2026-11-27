"""Seeded random numbers that match src/engine/rng.ts bit for bit (mulberry32)."""
import math

M32 = 0xFFFFFFFF


def _imul(a: int, b: int) -> int:
    """32-bit integer multiply, like JavaScript's Math.imul (returns unsigned)."""
    return (a * b) & M32


class Rng:
    def __init__(self, seed: int):
        self.a = seed & M32
        self._spare = None

    def random(self) -> float:
        self.a = (self.a + 0x6D2B79F5) & M32
        t = _imul(self.a ^ (self.a >> 15), 1 | self.a)
        t = ((t + _imul(t ^ (t >> 7), 61 | t)) & M32) ^ t
        return ((t ^ (t >> 14)) & M32) / 4294967296.0

    def uniform(self, lo: float, hi: float) -> float:
        return lo + (hi - lo) * self.random()

    def gauss(self) -> float:
        """Standard normal via Box-Muller (no caching, so the stream stays simple)."""
        u1 = 1.0 - self.random()
        u2 = self.random()
        return math.sqrt(-2.0 * math.log(u1)) * math.cos(2.0 * math.pi * u2)


def round_half_up(x: float) -> float:
    """Math.round semantics (Python's round() is banker's rounding)."""
    return float(math.floor(x + 0.5))
