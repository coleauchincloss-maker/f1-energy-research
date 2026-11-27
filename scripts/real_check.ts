// Real-data check: load real laps from OpenF1 and print what the engine finds.
//   npx vite-node scripts/real_check.ts 2025-monza-q-1 2026-monza-q-10
import { loadLapRef } from '../src/data/lap';
import { decodeLap } from '../src/lib/hash';
import { analyze, summary } from '../src/engine';
import { regsFor } from '../src/config/regs';
import { cornersFor } from '../src/config/corners';

for (const arg of process.argv.slice(2)) {
  const ref = decodeLap(arg);
  if (!ref) throw new Error(`bad ref ${arg}`);
  const L = await loadLapRef(ref);
  const regs = regsFor(L.session.year);
  const res = analyze(
    L.samples,
    { mass: regs.mass_kg.value, mguk_kw: regs.mguk_kw.value },
    cornersFor(L.session.circuit_key),
  );
  console.log(`\n== ${arg}: ${L.driver.name_acronym} lap ${L.lap.lap_number} ${L.lap.lap_duration}s, ${L.samples.t.length} samples, max ${Math.max(...L.samples.speed)} km/h`);
  console.log(summary(res, `${L.driver.name_acronym} · ${L.meeting.circuit_short_name} ${L.session.year}`));
  console.log(`drag_fit ${JSON.stringify(res.drag_fit)}  C_dA ${res.cda?.toFixed(3)} m²  best power ${res.p_best_kw?.toFixed(0)} kW  lap ${res.lap_length_m.toFixed(0)} m  threshold ${res.params.clip_threshold_kw} kW`);
  for (const s of res.straights)
    console.log(`  ${s.name.padEnd(24)} ${s.status.padEnd(20)} frac ${(s.d_start / res.lap_length_m).toFixed(3)}-${(s.d_end / res.lap_length_m).toFixed(3)} n=${s.n_fit} P=${s.power_kw?.toFixed(0)} early=${s.early_kw?.toFixed(0)} late=${s.late_kw?.toFixed(0)} Δ=${s.delta_kw?.toFixed(0)} ${s.clipping ? 'CLIP' : ''}${s.low_power ? 'LOW' : ''} ${s.in_drag_fit ? '' : '(not in drag fit)'}`);
  for (const b of res.braking)
    console.log(`  brake ${b.name.padEnd(22)} frac ${(b.d_start / res.lap_length_m).toFixed(3)} ${b.entry_kmh}->${b.min_kmh} km/h ${b.peak_decel_g.toFixed(1)} g`);
}
