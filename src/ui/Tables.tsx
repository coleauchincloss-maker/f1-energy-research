import type { AnalyzedLap } from './analysis';
import type { Straight } from '../engine/types';
import { signed } from '../charts/BarChart';

const dot = (role: 'lapA' | 'lapB') => (
  <span className="lapdot" style={{ background: `var(--${role === 'lapA' ? 'lap-a' : 'lap-b'})` }} aria-hidden />
);

function verdict(s: Straight, thr: number) {
  if (s.status === 'cut_by_lap_line') return <span className="pill skip">Not tested · cut by the lap line</span>;
  if (s.status === 'too_few_fast_samples') return <span className="pill skip">Not tested · too little above the speed cut-off</span>;
  if (s.status === 'fit_failed') return <span className="pill skip">Not tested · fit failed</span>;
  const short = !s.confident ? (
    <span className="pill skip" title="Fewer than 20 usable samples: a short straight, or flat out through curves. Shown, but not counted in the headline.">
      Short · low confidence
    </span>
  ) : null;
  if (s.clipping)
    return (
      <>
        {short}{' '}
      <span className="pill clip" title={`Power fell more than ${thr.toFixed(0)} kW from the first half to the second`}>
        Clipping
      </span>
      </>
    );
  if (short) return short;
  if (s.low_power)
    return (
      <span className="pill low" title="No late fade, but power was low all the way: the battery may already have been empty">
        Low power throughout
      </span>
    );
  return <span className="pill ok">No clipping</span>;
}

const f0 = (v: number | null) => (v === null ? '—' : v.toFixed(0));

export function StraightsTable({ laps }: { laps: AnalyzedLap[] }) {
  const showDrs = laps.some((l) => [...l.drsShare.values()].some((v) => v > 0));
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Straight</th>
            <th className="hide-sm">Length</th>
            <th className="hide-sm">Top</th>
            <th>Power</th>
            <th className="hide-sm">Early</th>
            <th className="hide-sm">Late</th>
            <th>Change</th>
            {showDrs && <th>DRS</th>}
            <th style={{ textAlign: 'left' }}>Verdict</th>
          </tr>
        </thead>
        <tbody>
          {laps.flatMap((l) =>
            l.result.straights.map((s) => (
              <tr key={`${l.role}-${s.index}`} className={s.status === 'used' ? '' : 'dim'}>
                <td>
                  {laps.length > 1 && dot(l.role)}
                  {s.corner ? `→ ${s.corner}` : s.name}
                </td>
                <td className="num hide-sm">{(s.length_m / 1000).toFixed(2)} km</td>
                <td className="num hide-sm">{s.max_kmh.toFixed(0)}</td>
                <td className="num">{f0(s.power_kw)}</td>
                <td className="num hide-sm">{f0(s.early_kw)}</td>
                <td className="num hide-sm">{f0(s.late_kw)}</td>
                <td className="num">{s.delta_kw === null ? '—' : signed(s.delta_kw)}</td>
                {showDrs && <td className="num">{l.drsShare.get(s.index) ? `${Math.round(100 * l.drsShare.get(s.index)!)}%` : '—'}</td>}
                <td className="verdict">{verdict(s, l.result.params.clip_threshold_kw)}</td>
              </tr>
            )),
          )}
        </tbody>
      </table>
      <p className="sub" style={{ marginTop: 8 }}>
        Power, early and late in kW, from the power balance on samples above {laps[0].result.params.min_speed_kmh.toFixed(0)} km/h. Top speed in km/h.
        {showDrs && ' DRS = share of the straight with the flap open; drag is lower there, which the single drag-area fit does not model.'}
      </p>
    </div>
  );
}

export function BrakingTable({ laps }: { laps: AnalyzedLap[] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Corner</th>
            <th className="hide-sm">At</th>
            <th>In</th>
            <th>Min</th>
            <th>Decel</th>
            <th className="hide-sm">Braking</th>
          </tr>
        </thead>
        <tbody>
          {laps.flatMap((l) =>
            l.result.braking.map((b) => (
              <tr key={`${l.role}-${b.index}`}>
                <td>
                  {laps.length > 1 && dot(l.role)}
                  {b.name}
                </td>
                <td className="num hide-sm">{(b.d_start / 1000).toFixed(2)} km</td>
                <td className="num">{b.entry_kmh.toFixed(0)}</td>
                <td className="num">{b.min_kmh.toFixed(0)}</td>
                <td className="num">{b.peak_decel_g.toFixed(1)} g</td>
                <td className="num hide-sm">
                  {b.distance_m.toFixed(0)} m · {b.duration_s.toFixed(1)} s
                </td>
              </tr>
            )),
          )}
        </tbody>
      </table>
      <p className="sub" style={{ marginTop: 8 }}>
        In and Min speeds in km/h. Peak deceleration is from smoothed speed at about 3.7 samples a second, so short, sharp peaks read low.
      </p>
    </div>
  );
}

export function SlowingTable({ laps }: { laps: AnalyzedLap[] }) {
  const rows = laps.flatMap((l) => l.result.slowing.events.map((e, i) => ({ l, e, i })));
  if (!rows.length) return <p className="sub">None on this lap{laps.length > 1 ? 's' : ''}.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Where</th>
            <th>For</th>
            <th>Speed</th>
            <th>At least</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ l, e, i }) => (
            <tr key={`${l.role}-${i}`}>
              <td>
                {laps.length > 1 && dot(l.role)}
                {e.corner ? `→ ${e.corner}` : e.name}
              </td>
              <td className="num">{e.duration_s.toFixed(1)} s</td>
              <td className="num">
                {e.from_kmh.toFixed(0)}→{e.to_kmh.toFixed(0)} km/h
              </td>
              <td className="num">{e.kw.toFixed(0)} kW short</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
