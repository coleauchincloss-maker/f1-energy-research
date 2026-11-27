// Lap simulator with known answers. Line-for-line port of ers_lab/sim.py.
//
// A quasi-steady-state lap simulation on a 1 m grid: fixed combustion-engine
// power plus an MGU-K that deploys while the battery holds energy. When the
// battery empties on a straight, power drops by the MGU-K's output
// ("clipping"). The true drag area, power and the point where each straight's
// deployment ended are recorded so the engine can be checked against them.

import { Rng, roundHalfUp } from './rng';
import type { Corner, LapSamples } from './types';

const G = 9.81;

export interface Segment {
  kind: 'straight' | 'corner';
  length: number;
  name?: string;
  v_kmh?: number;
}

export interface Track {
  name: string;
  segments: Segment[];
}

export interface SimParams {
  mass: number;
  cda: number;
  rho: number;
  cla: number;
  mu: number;
  mu_brake: number;
  p_ice_kw: number;
  p_k_kw: number;
  battery_start_mj: number;
  battery_max_mj: number;
  deploy_cap_mj: number;
  harvest_kw: number;
  harvest_part_kw: number;
  harvest_cap_mj: number;
  noise_kmh: number;
  seed: number;
}

export interface TruthRun {
  leads_into: string | null;
  t_start: number;
  t_end: number;
  d_start: number;
  d_end: number;
  k_cut_t: number | null;
  k_cut_kmh: number | null;
  clipped: boolean;
  k_from_start: boolean;
}

export interface SimResult {
  params: SimParams;
  track: string;
  corners: Corner[];
  lap_time: number;
  lap_length: number;
  samples: LapSamples;
  truth: { cda: number; p_full_kw: number; p_ice_kw: number; runs: TruthRun[] };
}

/** A Monza-like layout starting at the lap line. Illustrative, not surveyed. */
export const MONZA_SIM: Track = {
  name: 'Monza (simulated)',
  segments: [
    { kind: 'straight', length: 500.0 },
    { kind: 'corner', length: 150.0, name: 'Rettifilo', v_kmh: 85.0 },
    { kind: 'straight', length: 1000.0 },
    { kind: 'corner', length: 150.0, name: 'Roggia', v_kmh: 125.0 },
    { kind: 'straight', length: 350.0 },
    { kind: 'corner', length: 120.0, name: 'Lesmo 1', v_kmh: 185.0 },
    { kind: 'straight', length: 250.0 },
    { kind: 'corner', length: 100.0, name: 'Lesmo 2', v_kmh: 170.0 },
    { kind: 'straight', length: 800.0 },
    { kind: 'corner', length: 350.0, name: 'Ascari', v_kmh: 195.0 },
    { kind: 'straight', length: 950.0 },
    { kind: 'corner', length: 400.0, name: 'Parabolica', v_kmh: 210.0 },
    { kind: 'straight', length: 700.0 },
  ],
};

/** Simulator inputs only — NOT regulation values (those live in src/config/regs.ts). */
export const PRESETS: Record<2025 | 2026, SimParams> = {
  2025: {
    mass: 800.0, cda: 1.05, rho: 1.18, cla: 3.0, mu: 1.5, mu_brake: 1.8,
    p_ice_kw: 560.0, p_k_kw: 120.0,
    battery_start_mj: 4.0, battery_max_mj: 4.0, deploy_cap_mj: 7.5,
    harvest_kw: 120.0, harvest_part_kw: 0.0, harvest_cap_mj: 2.0,
    noise_kmh: 0.6, seed: 7,
  },
  2026: {
    mass: 770.0, cda: 1.15, rho: 1.18, cla: 2.6, mu: 1.5, mu_brake: 1.8,
    p_ice_kw: 400.0, p_k_kw: 350.0,
    battery_start_mj: 4.0, battery_max_mj: 4.0, deploy_cap_mj: 9.0,
    harvest_kw: 350.0, harvest_part_kw: 250.0, harvest_cap_mj: 8.5,
    noise_kmh: 0.6, seed: 7,
  },
};

export function cornerList(track: Track): Corner[] {
  let total = 0.0;
  for (const s of track.segments) total += s.length;
  const out: Corner[] = [];
  let d = 0.0;
  for (const s of track.segments) {
    if (s.kind === 'corner') out.push({ name: s.name!, frac: d / total });
    d += s.length;
  }
  return out;
}

function grid(track: Track): { vlim: number[]; seg: number[] } {
  const vlim: number[] = [];
  const seg: number[] = [];
  track.segments.forEach((s, k) => {
    const n = Math.trunc(s.length);
    for (let i = 0; i < n; i++) {
      vlim.push(s.kind === 'corner' ? s.v_kmh! / 3.6 : Infinity);
      seg.push(k);
    }
  });
  return { vlim, seg };
}

function brakeDecel(p: SimParams, v: number): number {
  const q = 0.5 * p.rho * v * v;
  return (p.mu_brake * (p.mass * G + p.cla * q) + p.cda * q) / p.mass;
}

function brakeEnvelope(p: SimParams, vlim: number[]): number[] {
  const n = vlim.length;
  const vb = vlim.slice();
  for (let pass = 0; pass < 2; pass++) {
    for (let i = n - 1; i > -1; i--) {
      const nxt = vb[(i + 1) % n];
      if (nxt === Infinity) continue;
      const reach = Math.sqrt(nxt * nxt + 2.0 * brakeDecel(p, nxt) * 1.0);
      if (reach < vb[i]) vb[i] = reach;
    }
  }
  return vb;
}

