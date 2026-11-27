// Plain-words error messages, including OpenF1's live-session lockout.
//
// While any F1 session is running, OpenF1 refuses ALL free requests (past
// seasons too) with a 401 that carries no CORS headers, so the browser only
// sees "network error". To tell users what's going on we keep a copy of the
// current season's session times and check whether one is running now.

import { API, OpenF1Error, get } from '../data/openf1';
import { cacheGetStale } from '../data/cache';
import type { Session } from '../data/lap';

let liveUntil: Date | null = null;
let liveName = '';

/** Fetch and cache this season's schedule while we can (call once at start-up). */
export async function primeSchedule(): Promise<void> {
  const year = new Date().getUTCFullYear();
  try {
    await get<Session[]>('sessions', { year }, { ttlMs: 6 * 3600 * 1000 });
  } catch {
    /* ignore — only used to explain errors */
  }
  await refreshLive();
}

export async function refreshLive(): Promise<void> {
  const year = new Date().getUTCFullYear();
  const rows = await cacheGetStale<Session[]>(`${API}sessions?year=${year}`);
  liveUntil = null;
  if (!rows) return;
  const now = Date.now();
  for (const s of rows) {
    const a = Date.parse(s.date_start);
    const b = Date.parse(s.date_end);
    // OpenF1 lifts the lock shortly after the session; allow 30 min of slack.
    if (a - 15 * 60e3 <= now && now <= b + 30 * 60e3) {
      liveUntil = new Date(b + 30 * 60e3);
      liveName = `${s.circuit_short_name} ${s.session_name}`;
    }
  }
}

export function liveLockMessage(): string | null {
  if (!liveUntil) return null;
  const t = liveUntil.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `A Formula 1 session is running (${liveName}). While it's live, OpenF1 blocks all free access, past races included. Try again after about ${t}. Laps you've already opened still work from the cache.`;
}

export function friendlyError(e: unknown): string {
  const live = liveLockMessage();
  if (e instanceof OpenF1Error) {
    if (e.kind === 'network' || e.kind === 'live') return live ?? (e.kind === 'live' ? e.message : `${e.message} If an F1 session is live right now, OpenF1 blocks free access until it ends.`);
    return e.message;
  }
  if (e instanceof Error) return e.message;
  return 'Something went wrong loading this lap.';
}
