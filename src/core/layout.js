import { R, DEG, UPD, clamp, lerp, smooth, fbm, noise3, dirOf, uvToLocal, wrapU } from './math.js';

// === Gezegenin yerleşimi ===
// Seyhan u ekseni boyunca akar: baraj gölü (u≈-122) → şehir → Çukurova → lagün (u≈140).
// v>0 doğu yakası ve üstte Toroslar, v<0 tarihi batı yakası ve altta Çukurova bahçeleri.

export const riverV = (u) =>
  4.2 * Math.sin((u * 2.5 + 20) * DEG) - 24 * smooth(98, 138, u) + 3 * smooth(-88, -108, u);
export const riverHalf = (u) => 3.7 + 0.35 * Math.sin(u * 5.1 * DEG) + 2.2 * smooth(96, 130, u);

export const LAKE = { u: -124, v: 3, r: 17, level: 0.55 };
export const LAGOON = { u: 143, v: -30, r: 13 };
export const RIVER_LEVEL = -0.55;
export const RAIL_V = 42, RAIL_H = 0.42;
export const VARDA_U = 178;
export const DAM_U = -101;
export const PARK_U = -52.56; // Merkez Park'ın orta sütunu

// Kapıkaya Kanyonu: doğu-batı uzanan kaya sırtını kuzey-güney kesen yarık (yerel x, z)
export const KAPI = { u: 164, v: 21.5 };
export const kapiC = (z) => 0.8 * Math.sin(z * 0.62 + 0.5);
export const kapiRidge = (x, z) => 5.4 * smooth(8.8, 5.6, Math.abs(x)) * smooth(4.5, 3.3, z + 0.5 * noise3(x * 0.5, 3, 1)) * smooth(-7.4, -3.2, z) * (0.86 + 0.34 * noise3(x * 0.33, z * 0.33, 7) + 0.1 * noise3(x * 1.3, z * 1.3, 2));

// --- Izgara: nehre paralel sıralar, dik sütunlar ---
export const COLS = Array.from({ length: 19 }, (_, i) => -86 + i * 9.5556);
export const ROW = [8.2, 14.8, 21.2, 27.6, 34.2, 40.2];
export const rowV = (u, side, j) => riverV(u) * (1 - j / 5) + side * ROW[j];
export const GRID_END = COLS[18];

/** Düzlenmiş zeminler: yapılar kürede eğrilmesin diye */
export const PADS = [
  { id: 'camii', u: -23.9, v: rowV(-23.9, -1, 1), r: 7.4, b: 1.1, y: 0.1 },
  { id: 'saat', u: 13.2, v: rowV(13.2, -1, 1), r: 1.3, b: 1.2, y: 0.03 },
  { id: 'ulucami', u: 23.2, v: rowV(23.2, -1, 1), r: 4.1, b: 1.8, y: 0.05 },
  { id: 'gar', u: 38.2, v: 37.2, r: 4.4, b: 1.0, y: 0.08 },
  { id: 'stad', u: 57.3, v: 28.2, r: 5.4, b: 1.2, y: 0.08 },
  { id: 'lezzet', u: 9.6, v: rowV(9.6, 1, 1), r: 5.6, b: 1.8, y: 0.08 },
];
export const padOf = (id) => PADS.find((p) => p.id === id);
for (const p of PADS) p.d = dirOf(p.u, p.v);

export const CASTLE = { u: 146, v: 14, h: 5.6, r: 8 };
export const ANAVARZA = { u: -158, v: -14, h: 4.6 };
const damD = dirOf(-109.2, riverV(DAM_U));
const castleD = dirOf(CASTLE.u, CASTLE.v), lakeD = dirOf(LAKE.u, LAKE.v), lagoonD = dirOf(LAGOON.u, LAGOON.v);

const angDist = (a, b) => Math.acos(clamp(a.dot(b), -1, 1)) * R;

