import { useCallback, useEffect, useMemo, useState } from 'react';
import { Picker, type PickerTarget } from './ui/Picker';
import { Results } from './ui/Results';
import { Advanced } from './ui/Advanced';
import { HowItWorks } from './ui/HowItWorks';
import { runAnalysis, type AnalyzedLap, type Overrides } from './ui/analysis';
import { friendlyError, primeSchedule } from './ui/errors';
import { loadLapRef, type LoadedLap } from './data/lap';
import { decodeState, encodeLap, encodeState, type AppState, type LapRef } from './lib/hash';
import { regsFor } from './config/regs';

type Theme = 'system' | 'light' | 'dark';
const DEFAULT_TARGET: PickerTarget = { year: 2026, circuit: 'monza', session: 'q' };

function readTheme(): Theme {
  try {
    const t = localStorage.getItem('ers-theme');
    return t === 'light' || t === 'dark' ? t : 'system';
  } catch {
    return 'system';
  }
}

function targetOf(r: LapRef): PickerTarget {
  return { year: r.year, circuit: r.circuit, session: r.session, driver: r.driver, lap: r.lap };
}

interface Slot {
  ref: LapRef | null;
  state: 'idle' | 'loading' | 'ready' | 'error';
  lap?: LoadedLap;
  msg?: string;
  status?: string;
}

