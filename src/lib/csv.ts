// Read lap telemetry from CSV. Mirrors ers_lab/csvio.py.
//
// Needs a header row with a time column (`t`, `time`, `time_s`, or `date` as
// ISO-8601) and `speed`; `throttle` and `brake` are optional. OpenF1's own CSV
// export (car_data with csv=true) works as-is.

import type { LapSamples } from '../engine/types';

const ISO = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/;

/** ISO-8601 to integer microseconds since the Unix epoch (exact below 2^53). */
export function parseIsoUs(s: string): number {
  const m = ISO.exec(s.trim());
  if (!m) throw new Error(`Unrecognised date: ${s}`);
  const [, y, mo, d, h, mi, se, frac, tz] = m;
  let us = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se) * 1000;
  if (frac) us += parseInt((frac + '000000').slice(0, 6), 10);
  if (tz && tz !== 'Z') {
    const sign = tz[0] === '+' ? 1 : -1;
    const z = tz.slice(1).replace(':', '');
    us -= sign * (parseInt(z.slice(0, 2), 10) * 3600 + parseInt(z.slice(2), 10) * 60) * 1000000;
  }
  return us;
}

/** Split one CSV line, honouring double quotes. */
function splitLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

function brakeValue(raw: string): number {
  const b = raw.trim().toLowerCase();
  if (b === 'true' || b === '1' || b === '100') return 100;
  if (b === 'false' || b === '') return 0;
  const x = Number(b);
  return Number.isFinite(x) && x >= 1 ? 100 : 0;
}

export function parseLapCsv(text: string): LapSamples {
  const rows = text
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .filter((r) => r.trim() !== '')
    .map(splitLine);
  if (rows.length === 0) throw new Error('The file is empty.');
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => {
    for (const nm of names) {
      const i = head.indexOf(nm);
      if (i >= 0) return i;
    }
    return -1;
  };
  const ti = col('t', 'time', 'time_s');
  const di = col('date');
  const si = col('speed', 'speed_kmh');
  const thi = col('throttle');
  const bi = col('brake');
  if (si < 0 || (ti < 0 && di < 0)) throw new Error('Need a time column (t, time or date) and a speed column.');

  const out: LapSamples = { t: [], speed: [], throttle: [], brake: [] };
  let t0: number | null = null;
  rows.slice(1).forEach((r, k) => {
    let tv: number;
    if (ti >= 0) tv = Number(r[ti]);
    else {
      const us = parseIsoUs(r[di]);
      if (t0 === null) t0 = us;
      tv = (us - t0) / 1e6;
    }
    const sp = Number(r[si]);
    if (!Number.isFinite(tv) || !Number.isFinite(sp)) throw new Error(`Row ${k + 2}: time and speed must be numbers.`);
    out.t.push(tv);
    out.speed.push(sp);
    out.throttle.push(thi >= 0 && r[thi]?.trim() ? Number(r[thi]) : 100);
    out.brake.push(bi >= 0 ? brakeValue(r[bi] ?? '') : 0);
  });
  return out;
}
