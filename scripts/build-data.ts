// Build the hub's precomputed data from OpenF1.
//
//   npx vite-node scripts/build-data.ts -- --out public/data --budget 40
//
// Fetches each finished session once (newest first), runs the clipping
// analysis on every driver's fastest qualifying lap, and writes compact JSON:
//   <out>/index.json                 calendar, sessions, winners, poles
//   <out>/<year>/<session_key>.json  one session
//   <out>/<year>/season.json         standings and per-driver roll-up
// Sessions already built are skipped (rebuilt once if first built soon after
// they ended, when OpenF1 may still have been filling in). Stops when the time
// budget is used up, or cleanly if OpenF1 is locked for a live session; the
// next run carries on. Runs in GitHub Actions on a schedule.

import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { get, OpenF1Error } from '../src/data/openf1';
import { parseIsoUs } from '../src/lib/csv';
import { sessionCode, type SessionCode } from '../src/lib/hash';
import { analyze, sessionDrag, type LapResult, type LapSamples } from '../src/engine';
import { lapRadius } from '../src/data/geometry';
import { regsFor } from '../src/config/regs';
import { cornersFor } from '../src/config/corners';
import * as T from '../src/hub/transform';
import { DATA_VERSION, type HubIndex, type MeetingIndex, type SessionData } from '../src/hub/types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const args = process.argv.slice(2);
const arg = (name: string, dflt: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const OUT = arg('out', 'public/data');
const BUDGET_MS = Number(arg('budget', '40')) * 60 * 1000;
const YEARS = arg('years', '2023-2026')
  .split('-')
  .map(Number);
const FIRST = YEARS[0];
const LAST = Math.min(YEARS[YEARS.length - 1], new Date().getUTCFullYear());
const MAX_SESSIONS = Number(arg('max-sessions', '1000'));
const ONLY = arg('only', '')
  .split(',')
  .filter(Boolean)
  .map(Number); // e.g. --only 9908,11357: build just these sessions (testing)
const STARTED = Date.now();
const HOUR = 3600e3;

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
const write = (path: string, data: unknown) => {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, JSON.stringify(data));
};
const readJson = <X>(path: string): X | null => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as X;
  } catch {
    return null;
  }
};

class Stop extends Error {}

async function api<X = Row[]>(endpoint: string, q: Record<string, string | number>): Promise<X> {
  try {
    return await get<X>(endpoint, q, { ttlMs: 0 });
  } catch (e) {
    if (e instanceof OpenF1Error && e.kind === 'live') throw new Stop('OpenF1 is locked for a live session; stopping. The next run will carry on.');
    throw e;
  }
}

async function buildSession(s: Row, m: Row, code: SessionCode): Promise<SessionData> {
  const sk = s.session_key;
  const q = { session_key: sk };
  const isRace = code === 'r' || code === 's';
  const isQuali = code === 'q' || code === 'sq';

  const driverRows = await api('drivers', q);
  const resultRows = await api('session_result', q);
  const lapRows = await api('laps', q);
  const stintRows = await api('stints', q);
  const pitRows = await api('pit', q);
  const rcRows = await api('race_control', q);
  const wxRows = await api('weather', q);
  const posRows = isRace ? await api('position', q) : [];
  const otRows = isRace ? await api('overtakes', q) : [];
  const champD = isRace ? await api('championship_drivers', q) : [];
  const champT = isRace ? await api('championship_teams', q) : [];
  const gridRows = isQuali ? await api('starting_grid', q) : [];

  const wx = T.weather(asList(wxRows));
  const data: SessionData = {
    v: DATA_VERSION,
    key: sk,
    meeting: m.meeting_key,
    year: s.year,
    code,
    name: s.session_name,
    meetingName: m.meeting_name,
    circuit: s.circuit_short_name,
    circuitKey: s.circuit_key,
    country: s.country_name,
    start: s.date_start,
    end: s.date_end,
    builtAt: new Date().toISOString(),
    drivers: T.drivers(asList(driverRows)),
    results: T.results(asList(resultRows)),
    grid: isQuali
      ? asList(gridRows)
          .map((g) => ({ n: g.driver_number, pos: g.position, time: typeof g.lap_duration === 'number' ? g.lap_duration : null }))
          .sort((a, b) => a.pos - b.pos)
      : null,
    laps: T.lapTable(asList(lapRows)),
    positions: isRace ? T.positionsByLap(asList(posRows), asList(lapRows)) : null,
    stints: T.stints(asList(stintRows)),
    pits: T.pits(asList(pitRows)),
    control: T.control(asList(rcRows)),
    weather: wx,
    overtakes: isRace ? T.overtakes(asList(otRows)) : null,
    clipping: null,
    standings: isRace ? T.standings(asList(champD), asList(champT)) : null,
  };

  if (isQuali) {
    const c = await clipping(s, asList(lapRows), wx?.rho ?? null);
    data.clipping = c.rows;
    data.drag = c.drag;
    data.trace = c.trace;
  }
  return data;
}

