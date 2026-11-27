// Signal helpers. Mirrors the matching functions in ers_lab/engine.py.

import type { LapSamples } from './types';

/** Drop samples whose time does not move forward (OpenF1 has occasional repeats). */
export function clean(s: LapSamples): LapSamples {
  const out: LapSamples = { t: [], speed: [], throttle: [], brake: [] };
  let last = -Infinity;
  for (let i = 0; i < s.t.length; i++) {
    if (s.t[i] > last) {
      out.t.push(s.t[i]);
      out.speed.push(s.speed[i]);
      out.throttle.push(s.throttle[i]);
      out.brake.push(s.brake[i]);
      last = s.t[i];
    }
  }
  return out;
}

/** Centred moving average; the window shrinks symmetrically near the ends. */
export function smooth(x: number[], window: number): number[] {
  const n = x.length;
  const h = Math.floor(window / 2);
  const out = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const k = Math.min(h, i, n - 1 - i);
    let s = 0.0;
    for (let j = i - k; j < i + k + 1; j++) s += x[j];
    out[i] = s / (2 * k + 1);
  }
  return out;
}

/** Central differences inside, one-sided at the ends. */
export function derivative(t: number[], x: number[]): number[] {
  const n = x.length;
  const out = new Array<number>(n).fill(0);
  if (n < 2) return out;
  for (let i = 0; i < n; i++) {
    if (i === 0) out[i] = (x[1] - x[0]) / (t[1] - t[0]);
    else if (i === n - 1) out[i] = (x[n - 1] - x[n - 2]) / (t[n - 1] - t[n - 2]);
    else out[i] = (x[i + 1] - x[i - 1]) / (t[i + 1] - t[i - 1]);
  }
  return out;
}

/** Cumulative distance (m) by the trapezoid rule. */
export function distance(t: number[], v: number[]): number[] {
  const n = v.length;
  const d = new Array<number>(n).fill(0);
  for (let i = 1; i < n; i++) d[i] = d[i - 1] + 0.5 * (v[i] + v[i - 1]) * (t[i] - t[i - 1]);
  return d;
}

/** [start, end] index pairs (inclusive) of consecutive true values. */
export function runs(flags: boolean[]): [number, number][] {
  const out: [number, number][] = [];
  const n = flags.length;
  let i = 0;
  while (i < n) {
    if (!flags[i]) {
      i += 1;
      continue;
    }
    const a = i;
    while (i + 1 < n && flags[i + 1]) i += 1;
    out.push([a, i]);
    i += 1;
  }
  return out;
}
