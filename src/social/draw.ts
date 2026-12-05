// Canvas drawing for Instagram slides (1080×1350, portrait 4:5).
// Our own charts and text only: no logos, no photos.

export const W = 1080;
export const H = 1350;

export const BRAND = {
  bg: '#0f1113',
  panel: '#191b1e',
  line: '#2c3035',
  text: '#f2f3f5',
  text2: '#a8aeb5',
  text3: '#6f767e',
  accent: '#d93a72', // crimson: clipping / power loss
  a: '#338ced', // lap A blue
  b: '#ec742a', // lap B orange
  c: '#00a888',
  ui: "'Barlow Semi Condensed', 'Barlow', system-ui, sans-serif",
  num: "'JetBrains Mono', ui-monospace, monospace",
};

export const HANDLE_KEY = 'pwl-handle';

export interface Frame {
  ctx: CanvasRenderingContext2D;
  kicker: string;
  title: string;
  page: string; // "2/5"
  handle: string;
}

/** Background, header and footer shared by every slide. Returns the content box. */
export function frame(f: Frame): { x: number; y: number; w: number; h: number } {
  const { ctx } = f;
  ctx.fillStyle = BRAND.bg;
  ctx.fillRect(0, 0, W, H);
  // accent stripe
  ctx.fillStyle = BRAND.accent;
  ctx.fillRect(72, 84, 10, 46);
  text(ctx, f.kicker.toUpperCase(), 98, 92, { size: 26, weight: 600, color: BRAND.text2, spacing: 3 });
  const lines = wrap(ctx, f.title, W - 144, 64, 700);
  lines.slice(0, 2).forEach((l, i) => text(ctx, l, 72, 150 + i * 70, { size: 64, weight: 700 }));
  const top = 150 + Math.min(2, lines.length) * 70 + 30;
  // footer
  ctx.fillStyle = BRAND.line;
  ctx.fillRect(72, H - 118, W - 144, 2);
  text(ctx, 'PIT WALL LAB', 72, H - 96, { size: 26, weight: 700, spacing: 2 });
  if (f.handle) text(ctx, f.handle, 72, H - 64, { size: 22, color: BRAND.text2 });
  text(ctx, 'Data: OpenF1 (CC BY-NC-SA 4.0) · unofficial, not affiliated with F1/FIA', W - 72, H - 96, {
    size: 20,
    color: BRAND.text3,
    align: 'right',
  });
  text(ctx, f.page, W - 72, H - 64, { size: 22, color: BRAND.text2, align: 'right', font: BRAND.num });
  return { x: 72, y: top, w: W - 144, h: H - 118 - 40 - top };
}

interface TextOpts {
  size: number;
  weight?: number;
  color?: string;
  align?: CanvasTextAlign;
  font?: string;
  spacing?: number;
  baseline?: CanvasTextBaseline;
}

export function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, o: TextOpts) {
  ctx.font = `${o.weight ?? 500} ${o.size}px ${o.font ?? BRAND.ui}`;
  ctx.fillStyle = o.color ?? BRAND.text;
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = o.baseline ?? 'top';
  // letterSpacing is supported in current Chrome/Safari/Firefox; ignored elsewhere
  (ctx as unknown as { letterSpacing: string }).letterSpacing = o.spacing ? `${o.spacing}px` : '0px';
  ctx.fillText(s, x, y);
  (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
}

export function wrap(ctx: CanvasRenderingContext2D, s: string, maxW: number, size: number, weight = 500, font = BRAND.ui): string[] {
  ctx.font = `${weight} ${size}px ${font}`;
  const words = s.split(/\s+/);
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > maxW && cur) {
      out.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) out.push(cur);
  return out;
}

export function paragraph(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, w: number, size: number, color = BRAND.text2, lh = 1.35): number {
  const lines = wrap(ctx, s, w, size);
  lines.forEach((l, i) => text(ctx, l, x, y + i * size * lh, { size, color }));
  return y + lines.length * size * lh;
}

export function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function teamBar(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, colour: string | null) {
  rounded(ctx, x, y, 8, h, 3, colour ? `#${colour}` : BRAND.text3);
}

/** A small line chart (one y-axis) with optional shaded ranges along x. */
export function lineChart(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; w: number; h: number },
  series: { x: number[]; y: number[]; color: string; width?: number }[],
  opt: { xLabel: string; yLabel: string; bands?: { x0: number; x1: number; color: string; label?: string }[]; xFmt?: (v: number) => string },
) {
  const pad = { l: 86, r: 16, t: 16, b: 70 };
  const xs = series.flatMap((s) => s.x);
  const ys = series.flatMap((s) => s.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  let y0 = Math.min(...ys);
  let y1 = Math.max(...ys);
  const py = (y1 - y0) * 0.08 || 1;
  y0 -= py;
  y1 += py;
  const pw = box.w - pad.l - pad.r;
  const ph = box.h - pad.t - pad.b;
  const X = (v: number) => box.x + pad.l + ((v - x0) / (x1 - x0 || 1)) * pw;
  const Y = (v: number) => box.y + pad.t + (1 - (v - y0) / (y1 - y0 || 1)) * ph;
  for (const b of opt.bands ?? []) {
    ctx.globalAlpha = 0.38;
    ctx.fillStyle = b.color;
    ctx.fillRect(X(b.x0), box.y + pad.t, Math.max(2, X(b.x1) - X(b.x0)), ph);
    ctx.globalAlpha = 1;
    if (b.label && X(b.x1) - X(b.x0) > 60) text(ctx, b.label, X(b.x0) + 6, box.y + pad.t + 6, { size: 20, weight: 700, color: b.color });
  }
  const step = niceStep(y1 - y0, 5);
  ctx.strokeStyle = BRAND.line;
  ctx.lineWidth = 1.5;
  for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) {
    ctx.beginPath();
    ctx.moveTo(box.x + pad.l, Y(v));
    ctx.lineTo(box.x + box.w - pad.r, Y(v));
    ctx.stroke();
    text(ctx, v.toFixed(0), box.x + pad.l - 12, Y(v) - 12, { size: 22, color: BRAND.text3, align: 'right', font: BRAND.num });
  }
  const xstep = niceStep(x1 - x0, 5);
  for (let v = Math.ceil(x0 / xstep) * xstep; v <= x1; v += xstep) {
    text(ctx, opt.xFmt ? opt.xFmt(v) : v.toFixed(0), X(v), box.y + pad.t + ph + 12, { size: 22, color: BRAND.text3, align: 'center', font: BRAND.num });
  }
  text(ctx, opt.xLabel, box.x + pad.l + pw / 2, box.y + box.h - 30, { size: 22, color: BRAND.text2, align: 'center' });
  ctx.save();
  ctx.translate(box.x + 18, box.y + pad.t + ph / 2);
  ctx.rotate(-Math.PI / 2);
  text(ctx, opt.yLabel, 0, 0, { size: 22, color: BRAND.text2, align: 'center' });
  ctx.restore();
  for (const s of series) {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width ?? 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    s.x.forEach((xv, i) => (i ? ctx.lineTo(X(xv), Y(s.y[i])) : ctx.moveTo(X(xv), Y(s.y[i]))));
    ctx.stroke();
  }
}

function niceStep(span: number, count: number): number {
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  let best = mag;
  for (const m of [1, 2, 2.5, 5, 10]) if (Math.abs(span / (m * mag) - count) < Math.abs(span / best - count)) best = m * mag;
  return best;
}