function asList(x: unknown): Row[] {
  return Array.isArray(x) ? (x as Row[]) : [];
}

/** Clipping analysis on every driver's fastest lap in the session.
 *
 * 1. Fetch each driver's fastest lap (speed etc. plus car positions) and work
 *    out the turning radius, so flat-out curves are left out of the fit.
 * 2. Fit one drag area across all those laps (sessionDrag). If it passes its
 *    checks, re-run every lap with it, so drivers are compared on the same
 *    drag and only power differs. Otherwise keep each lap's own fit (and its
 *    reliability flag).
 * 3. Record time spent slowing at full throttle (needs no drag area), the
 *    main 2026 measure, and a compact pole-lap trace.
 */
async function clipping(s: Row, lapRows: Row[], rho: number | null) {
  const regs = regsFor(s.year);
  const corners = cornersFor(s.circuit_key);
  const params = { mass: regs.mass_kg.value, mguk_kw: regs.mguk_kw.value, rho: rho ?? undefined };
  const best = new Map<number, Row>();
  for (const l of lapRows) {
    if (typeof l.lap_duration !== 'number' || !l.date_start || l.is_pit_out_lap) continue;
    const cur = best.get(l.driver_number);
    if (!cur || l.lap_duration < cur.lap_duration) best.set(l.driver_number, l);
  }
  const laps: { n: number; l: Row; samples: LapSamples }[] = [];
  for (const [n, l] of [...best.entries()].sort((a, b) => a[1].lap_duration - b[1].lap_duration)) {
    const t0 = parseIsoUs(l.date_start);
    const t1 = t0 + Math.round(l.lap_duration * 1e6);
    const iso = (us: number) => new Date(Math.floor(us / 1000)).toISOString().replace('Z', '');
    const q = { session_key: s.session_key, driver_number: n, 'date>=': iso(t0), 'date<=': iso(t1) };
    const car = asList(await api('car_data', q));
    const pos = asList(await api('location', q)).filter((r) => r.x || r.y);
    car.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    pos.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    if (car.length < 50) continue;
    const t = car.map((r) => (parseIsoUs(r.date) - t0) / 1e6);
    const speed = car.map((r) => r.speed);
    const radius = lapRadius(t, speed, {
      t: pos.map((r) => (parseIsoUs(r.date) - t0) / 1e6),
      x: pos.map((r) => r.x),
      y: pos.map((r) => r.y),
    });
    laps.push({ n, l, samples: { t, speed, throttle: car.map((r) => r.throttle), brake: car.map((r) => r.brake), radius } });
  }
  const first: { n: number; l: Row; samples: LapSamples; res: LapResult }[] = [];
  for (const x of laps) {
    try {
      first.push({ ...x, res: analyze(x.samples, params, corners) });
    } catch (e) {
      log(`  clipping: car ${x.n} skipped (${(e as Error).message})`);
    }
  }
  const sd = sessionDrag(first.map((x) => x.res), params);
  const useSession = sd.reliable && sd.cda !== null;
  const rows = first.map((x) => {
    const res = useSession ? analyze(x.samples, { ...params, cda: sd.cda }, corners) : x.res;
    return { x, res };
  });
  const pole = rows[0];
  return {
    rows: rows.map(({ x, res }) => T.clipRow(x.n, x.l.lap_number, x.l.lap_duration, res, useSession ? 'session' : 'lap')),
    drag: { cda: sd.cda === null ? null : Math.round(sd.cda * 1000) / 1000, reliable: sd.reliable, laps: sd.laps, spread: sd.spread === null ? null : Math.round(sd.spread * 100) / 100 },
    trace: pole ? T.poleTrace(pole.x.n, pole.x.l.lap_number, pole.x.l.lap_duration, pole.res) : null,
  };
}

