import { useMemo, useState } from 'react';
import { analyze, simulate, PRESETS, summary, type SimParams } from '../engine';
import { LineChart, type Band } from '../charts/LineChart';
import { BarChart, signed } from '../charts/BarChart';

interface SliderDef {
  key: keyof SimParams;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  digits: number;
}

const SLIDERS: SliderDef[] = [
  { key: 'cda', label: 'True drag area', min: 0.6, max: 1.6, step: 0.01, unit: 'm²', digits: 2 },
  { key: 'p_ice_kw', label: 'Engine power', min: 300, max: 700, step: 10, unit: 'kW', digits: 0 },
  { key: 'p_k_kw', label: 'MGU-K power', min: 0, max: 400, step: 10, unit: 'kW', digits: 0 },
  { key: 'battery_start_mj', label: 'Battery at lap start', min: 0, max: 4, step: 0.1, unit: 'MJ', digits: 1 },
  { key: 'harvest_part_kw', label: 'Harvest in corners', min: 0, max: 350, step: 10, unit: 'kW', digits: 0 },
  { key: 'mass', label: 'Mass', min: 700, max: 850, step: 5, unit: 'kg', digits: 0 },
  { key: 'noise_kmh', label: 'Speed noise', min: 0, max: 3, step: 0.1, unit: 'km/h', digits: 1 },
  { key: 'seed', label: 'Random seed', min: 1, max: 50, step: 1, unit: '', digits: 0 },
];

