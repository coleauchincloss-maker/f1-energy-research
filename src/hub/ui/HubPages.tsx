import { useMemo, useState } from 'react';
import { latestMeeting, loadIndex, loadSeason, loadSession, seasonsOf, slugify } from '../data';
import type { DriverInfo, HubIndex, MeetingIndex, SeasonData, SessionData } from '../types';
import { LineChart, type LineSeries, type Role } from '../../charts/LineChart';
import { DriverName, Loading, NotReady, PageHead, TeamDot, TeamName, fmtDate, fmtLap, useAsync } from './common';
import { ClipLeaderboard, slowingEra } from './ClipLeaderboard';

const HL: Role[] = ['lapA', 'lapB', 's3'];

/* ───────────────────────────── Home ───────────────────────────── */

export function HomePage() {
  const ix = useAsync(loadIndex, []);
  if (ix.state === 'loading') return <Loading what="Loading the latest weekend…" />;
  if (ix.state === 'error') return <EmptyHub />;
  const latest = latestMeeting(ix.data);
  if (!latest) return <EmptyHub />;
  return <Home ix={ix.data} year={latest.year} m={latest.meeting} />;
}

function EmptyHub() {
  return (
    <main>
      <PageHead title="Pit Wall Lab" sub="Race results, strategy and telemetry analysis for every Formula 1 session since 2023." />
      <div className="card">
        <p>Session data is still being prepared. In the meantime the Telemetry Lab can load any lap live.</p>
        <a className="btn primary" href="#/lab">
          Open the Telemetry Lab
        </a>
      </div>
    </main>
  );
}

