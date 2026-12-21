import * as THREE from 'three';
import { R, DEG, UPD, rng, lerp, clamp, smooth, frameAt, placed, localToUV } from '../core/math.js';
import { COLS, riverV, riverHalf, rowV, padOf, heightUV, RAIL_V, RAIL_H, VARDA_U, CASTLE, ANAVARZA, BRIDGES, DAM_U, LAKE, specialOf } from '../core/layout.js';
import { Builder, archPath, rectShape, arcadeShape, bendGeometry } from '../core/builder.js';
import { mat } from '../core/materials.js';
import { raise } from './city.js';
import { GREENS, CITRUS, DARKS } from './trees.js';
import { buildFood } from './food.js';
import { buildExtras } from './ekler.js';

const TAU = Math.PI * 2;
const LEAD = '#85898a', CREAM = '#d9c8aa', WARM = '#cdb58c', STONE = '#b39c78', DARKSTONE = '#94825f';

// --- Ortak mimari parçalar ---
function archWindow(b, x, y, z, w, h, ry, frame = '#efe6d2', kind = 'marble') {
  const s = new THREE.Shape(), r = w / 2; archPath(s, 0, w, 0, h - r, 0.25, 8);
  b.push(x, y, z, ry);
  b.add('glass', '#1b2a33', new THREE.ShapeGeometry(s, 8), 0, 0, 0.008);
  const o = new THREE.Shape(); archPath(o, 0, w + 0.05, -0.03, h - r, 0.25, 8); o.holes.push(archPath(new THREE.Path(), 0, w, 0, h - r, 0.25, 8));
  b.add(kind, frame, new THREE.ExtrudeGeometry(o, { depth: 0.022, bevelEnabled: false }), 0, 0, 0);
  b.pop();
}
const finial = (b, x, y, z, s = 1) => { b.lathe('gold', '#d9a83a', [[0, 0], [0.03 * s, 0.02 * s], [0.012 * s, 0.07 * s], [0.035 * s, 0.12 * s], [0.01 * s, 0.17 * s], [0.022 * s, 0.21 * s], [0.004 * s, 0.25 * s], [0, 0.34 * s]], x, y, z, 10); b.add('gold', '#d9a83a', new THREE.TorusGeometry(0.035 * s, 0.008 * s, 5, 14, 4.6), x, y + 0.36 * s, z, 0, 0, 2.4); };
function domed(b, r, x, y, z, { drum = 0, win = 0, sy = 0.86, seg = 36, tip = 1 } = {}) {
  if (drum) {
    b.cyl('marble', CREAM, r * 1.03, r * 1.05, drum, x, y, z, seg); b.cyl('marble', '#e8dcc4', r * 1.08, r * 1.05, 0.05, x, y + drum - 0.03, z, seg);
    for (let i = 0; i < win; i++) { const a = ((i + 0.5) / win) * TAU; archWindow(b, x + Math.sin(a) * r * 1.045, y + drum * 0.14, z + Math.cos(a) * r * 1.045, ((TAU * r) / win) * 0.45, drum * 0.7, a); const c = (i / win) * TAU; b.box('marble', '#e4d8bf', 0.05, drum * 0.92, 0.07, x + Math.sin(c) * r * 1.07, y, z + Math.cos(c) * r * 1.07, c); }
  }
  b.dome('lead', LEAD, r, x, y + drum, z, sy, seg); if (tip) finial(b, x, y + drum + r * sy - 0.01, z, tip);
}
function minaret(b, x, z, h, n, r = 0.2) {
  b.box('marble', CREAM, r * 3.6, 1.5, r * 3.6, x, 0, z);
  b.lathe('marble', CREAM, [[r * 2.0, 1.5], [r * 1.6, 1.75], [r * 1.25, 2.0], [r * 1.04, 2.2]], x, 0, z, 16);
  const flute = (y0, y1, r0, r1) => { b.cyl('marble', CREAM, r1, r0, y1 - y0, x, y0, z, 16); for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; b.cyl('marble', '#e6dac2', 0.013, 0.015, y1 - y0, x + Math.cos(a) * (r0 + r1) * 0.5, y0, z + Math.sin(a) * (r0 + r1) * 0.5, 5, true); } };
  let y = 2.1; const step = (h - 2.1) / (n + 0.55); let rr = r;
  for (let i = 0; i < n; i++) {
    const y1 = y + step * (i ? 0.92 : 1.08); flute(y, y1, rr, rr * 0.95);
    b.lathe('marble', '#e9dec9', [[rr * 0.96, y1 - 0.34], [rr * 1.12, y1 - 0.25], [rr * 1.18, y1 - 0.24], [rr * 1.4, y1 - 0.14], [rr * 1.46, y1 - 0.13], [rr * 1.78, y1 - 0.02], [rr * 1.8, y1], [0.02, y1]], x, 0, z, 24);
    b.cyl('marble', '#efe5d1', rr * 1.76, rr * 1.76, 0.13, x, y1, z, 24, true); b.cyl('glow', '#ffcf8a', rr * 1.3, rr * 1.3, 0.012, x, y1 + 0.004, z, 24);
    y = y1; rr *= 0.92;
  }
  flute(y, h, rr, rr * 0.95); b.lathe('marble', '#e9dec9', [[rr, h - 0.06], [rr * 1.22, h], [rr * 1.22, h + 0.03], [0, h + 0.03]], x, 0, z, 20);
  b.add('lead', '#62686b', new THREE.ConeGeometry(rr * 1.2, 1.5, 20), x, h + 0.77, z); finial(b, x, h + 1.48, z, 0.8);
}
/** Sütunlu revak: x boyunca n göz, küçük kubbeli */
function arcade(b, n, bay, h, depth, { domes = true, color = CREAM } = {}) {
  const L = n * bay, ar = Array.from({ length: n }, (_, i) => ({ x: (i + 0.5) * bay - L / 2, w: bay * 0.8, s: h * 0.52 }));
  b.extrude('marble', color, arcadeShape(-L / 2, L / 2, 0, h, ar, 0.22), 0.07, 0, 0, depth / 2);
  b.box('marble', '#e9dec8', L + 0.06, 0.05, depth + 0.08, 0, h, 0);
  for (let i = 0; i <= n; i++) b.cyl('marble', '#efe9dc', 0.035, 0.04, h * 0.52, i * bay - L / 2, 0, depth / 2, 10);
  if (domes) for (const a of ar) { b.cyl('marble', '#e3d7bf', bay * 0.4, bay * 0.42, 0.07, a.x, h + 0.04, 0, 16); b.dome('lead', LEAD, bay * 0.4, a.x, h + 0.1, 0, 0.75, 18); finial(b, a.x, h + 0.1 + bay * 0.3, 0, 0.35); }
}

