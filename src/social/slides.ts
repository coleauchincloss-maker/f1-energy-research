// Instagram carousel slides and captions built from the hub's session data.

import type { DriverInfo, SessionData } from '../hub/types';
import { BRAND, H, W, frame, lineChart, paragraph, rounded, teamBar, text } from './draw';

export interface Slide {
  id: string;
  name: string;
  draw: (ctx: CanvasRenderingContext2D, page: string, handle: string) => void;
}

export interface SlideInput {
  s: SessionData;
  round: number;
  /** same circuit, previous season's qualifying (for the era comparison) */
  prev?: SessionData | null;
}

const fmtLap = (x: number | null | undefined) => {
  if (x === null || x === undefined) return '—';
  const m = Math.floor(x / 60);
  return m ? `${m}:${(x - 60 * m).toFixed(3).padStart(6, '0')}` : x.toFixed(3);
};

function title(s: SessionData) {
  return `${s.meetingName.replace(' Grand Prix', ' GP')} ${s.year}`;
}

/** Corner name, or "at 4.1 km" when the track has no corner names yet. */
const where = (name: string) => (/^\d+(\.\d+)? km$/.test(name) ? `at ${name}` : name);
const into = (name: string) => (/^\d+(\.\d+)? km$/.test(name) ? `around the ${name} mark` : `into ${name}`);

const isRace = (s: SessionData) => s.code === 'r' || s.code === 's';
const isQuali = (s: SessionData) => s.code === 'q' || s.code === 'sq';
const slowLead = (s: SessionData) => s.year >= 2026 && !!s.clipping?.some((c) => typeof c.slowS === 'number');

