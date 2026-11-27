import { describe, expect, it } from 'vitest';
import { decodeLap, decodeState, encodeLap, encodeState, sessionCode, slug, type AppState } from '../../src/lib/hash';

describe('URL hash', () => {
  it('encodes the example from the brief', () => {
    expect(encodeLap({ year: 2026, circuit: 'Monza', session: 'q', driver: 1, lap: 14 })).toBe('2026-monza-q-1-l14');
  });

  const cases: AppState[] = [
    { tab: 'lap', laps: [{ year: 2026, circuit: 'monza', session: 'q', driver: 1, lap: 14 }] },
    { tab: 'lap', laps: [{ year: 2025, circuit: 'monza', session: 'q', driver: 81, lap: null }] },
    {
      tab: 'lap',
      laps: [
        { year: 2026, circuit: 'yas-marina', session: 'r', driver: 44, lap: 3 },
        { year: 2025, circuit: 'yas-marina', session: 'r', driver: 16, lap: null },
      ],
    },
    { tab: 'lap', laps: [{ year: 2024, circuit: 'spa-francorchamps', session: 'sq', driver: 4, lap: 2 }] },
    { tab: 'how', laps: [] },
    { tab: 'lap', laps: [] },
  ];

  it.each(cases.map((c) => [encodeState(c), c] as const))('round-trips %s', (hash, state) => {
    expect(decodeState(hash)).toEqual(state);
  });

  it('slugifies circuit names', () => {
    expect(slug('São Paulo')).toBe('sao-paulo');
    expect(slug('Yas Marina Circuit')).toBe('yas-marina-circuit');
  });

  it('ignores junk', () => {
    expect(decodeLap('hello')).toBeNull();
    expect(decodeLap('2026-monza-x-1')).toBeNull();
    expect(decodeState('#nonsense').laps).toEqual([]);
    expect(decodeState('#2026-MONZA-Q-1-L14').laps[0]?.lap).toBe(14);
  });

  it('maps OpenF1 session names', () => {
    expect(sessionCode('Qualifying')).toBe('q');
    expect(sessionCode('Sprint Shootout')).toBe('sq');
    expect(sessionCode('Practice 2')).toBe('fp2');
    expect(sessionCode('Day 1')).toBeNull();
  });
});