export function App() {
  const initial = useMemo(() => decodeState(window.location.hash), []);
  const [tab, setTab] = useState<AppState['tab']>(initial.tab);
  const [targets, setTargets] = useState<PickerTarget[]>(
    initial.laps.length ? initial.laps.map(targetOf) : [DEFAULT_TARGET],
  );
  const [compare, setCompare] = useState(initial.laps.length > 1);
  const [slots, setSlots] = useState<Slot[]>([{ ref: null, state: 'idle' }, { ref: null, state: 'idle' }]);
  const [overrides, setOverrides] = useState<Overrides>({});
  const [theme, setTheme] = useState<Theme>(readTheme);

  useEffect(() => {
    primeSchedule();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('ers-theme', theme);
    } catch {
      /* private mode */
    }
  }, [theme]);

  // Links edited by hand, or back/forward.
  useEffect(() => {
    const on = () => {
      const st = decodeState(window.location.hash);
      setTab(st.tab);
      if (st.laps.length) {
        setTargets(st.laps.map(targetOf));
        setCompare(st.laps.length > 1);
      }
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  // Keep the hash in step with what's on screen.
  useEffect(() => {
    const refs = slots
      .slice(0, compare ? 2 : 1)
      .map((s) => s.lap?.ref ?? s.ref)
      .filter((r): r is LapRef => r !== null);
    const h = encodeState({ tab, laps: refs });
    if (h !== window.location.hash && (h || window.location.hash)) {
      history.replaceState(null, '', h || window.location.pathname + window.location.search);
    }
  }, [slots, tab, compare]);

  const load = useCallback((i: number, ref: LapRef) => {
    setSlots((prev) => {
      const cur = prev[i];
      if (cur.ref && encodeLap(cur.ref) === encodeLap(ref) && cur.state !== 'error') return prev;
      const next = prev.slice();
      next[i] = { ref, state: 'loading', status: 'Loading lap…' };
      return next;
    });
    const setStatus = (status: string) =>
      setSlots((prev) => {
        if (!prev[i].ref || encodeLap(prev[i].ref!) !== encodeLap(ref)) return prev;
        const next = prev.slice();
        next[i] = { ...next[i], status };
        return next;
      });
    loadLapRef(ref, setStatus)
      .then((lap) =>
        setSlots((prev) => {
          if (!prev[i].ref || encodeLap(prev[i].ref!) !== encodeLap(ref)) return prev;
          const next = prev.slice();
          next[i] = { ref, state: 'ready', lap };
          return next;
        }),
      )
      .catch((e) =>
        setSlots((prev) => {
          if (!prev[i].ref || encodeLap(prev[i].ref!) !== encodeLap(ref)) return prev;
          const next = prev.slice();
          next[i] = { ref, state: 'error', msg: friendlyError(e) };
          return next;
        }),
      );
  }, []);

  const analyzed = useMemo(() => {
    const out: (AnalyzedLap | { error: string })[] = [];
    slots.slice(0, compare ? 2 : 1).forEach((s, i) => {
      if (s.state !== 'ready' || !s.lap) return;
      try {
        out.push(runAnalysis(s.lap, i === 0 ? 'lapA' : 'lapB', overrides));
      } catch (e) {
        out.push({ error: e instanceof Error ? e.message : String(e) });
      }
    });
    return out;
  }, [slots, compare, overrides]);
  const good = analyzed.filter((a): a is AnalyzedLap => !('error' in a));
  const bad = analyzed.filter((a): a is { error: string } => 'error' in a);

  const a = slots[0].lap?.ref ?? slots[0].ref;
  const startCompare = (t: PickerTarget) => {
    setTargets([targets[0], t]);
    setCompare(true);
  };

  const regsA = regsFor(a?.year ?? 2026);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="stripe" aria-hidden />
          <h1>ERS Clipping Lab</h1>
          <span className="tag">Was that car clipping?</span>
        </div>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'lap'} onClick={() => setTab('lap')}>
            Lap analysis
          </button>
          <button role="tab" aria-selected={tab === 'how'} onClick={() => setTab('how')}>
            How it works
          </button>
        </div>
        <button
          className="icon-btn"
          onClick={() => setTheme(theme === 'system' ? 'dark' : theme === 'dark' ? 'light' : 'system')}
          title="Colour scheme"
        >
          {theme === 'system' ? 'Auto' : theme === 'dark' ? 'Dark' : 'Light'}
        </button>
      </header>

      {tab === 'how' ? (
        <HowItWorks />
      ) : (
        <main>
          <Picker
            role="lapA"
            title={compare ? 'Lap A' : 'Pick a lap'}
            target={targets[0]}
            onChange={(r) => load(0, r)}
            extra={
              !compare && a ? (
                <div className="row-actions">
                  <button className="btn" onClick={() => startCompare({ year: a.year, circuit: a.circuit, session: a.session, rank: 1 })}>
                    Compare driver
                  </button>
                  <button
                    className="btn"
                    onClick={() => startCompare({ year: a.year === 2026 ? 2025 : 2026, circuit: a.circuit, session: a.session })}
                  >
                    Compare {a.year === 2026 ? 2025 : 2026}
                  </button>
                </div>
              ) : null
            }
          />
          {compare && (
            <Picker
              role="lapB"
              title="Lap B"
              target={targets[1] ?? { year: a?.year ?? 2026, circuit: a?.circuit, session: a?.session, rank: 1 }}
              onChange={(r) => load(1, r)}
              extra={
                <button className="btn" onClick={() => setCompare(false)}>
                  Stop comparing
                </button>
              }
            />
          )}

          <Advanced
            value={overrides}
            onChange={setOverrides}
            defaults={{ mass: regsA.mass_kg.value, threshold: 0.25 * (regsA.mguk_kw.value ?? 200) }}
          />

          {slots.slice(0, compare ? 2 : 1).map((s, i) =>
            s.state === 'loading' ? (
              <div className="card status" role="status" key={i}>
                <span className="spinner" aria-hidden /> {compare ? `Lap ${i ? 'B' : 'A'}: ` : ''}
                {s.status ?? 'Loading lap…'}
              </div>
            ) : s.state === 'error' ? (
              <div className="card status error" role="alert" key={i}>
                {compare ? `Lap ${i ? 'B' : 'A'}: ` : ''}
                {s.msg}
                <button className="btn" style={{ marginLeft: 8 }} onClick={() => s.ref && load(i, s.ref)}>
                  Try again
                </button>
              </div>
            ) : null,
          )}
          {bad.map((b, i) => (
            <div className="card status error" role="alert" key={`bad${i}`}>
              Couldn't analyse this lap: {b.error}
            </div>
          ))}

          {good.length > 0 && (!compare || good.length === 2) && <Results laps={good} />}
          {good.length === 0 && slots[0].state === 'idle' && <div className="empty">Pick a season, race, session and driver above.</div>}
        </main>
      )}

      <footer className="footer">
        Data from <a href="https://openf1.org">OpenF1</a> (CC BY-NC-SA 4.0), an unofficial community project. This site is not associated with Formula 1,
        the FIA or any team. Power and drag are estimates from speed alone; battery charge is inferred, never measured. Non-commercial, free to use.
      </footer>
    </div>
  );
}
