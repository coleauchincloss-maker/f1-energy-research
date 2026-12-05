// Pure functions turning raw OpenF1 rows into the hub's compact data.
// No network here, so everything is unit-testable (tests/ts/transform.test.ts).

import type { LapResult } from '../engine/types';
import type {
  ClipRow,
  ControlRow,
  DriverInfo,
  MeetingIndex,
  PitRow,
  PoleTrace,
  ResultRow,
  SeasonData,
  SessionData,
  StandingRow,
  StintRow,
  WeatherSummary,
} from './types';
import { DATA_VERSION } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const round = (v: number | null, d = 3): number | null => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);

function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(/([ -])/)
    .map((w) => (w.length > 1 ? w[0].toUpperCase() + w.slice(1) : w))
    .join('');
}

export function drivers(rows: Row[]): DriverInfo[] {
  const seen = new Map<number, DriverInfo>();
  for (const d of rows) {
    if (seen.has(d.driver_number)) continue;
    const first = d.first_name ? titleCase(String(d.first_name)) : '';
    const last = d.last_name ? titleCase(String(d.last_name)) : String(d.name_acronym ?? d.driver_number);
    seen.set(d.driver_number, {
      n: d.driver_number,
      code: d.name_acronym ?? String(d.driver_number),
      name: d.full_name ? titleCase(String(d.full_name)) : `${first} ${last}`.trim(),
      last,
      team: d.team_name ?? '',
      colour: d.team_colour ? String(d.team_colour).replace('#', '') : null,
    });
  }
  return [...seen.values()].sort((a, b) => a.n - b.n);
}

export function results(rows: Row[]): ResultRow[] {
  const out = rows.map((r): ResultRow => {
    const time = Array.isArray(r.duration) ? r.duration.map((x: unknown) => round(num(x))) : round(num(r.duration));
    const gap = Array.isArray(r.gap_to_leader)
      ? r.gap_to_leader.map((x: unknown) => (typeof x === 'string' ? x : round(num(x))))
      : typeof r.gap_to_leader === 'string'
        ? r.gap_to_leader
        : round(num(r.gap_to_leader));
    return {
      n: r.driver_number,
      pos: num(r.position),
      status: r.dsq ? 'DSQ' : r.dns ? 'DNS' : r.dnf ? 'DNF' : '',
      laps: num(r.number_of_laps),
      time,
      gap,
      points: num(r.points),
    };
  });
  return out.sort((a, b) => (a.pos ?? 99) - (b.pos ?? 99) || a.n - b.n);
}

export function lapTable(rows: Row[]): Record<string, (number | null)[]> {
  const out: Record<string, (number | null)[]> = {};
  for (const l of rows) {
    if (typeof l.lap_number !== 'number') continue;
    const arr = (out[l.driver_number] ??= []);
    while (arr.length < l.lap_number) arr.push(null);
    arr[l.lap_number - 1] = round(num(l.lap_duration));
  }
  return out;
}

/** Position at the end of each lap, from timestamped position changes. */
export function positionsByLap(posRows: Row[], lapRows: Row[]): Record<string, (number | null)[]> {
  const events = new Map<number, { t: number; p: number }[]>();
  for (const r of posRows) {
    const t = Date.parse(r.date);
    if (!Number.isFinite(t) || typeof r.position !== 'number') continue;
    (events.get(r.driver_number) ?? events.set(r.driver_number, []).get(r.driver_number)!).push({ t, p: r.position });
  }
  for (const ev of events.values()) ev.sort((a, b) => a.t - b.t);
  const out: Record<string, (number | null)[]> = {};
  for (const l of lapRows) {
    if (typeof l.lap_number !== 'number' || !l.date_start || typeof l.lap_duration !== 'number') continue;
    const end = Date.parse(l.date_start) + l.lap_duration * 1000;
    const ev = events.get(l.driver_number);
    if (!ev) continue;
    let p: number | null = null;
    for (const e of ev) {
      if (e.t <= end) p = e.p;
      else break;
    }
    const arr = (out[l.driver_number] ??= []);
    while (arr.length < l.lap_number) arr.push(null);
    arr[l.lap_number - 1] = p;
  }
  return out;
}

