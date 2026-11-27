// Shared canvas plumbing: sizing for the device pixel ratio, redraw on resize
// and on light/dark switch, and colour tokens read from CSS.

import { useEffect, useRef, useState } from 'react';

export interface Theme {
  surface: string;
  grid: string;
  line: string;
  text: string;
  text2: string;
  text3: string;
  lapA: string;
  lapB: string;
  s3: string;
  muted: string;
  clip: string;
  clipBand: string;
  usedBand: string;
  fontUi: string;
  fontNum: string;
}

export function readTheme(el: Element): Theme {
  const cs = getComputedStyle(el);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    surface: v('--surface'),
    grid: v('--grid'),
    line: v('--line'),
    text: v('--text'),
    text2: v('--text-2'),
    text3: v('--text-3'),
    lapA: v('--lap-a'),
    lapB: v('--lap-b'),
    s3: v('--s3'),
    muted: v('--muted-line'),
    clip: v('--clip'),
    clipBand: v('--clip-band'),
    usedBand: v('--used-band'),
    fontUi: v('--font-ui'),
    fontNum: v('--font-num'),
  };
}

/** Bumps whenever the colour scheme changes, so charts redraw with new tokens. */
export function useThemeVersion(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const bump = () => setN((x) => x + 1);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', bump);
    const mo = new MutationObserver(bump);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    document.fonts?.ready.then(bump).catch(() => undefined);
    return () => {
      mq.removeEventListener('change', bump);
      mo.disconnect();
    };
  }, []);
  return n;
}

export type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number, theme: Theme) => void;

/** Canvas sized to its container width; calls draw() on resize/theme/deps change. */
export function useCanvas(draw: Draw, height: number, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const themeV = useThemeVersion();

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ro = new ResizeObserver(() => setWidth(c.parentElement?.clientWidth ?? 0));
    ro.observe(c.parentElement!);
    setWidth(c.parentElement?.clientWidth ?? 0);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = ref.current;
    if (!c || width === 0) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(width * dpr);
    c.height = Math.round(height * dpr);
    c.style.height = `${height}px`;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    draw(ctx, width, height, readTheme(c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, themeV, ...deps]);

  return { ref, width };
}

/** "Nice" axis ticks covering [lo, hi]. */
export function ticks(lo: number, hi: number, count = 5): number[] {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  // the "nice" step that gives a tick count closest to the one asked for
  let step = mag;
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (Math.abs((hi - lo) / (m * mag) - count) < Math.abs((hi - lo) / step - count)) step = m * mag;
  }
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}
