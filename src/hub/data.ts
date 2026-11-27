// Loads the precomputed hub data published with the site (public/data → /data).

import type { HubIndex, MeetingIndex, SeasonData, SessionData } from './types';

const BASE = `${import.meta.env.BASE_URL}data/`;
const memo = new Map<string, Promise<unknown>>();

async function load<T>(path: string): Promise<T> {
  if (!memo.has(path)) {
    const p = fetch(BASE + path, { cache: path === 'index.json' ? 'no-cache' : 'default' }).then((r) => {
      if (!r.ok) throw new Error(r.status === 404 ? 'not-built' : `Couldn't load data (${r.status}).`);
      return r.json();
    });
    p.catch(() => memo.delete(path));
    memo.set(path, p);
  }
  return memo.get(path) as Promise<T>;
}

export const loadIndex = () => load<HubIndex>('index.json');
export const loadSession = (year: number, key: number) => load<SessionData>(`${year}/${key}.json`);
export const loadSeason = (year: number) => load<SeasonData>(`${year}/season.json`);

export function seasonsOf(ix: HubIndex): number[] {
  return Object.keys(ix.seasons)
    .map(Number)
    .filter((y) => ix.seasons[y].some((m) => m.sessions.some((s) => s.built)))
    .sort((a, b) => b - a);
}

/** Most recent meeting with its race or qualifying processed (else any processed session). */
export function latestMeeting(ix: HubIndex): { year: number; meeting: MeetingIndex } | null {
  return latestWhere(ix, (m) => m.sessions.some((s) => s.built && (s.code === 'r' || s.code === 'q'))) ?? latestWhere(ix, (m) => m.sessions.some((s) => s.built));
}

function latestWhere(ix: HubIndex, ok: (m: MeetingIndex) => boolean): { year: number; meeting: MeetingIndex } | null {
  let best: { year: number; meeting: MeetingIndex } | null = null;
  for (const [y, ms] of Object.entries(ix.seasons)) {
    for (const m of ms) {
      if (!ok(m)) continue;
      if (!best || m.start > best.meeting.start) best = { year: Number(y), meeting: m };
    }
  }
  return best;
}

export function findMeeting(ix: HubIndex, year: number, slugOrKey: string): MeetingIndex | null {
  const ms = ix.seasons[year] ?? [];
  return ms.find((m) => String(m.key) === slugOrKey || slugify(m.circuit) === slugOrKey) ?? null;
}

export function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