export function HowItWorks() {
  const [season, setSeason] = useState<2025 | 2026>(2026);
  const [p, setP] = useState<SimParams>({ ...PRESETS[2026] });

  const run = useMemo(() => {
    const sim = simulate(p);
    const res = analyze(sim.samples, { mass: p.mass, rho: p.rho, mguk_kw: p.p_k_kw || null }, sim.corners);
    return { sim, res };
  }, [p]);
  const { sim, res } = run;

  const bands: Band[] = res.straights
    .filter((s) => s.status === 'used')
    .map((s) => ({ x0: s.d_start, x1: s.d_end, kind: s.clipping ? 'clip' : 'used', label: `${s.corner ?? `S${s.index}`}${s.clipping ? ' · clip' : ''}` }));

  const truthFor = (corner: string | null) => sim.truth.runs.find((r) => r.leads_into === corner && r.t_end - r.t_start > 2.5 && r.t_start > 0.5 && r.t_end < sim.lap_time - 0.5);

  const cdaErr = res.cda === null ? null : ((res.cda - sim.truth.cda) / sim.truth.cda) * 100;

  return (
    <>
      <section className="card">
        <h2>Simulator: does the method find answers we already know?</h2>
        <p className="sub">
          A simulated car laps a Monza-like track. We know its true drag area, its power, and exactly when its battery ran out. The analysis only sees
          what OpenF1 would give it: speed, throttle and brake about 3.7 times a second, with speed rounded to whole km/h.
        </p>
        <div className="row-actions" style={{ marginBottom: 12 }}>
          {([2025, 2026] as const).map((y) => (
            <button
              key={y}
              className={`btn ${season === y ? 'primary' : ''}`}
              onClick={() => {
                setSeason(y);
                setP({ ...PRESETS[y] });
              }}
            >
              {y}-style car
            </button>
          ))}
          <button className="btn" onClick={() => setP({ ...PRESETS[season] })}>
            Reset sliders
          </button>
        </div>
        <div className="sliders">
          {SLIDERS.map((s) => (
            <div className="slider" key={s.key}>
              <label htmlFor={`sim-${s.key}`}>
                <span>{s.label}</span>
                <span className="num">
                  {(p[s.key] as number).toFixed(s.digits)} {s.unit}
                </span>
              </label>
              <input
                id={`sim-${s.key}`}
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={p[s.key] as number}
                onChange={(e) => setP({ ...p, [s.key]: Number(e.target.value) })}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="card answer">
        <h2>What the method found</h2>
        <p className="headline">{summary(res, `Simulated ${season}-style car`)}</p>
        <div className="facts">
          <span>
            Drag area: true <b className="num">{sim.truth.cda.toFixed(2)}</b>, found <b className="num">{res.cda?.toFixed(3) ?? '—'}</b> m²
            {cdaErr !== null && <> ({signed(cdaErr, 1)}%)</>}
          </span>
          <span>
            Full power: true <b className="num">{sim.truth.p_full_kw.toFixed(0)}</b>, best found <b className="num">{res.p_best_kw?.toFixed(0) ?? '—'}</b> kW
          </span>
          <span>
            Engine alone: <b className="num">{sim.truth.p_ice_kw.toFixed(0)}</b> kW
          </span>
        </div>
      </section>

      <section className="card">
        <h2>Truth vs found, straight by straight</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Straight</th>
                <th>Battery out</th>
                <th className="hide-sm">Truly clipped?</th>
                <th>Change found</th>
                <th style={{ textAlign: 'left' }}>Method says</th>
              </tr>
            </thead>
            <tbody>
              {res.straights.map((s) => {
                const tr = truthFor(s.corner);
                const cut = tr?.k_cut_t != null ? (tr.k_cut_t - tr.t_start) / (tr.t_end - tr.t_start) : null;
                const said =
                  s.status !== 'used' ? 'Not tested' : s.clipping ? 'Clipping' : s.low_power ? 'Low power throughout' : 'No clipping';
                const right = s.status !== 'used' || !tr ? null : tr.clipped === (s.clipping || s.low_power);
                return (
                  <tr key={s.index} className={s.status === 'used' ? '' : 'dim'}>
                    <td>{s.corner ? `→ ${s.corner}` : s.name}</td>
                    <td className="num">
                      {!tr ? '—' : !tr.k_from_start ? 'already empty' : cut === null ? 'never' : `${Math.round(cut * 100)}% along`}
                    </td>
                    <td className="hide-sm">{tr ? (tr.clipped ? 'Yes' : 'No') : '—'}</td>
                    <td className="num">{s.delta_kw === null ? '—' : `${signed(s.delta_kw)} kW`}</td>
                    <td className="verdict">
                      {said}
                      {right === true && ' ✓'}
                      {right === false && ' ✗'}
                      {s.status === 'cut_by_lap_line' && ' (cut by the lap line)'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="sub" style={{ marginTop: 8 }}>
          "Battery ran out" is where the MGU-K stopped, as a share of the straight. When it stops very early, both halves are equally low: there's no fade to
          see, and the method can only flag low power.
        </p>
      </section>

      <section className="card">
        <h2>Simulated speed trace</h2>
        <LineChart
          series={[{ id: 'sim', label: 'Speed', role: 'lapA', x: res.series.d, y: res.series.speed_kmh }]}
          bands={bands}
          xLabel="Distance (km)"
          yLabel="Speed (km/h)"
          xFmt={(x) => (x / 1000).toFixed(1)}
          yUnit="km/h"
          height={240}
          ariaLabel="Simulated speed trace"
        />
      </section>
      <div className="grid-2">
        <section className="card">
          <h2>Clipping test</h2>
          <BarChart
            bars={res.straights
              .filter((s) => s.status === 'used' && s.delta_kw !== null)
              .map((s) => ({
                group: s.corner ?? s.name,
                lap: 'lapA' as const,
                lapLabel: 'Simulated lap',
                value: s.delta_kw!,
                clipping: s.clipping,
                detail: [`First half ${s.early_kw!.toFixed(0)} kW · second half ${s.late_kw!.toFixed(0)} kW`],
              }))}
            threshold={res.params.clip_threshold_kw}
            ariaLabel="Simulated clipping test"
          />
        </section>
        <section className="card">
          <h2>Power on the straights</h2>
          <LineChart
            series={[{ id: 'p', label: 'Power', role: 'lapA', x: res.series.d, y: res.series.power_kw, dots: true }]}
            refLine={{ y: sim.truth.p_ice_kw, label: 'engine alone (true)' }}
            xLabel="Distance (km)"
            yLabel="Power (kW)"
            xFmt={(x) => (x / 1000).toFixed(1)}
            yUnit="kW"
            height={240}
            ariaLabel="Simulated power along each straight"
          />
        </section>
      </div>

      <Method />
    </>
  );
}

function Method() {
  return (
    <section className="card">
      <h2>Method</h2>
      <div className="prose">
      <p>
        On a straight at full throttle, the power reaching the road goes into two things: speeding the car up, and pushing air out of the way. So{' '}
        <span className="eq">P = m·a·v + ½·ρ·C_dA·v³</span>. Speed <i>v</i> comes from telemetry; acceleration <i>a</i> is its smoothed rate of change;
        mass <i>m</i> and air density <i>ρ</i> are set. That leaves power <i>P</i> and drag area <i>C_dA</i> to find. Each straight gives many samples
        of the same equation, so least squares can solve for both.
      </p>

      <h3>Why only above 180 km/h</h3>
      <p>
        Below about 180 km/h an F1 car can't put all its power down: the tyres are the limit, not the engine. The equation assumes the car is
        power-limited, so slow samples would make power look lower than it is. Slow samples also carry almost no drag information, because the v³ term
        is tiny there. Above the cut-off the car is power-limited and drag is large enough to measure. You can change the cut-off under Advanced settings.
      </p>

      <h3>Why each straight gets its own power line</h3>
      <p>
        Drag area is a property of the car, so one value is shared by the whole lap. Power isn't: how much the MGU-K deploys changes from straight to
        straight as the energy strategy spends and saves. So the fit gives every straight its own power level and finds one drag area that fits them
        all. Mixing straights with different deployment into one power figure would bend the drag estimate.
      </p>
      <p>
        A straight that clips loses power partway along, and the fit could mistake that for drag. So the fit runs twice. It fits all straights, tests
        each one, then refits drag without the straights that fade by more than half the threshold.
      </p>

      <h3>When the drag area can't be trusted</h3>
      <p>
        The fit only works if power is steady within each straight it uses. With 2026 energy management, power often sags along almost every
        straight, and the fit then reads that sag as drag. So each lap gets a check: every long straight (20+ samples) is fitted on its own,
        and those drag areas must agree within 25%. If they don't, or there aren't two long straights to compare, the result is marked{' '}
        <b>drag area uncertain</b> and its power figures shown as rough. The clipping verdicts still compare the two halves of each straight,
        but their kW sizes inherit the uncertainty. If you know the car's drag area, set it under Advanced settings and only power is fitted.
      </p>

      <h3>Flat-out curves are left out</h3>
      <p>
        Full throttle doesn't always mean a straight: some corners are taken flat out (Monza's Curva Grande, much of Qatar). Cornering costs
        power through tyre scrub, which the equation leaves out, so a curve can look like the battery running out. When car positions are
        available, the turning radius is worked out at each sample from the path through the positions a second before and after, and samples
        on a curve tighter than 1.5 km are left out of the fit.
      </p>

      <h3>One drag area for the whole session</h3>
      <p>
        On the hub's qualifying pages, every driver's fastest lap is pooled to fit a single drag area, with the same exclusion pass and
        checks as a single lap, plus a cross-check that individual laps agree. If it passes, every lap is re-analysed with it, so drivers are
        compared on the same drag and only power differs. Cars do differ in drag, a few percent between teams, so small power differences
        between drivers are within the noise.
      </p>

      <h3>Slowing at full throttle (the main measure for 2026)</h3>
      <p>
        In 2026 almost every car loses power gradually along almost every straight. From speed alone, a gradual power loss looks exactly like
        extra drag, so drag and power can't be separated reliably, even across a whole session. One thing needs no drag estimate at all: a car
        at a steady power level keeps accelerating toward its top speed, so if it <b>loses speed on a straight with the pedal flat</b>, its power
        has dropped. The hub counts the seconds per lap spent like that (above 200 km/h, slowing by more than 0.3 m/s² for at least 0.7 s, on
        a near-straight path). The missing power is at least m·a·v during the slowing; the real loss is larger, because the car was also
        fighting drag. At Monza, pole laps spent about 0 s like this in 2025 and about 5.5 s in 2026. Hills, a tow ending, or wind can also
        cause it, so single short events mean little; long ones on many cars at the same place are the battery.
      </p>

      <h3>The clipping test</h3>
      <p>
        With drag fixed, power is worked out at every sample on a straight. The test compares the average over the second half of the straight with
        the first half. If power drops by more than the threshold, the straight is marked <b>clipping</b>: the battery ran out and the MGU-K's share
        went away. The default threshold is a quarter of the season's MGU-K power (30 kW for 120 kW, 87.5 kW for 350 kW), because losing the
        MGU-K for half a straight can only drop the second-half average by about half its power.
      </p>

      <h3>Why straights cut by the lap line are dropped</h3>
      <p>
        A lap starts and ends partway down the main straight. Each piece is only half a straight, and the missing half belongs to another lap. The
        first-half-versus-second-half test needs the whole straight, so those pieces are left out rather than giving a biased answer.
      </p>

      <h3>The known failure case</h3>
      <p>
        If the battery empties in the <b>first</b> half of a straight, or before it even starts, both halves run on engine power alone. There's no fade
        to see, so the clipping test says "no clipping" even though the car is down on power. The method can't separate that from a car that simply
        has less power. As a partial guard, a straight whose power is well below the lap's best (by half the MGU-K power) is marked{' '}
        <b>low power throughout</b>. Try it in the simulator: lower "Battery at lap start" until a straight starts empty.
      </p>

      <h3>Battery charge is never measured</h3>
      <p>
        OpenF1 has no battery data. Nothing here measures state of charge. "The battery ran out" is an inference from a drop in power that matches
        losing the MGU-K. Other things can cause a similar drop: a lift, a tow ending, a gust, DRS closing (2025 and earlier) or the active aero
        switching back (2026), or timing glitches in the telemetry.
      </p>

      <h3>Limits worth knowing</h3>
      <ul>
        <li>Power is what reaches the road after drivetrain losses, so it reads lower than engine output figures.</li>
        <li>Car parameters come from src/config/regs.ts. Until they're checked against the FIA regulations, results carry an "unverified" badge.</li>
        <li>OpenF1 speed comes at about 3.7 samples a second and is rounded to whole km/h, so short straights (under about 3 s) give noisy answers.</li>
        <li>
          In 2025 DRS lowers drag on some straights. The single drag area averages over that, so read power on DRS straights with care. The straights
          table shows where DRS was open.
        </li>
      </ul>
      </div>
    </section>
  );
}