// === Sabancı Merkez Camii ===
function merkezCamii() {
  const b = new Builder(), H = 1.75, hx = 3.35, C2 = '#d9c8aa', TR = '#e6d9c0';
  b.box('marble', '#c0b49e', 14.8, 0.5, 8.6, 0, -0.38, 0); b.box('marble', '#cdc2ac', 14.4, 0.07, 8.2, 0, 0.12, 0); b.push(0, 0.18, 0);
  // basamaklı kütle: fotoğraftaki gibi yukarı doğru daralan omuzlar
  b.at(hx, 0, 0, 0, () => {
    b.box('marble', C2, 6.5, H, 6.5); b.box('marble', TR, 6.62, 0.06, 6.62, 0, H, 0); b.box('marble', TR, 6.56, 0.035, 6.56, 0, H * 0.52, 0);
    b.box('marble', C2, 5.6, 0.62, 5.6, 0, H, 0); b.box('marble', TR, 5.68, 0.05, 5.68, 0, H + 0.62, 0); b.box('marble', C2, 4.5, 0.66, 4.5, 0, H + 0.6, 0); b.box('marble', TR, 4.58, 0.05, 4.58, 0, H + 1.26, 0); b.box('marble', C2, 3.9, 0.95, 3.9, 0, H + 1.2, 0);
    for (let s = 0; s < 4; s++) b.at(0, 0, 0, (s * Math.PI) / 2, () => {
      for (let i = 0; i < 9; i++) { const x = (i - 4) * 0.66; if (i !== 4) archWindow(b, x, 0.22, 3.253, 0.2, 0.5, 0, TR); archWindow(b, x, 1.05, 3.253, 0.2, 0.46, 0, TR); if (i < 8) b.box('marble', '#cdbc9d', 0.07, H, 0.06, x + 0.33, 0, 3.26); }
      for (let i = 0; i < 11; i++) archWindow(b, (i - 5) * 0.44, H + 0.14, 2.803, 0.14, 0.36, 0, TR);
      // kademeli yarım kubbeler: büyük (üst), iki orta (alt), köşe küçükleri
      b.cyl('marble', C2, 1.16, 1.2, 0.36, 0, H + 0.62, 1.92, 32); for (let i = 0; i < 9; i++) { const a = ((i - 4) / 9) * Math.PI * 0.92; archWindow(b, Math.sin(a) * 1.185, H + 0.67, 1.92 + Math.cos(a) * 1.185, 0.13, 0.25, a, TR); } b.cyl('marble', TR, 1.21, 1.19, 0.035, 0, H + 0.97, 1.92, 32); b.dome('lead', LEAD, 1.15, 0, H + 1.0, 1.92, 0.62, 32);
      for (const k of [-1, 1]) { b.cyl('marble', C2, 0.62, 0.64, 0.24, k * 1.72, H + 0.62, 2.12, 24); b.dome('lead', LEAD, 0.62, k * 1.72, H + 0.86, 2.12, 0.66, 24); b.box('marble', C2, 0.42, 1.55, 0.95, k * 1.16, H + 0.6, 2.05); b.add('lead', LEAD, new THREE.BoxGeometry(0.44, 0.04, 1.02), k * 1.16, H + 2.13, 2.0, 0.36, 0, 0); for (let i = 0; i < 3; i++) { b.box('marble', C2, 0.5, 0.42 - i * 0.12, 0.34, k * 0.62 * (i + 1.2) * 1.05, H, 2.95 - i * 0.02); } }
      // yüksek kemer alınlığı ve pencereleri
      const T = new THREE.Shape(); archPath(T, 0, 2.5, 0, 0.35, 0.05, 24); b.add('marble', '#dccbad', new THREE.ExtrudeGeometry(T, { depth: 0.12, bevelEnabled: false }), 0, H + 1.22, 1.93); const O = new THREE.Shape(); archPath(O, 0, 2.86, 0, 0.35, 0.05, 24); O.holes.push(archPath(new THREE.Path(), 0, 2.5, 0.001, 0.35, 0.05, 24)); b.add('marble', TR, new THREE.ExtrudeGeometry(O, { depth: 0.24, bevelEnabled: false }), 0, H + 1.22, 1.93);
      for (const [n, y, h] of [[7, 0.2, 0.34], [5, 0.62, 0.34], [3, 1.03, 0.28]]) for (let i = 0; i < n; i++) archWindow(b, (i - (n - 1) / 2) * 0.3, H + 1.22 + y, 2.055, 0.13, h, 0, TR);
      // sekizgen ağırlık kuleleri: ince, küçük soğan külahlı
      b.cyl('marble', C2, 0.24, 0.27, 2.35, 1.86, H + 0.6, 1.86, 8); b.cyl('marble', TR, 0.28, 0.25, 0.05, 1.86, H + 2.95, 1.86, 8); b.cyl('marble', C2, 0.19, 0.19, 0.24, 1.86, H + 2.98, 1.86, 8); b.lathe('lead', '#6d7274', [[0.23, 0], [0.24, 0.06], [0.2, 0.17], [0.09, 0.28], [0.03, 0.36], [0, 0.4]], 1.86, H + 3.2, 1.86, 16); finial(b, 1.86, H + 3.56, 1.86, 0.4);
      domed(b, 0.42, 2.72, H + 0.02, 2.72, { drum: 0.24, win: 8, seg: 22, tip: 0.5, sy: 0.72 });
    });
    b.cyl('marble', C2, 1.95, 1.95, 0.3, 0, H + 2.1, 0, 48); domed(b, 1.9, 0, H + 2.36, 0, { drum: 0.46, win: 32, sy: 0.7, seg: 64, tip: 2.1 });
    for (const k of [-1, 1]) b.at(0, 0, k * 3.6, k > 0 ? 0 : Math.PI, () => arcade(b, 9, 0.66, 0.92, 0.56));
  });
  b.at(-3.35, 0, 0, 0, () => {
    b.box('marble', '#cfc5b0', 5.2, 0.03, 5.2);
    for (let s = 0; s < 4; s++) b.at(0, 0, 0, (s * Math.PI) / 2, () => {
      b.box('marble', C2, 6.5, 1.12, 0.12, 0, 0, 3.2); b.box('marble', TR, 6.58, 0.05, 0.18, 0, 1.12, 3.2); b.at(0, 0, 2.86, Math.PI, () => arcade(b, 7, 0.8, 1.02, 0.62)); for (let i = 0; i < 9; i++) if (i !== 4) archWindow(b, (i - 4) * 0.66, 0.26, 3.263, 0.19, 0.5, 0, TR);
      if (s !== 1) { const p = new THREE.Shape(); p.moveTo(-0.55, 0); p.lineTo(0.55, 0); p.lineTo(0.55, 1.62); p.lineTo(-0.55, 1.62); p.closePath(); p.holes.push(archPath(new THREE.Path(), 0, 0.5, 0.02, 0.72, 0.5, 14)); b.extrude('marble', C2, p, 0.38, 0, 0, 3.3); b.box('marble', TR, 1.2, 0.07, 0.48, 0, 1.62, 3.3); b.box('wood', '#4c2c17', 0.46, 0.95, 0.03, 0, 0.02, 3.24); b.box('gold', '#a88238', 0.62, 0.08, 0.01, 0, 1.36, 3.495); for (let i = 0; i < 4; i++) b.box('marble', '#c5b9a2', 1.4 + i * 0.14, 0.045, 0.28, 0, -0.045 - i * 0.045, 3.48 + i * 0.11); }
    });
    b.cyl('marble', '#ddd1ba', 0.5, 0.54, 0.2, 0, 0, 0, 12); b.cyl('glaze', '#32585a', 0.43, 0.43, 0.02, 0, 0.19, 0, 24); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; b.cyl('marble', '#e3dac6', 0.026, 0.03, 0.62, Math.cos(a) * 0.64, 0, Math.sin(a) * 0.64, 8); } b.cyl('marble', C2, 0.76, 0.73, 0.1, 0, 0.62, 0, 8); b.dome('lead', LEAD, 0.64, 0, 0.71, 0, 0.55, 24); finial(b, 0, 1.05, 0, 0.5);
  });
  for (const x of [0.02, 6.72]) for (const z of [-3.42, 3.42]) minaret(b, x, z, 11.6, 3, 0.165); for (const z of [-3.42, 3.42]) minaret(b, -6.72, z, 8.8, 2, 0.15);
  b.pop(); return b.build();
}

