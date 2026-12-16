// Paints a stylised hotel room as an equirectangular panorama by casting one ray per sample
// into a box-shaped room with box furniture. No photos, so no copyright questions.
// Coordinates: metres, +X right (east), +Y up, -Z ahead (north) at yaw 0.

const PI = Math.PI;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const frac = (x) => x - Math.floor(x);
const mix = (a, b, k) => a + (b - a) * k;

/** A repeatable pseudo-random number in [0, 1) for two integers. */
export function hash(i, j) {
  let h = Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const set = (c, r, g, b) => {
  c[0] = r;
  c[1] = g;
  c[2] = b;
};
const scale = (c, k) => {
  c[0] *= k;
  c[1] *= k;
  c[2] *= k;
};

// Walls: 0 north (z = -D/2), 1 east (x = W/2), 2 south (z = D/2), 3 west (x = -W/2).
export const WALLS = { n: 0, e: 1, s: 2, w: 3 };
const WALL_LIGHT = [1, 0.9, 0.82, 0.94];
const SUN_AZ = 0.35;
const LIGHTHOUSE_AZ = -0.42;

/** The view out of a window: dusk sky, a skyline, a lighthouse and the sea. */
export function outdoor(dx, dy, dz, c) {
  const az = Math.atan2(dx, -dz);
  const hz = -0.02;
  const e = dy / Math.hypot(dx, dz);
  if (e > hz) {
    const k = clamp01((e - hz) / 0.7);
    set(c, mix(252, 70, k), mix(196, 112, k), mix(150, 188, k));
    // The sun, low over the sea.
    const ds = Math.hypot(az - SUN_AZ, (e - 0.06) * 1.6);
    if (ds < 0.035) set(c, 255, 240, 200);
    else if (ds < 0.25) {
      const g = (1 - ds / 0.25) ** 2 * 0.5;
      c[0] = mix(c[0], 255, g);
      c[1] = mix(c[1], 214, g);
      c[2] = mix(c[2], 160, g);
    }
    // The lighthouse on its point, with its light.
    const dl = Math.abs(az - LIGHTHOUSE_AZ);
    if (dl < 0.006 && e < hz + 0.09) set(c, 236, 236, 228);
    if (dl < 0.006 && frac((e - hz) * 60) < 0.35 && e < hz + 0.09) set(c, 196, 52, 48);
    const glow = Math.hypot(dl, (e - hz - 0.1) * 1.2);
    if (glow < 0.012) set(c, 255, 246, 196);
    else if (glow < 0.06) {
      const g = (1 - glow / 0.06) * 0.55;
      c[0] = mix(c[0], 255, g);
      c[1] = mix(c[1], 236, g);
      c[2] = mix(c[2], 170, g);
    }
    // A low skyline across the harbour, with some lit windows.
    if (az > -1.6 && az < -0.55) {
      const b = Math.floor(az * 90);
      const top = hz + 0.008 + hash(b, 7) * 0.035;
      if (e < top) {
        set(c, 54, 62, 84);
        if (hash(Math.floor(az * 900), Math.floor(e * 900)) > 0.9) set(c, 255, 214, 140);
      }
    }
    return;
  }
  // The sea, darker towards the viewer, with glints and the sun's path.
  const k = clamp01((hz - e) / 0.45);
  set(c, mix(118, 22, k), mix(150, 58, k), mix(170, 92, k));
  const w = hash(Math.floor(az * 260), Math.floor(Math.log(hz - e + 1e-3) * 80));
  if (Math.abs(az - SUN_AZ) < 0.03 + (hz - e) * 0.12 && w > 0.45) set(c, 255, 206, 140);
  else if (w > 0.985) scale(c, 1.6);
}

/** Wall coordinates: u from the left edge when facing the wall, and the wall's length. */
function wallUV(wall, room, x, z) {
  const [W, , D] = room.size;
  if (wall === 0) return [x + W / 2, W];
  if (wall === 1) return [z + D / 2, D];
  if (wall === 2) return [W / 2 - x, W];
  return [D / 2 - z, D];
}

/** Colour of a box face. Axis 0, 1, 2 with sign; `top` is +Y. */
function boxColor(b, axis, sign, px, py, pz, c) {
  const top = axis === 1 && sign > 0;
  const col = (top && b.top) || b.color;
  set(c, col[0], col[1], col[2]);
  let k = top ? 1 : axis === 1 ? 0.45 : axis === 0 ? 0.8 : sign > 0 ? 0.92 : 0.72;
  if (!top && axis !== 1) k *= 0.75 + 0.25 * clamp01((py - b.min[1]) / 0.25);
  if (b.stripes && !top) k *= frac(py / b.stripes) < 0.12 ? 0.82 : 1;
  if (b.glow) k = 1;
  scale(c, k);
}

/** Paints the floor at (x, z). */
function floorColor(room, x, z, c) {
  const f = room.floor;
  if (f.kind === 'wood') {
    const row = Math.floor(z / 0.18);
    const off = hash(row, 3) * 3;
    const col = Math.floor((x + off) / 1.4);
    const seam = frac(z / 0.18) < 0.05 || frac((x + off) / 1.4) < 0.008;
    const k = seam ? 0.6 : 0.82 + 0.3 * hash(row, col);
    set(c, f.color[0] * k, f.color[1] * k, f.color[2] * k);
  } else if (f.kind === 'tile') {
    const s = f.size || 0.8;
    const i = Math.floor(x / s);
    const j = Math.floor(z / s);
    const grout = frac(x / s) < 0.012 || frac(z / s) < 0.012;
    const k = grout ? 0.75 : (i + j) & 1 ? 0.94 : 1.02;
    set(c, f.color[0] * k, f.color[1] * k, f.color[2] * k);
  } else {
    const k = 0.94 + 0.12 * hash(Math.floor(x * 50), Math.floor(z * 50));
    set(c, f.color[0] * k, f.color[1] * k, f.color[2] * k);
  }
  // Rugs.
  for (const r of room.rugs || [])
    if (x > r.min[0] && x < r.max[0] && z > r.min[1] && z < r.max[1]) {
      const edge = Math.min(x - r.min[0], r.max[0] - x, z - r.min[1], r.max[1] - z) < 0.12;
      const col = edge ? r.border : r.color;
      const k = 0.95 + 0.1 * hash(Math.floor(x * 60), Math.floor(z * 60));
      set(c, col[0] * k, col[1] * k, col[2] * k);
    }
  // Soft shadows under furniture.
  let sh = 1;
  for (const b of room.boxes) {
    if (b.min[1] > 0.3 || b.max[1] - b.min[1] < 0.05 || b.glow) continue;
    const dx = Math.max(b.min[0] - x, 0, x - b.max[0]);
    const dz = Math.max(b.min[2] - z, 0, z - b.max[2]);
    const d = Math.hypot(dx, dz);
    if (d < 0.3) sh = Math.min(sh, 0.5 + (0.5 * d) / 0.3);
  }
  scale(c, sh);
}

/** Paints a wall point, its openings and pictures. Returns false to see through it. */
function wallColor(room, wall, u, v, len, dx, dy, dz, c) {
  const H = room.size[1];
  for (const o of room.openings || []) {
    if (WALLS[o.wall] !== wall || u < o.u[0] || u > o.u[1] || v < o.v[0] || v > o.v[1]) continue;
    const frame = Math.min(u - o.u[0], o.u[1] - u, v - o.v[0], o.v[1] - v) < 0.06;
    if (o.kind === 'tinted') {
      // Tinted glass that shows the sky's reflection.
      if (frame) set(c, 70, 74, 80);
      else set(c, mix(70, 150, v / H), mix(88, 170, v / H), mix(108, 190, v / H));
      return true;
    }
    if (o.kind === 'door') {
      const panel =
        Math.abs(frac((u - o.u[0]) / ((o.u[1] - o.u[0]) / 2)) - 0.5) > 0.4 ||
        Math.abs(frac((v - o.v[0]) / ((o.v[1] - o.v[0]) / 3)) - 0.5) > 0.44;
      const col = frame ? [236, 232, 222] : o.color || [120, 84, 58];
      const k = panel && !frame ? 0.85 : 1;
      set(c, col[0] * k, col[1] * k, col[2] * k);
      // Handle and room number plate.
      if (Math.hypot(u - (o.u[1] - 0.12), v - 1.0) < 0.035) set(c, 214, 182, 96);
      return true;
    }
    // Windows and glass doors: a frame, bars, then the outside.
    const n = o.bars || Math.max(1, Math.round((o.u[1] - o.u[0]) / 1.2));
    const bar =
      Math.abs(frac(((u - o.u[0]) / (o.u[1] - o.u[0])) * n + 0.5) - 0.5) * ((o.u[1] - o.u[0]) / n) <
      0.025;
    if (frame || bar) {
      const col = o.frame || [70, 74, 80];
      set(c, col[0], col[1], col[2]);
      return true;
    }
    outdoor(dx, dy, dz, c);
    // Slight reflection on the glass.
    c[0] = mix(c[0], 230, 0.06);
    c[1] = mix(c[1], 236, 0.06);
    c[2] = mix(c[2], 240, 0.06);
    return true;
  }
  for (const p of room.pictures || []) {
    if (WALLS[p.wall] !== wall || u < p.u[0] || u > p.u[1] || v < p.v[0] || v > p.v[1]) continue;
    const fu = (u - p.u[0]) / (p.u[1] - p.u[0]);
    const fv = (v - p.v[0]) / (p.v[1] - p.v[0]);
    if (
      Math.min(fu, 1 - fu) * (p.u[1] - p.u[0]) < 0.04 ||
      Math.min(fv, 1 - fv) * (p.v[1] - p.v[0]) < 0.04
    )
      set(c, 40, 36, 32);
    else {
      // An abstract harbour: sky, sea, a sun and a lighthouse.
      const [a, b] = p.colors;
      if (fv > 0.45) set(c, mix(b[0], a[0], fv), mix(b[1], a[1], fv), mix(b[2], a[2], fv));
      else set(c, 34, 74, 108);
      if (Math.hypot(fu - 0.68, (fv - 0.62) * 0.8) < 0.09) set(c, 250, 214, 120);
      if (Math.abs(fu - 0.25) < 0.025 && fv > 0.4 && fv < 0.72) set(c, 240, 240, 232);
    }
    return true;
  }
  if (room.rails?.includes('nesw'[wall])) {
    // A railing: the top rail and balusters; the rest is the view.
    if (v > 0.98 && v < 1.06) set(c, 222, 218, 208);
    else if (v < 1 && frac(u / 0.14) < 0.16) set(c, 210, 206, 196);
    else if (v < 0.05) set(c, 150, 120, 90);
    else return false;
    scale(c, WALL_LIGHT[wall]);
    return true;
  }
  const col = room.walls[wall] || room.walls[0];
  set(c, col[0], col[1], col[2]);
  if (room.wainscot && v < room.wainscot) {
    const w = room.wainscotColor;
    const k = frac(u / 0.6) < 0.02 ? 0.7 : 1;
    set(c, w[0] * k, w[1] * k, w[2] * k);
  }
  if (v < 0.1 || v > H - 0.07) set(c, 238, 236, 228);
  scale(c, WALL_LIGHT[wall]);
  // Light falloff towards the corners.
  const d = Math.min(u, len - u, v, H - v);
  scale(c, 1 - 0.22 * Math.exp(-d / 0.3));
  return true;
}

// Ray distances to the six room planes, and the slab test state, kept outside the
// functions so a sample allocates nothing.
const PLANES = new Float64Array(6);
let S0 = 0;
let S1 = 0;
let SA = 0;
let SS = 0;

/** Clips the ray against one axis of a box. False when it misses. */
function slab(axis, o, d, lo, hi) {
  if (d === 0) return o >= lo && o <= hi;
  let a = (lo - o) / d;
  let z = (hi - o) / d;
  let s = -1;
  if (a > z) {
    const q = a;
    a = z;
    z = q;
    s = 1;
  }
  if (a > S0) {
    S0 = a;
    SA = axis;
    SS = s;
  }
  if (z < S1) S1 = z;
  return true;
}

/** Colour seen along a direction from the room's eye point. */
export function shade(room, dx, dy, dz, c) {
  const [W, H, D] = room.size;
  const [ex, ey, ez] = room.eye;
  let t = Infinity;
  let hit = -1;
  // Walls, floor and ceiling.
  const planes = PLANES;
  planes[0] = dz < 0 ? (-D / 2 - ez) / dz : Infinity;
  planes[1] = dx > 0 ? (W / 2 - ex) / dx : Infinity;
  planes[2] = dz > 0 ? (D / 2 - ez) / dz : Infinity;
  planes[3] = dx < 0 ? (-W / 2 - ex) / dx : Infinity;
  planes[4] = dy < 0 ? -ey / dy : Infinity;
  planes[5] = dy > 0 ? (H - ey) / dy : Infinity;
  for (let i = 0; i < 6; i++)
    if (planes[i] < t) {
      t = planes[i];
      hit = i;
    }
  // Furniture: slab test against each box.
  let box = null;
  let axis = 0;
  let sign = 0;
  for (const b of room.boxes) {
    S0 = -Infinity;
    S1 = Infinity;
    if (
      slab(0, ex, dx, b.min[0], b.max[0]) &&
      slab(1, ey, dy, b.min[1], b.max[1]) &&
      slab(2, ez, dz, b.min[2], b.max[2]) &&
      S0 <= S1 &&
      S0 > 0 &&
      S0 < t
    ) {
      t = S0;
      box = b;
      axis = SA;
      sign = SS;
    }
  }
  const px = ex + dx * t;
  const py = ey + dy * t;
  const pz = ez + dz * t;
  if (box) return boxColor(box, axis, sign, px, py, pz, c);
  if (hit === 4) {
    if (room.open && (Math.abs(px) > W / 2 || Math.abs(pz) > D / 2)) return outdoor(dx, dy, dz, c);
    floorColor(room, px, pz, c);
    const d = Math.min(W / 2 - Math.abs(px), D / 2 - Math.abs(pz));
    return scale(c, (room.open ? 1 : 1 - 0.25 * Math.exp(-d / 0.35)) * 0.92);
  }
  if (hit === 5) {
    if (room.open || !Number.isFinite(t)) return outdoor(dx, dy, dz, c);
    const col = room.ceiling;
    set(c, col[0], col[1], col[2]);
    const s = room.lights || 2;
    const r = Math.hypot(frac(px / s + 0.5) - 0.5, frac(pz / s + 0.5) - 0.5) * s;
    if (r < 0.09) return set(c, 255, 250, 236);
    scale(c, 0.9 + 0.18 * Math.exp((-r * r) / 0.4));
    const d = Math.min(W / 2 - Math.abs(px), D / 2 - Math.abs(pz));
    return scale(c, 1 - 0.2 * Math.exp(-d / 0.35));
  }
  if (hit < 0) return outdoor(dx, dy, dz, c);
  if (room.open && py > H) return outdoor(dx, dy, dz, c);
  const [u, len] = wallUV(hit, room, px, pz);
  if (!wallColor(room, hit, u, py, len, dx, dy, dz, c)) outdoor(dx, dy, dz, c);
}

/**
 * Paints rows [y0, y1) of a w × h equirect into `out` (RGB bytes), with 2 × 2 samples per
 * pixel. Column 0 is yaw -180°, the centre column yaw 0.
 */
export function paintRows(room, w, h, y0, y1, out) {
  const c = [0, 0, 0];
  const S = 2;
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < S; sy++)
        for (let sx = 0; sx < S; sx++) {
          const yaw = ((x + (sx + 0.5) / S) / w - 0.5) * 2 * PI;
          const pitch = (0.5 - (y + (sy + 0.5) / S) / h) * PI;
          const cp = Math.cos(pitch);
          shade(room, cp * Math.sin(yaw), Math.sin(pitch), -cp * Math.cos(yaw), c);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      const o = ((y - y0) * w + x) * 3;
      out[o] = Math.min(255, r / (S * S));
      out[o + 1] = Math.min(255, g / (S * S));
      out[o + 2] = Math.min(255, b / (S * S));
    }
}
