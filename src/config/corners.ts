// Corner names, so straights can be labelled by the corner they lead into.
//
// OpenF1 has no corner names, so they come from this table, keyed by OpenF1's
// circuit_key. `frac` is where braking for the corner starts, as a fraction of
// lap distance from the timing line. Tracks not listed get generic labels
// ("Straight 1 · 0.9 km"). Matching allows a few % of slack, so small changes
// in where drivers brake don't matter.
//
// To add a track: load a lap in the app, open the braking-zones table, and
// copy each zone's position (km ÷ lap length) next to its corner name.

import type { Corner } from '../engine/types';

export const CORNERS: Record<number, { circuit: string; corners: Corner[]; note: string }> = {
  39: {
    circuit: 'Monza',
    note: 'Measured from 2025 Q (VER lap 17) and 2026 Q (GAS lap 17) braking points, averaged.',
    corners: [
      { name: 'Rettifilo', frac: 0.132 },
      { name: 'Roggia', frac: 0.338 },
      { name: 'Lesmo 1', frac: 0.43 },
      { name: 'Lesmo 2', frac: 0.486 },
      { name: 'Ascari', frac: 0.666 },
      { name: 'Parabolica', frac: 0.876 },
    ],
  },
};

export function cornersFor(circuitKey: number): Corner[] {
  return CORNERS[circuitKey]?.corners ?? [];
}
