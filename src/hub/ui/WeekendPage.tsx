import { useMemo, useState } from 'react';
import { loadIndex, loadSession, findMeeting, slugify } from '../data';
import type { DriverInfo, MeetingIndex, SessionData } from '../types';
import type { SessionCode } from '../../lib/hash';
import { LineChart, type LineSeries, type Role } from '../../charts/LineChart';
import {
  COMPOUND,
  DriverName,
  Loading,
  NotReady,
  PageHead,
  SESSION_SHORT,
  TeamDot,
  fmtDate,
  fmtGap,
  fmtLap,
  fmtRaceTime,
  useAsync,
} from './common';
import { ClipLeaderboard } from './ClipLeaderboard';

const HL_ROLES: Role[] = ['lapA', 'lapB', 's3'];

export function WeekendPage({ year, meeting, session }: { year: number; meeting: string; session: SessionCode | null }) {
  const ix = useAsync(loadIndex, []);
  if (ix.state === 'loading') return <Loading what="Loading the calendar…" />;
  if (ix.state === 'error') return <NotReady msg={ix.msg} />;
  const m = findMeeting(ix.data, year, meeting);
  if (!m) return <NotReady msg={`No ${year} race at "${meeting}".`} />;
  const built = m.sessions.filter((s) => s.built);
  const pick =
    (session && built.find((s) => s.code === session)) || built.find((s) => s.code === 'r') || built[built.length - 1] || null;
  return (
    <main>
      <PageHead
        kicker={
          <>
            <a href={`#/calendar/${year}`}>{year} season</a> · Round {m.round}
          </>
        }
        title={m.name}
        sub={
          <>
            {m.circuit} · {m.country} · {fmtDate(m.start)}–{fmtDate(m.end, { day: 'numeric', month: 'short', year: 'numeric' })}
          </>
        }
      />
      <nav className="session-tabs" aria-label="Sessions">
        {m.sessions.map((s) => (
          <a
            key={s.key}
            href={s.built ? `#/race/${year}/${slugify(m.circuit)}/${s.code}` : undefined}
            aria-current={pick?.key === s.key ? 'page' : undefined}
            className={s.built ? '' : 'disabled'}
            title={s.built ? s.name : `${s.name}: not processed yet`}
          >
            {SESSION_SHORT[s.code] ?? s.name}
          </a>
        ))}
      </nav>
      {pick ? <Session year={year} m={m} sessionKey={pick.key} /> : <NotReady msg="not-built" />}
    </main>
  );
}

function Session({ year, m, sessionKey }: { year: number; m: MeetingIndex; sessionKey: number }) {
  const st = useAsync(() => loadSession(year, sessionKey), [year, sessionKey]);
  const qKey = m.sessions.find((s) => s.code === 'q' && s.built)?.key;
  const q = useAsync(() => (qKey ? loadSession(year, qKey) : Promise.resolve(null)), [year, qKey]);
  if (st.state === 'loading') return <Loading what="Loading session…" />;
  if (st.state === 'error') return <NotReady msg={st.msg} />;
  const s = st.data;
  const grid = s.code === 'r' && q.state === 'ready' && q.data?.grid ? q.data.grid : null;
  const isRace = s.code === 'r' || s.code === 's';
  const isQuali = s.code === 'q' || s.code === 'sq';
  return (
    <>
      <SessionFacts s={s} />
      <div className={isRace ? '' : 'grid-2'}>
        <ResultsCard s={s} year={year} grid={grid} />
        {!isRace && <TyreOrLaps s={s} year={year} />}
      </div>
      {isQuali && s.clipping && (
        <section className="card">
          <h2>Who was clipping?</h2>
          <p className="sub">
            Every driver's fastest lap, analysed from speed alone: on how many long straights power faded late (the battery running out), and how
            much. <a href="#/how">How it works</a>.
          </p>
          <ClipLeaderboard s={s} year={year} />
        </section>
      )}
      {isRace && s.positions && <RaceCharts s={s} year={year} />}
      {isRace && <TyreStrategy s={s} year={year} />}
      <div className="grid-2">
        {s.pits.length > 0 && <PitStops s={s} year={year} />}
        {s.overtakes && s.overtakes.length > 0 && <Overtakes s={s} year={year} />}
      </div>
      <RaceControl s={s} />
    </>
  );
}

