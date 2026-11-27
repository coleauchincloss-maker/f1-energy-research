import { describe, expect, it } from 'vitest';
import { parseIsoUs, parseLapCsv } from '../../src/lib/csv';

describe('CSV parser', () => {
  it('reads plain t/speed/throttle/brake columns', () => {
    const out = parseLapCsv('t,speed,throttle,brake\n0,300,100,0\n0.27,301,100,False\n0.5,250,0,True\n');
    expect(out).toEqual({ t: [0, 0.27, 0.5], speed: [300, 301, 250], throttle: [100, 100, 0], brake: [0, 0, 100] });
  });

  it("reads OpenF1's CSV export with ISO dates and microseconds", () => {
    const text =
      'date,speed,throttle,brake,driver_number\r\n' +
      '2025-09-06T14:51:56.184000+00:00,300,100,0,1\r\n' +
      '2025-09-06T14:51:56.444000+00:00,302,99,100,1\r\n';
    const out = parseLapCsv(text);
    expect(out.t).toEqual([0, 0.26]);
    expect(out.brake).toEqual([0, 100]);
  });

  it('handles a BOM, quotes, blank lines and missing throttle/brake', () => {
    const out = parseLapCsv('﻿"time","Speed"\n\n0,"280"\n1,290\n');
    expect(out).toEqual({ t: [0, 1], speed: [280, 290], throttle: [100, 100], brake: [0, 0] });
  });

  it('applies time-zone offsets', () => {
    expect(parseIsoUs('2025-01-01T01:00:00+01:00')).toBe(parseIsoUs('2025-01-01T00:00:00Z'));
    expect(parseIsoUs('2025-01-01T00:00:00.5Z') - parseIsoUs('2025-01-01T00:00:00Z')).toBe(500000);
  });

  it('explains bad input in plain words', () => {
    expect(() => parseLapCsv('')).toThrow('empty');
    expect(() => parseLapCsv('a,b\n1,2')).toThrow('time column');
    expect(() => parseLapCsv('t,speed\n0,fast')).toThrow('Row 2');
  });

  it('matches the Python reader on the same text', () => {
    // Same fixture as tests/test_csv.py::test_openf1_dates.
    const text =
      'date,speed,throttle,brake,driver_number\n' +
      '2025-09-06T14:51:56.184000+00:00,300,100,0,1\n' +
      '2025-09-06T14:51:56.444000+00:00,302,100,0,1\n';
    expect(parseLapCsv(text).t[1]).toBe(0.26);
  });
});