export function stints(rows: Row[]): StintRow[] {
  return rows
    .map((s) => ({
      n: s.driver_number,
      stint: s.stint_number,
      compound: s.compound ?? null,
      from: num(s.lap_start),
      to: num(s.lap_end),
      age: num(s.tyre_age_at_start),
    }))
    .sort((a, b) => a.n - b.n || a.stint - b.stint);
}

export function pits(rows: Row[]): PitRow[] {
  return rows
    .map((p) => ({
      n: p.driver_number,
      lap: num(p.lap_number),
      stop: round(num(p.stop_duration), 1),
      lane: round(num(p.lane_duration ?? p.pit_duration), 1),
    }))
    .sort((a, b) => (a.lap ?? 0) - (b.lap ?? 0) || a.n - b.n);
}

export function control(rows: Row[]): ControlRow[] {
  return rows
    .filter((r) => r.message)
    .map((r) => ({
      lap: num(r.lap_number),
      t: r.date,
      cat: r.category ?? '',
      flag: r.flag ?? null,
      msg: String(r.message),
      n: num(r.driver_number),
    }));
}

/** Air density (kg/m³) from temperature (°C), pressure (hPa) and relative humidity (%). */
export function airDensity(tC: number, pHpa: number, rh: number): number {
  const T = tC + 273.15;
  const pSat = 6.1078 * Math.pow(10, (7.5 * tC) / (tC + 237.3)); // hPa
  const pv = (rh / 100) * pSat;
  const pd = pHpa - pv;
  return (pd * 100) / (287.058 * T) + (pv * 100) / (461.495 * T);
}

export function weather(rows: Row[]): WeatherSummary | null {
  const ok = rows.filter((w) => typeof w.air_temperature === 'number');
  if (!ok.length) return null;
  const pick = (k: string) => ok.map((w) => w[k]).filter((x): x is number => typeof x === 'number');
  const air = pick('air_temperature');
  const track = pick('track_temperature');
  const hum = pick('humidity');
  const wind = pick('wind_speed');
  const pres = pick('pressure');
  const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
  const rho = air.length && pres.length ? airDensity(mean(air), mean(pres), hum.length ? mean(hum) : 50) : null;
  return {
    air: [Math.min(...air), Math.max(...air)],
    track: track.length ? [Math.min(...track), Math.max(...track)] : [NaN, NaN],
    humidity: Math.round(mean(hum)),
    wind: wind.length ? Math.max(...wind) : 0,
    rain: ok.some((w) => w.rainfall && w.rainfall > 0),
    rho: rho === null ? null : round(rho, 3),
  };
}

export function overtakes(rows: Row[]): { n: number; made: number; lost: number }[] {
  const m = new Map<number, { n: number; made: number; lost: number }>();
  const get = (n: number) => m.get(n) ?? m.set(n, { n, made: 0, lost: 0 }).get(n)!;
  for (const o of rows) {
    if (typeof o.overtaking_driver_number === 'number') get(o.overtaking_driver_number).made++;
    if (typeof o.overtaken_driver_number === 'number') get(o.overtaken_driver_number).lost++;
  }
  return [...m.values()].sort((a, b) => b.made - a.made || a.n - b.n);
}

export function clipRow(n: number, lap: number, time: number, r: LapResult, dragFrom: 'lap' | 'session' = 'lap'): ClipRow {
  return {
    slowS: round(r.slowing.seconds, 1) ?? 0,
    slow: [...r.slowing.events]
      .sort((a, b) => b.duration_s - a.duration_s)
      .slice(0, 3)
      .map((e) => ({ name: e.corner ?? e.name, s: round(e.duration_s, 1)!, from: Math.round(e.from_kmh), to: Math.round(e.to_kmh), kw: Math.round(e.kw) })),
    dragFrom,
    n,
    lap,
    time,
    cda: round(r.cda),
    reliable: dragFrom === 'session' || r.drag_fit.reliable,
    pBest: round(r.p_best_kw, 1),
    used: r.n_used,
    clipping: r.n_clipping,
    worst: r.worst ? { name: r.worst.corner ?? r.worst.name, kw: round(r.worst.delta_kw, 1)! } : null,
    vmax: Math.max(...r.series.speed_kmh),
    straights: r.straights
      .filter((s) => s.status === 'used')
      .map((s) => ({ name: s.corner ?? s.name, kw: round(s.delta_kw, 1), clip: s.clipping, low: s.low_power })),
  };
}

