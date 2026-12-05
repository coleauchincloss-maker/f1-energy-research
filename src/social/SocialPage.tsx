import { useEffect, useMemo, useRef, useState } from 'react';
import { loadIndex, loadSession } from '../hub/data';
import type { HubIndex, SessionData } from '../hub/types';
import { Loading, NotReady, PageHead, SESSION_SHORT, useAsync } from '../hub/ui/common';
import { buildSlides, caption, type Slide } from './slides';
import { H, HANDLE_KEY, W } from './draw';

function readHandle(): string {
  try {
    return localStorage.getItem(HANDLE_KEY) ?? '';
  } catch {
    return '';
  }
}

/** Recent sessions worth posting about: qualifying, sprint and race. */
function recent(ix: HubIndex) {
  const out: { year: number; key: number; label: string; round: number; circuitKey: number; end: string }[] = [];
  for (const [y, ms] of Object.entries(ix.seasons))
    for (const m of ms)
      for (const s of m.sessions)
        if (s.built && ['q', 'sq', 's', 'r'].includes(s.code))
          out.push({
            year: Number(y),
            key: s.key,
            label: `${y} ${m.name.replace(' Grand Prix', ' GP')} · ${SESSION_SHORT[s.code]}`,
            round: m.round,
            circuitKey: m.circuitKey,
            end: s.end,
          });
  return out.sort((a, b) => b.end.localeCompare(a.end));
}

export function SocialPage({ year, sessionKey }: { year: number | null; sessionKey: number | null }) {
  const ix = useAsync(loadIndex, []);
  if (ix.state === 'loading') return <Loading />;
  if (ix.state === 'error') return <NotReady msg={ix.msg} />;
  const list = recent(ix.data);
  const pick = (sessionKey && list.find((x) => x.key === sessionKey)) || list[0];
  if (!pick) return <NotReady msg="No sessions processed yet." />;
  return (
    <main>
      <PageHead
        kicker="Social kit"
        title="Instagram posts"
        sub="Ready-made carousel slides (1080×1350) and a caption for each session. Download, check, post."
        right={
          <div className="field" style={{ minWidth: 260 }}>
            <label htmlFor="social-session">Session</label>
            <select id="social-session" value={pick.key} onChange={(e) => (window.location.hash = `#/social/${list.find((x) => x.key === +e.target.value)!.year}/${e.target.value}`)}>
              {list.slice(0, 60).map((x) => (
                <option key={x.key} value={x.key}>
                  {x.label}
                </option>
              ))}
            </select>
          </div>
        }
      />
      <Kit ix={ix.data} year={year ?? pick.year} pick={pick} />
    </main>
  );
}

function Kit({ ix, pick }: { ix: HubIndex; year: number; pick: ReturnType<typeof recent>[number] }) {
  const s = useAsync(() => loadSession(pick.year, pick.key), [pick.key]);
  // Same circuit, previous season's qualifying, for the comparison slide.
  const prevKey = useMemo(() => {
    const m = ix.seasons[pick.year - 1]?.find((x) => x.circuitKey === pick.circuitKey);
    return m?.sessions.find((x) => x.code === 'q' && x.built)?.key ?? null;
  }, [ix, pick]);
  const prev = useAsync(() => (prevKey ? loadSession(pick.year - 1, prevKey).catch(() => null) : Promise.resolve(null)), [prevKey]);
  const [handle, setHandle] = useState(readHandle);
  const [fontsReady, setFontsReady] = useState(false);
  useEffect(() => {
    Promise.all([
      document.fonts?.load("700 64px 'Barlow Semi Condensed'"),
      document.fonts?.load("500 30px 'Barlow Semi Condensed'"),
      document.fonts?.load("600 30px 'JetBrains Mono'"),
    ])
      .catch(() => undefined)
      .finally(() => setFontsReady(true));
  }, []);
  if (s.state === 'loading' || prev.state === 'loading') return <Loading what="Building slides…" />;
  if (s.state === 'error') return <NotReady msg={s.msg} />;
  const inp = { s: s.data as SessionData, round: pick.round, prev: prev.state === 'ready' ? prev.data : null };
  const slides = buildSlides(inp);
  const cap = caption(inp, handle);
  const base = `pitwalllab-${pick.year}-${(s.data as SessionData).circuit.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${(s.data as SessionData).code}`;
  return (
    <>
      <section className="card">
        <div className="picker-head">
          <h2 style={{ margin: 0 }}>{slides.length} slides</h2>
          <div className="row-actions">
            <div className="field" style={{ minWidth: 200 }}>
              <label htmlFor="social-handle">Your handle (shown on slides)</label>
              <input
                id="social-handle"
                placeholder="@yourhandle"
                value={handle}
                onChange={(e) => {
                  setHandle(e.target.value);
                  try {
                    localStorage.setItem(HANDLE_KEY, e.target.value);
                  } catch {
                    /* private mode */
                  }
                }}
              />
            </div>
          </div>
        </div>
        <div className="slide-grid">
          {fontsReady &&
            slides.map((sl, i) => <SlideView key={`${pick.key}-${sl.id}-${handle}`} slide={sl} page={`${i + 1}/${slides.length}`} handle={handle} file={`${base}-${i + 1}-${sl.id}.png`} />)}
        </div>
      </section>
      <section className="card">
        <div className="picker-head">
          <h2 style={{ margin: 0 }}>Caption</h2>
          <CopyButton text={cap} />
        </div>
        <textarea className="caption-box" readOnly value={cap} rows={14} aria-label="Instagram caption" />
        <p className="sub">
          Check every number against the session page before posting. Keep the OpenF1 credit and the "unofficial" line: the data licence requires
          attribution and non-commercial use, and it keeps the project clear of F1 trademarks.
        </p>
      </section>
    </>
  );
}

function SlideView({ slide, page, handle, file }: { slide: Slide; page: string; handle: string; file: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, W, H);
    slide.draw(ctx, page, handle);
  }, [slide, page, handle]);
  const download = () => {
    ref.current?.toBlob((b) => {
      if (!b) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = file;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }, 'image/png');
  };
  return (
    <figure className="slide">
      <canvas ref={ref} aria-label={slide.name} />
      <figcaption>
        <span>
          {page} · {slide.name}
        </span>
        <button className="btn" onClick={download}>
          Download PNG
        </button>
      </figcaption>
    </figure>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn primary"
      onClick={() =>
        navigator.clipboard
          ?.writeText(text)
          .then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          })
          .catch(() => undefined)
      }
    >
      {done ? 'Copied' : 'Copy caption'}
    </button>
  );
}
