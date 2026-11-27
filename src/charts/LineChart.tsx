// Line chart on canvas with a crosshair + tooltip. One y-axis only.

import { useMemo, useState, type PointerEvent } from 'react';
import { ticks, useCanvas, type Theme } from './useCanvas';

export type Role = 'lapA' | 'lapB' | 's3' | 'clip' | 'text2' | 'muted';

export interface LineSeries {
  id: string;
  label: string;
  role: Role;
  x: number[];
  y: (number | null)[];
  /** draw sample dots (for sparse series such as straight-line power) */
  dots?: boolean;
  dashed?: boolean;
}

export interface Band {
  x0: number;
  x1: number;
  kind: 'clip' | 'used';
  label?: string;
  /** compare mode: which strip along the top the band sits in (0 = A, 1 = B) */
  lane?: number;
}

interface Props {
  series: LineSeries[];
  bands?: Band[];
  height?: number;
  xLabel: string;
  yLabel: string;
  xFmt?: (x: number) => string;
  yFmt?: (y: number) => string;
  yUnit?: string;
  yMin?: number;
  /** horizontal reference line */
  refLine?: { y: number; label: string };
  ariaLabel: string;
  /** larger values lower down (race positions) */
  invertY?: boolean;
  yMax?: number;
}

const PAD = { l: 46, r: 12, t: 10, b: 34 };
export const ROLE_VAR: Record<Role, string> = { lapA: 'lap-a', lapB: 'lap-b', s3: 's3', clip: 'clip', text2: 'text-2', muted: 'text-3' };
const LANES_PAD = 36;

function nearestIndex(xs: number[], x: number): number {
  let lo = 0;
  let hi = xs.length - 1;
  if (hi < 0) return -1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] < x) lo = mid;
    else hi = mid;
  }
  return Math.abs(xs[lo] - x) <= Math.abs(xs[hi] - x) ? lo : hi;
}

