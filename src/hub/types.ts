// Shapes of the precomputed data the hub serves (data/…/*.json).
// Written by scripts/build-data.ts, read by the site. Keep them compact.

import type { SessionCode } from '../lib/hash';

export const DATA_VERSION = 2;

export interface DriverInfo {
  n: number;
  code: string;
  name: string; // "Max Verstappen"
  last: string; // "Verstappen"
  team: string;
  colour: string | null; // hex without '#', from OpenF1
}

export interface ResultRow {
  n: number;
  pos: number | null;
  status: '' | 'DNF' | 'DNS' | 'DSQ';
  laps: number | null;
  /** race/sprint: total time (s); practice: best lap (s); qualifying: [Q1, Q2, Q3] */
  time: number | (number | null)[] | null;
  /** to the leader: seconds, or text such as "+1 LAP"; qualifying: per part */
  gap: number | string | (number | string | null)[] | null;
  points: number | null;
}

export interface StintRow {
  n: number;
  stint: number;
  compound: string | null;
  from: number | null;
  to: number | null;
  age: number | null;
}

export interface PitRow {
  n: number;
  lap: number | null;
  stop: number | null; // stationary time (s), when known
  lane: number | null; // pit-lane time (s)
}

export interface ControlRow {
  lap: number | null;
  t: string;
  cat: string;
  flag: string | null;
  msg: string;
  n: number | null;
}

export interface WeatherSummary {
  air: [number, number];
  track: [number, number];
  humidity: number;
  wind: number;
  rain: boolean;
  /** air density estimate (kg/m³) from mean air temperature and pressure */
  rho: number | null;
}

export interface ClipStraight {
  name: string;
  kw: number | null;
  clip: boolean;
  low: boolean;
}

export interface ClipRow {
  n: number;
  lap: number;
  time: number;
  cda: number | null;
  reliable: boolean;
  pBest: number | null;
  used: number;
  clipping: number;
  worst: { name: string; kw: number } | null;
  vmax: number;
  straights: ClipStraight[];
  /** seconds slowing down at full throttle on a straight (drag-free; main 2026 measure) */
  slowS: number;
  /** the longest slowing events: where, how long, speed lost, minimum power deficit (kW) */
  slow: { name: string; s: number; from: number; to: number; kw: number }[];
  /** drag area from this lap alone, or one fitted across the whole session */
  dragFrom: 'lap' | 'session';
}

export interface SessionDragInfo {
  cda: number | null;
  reliable: boolean;
  laps: number;
  spread: number | null;
}

/** Pole lap speed trace, compact (every ~20 m), for charts and posts. */
export interface PoleTrace {
  n: number;
  lap: number;
  time: number;
  d: number[];
  v: number[];
  slow: [number, number][];
  straights: { d0: number; d1: number; name: string; clip: boolean }[];
}

export interface StandingRow {
  /** driver number (drivers) or team name (teams) */
  id: number | string;
  pos: number | null;
  points: number;
  before: number;
}

export interface SessionData {
  v: number;
  key: number;
  meeting: number;
  year: number;
  code: SessionCode;
  name: string;
  meetingName: string;
  circuit: string;
  circuitKey: number;
  country: string;
  start: string;
  end: string;
  builtAt: string;
  drivers: DriverInfo[];
  results: ResultRow[];
  grid: { n: number; pos: number; time: number | null }[] | null;
  /** lap durations by driver number; index 0 = lap 1 */
  laps: Record<string, (number | null)[]>;
  /** position at the end of each lap, by driver (races and sprints) */
  positions: Record<string, (number | null)[]> | null;
  stints: StintRow[];
  pits: PitRow[];
  control: ControlRow[];
  weather: WeatherSummary | null;
  overtakes: { n: number; made: number; lost: number }[] | null;
  clipping: ClipRow[] | null;
  drag?: SessionDragInfo | null;
  trace?: PoleTrace | null;
  standings: { drivers: StandingRow[]; teams: StandingRow[] } | null;
}

export interface SessionIndex {
  key: number;
  code: SessionCode;
  name: string;
  start: string;
  end: string;
  built: boolean;
}

export interface MeetingIndex {
  key: number;
  name: string;
  official: string | null;
  circuit: string;
  circuitKey: number;
  country: string;
  start: string;
  end: string;
  round: number;
  sessions: SessionIndex[];
  winner: { n: number; code: string; team: string } | null;
  pole: { n: number; code: string; team: string } | null;
}

export interface HubIndex {
  v: number;
  updated: string;
  seasons: Record<string, MeetingIndex[]>;
}

/** Per-season roll-up used by standings, driver and team pages. */
export interface SeasonData {
  v: number;
  year: number;
  updated: string;
  drivers: DriverInfo[];
  rounds: {
    meeting: number;
    round: number;
    name: string;
    circuit: string;
    /** race result position by driver number (null = no classification) */
    race: Record<string, number | null>;
    sprint: Record<string, number | null> | null;
    quali: Record<string, number | null>;
    /** championship points after this round */
    points: Record<string, number>;
    teamPoints: Record<string, number>;
    /** clipping summary from qualifying, by driver */
    clip: Record<string, { clipping: number; used: number; pBest: number | null; cda: number | null; reliable: boolean; slowS?: number }>;
  }[];
}