// === Köprüler (yerel X köprü boyunca) ===
function bridgeSolid(b, kind, color, L, top, arches, y0, depth, holes = []) {
  const s = new THREE.Shape(); s.moveTo(-L / 2, y0);
  for (const a of arches) {
    const r = a.w / 2, k = a.k ?? 1; s.lineTo(a.x - r, y0); s.lineTo(a.x - r, a.s);
    for (let i = 1; i < 18; i++) { const t = Math.PI * (1 - i / 18); s.lineTo(a.x + r * Math.cos(t), a.s + r * Math.sin(t) * k); }
    s.lineTo(a.x + r, a.s); s.lineTo(a.x + r, y0);
  }
  s.lineTo(L / 2, y0); for (let i = 0; i <= 48; i++) { const x = L / 2 - (i / 48) * L; s.lineTo(x, top(x)); } s.closePath();
  holes.forEach((h) => s.holes.push(archPath(new THREE.Path(), h.x, h.w, h.y0, h.s, 0, 6)));
  b.extrude(kind, color, s, depth); return s;
}
export const tasTop = (x) => 0.4 + 0.08 * (1 - Math.min(1, (x / 5) ** 2)) - 0.38 * smooth(4.8, 6.4, Math.abs(x));
function taskopru() {
  const b = new Builder(), L = 13, arches = [], holes = [], n = 9, pier = 0.3, col = '#c3b192'; const ws = Array.from({ length: n }, (_, i) => 0.74 + 0.36 * [0.1, 0.5, 0.8, 0.95, 1, 0.75, 0.9, 0.5, 0.15][i]); let x = -(ws.reduce((a, c) => a + c, 0) + pier * (n - 1)) / 2;
  ws.forEach((w, i) => { const cx = x + w / 2; arches.push({ x: cx, w, s: tasTop(cx) - 0.2 - w * 0.43, k: 0.86 }); if (i < n - 1) holes.push({ x: x + w + pier / 2, w: 0.12, y0: -0.5, s: -0.22 }); x += w + pier; });
  bridgeSolid(b, 'ashlar', col, L, tasTop, arches, -1.7, 1.3, holes);
  for (const a of arches) for (const k of [-1, 1]) { const o = new THREE.Shape(); o.absellipse(0, 0, a.w / 2 + 0.05, a.w * 0.43 + 0.05, 0, Math.PI, false); o.absellipse(0, 0, a.w / 2, a.w * 0.43, Math.PI, 0, true); b.add('ashlar', '#cdbd9f', new THREE.ExtrudeGeometry(o, { depth: 0.014, bevelEnabled: false, curveSegments: 16 }), a.x, a.s, k * 0.65 - (k < 0 ? 0.014 : 0)); }
  for (let i = 0; i < n - 1; i++) { const px = arches[i].x + arches[i].w / 2 + pier / 2; for (const k of [-1, 1]) if (i % 3 === 1) b.box('ashlar', '#b7a586', 0.16, 1.7 + tasTop(px), 0.12, px, -1.7, k * 0.69); else if (i % 3 === 0) b.add('ashlar', '#a99878', new THREE.CylinderGeometry(0.12, 0.13, 1.35, 3), px, -1.02, k * 0.7, 0, k > 0 ? 0 : Math.PI, 0); b.box('ashlar', '#6d6a50', pier * 0.98, 0.12, 1.32, px, -0.6, 0); }
  const N = 60; for (let i = 0; i < N; i++) { const x0 = -L / 2 + (i / N) * L, x1 = x0 + L / N, xm = (x0 + x1) / 2, y = tasTop(xm), rz = Math.atan2(tasTop(x1) - tasTop(x0), L / N); b.add('ashlar', '#b5aa95', new THREE.BoxGeometry(L / N + 0.004, 0.02, 1.16), xm, y + 0.004, 0, 0, 0, rz); for (const k of [-1, 1]) { b.add('ashlar', '#cfc3aa', new THREE.BoxGeometry(L / N + 0.003, 0.1, 0.085), xm, y + 0.05, k * 0.608, 0, 0, rz); b.add('ashlar', '#d8cdb6', new THREE.CylinderGeometry(0.03, 0.05, L / N - 0.003, 4, 1).rotateZ(Math.PI / 2), xm, y + 0.112, k * 0.608, Math.PI / 4, 0, rz); } }
  return b.build({ bend: true });
}
function demirkopru() {
  const b = new Builder(), L = 12, y = 0.5, G1 = '#5d6f68';
  b.box('metal', G1, L, 0.08, 1.0, 0, y - 0.08, 0); b.box('wood', '#7b5f45', L, 0.02, 0.86, 0, y, 0);
  for (const px of [-3.6, -1.2, 1.2, 3.6]) { b.box('ashlar', '#a08c6b', 0.36, 2.15, 1.2, px, -1.7, 0); b.cyl('ashlar', '#a08c6b', 0.18, 0.18, 2.15, px, -1.7, 0.6, 12); b.cyl('ashlar', '#a08c6b', 0.18, 0.18, 2.15, px, -1.7, -0.6, 12); }
  for (const e of [-1, 1]) b.box('ashlar', '#a08c6b', 1.2, 2.05, 1.2, e * 5.5, -1.6, 0);

  for (const cx of [-4.8, -2.4, 0, 2.4, 4.8]) for (const k of [-1, 1]) { const z = k * 0.48, top = (t) => y + 0.12 + 0.72 * Math.sqrt(Math.max(0, 1 - t * t)); let pr = null; for (let i = 0; i <= 8; i++) { const t = -1 + i / 4, x = cx + t * 1.17, p = [x, top(t), z]; if (pr) { b.beam('metal', G1, pr, p, 0.055); b.beam('metal', G1, i % 2 ? [pr[0], y, z] : pr, i % 2 ? p : [x, y, z], 0.026); } b.beam('metal', G1, [x, y, z], p, 0.03); if (k > 0 && i > 1 && i < 7) b.beam('metal', G1, p, [x, top(t), -z], 0.025); pr = p; } }
  return b.build({ bend: true });
}
function betonKopru(w = 1.5) {
  const b = new Builder(), L = 13.6, top = (x) => 0.6 - 0.56 * smooth(3.6, 6.8, Math.abs(x));
  const N = 34; for (let i = 0; i < N; i++) { const x0 = -L / 2 + (i / N) * L, x1 = x0 + L / N, xm = (x0 + x1) / 2, rz = Math.atan2(top(x1) - top(x0), L / N); b.add('concrete', '#a9a59b', new THREE.BoxGeometry(L / N + 0.02, 0.18, w), xm, top(xm) - 0.095, 0, 0, 0, rz); b.add('plain', '#26282a', new THREE.BoxGeometry(L / N + 0.02, 0.012, w - 0.4), xm, top(xm), 0, 0, 0, rz); if (i % 2) b.add('plain', '#cfcfc8', new THREE.BoxGeometry(0.2, 0.004, 0.03), xm, top(xm) + 0.008, 0, 0, 0, rz); for (const k of [-1, 1]) { b.add('paint', '#c8c8c0', new THREE.BoxGeometry(L / N + 0.02, 0.03, 0.02), xm, top(xm) + 0.12, k * (w / 2 - 0.03), 0, 0, rz); b.box('paint', '#c8c8c0', 0.02, 0.13, 0.02, xm, top(xm), k * (w / 2 - 0.03)); } }
  for (const x of [-3, -1, 1, 3]) { b.box('concrete', '#98948a', 0.28, 2.05, w * 0.7, x, -1.7, 0); b.box('concrete', '#a29e94', 0.4, 0.12, w * 0.95, x, 0.32, 0); }
  return b.build({ bend: true });
}
function asmaKopru() { // Yavuzlar tipi kırmızı asma yaya köprüsü
  const b = new Builder(), C = '#a5544a', L = 12.4, top = (x) => 0.42 + 0.2 * (1 - (x / 6.2) ** 2) - 0.4 * smooth(4.9, 6.2, Math.abs(x)), N = 48, sag = (x) => { const a = Math.abs(x); return a < 3.4 ? 0.85 + 2.1 * (a / 3.4) ** 2 : lerp(2.95, 0.35, (a - 3.4) / 2.6); };
  for (let i = 0; i < N; i++) { const x0 = -L / 2 + (i / N) * L, x1 = x0 + L / N, xm = (x0 + x1) / 2, rz = Math.atan2(top(x1) - top(x0), L / N); b.add('wood', '#6c5a4a', new THREE.BoxGeometry(L / N + 0.01, 0.03, 0.5), xm, top(xm), 0, 0, 0, rz); for (const k of [-1, 1]) { const z = k * 0.27; b.add('metal', C, new THREE.BoxGeometry(L / N + 0.01, 0.07, 0.03), xm, top(xm) - 0.03, z, 0, 0, rz); b.add('metal', C, new THREE.BoxGeometry(L / N + 0.01, 0.018, 0.018), xm, top(xm) + 0.15, z, 0, 0, rz); b.box('metal', C, 0.016, 0.15, 0.016, x0, top(x0), z); b.box('metal', C, 0.008, 0.15, 0.008, xm, top(xm), z); if (Math.abs(x0) < 5.9) { b.beam('metal', '#6c7072', [x0, sag(x0), z], [x1, sag(x1), z], 0.034); if (i % 2 === 0) b.beam('metal', '#85898b', [x0, top(x0), z], [x0, sag(x0), z], 0.01); } } }
  for (const e of [-1, 1]) { const x = e * 3.4; for (const k of [-1, 1]) b.box('metal', C, 0.15, 4.75, 0.13, x, -1.7, k * 0.33); for (const y of [0.95, 1.9, 2.9]) b.box('metal', C, 0.13, 0.12, 0.6, x, y, 0); b.box('concrete', '#8f8a80', 0.7, 1.35, 1.1, x, -1.75, 0); b.box('concrete', '#8f8a80', 0.5, 0.5, 0.9, e * 6.05, -0.15, 0); }
  return b.build({ bend: true });
}
function baraj() {
  const b = new Builder(), L = 15, C = '#a49a88'; b.extrude('concrete', '#9c9382', (() => { const s = new THREE.Shape(); s.moveTo(-1.3, -1.8); s.lineTo(1.5, -1.8); s.lineTo(0.35, 0.95); s.lineTo(-0.35, 0.95); s.closePath(); return s; })(), L, 0, 0, 0, Math.PI / 2);
  b.box('plain', '#4a4a48', L, 0.02, 0.46, 0, 0.95, 0); for (let i = 0; i < 10; i++) { const x = (i - 4.5) * 0.72, big = i % 3 === 0; b.box('concrete', C, big ? 0.36 : 0.15, big ? 2.15 : 1.35, big ? 0.85 : 0.6, x, 0, 0.3); if (big) { b.extrude('concrete', '#8d8270', (() => { const s = new THREE.Shape(); s.moveTo(0, -1.6); s.lineTo(1.5, -1.6); s.lineTo(1.5, -0.3); s.lineTo(0.9, -0.3); s.lineTo(0.3, 0.7); s.lineTo(0, 0.7); s.closePath(); return s; })(), 0.42, x, 0, 0.5, -Math.PI / 2); b.box('glass', '#1a2022', 0.1, 0.24, 0.01, x, 1.5, 0.73); } if (i < 9) { b.box('concrete', '#8e8474', 0.58, 0.6, 0.06, x + 0.36, 0.45, 0.32); b.add('foam', '#e9f1f1', new THREE.PlaneGeometry(0.42, 1.45, 4, 10), x + 0.36, -0.1, 0.82, -0.5, 0, 0); } }
  b.box('metal', '#c39a26', 7.6, 0.12, 0.12, 0, 2.05, 0.35); for (let i = 0; i < 26; i++) b.box('metal', '#51736c', 0.02, 0.2, 0.02, -3.4 + i * 0.272, 1.0, -0.2); b.box('metal', '#51736c', 6.9, 0.02, 0.02, 0, 1.2, -0.2); for (let i = 0; i < 9; i++) b.add('foam', '#dfeaea', new THREE.PlaneGeometry(0.46, 1.5, 2, 6), (i - 4) * 0.72, -0.5, 1.95, -Math.PI / 2, 0, 0); return b.build({ bend: true });
}

