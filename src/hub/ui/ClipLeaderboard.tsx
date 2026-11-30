import { useState } from 'react';
import type { SessionData } from '../types';
import { slugify } from '../data';
import { DriverName, fmtLap } from './common';

type Sort = 'lap' | 'worst' | 'power';

export function ClipLeaderboard({ s, year, limit }: { s: SessionData; year: number; limit?: number }) {
  const [sort, setSort] = useState<Sort>('lap');
  const by = new Map(s.drivers.map((d) => [d.n, d]));
  const rows = [...(s.clipping ?? [])];
  rows.sort((a, b) =>
    sort === 'lap'
      ? a.time - b.time
      : sort === 'worst'
        ? (a.worst?.kw ?? 0) - (b.worst?.kw ?? 0)
        : (b.pBest ?? -1) - (a.pBest ?? -1),
  );
  const shown = limit ? rows.slice(0, limit) : rows;
  const maxFade = Math.max(1, ...rows.map((r) => -(r.worst?.kw ?? 0)));
  if (!rows.length) return <p className="sub">No laps could be analysed for this session.</p>;
  const nReliable = rows.filter((r) => r.reliable).length;
  const lab = (n: number, lap: number) => `#/lab/${year}-${slugify(s.circuit)}-${s.code}-${n}-l${lap}`;
  return (
    <>
      {nReliable < rows.length / 2 && (
        <p className="badge warn" style={{ display: 'inline-block', marginBottom: 8 }}>
          Only {nReliable} of {rows.length} laps passed the drag-area check here: treat verdicts and kW figures as rough
        </p>
      )}
      {!limit && (
        <div className="row-actions" style={{ marginBottom: 8 }} role="group" aria-label="Sort by">
          {(
            [
              ['lap', 'Lap time'],
              ['worst', 'Biggest fade'],
              ['power', 'Most power'],
            ] as [Sort, string][]
          ).map(([k, label]) => (
            <button key={k} className={`btn ${sort === k ? 'primary' : ''}`} aria-pressed={sort === k} onClick={() => setSort(k)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="table-wrap">
        <table className="clip-table">
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Driver</th>
              <th className="hide-sm">Lap</th>
              <th>Clipping</th>
              <th style={{ textAlign: 'left' }}>Worst fade</th>
              <th className="hide-sm">Power</th>
              <th className="hide-sm">Drag</th>
              <th className="hide-sm">Top</th>
              <th aria-label="Open in Telemetry Lab" />
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const fade = -(r.worst?.kw ?? 0);
              return (
                <tr key={r.n}>
                  <td style={{ textAlign: 'left' }}>
                    <DriverName d={by.get(r.n)} year={year} />
                  </td>
                  <td className="num hide-sm">{fmtLap(r.time)}</td>
                  <td className="num">
                    {r.used ? (
                      <>
                        <b>{r.clipping}</b>/{r.used}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td style={{ textAlign: 'left', minWidth: 120 }}>
                    {r.worst ? (
                      <span className="fade" title={`Power fell ${fade.toFixed(0)} kW from the first half to the second, into ${r.worst.name}`}>
                        <span className="fade-bar" style={{ width: `${(fade / maxFade) * 100}%` }} />
                        <span className="num fade-val">−{fade.toFixed(0)} kW</span>
                        <span className="fade-where">{r.worst.name}</span>
                      </span>
                    ) : (
                      <span className="sub">none</span>
                    )}
                  </td>
                  <td className="num hide-sm" title={r.reliable ? '' : 'Drag area uncertain on this lap: power is rough'}>
                    {r.pBest === null ? '—' : `${r.reliable ? '' : '≈'}${r.pBest.toFixed(0)}`}
                  </td>
                  <td className="num hide-sm" title={r.reliable ? '' : 'Drag area uncertain on this lap'}>
                    {r.cda === null ? '—' : `${r.reliable ? '' : '≈'}${r.cda.toFixed(2)}`}
                  </td>
                  <td className="num hide-sm">{r.vmax.toFixed(0)}</td>
                  <td>
                    <a className="open-lab" href={lab(r.n, r.lap)} title="Open this lap in the Telemetry Lab">
                      Open →
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="sub" style={{ marginTop: 8 }}>
        Clipping = straights where power fell late, out of the long straights tested. Power in kW at the wheels and drag area in m²; ≈ means the
        drag fit was uncertain on that lap, so treat those as rough. Top speed in km/h.
      </p>
    </>
  );
}
