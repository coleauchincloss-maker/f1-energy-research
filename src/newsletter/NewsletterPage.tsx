import { useEffect, useMemo, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadIndex, loadSeason, loadSession } from '../hub/data';
import type { HubIndex, MeetingIndex, SessionData } from '../hub/types';
import { Loading, NotReady, PageHead, useAsync } from '../hub/ui/common';
import { buildSlides } from '../social/slides';
import { H, W } from '../social/draw';
import { Issue, issuePreheader, issueSubject, type IssueInput } from './Issue';

/** Weekends with a processed race, newest first. */
function weekends(ix: HubIndex) {
  const out: { year: number; m: MeetingIndex }[] = [];
  for (const [y, ms] of Object.entries(ix.seasons)) for (const m of ms) if (m.sessions.some((s) => s.code === 'r' && s.built)) out.push({ year: Number(y), m });
  return out.sort((a, b) => b.m.end.localeCompare(a.m.end));
}

export function NewsletterPage({ meeting }: { year: number | null; meeting: number | null }) {
  const ix = useAsync(loadIndex, []);
  if (ix.state === 'loading') return <Loading />;
  if (ix.state === 'error') return <NotReady msg={ix.msg} />;
  const list = weekends(ix.data);
  const pick = (meeting && list.find((x) => x.m.key === meeting)) || list[0];
  if (!pick) return <NotReady msg="No race weekends processed yet." />;
  return (
    <main>
      <PageHead
        kicker="Newsletter"
        title="Weekend debrief: draft"
        sub="The issue that would go out after this weekend. On race weekends it's created automatically as a draft in Buttondown for you to check and send."
        right={
          <div className="field" style={{ minWidth: 260 }}>
            <label htmlFor="nl-weekend">Weekend</label>
            <select id="nl-weekend" value={pick.m.key} onChange={(e) => (window.location.hash = `#/newsletter/${list.find((x) => x.m.key === +e.target.value)!.year}/${e.target.value}`)}>
              {list.slice(0, 40).map((x) => (
                <option key={x.m.key} value={x.m.key}>
                  {x.year} {x.m.name.replace(' Grand Prix', ' GP')}
                </option>
              ))}
            </select>
          </div>
        }
      />
      <Draft ix={ix.data} year={pick.year} m={pick.m} issueNo={Math.max(1, list.filter((x) => x.year === pick.year && x.m.end <= pick.m.end).length)} />
    </main>
  );
}

function Draft({ ix, year, m, issueNo }: { ix: HubIndex; year: number; m: MeetingIndex; issueNo: number }) {
  const key = (code: string, mm: MeetingIndex | undefined) => mm?.sessions.find((s) => s.code === code && s.built)?.key ?? null;
  const prevM = ix.seasons[year - 1]?.find((x) => x.circuitKey === m.circuitKey);
  const data = useAsync(async () => {
    const opt = <X,>(p: Promise<X>) => p.catch(() => null);
    const [race, quali, prevQuali, season] = await Promise.all([
      key('r', m) ? opt(loadSession(year, key('r', m)!)) : null,
      key('q', m) ? opt(loadSession(year, key('q', m)!)) : null,
      key('q', prevM) ? opt(loadSession(year - 1, key('q', prevM)!)) : null,
      opt(loadSeason(year)),
    ]);
    return { race, quali, prevQuali, season };
  }, [m.key]);
  const [images, setImages] = useState<IssueInput['images']>({});
  const [view, setView] = useState<'desktop' | 'phone'>('desktop');

  // Chart images: the same drawings as the Instagram slides, as PNGs.
  useEffect(() => {
    if (data.state !== 'ready' || !data.data.quali) return;
    let live = true;
    document.fonts?.ready.then(() => {
      if (!live) return;
      const slides = buildSlides({ s: data.data.quali as SessionData, round: m.round, prev: data.data.prevQuali });
      const png = (id: string) => {
        const sl = slides.find((x) => x.id === id);
        if (!sl) return undefined;
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        sl.draw(c.getContext('2d')!, '', '');
        return c.toDataURL('image/png');
      };
      setImages({ leaderboard: png('leaderboard'), era: png('era') });
    });
    return () => {
      live = false;
    };
  }, [data.state, m.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const input: IssueInput | null = useMemo(
    () =>
      data.state === 'ready'
        ? {
            year,
            round: m.round,
            meetingName: m.name,
            circuit: m.circuit,
            race: data.data.race,
            quali: data.data.quali,
            prevQuali: data.data.prevQuali,
            season: data.data.season,
            site: `${window.location.origin}${import.meta.env.BASE_URL}`,
            images,
            issueNo,
          }
        : null,
    [data, images, issueNo, m, year],
  );
  if (data.state === 'loading' || !input) return <Loading what="Writing the draft…" />;
  if (data.state === 'error') return <NotReady msg={data.msg} />;
  const html = renderToStaticMarkup(<Issue i={input} />);
  return (
    <>
      <section className="card">
        <div className="email-meta">
          <div>
            <span className="sub">Subject</span> <b>{issueSubject(input)}</b>
          </div>
          <div>
            <span className="sub">Preview text</span> {issuePreheader(input)}
          </div>
        </div>
        <div className="row-actions" style={{ margin: '10px 0' }}>
          <button className={`btn ${view === 'desktop' ? 'primary' : ''}`} onClick={() => setView('desktop')}>
            Desktop
          </button>
          <button className={`btn ${view === 'phone' ? 'primary' : ''}`} onClick={() => setView('phone')}>
            Phone
          </button>
          <button className="btn" onClick={() => navigator.clipboard?.writeText(html).catch(() => undefined)}>
            Copy HTML
          </button>
        </div>
        <div className={`email-frame ${view}`}>
          <div dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      </section>
    </>
  );
}
