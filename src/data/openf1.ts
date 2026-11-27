// OpenF1 client: one shared, throttled request queue with retries.
//
// OpenF1's free tier allows 3 requests/second and 30/minute (openf1.org,
// checked Nov 2026). Every request goes through `queue`, which waits until both
// windows have room. A rate-limited reply may arrive without CORS headers, which
// the browser reports as a plain network failure, so network failures are
// retried with backoff too.

import { cacheGet, cachePut } from './cache';

export const API = 'https://api.openf1.org/v1/';
const PER_SECOND = 3;
const PER_MINUTE = 30;
const RETRY_DELAYS_MS = [2000, 6000, 15000];

export class OpenF1Error extends Error {
  constructor(message: string, readonly kind: 'network' | 'rate' | 'live' | 'notfound' | 'server') {
    super(message);
  }
}

export type Status = (msg: string) => void;

const sent: number[] = [];
let chain: Promise<unknown> = Promise.resolve();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitForSlot(onStatus?: Status): Promise<void> {
  for (;;) {
    const now = Date.now();
    while (sent.length && now - sent[0] > 60000) sent.shift();
    const lastSecond = sent.filter((x) => now - x < 1000).length;
    if (lastSecond < PER_SECOND && sent.length < PER_MINUTE) {
      sent.push(now);
      return;
    }
    const wait =
      sent.length >= PER_MINUTE ? 60000 - (now - sent[0]) + 50 : 1000 - (now - sent[sent.length - PER_SECOND]) + 20;
    if (wait > 1500) onStatus?.(`Waiting ${Math.ceil(wait / 1000)} s to stay within OpenF1's rate limit…`);
    await sleep(Math.max(20, wait));
  }
}

async function fetchOnce(url: string, onStatus?: Status): Promise<unknown> {
  await waitForSlot(onStatus);
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch {
    throw new OpenF1Error("Couldn't reach OpenF1. Check your connection; if it's fine, the API may be rate-limiting us.", 'network');
  }
  if (res.status === 429) throw new OpenF1Error('OpenF1 says we are sending requests too fast.', 'rate');
  if (res.status === 401 || res.status === 403)
    throw new OpenF1Error(
      'OpenF1 is refusing free requests right now. This usually happens while a session is running live. Try again after the session ends.',
      'live',
    );
  if (res.status === 404) return [];
  if (!res.ok) throw new OpenF1Error(`OpenF1 returned an error (${res.status}). Try again in a minute.`, 'server');
  return res.json();
}

export interface GetOptions {
  /** How long to keep the cached copy; null = forever (finished sessions never change). */
  ttlMs?: number | null;
  onStatus?: Status;
}

/** GET an OpenF1 endpoint, e.g. get('laps', {session_key: 9908, driver_number: 1}). */
export async function get<T>(endpoint: string, query: Record<string, string | number>, opts: GetOptions = {}): Promise<T> {
  const qs = Object.entries(query)
    .map(([k, v]) => {
      // Keys may carry an operator, e.g. "date>=" — keep it unescaped, as OpenF1 expects.
      const m = /^(.*?)(>=|<=|>|<)?$/.exec(k)!;
      return `${encodeURIComponent(m[1])}${m[2] ?? '='}${encodeURIComponent(String(v))}`;
    })
    .join('&');
  const url = `${API}${endpoint}?${qs}`;
  const cached = await cacheGet<T>(url);
  if (cached !== undefined) return cached;

  const run = async (): Promise<T> => {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      try {
        const data = (await fetchOnce(url, opts.onStatus)) as T;
        await cachePut(url, data, opts.ttlMs === undefined ? null : opts.ttlMs);
        return data;
      } catch (e) {
        lastErr = e;
        const kind = e instanceof OpenF1Error ? e.kind : 'network';
        if (kind === 'live' || kind === 'notfound' || attempt === RETRY_DELAYS_MS.length) break;
        const delay = RETRY_DELAYS_MS[attempt];
        opts.onStatus?.(`OpenF1 didn't answer; retrying in ${delay / 1000} s…`);
        await sleep(delay);
      }
    }
    throw lastErr;
  };
  // Serialise all requests through one chain so the limiter sees them in order.
  const p = chain.then(run, run);
  chain = p.catch(() => undefined);
  return p;
}