function Home({ ix, year, m }: { ix: HubIndex; year: number; m: MeetingIndex }) {
  const raceKey = m.sessions.find((s) => s.code === 'r' && s.built)?.key;
  const qKey = m.sessions.find((s) => s.code === 'q' && s.built)?.key;
  const race = useAsync(() => (raceKey ? loadSession(year, raceKey) : Promise.resolve(null)), [year, raceKey]);
  const q = useAsync(() => (qKey ? loadSession(year, qKey) : Promise.resolve(null)), [year, qKey]);
  const season = useAsync(() => loadSeason(year), [year]);
  const next = useMemo(() => {
    const now = new Date().toISOString();
    for (const y of Object.keys(ix.seasons).sort())
      for (const mm of ix.seasons[y]) if (mm.end > now) return { year: Number(y), m: mm };
    return null;
  }, [ix]);
  const slug = slugify(m.circuit);
  const r = race.state === 'ready' ? race.data : null;
  const qs = q.state === 'ready' ? q.data : null;

  return (
    <main>
      <section className="hero card">
        <div className="hero-text">
          <div className="kicker">
            Latest · {year} Round {m.round} · {fmtDate(m.end, { day: 'numeric', month: 'long' })}
          </div>
          <h2 className="hero-title">{m.name}</h2>
          <p className="page-sub">
            {m.circuit}, {m.country}
          </p>
          <div className="row-actions" style={{ marginTop: 12 }}>
            <a className="btn primary" href={`#/race/${year}/${slug}`}>
              Full weekend
            </a>
            {qKey && (
              <a className="btn" href={`#/race/${year}/${slug}/q`}>
                Qualifying + clipping
              </a>
            )}
          </div>
        </div>
        <div className="hero-cards">
          {r && <Podium s={r} year={year} />}
          {!r && m.pole && <div className="sub">Race not processed yet.</div>}
        </div>
      </section>

      <div className="grid-2">
        {qs?.clipping && qs.clipping.length > 0 && (
          <section className="card">
            <h2>Who was clipping in qualifying?</h2>
            <ClipHeadline s={qs} year={year} />
            <ClipLeaderboard s={qs} year={year} limit={6} />
            <a href={`#/race/${year}/${slug}/q`}>All drivers →</a>
          </section>
        )}
        {season.state === 'ready' && <StandingsSnapshot season={season.data} year={year} />}
      </div>

      <div className="grid-2">
        {next && (
          <section className="card">
            <h2>{next.m.start <= new Date().toISOString() ? 'This weekend' : 'Next up'}</h2>
            <p className="headline-sm">{next.m.name}</p>
            <p className="sub">
              {next.m.circuit} · {fmtDate(next.m.start, { weekday: 'short', day: 'numeric', month: 'long' })}
            </p>
            <ul className="plain">
              {next.m.sessions.map((s) => (
                <li key={s.key} className={s.built ? 'done' : ''}>
                  <span className="num">{new Date(s.start).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span> · {s.built ? <a href={`#/race/${next.year}/${slugify(next.m.circuit)}/${s.code}`}>{s.name} ✓</a> : s.name}
                </li>
              ))}
            </ul>
            <p className="sub">Times in your time zone. Results appear here a few hours after each session.</p>
          </section>
        )}
        <section className="card">
          <h2>Explore</h2>
          <div className="explore">
            <a href={`#/calendar/${year}`}>
              <b>Calendar</b>
              <span>Every race since 2023 with winners and poles</span>
            </a>
            <a href={`#/standings/${year}`}>
              <b>Standings</b>
              <span>Drivers' and constructors' championships, round by round</span>
            </a>
            <a href="#/lab">
              <b>Telemetry Lab</b>
              <span>Load any lap; see where the battery ran out</span>
            </a>
            <a href="#/how">
              <b>How it works</b>
              <span>The physics, a simulator, and the limits</span>
            </a>
          </div>
        </section>
      </div>
      <SeasonsStrip ix={ix} />
    </main>
  );
}

function Podium({ s, year }: { s: SessionData; year: number }) {
  const by = new Map(s.drivers.map((d) => [d.n, d]));
  const top = s.results.filter((r) => r.pos && r.pos <= 3);
  return (
    <div className="podium" aria-label="Podium">
      {top.map((r) => {
        const d = by.get(r.n);
        return (
          <a key={r.n} className={`podium-step p${r.pos}`} href={`#/driver/${year}/${r.n}`}>
            <span className="podium-pos">P{r.pos}</span>
            <span className="podium-name">
              <TeamDot colour={d?.colour ?? null} /> {d?.last ?? r.n}
            </span>
            <span className="podium-team">{d?.team}</span>
          </a>
        );
      })}
    </div>
  );
}

function ClipHeadline({ s, year }: { s: SessionData; year: number }) {
  const rows = s.clipping ?? [];
  const by = new Map(s.drivers.map((d) => [d.n, d]));
  const worst = rows.filter((r) => r.worst).sort((a, b) => a.worst!.kw - b.worst!.kw)[0];
  const clippers = rows.filter((r) => r.clipping > 0).length;
  const reliable = rows.filter((r) => r.reliable).length;
  if (slowingEra(year) && rows.some((r) => typeof r.slowS === 'number')) {
    const slowers = rows.filter((r) => r.slowS > 0);
    const most = [...rows].sort((a, b) => (b.slowS ?? 0) - (a.slowS ?? 0))[0];
    const ev = most?.slow?.[0];
    if (!slowers.length) return <p className="headline-sm">No driver lost speed at full throttle on a straight.</p>;
    return (
      <p className="headline-sm">
        {slowers.length} of {rows.length} drivers lost speed at full throttle, a sign of the battery running out. Most:{' '}
        <a href={`#/driver/${year}/${most.n}`}>{by.get(most.n)?.last}</a>, <span className="clip-text">{most.slowS.toFixed(1)} s</span>
        {ev ? (
          <>
            {' '}
            (longest into {ev.name}, {ev.from}→{ev.to} km/h)
          </>
        ) : null}
        .
      </p>
    );
  }
  if (reliable < rows.length / 2)
    return (
      <p className="sub">
        <b>Not enough clean straights at this track to call clipping with confidence</b> ({reliable} of {rows.length} laps passed the
        reliability check). The per-driver figures below are rough.
      </p>
    );
  if (!worst) return <p className="sub">No driver's power faded late on a long straight.</p>;
  return (
    <p className="headline-sm">
      {clippers} of {rows.length} drivers clipped somewhere. Biggest fade:{' '}
      <a href={`#/driver/${year}/${worst.n}`}>{by.get(worst.n)?.last}</a>,{' '}
      <span className="clip-text">−{(-worst.worst!.kw).toFixed(0)} kW</span> into {worst.worst!.name}.
    </p>
  );
}

function StandingsSnapshot({ season, year }: { season: SeasonData; year: number }) {
  const last = [...season.rounds].reverse().find((r) => Object.keys(r.points).length);
  if (!last) return null;
  const by = new Map(season.drivers.map((d) => [d.n, d]));
  const drivers = Object.entries(last.points)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const teams = Object.entries(last.teamPoints)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const teamColour = (t: string) => season.drivers.find((d) => d.team === t)?.colour ?? null;
  return (
    <section className="card">
      <h2>Championship after round {last.round}</h2>
      <div className="grid-2 tight">
        <ol className="mini-standings">
          {drivers.map(([n, pts]) => (
            <li key={n}>
              <DriverName d={by.get(Number(n))} year={year} full />
              <span className="num">{pts}</span>
            </li>
          ))}
        </ol>
        <ol className="mini-standings">
          {teams.map(([t, pts]) => (
            <li key={t}>
              <TeamName team={t} colour={teamColour(t)} year={year} />
              <span className="num">{pts}</span>
            </li>
          ))}
        </ol>
      </div>
      <a href={`#/standings/${year}`}>Full standings →</a>
    </section>
  );
}

function SeasonsStrip({ ix }: { ix: HubIndex }) {
  const years = seasonsOf(ix);
  return (
    <section className="card">
      <h2>Seasons</h2>
      <div className="row-actions">
        {years.map((y) => (
          <a className="btn" key={y} href={`#/calendar/${y}`}>
            {y}
          </a>
        ))}
      </div>
    </section>
  );
}

/* ─────────────────────────── Calendar ─────────────────────────── */

function YearPicker({ ix, year, base }: { ix: HubIndex; year: number; base: string }) {
  return (
    <div className="row-actions" role="group" aria-label="Season">
      {seasonsOf(ix).map((y) => (
        <a key={y} className={`btn ${y === year ? 'primary' : ''}`} href={`#/${base}/${y}`} aria-current={y === year ? 'page' : undefined}>
          {y}
        </a>
      ))}
    </div>
  );
}

export function CalendarPage({ year }: { year: number | null }) {
  const ix = useAsync(loadIndex, []);
  if (ix.state === 'loading') return <Loading />;
  if (ix.state === 'error') return <EmptyHub />;
  const y = year ?? seasonsOf(ix.data)[0] ?? new Date().getUTCFullYear();
  const ms = ix.data.seasons[y] ?? [];
  const now = new Date().toISOString();
  return (
    <main>
      <PageHead title={`${y} calendar`} sub={`${ms.length} rounds`} right={<YearPicker ix={ix.data} year={y} base="calendar" />} />
      <div className="cal-grid">
        {ms.map((m) => {
          const done = m.end < now;
          const any = m.sessions.some((s) => s.built);
          const inner = (
            <>
              <div className="cal-top">
                <span className="cal-round">R{m.round}</span>
                <span className="cal-date">
                  {fmtDate(m.start)}–{fmtDate(m.end)}
                </span>
              </div>
              <div className="cal-name">{m.name.replace(' Grand Prix', ' GP')}</div>
              <div className="cal-circuit">
                {m.circuit} · {m.country}
              </div>
              {m.winner ? (
                <div className="cal-result">
                  <span>
                    Winner <b>{m.winner.code}</b>
                  </span>
                  {m.pole && (
                    <span>
                      Pole <b>{m.pole.code}</b>
                    </span>
                  )}
                </div>
              ) : (
                <div className="cal-result sub">{done ? (any ? 'Partly processed' : 'Processing soon') : 'Upcoming'}</div>
              )}
            </>
          );
          return any ? (
            <a key={m.key} className="cal-card" href={`#/race/${y}/${slugify(m.circuit)}`}>
              {inner}
            </a>
          ) : (
            <div key={m.key} className={`cal-card ${done ? '' : 'upcoming'}`}>
              {inner}
            </div>
          );
        })}
      </div>
    </main>
  );
}

/* ─────────────────────────── Standings ─────────────────────────── */

function tally(season: SeasonData) {
  const st = new Map<number, { wins: number; podiums: number; poles: number; best: number | null }>();
  const get = (n: number) => st.get(n) ?? st.set(n, { wins: 0, podiums: 0, poles: 0, best: null }).get(n)!;
  for (const r of season.rounds) {
    for (const [n, p] of Object.entries(r.race)) {
      const t = get(Number(n));
      if (p === 1) t.wins++;
      if (p !== null && p <= 3) t.podiums++;
      if (p !== null && (t.best === null || p < t.best)) t.best = p;
    }
    for (const [n, p] of Object.entries(r.quali)) if (p === 1) get(Number(n)).poles++;
  }
  return st;
}

export function StandingsPage({ year }: { year: number | null }) {
  const ix = useAsync(loadIndex, []);
  const y = year ?? (ix.state === 'ready' ? seasonsOf(ix.data)[0] : null) ?? null;
  const season = useAsync(() => (y ? loadSeason(y) : Promise.reject(new Error('not-built'))), [y]);
  const [view, setView] = useState<'drivers' | 'teams'>('drivers');
  if (ix.state !== 'ready' || !y) return ix.state === 'error' ? <EmptyHub /> : <Loading />;
  if (season.state === 'loading') return <Loading what="Loading standings…" />;
  if (season.state === 'error') return <NotReady msg={season.msg} />;
  const s = season.data;
  const last = [...s.rounds].reverse().find((r) => Object.keys(r.points).length);
  return (
    <main>
      <PageHead
        title={`${y} championship`}
        sub={last ? `After round ${last.round} of ${ix.data.seasons[y]?.length ?? '?'} (${last.name})` : 'No races processed yet'}
        right={<YearPicker ix={ix.data} year={y} base="standings" />}
      />
      <div className="tabs" role="tablist" style={{ display: 'inline-flex', marginBottom: 12 }}>
        <button role="tab" aria-selected={view === 'drivers'} onClick={() => setView('drivers')}>
          Drivers
        </button>
        <button role="tab" aria-selected={view === 'teams'} onClick={() => setView('teams')}>
          Constructors
        </button>
      </div>
      {last && (view === 'drivers' ? <DriverStandings s={s} year={y} /> : <TeamStandings s={s} year={y} />)}
    </main>
  );
}

function progression(s: SeasonData, ids: string[], pick: (r: SeasonData['rounds'][number]) => Record<string, number>, label: (id: string) => string, sel: string[]): LineSeries[] {
  const rounds = s.rounds.filter((r) => Object.keys(pick(r)).length);
  const x = rounds.map((r) => r.round);
  const mk = (id: string, role: Role): LineSeries => ({ id, label: label(id), role, x, y: rounds.map((r) => pick(r)[id] ?? null) });
  return [...ids.filter((id) => !sel.includes(id)).map((id) => mk(id, 'muted')), ...sel.map((id, k) => mk(id, HL[k]))];
}

function DriverStandings({ s, year }: { s: SeasonData; year: number }) {
  const last = [...s.rounds].reverse().find((r) => Object.keys(r.points).length)!;
  const by = new Map(s.drivers.map((d) => [d.n, d]));
  const t = tally(s);
  const rows = Object.entries(last.points).sort((a, b) => b[1] - a[1]);
  const [sel, setSel] = useState<string[]>(rows.slice(0, 3).map(([n]) => n));
  const series = useMemo(
    () => progression(s, rows.map(([n]) => n), (r) => r.points, (id) => by.get(Number(id))?.code ?? id, sel),
    [s, sel], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const toggle = (id: string) => setSel((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length >= 3 ? [...c.slice(1), id] : [...c, id]));
  const leader = rows[0]?.[1] ?? 0;
  return (
    <div className="grid-2">
      <section className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 30, textAlign: 'left' }}>#</th>
                <th style={{ textAlign: 'left' }}>Driver</th>
                <th>Pts</th>
                <th className="hide-sm">Gap</th>
                <th>Wins</th>
                <th className="hide-sm">Podiums</th>
                <th className="hide-sm">Poles</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([n, pts], i) => {
                const d = by.get(Number(n));
                const tt = t.get(Number(n));
                const k = sel.indexOf(n);
                return (
                  <tr key={n} onClick={() => toggle(n)} className="clickable" aria-selected={k >= 0}>
                    <td className="num" style={{ textAlign: 'left' }}>
                      {i + 1}
                    </td>
                    <td style={{ textAlign: 'left' }}>
                      {k >= 0 && <span className="sel-mark" style={{ background: `var(--${['lap-a', 'lap-b', 's3'][k]})` }} />}
                      <DriverName d={d} year={year} full />
                    </td>
                    <td className="num">
                      <b>{pts}</b>
                    </td>
                    <td className="num hide-sm">{i ? `−${leader - pts}` : ''}</td>
                    <td className="num">{tt?.wins || ''}</td>
                    <td className="num hide-sm">{tt?.podiums || ''}</td>
                    <td className="num hide-sm">{tt?.poles || ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="sub" style={{ marginTop: 8 }}>
          Tap a row to add or remove that driver from the chart (up to three).
        </p>
      </section>
      <section className="card">
        <h2>Points, round by round</h2>
        <LineChart series={series} xLabel="Round" yLabel="Points" yMin={0} height={340} ariaLabel="Championship points after each round" />
      </section>
    </div>
  );
}

function TeamStandings({ s, year }: { s: SeasonData; year: number }) {
  const last = [...s.rounds].reverse().find((r) => Object.keys(r.teamPoints).length)!;
  const rows = Object.entries(last.teamPoints).sort((a, b) => b[1] - a[1]);
  const colour = (t: string) => s.drivers.find((d) => d.team === t)?.colour ?? null;
  const [sel, setSel] = useState<string[]>(rows.slice(0, 3).map(([t]) => t));
  const series = useMemo(() => progression(s, rows.map(([t]) => t), (r) => r.teamPoints, (id) => id, sel), [s, sel]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (id: string) => setSel((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length >= 3 ? [...c.slice(1), id] : [...c, id]));
  const wins = new Map<string, number>();
  for (const r of s.rounds)
    for (const [n, p] of Object.entries(r.race))
      if (p === 1) {
        const team = s.drivers.find((d) => d.n === Number(n))?.team ?? '';
        wins.set(team, (wins.get(team) ?? 0) + 1);
      }
  return (
    <div className="grid-2">
      <section className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 30, textAlign: 'left' }}>#</th>
                <th style={{ textAlign: 'left' }}>Team</th>
                <th>Pts</th>
                <th>Wins</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([t, pts], i) => {
                const k = sel.indexOf(t);
                return (
                  <tr key={t} className="clickable" onClick={() => toggle(t)} aria-selected={k >= 0}>
                    <td className="num" style={{ textAlign: 'left' }}>
                      {i + 1}
                    </td>
                    <td style={{ textAlign: 'left' }}>
                      {k >= 0 && <span className="sel-mark" style={{ background: `var(--${['lap-a', 'lap-b', 's3'][k]})` }} />}
                      <TeamName team={t} colour={colour(t)} year={year} />
                    </td>
                    <td className="num">
                      <b>{pts}</b>
                    </td>
                    <td className="num">{wins.get(t) || ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card">
        <h2>Points, round by round</h2>
        <LineChart series={series} xLabel="Round" yLabel="Points" yMin={0} height={340} ariaLabel="Constructors' points after each round" />
      </section>
    </div>
  );
}

/* ─────────────────────── Driver and team pages ─────────────────────── */

export function DriverPage({ year, n }: { year: number; n: number }) {
  const season = useAsync(() => loadSeason(year), [year]);
  if (season.state === 'loading') return <Loading />;
  if (season.state === 'error') return <NotReady msg={season.msg} />;
  const s = season.data;
  const d = s.drivers.find((x) => x.n === n);
  if (!d) return <NotReady msg={`No driver #${n} in ${year}.`} />;
  const mate = s.drivers.find((x) => x.team === d.team && x.n !== n);
  return <DriverView s={s} d={d} mate={mate} year={year} />;
}

function DriverView({ s, d, mate, year }: { s: SeasonData; d: DriverInfo; mate?: DriverInfo; year: number }) {
  const t = tally(s).get(d.n);
  const rounds = s.rounds;
  const last = [...rounds].reverse().find((r) => Object.keys(r.points).length);
  const qh2h = mate
    ? rounds.reduce(
        (acc, r) => {
          const a = r.quali[d.n];
          const b = r.quali[mate.n];
          if (a != null && b != null) acc[a < b ? 0 : 1]++;
          return acc;
        },
        [0, 0],
      )
    : null;
  const series: LineSeries[] = [
    ...(mate ? [{ id: 'm', label: mate.code, role: 'lapB' as Role, x: rounds.map((r) => r.round), y: rounds.map((r) => r.points[mate.n] ?? null) }] : []),
    { id: 'd', label: d.code, role: 'lapA', x: rounds.map((r) => r.round), y: rounds.map((r) => r.points[d.n] ?? null) },
  ];
  const clipRounds = rounds.filter((r) => r.clip[d.n]);
  return (
    <main>
      <PageHead
        kicker={
          <>
            <a href={`#/standings/${year}`}>{year} season</a> · #{d.n}
          </>
        }
        title={d.name}
        sub={<TeamName team={d.team} colour={d.colour} year={year} />}
      />
      <div className="stat-row">
        <Stat label="Points" value={last?.points[d.n] ?? 0} sub={last ? `after round ${last.round}` : ''} />
        <Stat label="Wins" value={t?.wins ?? 0} />
        <Stat label="Podiums" value={t?.podiums ?? 0} />
        <Stat label="Poles" value={t?.poles ?? 0} />
        {qh2h && mate && <Stat label={`Quali vs ${mate.code}`} value={`${qh2h[0]}–${qh2h[1]}`} sub="ahead–behind in qualifying" />}
      </div>
      <div className="grid-2">
        <section className="card">
          <h2>Points through the season</h2>
          {mate && (
            <div className="legend">
              <span>
                <i style={{ background: 'var(--lap-a)' }} />
                {d.code}
              </span>
              <span>
                <i style={{ background: 'var(--lap-b)' }} />
                {mate.code} (teammate)
              </span>
            </div>
          )}
          <LineChart series={series} xLabel="Round" yLabel="Points" yMin={0} height={280} ariaLabel={`${d.name}'s championship points by round`} />
        </section>
        <section className="card">
          <h2>Clipping in qualifying</h2>
          <p className="sub">Long straights where power faded late on the fastest qualifying lap, round by round.</p>
          {clipRounds.length ? (
            <div className="hbars">
              {clipRounds.map((r) => {
                const c = r.clip[d.n];
                return (
                  <a className="hbar" key={r.meeting} href={`#/race/${year}/${slugify(r.circuit)}/q`} title={`${c.clipping} of ${c.used} straights`}>
                    <span className="hbar-label">{r.circuit}</span>
                    <span className="hbar-track">
                      <span className="hbar-fill clip" style={{ width: `${c.used ? (c.clipping / c.used) * 100 : 0}%` }} />
                    </span>
                    <span className="num hbar-val">
                      {c.clipping}/{c.used}
                    </span>
                  </a>
                );
              })}
            </div>
          ) : (
            <p className="sub">No qualifying sessions analysed yet.</p>
          )}
        </section>
      </div>
      <section className="card">
        <h2>Round by round</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Round</th>
                <th>Quali</th>
                <th className="hide-sm">Sprint</th>
                <th>Race</th>
                <th className="hide-sm">Clipping</th>
                <th>Points</th>
              </tr>
            </thead>
            <tbody>
              {rounds.map((r) => (
                <tr key={r.meeting}>
                  <td style={{ textAlign: 'left' }}>
                    <a href={`#/race/${year}/${slugify(r.circuit)}`}>
                      R{r.round} {r.name.replace(' Grand Prix', '')}
                    </a>
                  </td>
                  <td className="num">{pos(r.quali[d.n])}</td>
                  <td className="num hide-sm">{r.sprint ? pos(r.sprint[d.n]) : ''}</td>
                  <td className="num">{pos(r.race[d.n], d.n in r.race)}</td>
                  <td className="num hide-sm">{r.clip[d.n] ? `${r.clip[d.n].clipping}/${r.clip[d.n].used}` : ''}</td>
                  <td className="num">{r.points[d.n] ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

const pos = (p: number | null | undefined, ran = true) => (p === undefined ? '' : p === null ? (ran ? 'DNF' : '') : `P${p}`);

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value num">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

export function TeamPage({ year, team }: { year: number; team: string }) {
  const season = useAsync(() => loadSeason(year), [year]);
  if (season.state === 'loading') return <Loading />;
  if (season.state === 'error') return <NotReady msg={season.msg} />;
  const s = season.data;
  const ds = s.drivers.filter((d) => slugify(d.team) === team);
  if (!ds.length) return <NotReady msg={`No team "${team}" in ${year}.`} />;
  const name = ds[0].team;
  const last = [...s.rounds].reverse().find((r) => Object.keys(r.teamPoints).length);
  const t = tally(s);
  const series: LineSeries[] = ds.slice(0, 3).map((d, k) => ({
    id: String(d.n),
    label: d.code,
    role: HL[k],
    x: s.rounds.map((r) => r.round),
    y: s.rounds.map((r) => r.points[d.n] ?? null),
  }));
  return (
    <main>
      <PageHead
        kicker={
          <>
            <a href={`#/standings/${year}`}>{year} season</a> · Constructor
          </>
        }
        title={name}
        sub={
          <>
            <TeamDot colour={ds[0].colour} /> {last ? `${last.teamPoints[name] ?? 0} points after round ${last.round}` : ''}
          </>
        }
      />
      <div className="stat-row">
        {ds.map((d) => (
          <a key={d.n} className="stat driver-stat" href={`#/driver/${year}/${d.n}`}>
            <div className="stat-label">#{d.n}</div>
            <div className="stat-value">{d.name}</div>
            <div className="stat-sub">
              {last?.points[d.n] ?? 0} pts · {t.get(d.n)?.wins ?? 0} wins · {t.get(d.n)?.podiums ?? 0} podiums
            </div>
          </a>
        ))}
      </div>
      <section className="card">
        <h2>Drivers' points through the season</h2>
        <div className="legend">
          {series.map((x, k) => (
            <span key={x.id}>
              <i style={{ background: `var(--${['lap-a', 'lap-b', 's3'][k]})` }} />
              {x.label}
            </span>
          ))}
        </div>
        <LineChart series={series} xLabel="Round" yLabel="Points" yMin={0} height={280} ariaLabel={`${name} drivers' points by round`} />
      </section>
      <section className="card">
        <h2>Qualifying clipping, average per round</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Round</th>
                {ds.map((d) => (
                  <th key={d.n}>{d.code}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.rounds
                .filter((r) => ds.some((d) => r.clip[d.n]))
                .map((r) => (
                  <tr key={r.meeting}>
                    <td style={{ textAlign: 'left' }}>
                      <a href={`#/race/${year}/${slugify(r.circuit)}/q`}>{r.circuit}</a>
                    </td>
                    {ds.map((d) => (
                      <td key={d.n} className="num">
                        {r.clip[d.n] ? `${r.clip[d.n].clipping}/${r.clip[d.n].used}` : '—'}
                        {r.clip[d.n]?.pBest ? <span className="sub"> · {r.clip[d.n].reliable ? '' : '≈'}{r.clip[d.n].pBest!.toFixed(0)} kW</span> : null}
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

export { fmtLap };
