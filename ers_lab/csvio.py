"""Read lap telemetry from CSV. Mirrors src/lib/csv.ts.

Accepts a header row with a time column (`t`, `time`, or `date` as ISO-8601)
plus `speed`, `throttle` and `brake`. OpenF1's own CSV export (car_data with
csv=true) works as-is. Times from `date` become seconds since the first row.
"""
import csv
import io
import re

_ISO = re.compile(r"^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$")


def parse_iso_us(s):
    """ISO-8601 to integer microseconds since the Unix epoch (exact, no float rounding)."""
    import calendar
    m = _ISO.match(s.strip())
    if not m:
        raise ValueError("Unrecognised date: %r" % s)
    y, mo, d, h, mi, se, frac, tz = m.groups()
    us = calendar.timegm((int(y), int(mo), int(d), int(h), int(mi), int(se), 0, 0, 0)) * 1000000
    if frac:
        us += int((frac + "000000")[:6])
    if tz and tz != "Z":
        sign = 1 if tz[0] == "+" else -1
        tz = tz[1:].replace(":", "")
        us -= sign * (int(tz[:2]) * 3600 + int(tz[2:]) * 60) * 1000000
    return us


def read_lap_csv(text):
    rows = list(csv.reader(io.StringIO(text.lstrip("﻿"))))
    rows = [r for r in rows if any(c.strip() for c in r)]
    if not rows:
        raise ValueError("The file is empty.")
    head = [h.strip().lower() for h in rows[0]]

    def col(*names):
        for nm in names:
            if nm in head:
                return head.index(nm)
        return None

    ti = col("t", "time", "time_s")
    di = col("date")
    si = col("speed", "speed_kmh")
    thi = col("throttle")
    bi = col("brake")
    if si is None or (ti is None and di is None):
        raise ValueError("Need a time column (t, time or date) and a speed column.")
    out = {"t": [], "speed": [], "throttle": [], "brake": []}
    t0 = None
    for r in rows[1:]:
        if ti is not None:
            tv = float(r[ti])
        else:
            us = parse_iso_us(r[di])
            if t0 is None:
                t0 = us
            tv = (us - t0) / 1e6
        out["t"].append(tv)
        out["speed"].append(float(r[si]))
        out["throttle"].append(float(r[thi]) if thi is not None and r[thi].strip() else 100.0)
        b = r[bi].strip().lower() if bi is not None else "0"
        out["brake"].append(100.0 if b in ("true", "1", "100") or (b not in ("false", "") and float(b) >= 1.0) else 0.0)
    return out