async function main() {
  const indexPath = join(OUT, 'index.json');
  const index: HubIndex = readJson<HubIndex>(indexPath) ?? { v: DATA_VERSION, updated: '', seasons: {} };
  const now = Date.now();
  const todo: { s: Row; m: Row; code: SessionCode; prio: number }[] = [];
  const meetingRows = new Map<number, Row>();

  try {
    for (let year = LAST; year >= FIRST; year--) {
      const meetings = asList(await api('meetings', { year })).filter((m) => !/test/i.test(m.meeting_name));
      const sessions = asList(await api('sessions', { year }));
      meetings.sort((a, b) => String(a.date_start).localeCompare(String(b.date_start)));
      const list: MeetingIndex[] = meetings.map((m, i) => {
        meetingRows.set(m.meeting_key, m);
        const prev = index.seasons[year]?.find((x) => x.key === m.meeting_key);
        const ss = sessions
          .filter((s) => s.meeting_key === m.meeting_key && !s.is_cancelled && sessionCode(s.session_name))
          .sort((a, b) => String(a.date_start).localeCompare(String(b.date_start)));
        return {
          key: m.meeting_key,
          name: m.meeting_name,
          official: m.meeting_official_name ?? null,
          circuit: m.circuit_short_name,
          circuitKey: m.circuit_key,
          country: m.country_name,
          start: m.date_start,
          end: m.date_end ?? ss[ss.length - 1]?.date_end ?? m.date_start,
          round: i + 1,
          sessions: ss.map((s) => ({
            key: s.session_key,
            code: sessionCode(s.session_name)!,
            name: s.session_name,
            start: s.date_start,
            end: s.date_end,
            built: existsSync(join(OUT, String(year), `${s.session_key}.json`)),
          })),
          winner: prev?.winner ?? null,
          pole: prev?.pole ?? null,
        };
      });
      index.seasons[year] = list;
      for (const s of sessions) {
        const code = sessionCode(s.session_name);
        if (!code || s.is_cancelled || !meetingRows.has(s.meeting_key)) continue;
        const end = Date.parse(s.date_end);
        if (!(end + 0.5 * HOUR < now)) continue; // not finished (plus settling time)
        if (ONLY.length && !ONLY.includes(s.session_key)) continue;
        const file = join(OUT, String(year), `${s.session_key}.json`);
        const have = readJson<SessionData>(file);
        const stale = have && Date.parse(have.builtAt) < end + 6 * HOUR && now > end + 6 * HOUR;
        // A new data version only changes the qualifying analysis; other sessions stay as they are.
        const outdated = have && have.v < DATA_VERSION && (code === 'q' || code === 'sq');
        if (have && !stale && !outdated && !ONLY.length) continue;
        todo.push({ s, m: meetingRows.get(s.meeting_key)!, code, prio: end });
      }
    }
  } catch (e) {
    if (e instanceof Stop) {
      log(e.message);
      return;
    }
    throw e;
  }

  todo.sort((a, b) => b.prio - a.prio); // newest first
  log(`${todo.length} session(s) to build`);
  let built = 0;
  for (const job of todo) {
    if (Date.now() - STARTED > BUDGET_MS || built >= MAX_SESSIONS) {
      log(built >= MAX_SESSIONS ? 'Session limit reached.' : 'Time budget used; the next run will carry on.');
      break;
    }
    const label = `${job.s.year} ${job.m.meeting_name} ${job.s.session_name} (${job.s.session_key})`;
    try {
      log(`building ${label}`);
      const data = await buildSession(job.s, job.m, job.code);
      write(join(OUT, String(job.s.year), `${job.s.session_key}.json`), data);
      built++;
      finish(index, indexPath); // keep the site usable while a long backfill runs
    } catch (e) {
      if (e instanceof Stop) {
        log(e.message);
        break;
      }
      log(`  failed: ${(e as Error).message}`);
    }
  }

  finish(index, indexPath);
  log(`done: built ${built}, ${todo.length - built} left`);
}


/** Headlines, season roll-ups and the index, from whatever is on disk. */
function finish(index: HubIndex, indexPath: string) {
  for (const [year, meetings] of Object.entries(index.seasons)) {
    const dir = join(OUT, year);
    const byKey = new Map<number, SessionData>();
    if (existsSync(dir)) {
      for (const f of readdirSync(dir)) {
        if (!/^\d+\.json$/.test(f)) continue;
        const d = readJson<SessionData>(join(dir, f));
        if (d) byKey.set(d.key, d);
      }
    }
    for (const m of meetings) {
      for (const s of m.sessions) s.built = byKey.has(s.key);
      T.meetingHeadlines(m, m.sessions.map((s) => byKey.get(s.key)).filter((x): x is SessionData => !!x));
    }
    if (byKey.size) write(join(dir, 'season.json'), T.seasonRollup(Number(year), meetings, byKey));
  }
  index.updated = new Date().toISOString();
  index.v = DATA_VERSION;
  write(indexPath, index);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
