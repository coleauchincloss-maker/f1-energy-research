// Lap analysis. Line-for-line port of analyze() in ers_lab/engine.py.
//
// From speed telemetry alone, estimate the car's drag area (C_dA) and the power
// on each straight using  P = m·a·v + ½·ρ·C_dA·v³,  then test whether power
// fades late on each straight: the sign of the battery running out.

import { clean, derivative, distance, runs, smooth } from './signal';
import { fitPower, halves, type FitGroup } from './fit';
import type { AnalyzeParams, BrakingZone, Corner, LapResult, LapSamples, SlowEvent, Straight } from './types';

export const G = 9.81;

export const DEFAULTS = {
  mass: 800.0,
  rho: 1.18,
  smooth_window: 5,
  min_speed_kmh: 180.0,
  min_duration_s: 3.0,
  full_throttle: 98.0,
  min_fit_samples: 6,
  cda: null as number | null,
  min_drag_straights: 2,
  min_drag_samples: 40,
  max_drag_spread: 1.25,
  spread_min_samples: 20,
  min_confident_samples: 20,
  min_radius_m: 1500.0,
  slow_min_speed_kmh: 200.0,
  slow_accel: -0.3,
  slow_min_s: 0.7,
  slow_unreliable_s: 1.0,
  mguk_kw: null as number | null,
  clip_threshold_kw: null as number | null,
  low_power_gap_kw: null as number | null,
};

function param<K extends keyof typeof DEFAULTS>(p: AnalyzeParams | undefined, key: K): (typeof DEFAULTS)[K] {
  const v = p?.[key];
  return (v === undefined || v === null ? DEFAULTS[key] : v) as (typeof DEFAULTS)[K];
}

/** Name of the first corner starting at or after `frac` (wrapping the lap line). */
export function cornerAfter(frac: number, corners: Corner[], maxGap = 0.08): string | null {
  let best: string | null = null;
  let bestGap = Infinity;
  for (const c of corners) {
    let gap = c.frac - frac;
    if (gap < -0.02) gap += 1.0;
    if (gap < bestGap) {
      bestGap = gap;
      best = c.name;
    }
  }
  if (best !== null && bestGap <= maxGap) return best;
  return null;
}

/** Name of the corner whose start is nearest to `frac` (wrapping), if within maxGap. */
export function cornerNear(frac: number, corners: Corner[], maxGap = 0.04): string | null {
  let best: string | null = null;
  let bestGap = Infinity;
  for (const c of corners) {
    let gap = Math.abs(c.frac - frac);
    if (gap > 0.5) gap = 1.0 - gap;
    if (gap < bestGap) {
      bestGap = gap;
      best = c.name;
    }
  }
  if (best !== null && bestGap <= maxGap) return best;
  return null;
}

interface Group extends FitGroup {
  st: Straight;
}

