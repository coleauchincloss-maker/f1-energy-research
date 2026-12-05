// Shapes shared by the engine and the UI. Field names match the Python
// package (ers_lab/engine.py) exactly so results can be compared one-to-one.

export interface LapSamples {
  /** Seconds from the start of the lap. */
  t: number[];
  /** km/h */
  speed: number[];
  /** % (0–100; OpenF1 sometimes reports up to 104) */
  throttle: number[];
  /** 0 or 100 (OpenF1), or 0/1 */
  brake: number[];
  /** optional turning radius (m) at each sample, from car positions (see pathRadius) */
  radius?: number[];
}

export interface Corner {
  name: string;
  /** Lap-distance fraction (0–1) where the corner starts. */
  frac: number;
}

export interface AnalyzeParams {
  mass?: number;
  rho?: number;
  smooth_window?: number;
  min_speed_kmh?: number;
  min_duration_s?: number;
  full_throttle?: number;
  min_fit_samples?: number;
  /** drag area (m²); set it to skip the drag fit and fit power only */
  cda?: number | null;
  min_drag_straights?: number;
  min_drag_samples?: number;
  max_drag_spread?: number;
  spread_min_samples?: number;
  min_confident_samples?: number;
  min_radius_m?: number;
  slow_min_speed_kmh?: number;
  slow_accel?: number;
  slow_min_s?: number;
  slow_unreliable_s?: number;
  mguk_kw?: number | null;
  clip_threshold_kw?: number | null;
  low_power_gap_kw?: number | null;
}

export type StraightStatus = 'used' | 'cut_by_lap_line' | 'too_few_fast_samples' | 'fit_failed';

export interface Straight {
  index: number;
  name: string;
  corner: string | null;
  i_start: number;
  i_end: number;
  t_start: number;
  t_end: number;
  d_start: number;
  d_end: number;
  length_m: number;
  entry_kmh: number;
  max_kmh: number;
  status: StraightStatus;
  n_fit: number;
  power_kw: number | null;
  early_kw: number | null;
  late_kw: number | null;
  delta_kw: number | null;
  clipping: boolean;
  low_power: boolean;
  in_drag_fit: boolean;
  /** enough samples for the verdict to count in the headline */
  confident: boolean;
  /** sample indices used in the fit */
  fit_idx: number[];
}

export interface SlowEvent {
  t_start: number;
  t_end: number;
  d_start: number;
  d_end: number;
  duration_s: number;
  from_kmh: number;
  to_kmh: number;
  /** mean of −m·a·v over the event: a lower bound on the missing power */
  kw: number;
  name: string;
  corner: string | null;
}

export interface BrakingZone {
  index: number;
  name: string;
  corner: string | null;
  t_start: number;
  d_start: number;
  entry_kmh: number;
  min_kmh: number;
  peak_decel_g: number;
  distance_m: number;
  duration_s: number;
}

export interface LapResult {
  params: Required<
    Omit<AnalyzeParams, 'mguk_kw' | 'clip_threshold_kw' | 'low_power_gap_kw' | 'cda' | 'min_drag_straights' | 'min_drag_samples' | 'max_drag_spread' | 'spread_min_samples' | 'min_confident_samples' | 'min_radius_m' | 'slow_min_speed_kmh' | 'slow_accel' | 'slow_min_s' | 'slow_unreliable_s'>
  > & {
    clip_threshold_kw: number;
    low_power_gap_kw: number;
  };
  cda: number | null;
  /** how the drag area was found: fitted (with how much clean data) or set by the user */
  drag_fit: { source: 'fit' | 'set'; straights: number; samples: number; spread: number | null; reliable: boolean };
  p_best_kw: number | null;
  n_straights: number;
  /** straights tested with enough samples (these drive the headline) */
  n_used: number;
  /** straights tested but too short to count */
  n_short: number;
  n_clipping: number;
  worst: { name: string; corner: string | null; delta_kw: number } | null;
  lap_length_m: number;
  lap_time_s: number;
  straights: Straight[];
  braking: BrakingZone[];
  /** time spent slowing down at full throttle on a straight (needs no drag area) */
  slowing: { seconds: number; events: SlowEvent[] };
  series: {
    t: number[];
    d: number[];
    speed_kmh: number[];
    speed_smooth_kmh: number[];
    accel: number[];
    power_kw: (number | null)[];
  };
}
