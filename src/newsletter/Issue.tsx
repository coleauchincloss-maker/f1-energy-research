// The weekly newsletter issue, written as email-safe HTML: tables, inline
// styles, no scripts, 600 px wide. The same component renders the preview
// on the site and the HTML that gets sent to Buttondown as a draft.

import type { DriverInfo, SeasonData, SessionData } from '../hub/types';
import { EXPLAINERS, type Explainer } from './explainers';

export interface IssueInput {
  year: number;
  round: number;
  meetingName: string;
  circuit: string;
  race: SessionData | null;
  quali: SessionData | null;
  prevQuali: SessionData | null;
  season: SeasonData | null;
  site: string; // absolute site URL, ending in '/'
  images: { leaderboard?: string; era?: string }; // URLs (hosted PNGs) or data URLs for previews
  issueNo: number;
}

const C = {
  bg: '#f3f4f6',
  card: '#ffffff',
  ink: '#15181c',
  ink2: '#5b636e',
  ink3: '#8a929c',
  line: '#e4e7eb',
  accent: '#c4144a',
  blue: '#257de0',
  font: "'Helvetica Neue', Helvetica, Arial, sans-serif",
  mono: "'SFMono-Regular', Menlo, Consolas, monospace",
};

const lapTime = (x: number | null | undefined) => {
  if (x === null || x === undefined) return '—';
  const m = Math.floor(x / 60);
  return m ? `${m}:${(x - 60 * m).toFixed(3).padStart(6, '0')}` : x.toFixed(3);
};

export function issueSubject(i: IssueInput): string {
  const w = winner(i);
  return `${i.meetingName.replace(' Grand Prix', ' GP')}: ${w ? `${w.last} wins` : 'weekend debrief'}${slowTop(i) ? ', and every car ran short of battery' : ''}`;
}

export function issuePreheader(_i: IssueInput): string {
  return 'Results, the championship, and what the speed data says about the power units — in five minutes.';
}

function by(s: SessionData | null) {
  return new Map<number, DriverInfo>((s?.drivers ?? []).map((d) => [d.n, d]));
}
function winner(i: IssueInput) {
  const r = i.race?.results.find((x) => x.pos === 1);
  return r ? by(i.race).get(r.n) ?? null : null;
}
function slowTop(i: IssueInput) {
  const rows = i.quali?.clipping ?? [];
  if (i.year < 2026 || !rows.length || !rows.some((r) => typeof r.slowS === 'number')) return null;
  const n = rows.filter((r) => r.slowS > 0).length;
  const sorted = [...rows].sort((a, b) => (a.slowS ?? 0) - (b.slowS ?? 0));
  return { n, of: rows.length, median: sorted[Math.floor(sorted.length / 2)].slowS, most: sorted[sorted.length - 1] };
}