export function LineChart(p: Props) {
  const height = p.height ?? 260;
  const xFmt = p.xFmt ?? ((x: number) => x.toFixed(0));
  const yFmt = p.yFmt ?? ((y: number) => y.toFixed(0));
  const [hoverX, setHoverX] = useState<number | null>(null);

  const dom = useMemo(() => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const s of p.series) {
      for (let i = 0; i < s.x.length; i++) {
        const y = s.y[i];
        if (y === null || !Number.isFinite(y)) continue;
        x0 = Math.min(x0, s.x[i]);
        x1 = Math.max(x1, s.x[i]);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
    if (p.refLine) {
      y0 = Math.min(y0, p.refLine.y);
      y1 = Math.max(y1, p.refLine.y);
    }
    if (!Number.isFinite(x0)) return null;
    if (p.yMin !== undefined) y0 = Math.min(p.yMin, y0);
    if (p.yMax !== undefined) y1 = Math.max(p.yMax, y1);
    const padY = (y1 - y0) * 0.06 || 1;
    return { x0, x1, y0: p.yMin !== undefined ? y0 : y0 - padY, y1: p.yMax !== undefined ? y1 : y1 + padY };
  }, [p.series, p.refLine, p.yMin, p.yMax]);

  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, th: Theme) => {
    if (!dom) return;
    const pw = w - PAD.l - PAD.r;
    const ph = h - PAD.t - PAD.b;
    const top = (p.bands ?? []).some((b) => b.lane !== undefined) ? LANES_PAD : 0;
    const X = (x: number) => PAD.l + ((x - dom.x0) / (dom.x1 - dom.x0 || 1)) * pw;
    const frac = (y: number) => (y - dom.y0) / (dom.y1 - dom.y0 || 1);
    const Y = (y: number) => PAD.t + top + (p.invertY ? frac(y) : 1 - frac(y)) * (ph - top);
    const color = (r: Role) => (r === 'text2' ? th.text2 : r === 'muted' ? th.muted : th[r]);

    // bands: full-height shading for one lap; thin labelled strips per lap when comparing
    const laneH = 15;
    for (const b of p.bands ?? []) {
      const x0 = X(b.x0);
      const bw = Math.max(1, X(b.x1) - x0);
      const lane = b.lane;
      if (lane === undefined) {
        ctx.fillStyle = b.kind === 'clip' ? th.clipBand : th.usedBand;
        ctx.fillRect(x0, PAD.t, bw, ph);
      } else {
        const y = PAD.t + lane * (laneH + 2);
        ctx.fillStyle = b.kind === 'clip' ? th.clip : lane === 0 ? th.lapA : th.lapB;
        ctx.globalAlpha = b.kind === 'clip' ? 0.9 : 0.25;
        ctx.fillRect(x0, y, bw, laneH);
        ctx.globalAlpha = 1;
      }
      if (b.label && bw > 30) {
        ctx.font = `600 11px ${th.fontUi}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const text = fit(ctx, b.label, bw - 6);
        if (text) {
          const y = lane === undefined ? PAD.t + 9 : PAD.t + lane * (laneH + 2) + laneH / 2;
          ctx.fillStyle = lane !== undefined && b.kind === 'clip' ? '#fff' : b.kind === 'clip' ? th.clip : lane !== undefined ? th.text : th.text3;
          ctx.fillText(text, x0 + 3, y);
        }
      }
    }

    // grid + axes
    ctx.font = `11px ${th.fontNum}`;
    ctx.fillStyle = th.text3;
    ctx.strokeStyle = th.grid;
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const t of ticks(dom.y0, dom.y1, Math.max(3, Math.floor(ph / 50)))) {
      const y = Math.round(Y(t)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(PAD.l, y);
      ctx.lineTo(w - PAD.r, y);
      ctx.stroke();
      ctx.fillText(yFmt(t), PAD.l - 6, y);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const t of ticks(dom.x0, dom.x1, Math.max(3, Math.floor(pw / 90)))) {
      ctx.fillText(xFmt(t), X(t), h - PAD.b + 6);
    }
    ctx.fillStyle = th.text2;
    ctx.font = `12px ${th.fontUi}`;
    ctx.fillText(p.xLabel, PAD.l + pw / 2, h - 14);
    ctx.save();
    ctx.translate(11, PAD.t + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = 'middle';
    ctx.fillText(p.yLabel, 0, 0);
    ctx.restore();

    if (p.refLine) {
      ctx.strokeStyle = th.clip;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(PAD.l, Y(p.refLine.y));
      ctx.lineTo(w - PAD.r, Y(p.refLine.y));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = th.clip;
      ctx.font = `600 11px ${th.fontUi}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const lw = ctx.measureText(p.refLine.label).width;
      ctx.fillStyle = th.surface;
      ctx.fillRect(PAD.l + 2, Y(p.refLine.y) + 3, lw + 4, 14);
      ctx.fillStyle = th.clip;
      ctx.fillText(p.refLine.label, PAD.l + 4, Y(p.refLine.y) + 4);
    }

    // series
    for (const s of p.series) {
      ctx.strokeStyle = color(s.role);
      ctx.fillStyle = color(s.role);
      ctx.lineWidth = s.role === 'muted' ? 1.25 : 2;
      ctx.lineJoin = 'round';
      ctx.setLineDash(s.dashed ? [6, 4] : []);
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i < s.x.length; i++) {
        const y = s.y[i];
        if (y === null) {
          pen = false;
          continue;
        }
        if (!pen) ctx.moveTo(X(s.x[i]), Y(y));
        else ctx.lineTo(X(s.x[i]), Y(y));
        pen = true;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (s.dots) {
        for (let i = 0; i < s.x.length; i++) {
          const y = s.y[i];
          if (y === null) continue;
          ctx.beginPath();
          ctx.arc(X(s.x[i]), Y(y), 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // crosshair
    if (hoverX !== null) {
      const hx = X(hoverX);
      ctx.strokeStyle = th.text3;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx + 0.5, PAD.t);
      ctx.lineTo(hx + 0.5, PAD.t + ph);
      ctx.stroke();
      for (const s of p.series) {
        if (s.role === 'muted') continue;
        const i = nearestIndex(s.x, hoverX);
        const y = i >= 0 ? s.y[i] : null;
        if (y === null) continue;
        ctx.beginPath();
        ctx.arc(X(s.x[i]), Y(y), 4.5, 0, Math.PI * 2);
        ctx.fillStyle = color(s.role);
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = th.surface;
        ctx.stroke();
      }
    }
  };

  const { ref, width } = useCanvas(draw, height, [p.series, p.bands, hoverX, dom]);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dom || width === 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const pw = width - PAD.l - PAD.r;
    if (px < PAD.l - 8 || px > width - PAD.r + 8) return setHoverX(null);
    const x = dom.x0 + ((Math.min(Math.max(px, PAD.l), PAD.l + pw) - PAD.l) / pw) * (dom.x1 - dom.x0);
    setHoverX(x);
  };

  let tip: JSX.Element | null = null;
  if (hoverX !== null && dom && width > 0) {
    const anyBright = p.series.some((s) => s.role !== 'muted');
    const rows = p.series
      .filter((s) => !anyBright || s.role !== 'muted')
      .map((s) => {
        const i = nearestIndex(s.x, hoverX);
        const y = i >= 0 ? s.y[i] : null;
        return { s, y };
      })
      .filter((r) => r.y !== null)
      .slice(0, 8);
    const band = (p.bands ?? []).find((b) => hoverX >= b.x0 && hoverX <= b.x1);
    const pw = width - PAD.l - PAD.r;
    const left = PAD.l + ((hoverX - dom.x0) / (dom.x1 - dom.x0)) * pw;
    tip = (
      <div className="tooltip" style={{ left: left > width / 2 ? undefined : left + 12, right: left > width / 2 ? width - left + 12 : undefined, top: 8 }}>
        <div className="tt-title">
          {p.xLabel}: <span className="num">{xFmt(hoverX)}</span>
          {band?.label ? ` · ${band.label}` : ''}
        </div>
        {rows.length === 0 && <div className="tt-row">no data here</div>}
        {rows.map(({ s, y }) => (
          <div className="tt-row" key={s.id}>
            <i style={{ background: `var(--${ROLE_VAR[s.role]})` }} />
            {s.label}: <span className="num">{yFmt(y!)}</span>
            {p.yUnit ? ` ${p.yUnit}` : ''}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className="chart"
      onPointerMove={onMove}
      onPointerDown={onMove}
      onPointerLeave={() => setHoverX(null)}
      role="img"
      aria-label={p.ariaLabel}
    >
      <canvas ref={ref} />
      {tip}
    </div>
  );
}

function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number): string | null {
  if (ctx.measureText(text).width <= maxW) return text;
  for (let n = text.length - 1; n > 2; n--) {
    const t = text.slice(0, n) + '…';
    if (ctx.measureText(t).width <= maxW) return t;
  }
  return null;
}
