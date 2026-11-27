import { useEffect, useState, type ReactNode } from 'react';
import type { DriverInfo } from '../types';
import { slugify } from '../data';

export function PageHead({ title, sub, kicker, right }: { title: string; sub?: ReactNode; kicker?: ReactNode; right?: ReactNode }) {
  return (
    <div className="page-head">
      <div style={{ minWidth: 0 }}>
        {kicker && <div className="kicker">{kicker}</div>}
        <h2 className="page-title">{title}</h2>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

/** Team colour as an identity mark next to text (text itself stays in text colours). */
export function TeamDot({ colour }: { colour: string | null }) {
  return <span className="team-dot" style={{ background: colour ? `#${colour}` : 'var(--text-3)' }} aria-hidden />;
}

export function DriverName({ d, year, full = false }: { d: DriverInfo | undefined; year: number; full?: boolean }) {
  if (!d) return <span>—</span>;
  return (
    <a className="driver-link" href={`#/driver/${year}/${d.n}`}>
      <TeamDot colour={d.colour} />
      <span className="driver-code">{d.code}</span>
      {full && <span className="driver-full"> {d.name}</span>}
    </a>
  );
}

export function TeamName({ team, colour, year }: { team: string; colour: string | null; year: number }) {
  return (
    <a className="driver-link" href={`#/team/${year}/${slugify(team)}`}>
      <TeamDot colour={colour} />
      {team}
    </a>
  );
}

export function fmtLap(s: number | null | undefined): string {
  if (s === null || s === undefined || !Number.isFinite(s)) return '—';
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return m ? `${m}:${r.toFixed(3).padStart(6, '0')}` : r.toFixed(3);
}

export function fmtRaceTime(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s - h * 3600) / 60);
  const r = s - h * 3600 - m * 60;
  return `${h}:${String(m).padStart(2, '0')}:${r.toFixed(3).padStart(6, '0')}`;
}

export function fmtGap(g: number | string | null | undefined): string {
  if (g === null || g === undefined) return '';
  if (typeof g === 'string') return g;
  return g === 0 ? '' : `+${g.toFixed(3)}`;
}

export function fmtDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }): string {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString(undefined, opts) : '';
}

export function ordinal(n: number | null): string {
  return n === null ? '—' : `P${n}`;
}

export type Async<T> = { state: 'loading' } | { state: 'ready'; data: T } | { state: 'error'; msg: string };

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): Async<T> {
  const [st, setSt] = useState<Async<T>>({ state: 'loading' });
  useEffect(() => {
    let live = true;
    setSt({ state: 'loading' });
    fn()
      .then((data) => live && setSt({ state: 'ready', data }))
      .catch((e: Error) => live && setSt({ state: 'error', msg: e.message }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return st;
}

export function Loading({ what = 'Loading…' }: { what?: string }) {
  return (
    <div className="card status" role="status">
      <span className="spinner" aria-hidden /> {what}
    </div>
  );
}

export function NotReady({ msg }: { msg: string }) {
  const text =
    msg === 'not-built'
      ? "This hasn't been processed yet. New sessions appear within a few hours of finishing; older seasons are being filled in."
      : msg;
  return (
    <div className="card status" role="status">
      {text}
    </div>
  );
}

export const COMPOUND: Record<string, { label: string; cls: string }> = {
  SOFT: { label: 'S', cls: 'tyre-soft' },
  MEDIUM: { label: 'M', cls: 'tyre-medium' },
  HARD: { label: 'H', cls: 'tyre-hard' },
  INTERMEDIATE: { label: 'I', cls: 'tyre-inter' },
  WET: { label: 'W', cls: 'tyre-wet' },
};

export const SESSION_ORDER = ['fp1', 'fp2', 'fp3', 'sq', 's', 'q', 'r'];
export const SESSION_SHORT: Record<string, string> = { fp1: 'FP1', fp2: 'FP2', fp3: 'FP3', sq: 'Sprint Quali', s: 'Sprint', q: 'Qualifying', r: 'Race' };
