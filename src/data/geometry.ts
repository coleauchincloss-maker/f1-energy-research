// Turning radius at each telemetry sample, from OpenF1 car positions.
// Position units aren't documented, so they're calibrated per lap: the
// distance from integrating speed divided by the length of the position path.

import { distance, pathRadius } from '../engine/signal';

export function lapRadius(t: number[], speedKmh: number[], loc: { t: number[]; x: number[]; y: number[] }): number[] | undefined {
  const n = loc.t.length;
  if (n < 20 || t.length < 10) return undefined;
  let path = 0;
  for (let i = 1; i < n; i++) path += Math.hypot(loc.x[i] - loc.x[i - 1], loc.y[i] - loc.y[i - 1]);
  if (!(path > 0)) return undefined;
  const d = distance(t, speedKmh.map((s) => s / 3.6));
  return pathRadius(t, loc.t, loc.x, loc.y, d[d.length - 1] / path);
}