export function standings(dRows: Row[], tRows: Row[]): { drivers: StandingRow[]; teams: StandingRow[] } | null {
  if (!dRows.length && !tRows.length) return null;
  const map = (rows: Row[], id: (r: Row) => number | string): StandingRow[] =>
    rows
      .map((r) => ({ id: id(r), pos: num(r.position_current), points: num(r.points_current) ?? 0, before: num(r.points_start) ?? 0 }))
      .sort((a, b) => (a.pos ?? 99) - (b.pos ?? 99));
  return { drivers: map(dRows, (r) => r.driver_number), teams: map(tRows, (r) => r.team_name) };
}

/** Fill winner/pole on a meeting from its built sessions. */
export function meetingHeadlines(m: MeetingIndex, sessions: SessionData[]): void {
  const pick = (code: string) => sessions.find((s) => s.code === code);
  const top = (s: SessionData | undefined) => {
    const r = s?.results.find((x) => x.pos === 1);
    const d = r && s!.drivers.find((x) => x.n === r.n);
    return d ? { n: d.n, code: d.code, team: d.team } : null;
  };
  m.winner = top(pick('r'));
  m.pole = top(pick('q'));
}

/** Roll the season's session files up into one file for standings, driver and team pages. */
export function seasonRollup(year: number, meetings: MeetingIndex[], byKey: Map<number, SessionData>): SeasonData {
  const drivers = new Map<number, DriverInfo>();
  const rounds: SeasonData['rounds'] = [];
  for (const m of meetings) {
    const ss = m.sessions.map((s) => byKey.get(s.key)).filter((s): s is SessionData => !!s);
    if (!ss.length) continue;
    for (const s of ss) for (const d of s.drivers) drivers.set(d.n, d);
    const race = ss.find((s) => s.code === 'r');
    const sprint = ss.find((s) => s.code === 's');
    const quali = ss.find((s) => s.code === 'q');
    const posMap = (s: SessionData | undefined) => {
      const o: Record<string, number | null> = {};
      for (const r of s?.results ?? []) o[r.n] = r.status ? null : r.pos;
      return o;
    };
    const last = race?.standings ?? sprint?.standings ?? null;
    const points: Record<string, number> = {};
    const teamPoints: Record<string, number> = {};
    for (const r of last?.drivers ?? []) points[r.id] = r.points;
    for (const r of last?.teams ?? []) teamPoints[r.id] = r.points;
    const clip: SeasonData['rounds'][number]['clip'] = {};
    for (const c of quali?.clipping ?? [])
      clip[c.n] = { clipping: c.clipping, used: c.used, pBest: c.pBest, cda: c.cda, reliable: c.reliable, slowS: c.slowS };
    rounds.push({
      meeting: m.key,
      round: m.round,
      name: m.name,
      circuit: m.circuit,
      race: posMap(race),
      sprint: sprint ? posMap(sprint) : null,
      quali: posMap(quali),
      points,
      teamPoints,
      clip,
    });
  }
  return {
    v: DATA_VERSION,
    year,
    updated: new Date().toISOString(),
    drivers: [...drivers.values()].sort((a, b) => a.n - b.n),
    rounds,
  };
}

/** Compact pole-lap trace: one point every `step` metres. */
export function poleTrace(n: number, lap: number, time: number, r: LapResult, step = 20): PoleTrace {
  const d: number[] = [];
  const v: number[] = [];
  let next = 0;
  r.series.d.forEach((x, i) => {
    if (x >= next) {
      d.push(Math.round(x));
      v.push(Math.round(r.series.speed_kmh[i]));
      next = x + step;
    }
  });
  return {
    n,
    lap,
    time,
    d,
    v,
    slow: r.slowing.events.map((e) => [Math.round(e.d_start), Math.round(e.d_end)] as [number, number]),
    straights: r.straights
      .filter((s) => s.status === 'used' && s.confident)
      .map((s) => ({ d0: Math.round(s.d_start), d1: Math.round(s.d_end), name: s.corner ?? s.name, clip: s.clipping })),
  };
}