// === Büyük Saat ===
function buyukSaat() {
  const b = new Builder(), W = 0.84; b.box('ashlar', '#a69a85', 1.15, 0.12, 1.15, 0, -0.08, 0); b.box('ashlar', '#a99c84', W + 0.03, 0.78, W + 0.03, 0, 0, 0); b.box('ashlar', '#c4b69b', W + 0.07, 0.035, W + 0.07, 0, 0.78, 0);
  b.box('brick', '#b08a62', W - 0.01, 3.42, W - 0.01, 0, 0.8, 0); b.box('marble', '#d6cbb5', W + 0.07, 0.05, W + 0.07, 0, 4.2, 0); b.box('brick', '#a8835e', W - 0.08, 1.05, W - 0.08, 0, 4.24, 0);
  for (let s = 0; s < 4; s++) b.at(0, 0, 0, (s * Math.PI) / 2, () => {
    const p = rectShape(-W / 2 - 0.005, 0, W / 2 + 0.005, 1.0); p.holes.push(archPath(new THREE.Path(), 0, W * 0.62, 0.001, 0.58, 0, 16)); b.extrude('marble', '#d8ceba', p, 0.07, 0, 4.24, W / 2 - 0.03, 0, 16);
    const g = new THREE.Shape(); g.moveTo(-W / 2 - 0.06, 0); g.lineTo(W / 2 + 0.06, 0); g.lineTo(W / 2 + 0.06, 0.05); g.lineTo(0, 0.13); g.lineTo(-W / 2 - 0.06, 0.05); g.closePath(); b.extrude('marble', '#ddd3bf', g, 0.09, 0, 5.22, W / 2 + 0.005);
    b.box('plain', '#17130f', 0.05, 0.13, 0.01, 0, 3.05, W / 2 - 0.002); b.box('marble', '#d6cbb5', 0.13, 0.21, 0.012, 0, 3.01, W / 2 - 0.007); for (let i = 0; i < 12; i++) b.box('plain', '#1d1712', 0.018, 0.035, 0.008, 0.02, 1.05 + i * 0.27, W / 2 - 0.004);
  });
  b.box('ashlar', '#b3a68f', W + 0.02, 0.16, W + 0.02, 0, 5.27, 0); b.add('tile', '#9a5a42', new THREE.SphereGeometry(0.56, 4, 8, 0, TAU, 0, Math.PI / 2).rotateY(Math.PI / 4), 0, 5.42, 0, 0, 0, 0, 1, 0.42, 1); b.cyl('metal', '#555', 0.008, 0.008, 0.4, 0, 5.62, 0, 5);
  const g = b.build(), hands = [];
  for (let s = 0; s < 4; s++) { const f = new THREE.Group(); f.rotation.y = (s * Math.PI) / 2; const c = new Builder(), z = W / 2 - 0.028, y = 4.74; c.add('glow', '#d9d0bb', new THREE.CircleGeometry(0.2, 40), 0, y, z); c.add('metal', '#2a2622', new THREE.TorusGeometry(0.2, 0.008, 6, 40), 0, y, z); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; c.add('plain', '#1b1712', new THREE.BoxGeometry(i % 3 ? 0.01 : 0.018, 0.04, 0.004), Math.sin(a) * 0.162, y + Math.cos(a) * 0.162, z + 0.003, 0, 0, -a); } f.add(c.build());
    for (const [w, l] of [[0.022, 0.11], [0.013, 0.16]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, l, 0.005).translate(0, l * 0.42, 0), new THREE.MeshStandardMaterial({ color: '#15110c', roughness: 0.5 })); m.position.set(0, y, z + (l > 0.13 ? 0.012 : 0.007)); f.add(m); hands.push([m, l > 0.13]); } g.add(f); }
  g.userData.tick = () => { const d = new Date(), m = d.getMinutes() + d.getSeconds() / 60, h = (d.getHours() % 12) + m / 60; for (const [o, min] of hands) { o.rotation.z = -(min ? m / 60 : h / 12) * TAU; o.updateMatrix(); o.matrixWorldNeedsUpdate = true; } }; return g;
}

// === Ulu Cami ===
/** Mukarnaslı külah: kademeli dişler */
function mukarnas(b, x, y, z, r, h, tiers = 8) {
  for (let i = 0; i < tiers; i++) { const t = i / tiers, r0 = r * (1 - t) ** 0.86 + 0.07, yy = y + t * h, th = h / tiers, n = 14; b.cyl('marble', '#d8d0c0', r0 * 0.9, r0 * 0.97, th + 0.01, x, yy, z, n); for (let k = 0; k < n; k++) { const a = ((k + (i % 2) * 0.5) / n) * TAU, w = (TAU * r0) / n; b.add('marble', '#e0d9ca', new THREE.CylinderGeometry(0.004, w * 0.52, th * 1.05, 4), x + Math.sin(a) * r0 * 0.93, yy + th * 0.5, z + Math.cos(a) * r0 * 0.93, 0, a, 0); } } b.cyl('marble', '#ddd6c8', 0.07, 0.075, 0.12, x, y + h, z, 12);
}
function uluCami() {
  const b = new Builder(), ST = '#b9ab91', BR = '#a87b58', T = '#a2674d'; b.box('ashlar', '#a59a85', 6.8, 0.35, 5.4, 0, -0.25, 0); b.push(0, 0.1, 0);
  for (const [x, z, w, d] of [[0, 2.5, 6.4, 0.18], [-3.12, 0, 0.18, 5.1], [3.12, 0, 0.18, 5.1]]) { b.box('ashlar', ST, w, 0.72, d, x, 0, z); b.box('brick', BR, w, 0.36, d, x, 0.72, z); b.box('tile', T, w + 0.12, 0.05, d + 0.14, x, 1.08, z); }
  for (let i = 0; i < 7; i++) { b.box('glass', '#15191b', 0.13, 0.34, 0.012, -2.7 + i * 0.62, 0.22, 2.595); b.box('ashlar', '#c9bca2', 0.19, 0.05, 0.02, -2.7 + i * 0.62, 0.57, 2.595); } archWindow(b, 2.45, 0.03, 2.6, 0.62, 0.9, 0, '#cdc0a6', 'ashlar'); b.box('brick', '#9a7454', 0.6, 0.6, 0.02, 2.45, 0.03, 2.602);
  // harim: kiremit örtülü alçak kubbeler
  b.box('ashlar', ST, 6.4, 1.2, 1.7, 0, 0, -1.72); b.box('tile', T, 6.5, 0.05, 1.8, 0, 1.2, -1.72); for (let i = 0; i < 8; i++) for (const z of [-2.12, -1.3]) { b.cyl('ashlar', '#b3a58a', 0.37, 0.38, 0.09, (i - 3.5) * 0.79, 1.24, z, 12); b.dome('tile', T, 0.36, (i - 3.5) * 0.79, 1.32, z, 0.55, 18); if (i % 2) finial(b, (i - 3.5) * 0.79, 1.5, z, 0.35); } for (let i = 0; i < 8; i++) archWindow(b, (i - 3.5) * 0.76, 0.3, -2.575, 0.18, 0.5, Math.PI, '#c9bca2', 'ashlar');
  const ar = (n, x, z, ry) => b.at(x, 0, z, ry, () => { arcade(b, n, 0.73, 0.98, 0.62, { color: '#c5b799', domes: false }); b.add('tile', T, new THREE.BoxGeometry(n * 0.73 + 0.1, 0.04, 0.8), 0, 1.06, 0, 0.16, 0, 0); }); ar(8, 0, -0.55, 0); ar(4, -2.68, 0.95, Math.PI / 2); ar(4, 2.68, 0.95, -Math.PI / 2);
  b.box('marble', '#b9b0a0', 4.6, 0.02, 2.6, 0, 0, 1.0); b.cyl('marble', '#c9bfae', 0.26, 0.3, 0.18, 0, 0, 1.1, 8); b.cyl('glaze', '#3a5a58', 0.21, 0.21, 0.01, 0, 0.18, 1.1, 16);
  // batı kapısı: sekizgen kasnak + mukarnaslı külah
  b.box('ashlar', ST, 1.25, 1.5, 1.25, -2.62, 0, 0.75); b.cyl('ashlar', '#c3b59a', 0.6, 0.62, 0.42, -2.62, 1.5, 0.75, 8); for (let k = 0; k < 8; k++) archWindow(b, -2.62 + Math.sin((k + 0.5) * 0.785) * 0.575, 1.56, 0.75 + Math.cos((k + 0.5) * 0.785) * 0.575, 0.09, 0.26, (k + 0.5) * 0.785, '#cdc0a6', 'ashlar'); mukarnas(b, -2.62, 1.92, 0.75, 0.62, 1.35);
  for (const [x, z, ry, h] of [[-3.34, 0.75, -Math.PI / 2, 2.25], [3.26, 0.9, Math.PI / 2, 1.95]]) b.at(x, 0, z, ry, () => { const p = rectShape(-0.58, 0, 0.58, h); p.holes.push(archPath(new THREE.Path(), 0, 0.46, 0.01, h * 0.5, 0.9, 14)); b.extrude('ashlar', '#b5a78c', p, 0.36); b.box('wood', '#3a2413', 0.44, h * 0.42, 0.03, 0, 0, -0.08); b.box('marble', '#c9bda6', 0.46, 0.09, 0.05, 0, h * 0.44, 0.02); for (let i = 0; i < 7; i++) b.add('ashlar', '#c2b59b', new THREE.CylinderGeometry(0, 0.1, 0.2, 4), -0.48 + i * 0.16, h + 0.09, 0, 0, Math.PI / 4, 0, 1, 1, 0.7); });
  // türbe ve çokgen, siyah kuşaklı minare
  b.box('ablaq', '#ffffff', 1.2, 1.45, 1.2, 2.5, 0, -1.95); b.cyl('ashlar', '#c3b59a', 0.52, 0.54, 0.22, 2.5, 1.45, -1.95, 8); b.dome('tile', T, 0.52, 2.5, 1.66, -1.95, 0.8, 24); finial(b, 2.5, 2.06, -1.95, 0.6);
  b.box('ashlar', '#c5b89e', 0.64, 1.25, 0.64, 2.72, 0, 2.08); b.cyl('ablaq', '#ffffff', 0.225, 0.265, 2.35, 2.72, 1.25, 2.08, 8); b.lathe('marble', '#dcd3c1', [[0.23, 3.5], [0.27, 3.56], [0.29, 3.64], [0.35, 3.7], [0.37, 3.78], [0, 3.78]], 2.72, 0, 2.08, 16); b.cyl('marble', '#e0d8c7', 0.36, 0.36, 0.12, 2.72, 3.78, 2.08, 16, true); b.cyl('marble', '#d5cbb8', 0.17, 0.17, 0.62, 2.72, 3.78, 2.08, 8);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; b.cyl('wood', '#3b2c22', 0.011, 0.011, 0.46, 2.72 + Math.cos(a) * 0.33, 3.88, 2.08 + Math.sin(a) * 0.33, 5); } b.add('metal', '#38332e', new THREE.ConeGeometry(0.47, 0.13, 8), 2.72, 4.4, 2.08); b.cyl('marble', '#ddd4c2', 0.16, 0.17, 0.2, 2.72, 4.42, 2.08, 8); b.lathe('marble', '#e0d9ca', [[0.19, 4.6], [0.19, 4.65], [0.13, 4.8], [0.05, 4.95], [0, 5.0]], 2.72, 0, 2.08, 14); finial(b, 2.72, 4.96, 2.08, 0.5);
  b.pop(); return b.build();
}

