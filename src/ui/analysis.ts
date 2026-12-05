// Glue between a loaded OpenF1 lap, the season's parameters and the engine.

import { analyze, summary } from '../engine';
import type { AnalyzeParams, LapResult } from '../engine/types';
import { cornersFor } from '../config/corners';
import { isVerified, regsFor, type SeasonRegs } from '../config/regs';
import { sessionShort, type LoadedLap } from '../data/lap';

export interface Overrides {
  smooth_window?: number;
  min_speed_kmh?: number;
  clip_threshold_kw?: number;
  rho?: number;
  mass?: number;
  /** drag area (m²): skips the drag fit */
  cda?: number;
}

export interface AnalyzedLap {
  role: 'lapA' | 'lapB';
  lap: LoadedLap;
  regs: SeasonRegs;
  params: AnalyzeParams;
  result: LapResult;
  label: string;
  headline: string;
  verified: boolean;
  /** where the drag area came from */
  dragFrom: 'lap' | 'session' | 'you';
  /** share of each straight's samples with DRS open (2025 and earlier) */
  drsShare: Map<number, number>;
}

export function driverName(l: LoadedLap): string {
  const d = l.driver;
  if (d.last_name) return d.last_name.charAt(0) + d.last_name.slice(1).toLowerCase();
  return d.name_acronym;
}

export function lapLabel(l: LoadedLap): string {
  return `${driverName(l)} · ${l.meeting.circuit_short_name} ${l.session.year} ${sessionShort(l.ref.session)}`;
}

// OpenF1 DRS codes 10, 12 and 14 mean the flap is open.
const DRS_OPEN = new Set([10, 12, 14]);

export function runAnalysis(lap: LoadedLap, role: 'lapA' | 'lapB', ov: Overrides): AnalyzedLap {
  const regs = regsFor(lap.session.year);
  const params: AnalyzeParams = {
    mass: ov.mass ?? regs.mass_kg.value,
    mguk_kw: regs.mguk_kw.value,
    // Measured air density and the session-wide drag area from the hub's data,
    // unless overridden under Advanced settings.
    rho: ov.rho ?? lap.hub?.rho ?? undefined,
    smooth_window: ov.smooth_window,
    min_speed_kmh: ov.min_speed_kmh,
    clip_threshold_kw: ov.clip_threshold_kw,
    cda: ov.cda ?? lap.hub?.cda ?? undefined,
  };
  const result = analyze(lap.samples, params, cornersFor(lap.session.circuit_key));
  const label = lapLabel(lap);
  const drsShare = new Map<number, number>();
  for (const s of result.straights) {
    let open = 0;
    let n = 0;
    // series.t is the cleaned time base; match DRS by time.
    for (let i = 0; i < lap.samples.t.length; i++) {
      const t = lap.samples.t[i];
      if (t < s.t_start || t > s.t_end) continue;
      n++;
      if (DRS_OPEN.has(lap.drs[i])) open++;
    }
    if (n) drsShare.set(s.index, open / n);
  }
  return {
    role,
    lap,
    regs,
    params,
    result,
    label,
    headline: summary(result, label),
    verified: isVerified(regs) && ov.mass === undefined,
    dragFrom: ov.cda !== undefined ? 'you' : lap.hub?.cda ? 'session' : 'lap',
    drsShare,
  };
}
