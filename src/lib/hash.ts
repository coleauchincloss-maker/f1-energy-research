// Shareable links: the current selection lives in the URL hash.
//
//   #2026-monza-q-1-l14            one lap (season-circuit-session-driver-lap)
//   #2026-monza-q-1                same, fastest lap
//   #2026-monza-q-1-l14,2025-monza-q-1   compare two laps
//   #how                           the "How it works" tab

export type SessionCode = 'fp1' | 'fp2' | 'fp3' | 'sq' | 's' | 'q' | 'r';
export const SESSION_CODES: SessionCode[] = ['fp1', 'fp2', 'fp3', 'sq', 's', 'q', 'r'];

export interface LapRef {
  year: number;
  /** circuit_short_name, slugified (e.g. "monza", "yas-marina") */
  circuit: string;
  session: SessionCode;
  driver: number;
  /** lap number, or null for "fastest lap" */
  lap: number | null;
}

export interface AppState {
  tab: 'lap' | 'how';
  laps: LapRef[];
}

export function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** OpenF1 session_name → code used in links. */
export function sessionCode(name: string): SessionCode | null {
  const n = name.toLowerCase().trim();
  if (n === 'practice 1') return 'fp1';
  if (n === 'practice 2') return 'fp2';
  if (n === 'practice 3') return 'fp3';
  if (n === 'qualifying') return 'q';
  if (n === 'sprint qualifying' || n === 'sprint shootout') return 'sq';
  if (n === 'sprint') return 's';
  if (n === 'race') return 'r';
  return null;
}

export function encodeLap(r: LapRef): string {
  return `${r.year}-${slug(r.circuit)}-${r.session}-${r.driver}` + (r.lap === null ? '' : `-l${r.lap}`);
}

export function decodeLap(s: string): LapRef | null {
  const parts = s.split('-').filter(Boolean);
  if (parts.length < 4) return null;
  const year = Number(parts[0]);
  if (!/^\d{4}$/.test(parts[0])) return null;
  let end = parts.length;
  let lap: number | null = null;
  const last = parts[end - 1];
  if (/^l\d+$/.test(last)) {
    lap = Number(last.slice(1));
    end -= 1;
  }
  const drv = parts[end - 1];
  const ses = parts[end - 2] as SessionCode;
  if (!/^\d+$/.test(drv) || !SESSION_CODES.includes(ses)) return null;
  const circuit = parts.slice(1, end - 2).join('-');
  if (!circuit) return null;
  return { year, circuit, session: ses, driver: Number(drv), lap };
}

export function encodeState(st: AppState): string {
  if (st.tab === 'how') return '#how';
  if (st.laps.length === 0) return '';
  return '#' + st.laps.slice(0, 2).map(encodeLap).join(',');
}

export function decodeState(hash: string): AppState {
  const h = decodeURIComponent(hash.replace(/^#/, '')).trim().toLowerCase();
  if (h === 'how') return { tab: 'how', laps: [] };
  const laps = h
    .split(',')
    .map((p) => decodeLap(p.trim()))
    .filter((x): x is LapRef => x !== null)
    .slice(0, 2);
  return { tab: 'lap', laps };
}