// === Adana Garı ===
function gar() {
  const b = new Builder(), Y = '#bd8d2c', W = '#ded6c4', T = '#8d5a45'; b.box('ashlar', '#a89c86', 9.2, 0.3, 2.9, 0, -0.24, 0);
  const hip = (w, d, h, x, y, z, rl) => { const a = w / 2, c = d / 2, g = new THREE.BufferGeometry(), v = [[-a, 0, c], [a, 0, c], [a, 0, -c], [-a, 0, -c], [-rl, h, 0], [rl, h, 0]], t = [[0, 1, 5], [0, 5, 4], [2, 3, 4], [2, 4, 5], [1, 2, 5], [3, 0, 4], [0, 3, 2], [0, 2, 1]]; g.setAttribute('position', new THREE.Float32BufferAttribute(t.flat().flatMap((i) => v[i]), 3)); g.computeVertexNormals(); b.add('tile', T, g, x, y, z); b.box('wood', '#4a3024', w + 0.02, 0.035, d + 0.02, x, y - 0.035, z); };
  const quoin = (x, z, h) => { for (let i = 0; i < h / 0.1; i++) b.box('marble', W, i % 2 ? 0.2 : 0.13, 0.095, i % 2 ? 0.13 : 0.2, x, i * 0.1, z); };
  const win2 = (x, y, z) => { b.box('marble', W, 0.34, 0.3, 0.02, x, y - 0.03, z); for (const k of [-1, 1]) b.box('glass', '#1a2224', 0.12, 0.22, 0.02, x + k * 0.075, y, z + 0.006); };
  b.push(0, 0.06, 0); b.box('plaster', Y, 6.2, 1.55, 1.4); hip(6.9, 2.05, 0.5, 0, 1.56, 0, 2.6); for (const k of [-1, 1]) { b.box('plaster', Y, 1.6, 1.8, 1.95, k * 3.65, 0, 0); hip(2.2, 2.55, 0.52, k * 3.65, 1.82, 0, 0.18); for (const e of [-1, 1]) for (const s of [-1, 1]) quoin(k * 3.65 + s * 0.78, e * 0.955, 1.8); }
  for (const s of [0, Math.PI]) b.at(0, 0, 0, s, () => {
    b.box('marble', W, 6.1, 0.4, 0.03, 0, 0, 0.705); b.box('marble', W, 6.2, 0.045, 0.04, 0, 1.1, 0.705); for (const x of [-1.95, 0, 1.95]) { archWindow(b, x, 0.02, 0.722, 0.92, 0.88, 0, W); b.box('marble', W, 0.92, 0.035, 0.03, x, 0.42, 0.735); } for (const x of [-0.98, 0.98]) b.box('glaze', '#4a6474', 0.5, 0.26, 0.012, x, 0.36, 0.722);
    // sundurma ve ahşap payandalar
    b.add('tile', T, new THREE.BoxGeometry(5.4, 0.035, 0.52), 0, 1.03, 0.94, 0.3, 0, 0); for (const x of [-2.6, -1.32, -1.2, -0.72, -0.6, 0.6, 0.72, 1.2, 1.32, 2.6]) b.beam('wood', '#33231a', [x, 0.6, 0.72], [x, 0.96, 1.12], 0.035);
    for (let i = 0; i < 8; i++) win2(-2.6 + i * 0.743, 1.2, 0.71); for (let i = 0; i < 9; i++) b.beam('wood', '#5d646b', [-2.97 + i * 0.743, 1.22, 0.7], [-2.97 + i * 0.743, 1.52, 0.98], 0.022); for (const k of [-1, 1]) for (let i = 0; i < 3; i++) { archWindow(b, k * 3.65 + (i - 1) * 0.42, 0.72, 0.985, 0.17, 0.5, 0, W); b.box('glass', '#1a2224', 0.17, 0.36, 0.01, k * 3.65 + (i - 1) * 0.42, 0.16, 0.985); win2(k * 3.65 + (i - 1) * 0.42, 1.42, 0.98); } for (const k of [-1, 1]) b.box('marble', W, 1.6, 0.04, 0.03, k * 3.65, 1.32, 0.985);
  });
  for (const x of [-2.2, -0.7, 0.9, 2.3, -3.65, 3.65]) { b.box('plaster', '#e2dccf', 0.13, 0.5, 0.13, x, 1.82, 0.22); b.box('plain', '#2b2826', 0.17, 0.03, 0.17, x, 2.32, 0.22); }
  b.box('concrete', '#9a9488', 11, 0.12, 0.8, 0, -0.06, -1.95); for (let i = 0; i < 9; i++) { b.cyl('metal', '#45504b', 0.022, 0.026, 0.8, -4 + i, 0.05, -1.95, 8); for (const z of [-2.25, -1.65]) b.beam('metal', '#45504b', [-4 + i, 0.6, -1.95], [-4 + i, 0.84, z], 0.022); } b.box('metal', '#74554a', 9, 0.03, 0.95, 0, 0.85, -1.95);
  b.pop(); return b.build();
}