export function lakeDist(d) {
  return Math.min(angDist(d, damD) - 6.2, angDist(d, lakeD) - LAKE.r - 4.5 * noise3(d.x * 5 + 3, d.y * 5, d.z * 5) - 2 * noise3(d.x * 13, d.y * 13, d.z * 13));
}
export function lagoonDist(d) {
  return angDist(d, lagoonD) - LAGOON.r - 4 * noise3(d.x * 6 + 9, d.y * 6, d.z * 6);
}
export function riverDist(u, v) {
  if (u < DAM_U || u > 141) return 99;
  const s = (riverV(u + 0.5) - riverV(u - 0.5)); // eğimi hesaba kat
  return (Math.abs(v - riverV(u)) * UPD) / Math.sqrt(1 + s * s) - riverHalf(u);
}
/** 1 = şehir içi düz zemin, 0 = kırsal */
export function cityMask(u, v) {
  return smooth(94, 87, Math.abs(u)) * smooth(45.5, 41, Math.abs(v));
}
export function mountainMask(d, u, v) {
  const back = smooth(95, 125, Math.abs(u));
  const lim = lerp(52, 37, back) + 7 * noise3(d.x * 4, d.y * 4, d.z * 4);
  return smooth(lim, lim + 17, v);
}

/** Zemin yüksekliği (yarıçap üstüne) */
export function height(d, u, v) {
  const city = cityMask(u, v);
  const rural = 1 - city;
  let h = 0;
  if (rural > 0) {
    h += rural * (0.55 + 1.5 * fbm(d.x * 5, d.y * 5, d.z * 5, 3)) * smooth(-88, -60, v);
    const m = mountainMask(d, u, v);
    if (m > 0) {
      let r = 0, a = 1, f = 3.6;
      for (let i = 0; i < 5; i++) {
        const q = noise3(d.x * f + 7, d.y * f, d.z * f + i * 3), n = 1.12 - Math.sqrt(q * q + 0.016) * 1.9;
        r += a * n * n * (i ? clamp(r * 0.9) : 1);
        a *= 0.44; f *= 2.05;
      }
      h += m * (0.8 + r * 5.2);
    }
    // Yılan Kalesi tepesi
    const cd = angDist(d, castleD);
    if (cd < CASTLE.r * 1.4) {
      const k = smooth(CASTLE.r * 1.2, 1.6, cd);
      h = lerp(h, CASTLE.h + 0.5 * noise3(d.x * 30, d.y * 30, d.z * 30) * smooth(1.5, 4, cd), k * (0.86 + 0.14 * k));
    }
    // Anavarza kaya sırtı
    if (Math.abs(wrapU(u - ANAVARZA.u)) < 25 && Math.abs(v - ANAVARZA.v) < 25) {
      const [x, z] = uvToLocal(ANAVARZA.u, ANAVARZA.v, u, v);
      const rx = x * 0.93 + z * 0.36, rz = -x * 0.36 + z * 0.93;
      const e = Math.hypot(rx / 11, (rz + 5) / 2.6);
      h += ANAVARZA.h * smooth(1.15, 0.45, e) * (0.85 + 0.6 * noise3(d.x * 16, d.y * 16, d.z * 16));
    }
  }
  // Kapıkaya sırtı ve yarığı
  if (Math.abs(wrapU(u - KAPI.u)) < 16 && Math.abs(v - KAPI.v) < 13.5) {
    const [x, z] = uvToLocal(KAPI.u, KAPI.v, u, v), foot = smooth(11.5, 8.8, Math.abs(x)) * smooth(10.5, 7.8, Math.abs(z));
    h = lerp(h, 0.3, foot) + kapiRidge(x, z) * smooth(1.2, 2.2, Math.abs(x - kapiC(z)));
  }
  // Demiryolu koridoru ve Varda kanyonu
  const rd = Math.abs(v - RAIL_V) * UPD;
  h = lerp(h, RAIL_H - 0.14, lerp(smooth(4.2, 1.1, rd), smooth(1.5, 0.75, rd), city));
  const vx = wrapU(u - VARDA_U) * UPD * Math.cos(v * DEG) + 1.5 * noise3(v * 0.09, 4.2, 1.1);
  const cw = smooth(10.5, 2.2, Math.abs(vx)) * smooth(24, 34, v) * smooth(66, 54, v);
  if (cw > 0) h -= cw * (8.6 + h * 0.6 + 0.7 * noise3(d.x * 22, d.y * 22, d.z * 22));

  // Düz zeminler
  for (const p of PADS) {
    const c = d.dot(p.d);
    if (c < 0.95) continue;
    const a = Math.acos(clamp(c, -1, 1)) * R;
    if (a < p.r + p.b) h = lerp(h, (R + p.y) / c - R, smooth(p.r + p.b, p.r, a));
  }
  // Sular
  const ld = u < -80 ? lakeDist(d) : u > 160 ? lakeDist(d) : 99;
  if (ld < 7) {
    h = Math.max(h, 0) + 0.95 * smooth(7, 2, ld);
    h = lerp(h, LAKE.level - 1.3, smooth(1.0, -2.2, ld));
  }
  const gd = u > 95 ? lagoonDist(d) : 99;
  if (gd < 5) h = lerp(h, lerp(0.05, -1.5, smooth(1.2, -2.2, gd)), smooth(5, 1.2, gd));
  const r = riverDist(u, v);
  if (r < 5 && ld > 0.5) {
    const flat = smooth(5, 1.2, r) * rural;
    h = lerp(h, 0, flat);
    h = lerp(h, -1.5, smooth(0.22, -0.75, r));
  }
  return h;
}
export const heightUV = (u, v) => height(dirOf(u, v), u, v);

