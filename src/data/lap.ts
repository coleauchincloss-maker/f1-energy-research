// Turning OpenF1 into the inputs the engine and the UI need.

import { get, type Status } from './openf1';
import { parseIsoUs } from '../lib/csv';
import { sessionCode, slug, type LapRef, type SessionCode } from '../lib/hash';
import type { LapSamples } from '../engine/types';
import { lapRadius } from './geometry';
import { loadSession } from '../hub/data';

export interface Meeting {
  meeting_key: number;
  meeting_name: string;
  circuit_short_name: string;
  circuit_key: number;
  country_name: string;
  date_start: string;
  year: number;
}

export interface Session {
  session_key: number;
  session_name: string;
  session_type: string;
  meeting_key: number;
  circuit_short_name: string;
  circuit_key: number;
  date_start: string;
  date_end: string;
  year: number;
}

export interface Driver {
  driver_number: number;
  name_acronym: string;
  full_name: string;
  broadcast_name: string;
  last_name?: string;
  team_name: string;
  team_colour: string | null;
}

export interface Lap {
  lap_number: number;
  driver_number: number;
  date_start: string | null;
  lap_duration: number | null;
  is_pit_out_lap: boolean;
  i1_speed: number | null;
  i2_speed: number | null;
  st_speed: number | null;
}

interface CarRow {
  date: string;
  speed: number;
  throttle: number;
  brake: number;
  n_gear: number;
  drs: number;
}

interface LocRow {
  date: string;
  x: number;
  y: number;
  z: number;
}

export const SEASONS = [2026, 2025, 2024, 2023];

const HOUR = 3600 * 1000;

/** Lists for a season still in progress can change; finished sessions never do. */
function ttlForYear(year: number): number | null {
  return year >= new Date().getUTCFullYear() ? 6 * HOUR : null;
}

function ttlForSession(s: Session): number | null {
  const end = Date.parse(s.date_end);
  return Number.isFinite(end) && Date.now() - end < 3 * HOUR ? 10 * 60 * 1000 : null;
}

export async function listMeetings(year: number, onStatus?: Status): Promise<Meeting[]> {
  const rows = await get<Meeting[]>('meetings', { year }, { ttlMs: ttlForYear(year), onStatus });
  return rows
    .filter((m) => !/test/i.test(m.meeting_name))
    .filter((m) => Date.parse(m.date_start) < Date.now())
    .sort((a, b) => a.date_start.localeCompare(b.date_start));
}

export async function listSessions(meetingKey: number, year: number, onStatus?: Status): Promise<Session[]> {
  const rows = await get<Session[]>('sessions', { meeting_key: meetingKey }, { ttlMs: ttlForYear(year), onStatus });
  return rows
    .filter((s) => sessionCode(s.session_name) !== null && Date.parse(s.date_start) < Date.now())
    .sort((a, b) => a.date_start.localeCompare(b.date_start));
}

export async function listDrivers(s: Session, onStatus?: Status): Promise<Driver[]> {
  const rows = await get<Driver[]>('drivers', { session_key: s.session_key }, { ttlMs: ttlForSession(s), onStatus });
  const seen = new Set<number>();
  return rows
    .filter((d) => (seen.has(d.driver_number) ? false : (seen.add(d.driver_number), true)))
    .sort((a, b) => a.driver_number - b.driver_number);
}

/** Every driver's laps in a session (one request, ~150 KB, cached). */
export async function listSessionLaps(s: Session, onStatus?: Status): Promise<Lap[]> {
  const rows = await get<Lap[]>('laps', { session_key: s.session_key }, { ttlMs: ttlForSession(s), onStatus });
  return rows.sort((a, b) => a.driver_number - b.driver_number || a.lap_number - b.lap_number);
}

export function lapsOf(all: Lap[], driver: number): Lap[] {
  return all.filter((l) => l.driver_number === driver);
}

/** Driver numbers ordered by their best lap (no time = last). */
export function driversByPace(all: Lap[], drivers: Driver[]): { driver: Driver; best: Lap | null }[] {
  return drivers
    .map((d) => ({ driver: d, best: fastestLap(lapsOf(all, d.driver_number)) }))
    .sort((a, b) => (a.best?.lap_duration ?? 1e9) - (b.best?.lap_duration ?? 1e9));
}

/** Laps with a time and a start, not an out-lap. */
export function timedLaps(laps: Lap[]): Lap[] {
  return laps.filter((l) => l.lap_duration !== null && l.date_start !== null && !l.is_pit_out_lap);
}

export function fastestLap(laps: Lap[]): Lap | null {
  let best: Lap | null = null;
  for (const l of timedLaps(laps)) if (best === null || l.lap_duration! < best.lap_duration!) best = l;
  return best;
}

export interface LoadedLap {
  /** from the hub's precomputed data, when available */
  hub?: { rho: number | null; cda: number | null };
  ref: LapRef;
  meeting: Meeting;
  session: Session;
  driver: Driver;
  lap: Lap;
  isFastest: boolean;
  samples: LapSamples;
  /** Car position, time-aligned to samples.t (same clock, seconds from lap start). */
  loc: { t: number[]; x: number[]; y: number[] };
  drs: number[];
}

