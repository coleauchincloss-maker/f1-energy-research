// Season → meeting → session → driver → lap. Emits a LapRef once a driver is chosen.

import { useEffect, useState } from 'react';
import {
  SEASONS,
  driversByPace,
  fastestLap,
  lapTime,
  lapsOf,
  listDrivers,
  listMeetings,
  listSessionLaps,
  listSessions,
  timedLaps,
  type Driver,
  type Lap,
  type Meeting,
  type Session,
} from '../data/lap';
import { sessionCode, slug, type LapRef, type SessionCode } from '../lib/hash';
import { friendlyError } from './errors';

export interface PickerTarget {
  year: number;
  circuit?: string;
  session?: SessionCode;
  driver?: number;
  lap?: number | null;
  /** when no driver is given, pick the n-th fastest (0 = fastest) */
  rank?: number;
}

interface Props {
  role: 'lapA' | 'lapB';
  title: string;
  target: PickerTarget;
  onChange: (ref: LapRef) => void;
  extra?: React.ReactNode;
}

type Loadable<T> = { state: 'idle' | 'loading' | 'ready' | 'error'; data: T; msg?: string };
const idle = <T,>(data: T): Loadable<T> => ({ state: 'idle', data });

export function Picker({ role, title, target, onChange, extra }: Props) {
  const [year, setYear] = useState(target.year);
  const [meetings, setMeetings] = useState<Loadable<Meeting[]>>(idle([]));
  const [meetingKey, setMeetingKey] = useState<number | null>(null);
  const [sessions, setSessions] = useState<Loadable<Session[]>>(idle([]));
  const [sessionKey, setSessionKey] = useState<number | null>(null);
  const [drivers, setDrivers] = useState<Loadable<{ drivers: Driver[]; laps: Lap[] }>>(idle({ drivers: [], laps: [] }));
  const [driver, setDriver] = useState<number | null>(null);
  const [lap, setLap] = useState<number | null>(null); // null = fastest
  const [status, setStatus] = useState<string>('');
  // what we're trying to restore (from a link); consumed step by step
  const [want, setWant] = useState<PickerTarget>(target);
  const [nonce, setNonce] = useState(0); // bump to retry after an error

  // a new target from outside (link pasted, "same track other season", etc.)
  const targetKey = JSON.stringify(target);
  useEffect(() => {
    setWant(target);
    setYear(target.year);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);

  useEffect(() => {
    let live = true;
    setMeetings({ state: 'loading', data: [] });
    setStatus(`Loading the ${year} calendar…`);
    listMeetings(year, setStatus)
      .then((ms) => {
        if (!live) return;
        setMeetings({ state: 'ready', data: ms });
        setStatus('');
        const m = (want.circuit && ms.find((x) => slug(x.circuit_short_name) === want.circuit)) || ms[ms.length - 1];
        setMeetingKey(m ? m.meeting_key : null);
      })
      .catch((e) => live && (setMeetings({ state: 'error', data: [], msg: friendlyError(e) }), setStatus('')));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, targetKey, nonce]);

  useEffect(() => {
    if (meetingKey === null) return;
    let live = true;
    setSessions({ state: 'loading', data: [] });
    setStatus('Loading sessions…');
    listSessions(meetingKey, year, setStatus)
      .then((ss) => {
        if (!live) return;
        setSessions({ state: 'ready', data: ss });
        setStatus('');
        const code = want.session ?? 'q';
        const s = ss.find((x) => sessionCode(x.session_name) === code) ?? ss.find((x) => sessionCode(x.session_name) === 'q') ?? ss[ss.length - 1];
        setSessionKey(s ? s.session_key : null);
      })
      .catch((e) => live && (setSessions({ state: 'error', data: [], msg: friendlyError(e) }), setStatus('')));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetingKey, nonce]);

  useEffect(() => {
    const s = sessions.data.find((x) => x.session_key === sessionKey);
    if (!s) return;
    let live = true;
    setDrivers({ state: 'loading', data: { drivers: [], laps: [] } });
    setStatus('Loading drivers and lap times…');
    Promise.all([listDrivers(s, setStatus), listSessionLaps(s, setStatus)])
      .then(([ds, laps]) => {
        if (!live) return;
        setDrivers({ state: 'ready', data: { drivers: ds, laps } });
        setStatus('');
        const ranked = driversByPace(laps, ds);
        const d = ds.find((x) => x.driver_number === want.driver)?.driver_number ?? ranked[Math.min(want.rank ?? 0, ranked.length - 1)]?.driver.driver_number ?? null;
        setDriver(d);
        const wantLap = want.driver === d ? want.lap ?? null : null;
        setLap(wantLap);
        setWant({ year }); // restored; further changes are the user's
      })
      .catch((e) => live && (setDrivers({ state: 'error', data: { drivers: [], laps: [] }, msg: friendlyError(e) }), setStatus('')));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey, sessions, nonce]);

  // emit
  useEffect(() => {
    const m = meetings.data.find((x) => x.meeting_key === meetingKey);
    const s = sessions.data.find((x) => x.session_key === sessionKey);
    if (!m || !s || driver === null || drivers.state !== 'ready') return;
    const code = sessionCode(s.session_name);
    if (!code) return;
    onChange({ year, circuit: slug(m.circuit_short_name), session: code, driver, lap });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driver, lap, drivers.state, sessionKey]);

  const dLaps = driver !== null ? lapsOf(drivers.data.laps, driver) : [];
  const fastest = fastestLap(dLaps);
  const ranked = driversByPace(drivers.data.laps, drivers.data.drivers);
  const err = [meetings, sessions, drivers].find((x) => x.state === 'error');
  const busy = [meetings, sessions, drivers].some((x) => x.state === 'loading');

  return (
    <div className="card">
      <div className="picker-head">
        <span className="lap-chip">
          <i style={{ background: `var(--${role === 'lapA' ? 'lap-a' : 'lap-b'})` }} />
          {title}
        </span>
        {extra}
      </div>
      <div className="picker">
        <div className="field">
          <label htmlFor={`${role}-year`}>Season</label>
          <select id={`${role}-year`} value={year} onChange={(e) => (setWant({ year: +e.target.value }), setYear(+e.target.value))}>
            {SEASONS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${role}-meeting`}>Race</label>
          <select
            id={`${role}-meeting`}
            value={meetingKey ?? ''}
            disabled={meetings.state !== 'ready'}
            onChange={(e) => (setWant({ year, session: want.session }), setMeetingKey(+e.target.value))}
          >
            {meetings.data.map((m) => (
              <option key={m.meeting_key} value={m.meeting_key}>
                {m.meeting_name.replace(' Grand Prix', ' GP')}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${role}-session`}>Session</label>
          <select id={`${role}-session`} value={sessionKey ?? ''} disabled={sessions.state !== 'ready'} onChange={(e) => setSessionKey(+e.target.value)}>
            {sessions.data.map((s) => (
              <option key={s.session_key} value={s.session_key}>
                {s.session_name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${role}-driver`}>Driver</label>
          <select
            id={`${role}-driver`}
            value={driver ?? ''}
            disabled={drivers.state !== 'ready'}
            onChange={(e) => (setDriver(+e.target.value), setLap(null))}
          >
            {ranked.map(({ driver: d, best }) => (
              <option key={d.driver_number} value={d.driver_number}>
                {d.name_acronym} #{d.driver_number} · {best ? lapTime(best.lap_duration) : 'no time'}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${role}-lap`}>Lap</label>
          <select
            id={`${role}-lap`}
            value={lap === null ? 'fastest' : lap}
            disabled={drivers.state !== 'ready' || dLaps.length === 0}
            onChange={(e) => setLap(e.target.value === 'fastest' ? null : +e.target.value)}
          >
            <option value="fastest">Fastest{fastest ? ` (L${fastest.lap_number} · ${lapTime(fastest.lap_duration)})` : ''}</option>
            {timedLaps(dLaps).map((l) => (
              <option key={l.lap_number} value={l.lap_number}>
                Lap {l.lap_number} · {lapTime(l.lap_duration)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {(busy || status) && !err && (
        <div className="status" role="status">
          <span className="spinner" aria-hidden /> {status || 'Loading…'}
        </div>
      )}
      {err && (
        <div className="status error" role="alert">
          {err.msg}{' '}
          <button className="btn" onClick={() => setNonce((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
