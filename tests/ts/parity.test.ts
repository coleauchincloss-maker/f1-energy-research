// Engine parity: the TypeScript engine must reproduce the Python package's
// golden fixtures (fixtures/*.json, from scripts/make_fixtures.py) to 6
// significant figures — both the simulated lap itself and its analysis.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { analyze, sessionDrag, simulate, summary, type SimParams } from '../../src/engine';

const SIG = 6;

function sameTo6(a: number, b: number): boolean {
  if (a === b) return true;
  const scale = Math.max(Math.abs(a), Math.abs(b));
  // Agreement to 6 significant figures, with an absolute floor for values near zero.
  return Math.abs(a - b) <= 0.5 * Math.pow(10, -SIG + 1) * scale || Math.abs(a - b) < 1e-9;
}

/** Walk both structures and list every place they differ. */
function diff(py: unknown, ts: unknown, path = '$', out: string[] = []): string[] {
  if (out.length > 20) return out;
  if (typeof py === 'number' && typeof ts === 'number') {
    if (!sameTo6(py, ts)) out.push(`${path}: python=${py} ts=${ts}`);
  } else if (Array.isArray(py) && Array.isArray(ts)) {
    if (py.length !== ts.length) out.push(`${path}: length python=${py.length} ts=${ts.length}`);
    else py.forEach((v, i) => diff(v, ts[i], `${path}[${i}]`, out));
  } else if (py && ts && typeof py === 'object' && typeof ts === 'object') {
    const keys = new Set([...Object.keys(py as object), ...Object.keys(ts as object)]);
    for (const k of keys) diff((py as Record<string, unknown>)[k], (ts as Record<string, unknown>)[k], `${path}.${k}`, out);
  } else if (py !== ts) {
    out.push(`${path}: python=${JSON.stringify(py)} ts=${JSON.stringify(ts)}`);
  }
  return out;
}

for (const name of ['sim_2025_seed7', 'sim_2026_seed7', 'sim_2026_lowbattery_seed7']) {
  const fx = JSON.parse(readFileSync(new URL(`../../fixtures/${name}.json`, import.meta.url), 'utf8'));
  const year = fx.year;

  describe(`parity, ${name}`, () => {
    it('simulator reproduces the Python lap', () => {
      const sim = simulate(fx.sim_params as SimParams);
      expect(diff(fx.sim, sim)).toEqual([]);
    });

    it('engine reproduces the Python analysis', () => {
      const res = analyze(fx.sim.samples, fx.analyze_params, fx.sim.corners);
      expect(diff(fx.result, res)).toEqual([]);
    });

    it('summary sentence matches', () => {
      const res = analyze(fx.sim.samples, fx.analyze_params, fx.sim.corners);
      expect(summary(res, `SIM · Monza ${year} Q`)).toBe(fx.summary);
    });
  });
}

describe('parity, slowing at full throttle + curve filter', () => {
  const fx = JSON.parse(readFileSync(new URL('../../fixtures/sim_2026_slowing_seed7.json', import.meta.url), 'utf8'));
  it('engine reproduces the Python analysis', () => {
    const res = analyze(fx.samples, fx.analyze_params, fx.corners);
    expect(diff(fx.result, res)).toEqual([]);
    expect(res.slowing.events.length).toBeGreaterThan(0);
    expect(res.straights.some((s) => s.fit_idx.length > 0)).toBe(true);
  });
});

describe('parity, session drag from five laps', () => {
  const fx = JSON.parse(readFileSync(new URL('../../fixtures/session_2025_seeds1to5.json', import.meta.url), 'utf8'));
  it('sessionDrag reproduces the Python result', () => {
    const results = fx.laps.map((l: { samples: never; corners: never }) => analyze(l.samples, fx.analyze_params, l.corners));
    expect(diff(fx.session_drag, sessionDrag(results, fx.analyze_params))).toEqual([]);
  });
});
