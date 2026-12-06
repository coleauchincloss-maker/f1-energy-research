// Hash routes for the hub. Old Telemetry Lab links (#2026-monza-q-1-l14) still work.
//
//   #/                         home
//   #/calendar/2026            season calendar
//   #/race/2026/monza[/q]      race weekend (optionally a session)
//   #/standings/2026           championship
//   #/driver/2026/1            driver season page
//   #/team/2026/mclaren        team season page
//   #/lab[/<lap refs>]         Telemetry Lab
//   #/how                      How it works

import { useEffect, useState } from 'react';
import type { SessionCode } from '../lib/hash';

export type Route =
  | { page: 'home' }
  | { page: 'calendar'; year: number | null }
  | { page: 'race'; year: number; meeting: string; session: SessionCode | null }
  | { page: 'standings'; year: number | null }
  | { page: 'driver'; year: number; n: number }
  | { page: 'team'; year: number; team: string }
  | { page: 'lab'; refs: string }
  | { page: 'how' }
  | { page: 'social'; year: number | null; key: number | null }
  | { page: 'newsletter'; year: number | null; key: number | null };

export function parseRoute(hash: string): Route {
  const h = decodeURIComponent(hash.replace(/^#/, ''));
  if (!h || h === '/') return { page: 'home' };
  if (h === 'how' || h === '/how') return { page: 'how' };
  if (!h.startsWith('/')) return { page: 'lab', refs: h }; // legacy lab links
  const p = h.slice(1).split('/').filter(Boolean);
  const year = (x: string | undefined) => (x && /^\d{4}$/.test(x) ? Number(x) : null);
  switch (p[0]) {
    case 'calendar':
      return { page: 'calendar', year: year(p[1]) };
    case 'standings':
      return { page: 'standings', year: year(p[1]) };
    case 'race':
      if (year(p[1]) && p[2]) return { page: 'race', year: year(p[1])!, meeting: p[2], session: (p[3] as SessionCode) ?? null };
      return { page: 'calendar', year: year(p[1]) };
    case 'driver':
      if (year(p[1]) && p[2]) return { page: 'driver', year: year(p[1])!, n: Number(p[2]) };
      break;
    case 'team':
      if (year(p[1]) && p[2]) return { page: 'team', year: year(p[1])!, team: p[2] };
      break;
    case 'lab':
      return { page: 'lab', refs: p.slice(1).join('/') };
    case 'how':
      return { page: 'how' };
    case 'newsletter':
      return { page: 'newsletter', year: year(p[1]), key: p[2] && /^\d+$/.test(p[2]) ? Number(p[2]) : null };
    case 'social':
      return { page: 'social', year: year(p[1]), key: p[2] && /^\d+$/.test(p[2]) ? Number(p[2]) : null };
  }
  return { page: 'home' };
}

export function href(r: Route): string {
  switch (r.page) {
    case 'home':
      return '#/';
    case 'calendar':
      return r.year ? `#/calendar/${r.year}` : '#/calendar';
    case 'standings':
      return r.year ? `#/standings/${r.year}` : '#/standings';
    case 'race':
      return `#/race/${r.year}/${r.meeting}${r.session ? `/${r.session}` : ''}`;
    case 'driver':
      return `#/driver/${r.year}/${r.n}`;
    case 'team':
      return `#/team/${r.year}/${r.team}`;
    case 'lab':
      return r.refs ? `#/lab/${r.refs}` : '#/lab';
    case 'how':
      return '#/how';
    case 'social':
      return r.year && r.key ? `#/social/${r.year}/${r.key}` : '#/social';
    case 'newsletter':
      return r.year && r.key ? `#/newsletter/${r.year}/${r.key}` : '#/newsletter';
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseRoute(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