export function Issue({ i, explainer }: { i: IssueInput; explainer?: Explainer }) {
  const race = i.race;
  const q = i.quali;
  const rb = by(race);
  const qb = by(q);
  const w = winner(i);
  const pole = q?.results.find((x) => x.pos === 1);
  const poleD = pole ? qb.get(pole.n) : undefined;
  const p2 = race?.results.find((x) => x.pos === 2);
  const slow = slowTop(i);
  const prevSlow = (() => {
    const rows = i.prevQuali?.clipping ?? [];
    if (!rows.length || !rows.some((r) => typeof r.slowS === 'number')) return null;
    const s = [...rows].sort((a, b) => (a.slowS ?? 0) - (b.slowS ?? 0));
    return s[Math.floor(s.length / 2)].slowS;
  })();
  const poleT = q?.trace?.time ?? null;
  const prevPoleT = i.prevQuali?.trace?.time ?? null;
  const ex = explainer ?? EXPLAINERS[(i.issueNo - 1) % EXPLAINERS.length];
  // Standings as they stood after this weekend (not after later rounds).
  const last = i.season
    ? i.season.rounds.find((r) => r.round === i.round && Object.keys(r.points).length) ??
      [...i.season.rounds].reverse().find((r) => r.round <= i.round && Object.keys(r.points).length) ??
      null
    : null;
  const sb = new Map((i.season?.drivers ?? []).map((d) => [d.n, d]));
  const standings = last ? Object.entries(last.points).sort((a, b) => b[1] - a[1]).slice(0, 5) : [];
  const leaderPts = standings[0]?.[1] ?? 0;
  const url = (h: string) => `${i.site}${h}`;
  const slug = i.circuit.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const stats: [string, string, string][] = [];
  if (w && p2 && typeof p2.gap === 'number') stats.push(['Winning margin', `${p2.gap.toFixed(3)} s`, `${w.last} over ${rb.get(p2.n)?.last ?? ''}`]);
  if (poleD && poleT) stats.push(['Pole lap', lapTime(poleT), `${poleD.last}${prevPoleT ? ` · ${poleT > prevPoleT ? '+' : '−'}${Math.abs(poleT - prevPoleT).toFixed(3)} s vs ${i.year - 1}` : ''}`]);
  if (slow) stats.push(['Slowing at full throttle', `${slow.median.toFixed(1)} s`, `typical pole-shootout lap${prevSlow !== null ? ` · ${prevSlow.toFixed(1)} s in ${i.year - 1}` : ''}`]);
  else {
    const stop = [...(race?.pits ?? [])].filter((p) => p.stop !== null).sort((a, b) => a.stop! - b.stop!)[0];
    if (stop) stats.push(['Quickest pit stop', `${stop.stop!.toFixed(1)} s`, rb.get(stop.n)?.name ?? '']);
  }

  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ background: C.bg, fontFamily: C.font, color: C.ink }}>
      <tbody>
        <tr>
          <td align="center" style={{ padding: '24px 12px' }}>
            {/* preheader (inbox preview text) */}
            <div style={{ display: 'none', maxHeight: 0, overflow: 'hidden' }}>{issuePreheader(i)}</div>
            <table role="presentation" width={600} cellPadding={0} cellSpacing={0} style={{ width: '100%', maxWidth: 600, background: C.card, borderRadius: 12, overflow: 'hidden' }}>
              <tbody>
                {/* masthead */}
                <tr>
                  <td style={{ background: '#0f1113', padding: '22px 28px' }}>
                    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
                      <tbody>
                        <tr>
                          <td style={{ borderLeft: `5px solid ${C.accent}`, paddingLeft: 12, color: '#fff', fontSize: 20, fontWeight: 700, letterSpacing: 2 }}>PIT WALL LAB</td>
                          <td align="right" style={{ color: '#a8aeb5', fontSize: 12, letterSpacing: 1 }}>
                            WEEKEND DEBRIEF · NO. {i.issueNo}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </td>
                </tr>
                {/* headline */}
                <tr>
                  <td align="left" style={{ padding: '28px 28px 8px', textAlign: 'left' }}>
                    <div style={{ fontSize: 12, letterSpacing: 1.5, color: C.ink2, textTransform: 'uppercase', fontWeight: 700 }}>
                      Round {i.round} · {i.circuit} · {i.year}
                    </div>
                    <h1 style={{ fontSize: 30, lineHeight: 1.15, margin: '8px 0 12px', fontWeight: 800, textTransform: 'none', letterSpacing: 0 }}>{issueSubject(i)}</h1>
                    <p style={{ fontSize: 16, lineHeight: 1.55, color: C.ink2, margin: 0 }}>
                      {w ? `${w.name} won the ${i.meetingName}` : `The ${i.meetingName} weekend is done`}
                      {poleD ? ` from ${pole?.n === race?.results.find((x) => x.pos === 1)?.n ? 'pole' : `a grid led by ${poleD.name}`}` : ''}.{' '}
                      {slow
                        ? `In qualifying, ${slow.n} of ${slow.of} drivers lost speed on a straight with the throttle fully down — the clearest sign of the battery running out — and this week we look at why.`
                        : 'Below: the result, the championship, and one piece of engineering explained.'}
                    </p>
                  </td>
                </tr>
                {/* key numbers */}
                {stats.length > 0 && (
                  <tr>
                    <td style={{ padding: '16px 20px 4px' }}>
                      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}>
                        <tbody>
                          <tr>
                            {stats.map(([label, val, sub]) => (
                              <td key={label} valign="top" align="left" style={{ padding: 6, width: `${100 / stats.length}%`, textAlign: 'left' }}>
                                <div style={{ background: C.bg, borderRadius: 10, padding: '12px 12px 14px', minHeight: 96 }}>
                                  <div style={{ fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: C.ink2, fontWeight: 700 }}>{label}</div>
                                  <div style={{ fontSize: 22, fontWeight: 800, fontFamily: C.mono, margin: '4px 0', whiteSpace: 'nowrap' }}>{val}</div>
                                  <div style={{ fontSize: 12, color: C.ink2, lineHeight: 1.4 }}>{sub}</div>
                                </div>
                              </td>
                            ))}
                          </tr>
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
                {/* result */}
                {race && (
                  <Section title="The result" link={url(`#/race/${i.year}/${slug}`)} linkText="Full race page">
                    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ fontSize: 15 }}>
                      <tbody>
                        {race.results.slice(0, 10).map((r) => {
                          const d = rb.get(r.n);
                          return (
                            <tr key={r.n}>
                              <td align="left" style={{ padding: '7px 0', borderBottom: `1px solid ${C.line}`, width: 40, fontFamily: C.mono, color: C.ink2, textAlign: 'left' }}>{r.status || r.pos}</td>
                              <td align="left" style={{ padding: '7px 0', borderBottom: `1px solid ${C.line}`, textAlign: 'left' }}>
                                <span style={{ display: 'inline-block', width: 4, height: 14, background: d?.colour ? `#${d.colour}` : C.ink3, borderRadius: 2, marginRight: 8, verticalAlign: -2 }} />
                                <b>{d?.name ?? `#${r.n}`}</b> <span style={{ color: C.ink3, fontSize: 13 }}>{d?.team}</span>
                              </td>
                              <td align="right" style={{ padding: '7px 0', borderBottom: `1px solid ${C.line}`, fontFamily: C.mono, fontSize: 13, color: C.ink2 }}>
                                {r.pos === 1 ? 'Winner' : typeof r.gap === 'number' ? `+${r.gap.toFixed(3)}` : r.gap ?? ''}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </Section>
                )}
                {/* engineering: the battery */}
                {q?.clipping && (
                  <Section title={slow ? 'Who ran out of battery?' : 'Where the power went'} link={url(`#/race/${i.year}/${slug}/q`)} linkText="Every driver's lap">
                    <p style={P}>
                      {slow ? (
                        <>
                          Under the {i.year} rules about half of an F1 car's power is electric, and the battery can only spend so much energy per lap.
                          When it runs dry on a straight, the car can actually <b>lose speed with the throttle fully down</b>. On their fastest qualifying
                          laps, the typical driver spent <b>{slow.median.toFixed(1)} seconds</b> per lap doing exactly that
                          {prevSlow !== null ? `, against ${prevSlow.toFixed(1)} s at the same track in ${i.year - 1}` : ''}.{' '}
                          {qb.get(slow.most.n)?.name} spent the longest: {slow.most.slowS.toFixed(1)} s
                          {slow.most.slow?.[0] ? `, most of it ${/km$/.test(slow.most.slow[0].name) ? `around the ${slow.most.slow[0].name} mark` : `into ${slow.most.slow[0].name}`}` : ''}.
                        </>
                      ) : (
                        <>We estimate every car's power on each straight from speed alone and check whether it fades late, the sign of the battery running out.</>
                      )}
                    </p>
                    {i.images.leaderboard && <Img src={i.images.leaderboard} alt="Seconds each driver spent losing speed at full throttle in qualifying" />}
                    {i.images.era && (
                      <>
                        <p style={P}>
                          Same track, one year apart: {i.year - 1}'s pole lap (orange) against {i.year}'s (blue). The shaded stretches are where the
                          {` ${i.year}`} car was slowing with the pedal flat.
                        </p>
                        <Img src={i.images.era} alt={`${i.year - 1} and ${i.year} pole laps at ${i.circuit}, speed against distance`} />
                      </>
                    )}
                    <p style={{ ...P, fontSize: 13, color: C.ink3 }}>
                      How we know: we never see the battery. We infer power from speed using P = m·a·v + ½ρC<sub>d</sub>A·v³, and slowing at full
                      throttle needs no drag estimate at all. <a href={url('#/how')} style={{ color: C.blue }}>Method and limits</a>.
                    </p>
                  </Section>
                )}
                {/* explainer */}
                <tr>
                  <td align="left" style={{ padding: '8px 28px 4px', textAlign: 'left' }}>
                    <div style={{ background: '#0f1113', borderRadius: 12, padding: '22px 22px 18px', color: '#f2f3f5' }}>
                      <div style={{ fontSize: 11, letterSpacing: 1.5, color: '#d93a72', fontWeight: 700 }}>ENGINEERING EXPLAINED · {ex.n}/{EXPLAINERS.length}</div>
                      <h2 style={{ fontSize: 22, margin: '6px 0 10px', color: '#fff', textTransform: 'none', letterSpacing: 0, fontWeight: 800 }}>{ex.title}</h2>
                      {ex.body.map((para, k) => (
                        <p key={k} style={{ fontSize: 15, lineHeight: 1.6, margin: '0 0 10px', color: '#d4d7db' }}>
                          {para}
                        </p>
                      ))}
                      <p style={{ fontSize: 13, color: '#a8aeb5', margin: 0 }}>
                        <b style={{ color: '#fff' }}>In one line:</b> {ex.oneLine}
                      </p>
                    </div>
                  </td>
                </tr>
                {/* standings */}
                {standings.length > 0 && (
                  <Section title={`Championship after round ${last!.round}`} link={url(`#/standings/${i.year}`)} linkText="Full standings">
                    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ fontSize: 15 }}>
                      <tbody>
                        {standings.map(([n, pts], k) => {
                          const d = sb.get(Number(n));
                          return (
                            <tr key={n}>
                              <td align="left" style={{ padding: '7px 0', borderBottom: `1px solid ${C.line}`, width: 30, fontFamily: C.mono, color: C.ink2, textAlign: 'left' }}>{k + 1}</td>
                              <td align="left" style={{ padding: '7px 0', borderBottom: `1px solid ${C.line}`, textAlign: 'left' }}>
                                <span style={{ display: 'inline-block', width: 4, height: 14, background: d?.colour ? `#${d.colour}` : C.ink3, borderRadius: 2, marginRight: 8, verticalAlign: -2 }} />
                                <b>{d?.name ?? n}</b>
                              </td>
                              <td align="right" style={{ padding: '7px 0', borderBottom: `1px solid ${C.line}`, fontFamily: C.mono, fontWeight: 700 }}>
                                {pts}
                                <span style={{ color: C.ink3, fontWeight: 400, fontSize: 12 }}>{k ? `  −${leaderPts - pts}` : ''}</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </Section>
                )}
                {/* footer */}
                <tr>
                  <td align="left" style={{ textAlign: 'left', padding: '18px 28px 26px', fontSize: 12, lineHeight: 1.6, color: C.ink3, borderTop: `1px solid ${C.line}` }}>
                    <p style={{ margin: '0 0 8px' }}>
                      <a href={url('')} style={{ color: C.blue }}>Pit Wall Lab</a> is an unofficial student research project, not associated with Formula 1,
                      the FIA or any team. Timing and telemetry from <a href="https://openf1.org" style={{ color: C.blue }}>OpenF1</a> (CC BY-NC-SA 4.0).
                      Power, drag and battery figures are estimates from speed data; battery charge is inferred, never measured.
                    </p>
                    <p style={{ margin: 0 }}>
                      You're receiving this because you signed up at Pit Wall Lab. <a href="{{ unsubscribe_url }}" style={{ color: C.ink2 }}>Unsubscribe</a>
                    </p>
                  </td>
                </tr>
              </tbody>
            </table>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

const P = { fontSize: 15, lineHeight: 1.6, color: C.ink, margin: '0 0 12px' };

function Section({ title, link, linkText, children }: { title: string; link: string; linkText: string; children: React.ReactNode }) {
  return (
    <tr>
      <td align="left" style={{ padding: '20px 28px 8px', textAlign: 'left' }}>
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ marginBottom: 10 }}>
          <tbody>
            <tr>
              <td align="left" style={{ fontSize: 13, letterSpacing: 1.5, textTransform: 'uppercase', fontWeight: 800, color: C.ink, textAlign: 'left' }}>{title}</td>
              <td align="right" style={{ fontSize: 13 }}>
                <a href={link} style={{ color: C.blue, textDecoration: 'none' }}>
                  {linkText} →
                </a>
              </td>
            </tr>
          </tbody>
        </table>
        {children}
      </td>
    </tr>
  );
}

function Img({ src, alt }: { src: string; alt: string }) {
  return <img src={src} alt={alt} width={544} style={{ width: '100%', maxWidth: 544, height: 'auto', display: 'block', borderRadius: 10, margin: '4px 0 14px' }} />;
}