function SessionFacts({ s }: { s: SessionData }) {
  const w = s.weather;
  const fastest = useMemo(() => {
    let best: { n: number; t: number; lap: number } | null = null;
    for (const [n, laps] of Object.entries(s.laps))
      laps.forEach((t, i) => {
        if (t !== null && (!best || t < best.t)) best = { n: Number(n), t, lap: i + 1 };
      });
    return best as { n: number; t: number; lap: number } | null;
  }, [s]);
  const fd = fastest ? s.drivers.find((d) => d.n === fastest.n) : undefined;
  const flags = s.control.filter((c) => c.flag === 'RED').length;
  const sc = s.control.filter((c) => /SAFETY CAR DEPLOYED/i.test(c.msg) && !/VIRTUAL/i.test(c.msg)).length;
  const vsc = s.control.filter((c) => /VIRTUAL SAFETY CAR DEPLOYED/i.test(c.msg)).length;
  return (
    <div className="stat-row">
      {fastest && (
        <div className="stat">
          <div className="stat-label">Fastest lap</div>
          <div className="stat-value num">{fmtLap(fastest.t)}</div>
          <div className="stat-sub">
            {fd?.code ?? `#${fastest.n}`} · lap {fastest.lap}
          </div>
        </div>
      )}
      {w && (
        <div className="stat">
          <div className="stat-label">Weather</div>
          <div className="stat-value num">
            {Math.round(w.air[1])}° <span className="stat-unit">air</span> · {Math.round(w.track[1])}° <span className="stat-unit">track</span>
          </div>
          <div className="stat-sub">
            {w.rain ? 'Rain during the session' : 'Dry'} · humidity {w.humidity}% · wind up to {w.wind.toFixed(1)} m/s
          </div>
        </div>
      )}
      {(s.code === 'r' || s.code === 's') && (
        <div className="stat">
          <div className="stat-label">Interruptions</div>
          <div className="stat-value num">{sc + vsc + flags === 0 ? 'None' : [sc && `${sc} SC`, vsc && `${vsc} VSC`, flags && `${flags} red`].filter(Boolean).join(' · ')}</div>
          <div className="stat-sub">Safety cars, virtual safety cars, red flags</div>
        </div>
      )}
      {w?.rho && (
        <div className="stat">
          <div className="stat-label">Air density</div>
          <div className="stat-value num">
            {w.rho.toFixed(3)} <span className="stat-unit">kg/m³</span>
          </div>
          <div className="stat-sub">Used for the clipping analysis</div>
        </div>
      )}
    </div>
  );
}