// === Yeni Adana Stadyumu ===
function stadyum() {
  const b = new Builder(), sx = 1.22, C = '#b9a98c', ring = (kind, c, pts, seg = 96) => b.add(kind, c, new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), seg), 0, 0, 0, 0, 0, 0, sx, 1, 1);
  // dışa açılan bej kumaş cephe
  const prof = [[3.62, -0.25], [3.72, 0.15], [3.9, 0.55], [4.08, 0.95], [4.25, 1.35], [4.4, 1.75]]; ring('concrete', C, prof); ring('concrete', '#8f8571', prof.map(([r, y]) => [r - 0.05, y])); for (let i = 1; i < 6; i++) b.add('metal', '#8d8069', new THREE.TorusGeometry(prof[i][0] + 0.004, 0.012, 5, 96).rotateX(Math.PI / 2), 0, prof[i][1], 0, 0, 0, 0, sx, 1, 1); for (let i = 0; i < 64; i++) { const a = (i / 64) * TAU, c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < 5; k++) b.beam('metal', '#9a8d74', [c * prof[k][0] * sx, prof[k][1], s * prof[k][0]], [c * prof[k + 1][0] * sx, prof[k + 1][1], s * prof[k + 1][0]], 0.018); }
  ring('concrete', '#8d8b86', [[2.3, 0.08], [2.36, 0.2], [4.05, 1.5]]); for (let q = 0; q < 10; q++) for (let k = 0; k < 24; k++) { const a0 = (k / 24) * TAU + 0.02, col = ['#33516f', '#8b9096', '#a85a2c'][(k >> 1) % 3], r0 = 2.42 + q * 0.155, g = new THREE.CylinderGeometry(r0, r0, 0.075, 4, 1, true, a0, TAU / 24 - 0.04); b.add('plain', col, g, 0, 0.29 + q * 0.119, 0, 0, 0, 0, sx, 1, 1); }
  // beyaz ETFE yastık çatı
  for (let i = 0; i < 30; i++) { const a = ((i + 0.5) / 30) * TAU, g = new THREE.SphereGeometry(1, 14, 7, 0, TAU, 0, Math.PI / 2); b.add('plain', '#d9dcdd', g, Math.cos(a) * 3.66 * sx, 1.78, Math.sin(a) * 3.66, 0, -a, 0, 0.8, 0.2, 0.44); } ring('metal', '#b9bcbd', [[2.88, 1.8], [4.42, 1.75], [4.42, 1.71], [2.88, 1.76]]); b.add('metal', '#c4c7c8', new THREE.TorusGeometry(2.88, 0.03, 6, 96).rotateX(Math.PI / 2), 0, 1.8, 0, 0, 0, 0, sx, 1, 1);
  for (let i = 0; i < 12; i++) b.box('plain', i % 2 ? '#3d6530' : '#466f37', 0.34, 0.02, 2.5, -1.87 + i * 0.34, 0.1, 0); const l = (w, d, x, z) => b.box('plain', '#d5d9d2', w, 0.006, d, x, 0.121, z); for (const k of [-1, 1]) { l(3.7, 0.018, 0, k * 1.13); l(0.018, 2.28, k * 1.85, 0); l(0.018, 1.0, k * 1.35, 0); l(0.5, 0.018, k * 1.6, 0.5); l(0.5, 0.018, k * 1.6, -0.5); b.box('paint', '#e8e8e8', 0.03, 0.12, 0.3, k * 1.88, 0.11, 0); } l(0.018, 2.28, 0, 0); b.add('plain', '#d5d9d2', new THREE.RingGeometry(0.3, 0.318, 32), 0, 0.128, 0, -Math.PI / 2);
  for (let i = 0; i < 30; i++) { const a = (i / 30) * TAU; b.ball('glow', '#e8eef2', 0.03, Math.cos(a) * 2.9 * sx, 1.72, Math.sin(a) * 2.9, 1, 1, 1, 6); } return b.build();
}

// === Kaleler ===
const groundFn = (u0, v0) => (x, z) => { const [u, v] = localToUV(u0, v0, x, z), l = Math.hypot(x, z) / R; return [(R + heightUV(u, v)) * Math.cos(l) - R, u, v]; };
function yilanKalesi() {
  const b = new Builder(), gy = groundFn(CASTLE.u, CASTLE.v), P = [[-2.7, 0.3], [-1.9, -1.2], [-0.3, -1.6], [1.4, -1.4], [2.7, -0.4], [2.4, 1.0], [0.9, 1.4], [-0.8, 1.2]];
  const col = '#b0a48d', T = P.map(([x, z]) => [x, gy(x, z)[0], z]);
  T.forEach(([x, y, z], i) => {
    const r = 0.36 + 0.08 * (i % 3), h = 1.35 + 0.3 * (i % 2); b.cyl('ashlar', col, r, r * 1.1, h + 1.2, x, y - 1.2, z, 20); b.cyl('ashlar', '#bcb19b', r * 1.12, r * 1.04, 0.12, x, y + h - 0.1, z, 20); for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU; b.box('ashlar', '#bcb19b', 0.12, 0.15, 0.09, x + Math.sin(a) * r * 1.03, y + h, z + Math.cos(a) * r * 1.03, a); } archWindow(b, x * 1.0 + Math.sin(i) * r, y + h * 0.5, z + Math.cos(i) * r, 0.06, 0.24, i, col, 'ashlar');
    const n = T[(i + 1) % T.length], dx = n[0] - x, dz = n[2] - z, L = Math.hypot(dx, dz), S = 5, ry = Math.atan2(-dz, dx); for (let k = 0; k < S; k++) { const t = (k + 0.5) / S, wx = x + dx * t, wz = z + dz * t, wy = Math.min(gy(wx, wz)[0], lerp(y, n[1], t) + 0.25); b.box('ashlar', col, L / S + 0.02, 2.0, 0.2, wx, wy - 1.1, wz, ry); for (const q of [-0.25, 0.25]) b.box('ashlar', '#bcb19b', (L / S) * 0.26, 0.13, 0.2, wx + (dx / L) * q * (L / S), wy + 0.9, wz + (dz / L) * q * (L / S), ry); }
  });
  const y0 = gy(0.3, 0)[0]; b.box('ashlar', '#b5a993', 1.5, 1.9, 0.95, 0.4, y0 - 0.4, -0.1); for (let i = 0; i < 6; i++) b.box('ashlar', '#bcb19b', 0.14, 0.14, 0.96, -0.28 + i * 0.27, y0 + 1.5, -0.1); for (let i = 0; i < 3; i++) archWindow(b, 0 + i * 0.42, y0 + 0.5, 0.38, 0.16, 0.45, 0, col, 'ashlar'); b.cyl('metal', '#ddd', 0.012, 0.012, 1.1, 0.4, y0 + 1.5, -0.1, 5); b.box('canvas', '#a3141d', 0.02, 0.24, 0.38, 0.4, y0 + 2.3, 0.1);
  return b.build();
}
function anavarza() {
  const b = new Builder(), gy = groundFn(ANAVARZA.u, ANAVARZA.v), C = '#aca18a', r = rng(6), y = gy(0, 5.2)[0];
  // zafer takı (Alakapı)
  const s = arcadeShape(-1.9, 1.9, 0, 2.35, [{ x: -1.22, w: 0.62, s: 0.75 }, { x: 0, w: 0.95, s: 1.1 }, { x: 1.22, w: 0.62, s: 0.75 }]); b.extrude('ashlar', C, s, 0.72, 0, y - 0.05, 5.2); b.box('ashlar', '#b9af99', 3.95, 0.12, 0.85, 0, y + 1.85, 5.2); b.box('ashlar', '#b9af99', 2.5, 0.35, 0.7, -0.6, y + 2.25, 5.2);
  const column = (x, z, h, w = 0.09) => { const yy = gy(x, z)[0]; b.cyl('marble', '#cdbf9f', w * 1.5, w * 1.5, 0.08, x, yy - 0.02, z, 12); b.cyl('marble', '#d5c8aa', w * 0.88, w, h, x, yy + 0.05, z, 14); if (h > 1) b.lathe('marble', '#dccfb1', [[w * 0.9, 0], [w * 1.2, 0.08], [w * 1.7, 0.17], [w * 1.7, 0.2], [0, 0.2]], x, yy + h + 0.05, z, 12); };
  for (const x of [-1.65, -0.75, 0.75, 1.65]) for (const k of [0.45, -0.45]) column(x, 5.2 + k, 1.72); for (let i = 0; i < 13; i++) for (const k of [-0.75, 0.75]) column(k, 6.4 + i * 0.52, r.chance(0.55) ? 1.25 : r.range(0.15, 0.8), 0.07);
  for (let i = 0; i < 40; i++) { const x = r.range(-4, 4), z = r.range(4.2, 12), yy = gy(x, z)[0]; b.box('ashlar', C, r.range(0.12, 0.35), r.range(0.08, 0.22), r.range(0.1, 0.28), x, yy - 0.04, z, r() * 3); }
  // sırttaki surlar
  for (let i = 0; i < 16; i++) { const t = -7.5 + i, x = t * 0.93 - (-5) * 0.36, z = t * 0.36 + -5 * 0.93, yy = gy(x, z)[0]; b.box('ashlar', '#a8946e', 1.05, 1.5, 0.2, x, yy - 0.85, z, -0.37); if (i % 3 === 1) { b.box('ashlar', '#ab9771', 0.55, 2.2, 0.55, x, yy - 1, z, -0.37); for (const q of [-0.2, 0, 0.2]) b.box('ashlar', '#b8a47d', 0.1, 0.12, 0.56, x + q, yy + 1.2, z, -0.37); } }
  return b.build();
}

