import { useMemo } from 'react';
import { LineChart, type Band, type LineSeries } from '../charts/LineChart';
import { BarChart, signed, type Bar } from '../charts/BarChart';
import { TrackMap } from '../charts/TrackMap';
import { StraightsTable, BrakingTable, SlowingTable } from './Tables';
import type { AnalyzedLap } from './analysis';
import { lapTime } from '../data/lap';

const KM = (x: number) => (x / 1000).toFixed(1);

function Headline({ a }: { a: AnalyzedLap }) {
  const r = a.result;
  const [head, ...rest] = a.headline.split(' · ');
  const label = [head, ...rest.slice(0, -1)].join(' · ');
  const verdict = rest[rest.length - 1];
  return (
    <p className="headline">
      {label} · <span className={r.n_clipping > 0 ? 'verdict-clip' : ''}>{verdict}</span>
    </p>
  );
}

export function AnswerCard({ a }: { a: AnalyzedLap }) {
  const r = a.result;
  const drsUsed = [...a.drsShare.entries()].some(([idx, v]) => v > 0.2 && r.straights.find((s) => s.index === idx)?.status === 'used');
  return (
    <section className={`card answer ${a.role === 'lapB' ? 'b' : ''}`} aria-live="polite">
      <h2>
        {a.role === 'lapA' ? 'Lap A' : 'Lap B'} · {a.lap.driver.full_name} · {a.lap.driver.team_name}
      </h2>
      <Headline a={a} />
      <div className="facts">
        <span>
          Lap <b className="num">{a.lap.lap.lap_number}</b> · <b className="num">{lapTime(a.lap.lap.lap_duration)}</b>
          {a.lap.isFastest ? ' (fastest)' : ''}
        </span>
        <span>
          Drag area{' '}
          <b className="num">
            {r.cda === null ? '—' : `${r.drag_fit.reliable ? '' : '≈'}${r.cda.toFixed(2)}`}
          </b>{' '}
          m²{a.dragFrom === 'you' ? ' (set by you)' : a.dragFrom === 'session' ? ' (fitted across the whole session)' : ''}
        </span>
        <span>
          Slowing at full throttle <b className="num">{r.slowing.seconds.toFixed(1)}</b> s
        </span>
        <span>
          Best straight power <b className="num">{r.p_best_kw === null ? '—' : r.p_best_kw.toFixed(0)}</b> kW
        </span>
        <span>
          Top speed <b className="num">{Math.max(...r.series.speed_kmh).toFixed(0)}</b> km/h
        </span>
        <span>
          Clipping = power drop over <b className="num">{r.params.clip_threshold_kw.toFixed(0)}</b> kW
        </span>
      </div>
      <div className="badges">
        {!a.verified && (
          <span className="badge warn" title="Edit src/config/regs.ts to add FIA-sourced values">
            Unverified car parameters ({r.params.mass.toFixed(0)} kg)
          </span>
        )}
        {a.dragFrom === 'lap' && !r.drag_fit.reliable && r.cda !== null && (
          <span
            className="badge warn"
            title="Each straight fitted on its own gives a different drag area, or there weren't two long straights to cross-check. Power changing within the straights (energy management) can't be separated from drag. Set a drag area under Advanced settings to fit power only."
          >
            Drag area uncertain on this lap
            {r.drag_fit.spread !== null ? ` (straights disagree ×${r.drag_fit.spread.toFixed(2)})` : ' (too few long straights to cross-check)'}: power figures are rough
          </span>
        )}
        {drsUsed && <span className="badge warn">DRS open on some straights: drag varies, read power with care</span>}
        <span className="badge">Battery charge is inferred, never measured</span>
      </div>
    </section>
  );
}