function ResultsCard({ s, year, grid }: { s: SessionData; year: number; grid: SessionData['grid'] }) {
  const by = new Map(s.drivers.map((d) => [d.n, d]));
  const isRace = s.code === 'r' || s.code === 's';
  const isQuali = s.code === 'q' || s.code === 'sq';
  const gridPos = new Map(grid?.map((g) => [g.n, g.pos]) ?? []);
  return (
    <section className="card">
      <h2>{s.name} results</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th style={{ width: 36 }}>Pos</th>
              <th style={{ textAlign: 'left' }}>Driver</th>
              <th className="hide-sm" style={{ textAlign: 'left' }}>
                Team
              </th>
              {isQuali ? (
                <>
                  <th className="hide-sm">Q1</th>
                  <th className="hide-sm">Q2</th>
                  <th>Q3 / best</th>
                </>
              ) : (
                <>
                  <th>{isRace ? 'Time / gap' : 'Best'}</th>
                  <th className="hide-sm">Laps</th>
                </>
              )}
              {isRace && grid && <th className="hide-sm">Grid</th>}
              {isRace && <th>Pts</th>}
            </tr>
          </thead>
          <tbody>
            {s.results.map((r) => {
              const d = by.get(r.n);
              const q = Array.isArray(r.time) ? r.time : null;
              const g = gridPos.get(r.n);
              return (
                <tr key={r.n} className={r.status ? 'dim' : ''}>
                  <td className="num" style={{ textAlign: 'left' }}>
                    {r.status || r.pos || '—'}
                  </td>
                  <td style={{ textAlign: 'left' }}>
                    <DriverName d={d} year={year} full />
                  </td>
                  <td className="hide-sm" style={{ textAlign: 'left' }}>
                    {d?.team}
                  </td>
                  {isQuali ? (
                    <>
                      <td className="num hide-sm">{fmtLap(q?.[0])}</td>
                      <td className="num hide-sm">{fmtLap(q?.[1])}</td>
                      <td className="num">{fmtLap(q?.[2] ?? q?.[1] ?? q?.[0])}</td>
                    </>
                  ) : (
                    <>
                      <td className="num">
                        {r.pos === 1 && typeof r.time === 'number'
                          ? isRace
                            ? fmtRaceTime(r.time)
                            : fmtLap(r.time)
                          : isRace
                            ? fmtGap(r.gap as number | string | null) || (r.status ? '' : '—')
                            : fmtLap(r.time as number | null)}
                      </td>
                      <td className="num hide-sm">{r.laps ?? '—'}</td>
                    </>
                  )}
                  {isRace && grid && (
                    <td className="num hide-sm">
                      {g ?? '—'}
                      {g && r.pos && !r.status && g !== r.pos ? (
                        <span className={g > r.pos ? 'gain' : 'loss'}> {g > r.pos ? `▲${g - r.pos}` : `▼${r.pos - g}`}</span>
                      ) : null}
                    </td>
                  )}
                  {isRace && <td className="num">{r.points ? r.points : ''}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {isRace && grid && <p className="sub" style={{ marginTop: 8 }}>Grid is the qualifying order; it doesn't include grid penalties.</p>}
    </section>
  );
}

/** For non-race sessions: laps run per driver and tyre use. */
function TyreOrLaps({ s, year }: { s: SessionData; year: number }) {
  const by = new Map(s.drivers.map((d) => [d.n, d]));
  const rows = s.drivers
    .map((d) => ({ d, laps: (s.laps[d.n] ?? []).filter((x) => x !== null).length, stints: s.stints.filter((x) => x.n === d.n) }))
    .sort((a, b) => b.laps - a.laps);
  return (
    <section className="card">
      <h2>Laps and tyres</h2>
      <p className="sub">Timed laps per driver and the compounds used, in order.</p>
      <div className="table-wrap">
        <table>
          <tbody>
            {rows.map(({ d, laps, stints }) => (
              <tr key={d.n}>
                <td>
                  <DriverName d={by.get(d.n)} year={year} />
                </td>
                <td className="num">{laps}</td>
                <td style={{ textAlign: 'left' }}>
                  <span className="tyre-seq">
                    {stints.map((t) => (
                      <span key={t.stint} className={`tyre ${COMPOUND[t.compound ?? '']?.cls ?? 'tyre-unknown'}`} title={t.compound ?? 'Unknown'}>
                        {COMPOUND[t.compound ?? '']?.label ?? '?'}
                      </span>
                    ))}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function useHighlight(s: SessionData) {
  const top = s.results.filter((r) => r.pos !== null).slice(0, 3).map((r) => r.n);
  const [sel, setSel] = useState<number[]>(top);
  const toggle = (n: number) =>
    setSel((cur) => (cur.includes(n) ? cur.filter((x) => x !== n) : cur.length >= 3 ? [...cur.slice(1), n] : [...cur, n]));
  return { sel, toggle };
}

function HighlightPicker({ s, sel, toggle }: { s: SessionData; sel: number[]; toggle: (n: number) => void }) {
  const order = s.results.map((r) => r.n);
  const ds = [...s.drivers].sort((a, b) => order.indexOf(a.n) - order.indexOf(b.n));
  return (
    <div className="chip-row" role="group" aria-label="Highlight drivers (up to 3)">
      {ds.map((d) => {
        const k = sel.indexOf(d.n);
        return (
          <button
            key={d.n}
            className={`chip ${k >= 0 ? 'on' : ''}`}
            aria-pressed={k >= 0}
            onClick={() => toggle(d.n)}
            style={k >= 0 ? { borderColor: `var(--${['lap-a', 'lap-b', 's3'][k]})` } : undefined}
          >
            {k >= 0 && <i style={{ background: `var(--${['lap-a', 'lap-b', 's3'][k]})` }} />}
            {d.code}
          </button>
        );
      })}
    </div>
  );
}

function RaceCharts({ s, year: _year }: { s: SessionData; year: number }) {
  const { sel, toggle } = useHighlight(s);
  const code = (n: number) => s.drivers.find((d) => d.n === n)?.code ?? `#${n}`;

  const series = (f: (n: number) => (number | null)[]): LineSeries[] => {
    const out: LineSeries[] = [];
    const ns = s.drivers.map((d) => d.n);
    for (const n of ns) {
      if (sel.includes(n)) continue;
      const y = f(n);
      out.push({ id: String(n), label: code(n), role: 'muted', x: y.map((_, i) => i + 1), y });
    }
    sel.forEach((n, k) => {
      const y = f(n);
      out.push({ id: String(n), label: code(n), role: HL_ROLES[k], x: y.map((_, i) => i + 1), y });
    });
    return out;
  };

  const posSeries = useMemo(() => series((n) => s.positions![n] ?? []), [s, sel]); // eslint-disable-line react-hooks/exhaustive-deps

  // Gap to the leader: each driver's elapsed time minus the quickest elapsed time at the same lap.
  const gapSeries = useMemo(() => {
    const cum: Record<string, (number | null)[]> = {};
    let maxLaps = 0;
    for (const [n, laps] of Object.entries(s.laps)) {
      let t = 0;
      let ok = true;
      cum[n] = laps.map((x) => {
        if (x === null || !ok) {
          ok = false;
          return null;
        }
        t += x;
        return t;
      });
      maxLaps = Math.max(maxLaps, laps.length);
    }
    const lead: number[] = [];
    for (let i = 0; i < maxLaps; i++) {
      let m = Infinity;
      for (const c of Object.values(cum)) if (c[i] !== null && c[i] !== undefined && c[i]! < m) m = c[i]!;
      lead.push(m);
    }
    return series((n) => (cum[n] ?? []).map((c, i) => (c === null || !Number.isFinite(lead[i]) ? null : c - lead[i])));
  }, [s, sel]); // eslint-disable-line react-hooks/exhaustive-deps

  const nDrivers = s.drivers.length;
  return (
    <section className="card">
      <h2>How the race unfolded</h2>
      <p className="sub">Pick up to three drivers to highlight. Everyone else is shown in grey.</p>
      <HighlightPicker s={s} sel={sel} toggle={toggle} />
      <div className="grid-2" style={{ marginTop: 8 }}>
        <div>
          <h3 className="chart-title">Position, lap by lap</h3>
          <LineChart
            series={posSeries}
            xLabel="Lap"
            yLabel="Position"
            invertY
            yMin={1}
            yMax={nDrivers}
            yFmt={(y) => `P${Math.round(y)}`}
            height={300}
            ariaLabel="Race position of each driver on every lap"
          />
        </div>
        <div>
          <h3 className="chart-title">Gap to the leader</h3>
          <LineChart
            series={gapSeries}
            xLabel="Lap"
            yLabel="Seconds behind"
            invertY
            yMin={0}
            yFmt={(y) => y.toFixed(0)}
            yUnit="s"
            height={300}
            ariaLabel="Time behind the leader on every lap"
          />
        </div>
      </div>
      <p className="sub" style={{ marginTop: 8 }}>
        Gaps are built from lap times, so laps without a time (often under the safety car or in the pits) break a line.
      </p>
    </section>
  );
}

function TyreStrategy({ s, year }: { s: SessionData; year: number }) {
  const by = new Map(s.drivers.map((d) => [d.n, d]));
  const total = Math.max(1, ...s.results.map((r) => r.laps ?? 0), ...s.stints.map((t) => t.to ?? 0));
  const order = s.results.map((r) => r.n);
  const ns = [...new Set(s.stints.map((t) => t.n))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  if (!ns.length) return null;
  return (
    <section className="card">
      <h2>Tyre strategy</h2>
      <p className="sub">Each bar is one stint, from the lap it started to the lap it ended. Letters: Soft, Medium, Hard, Intermediate, Wet.</p>
      <div className="strategy">
        {ns.map((n) => (
          <div className="strategy-row" key={n}>
            <div className="strategy-name">
              <DriverName d={by.get(n)} year={year} />
            </div>
            <div className="strategy-bar">
              {s.stints
                .filter((t) => t.n === n)
                .map((t) => {
                  const from = t.from ?? 1;
                  const to = t.to ?? from;
                  const c = COMPOUND[t.compound ?? ''];
                  return (
                    <span
                      key={t.stint}
                      className={`stint ${c?.cls ?? 'tyre-unknown'}`}
                      style={{ left: `${((from - 1) / total) * 100}%`, width: `${((to - from + 1) / total) * 100}%` }}
                      title={`${t.compound ?? 'Unknown'} · laps ${from}–${to}${t.age ? ` · ${t.age} laps old at start` : ''}`}
                    >
                      {to - from >= 3 ? c?.label ?? '?' : ''}
                    </span>
                  );
                })}
            </div>
          </div>
        ))}
        <div className="strategy-axis">
          <span>Lap 1</span>
          <span>Lap {total}</span>
        </div>
      </div>
    </section>
  );
}

function PitStops({ s, year }: { s: SessionData; year: number }) {
  const by = new Map(s.drivers.map((d) => [d.n, d]));
  const rows = [...s.pits].filter((p) => p.stop !== null || p.lane !== null).sort((a, b) => (a.stop ?? a.lane ?? 99) - (b.stop ?? b.lane ?? 99));
  const hasStop = rows.some((p) => p.stop !== null);
  return (
    <section className="card">
      <h2>Pit stops</h2>
      <p className="sub">{hasStop ? 'Fastest first, by time stationary.' : 'Fastest first, by time in the pit lane.'}</p>
      <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Driver</th>
              <th>Lap</th>
              {hasStop && <th>Stationary</th>}
              <th>Pit lane</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p, i) => (
              <tr key={i}>
                <td>
                  <DriverName d={by.get(p.n)} year={year} />
                </td>
                <td className="num">{p.lap ?? '—'}</td>
                {hasStop && <td className="num">{p.stop === null ? '—' : `${p.stop.toFixed(1)} s`}</td>}
                <td className="num">{p.lane === null ? '—' : `${p.lane.toFixed(1)} s`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Overtakes({ s, year }: { s: SessionData; year: number }) {
  const by = new Map(s.drivers.map((d) => [d.n, d]));
  const rows = s.overtakes!.slice(0, 10);
  const max = Math.max(1, ...rows.map((r) => r.made));
  return (
    <section className="card">
      <h2>Position changes</h2>
      <p className="sub">Passes made, as OpenF1 records them. This includes places changed through pit stops, not only moves on track.</p>
      <div className="hbars">
        {rows.map((r) => (
          <div className="hbar" key={r.n} title={`${r.made} gained, ${r.lost} lost`}>
            <span className="hbar-label">
              <DriverName d={by.get(r.n)} year={year} />
            </span>
            <span className="hbar-track">
              <span className="hbar-fill" style={{ width: `${(r.made / max) * 100}%` }} />
            </span>
            <span className="num hbar-val">{r.made}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function RaceControl({ s }: { s: SessionData }) {
  const [all, setAll] = useState(false);
  const key = (c: SessionData['control'][number]) =>
    c.flag === 'RED' || c.flag === 'CHEQUERED' || /SAFETY CAR|PENALTY|INVESTIGATION|DELETED|RETIRED|REPRIMAND|DRS ENABLED|DISQUALIF/i.test(c.msg);
  const rows = all ? s.control : s.control.filter(key);
  if (!s.control.length) return null;
  return (
    <section className="card">
      <div className="picker-head">
        <h2 style={{ margin: 0 }}>Race control</h2>
        <button className="btn" onClick={() => setAll(!all)}>
          {all ? 'Key messages only' : `All ${s.control.length} messages`}
        </button>
      </div>
      <ol className="rc-list">
        {rows.map((c, i) => (
          <li key={i}>
            <span className="num rc-lap">{c.lap ? `L${c.lap}` : new Date(c.t).toISOString().slice(11, 16)}</span>
            {c.flag && <span className={`flag flag-${c.flag.toLowerCase().replace(/[^a-z]/g, '')}`}>{c.flag}</span>}
            <span className="rc-msg">{c.msg}</span>
          </li>
        ))}
        {!rows.length && <li className="sub">No key messages. Show all to see everything.</li>}
      </ol>
    </section>
  );
}

export function driverMap(s: SessionData): Map<number, DriverInfo> {
  return new Map(s.drivers.map((d) => [d.n, d]));
}

export { TeamDot };