type State = 'full' | 'brake' | 'part';

function runLap(p: SimParams, vlim: number[], vb: number[], v0: number) {
  const n = vlim.length;
  const m = p.mass;
  const pIce = p.p_ice_kw * 1000.0;
  const pK = p.p_k_kw * 1000.0;
  let e = p.battery_start_mj * 1e6;
  const eMax = p.battery_max_mj * 1e6;
  let deployLeft = p.deploy_cap_mj * 1e6;
  let harvestLeft = p.harvest_cap_mj * 1e6;
  const t = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(n + 1).fill(0);
  const state = new Array<State>(n);
  const kOn = new Array<boolean>(n).fill(false);
  v[0] = v0;
  for (let i = 0; i < n; i++) {
    const vi = v[i];
    const nxt = vb[(i + 1) % n];
    const q = 0.5 * p.rho * vi * vi;
    const deploying = e > 0.0 && deployLeft > 0.0;
    const power = pIce + (deploying ? pK : 0.0);
    const fTrac = p.mu * (m * G + p.cla * q);
    const f = Math.min(power / vi, fTrac) - p.cda * q;
    const v2 = vi * vi + 2.0 * (f / m) * 1.0;
    const vAcc = v2 > 0.0 ? Math.sqrt(v2) : 0.0;
    let vn: number;
    let st: State;
    if (vAcc <= nxt) {
      vn = vAcc;
      st = 'full';
    } else if (nxt < vi - 1e-9) {
      vn = nxt;
      st = 'brake';
    } else {
      vn = nxt;
      st = 'part';
    }
    const dt = 2.0 / (vi + vn);
    if (st === 'full' && deploying) {
      const used = Math.min(pK * dt, e, deployLeft);
      e -= used;
      deployLeft -= used;
      kOn[i] = true;
    } else if (st === 'brake' || st === 'part') {
      const rate = st === 'brake' ? p.harvest_kw : p.harvest_part_kw;
      const got = Math.min(rate * 1000.0 * dt, harvestLeft, eMax - e);
      if (got > 0.0) {
        e += got;
        harvestLeft -= got;
      }
    }
    state[i] = st;
    v[i + 1] = vn;
    t[i + 1] = t[i] + dt;
  }
  return { t, v, state, kOn };
}

/** Simulate a flying lap and sample it the way OpenF1 car_data looks (~3.7 Hz). */
export function simulate(params: SimParams = PRESETS[2026], track: Track = MONZA_SIM): SimResult {
  const p = { ...params };
  const { vlim, seg } = grid(track);
  const vb = brakeEnvelope(p, vlim);
  // Warm-up lap fixes the speed at the lap line; the battery is reset after it.
  let lap = runLap(p, vlim, vb, 300.0 / 3.6);
  lap = runLap(p, vlim, vb, lap.v[lap.v.length - 1]);
  const { t, v, state, kOn } = lap;
  const n = vlim.length;
  const lapTime = t[n];

  const rng = new Rng(Math.trunc(p.seed));
  const samples: LapSamples = { t: [], speed: [], throttle: [], brake: [] };
  let ts = rng.uniform(0.0, 0.27);
  let j = 0;
  while (ts < lapTime) {
    while (t[j + 1] < ts) j += 1;
    const w = (ts - t[j]) / (t[j + 1] - t[j]);
    let vk = (v[j] + (v[j + 1] - v[j]) * w) * 3.6;
    vk = roundHalfUp(vk + p.noise_kmh * rng.gauss());
    const st = state[j];
    samples.t.push(ts);
    samples.speed.push(vk);
    samples.throttle.push(st === 'full' ? 100.0 : st === 'part' ? 25.0 : 0.0);
    samples.brake.push(st === 'brake' ? 100.0 : 0.0);
    ts += 0.27 + rng.uniform(-0.04, 0.04);
  }

  const truth: TruthRun[] = [];
  let i = 0;
  while (i < n) {
    if (state[i] !== 'full') {
      i += 1;
      continue;
    }
    const a = i;
    while (i < n && state[i] === 'full') i += 1;
    const b = i; // exclusive
    let cut: number | null = null;
    for (let k = a + 1; k < b; k++) {
      if (kOn[k - 1] && !kOn[k]) {
        cut = k;
        break;
      }
    }
    let nxtCorner: string | null = null;
    for (let kk = b; kk < b + n; kk++) {
      const s = track.segments[seg[kk % n]];
      if (s.kind === 'corner') {
        nxtCorner = s.name!;
        break;
      }
    }
    const cutKmh = cut !== null ? v[cut] * 3.6 : null;
    truth.push({
      leads_into: nxtCorner,
      t_start: t[a],
      t_end: t[b],
      d_start: a,
      d_end: b,
      k_cut_t: cut !== null ? t[cut] : null,
      k_cut_kmh: cutKmh,
      clipped: cut !== null && cutKmh! >= 180.0,
      k_from_start: kOn[a],
    });
  }

  return {
    params: p,
    track: track.name,
    corners: cornerList(track),
    lap_time: lapTime,
    lap_length: n,
    samples,
    truth: { cda: p.cda, p_full_kw: p.p_ice_kw + p.p_k_kw, p_ice_kw: p.p_ice_kw, runs: truth },
  };
}
