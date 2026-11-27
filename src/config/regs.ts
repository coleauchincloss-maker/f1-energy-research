// Car parameters per season, used when analysing real laps.
//
// ┌──────────────────────────────────────────────────────────────────────────┐
// │ TODO(owner): fill in each value from the FIA Formula 1 Technical          │
// │ Regulations for that season, then set `source` to the document, issue     │
// │ and article (e.g. "FIA 2026 F1 Technical Regulations, Issue N, Art. X.Y") │
// │ and `verified: true`. Until every value in a season is verified the app   │
// │ shows an "unverified parameters" badge on that season's results.          │
// └──────────────────────────────────────────────────────────────────────────┘
//
// The values below are PLACEHOLDERS so the app can run. They are commonly
// quoted figures, not checked against the regulations, and no source is
// claimed for them. Replace them; don't trust them.
//
// What each value does:
//   mass_kg      Used directly in the power balance (P = m·a·v + ½ρC_dA·v³):
//                every power figure scales with it. Should be the car's mass on
//                the lap: the regulation minimum (car + driver) plus fuel on board.
//   mguk_kw      MGU-K maximum power. Sets the default clipping threshold
//                (25 % of it) and the "low power throughout" note (50 % of it).
//   harvest_mj   Maximum energy the MGU-K may harvest per lap. Shown for
//                context only; not used in any calculation.

export interface RegValue {
  value: number | null;
  /** Where the number comes from. null = not yet sourced (TODO). */
  source: string | null;
  verified: boolean;
}

export interface SeasonRegs {
  season: number;
  mass_kg: RegValue & { value: number };
  mguk_kw: RegValue;
  harvest_mj: RegValue;
}

export const REGS: Record<number, SeasonRegs> = {
  2023: {
    season: 2023,
    mass_kg: { value: 800, source: null, verified: false }, // TODO(FIA): minimum mass + fuel. Placeholder.
    mguk_kw: { value: 120, source: null, verified: false }, // TODO(FIA): MGU-K max power. Placeholder.
    harvest_mj: { value: null, source: null, verified: false }, // TODO(FIA): MGU-K harvest per lap.
  },
  2024: {
    season: 2024,
    mass_kg: { value: 800, source: null, verified: false }, // TODO(FIA): minimum mass + fuel. Placeholder.
    mguk_kw: { value: 120, source: null, verified: false }, // TODO(FIA): MGU-K max power. Placeholder.
    harvest_mj: { value: null, source: null, verified: false }, // TODO(FIA): MGU-K harvest per lap.
  },
  2025: {
    season: 2025,
    mass_kg: { value: 800, source: null, verified: false }, // TODO(FIA): minimum mass + fuel. Placeholder.
    mguk_kw: { value: 120, source: null, verified: false }, // TODO(FIA): MGU-K max power. Placeholder.
    harvest_mj: { value: null, source: null, verified: false }, // TODO(FIA): MGU-K harvest per lap.
  },
  2026: {
    season: 2026,
    mass_kg: { value: 770, source: null, verified: false }, // TODO(FIA): minimum mass + fuel. Placeholder.
    mguk_kw: { value: 350, source: null, verified: false }, // TODO(FIA): MGU-K max power. Placeholder.
    harvest_mj: { value: null, source: null, verified: false }, // TODO(FIA): MGU-K harvest per lap.
  },
};

/** Parameters for a season; falls back to the nearest season defined. */
export function regsFor(season: number): SeasonRegs {
  if (REGS[season]) return REGS[season];
  const years = Object.keys(REGS).map(Number).sort((a, b) => a - b);
  const pick = season < years[0] ? years[0] : years[years.length - 1];
  return { ...REGS[pick], season };
}

export function isVerified(r: SeasonRegs): boolean {
  return r.mass_kg.verified && r.mguk_kw.verified && r.harvest_mj.verified;
}
