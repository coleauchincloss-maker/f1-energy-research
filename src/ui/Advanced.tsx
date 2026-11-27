import { useState } from 'react';
import type { Overrides } from './analysis';
import { DEFAULTS } from '../engine';

interface Props {
  value: Overrides;
  onChange: (o: Overrides) => void;
  defaults: { mass: number; threshold: number };
}

interface FieldDef {
  key: keyof Overrides;
  label: string;
  unit: string;
  step: number;
  min: number;
  max: number;
  placeholder: string;
  hint: string;
}

export function Advanced({ value, onChange, defaults }: Props) {
  const fields: FieldDef[] = [
    { key: 'smooth_window', label: 'Smoothing window', unit: 'samples', step: 2, min: 1, max: 15, placeholder: String(DEFAULTS.smooth_window), hint: 'Centred moving average on speed. Odd numbers.' },
    { key: 'min_speed_kmh', label: 'Minimum speed', unit: 'km/h', step: 5, min: 100, max: 300, placeholder: String(DEFAULTS.min_speed_kmh), hint: 'Slower samples are grip-limited, not power-limited.' },
    { key: 'clip_threshold_kw', label: 'Clipping threshold', unit: 'kW', step: 5, min: 5, max: 300, placeholder: defaults.threshold.toFixed(0), hint: 'Default: 25% of the season’s MGU-K power.' },
    { key: 'rho', label: 'Air density', unit: 'kg/m³', step: 0.01, min: 0.9, max: 1.35, placeholder: String(DEFAULTS.rho), hint: 'Lower when hot or at altitude (Mexico ≈ 0.95).' },
    { key: 'cda', label: 'Drag area override', unit: 'm²', step: 0.01, min: 0.5, max: 2.0, placeholder: 'fitted', hint: 'Set it to skip the drag fit; only power is fitted. Useful when the fit is flagged unreliable.' },
    { key: 'mass', label: 'Mass override', unit: 'kg', step: 1, min: 600, max: 1000, placeholder: defaults.mass.toFixed(0), hint: 'Car + driver + fuel. Default from regs.ts.' },
  ];
  const [draft, setDraft] = useState<Partial<Record<keyof Overrides, string>>>({});
  const changed = Object.values(value).some((v) => v !== undefined);
  return (
    <details className="card advanced">
      <summary>Advanced settings{changed ? ' (changed)' : ''}</summary>
      <div className="adv-grid">
        {fields.map((f) => (
          <div className="field" key={f.key}>
            <label htmlFor={`adv-${f.key}`}>
              {f.label} ({f.unit})
            </label>
            <input
              id={`adv-${f.key}`}
              type="number"
              inputMode="decimal"
              step={f.step}
              min={f.min}
              max={f.max}
              placeholder={f.placeholder}
              value={draft[f.key] ?? (value[f.key] === undefined ? '' : String(value[f.key]))}
              aria-invalid={draft[f.key] !== undefined && draft[f.key] !== '' && !valid(f, draft[f.key]!)}
              onChange={(e) => {
                const raw = e.target.value;
                setDraft({ ...draft, [f.key]: raw });
                if (raw === '') onChange({ ...value, [f.key]: undefined });
                else if (valid(f, raw)) onChange({ ...value, [f.key]: Number(raw) });
              }}
              onBlur={() => setDraft({ ...draft, [f.key]: undefined })}
            />
            <span className="hint">{f.hint}</span>
          </div>
        ))}
      </div>
      {changed && (
        <button className="btn" style={{ marginTop: 12 }} onClick={() => (setDraft({}), onChange({}))}>
          Reset to defaults
        </button>
      )}
    </details>
  );
}

function valid(f: FieldDef, raw: string): boolean {
  const n = Number(raw);
  return raw.trim() !== '' && Number.isFinite(n) && n >= f.min && n <= f.max;
}
