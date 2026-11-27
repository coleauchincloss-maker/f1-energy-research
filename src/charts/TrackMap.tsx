// Track map from OpenF1 location (x/y), with each tested straight drawn in
// colour and labelled by the corner it leads into.

import { useMemo, useState, type PointerEvent } from 'react';
import { useCanvas, type Theme } from './useCanvas';
import type { LapResult } from '../engine/types';

interface Props {
  loc: { t: number[]; x: number[]; y: number[] };
  result: LapResult;
  role: 'lapA' | 'lapB';
  height?: number;
}

const PAD = 18;

function speedAt(r: LapResult, t: number): number | null {
  const ts = r.series.t;
  if (!ts.length || t < ts[0] || t > ts[ts.length - 1]) return null;
  let i = 0;
  while (i + 1 < ts.length && ts[i + 1] < t) i++;
  const j = Math.min(i + 1, ts.length - 1);
  const w = ts[j] === ts[i] ? 0 : (t - ts[i]) / (ts[j] - ts[i]);
  return r.series.speed_kmh[i] + (r.series.speed_kmh[j] - r.series.speed_kmh[i]) * w;
}

export function TrackMap({ loc, result, role, height = 300 }: Props) {
  const [hover, setHover] = useState<number | null>(null);

  const fitBox = useMemo(() => {
    if (loc.x.length < 2) return null;
    const minX = Math.min(...loc.x), maxX = Math.max(...loc.x);
    const minY = Math.min(...loc.y), maxY = Math.max(...loc.y);
    return { minX, maxX, minY, maxY };
  }, [loc]);

  const project = (w: number, h: number) => {
    const b = fitBox!;
    const s = Math.min((w - 2 * PAD) / (b.maxX - b.minX || 1), (h - 2 * PAD) / (b.maxY - b.minY || 1));
    const ox = (w - s * (b.maxX - b.minX)) / 2;
    const oy = (h - s * (b.maxY - b.minY)) / 2;
    return {
      X: (x: number) => ox + (x - b.minX) * s,
      Y: (y: number) => h - (oy + (y - b.minY) * s), // OpenF1 y grows upwards
    };
  };

  const straightAt = (t: number) =>
    result.straights.find((s) => s.status === 'used' && t >= s.t_start && t <= s.t_end) ?? null;

  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, th: Theme) => {
    if (!fitBox) return;
    const { X, Y } = project(w, h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = th.line;
    ctx.lineWidth = 7;
    ctx.beginPath();
    loc.x.forEach((x, i) => (i ? ctx.lineTo(X(x), Y(loc.y[i])) : ctx.moveTo(X(x), Y(loc.y[i]))));
    ctx.stroke();

    // start/finish
    ctx.fillStyle = th.text;
    ctx.beginPath();
    ctx.arc(X(loc.x[0]), Y(loc.y[0]), 4, 0, Math.PI * 2);
    ctx.fill();

    const labels: { x: number; y: number; text: string; clip: boolean }[] = [];
    for (const s of result.straights) {
      if (s.status !== 'used') continue;
      ctx.strokeStyle = s.clipping ? th.clip : th[role];
      ctx.lineWidth = 4;
      ctx.beginPath();
      let pen = false;
      let last = -1;
      loc.t.forEach((t, i) => {
        if (t < s.t_start || t > s.t_end) return;
        if (!pen) ctx.moveTo(X(loc.x[i]), Y(loc.y[i]));
        else ctx.lineTo(X(loc.x[i]), Y(loc.y[i]));
        pen = true;
        last = i;
      });
      ctx.stroke();
      if (last >= 0) labels.push({ x: X(loc.x[last]), y: Y(loc.y[last]), text: s.corner ?? `S${s.index}`, clip: s.clipping });
    }
    ctx.font = `600 12px ${th.fontUi}`;
    ctx.textBaseline = 'middle';
    for (const l of labels) {
      const right = l.x < w / 2;
      ctx.textAlign = right ? 'left' : 'right';
      const tx = l.x + (right ? 8 : -8);
      const tw = ctx.measureText(l.text).width;
      ctx.fillStyle = th.surface;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(right ? tx - 2 : tx - tw - 2, l.y - 8, tw + 4, 16);
      ctx.globalAlpha = 1;
      ctx.fillStyle = l.clip ? th.clip : th.text;
      ctx.fillText(l.text, tx, l.y);
    }

    if (hover !== null) {
      ctx.fillStyle = th[role];
      ctx.strokeStyle = th.surface;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(X(loc.x[hover]), Y(loc.y[hover]), 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  };

  const { ref, width } = useCanvas(draw, height, [loc, result, hover, role]);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!fitBox) return;
    const r = e.currentTarget.getBoundingClientRect();
    const { X, Y } = project(width, height);
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    let best = -1;
    let bd = 40 * 40;
    loc.x.forEach((x, i) => {
      const d = (X(x) - px) ** 2 + (Y(loc.y[i]) - py) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    setHover(best >= 0 ? best : null);
  };

  if (!fitBox) return <div className="empty">OpenF1 has no position data for this lap, so there's no map.</div>;
  const ht = hover !== null ? loc.t[hover] : null;
  const st = ht !== null ? straightAt(ht) : null;
  const sp = ht !== null ? speedAt(result, ht) : null;
  return (
    <div className="chart" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Track map with tested straights highlighted">
      <canvas ref={ref} />
      {ht !== null && (
        <div className="tooltip" style={{ top: 8, left: 8 }}>
          <div className="tt-title">
            <span className="num">{ht.toFixed(1)} s</span> into the lap
          </div>
          {sp !== null && (
            <div className="tt-row">
              Speed: <span className="num">{sp.toFixed(0)} km/h</span>
            </div>
          )}
          <div className="tt-row">{st ? `${st.name}${st.clipping ? ' · clipping' : ''}` : 'Not on a tested straight'}</div>
        </div>
      )}
    </div>
  );
}
