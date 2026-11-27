// Diverging bar chart for the clipping test: late-minus-early power per
// straight, with the clipping threshold as a dashed line. Per-bar tooltip.

import { useState, type PointerEvent } from 'react';
import { ticks, useCanvas, type Theme } from './useCanvas';

export interface Bar {
  /** group label (straight name) */
  group: string;
  /** which lap: drives colour */
  lap: 'lapA' | 'lapB';
  lapLabel: string;
  value: number;
  clipping: boolean;
  detail: string[];
}

interface Props {
  bars: Bar[];
  threshold: number | number[];
  height?: number;
  ariaLabel: string;
}

const PAD = { l: 46, r: 10, t: 14, b: 46 };

export function BarChart({ bars, threshold, height = 240, ariaLabel }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const groups = [...new Set(bars.map((b) => b.group))];
  const laps = [...new Set(bars.map((b) => b.lap))];
  const thr = Array.isArray(threshold) ? threshold : [threshold];

  let lo = Math.min(0, ...bars.map((b) => b.value), ...thr.map((t) => -t));
  let hi = Math.max(0, ...bars.map((b) => b.value));
  const pad = (hi - lo) * 0.1 || 10;
  lo -= pad;
  hi += pad;

  const geom = (w: number) => {
    const pw = w - PAD.l - PAD.r;
    const gw = pw / Math.max(1, groups.length);
    const bw = Math.min(34, (gw * 0.7) / laps.length);
    return { pw, gw, bw };
  };

  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, th: Theme) => {
    const ph = h - PAD.t - PAD.b;
    const Y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * ph;
    const { gw, bw } = geom(w);

    ctx.font = `11px ${th.fontNum}`;
    ctx.fillStyle = th.text3;
    ctx.strokeStyle = th.grid;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const t of ticks(lo, hi, 4)) {
      const y = Math.round(Y(t)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(PAD.l, y);
      ctx.lineTo(w - PAD.r, y);
      ctx.stroke();
      ctx.fillText(t.toFixed(0), PAD.l - 6, y);
    }
    ctx.strokeStyle = th.text3;
    ctx.beginPath();
    ctx.moveTo(PAD.l, Math.round(Y(0)) + 0.5);
    ctx.lineTo(w - PAD.r, Math.round(Y(0)) + 0.5);
    ctx.stroke();

    ctx.save();
    ctx.translate(11, PAD.t + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = th.text2;
    ctx.font = `12px ${th.fontUi}`;
    ctx.fillText('late − early power (kW)', 0, 0);
    ctx.restore();

    // threshold(s)
    thr.forEach((t, k) => {
      ctx.strokeStyle = th.clip;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(PAD.l, Y(-t));
      ctx.lineTo(w - PAD.r, Y(-t));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = th.clip;
      ctx.font = `600 11px ${th.fontUi}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(`clipping below −${t.toFixed(0)} kW${thr.length > 1 ? (k === 0 ? ' (A)' : ' (B)') : ''}`, w - PAD.r - 2, Y(-t) + 2 + k * 13);
    });

    bars.forEach((b, i) => {
      const g = groups.indexOf(b.group);
      const k = laps.indexOf(b.lap);
      const x = PAD.l + g * gw + gw / 2 - (laps.length * bw + (laps.length - 1) * 2) / 2 + k * (bw + 2);
      const y0 = Y(0);
      const y1 = Y(b.value);
      const top = Math.min(y0, y1);
      const hgt = Math.max(1, Math.abs(y1 - y0));
      ctx.fillStyle = b.clipping ? th.clip : th[b.lap];
      ctx.globalAlpha = hover === null || hover === i ? 1 : 0.55;
      roundRect(ctx, x, top, bw, hgt, b.value >= 0 ? 'top' : 'bottom');
      ctx.fill();
      ctx.globalAlpha = 1;
      if (b.clipping && bw >= 14) {
        ctx.fillStyle = th.clip;
        ctx.font = `700 10px ${th.fontUi}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('CLIP', x + bw / 2, y1 + 3);
      }
    });

    ctx.fillStyle = th.text2;
    ctx.font = `12px ${th.fontUi}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    groups.forEach((g, i) => {
      const cx = PAD.l + i * gw + gw / 2;
      const label = shorten(ctx, g, gw - 4);
      ctx.fillText(label, cx, h - PAD.b + 8);
    });
  };

  const { ref, width } = useCanvas(draw, height, [bars, hover, threshold]);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const { gw, bw } = geom(width);
    let found: number | null = null;
    let bestD = gw / 2 + 4; // snap to the nearest bar within its group's column
    bars.forEach((b, i) => {
      const g = groups.indexOf(b.group);
      const k = laps.indexOf(b.lap);
      const x = PAD.l + g * gw + gw / 2 - (laps.length * bw + (laps.length - 1) * 2) / 2 + k * (bw + 2);
      const dist = Math.abs(px - (x + bw / 2));
      if (dist < bestD) {
        bestD = dist;
        found = i;
      }
    });
    setHover(found);
  };

  const hb = hover !== null ? bars[hover] : null;
  return (
    <div className="chart" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={ariaLabel}>
      <canvas ref={ref} />
      {hb && (
        <div className="tooltip" style={{ top: 8, left: 50 }}>
          <div className="tt-title">
            {hb.group} · {hb.lapLabel}
          </div>
          <div className="tt-row">
            Change late vs early: <span className="num">{signed(hb.value)} kW</span>
          </div>
          {hb.detail.map((d) => (
            <div className="tt-row" key={d}>
              {d}
            </div>
          ))}
          <div className="tt-row">
            <b>{hb.clipping ? 'Clipping' : 'No clipping'}</b>
          </div>
        </div>
      )}
      {bars.length === 0 && <div className="empty">No straight was long and fast enough to test.</div>}
    </div>
  );
}

export function signed(v: number, digits = 0): string {
  const s = Math.abs(v).toFixed(digits);
  return v < 0 && Number(s) !== 0 ? `−${s}` : v > 0 && Number(s) !== 0 ? `+${s}` : s;
}

function shorten(ctx: CanvasRenderingContext2D, t: string, max: number): string {
  if (ctx.measureText(t).width <= max) return t;
  const head = t.split(' · ')[0];
  if (ctx.measureText(head).width <= max) return head;
  for (let n = head.length - 1; n > 1; n--) {
    const s = head.slice(0, n) + '…';
    if (ctx.measureText(s).width <= max) return s;
  }
  return '';
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, end: 'top' | 'bottom') {
  const r = Math.min(4, w / 2, h);
  ctx.beginPath();
  if (end === 'top') {
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h);
  } else {
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + h - r);
    ctx.quadraticCurveTo(x, y + h, x + r, y + h);
    ctx.lineTo(x + w - r, y + h);
    ctx.quadraticCurveTo(x + w, y + h, x + w, y + h - r);
    ctx.lineTo(x + w, y);
  }
  ctx.closePath();
}
