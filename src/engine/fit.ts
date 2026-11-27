// Power-balance fit. Mirrors fit_power and _halves in ers_lab/engine.py.

export interface FitGroup {
  /** 0.5·ρ·v³ for each fit sample (W per m² of C_dA) */
  x: number[];
  /** m·a·v for each fit sample (W) */
  y: number[];
  /** sample indices into the lap arrays */
  idx: number[];
}

/**
 * Least squares with one power line per straight and one shared drag area.
 * For sample i on straight j:  m·a·v = P_j − C_dA·(½ρv³).
 * Removing each straight's own mean leaves one slope, C_dA.
 */
export function fitPower(groups: Pick<FitGroup, 'x' | 'y'>[]): { c: number; powers: number[] } | null {
  let sxx = 0.0;
  let sxy = 0.0;
  const means: [number, number][] = [];
  for (const g of groups) {
    const n = g.x.length;
    let mx = 0.0;
    let my = 0.0;
    for (let k = 0; k < n; k++) {
      mx += g.x[k];
      my += g.y[k];
    }
    mx /= n;
    my /= n;
    means.push([mx, my]);
    for (let k = 0; k < n; k++) {
      const dx = g.x[k] - mx;
      sxx += dx * dx;
      sxy += dx * (g.y[k] - my);
    }
  }
  if (sxx <= 0.0) return null;
  const c = -sxy / sxx;
  const powers = means.map(([mx, my]) => my + c * mx);
  return { c, powers };
}

/** Mean power (W) over the first and second half (by time) of a straight's fit samples. */
export function halves(g: FitGroup, c: number, t: number[]): [number, number] {
  const idx = g.idx;
  const tMid = 0.5 * (t[idx[0]] + t[idx[idx.length - 1]]);
  let se = 0.0;
  let ne = 0;
  let sl = 0.0;
  let nl = 0;
  for (let k = 0; k < idx.length; k++) {
    const pk = g.y[k] + c * g.x[k];
    if (t[idx[k]] < tMid) {
      se += pk;
      ne += 1;
    } else {
      sl += pk;
      nl += 1;
    }
  }
  return [se / ne, sl / nl];
}
