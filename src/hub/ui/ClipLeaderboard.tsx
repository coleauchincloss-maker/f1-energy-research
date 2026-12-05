import { useState } from 'react';
import type { ClipRow, SessionData } from '../types';
import { slugify } from '../data';
import { DriverName, fmtLap } from './common';

type Sort = 'lap' | 'slow' | 'worst' | 'power';

/** 2026 rules: lead with the drag-free "slowing at full throttle" measure. */
export const slowingEra = (year: number) => year >= 2026;

/** Older data (built before the slowing measure existed) has no slowS. */
const hasSlow = (rows: ClipRow[]) => rows.some((r) => typeof r.slowS === 'number');

export function ClipLeaderboard({ s, year, limit }: { s: SessionData; year: number; limit?: number }) {
  const rows = [...(s.clipping ?? [])];
  const slowLead = slowingEra(year) && hasSlow(rows);
  const [sort, setSort] = useState<Sort>(slowLead ? 'slow' : 'lap');
  const by = new Map(s.drivers.map((d) => [d.n, d]));
  rows.sort((a, b) =>
    sort === 'lap'
      ? a.time - b.time
      : sort === 'slow'
        ? (b.slowS ?? 0) - (a.slowS ?? 0)
        : sort === 'worst'
          ? (a.worst?.kw ?? 0) - (b.worst?.kw ?? 0)
          : (b.pBest ?? -1) - (a.pBest ?? -1),
  );
  const shown = limit ? rows.slice(0, limit) : rows;
  const maxFade = Math.max(1, ...rows.map((r) => -(r.worst?.kw ?? 0)));
  const maxSlow = Math.max(0.1, ...rows.map((r) => r.slowS ?? 0));
  if (!rows.length) return <p className="sub">No laps could be analysed for this session.</p>;
  const nReliable = rows.filter((r) => r.reliable).length;
  const session = s.drag?.reliable && s.drag.cda !== null;
  const lab = (n: number, lap: number) => `#/lab/${year}-${slugify(s.circuit)}-${s.code}-${n}-l${lap}`;
  const sorts: [Sort, string][] = [
    ['lap', 'Lap time'],
    ...(hasSlow(rows) ? ([['slow', 'Most slowing']] as [Sort, string][]) : []),
    ['worst', 'Biggest fade'],
    ['power', 'Most power'],
  ];
  return (
    <>
      {session ? (
        <p className="sub">
          Drag area fitted once across all {s.drag!.laps} laps in the session: <b className="num">{s.drag!.cda!.toFixed(2)} m²</b>. Every driver is
          compared on that, so only power differs.
        </p>
      ) : (
        nReliable < rows.length / 2 && (
          <p className="badge warn" style={{ display: 'inline-block', marginBottom: 8 }}>
            Only {nReliable} of {rows.length} laps passed the drag-area check here: treat kW figures as rough
            {slowLead ? '. The slowing measure needs no drag area, so it still holds.' : ''}
          </p>
        )
      )}
      {!limit && (
        <div className="row-actions" style={{ marginBottom: 8 }} role="group" aria-label="Sort by">
          {sorts.map(([k, label]) => (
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
              {slowLead && <th style={{ textAlign: 'left' }}>Slowing at full throttle</th>}
              <th className={slowLead ? 'hide-sm' : ''}>Clipping</th>
              {!slowLead && <th style={{ textAlign: 'left' }}>Worst fade</th>}
              <th className="hide-sm">Power</th>
              {!slowLead && <th className="hide-sm">Drag</th>}
              <th className="hide-sm">Top</th>
              <th aria-label="Open in Telemetry Lab" />
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const fade = -(r.worst?.kw ?? 0);
              const top = r.slow?.[0];
              return (
                <tr key={r.n}>
                  <td style={{ textAlign: 'left' }}>
                    <DriverName d={by.get(r.n)} year={year} />
                  </td>
                  <td className="num hide-sm">{fmtLap(r.time)}</td>
                  {slowLead && (
                    <td style={{ textAlign: 'left', minWidth: 130 }}>
                      {r.slowS ? (
                        <span
                          className="fade"
                          title={top ? `Longest: ${top.s.toFixed(1)} s into ${top.name}, ${top.from}→${top.to} km/h, at least ${top.kw} kW short` : ''}
                        >
                          <span className="fade-bar" style={{ width: `${(r.slowS / maxSlow) * 100}%` }} />
                          <span className="num fade-val">{r.slowS.toFixed(1)} s</span>
                          {top && (
                            <span className="fade-where">
                              {top.name} · {top.from}→{top.to} km/h
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="sub">none</span>
                      )}
                    </td>
                  )}
                  <td className={`num ${slowLead ? 'hide-sm' : ''}`}>
                    {r.used ? (
                      <>
                        <b>{r.clipping}</b>/{r.used}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  {!slowLead && (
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
                  )}
                  <td className="num hide-sm" title={r.reliable ? '' : 'Drag area uncertain on this lap: power is rough'}>
                    {r.pBest === null ? '—' : `${r.reliable ? '' : '≈'}${r.pBest.toFixed(0)}`}
                  </td>
                  {!slowLead && (
                    <td className="num hide-sm" title={r.reliable ? '' : 'Drag area uncertain on this lap'}>
                      {r.cda === null ? '—' : `${r.reliable ? '' : '≈'}${r.cda.toFixed(2)}`}
                    </td>
                  )}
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
        {slowLead
          ? 'Slowing at full throttle = seconds per lap the car lost speed on a straight with the pedal flat, which can only happen when power drops (the battery running out). It needs no drag estimate. '
          : ''}
        Clipping = long straights where power fell late, out of those tested. Power in kW at the wheels; ≈ means the drag fit was uncertain, so
        treat it as rough. Top speed in km/h.
      </p>
    </>
  );
}