/** Su yüzeyi: null = su yok */
export function waterLevel(d, u, v) {
  if ((u < DAM_U - 0.2 || u > 160) && lakeDist(d) < 2.5) return LAKE.level;
  if (u > 95 && lagoonDist(d) < 3) return RIVER_LEVEL;
  if (riverDist(u, v) < 1) return RIVER_LEVEL;
  return null;
}

// --- Özel alanlar: sütun/sıra blokları (yan, sütun aralığı, sıra aralığı) ---
export const SPECIAL = [
  { id: 'camii', side: -1, c: [5, 7], r: [0, 1], kind: 'park' },
  { id: 'mpark', side: -1, c: [2, 4], r: [0, 1], kind: 'park' },
  { id: 'carsi', side: -1, c: [10, 12], r: [0, 1], kind: 'eski' },
  { id: 'lezzet', side: 1, c: [9, 10], r: [0, 1], kind: 'meydan' },
  { id: 'gar', side: 1, c: [12, 13], r: [3, 4], kind: 'gar' },
  { id: 'stad', side: 1, c: [14, 15], r: [2, 3], kind: 'stad' },
  { id: 'ataturk', side: -1, c: [8, 9], r: [3, 3], kind: 'park' },
  { id: 'park2', side: 1, c: [4, 5], r: [1, 1], kind: 'park' },
];
export function specialOf(side, c, r) {
  return SPECIAL.find((s) => s.side === side && c >= s.c[0] && c <= s.c[1] && r >= s.r[0] && r <= s.r[1]);
}
/** Bir yol parçası özel alanın içinden geçiyorsa çizilmez */
export function rowOpen(u, side, j) {
  const c = Math.floor((u - COLS[0]) / 9.5556); if (c < 0 || c > 17 || j < 1 || j > 4) return true;
  const a = specialOf(side, c, j - 1); return !(a && a === specialOf(side, c, j));
}
export function colOpen(c, side, r) {
  if (c < 1 || c > 17) return true;
  const a = specialOf(side, c - 1, r); return !(a && a === specialOf(side, c, r));
}
export const cellPoint = (side, c, r, s, t) => {
  // s: sütun boyunca 0..1, t: sıra boyunca 0..1 (nehirden dışa)
  const u = lerp(COLS[c], COLS[c + 1], s);
  return [u, lerp(rowV(u, side, r), rowV(u, side, r + 1), t)];
};

// Köprüler (u konumu)
export const BRIDGES = { tas: 0, demir: COLS[13], girne: COLS[5], asma: COLS[16], regulator: COLS[2] };