// === Demiryolu ve Varda ===
export const railPoint = (x, z) => [VARDA_U + x / (UPD * Math.cos(RAIL_V * DEG)), RAIL_V - z / UPD];
function demiryolu() {
  const b = new Builder(), len = 360 * UPD * Math.cos(RAIL_V * DEG), seg = 260;
  const strip = (kind, c, w, h, y, z) => { const g = new THREE.BoxGeometry(len, h, w, seg, 1, 1); b.add(kind, c, g, 0, y, z); };
  strip('rock', '#8d8579', 0.62, 0.1, RAIL_H - 0.03, 0); for (const k of [-1, 1]) strip('metal', '#a9a29a', 0.022, 0.03, RAIL_H + 0.065, k * 0.105);
  for (let x = -len / 2; x < len / 2; x += 0.2) b.box('wood', '#5c4a3a', 0.07, 0.025, 0.34, x, RAIL_H + 0.02, 0); return b.build({ map: railPoint });
}
function varda() {
  const b = new Builder(), C = '#c4bba6', ar = [], holes = [], top = (x) => RAIL_H - 0.02 + 0.012 * (1 - (x / 12.3) ** 2);
  // üç büyük açıklık, yanlarda küçük kemerler; ayakların üstünde boşaltma gözleri
  for (const x of [-4.35, 0, 4.35]) ar.push({ x, w: 3.5, s: -1.95 }); for (const k of [-1, 1]) for (let i = 0; i < 4; i++) ar.push({ x: k * (7.55 + i * 1.28), w: 0.98, s: -0.85 }); ar.sort((a, c) => a.x - c.x);
  for (const p of [-6.52, -2.175, 2.175, 6.52]) for (const [d, h] of [[-0.62, 0.2], [-0.24, 0.52], [0.24, 0.52], [0.62, 0.2]]) { if (Math.abs(p) > 6 && Math.sign(d) === Math.sign(p) && Math.abs(d) > 0.3) continue; holes.push({ x: p + d, w: 0.24, y0: 0.02 - h, s: 0.04 }); }
  bridgeSolid(b, 'rubble', C, 24.6, top, ar, -10.2, 0.72, holes);
  for (const a of ar) for (const k of [-1, 1]) { const o = new THREE.Shape(), q = a.w > 2 ? 0.16 : 0.09; o.absarc(0, 0, a.w / 2 + q, 0, Math.PI, false); o.absarc(0, 0, a.w / 2, Math.PI, 0, true); b.add('rubble', '#d2cab7', new THREE.ExtrudeGeometry(o, { depth: 0.02, bevelEnabled: false, curveSegments: 20 }), a.x, a.s, k * 0.36 - (k < 0 ? 0.02 : 0)); }
  for (const x of [-6.52, -2.175, 2.175, 6.52]) { b.add('rubble', '#b8ae99', new THREE.CylinderGeometry(0.62, 0.86, 8.3, 4, 1).rotateY(Math.PI / 4), x, -6.1, 0); b.box('rubble', '#c9c0ac', 0.96, 0.09, 0.96, x, -2.0, 0); b.box('metal', '#2e2622', 1.08, 0.05, 0.1, x, -2.12, 0.42); }
  for (const k of [-1, 1]) { b.add('concrete', '#b3a48f', new THREE.BoxGeometry(24.6, 0.07, 0.14, 60, 1, 1), 0, RAIL_H - 0.02, k * 0.4); for (const y of [0.05, 0.24]) b.add('paint', '#3f6b46', new THREE.BoxGeometry(24.6, 0.016, 0.014, 60, 1, 1), 0, RAIL_H + y, k * 0.44); for (let i = 0; i < 260; i++) b.box('paint', '#3f6b46', i % 6 ? 0.006 : 0.022, i % 6 ? 0.19 : 0.24, i % 6 ? 0.006 : 0.022, -12.25 + i * 0.0946, RAIL_H + 0.045, k * 0.44); }
  return b.build({ map: railPoint });
}

// === Kazancılar Çarşısı ===
const SPICE = ['#a3170d', '#c7510a', '#d79a16', '#5d3513', '#7c1a10', '#4e5a1c'];
export function shopFront(b, r, w, d, h) {
  // tuğla üst, taş ayak, kemerli dükkân; tezgâh ve bej tente
  const ST = '#c0ac8d', BR = r.pick(['#a5715a', '#ab7a62', '#9d6c55']); const p = rectShape(-w / 2, 0, w / 2, h); p.holes.push(archPath(new THREE.Path(), 0, w * 0.72, 0.001, h * 0.48, 0, 14)); b.box('ashlar', ST, w, h * 0.42, d - 0.1, 0, 0, -0.06); b.box('brick', BR, w, h * 0.58, d - 0.1, 0, h * 0.42, -0.06);
  b.extrude('brick', BR, p, 0.06, 0, 0, d / 2 - 0.03, 0, 14); for (const k of [-1, 1]) b.box('ashlar', ST, w * 0.13, h * 0.44, 0.08, k * w * 0.43, 0, d / 2 - 0.03);
  const o = new THREE.Shape(); o.absarc(0, 0, w * 0.36 + 0.06, 0, Math.PI, false); o.absarc(0, 0, w * 0.36, Math.PI, 0, true); b.add('brick', '#b98a70', new THREE.ExtrudeGeometry(o, { depth: 0.012, bevelEnabled: false, curveSegments: 14 }), 0, h * 0.48, d / 2);
  b.box('shop', '#6b5138', w * 0.72, h * 0.46, 0.01, 0, 0.0, d / 2 - 0.09); b.add('metal', '#23211f', new THREE.RingGeometry(w * 0.05, w * 0.355, 12, 2, 0, Math.PI), 0, h * 0.49, d / 2 - 0.06);
  b.box('marble', '#c9bba2', w + 0.02, 0.045, d + 0.1, 0, h, 0); b.box('concrete', '#a39b8c', w - 0.06, 0.03, d - 0.04, 0, h + 0.025, 0); if (r.chance(0.35)) b.box('metal', '#b9bcbc', 0.2, 0.12, 0.13, r.range(-0.2, 0.2), h + 0.05, r.range(-0.3, 0.2));
  b.add('canvas', r.pick(['#b9ad97', '#c6bca8', '#a89d88', '#8f8676', '#7a5040']), new THREE.BoxGeometry(w * 0.96, 0.008, 0.4), 0, h * 0.48, d / 2 + 0.18, 0.34, 0, 0); for (const k of [-1, 1]) b.beam('metal', '#4b4844', [k * w * 0.46, h * 0.36, d / 2], [k * w * 0.46, h * 0.42, d / 2 + 0.36], 0.008);
  const t = r();
  if (t < 0.55) { b.box('wood', '#5b412b', w * 0.7, 0.07, 0.2, 0, 0, d / 2 + 0.16); for (let i = 0; i < 14; i++) { const x = r.range(-0.36, 0.36) * w, k = r(), z = d / 2 + r.range(0.08, 0.25), s = r.range(0.6, 1); k < 0.45 ? b.add('copper', '#a8633a', new THREE.LatheGeometry([[0, 0], [0.034, 0.002], [0.042, 0.02], [0.03, 0.05], [0.038, 0.06]].map((q) => new THREE.Vector2(...q)), 14), x, 0.07, z, 0, 0, 0, s) : k < 0.7 ? b.add('copper', '#b26c41', new THREE.CylinderGeometry(0.05, 0.042, 0.007, 18), x, r.range(0.17, 0.32), d / 2 + 0.005, 1.5, 0, 0) : b.add('copper', '#9c5832', new THREE.LatheGeometry([[0, 0], [0.026, 0], [0.036, 0.033], [0.013, 0.08], [0.02, 0.1]].map((q) => new THREE.Vector2(...q)), 12), x, 0.07, z, 0, 0, 0, s); } }
  else if (t < 0.8) for (let i = 0; i < 8; i++) { const x = (i - 3.5) * w * 0.1; b.cyl('canvas', '#a3937a', 0.035, 0.032, 0.06, x, 0, d / 2 + 0.2 + (i % 2) * 0.09, 10); b.add('rock', SPICE[i % 6], new THREE.ConeGeometry(0.034, 0.035, 12), x, 0.075, d / 2 + 0.2 + (i % 2) * 0.09); }
  else for (let i = 0; i < 16; i++) b.box('canvas', r.pick(['#5a2f33', '#30414f', '#8a7a5e', '#55593f', '#b9b1a2', '#7d3f2f']), 0.045, r.range(0.09, 0.16), 0.02, (i - 7.5) * w * 0.05, h * 0.2 + r.range(-0.03, 0.05), d / 2 + 0.05 + (i % 3) * 0.05);
}
function carsi() {
  const b = new Builder(), r = rng(44), c = [23.9, rowV(23.9, -1, 1)], shops = [];
  // yerel koordinatlar: bütün çarşı tek parça, küreye sarılır. Büyük Saat x≈-9.3, Ulu Cami x≈-0.6
  const row = (x0, x1, z, ry, skip = []) => { for (let x = x0; x < x1;) { const w = r.range(0.75, 1.1); if (!skip.some(([a, d]) => x + w > a && x < d)) { const h = r.range(0.92, 1.12); b.at(x + w / 2, 0, z, ry, () => shopFront(b, r, w * 0.97, 1.05, h)); shops.push([x + w / 2, z, h]); } x += w; } };
  row(-11.2, -5.3, -3.3, 0, [[-10.2, -8.4]]); row(-11.2, -5.3, 3.3, Math.PI, [[-9.7, -8.9]]); row(-7.9, -5.4, 0.55, 0); row(-7.9, -5.4, -0.55, Math.PI);
  row(4.7, 11.3, -3.4, 0); row(4.7, 11.3, -0.62, Math.PI); row(4.7, 11.3, 0.5, 0); row(4.7, 11.3, 3.3, Math.PI);
  // Bedesten: tonozlu kapalı çarşı (Kazancılar'ın üstü)
  for (let i = 0; i < 13; i++) { const x = 4.9 + i * 0.5; b.add('metal', '#4a5450', new THREE.TorusGeometry(0.85, 0.018, 5, 18, Math.PI), x, 0.98, -2.0, 0, Math.PI / 2, 0, 1, 0.45, 1); if (i < 12 && i % 3 !== 2) b.add('canvas', ['#b5a993', '#c4baa6', '#a59a85'][i % 3], new THREE.CylinderGeometry(0.85, 0.85, 0.46, 14, 1, true, 0, Math.PI), x + 0.25, 0.98, -2.0, Math.PI / 2, 0, Math.PI / 2, 1, 1, 0.45); }
  // ip üstünde renkli bayraklar ve fenerler
  for (let i = 0; i < 12; i++) { const x = 4.9 + i * 0.55; b.ball('glow', '#ffcf94', 0.018, x + 0.2, 0.8, 1.95, 1, 1.3, 1, 8); }
  return { g: b.build({ bend: true }), c, shops };
}