function iso(us: number): string {
  // OpenF1 accepts ISO times without a zone (UTC). Keep millisecond precision.
  return new Date(Math.floor(us / 1000)).toISOString().replace('Z', '');
}

export async function loadTelemetry(session: Session, driver: number, lap: Lap, onStatus?: Status) {
  const t0 = parseIsoUs(lap.date_start!);
  const t1 = t0 + Math.round(lap.lap_duration! * 1e6);
  const q = { session_key: session.session_key, driver_number: driver, 'date>=': iso(t0), 'date<=': iso(t1) };
  const ttl = ttlForSession(session);
  onStatus?.('Loading car telemetry…');
  const car = await get<CarRow[]>('car_data', q, { ttlMs: ttl, onStatus });
  onStatus?.('Loading car positions…');
  const pos = await get<LocRow[]>('location', q, { ttlMs: ttl, onStatus });

  car.sort((a, b) => a.date.localeCompare(b.date));
  pos.sort((a, b) => a.date.localeCompare(b.date));
  const samples: LapSamples = { t: [], speed: [], throttle: [], brake: [] };
  const drs: number[] = [];
  for (const r of car) {
    samples.t.push((parseIsoUs(r.date) - t0) / 1e6);
    samples.speed.push(r.speed);
    samples.throttle.push(r.throttle);
    samples.brake.push(r.brake);
    drs.push(r.drs);
  }
  const loc = { t: [] as number[], x: [] as number[], y: [] as number[] };
  for (const r of pos) {
    if (r.x === 0 && r.y === 0) continue; // OpenF1 sends 0,0 before the car is located
    loc.t.push((parseIsoUs(r.date) - t0) / 1e6);
    loc.x.push(r.x);
    loc.y.push(r.y);
  }
  samples.radius = lapRadius(samples.t, samples.speed, loc);
  return { samples, loc, drs };
}

/** The hub's precomputed session (if any): its measured air density and session-wide drag area. */
async function hubSession(year: number, key: number): Promise<{ rho: number | null; cda: number | null }> {
  try {
    const s = await loadSession(year, key);
    return { rho: s.weather?.rho ?? null, cda: s.drag?.reliable ? s.drag.cda : null };
  } catch {
    return { rho: null, cda: null };
  }
}

/** Resolve a link (#2026-monza-q-1-l14) to OpenF1 objects and load the lap. */
export async function loadLapRef(ref: LapRef, onStatus?: Status): Promise<LoadedLap> {
  onStatus?.(`Finding ${ref.year} ${ref.circuit}…`);
  const meetings = await listMeetings(ref.year, onStatus);
  const meeting = meetings.find((m) => slug(m.circuit_short_name) === ref.circuit);
  if (!meeting) throw new Error(`No ${ref.year} race at "${ref.circuit}" in OpenF1.`);
  const sessions = await listSessions(meeting.meeting_key, ref.year, onStatus);
  const session = sessions.find((s) => sessionCode(s.session_name) === ref.session);
  if (!session) throw new Error(`No ${sessionLabel(ref.session)} session at ${meeting.meeting_name} ${ref.year}.`);
  onStatus?.('Loading drivers and laps…');
  const drivers = await listDrivers(session, onStatus);
  const driver = drivers.find((d) => d.driver_number === ref.driver);
  if (!driver) throw new Error(`Car #${ref.driver} didn't take part in that session.`);
  const laps = lapsOf(await listSessionLaps(session, onStatus), ref.driver);
  const fastest = fastestLap(laps);
  const lap = ref.lap === null ? fastest : laps.find((l) => l.lap_number === ref.lap) ?? null;
  if (!lap) throw new Error(ref.lap === null ? `${driver.name_acronym} has no timed lap in that session.` : `${driver.name_acronym} has no lap ${ref.lap} in that session.`);
  if (lap.lap_duration === null || lap.date_start === null)
    throw new Error(`Lap ${lap.lap_number} has no lap time in OpenF1 (often an in- or out-lap). Pick another lap.`);
  const tel = await loadTelemetry(session, ref.driver, lap, onStatus);
  return {
    ref: { ...ref, lap: lap.lap_number },
    meeting,
    session,
    driver,
    lap,
    isFastest: fastest?.lap_number === lap.lap_number,
    hub: await hubSession(ref.year, session.session_key),
    ...tel,
  };
}

export function sessionLabel(code: SessionCode): string {
  return { fp1: 'FP1', fp2: 'FP2', fp3: 'FP3', sq: 'Sprint Qualifying', s: 'Sprint', q: 'Qualifying', r: 'Race' }[code];
}

export function sessionShort(code: SessionCode): string {
  return { fp1: 'FP1', fp2: 'FP2', fp3: 'FP3', sq: 'SQ', s: 'S', q: 'Q', r: 'R' }[code];
}

export function lapTime(s: number | null): string {
  if (s === null) return '—';
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(3).padStart(6, '0')}`;
}