export function buildSlides(inp: SlideInput): Slide[] {
  const { s } = inp;
  const by = new Map<number, DriverInfo>(s.drivers.map((d) => [d.n, d]));
  const kicker = `${title(s)} · ${s.name}`;
  const slides: Slide[] = [];

  /* ── Cover ── */
  slides.push({
    id: 'cover',
    name: 'Cover',
    draw: (ctx, page, handle) => {
      const top3 = s.results.filter((r) => r.pos && r.pos <= 3);
      const win = by.get(top3[0]?.n ?? -1);
      const box = frame({ ctx, kicker: `Round ${inp.round} · ${s.circuit}`, title: `${title(s)}: ${isRace(s) ? 'race report' : 'qualifying & clipping'}`, page, handle });
      text(ctx, isRace(s) ? 'WINNER' : 'POLE', box.x, box.y + 20, { size: 30, weight: 600, color: BRAND.text2, spacing: 3 });
      text(ctx, win?.name ?? '—', box.x, box.y + 64, { size: 92, weight: 700 });
      text(ctx, win?.team ?? '', box.x, box.y + 170, { size: 36, color: BRAND.text2 });
      if (win) teamBar(ctx, box.x - 26, box.y + 74, 80, win.colour);
      // podium / front row
      const y0 = box.y + 280;
      top3.forEach((r, i) => {
        const d = by.get(r.n);
        const y = y0 + i * 130;
        rounded(ctx, box.x, y, box.w, 112, 16, BRAND.panel);
        teamBar(ctx, box.x + 24, y + 26, 60, d?.colour ?? null);
        text(ctx, `P${r.pos}`, box.x + 52, y + 30, { size: 44, weight: 700, font: BRAND.num });
        text(ctx, d?.name ?? `#${r.n}`, box.x + 180, y + 22, { size: 42, weight: 700 });
        text(ctx, d?.team ?? '', box.x + 180, y + 70, { size: 26, color: BRAND.text2 });
        const t = Array.isArray(r.time) ? r.time[2] ?? r.time[1] ?? r.time[0] : r.pos === 1 && typeof r.time === 'number' && isRace(s) ? null : (r.time as number | null);
        const right = isRace(s) ? (r.pos === 1 ? 'Winner' : typeof r.gap === 'number' ? `+${r.gap.toFixed(3)}s` : String(r.gap ?? '')) : fmtLap(t ?? null);
        text(ctx, right, box.x + box.w - 30, y + 36, { size: 34, font: BRAND.num, align: 'right', color: BRAND.text2 });
      });
      const w = s.weather;
      if (w)
        text(ctx, `${Math.round(w.air[1])}°C air · ${Math.round(w.track[1])}°C track · ${w.rain ? 'rain' : 'dry'}`, box.x, y0 + 3 * 130 + 20, {
          size: 28,
          color: BRAND.text3,
        });
    },
  });

  /* ── Qualifying: clipping / slowing leaderboard ── */
  if (isQuali(s) && s.clipping?.length) {
    const rows = [...s.clipping];
    const lead = slowLead(s);
    rows.sort((a, b) => (lead ? (b.slowS ?? 0) - (a.slowS ?? 0) : (a.worst?.kw ?? 0) - (b.worst?.kw ?? 0)));
    const top = rows.slice(0, 10);
    const max = Math.max(0.1, ...top.map((r) => (lead ? r.slowS ?? 0 : -(r.worst?.kw ?? 0))));
    slides.push({
      id: 'leaderboard',
      name: lead ? 'Slowing at full throttle' : 'Clipping leaderboard',
      draw: (ctx, page, handle) => {
        const box = frame({
          ctx,
          kicker,
          title: lead ? 'Who ran out of battery on the straights?' : 'Whose power faded late on the straights?',
          page,
          handle,
        });
        const sub = lead
          ? 'Seconds per lap spent losing speed with the throttle fully down. That only happens when power drops: the battery running out.'
          : 'Biggest drop in power from the first half of a straight to the second, on each driver’s fastest lap.';
        const y1 = paragraph(ctx, sub, box.x, box.y, box.w, 30);
        const rowH = Math.min(70, (box.y + box.h - y1 - 30) / top.length);
        top.forEach((r, i) => {
          const d = by.get(r.n);
          const y = y1 + 26 + i * rowH;
          const val = lead ? r.slowS ?? 0 : -(r.worst?.kw ?? 0);
          teamBar(ctx, box.x, y + 6, rowH - 22, d?.colour ?? null);
          text(ctx, d?.code ?? `#${r.n}`, box.x + 24, y + 4, { size: 34, weight: 700 });
          const bx = box.x + 150;
          const bw = box.w - 150 - 230;
          rounded(ctx, bx, y + 12, bw, rowH - 34, 6, BRAND.panel);
          if (val > 0) rounded(ctx, bx, y + 12, Math.max(8, (val / max) * bw), rowH - 34, 6, BRAND.accent);
          text(ctx, lead ? `${val.toFixed(1)} s` : `−${val.toFixed(0)} kW`, box.x + box.w, y + 4, { size: 34, font: BRAND.num, align: 'right', weight: 600 });
          const at = lead ? r.slow?.[0]?.name : r.worst?.name;
          if (at && rowH > 56) text(ctx, where(at), bx + 12, y + 14, { size: 20, color: BRAND.text, weight: 600 });
        });
      },
    });
  }

  /* ── Qualifying: pole lap speed trace ── */
  if (isQuali(s) && s.trace) {
    const tr = s.trace;
    const d = by.get(tr.n);
    slides.push({
      id: 'trace',
      name: 'Pole lap speed trace',
      draw: (ctx, page, handle) => {
        const box = frame({ ctx, kicker, title: `${d?.last ?? 'Pole'}’s lap, metre by metre`, page, handle });
        const y1 = paragraph(
          ctx,
          `Speed around the ${fmtLap(tr.time)} pole lap. Crimson: where the car lost speed with the throttle fully down — power dropping, usually the battery running out.`,
          box.x,
          box.y,
          box.w,
          30,
        );
        lineChart(
          ctx,
          { x: box.x, y: y1 + 20, w: box.w, h: box.y + box.h - y1 - 20 },
          [{ x: tr.d, y: tr.v, color: BRAND.a }],
          {
            xLabel: 'Distance (km)',
            yLabel: 'Speed (km/h)',
            xFmt: (v) => (v / 1000).toFixed(1),
            bands: tr.slow.map(([a, b], i) => ({ x0: a, x1: b, color: BRAND.accent, label: i === 0 ? 'power drops' : undefined })),
          },
        );
      },
    });
  }

  /* ── Qualifying: same track, previous season ── */
  if (isQuali(s) && s.trace && inp.prev?.trace) {
    const a = s.trace;
    const b = inp.prev.trace;
    const da = by.get(a.n);
    const db = inp.prev.drivers.find((x) => x.n === b.n);
    slides.push({
      id: 'era',
      name: `${inp.prev.year} vs ${s.year}`,
      draw: (ctx, page, handle) => {
        const box = frame({ ctx, kicker: `${s.circuit} · pole laps`, title: `${inp.prev!.year} vs ${s.year}: same track, ${s.year >= 2026 && inp.prev!.year < 2026 ? 'new power units' : 'one year on'}`, page, handle });
        // legend
        const ly = box.y;
        rounded(ctx, box.x, ly + 12, 40, 8, 4, BRAND.b);
        text(ctx, `${inp.prev!.year} · ${db?.last ?? ''} · ${fmtLap(b.time)}`, box.x + 54, ly, { size: 30 });
        rounded(ctx, box.x, ly + 60, 40, 8, 4, BRAND.a);
        text(ctx, `${s.year} · ${da?.last ?? ''} · ${fmtLap(a.time)}`, box.x + 54, ly + 48, { size: 30 });
        const dt = a.time - b.time;
        text(ctx, `${dt >= 0 ? '+' : '−'}${Math.abs(dt).toFixed(3)} s`, box.x + box.w, ly + 10, { size: 52, weight: 700, font: BRAND.num, align: 'right', color: dt > 0 ? BRAND.accent : BRAND.c });
        // scale both laps to the same lap length so the tracks line up
        const la = a.d[a.d.length - 1];
        const lb = b.d[b.d.length - 1];
        lineChart(
          ctx,
          { x: box.x, y: ly + 120, w: box.w, h: box.y + box.h - ly - 120 },
          [
            { x: b.d.map((x) => (x / lb) * la), y: b.v, color: BRAND.b, width: 3.5 },
            { x: a.d, y: a.v, color: BRAND.a, width: 3.5 },
          ],
          { xLabel: 'Distance (km)', yLabel: 'Speed (km/h)', xFmt: (v) => (v / 1000).toFixed(1), bands: a.slow.map(([x0, x1]) => ({ x0, x1, color: BRAND.accent })) },
        );
      },
    });
  }

  /* ── Race: results ── */
  if (isRace(s)) {
    const top = s.results.slice(0, 10);
    slides.push({
      id: 'results',
      name: 'Top 10',
      draw: (ctx, page, handle) => {
        const box = frame({ ctx, kicker, title: 'The top ten', page, handle });
        const rowH = box.h / 10.5;
        top.forEach((r, i) => {
          const d = by.get(r.n);
          const y = box.y + i * rowH;
          if (i % 2 === 0) rounded(ctx, box.x - 12, y - 4, box.w + 24, rowH - 4, 10, BRAND.panel);
          text(ctx, r.status || `P${r.pos}`, box.x + 8, y + rowH / 2 - 22, { size: 34, weight: 700, font: BRAND.num });
          teamBar(ctx, box.x + 120, y + rowH / 2 - 22, 40, d?.colour ?? null);
          text(ctx, d?.name ?? `#${r.n}`, box.x + 145, y + rowH / 2 - 24, { size: 36, weight: 600 });
          const gap = r.pos === 1 ? `${r.laps} laps` : typeof r.gap === 'number' ? `+${r.gap.toFixed(3)}` : String(r.gap ?? '');
          text(ctx, gap, box.x + box.w - 120, y + rowH / 2 - 20, { size: 30, font: BRAND.num, align: 'right', color: BRAND.text2 });
          text(ctx, r.points ? `${r.points}` : '', box.x + box.w, y + rowH / 2 - 20, { size: 30, font: BRAND.num, align: 'right', weight: 700 });
        });
      },
    });

    /* ── Race: tyre strategy ── */
    if (s.stints.length) {
      const order = s.results.slice(0, 10).map((r) => r.n);
      const total = Math.max(1, ...s.results.map((r) => r.laps ?? 0));
      const colors: Record<string, string> = { SOFT: '#e0303d', MEDIUM: '#e6b400', HARD: '#d9dde1', INTERMEDIATE: '#2e9e4f', WET: '#2f6fd6' };
      slides.push({
        id: 'tyres',
        name: 'Tyre strategy',
        draw: (ctx, page, handle) => {
          const box = frame({ ctx, kicker, title: 'How the top ten used their tyres', page, handle });
          const rowH = (box.h - 80) / order.length;
          order.forEach((n, i) => {
            const d = by.get(n);
            const y = box.y + i * rowH;
            text(ctx, d?.code ?? `#${n}`, box.x, y + rowH / 2 - 20, { size: 34, weight: 700 });
            const bx = box.x + 120;
            const bw = box.w - 120;
            for (const t of s.stints.filter((x) => x.n === n)) {
              const from = t.from ?? 1;
              const to = t.to ?? from;
              const x = bx + ((from - 1) / total) * bw;
              const w = ((to - from + 1) / total) * bw - 4;
              const c = colors[t.compound ?? ''] ?? BRAND.text3;
              rounded(ctx, x, y + 10, Math.max(4, w), rowH - 26, 8, c);
              if (w > 40) text(ctx, (t.compound ?? '?')[0], x + w / 2, y + rowH / 2 - 16, { size: 26, weight: 700, color: '#111', align: 'center' });
            }
          });
          text(ctx, 'S Soft · M Medium · H Hard · I Intermediate · W Wet', box.x, box.y + box.h - 40, { size: 26, color: BRAND.text2 });
          text(ctx, `Lap 1 → ${total}`, box.x + box.w, box.y + box.h - 40, { size: 26, color: BRAND.text2, align: 'right' });
        },
      });
    }

    /* ── Race: numbers ── */
    slides.push({
      id: 'numbers',
      name: 'Key numbers',
      draw: (ctx, page, handle) => {
        const box = frame({ ctx, kicker, title: 'The race in numbers', page, handle });
        let fastest: { n: number; t: number; lap: number } | null = null;
        for (const [n, laps] of Object.entries(s.laps))
          laps.forEach((t, i) => {
            if (t !== null && (!fastest || t < fastest.t)) fastest = { n: Number(n), t, lap: i + 1 };
          });
        const f = fastest as { n: number; t: number; lap: number } | null;
        const stop = [...s.pits].filter((p) => p.stop !== null).sort((a, b) => a.stop! - b.stop!)[0];
        const sc = s.control.filter((c) => /SAFETY CAR DEPLOYED/i.test(c.msg) && !/VIRTUAL/i.test(c.msg)).length;
        const vsc = s.control.filter((c) => /VIRTUAL SAFETY CAR DEPLOYED/i.test(c.msg)).length;
        const stats: [string, string, string][] = [
          ['Fastest lap', f ? fmtLap(f.t) : '—', f ? `${by.get(f.n)?.name ?? ''} · lap ${f.lap}` : ''],
          ['Quickest pit stop', stop ? `${stop.stop!.toFixed(1)} s` : '—', stop ? `${by.get(stop.n)?.name ?? ''} · lap ${stop.lap}` : ''],
          ['Pit stops', String(s.pits.length), 'across the field'],
          ['Safety cars', `${sc}${vsc ? ` + ${vsc} VSC` : ''}`, sc + vsc ? 'full and virtual' : 'clean race'],
        ];
        const h = (box.h - 30) / stats.length;
        stats.forEach(([label, val, sub], i) => {
          const y = box.y + i * h;
          rounded(ctx, box.x, y, box.w, h - 24, 18, BRAND.panel);
          text(ctx, label.toUpperCase(), box.x + 36, y + 28, { size: 26, weight: 600, color: BRAND.text2, spacing: 2 });
          text(ctx, val, box.x + 36, y + 66, { size: 72, weight: 700, font: BRAND.num });
          text(ctx, sub, box.x + box.w - 36, y + 92, { size: 28, color: BRAND.text2, align: 'right' });
        });
      },
    });
  }

  /* ── Explainer (qualifying carousels end with it) ── */
  if (isQuali(s)) {
    slides.push({
      id: 'explainer',
      name: 'What is clipping?',
      draw: (ctx, page, handle) => {
        const box = frame({ ctx, kicker: 'Engineering explained', title: 'What is “clipping”?', page, handle });
        let y = box.y;
        const para = (t: string, size = 32, color = BRAND.text) => {
          y = paragraph(ctx, t, box.x, y, box.w, size, color) + 26;
        };
        para(
          s.year >= 2026
            ? 'A 2026 F1 car gets about half its power from an electric motor, the MGU-K (up to 350 kW). Its battery can only hold so much energy per lap.'
            : 'An F1 car’s electric motor, the MGU-K, adds up to 120 kW on top of the engine. Its battery can only hold so much energy per lap.',
        );
        para('When the battery runs low on a long straight, the motor cuts out and the car suddenly has much less power. Engineers call it clipping.');
        para('We never see the battery. We work it out from speed alone, using the physics of a car at full throttle:', 32);
        rounded(ctx, box.x, y, box.w, 90, 14, BRAND.panel);
        text(ctx, 'P = m·a·v + ½·ρ·CdA·v³', box.x + box.w / 2, y + 22, { size: 42, font: BRAND.num, align: 'center', weight: 600 });
        y += 120;
        para('power = speeding up + pushing air aside. If power drops partway down a straight, the battery ran out.', 30, BRAND.text2);
        if (s.year >= 2026)
          para(
            'Why it matters now: with half the power electric in 2026, a car that runs out of battery can lose speed even with the throttle fully down. Managing energy is now as important as raw speed.',
            30,
          );
        para('Method, simulator and limits: see the link in bio.', 28, BRAND.text3);
      },
    });
  }
  return slides;
}

