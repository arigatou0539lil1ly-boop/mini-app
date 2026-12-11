export const fric = { green: 3.2, fair: 8, rough: 20, bunker: 40 };
export const LN = { green: 'グリーン', fair: 'フェアウェイ', rough: 'ラフ', bunker: 'バンカー', water: '池' };

let ctxCourse = null;
let greenBase = 0;

export function setCourseTerrain(c) {
  ctxCourse = c;
  greenBase = Math.hypot(c.slope.x, c.slope.z) * c.gr * .14 + .32;
}

export const dist = (x, z, o) => Math.hypot(x - o.x, z - o.z);

export function lie(x, z) {
  if (!ctxCourse) return 'fair';
  const { gc, gr, ponds, bk, fw } = ctxCourse;
  if (dist(x, z, gc) < gr) return 'green';
  if (ponds.some(p => dist(x, z, p) < p.r)) return 'water';
  if (bk.some(b => dist(x, z, b) < b.r)) return 'bunker';
  return fw.some(r => x >= r[0] && x <= r[1] && z <= r[2] && z >= r[3]) ? 'fair' : 'rough';
}

export function treeR(y) {
  if (y < 0 || y > 13.4) return 0;
  let r = y <= 3.4 ? (.95 - .4 * (y / 3.4)) : 0;
  if (y >= 2.8 && y <= 8.4) r = Math.max(r, 4.3 * (8.4 - y) / 5.6);
  if (y >= 6.0 && y <= 11.0) r = Math.max(r, 3.4 * (11.0 - y) / 5.0);
  if (y >= 9.2 && y <= 13.4) r = Math.max(r, 2.3 * (13.4 - y) / 4.2);
  return r;
}

export function treeAt(x, y, z) {
  if (!ctxCourse) return null;
  return ctxCourse.trees.find(t => Math.hypot(x - t[0], z - t[1]) < treeR(y));
}

export function baseTerrainY(x, z) {
  if (!ctxCourse) return 0;
  let y = 0;
  const hills = ctxCourse.hills || [];
  for (const hl of hills) {
    const d2 = (x - hl.x) * (x - hl.x) + (z - hl.z) * (z - hl.z);
    const r2 = hl.r * hl.r;
    if (d2 < r2 * 4) y += hl.h * Math.exp(-d2 / (2 * r2));
  }
  for (const p of ctxCourse.ponds) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r + 6) {
      const t = d < p.r ? 0 : (d - p.r) / 6;
      const sm = t * t * (3 - 2 * t);
      y = y * sm - .55 * (1 - sm);
    }
  }
  return y;
}

export function greenY(x, z) {
  const ty = baseTerrainY(x, z);
  if (!ctxCourse) return ty;
  const { gc, gr, slope } = ctxCourse;
  const dx = x - gc.x, dz = z - gc.z, d = Math.hypot(dx, dz);
  if (d >= gr + 2.2) return ty;
  const minH = ty < -.05 ? Math.max(.42, .18 - ty) : .12;
  const raw = Math.max(minH, greenBase - (slope.x * dx + slope.z * dz) * .14);
  const sm = d <= gr ? 1 : (1 - ((d - gr) / 2.2) ** 2 * (3 - 2 * ((d - gr) / 2.2)));
  return ty + raw * sm;
}

export function slopeAt(x, z) {
  const e = .6;
  return {
    gx: (greenY(x + e, z) - greenY(x - e, z)) / (2 * e),
    gz: (greenY(x, z + e) - greenY(x, z - e)) / (2 * e)
  };
}