export function analyze(samples: LapSamples, params?: AnalyzeParams, corners: Corner[] = []): LapResult {
  const mass = Number(param(params, 'mass'));
  const rho = Number(param(params, 'rho'));
  let window = Math.trunc(Number(param(params, 'smooth_window')));
  if (window < 1) window = 1;
  if (window % 2 === 0) window += 1;
  const vmin = Number(param(params, 'min_speed_kmh'));
  const minDur = Number(param(params, 'min_duration_s'));
  const full = Number(param(params, 'full_throttle'));
  const minFit = Math.trunc(Number(param(params, 'min_fit_samples')));
  const minDragStraights = Math.trunc(Number(param(params, 'min_drag_straights')));
  const minDragSamples = Math.trunc(Number(param(params, 'min_drag_samples')));
  const maxSpread = Number(param(params, 'max_drag_spread'));
  const spreadMinSamples = Math.trunc(Number(param(params, 'spread_min_samples')));
  const minConf = Math.trunc(Number(param(params, 'min_confident_samples')));
  const minRadius = Number(param(params, 'min_radius_m'));
  const slowV = Number(param(params, 'slow_min_speed_kmh'));
  const slowA = Number(param(params, 'slow_accel'));
  const slowS = Number(param(params, 'slow_min_s'));
  const mguk = param(params, 'mguk_kw');
  let thrKw = param(params, 'clip_threshold_kw');
  if (thrKw === null) thrKw = mguk !== null ? 0.25 * mguk : 50.0;
  let gapKw = param(params, 'low_power_gap_kw');
  if (gapKw === null) gapKw = mguk !== null ? 0.5 * mguk : 100.0;

  const { t, speed, throttle, brake, radius: rad } = clean(samples);
  const n = t.length;
  if (n < 10) throw new Error('Not enough telemetry samples to analyse this lap.');

  const v = speed.map((s) => s / 3.6);
  const vs = smooth(v, window);
  const a = derivative(t, vs);
  const d = distance(t, v);
  const lapLen = d[n - 1];
  const trim = Math.floor(window / 2) + 1; // samples at each end of a run touched by smoothing/derivative

  const flat = t.map((_, i) => throttle[i] >= full && brake[i] < 1.0);
  const straights: Straight[] = [];
  const groups: Group[] = [];
  for (const [s0, s1] of runs(flat)) {
    const dur = t[s1] - t[s0];
    if (dur < minDur) continue;
    const idx = straights.length + 1;
    const length = d[s1] - d[s0];
    let vMax = 0.0;
    for (let i = s0; i < s1 + 1; i++) if (speed[i] > vMax) vMax = speed[i];
    const name = cornerAfter(d[s1] / lapLen, corners);
    const st: Straight = {
      index: idx,
      name: name !== null ? name : `Straight ${idx} · ${(length / 1000.0).toFixed(1)} km`,
      corner: name,
      i_start: s0,
      i_end: s1,
      t_start: t[s0],
      t_end: t[s1],
      d_start: d[s0],
      d_end: d[s1],
      length_m: length,
      entry_kmh: speed[s0],
      max_kmh: vMax,
      status: 'used',
      n_fit: 0,
      power_kw: null,
      early_kw: null,
      late_kw: null,
      delta_kw: null,
      clipping: false,
      low_power: false,
      in_drag_fit: false,
      fit_idx: [],
      confident: false,
    };
    if (s0 === 0 || s1 === n - 1) {
      st.status = 'cut_by_lap_line';
      straights.push(st);
      continue;
    }
    const fitIdx: number[] = [];
    for (let i = s0 + trim; i < s1 - trim + 1; i++) if (vs[i] * 3.6 >= vmin && rad[i] >= minRadius) fitIdx.push(i);
    st.n_fit = fitIdx.length;
    st.fit_idx = fitIdx;
    if (fitIdx.length < minFit) {
      st.status = 'too_few_fast_samples';
      straights.push(st);
      continue;
    }
    const x = fitIdx.map((i) => 0.5 * rho * vs[i] * vs[i] * vs[i]);
    const y = fitIdx.map((i) => mass * a[i] * vs[i]);
    groups.push({ x, y, idx: fitIdx, st });
    straights.push(st);
  }

  // Drag fit, two passes. A straight that clips loses power late, which the
  // fit would otherwise read as extra drag. So: fit on every straight, test
  // each for a late fade, refit leaving out straights fading by more than
  // half the threshold, and repeat until the set stops changing (max 4).
  //
  // Guard: if that leaves too little clean data (fewer than 2 straights or
  // 40 samples), fit on all straights instead and mark the drag area
  // unreliable. It is also marked unreliable outside 0.5-2.0 m^2.
  // A drag area given in params ("cda") skips the fit altogether.
  const cdaFixed = param(params, 'cda');
  let keep = groups.map((_, j) => j);
  let cda: number | null = null;
  let drag: LapResult['drag_fit'] = { source: 'fit', straights: 0, samples: 0, spread: null, reliable: false };
  if (cdaFixed !== null) {
    cda = Number(cdaFixed);
    drag = { source: 'set', straights: 0, samples: 0, spread: null, reliable: true };
  } else if (groups.length) {
    for (let it = 0; it < 4; it++) {
      const f = fitPower(keep.map((j) => groups[j]));
      if (f === null) break;
      const nk: number[] = [];
      for (let j = 0; j < groups.length; j++) {
        const [early, late] = halves(groups[j], f.c, t);
        if (late - early >= -0.5 * thrKw * 1000.0) nk.push(j);
      }
      if (nk.length === 0 || sameList(nk, keep)) break;
      keep = nk;
    }
    let reliable = true;
    let nKeep = 0;
    for (const j of keep) nKeep += groups[j].idx.length;
    if (keep.length < minDragStraights || nKeep < minDragSamples) {
      keep = groups.map((_, j) => j);
      reliable = false;
    }
    const f = fitPower(keep.map((j) => groups[j]));
    cda = f === null ? null : f.c;
    nKeep = 0;
    for (const j of keep) nKeep += groups[j].idx.length;
    if (cda !== null && (cda < 0.5 || cda > 2.0)) reliable = false;
    // Consistency: each kept straight (with enough samples) fitted on its
    // own should give about the same drag area. A wide spread means the
    // power was changing within the straights (energy-limited), which the
    // model can't separate from drag.
    let lo = Infinity;
    let hi = -Infinity;
    let nCheck = 0;
    for (const j of keep) {
      if (groups[j].idx.length < spreadMinSamples) continue;
      const fj = fitPower([groups[j]]);
      if (fj === null) continue;
      nCheck += 1;
      if (fj.c < lo) lo = fj.c;
      if (fj.c > hi) hi = fj.c;
    }
    let spread: number | null = null;
    if (nCheck < 2) {
      reliable = false; // nothing to cross-check against
    } else {
      if (lo <= 0.0) reliable = false;
      else {
        spread = hi / lo;
        if (spread > maxSpread) reliable = false;
      }
    }
    drag = { source: 'fit', straights: keep.length, samples: nKeep, spread, reliable: reliable && cda !== null };
  }

  const pSeries: (number | null)[] = new Array(n).fill(null);
  const used: Straight[] = [];
  if (cda !== null) {
    groups.forEach((g, j) => {
      const st = g.st;
      const idx = g.idx;
      let total = 0.0;
      for (let k = 0; k < idx.length; k++) {
        const pk = g.y[k] + cda! * g.x[k];
        pSeries[idx[k]] = pk / 1000.0;
        total += pk;
      }
      const [early, late] = halves(g, cda!, t);
      st.power_kw = total / idx.length / 1000.0;
      st.early_kw = early / 1000.0;
      st.late_kw = late / 1000.0;
      st.delta_kw = st.late_kw - st.early_kw;
      st.clipping = st.delta_kw < -thrKw!;
      st.in_drag_fit = drag.source === 'fit' && keep.includes(j);
      used.push(st);
    });
  } else {
    for (const g of groups) g.st.status = 'fit_failed';
  }

  // Confidence: a straight with few usable samples (short, or flat-out
  // through curves) gives a noisy verdict. It keeps its verdict in the
  // table but is left out of the headline counts, best power and worst.
  const confident: Straight[] = [];
  for (const st of used) {
    st.confident = st.n_fit >= minConf;
    if (st.confident) confident.push(st);
  }

  let pBest: number | null = null;
  for (const st of confident) if (pBest === null || st.power_kw! > pBest) pBest = st.power_kw;
  for (const st of used) st.low_power = !st.clipping && pBest !== null && st.power_kw! < pBest - gapKw;

  let worst: LapResult['worst'] = null;
  let nClip = 0;
  for (const st of confident) {
    if (st.clipping) {
      nClip += 1;
      if (worst === null || st.delta_kw! < worst.delta_kw) {
        worst = { name: st.name, corner: st.corner, delta_kw: st.delta_kw! };
      }
    }
  }

  // Slowing at full throttle on a straight. A car at a steady power level
  // accelerates toward its top speed; it can only slow down with the pedal
  // flat if its power has dropped. So this needs no drag area at all.
  // -m*a*v during the event is a lower bound on the missing power.
  const slowFlag: boolean[] = [];
  for (let i = 0; i < n; i++) {
    slowFlag.push(throttle[i] >= full && brake[i] < 1.0 && vs[i] * 3.6 >= slowV && rad[i] >= minRadius && a[i] < slowA);
  }
  const slowEvents: SlowEvent[] = [];
  let slowTotal = 0.0;
  for (const [e0, e1] of runs(slowFlag)) {
    if (t[e1] - t[e0] < slowS) continue;
    let kw = 0.0;
    for (let i = e0; i < e1 + 1; i++) kw += -mass * a[i] * vs[i];
    kw = kw / (e1 - e0 + 1) / 1000.0;
    const name = cornerAfter(d[e1] / lapLen, corners);
    slowEvents.push({
      t_start: t[e0],
      t_end: t[e1],
      d_start: d[e0],
      d_end: d[e1],
      duration_s: t[e1] - t[e0],
      from_kmh: vs[e0] * 3.6,
      to_kmh: vs[e1] * 3.6,
      kw,
      name: name !== null ? name : `${(d[e0] / 1000.0).toFixed(1)} km`,
      corner: name,
    });
    slowTotal += t[e1] - t[e0];
  }

  // The drag fit assumes steady power on each straight. Slowing at full
  // throttle proves power dropped, and a gradual drop looks just like extra
  // drag, so too much of it means the fitted drag area can't be trusted.
  if (drag.source === 'fit' && slowTotal > Number(param(params, 'slow_unreliable_s'))) drag.reliable = false;

  const braking: BrakingZone[] = [];
  for (const [b0, b1] of runs(t.map((_, i) => brake[i] >= 1.0))) {
    let end = b1;
    while (end + 1 < n && throttle[end + 1] < full) end += 1;
    let vlow = speed[b0];
    for (let i = b0; i < end + 1; i++) if (speed[i] < vlow) vlow = speed[i];
    let peak = 0.0;
    for (let i = b0; i < b1 + 1; i++) if (-a[i] > peak) peak = -a[i];
    const name = cornerNear(d[b0] / lapLen, corners);
    braking.push({
      index: braking.length + 1,
      name: name !== null ? name : `Braking ${braking.length + 1} · ${(d[b0] / 1000.0).toFixed(1)} km`,
      corner: name,
      t_start: t[b0],
      d_start: d[b0],
      entry_kmh: speed[b0],
      min_kmh: vlow,
      peak_decel_g: peak / G,
      distance_m: d[b1] - d[b0],
      duration_s: t[b1] - t[b0],
    });
  }

  return {
    params: {
      mass,
      rho,
      smooth_window: window,
      min_speed_kmh: vmin,
      min_duration_s: minDur,
      full_throttle: full,
      min_fit_samples: minFit,
      clip_threshold_kw: thrKw,
      low_power_gap_kw: gapKw,
    },
    cda,
    drag_fit: drag,
    p_best_kw: pBest,
    n_straights: straights.length,
    n_used: confident.length,
    n_short: used.length - confident.length,
    n_clipping: nClip,
    worst,
    lap_length_m: lapLen,
    lap_time_s: t[n - 1] - t[0],
    straights,
    braking,
    slowing: { seconds: slowTotal, events: slowEvents },
    series: {
      t,
      d,
      speed_kmh: speed,
      speed_smooth_kmh: vs.map((x) => x * 3.6),
      accel: a,
      power_kw: pSeries,
    },
  };
}

function sameList(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** One-sentence answer, e.g. "VER · Monza 2026 Q · clipping on 3 of 4 straights, worst −180 kW into Rettifilo". */
export function summary(r: LapResult, label = ''): string {
  const head = label ? `${label} · ` : '';
  if (r.n_used === 0) return `${head}no straight long and fast enough to test`;
  if (r.n_clipping === 0) return `${head}no clipping on any of ${r.n_used} straights`;
  const w = r.worst!;
  const where = w.corner ? ` into ${w.corner}` : ` on ${w.name}`;
  return `${head}clipping on ${r.n_clipping} of ${r.n_used} straights, worst −${Math.floor(-w.delta_kw + 0.5)} kW${where}`;
}
