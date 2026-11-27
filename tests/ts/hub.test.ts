import { describe, expect, it } from 'vitest';
import { href, parseRoute, type Route } from '../../src/hub/router';
import * as T from '../../src/hub/transform';

describe('hub routes', () => {
  const routes: Route[] = [
    { page: 'home' },
    { page: 'calendar', year: 2026 },
    { page: 'race', year: 2025, meeting: 'monza', session: 'q' },
    { page: 'race', year: 2025, meeting: 'yas-marina-circuit', session: null },
    { page: 'standings', year: 2024 },
    { page: 'driver', year: 2026, n: 1 },
    { page: 'team', year: 2026, team: 'red-bull-racing' },
    { page: 'lab', refs: '2026-monza-q-1-l14,2025-monza-q-1' },
    { page: 'how' },
  ];
  it.each(routes.map((r) => [href(r), r] as const))('round-trips %s', (h, r) => expect(parseRoute(h)).toEqual(r));
  it('keeps old Telemetry Lab links working', () => {
    expect(parseRoute('#2026-monza-q-1-l14')).toEqual({ page: 'lab', refs: '2026-monza-q-1-l14' });
    expect(parseRoute('#how')).toEqual({ page: 'how' });
  });
});

describe('hub transforms', () => {
  it('builds lap tables with gaps for missing laps', () => {
    const t = T.lapTable([
      { driver_number: 1, lap_number: 1, lap_duration: 90.1234 },
      { driver_number: 1, lap_number: 3, lap_duration: 88 },
    ]);
    expect(t['1']).toEqual([90.123, null, 88]);
  });

  it('works out position at the end of each lap', () => {
    const laps = [
      { driver_number: 4, lap_number: 1, date_start: '2025-01-01T00:00:00Z', lap_duration: 90 },
      { driver_number: 4, lap_number: 2, date_start: '2025-01-01T00:01:30Z', lap_duration: 90 },
    ];
    const pos = [
      { driver_number: 4, date: '2024-12-31T23:59:00Z', position: 3 },
      { driver_number: 4, date: '2025-01-01T00:02:00Z', position: 2 },
    ];
    expect(T.positionsByLap(pos, laps)['4']).toEqual([3, 2]);
  });

  it('reads results for races and qualifying', () => {
    const r = T.results([
      { driver_number: 81, position: 2, number_of_laps: 53, duration: 4410.1, gap_to_leader: 5.8, points: 18 },
      { driver_number: 1, position: 1, number_of_laps: 53, duration: 4404.3, gap_to_leader: 0, points: 25 },
      { driver_number: 44, position: null, dnf: true, number_of_laps: 10, duration: null, gap_to_leader: null, points: 0 },
    ]);
    expect(r.map((x) => [x.n, x.pos, x.status])).toEqual([
      [1, 1, ''],
      [81, 2, ''],
      [44, null, 'DNF'],
    ]);
    const q = T.results([{ driver_number: 1, position: 1, duration: [79.455, 79.14, 78.792], gap_to_leader: [0.041, 0, 0] }]);
    expect(q[0].time).toEqual([79.455, 79.14, 78.792]);
  });

  it('estimates air density sensibly', () => {
    expect(T.airDensity(15, 1013.25, 0)).toBeCloseTo(1.225, 2); // standard atmosphere
    expect(T.airDensity(26, 997.5, 44)).toBeGreaterThan(1.14);
    expect(T.airDensity(26, 997.5, 44)).toBeLessThan(1.17);
  });

  it('counts overtakes made and lost', () => {
    const o = T.overtakes([
      { overtaking_driver_number: 1, overtaken_driver_number: 4 },
      { overtaking_driver_number: 1, overtaken_driver_number: 16 },
      { overtaking_driver_number: 4, overtaken_driver_number: 1 },
    ]);
    expect(o[0]).toEqual({ n: 1, made: 2, lost: 1 });
  });
});