export function Results({ laps }: { laps: AnalyzedLap[] }) {
  const compare = laps.length > 1;

  const speed = useMemo<LineSeries[]>(
    () =>
      laps.map((a) => ({
        id: a.role,
        label: compare ? a.label : 'Speed',
        role: a.role,
        x: a.result.series.d,
        y: a.result.series.speed_kmh,
      })),
    [laps, compare],
  );

  const bands = useMemo<Band[]>(
    () =>
      laps.flatMap((a) =>
        a.result.straights
          .filter((s) => s.status === 'used')
          .map((s) => ({
            x0: s.d_start,
            x1: s.d_end,
            kind: s.clipping ? ('clip' as const) : ('used' as const),
            label: `${s.corner ?? `S${s.index}`}${s.clipping ? ' · clip' : ''}`,
            lane: compare ? (a.role === 'lapA' ? 0 : 1) : undefined,
          })),
      ),
    [laps, compare],
  );

  const slowBands = useMemo<Band[]>(
    () =>
      compare
        ? []
        : laps.flatMap((a) =>
            a.result.slowing.events.map((e) => ({ x0: e.d_start, x1: e.d_end, kind: 'clip' as const, label: 'slowing' })),
          ),
    [laps, compare],
  );

  const power = useMemo<LineSeries[]>(
    () =>
      laps.map((a) => ({
        id: a.role,
        label: compare ? a.label : 'Power',
        role: a.role,
        x: a.result.series.d,
        y: a.result.series.power_kw,
        dots: true,
      })),
    [laps, compare],
  );

  const bars = useMemo<Bar[]>(
    () =>
      laps.flatMap((a) =>
        a.result.straights
          .filter((s) => s.status === 'used' && s.delta_kw !== null)
          .map((s) => ({
            group: s.corner ?? s.name,
            lap: a.role,
            lapLabel: a.label,
            value: s.delta_kw!,
            clipping: s.clipping,
            detail: [
              `First half: ${s.early_kw!.toFixed(0)} kW · second half: ${s.late_kw!.toFixed(0)} kW`,
              `${s.n_fit} samples above ${a.result.params.min_speed_kmh.toFixed(0)} km/h`,
              ...(s.low_power ? ['Low power all the way: battery may have been empty already'] : []),
            ],
          })),
      ),
    [laps],
  );

  const thresholds = laps.map((a) => a.result.params.clip_threshold_kw);
  const sameThr = thresholds.every((t) => t === thresholds[0]);

  return (
    <>
      <div className={compare ? 'grid-2' : ''}>
        {laps.map((a) => (
          <AnswerCard a={a} key={a.role} />
        ))}
      </div>

      <section className="card">
        <h2>Speed trace</h2>
        <p className="sub">
          {compare ? 'Strips along the top: straights tested on each lap (A above, B below). ' : 'Shaded: straights that were tested. '}
          <span style={{ color: 'var(--clip)', fontWeight: 600 }}>Crimson</span>: power faded late (clipping).
        </p>
        {compare && <Legend laps={laps} />}
        <LineChart
          series={speed}
          bands={[...bands, ...slowBands]}
          xLabel="Distance (km)"
          yLabel="Speed (km/h)"
          xFmt={KM}
          yUnit="km/h"
          height={280}
          ariaLabel="Speed against distance around the lap"
        />
      </section>

      <div className="grid-2">
        <section className="card">
          <h2>Clipping test</h2>
          <p className="sub">Change in power from the first half of each straight to the second. Below the dashed line counts as clipping.</p>
          {compare && <Legend laps={laps} />}
          <BarChart bars={bars} threshold={sameThr ? thresholds[0] : thresholds} ariaLabel="Late minus early power for each straight" />
        </section>
        <section className="card">
          <h2>Power on the straights</h2>
          <p className="sub">m·a·v + ½ρC_dA·v³ at each sample above the speed cut-off. A step down partway along is the battery running out.</p>
          {compare && <Legend laps={laps} />}
          <LineChart series={power} xLabel="Distance (km)" yLabel="Power (kW)" xFmt={KM} yUnit="kW" height={240} ariaLabel="Estimated power along each straight" />
        </section>
      </div>

      <div className={compare ? 'grid-2' : ''}>
        {laps.map((a) => (
          <section className="card" key={a.role}>
            <h2>Track map{compare ? ` · ${a.label}` : ''}</h2>
            <p className="sub">From OpenF1 car positions. Tested straights are coloured and named by the corner they lead into.</p>
            <TrackMap loc={a.lap.loc} result={a.result} role={a.role} />
          </section>
        ))}
      </div>

      <section className="card">
        <h2>Straights</h2>
        <StraightsTable laps={laps} />
      </section>

      <section className="card">
        <h2>Slowing at full throttle</h2>
        <p className="sub">
          Stretches where the car lost speed on a straight with the pedal flat. A car at steady power keeps accelerating toward its top speed, so
          this only happens when power drops: in 2026, usually the battery running out. It needs no drag estimate. "At least" is the missing
          power implied by the slowing alone (m·a·v); the real loss is larger.
        </p>
        <SlowingTable laps={laps} />
      </section>

      <section className="card">
        <h2>Braking zones</h2>
        <BrakingTable laps={laps} />
      </section>

      {compare && <CompareNote laps={laps} />}
    </>
  );
}

function Legend({ laps }: { laps: AnalyzedLap[] }) {
  return (
    <div className="legend">
      {laps.map((a) => (
        <span key={a.role}>
          <i style={{ background: `var(--${a.role === 'lapA' ? 'lap-a' : 'lap-b'})` }} />
          {a.role === 'lapA' ? 'A' : 'B'} · {a.label}
        </span>
      ))}
    </div>
  );
}

function CompareNote({ laps }: { laps: AnalyzedLap[] }) {
  const [a, b] = laps;
  const ra = a.result;
  const rb = b.result;
  if (ra.cda === null || rb.cda === null || ra.p_best_kw === null || rb.p_best_kw === null) return null;
  return (
    <section className="card">
      <h2>A vs B</h2>
      <div className="facts">
        <span>
          Drag area <b className="num">{signed(((rb.cda - ra.cda) / ra.cda) * 100)}%</b>
        </span>
        <span>
          Best straight power <b className="num">{signed(rb.p_best_kw - ra.p_best_kw)} kW</b>
        </span>
        <span>
          Clipping straights <b className="num">{ra.n_clipping}</b> → <b className="num">{rb.n_clipping}</b>
        </span>
        <span>
          Lap time <b className="num">{signed((b.lap.lap.lap_duration ?? 0) - (a.lap.lap.lap_duration ?? 0), 3)} s</b>
        </span>
      </div>
    </section>
  );
}
