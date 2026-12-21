import * as THREE from 'three';

export const R = 50; // gezegen yarıçapı
export const DEG = Math.PI / 180;
export const UPD = R * DEG; // 1 derecenin birim karşılığı

export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.chance = (p) => f() < p;
  return f;
}

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// --- Değer gürültüsü (3B) ---
const P = new Uint8Array(512);
{
  const r = rng(1071);
  const base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [base[i], base[j]] = [base[j], base[i]];
  }
  for (let i = 0; i < 512; i++) P[i] = base[i & 255];
}
const g3 = (h, x, y, z) => {
  h &= 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
};
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
/** Perlin gürültüsü, yaklaşık -1..1. `per` verilirse o periyotla döşenir. */
export function noise3(x, y, z, per = 256) {
  let X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  x -= X; y -= Y; z -= Z;
  const w = (n) => (((n % per) + per) % per) & 255;
  const X1 = w(X + 1), Y1 = w(Y + 1), Z1 = w(Z + 1);
  X = w(X); Y = w(Y); Z = w(Z);
  const u = fade(x), v = fade(y), t = fade(z);
  const H = (a, b, c) => P[P[P[a] + b] + c];
  return lerp(
    lerp(lerp(g3(H(X, Y, Z), x, y, z), g3(H(X1, Y, Z), x - 1, y, z), u),
      lerp(g3(H(X, Y1, Z), x, y - 1, z), g3(H(X1, Y1, Z), x - 1, y - 1, z), u), v),
    lerp(lerp(g3(H(X, Y, Z1), x, y, z - 1), g3(H(X1, Y, Z1), x - 1, y, z - 1), u),
      lerp(g3(H(X, Y1, Z1), x, y - 1, z - 1), g3(H(X1, Y1, Z1), x - 1, y - 1, z - 1), u), v), t);
}
export function fbm(x, y, z, oct = 4) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += a * noise3(x, y, z);
    x = x * 2.03 + 17.1; y = y * 2.03 + 3.7; z = z * 2.03 + 9.2; a *= 0.5;
  }
  return s;
}

// --- Küre koordinatları: u boylam (nehir boyunca), v enlem ---
export function dirOf(u, v, out = new THREE.Vector3()) {
  const cu = u * DEG, cv = v * DEG, c = Math.cos(cv);
  return out.set(c * Math.sin(cu), Math.sin(cv), c * Math.cos(cu));
}
export const uvOf = (d) => [Math.atan2(d.x, d.z) / DEG, Math.asin(clamp(d.y, -1, 1)) / DEG];
export const wrapU = (u) => ((((u + 180) % 360) + 360) % 360) - 180;

const _e = new THREE.Vector3(), _u = new THREE.Vector3(), _s = new THREE.Vector3();
const _rot = new THREE.Matrix4(), _scl = new THREE.Matrix4();
/** Yerel eksenler: +X doğu, +Y yukarı, +Z güney. heading radyan, saat yönü tersine. */
export function frameAt(u, v, h = 0, heading = 0, out = new THREE.Matrix4()) {
  dirOf(u, v, _u);
  _e.set(Math.cos(u * DEG), 0, -Math.sin(u * DEG));
  _s.crossVectors(_e, _u);
  out.makeBasis(_e, _u, _s);
  out.setPosition(_u.x * (R + h), _u.y * (R + h), _u.z * (R + h));
  if (heading) out.multiply(_rot.makeRotationY(heading));
  return out;
}
export function placed(u, v, h, heading, sx = 1, sy = sx, sz = sx) {
  return frameAt(u, v, h, heading).multiply(_scl.makeScale(sx, sy, sz));
}
/** (u,v) merkezli yerel teğet noktasının (x doğu, z güney, birim) küresel uv'si */
export function localToUV(u0, v0, x, z, heading = 0) {
  const m = frameAt(u0, v0, 0, heading);
  const l = Math.hypot(x, z);
  if (l < 1e-6) return [u0, v0];
  const th = l / R, s = Math.sin(th) / l;
  const d = new THREE.Vector3(x * s, Math.cos(th), z * s).transformDirection(m);
  return uvOf(d);
}
/** uv'nin (u0,v0) yerel çerçevesindeki x,z konumu */
export function uvToLocal(u0, v0, u, v) {
  const m = frameAt(u0, v0).invert();
  const d = dirOf(u, v).transformDirection(m);
  const th = Math.acos(clamp(d.y, -1, 1)), l = Math.hypot(d.x, d.z) || 1;
  return [(d.x / l) * th * R, (d.z / l) * th * R];
}
