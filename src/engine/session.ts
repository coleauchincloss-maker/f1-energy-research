// One drag area from several laps of the same session. Mirrors session_drag in ers_lab/engine.py.
//
// In 2026 almost every straight fades on any single lap, so one lap rarely
// has enough clean data to separate drag from power. Pooling every driver's
// fastest lap gives many more straights. Each straight still gets its own
// power line; the same two-pass exclusion and guards as a single lap apply,
// and the result is checked by fitting each lap's kept straights alone.

import { DEFAULTS } from './analyze';
import { fitPower, halves, type FitGroup } from './fit';
import type { AnalyzeParams, LapResult } from './types';

export interface SessionDrag {
  cda: number | null;
  laps: number;
  straights: number;
  samples: number;
  spread: number | null;
  reliable: boolean;
}

interface Group extends FitGroup {
  lap: number;
  t: number[];
}

function p<K extends keyof typeof DEFAULTS>(params: AnalyzeParams | undefined, key: K): (typeof DEFAULTS)[K] {
  const v = params?.[key];
  return (v === undefined || v === null ? DEFAULTS[key] : v) as (typeof DEFAULTS)[K];
}

export function sessionDrag(results: LapResult[], params?: AnalyzeParams): SessionDrag {
  const mass = Number(p(params, 'mass'));
  const rho = Number(p(params, 'rho'));
  const mguk = p(params, 'mguk_kw');
  let thrKw = p(params, 'clip_threshold_kw');
  if (thrKw === null) thrKw = mguk !== null ? 0.25 * mguk : 50.0;
  const minFit = Math.trunc(Number(p(params, 'min_fit_samples')));
  const groups: Group[] = [];
  results.forEach((r, li) => {
    const ser = r.series;
    for (const st of r.straights) {
      if (st.status !== 'used' || st.fit_idx.length < minFit) continue;
      const idx = st.fit_idx;
      const vs = idx.map((i) => ser.speed_smooth_kmh[i] / 3.6);
      groups.push({
        lap: li,
        idx,
        t: ser.t,
        x: vs.map((v) => 0.5 * rho * v * v * v),
        y: idx.map((i, k) => mass * ser.accel[i] * vs[k]),
      });
    }
  });
  const out: SessionDrag = { cda: null, laps: 0, straights: 0, samples: 0, spread: null, reliable: false };
  if (!groups.length) return out;
  let keep = groups.map((_, j) => j);
  for (let it = 0; it < 4; it++) {
    const f = fitPower(keep.map((j) => groups[j]));
    if (f === null) break;
    const nk: number[] = [];
    for (let j = 0; j < groups.length; j++) {
      const [early, late] = halves(groups[j], f.c, groups[j].t);
      if (late - early >= -0.5 * thrKw * 1000.0) nk.push(j);
    }
    if (nk.length === 0 || (nk.length === keep.length && nk.every((x, i) => x === keep[i]))) break;
    keep = nk;
  }
  const f = fitPower(keep.map((j) => groups[j]));
  const cda = f === null ? null : f.c;
  let nKeep = 0;
  const laps: number[] = [];
  for (const j of keep) {
    nKeep += groups[j].idx.length;
    if (!laps.includes(groups[j].lap)) laps.push(groups[j].lap);
  }
  // Cross-check: each lap's kept straights fitted alone (laps with 2+ kept straights).
  const perLap: number[] = [];
  for (const li of laps) {
    const gl = keep.map((j) => groups[j]).filter((g) => g.lap === li);
    if (gl.length < 2) continue;
    const fj = fitPower(gl);
    if (fj !== null) perLap.push(fj.c);
  }
  let spread: number | null = null;
  let reliable = cda !== null && keep.length >= 4 && nKeep >= 120;
  if (perLap.length >= 3) {
    perLap.sort((a, b) => a - b);
    const lo = perLap[Math.floor(perLap.length / 4)];
    const hi = perLap[Math.floor((3 * perLap.length) / 4)];
    if (lo > 0.0) {
      spread = hi / lo;
      if (spread > Number(p(params, 'max_drag_spread'))) reliable = false;
    } else reliable = false;
  } else reliable = false;
  if (cda !== null && (cda < 0.5 || cda > 2.0)) reliable = false;
  // Same check as a single lap: if the typical lap slowed at full throttle,
  // power wasn't steady and the pooled drag area absorbed the loss.
  const slows = results.map((r) => r.slowing.seconds).sort((a, b) => a - b);
  if (slows[Math.floor(slows.length / 2)] > Number(p(params, 'slow_unreliable_s'))) reliable = false;
  return { cda, laps: laps.length, straights: keep.length, samples: nKeep, spread, reliable };
}