export function caption(inp: SlideInput, handle: string): string {
  const { s } = inp;
  const by = new Map(s.drivers.map((d) => [d.n, d]));
  const name = (n: number) => by.get(n)?.name ?? `#${n}`;
  const lines: string[] = [];
  const gp = s.meetingName;
  const tag = `#${gp.replace(/[^A-Za-z]/g, '')}`;
  if (isRace(s)) {
    const p = s.results.filter((r) => r.pos && r.pos <= 3).map((r) => name(r.n));
    lines.push(`${gp} ${s.year} ${s.name.toLowerCase()} report 🏁`);
    lines.push('');
    if (p.length) lines.push(`${p[0]} wins ahead of ${p.slice(1).join(' and ')}.`);
    lines.push('Swipe for the top ten, tyre strategies and the race in numbers.');
  } else {
    const pole = s.results.find((r) => r.pos === 1);
    lines.push(`${gp} ${s.year}: ${s.name.toLowerCase()} and the battery ⚡`);
    lines.push('');
    if (pole) lines.push(`${name(pole.n)} takes pole.`);
    const rows = s.clipping ?? [];
    if (slowLead(s) && rows.length) {
      const n = rows.filter((r) => (r.slowS ?? 0) > 0).length;
      const most = [...rows].sort((a, b) => (b.slowS ?? 0) - (a.slowS ?? 0))[0];
      lines.push(
        `${n} of ${rows.length} drivers lost speed with the throttle flat on their best lap — the signature of the battery running out. ${name(most.n)} spent the longest doing it: ${most.slowS.toFixed(1)} s${most.slow?.[0] ? `, mostly ${into(most.slow[0].name)}` : ''}.`,
      );
    } else if (rows.length) {
      const w = rows.filter((r) => r.worst).sort((a, b) => a.worst!.kw - b.worst!.kw)[0];
      const n = rows.filter((r) => r.clipping > 0).length;
      if (w) lines.push(`${n} of ${rows.length} drivers saw power fade late on a straight. Biggest: ${name(w.n)}, about ${Math.round(-w.worst!.kw)} kW ${into(w.worst!.name)}.`);
    }
    if (inp.prev?.trace && s.trace) {
      const dt = s.trace.time - inp.prev.trace.time;
      lines.push(`Pole was ${Math.abs(dt).toFixed(3)} s ${dt > 0 ? 'slower' : 'faster'} than in ${inp.prev.year}.`);
    }
    lines.push('');
    lines.push('How we know: we never see the battery. We estimate power from speed alone (P = m·a·v + ½ρC_dA·v³) and look for where it drops. Method and limits on our site.');
  }
  lines.push('');
  lines.push('Data: OpenF1 (openf1.org), CC BY-NC-SA 4.0. Unofficial fan research project, not affiliated with Formula 1, the FIA or any team.');
  if (handle) lines.push(handle);
  lines.push('');
  lines.push(`#F1 #Formula1 #F1Engineering #MotorsportEngineering #F1Data ${tag}${inp.s.year >= 2026 ? ' #F12026' : ''}`);
  return lines.join('\n');
}

export { W, H };