export function buildLandmarks(sc, mask) {
  const group = new THREE.Group(), ticks = [], near = [], r = rng(88);
  const PAVED = 'rgb(0,255,0)', GREEN = 'rgb(0,0,255)', ROAD = 'rgb(165,0,0)';
  const addAt = (g, u, v, h, hd = 0, rad = 0, top = 0) => { const m = frameAt(u, v, h, hd); g.applyMatrix4(m); g.updateMatrixWorld(true); g.traverse((o) => { o.matrixAutoUpdate = false; }); group.add(g); if (rad) raise(u, v, rad, h + top); return g; };
  const poly = (u, v, pts, c) => mask.poly(pts.map(([x, z]) => localToUV(u, v, x, z)), c), line = (u, v, pts, w, c) => mask.line(pts.map(([x, z]) => localToUV(u, v, x, z)), w, c);
  const tree = (t, u, v, s, pal = GREENS) => sc.add(t, placed(u, v, heightUV(u, v), r() * 6.3, s * r.range(0.9, 1.1), s * r.range(0.9, 1.15), s), r.pick(pal));

  // Merkez Camii ve parkı
  const cm = padOf('camii'); addAt(merkezCamii(), cm.u, cm.v, cm.y, 0, 6, 4); raise(cm.u + 4.1, cm.v, 2.8, 6.5);
  poly(cm.u, cm.v, [[-9.4, -4.9], [9.4, -4.9], [9.4, 4.9], [-9.4, 4.9]], PAVED);
  for (const k of [-1, 1]) for (let i = 0; i < 9; i++) poly(cm.u, cm.v, [[-9 + i * 2.05, k * 4.45], [-7.35 + i * 2.05, k * 4.45], [-7.35 + i * 2.05, k * 4.78], [-9 + i * 2.05, k * 4.78]], GREEN);
  for (let i = 0; i < 190; i++) { const x = r.range(-12, 12), z = r.range(-4.5, 4.5); if (Math.abs(x) < 9.7) continue; const [u, v] = localToUV(cm.u, cm.v, x, z); tree(r.pick(['agac', 'palmiye', 'servi', 'cam', 'portakal']), u, v, r.range(0.6, 1.25)); }
  for (let i = 0; i < 18; i++) for (const k of [-1, 1]) { const [u, v] = localToUV(cm.u, cm.v, -8.8 + i * 1.03, k * 4.6); tree(i % 2 ? 'servi' : 'palmiye', u, v, i % 2 ? 1.1 : 1.35, DARKS); }

  // Köprüler
  const br = (g, u, hd = Math.PI / 2) => addAt(g, u, riverV(u), 0, hd);
  br(taskopru(), BRIDGES.tas); br(demirkopru(), BRIDGES.demir); br(betonKopru(), BRIDGES.girne); br(asmaKopru(), BRIDGES.asma); br(betonKopru(1.3), BRIDGES.regulator);
  for (const u of Object.values(BRIDGES)) for (const k of [-1, 1]) mask.line([[u, riverV(u) + (k * 5.2) / UPD], [u, rowV(u, k, 0)]], u === BRIDGES.asma ? 0.6 : u === BRIDGES.tas ? 1.35 : u === BRIDGES.demir ? 1.0 : 1.25, [BRIDGES.tas, BRIDGES.demir, BRIDGES.asma].includes(u) ? PAVED : ROAD);
  addAt(baraj(), DAM_U + 0.5, riverV(DAM_U + 0.5) + 0.3, 0, Math.PI / 2, 2, 1.6);

  // Tarihi çarşı
  const st = padOf('saat'), saat = addAt(buyukSaat(), st.u, st.v, st.y, 0, 0.9, 5.2); ticks.push(saat.userData.tick);
  const ul = padOf('ulucami'); addAt(uluCami(), ul.u, ul.v, ul.y, 0, 3.4, 1.8); raise(ul.u + 3.1, ul.v - 2.4, 0.6, 4.6);
  const cs = carsi(); addAt(cs.g, cs.c[0], cs.c[1], 0); for (const [x, z, h] of cs.shops) { const [u, v] = localToUV(...cs.c, x, z); raise(u, v, 0.7, h); }
  for (let i = 0; i < 26; i++) { const x = r.pick([-10.9, -5.1, 4.35, -8.2, -10.2]) + r.range(-0.2, 0.2), [u, v] = localToUV(...cs.c, x, r.range(-2.2, 2.2)); tree('agac', u, v, r.range(0.6, 1.0)); }

  // Gar, stadyum
  const ga = padOf('gar'); addAt(gar(), ga.u, ga.v, ga.y + 0.1, 0, 4, 2); poly(ga.u, ga.v, [[-6.4, 1.4], [6.4, 1.4], [6.4, 2.3], [-6.4, 2.3]], PAVED); for (const x of [-5.9, -5, 5, 5.9]) { const [u, v] = localToUV(ga.u, ga.v, x, 1.95); tree('palmiye', u, v, 1.35, CITRUS); } mask.line(Array.from({ length: 16 }, (_, i) => { const u = lerp(COLS[12], COLS[14], i / 15); return [u, rowV(u, 1, 4)]; }), 1.1, ROAD);
  const sd = padOf('stad'); addAt(stadyum(), sd.u, sd.v, sd.y + 0.1, 0, 5, 2.2); for (let i = 0; i < 70; i++) { const a = r() * TAU, l = r.range(5.9, 8), x = Math.cos(a) * l, z = Math.sin(a) * l * 0.8; if (Math.abs(z) > 5.2 || Math.abs(x) > 7.4) continue; const [u, v] = localToUV(sd.u, sd.v, x, z); tree('agac', u, v, r.range(0.6, 1)); }

  // Kaleler, demiryolu
  addAt(yilanKalesi(), CASTLE.u, CASTLE.v, 0); raise(CASTLE.u, CASTLE.v, 3, CASTLE.h + 1.8); poly(ANAVARZA.u, ANAVARZA.v, Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * TAU, l = 7.5 + 1.6 * Math.sin(a * 3) + Math.sin(a * 7); return [Math.cos(a) * l, 4 + Math.sin(a) * l]; }), GREEN); poly(ANAVARZA.u, ANAVARZA.v, [[-0.85, 0.5], [0.85, 0.5], [0.85, 11], [-0.85, 11]], PAVED); addAt(anavarza(), ANAVARZA.u, ANAVARZA.v, 0); raise(ANAVARZA.u, ANAVARZA.v - 5.2, 2, 2.4);
  group.add(demiryolu(), varda()); for (let x = -12; x <= 12; x += 2) { const [u, v] = railPoint(x, 0); raise(u, v, 1, 0.8); }

  const food = buildFood(sc, mask, r); addAt(food.group, food.u, food.v, food.h); raise(food.u, food.v, 7, 1.7); if (food.tick) ticks.push(food.tick);
  const extras = buildExtras(sc, mask, { addAt, tree, raise, group, ticks, GREENS, CITRUS, DARKS });
  group.traverse((o) => { if (o.isMesh && o.geometry.boundingSphere) near.push(o); });
  return { group, update(t, cam) { ticks.forEach((f) => f(t, cam)); }, food, extras };
}
