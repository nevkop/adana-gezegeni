import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { R, DEG, UPD, rng, lerp, clamp, smooth, noise3, dirOf, frameAt, placed, uvOf, wrapU } from '../core/math.js';
import { COLS, ROW, rowV, riverV, riverHalf, cellPoint, specialOf, SPECIAL, rowOpen, colOpen, heightUV, RAIL_V, VARDA_U, PADS, CASTLE, ANAVARZA, lakeDist, lagoonDist, riverDist, mountainMask, DAM_U, BRIDGES, KAPI } from '../core/layout.js';
import { inject, mat } from '../core/materials.js';
import { Builder } from '../core/builder.js';
import { imat } from './scatter.js';
import { treeTypes, GREENS, CITRUS, DARKS } from './trees.js';

export const FH = 0.34, GF = 0.42; // kat ve zemin kat yüksekliği

// --- Kamera çarpışması için yükseklik ızgarası (0.5°) ---
const HG = new Float32Array(720 * 360);
export function raise(u, v, rad, h) {
  const rv = Math.ceil((rad / UPD) * 2), ru = Math.ceil(rv / Math.max(Math.cos(v * DEG), 0.1));
  const cu = Math.round((wrapU(u) + 180) * 2), cv = Math.round((v + 90) * 2);
  for (let j = -rv; j <= rv; j++) for (let i = -ru; i <= ru; i++) {
    const y = cv + j, x = (cu + i + 720) % 720; if (y >= 0 && y < 360) HG[y * 720 + x] = Math.max(HG[y * 720 + x], h);
  }
}
export function clearanceAt(p) {
  const [u, v] = uvOf(p.clone().normalize()), x = Math.floor((u + 180) * 2) % 720, y = clamp(Math.floor((v + 90) * 2), 0, 359);
  return Math.max(HG[y * 720 + x], heightUV(u, v));
}

/** Korkuluklu birim bina; aOff mutlak birim cinsinden kaydırma */
function buildingGeo() {
  const pos = [], nor = [], off = [], idx = [];
  const quad = (p, n) => { const b = pos.length / 3; for (const [q, o] of p) { pos.push(...q); off.push(...o); nor.push(...n); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  const h = 0.5, P = 0.085, T = 0.05, C = [[-h, h], [h, h], [h, -h], [-h, -h]];
  for (let i = 0; i < 4; i++) {
    const a = C[i], b = C[(i + 1) % 4], n = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]][i], m = n.map((x) => -x);
    const s = (c) => [-Math.sign(c[0]) * T, -Math.sign(c[1]) * T];
    const A = [a[0], 0, a[1]], B = [b[0], 0, b[1]], At = [a[0], 1, a[1]], Bt = [b[0], 1, b[1]], sa = s(a), sb = s(b);
    quad([[A, [0, -0.5, 0]], [B, [0, -0.5, 0]], [Bt, [0, P, 0]], [At, [0, P, 0]]], n);
    quad([[At, [0, P, 0]], [Bt, [0, P, 0]], [Bt, [sb[0], P, sb[1]]], [At, [sa[0], P, sa[1]]]], [0, 1, 0]);
    quad([[Bt, [sb[0], 0, sb[1]]], [At, [sa[0], 0, sa[1]]], [At, [sa[0], P, sa[1]]], [Bt, [sb[0], P, sb[1]]]], m);
  }
  quad([[[-h, 1, h], [0, 0, 0]], [[h, 1, h], [0, 0, 0]], [[h, 1, -h], [0, 0, 0]], [[-h, 1, -h], [0, 0, 0]]], [0, 1, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aOff', new THREE.Float32BufferAttribute(off, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setIndex(idx);
  return g;
}

// aInst: x tarz (0 apartman, 1 cam kule, 2 eski ev, 3 ofis), y tohum, z balkon düzeni, w vurgu
function facadeMaterial() {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  return inject(m, /* glsl */ `
    float st = vInst.x, sd = vInst.y; vec3 an = abs(vN); vec4 n1 = texture2D(uNoise, faceUV() * 0.55 + sd), n2 = texture2D(uNoise, faceUV() * vec2(0.9, 0.09) + sd * 7.0);
    vec3 wall = c; float H = vDims.y, y = vP.y;
    if (an.y > 0.5) {
      c = mix(vec3(0.36, 0.34, 0.31), vec3(0.5, 0.47, 0.43), h11(sd * 91.0)) * (0.65 + 0.6 * n1.r); if (h11(sd * 53.0) > 0.72) c = vec3(0.33, 0.18, 0.135) * (0.7 + 0.5 * n1.r);
      if (y > H + 0.04) c = wall * 0.85; sR = 0.93; sH = n1.r * 0.01;
    } else {
      float side = step(0.5, an.x), W = mix(vDims.x, vDims.z, side), x = mix(vP.x, vP.z, side) + W * 0.5; float inner = step(H, y);
      { float g0 = dot(wall, vec3(0.33)); wall = mix(vec3(g0), wall, 0.8) * 0.9; } c = wall * (0.8 + 0.34 * n1.r); c *= mix(1.0, 0.6, smoothstep(0.5, 0.75, n2.r) * smoothstep(0.0, H, y + H * 0.35)); c = mix(c, c * vec3(0.7, 0.66, 0.62), smoothstep(0.35, 0.0, y)); sR = 0.88; sH = n1.r * 0.004;
      float gf = st > 1.5 && st < 2.5 ? 0.0 : ${GF.toFixed(2)};
      if (y > gf && inner < 0.5) {
        float cw = st < 0.5 ? 0.42 : (st < 1.5 ? 0.21 : (st < 2.5 ? 0.36 : 0.3)), fh = st < 1.5 || st > 2.5 ? ${FH.toFixed(2)} : 0.42;
        float nc = max(1.0, floor(W / cw + 0.5)), nf = max(1.0, floor((H - gf) / fh + 0.5));
        vec2 q = vec2(x / W * nc, (y - gf) / (H - gf) * nf), id = floor(q), f = fract(q); float fw = max(fwidth(q.x), fwidth(q.y)), far = smoothstep(0.35, 1.1, fw);
        vec3 h = h23(id + vec2(sd * 313.0 + side * 37.0 + step(0.0, vN.x + vN.z) * 71.0, sd * 97.0)); float win, avg, frame = 0.0; vec3 fr = vec3(0.75, 0.74, 0.7);
        bool balc = st < 0.5 && side < 0.5 && mod(id.x + vInst.z, 3.0) < 0.5 && nc > 1.5;
        vec4 b = st < 0.5 ? (balc ? vec4(0.12, 0.88, 0.04, 0.82) : vec4(0.24, 0.76, 0.3, 0.82)) : (st < 1.5 ? vec4(0.04, 0.96, 0.05, 0.86) : (st < 2.5 ? vec4(0.3, 0.7, 0.26, 0.78) : vec4(0.0, 1.0, 0.32, 0.86)));
        if (side > 0.5 && st < 0.5 && mod(id.x, 2.0) > 0.5) b = vec4(0.4, 0.6, 0.4, 0.75);
        win = box1(f.x, b.x, b.y) * box1(f.y, b.z, b.w); if (st > 2.5) win = box1(f.y, b.z, b.w); avg = (b.y - b.x) * (b.w - b.z);
        vec2 g = (f - b.xz) / (b.yw - b.xz); float mul = st < 1.5 && st > 0.5 ? 0.0 : max(aaLine(g.x * 2.0, 0.09), max(step(g.y, 0.05), step(0.95, g.y))); frame = win * mul;
        float blind = step(1.0 - h.x * h.x * 0.8, g.y) * step(st, 0.5); vec3 room = mix(vec3(0.02, 0.027, 0.034), vec3(0.11, 0.095, 0.075), h.y * 0.7); float cur = step(0.55, h.z) * step(0.27 + 0.1 * h.x, abs(g.x - 0.5)); room = mix(room, vec3(0.5, 0.46, 0.38), cur * 0.55 * step(st, 2.6));
        vec3 gl = room; float gR = 0.05, gM = 0.32; gl = mix(gl, vec3(0.16, 0.19, 0.22), 0.35);
        if (st > 0.5 && st < 1.5) { gl = mix(c * 0.16, c * 0.5, h.x * 0.55); gR = 0.05 + 0.05 * h.y; gM = 0.72; }
        if (st > 2.5) { gl = mix(vec3(0.03, 0.055, 0.07), vec3(0.08, 0.12, 0.14), h.x); gM = 0.35; }
        gl = mix(gl, vec3(0.62, 0.6, 0.55), blind); gR = mix(gR, 0.7, blind); gl *= 1.0 - 0.55 * smoothstep(0.86, 1.0, g.y); gl = mix(gl, fr, frame); gR = mix(gR, 0.5, frame);
        float wm = mix(win, avg, far); float on = step(st > 0.5 && st < 1.5 ? 0.62 : 0.5, h21(id * 1.7 + sd * 41.0)); vec3 lc = mix(vec3(1.0, 0.56, 0.22), vec3(0.95, 0.85, 0.68), h.y * h.y);
        float sill = box1(f.x, b.x - 0.06, b.y + 0.06) * box1(f.y, b.z - 0.07, b.z) * step(st, 0.5) * (1.0 - far); c = mix(c, c * 1.25, sill);
        float shad = box1(f.x, b.x, b.y) * smoothstep(b.z - 0.32, b.z - 0.06, f.y) * step(f.y, b.z) * (1.0 - far); c *= 1.0 - 0.22 * shad * n2.g;
        if (st > 1.5 && st < 2.5) { float sh1 = (box1(f.x, b.x - 0.17, b.x - 0.01) + box1(f.x, b.y + 0.01, b.y + 0.17)) * box1(f.y, b.z, b.w) * (1.0 - far); c = mix(c, mix(vec3(0.2, 0.1, 0.05), vec3(0.09, 0.2, 0.19), step(0.6, h11(sd * 71.0))) * (0.7 + 0.5 * aaLine(f.y * 16.0, 0.4)), sh1); }
        c = mix(c, gl, wm); sR = mix(sR, mix(gR, 0.3, far), wm); sM = gM * wm; sH = mix(sH, -0.012, win * (1.0 - far));
        sE += lc * uNight * wm * mix(on, 0.45, far) * (1.0 - frame * (1.0 - far)) * (0.5 + 0.9 * h.z) * mix(1.0, 0.35, blind);
        float band = aaLine(q.y, 0.07) * step(st, 0.5) * (1.0 - far); c = mix(c, wall * 0.72, band * step(0.5, h11(sd * 17.0)));
      } else if (inner < 0.5) {
        float nc = max(1.0, floor(W / 0.62 + 0.5)); float qx = x / W * nc, id = floor(qx), fx = fract(qx); vec3 h = h23(vec2(id + side * 9.0, sd * 511.0)); float far = smoothstep(0.3, 1.0, fwidth(qx));
        float shop = box1(fx, 0.07, 0.93) * box1(y, 0.03, 0.27), sign = box1(fx, 0.03, 0.97) * box1(y, 0.285, 0.37);
        vec3 sc = h.x < 0.25 ? vec3(0.5, 0.03, 0.02) : (h.x < 0.45 ? vec3(0.02, 0.1, 0.36) : (h.x < 0.6 ? vec3(0.65, 0.42, 0.02) : (h.x < 0.8 ? vec3(0.03, 0.24, 0.1) : vec3(0.75, 0.72, 0.68)))); float txt = box1(y, 0.31, 0.348) * box1(fx, 0.2, 0.8) * step(0.38, texture2D(uNoise, vec2(fx * 0.32 + h.y, 0.4 + h.z)).b) * (1.0 - far); sc = mix(sc, h.x > 0.8 ? vec3(0.3, 0.02, 0.02) : vec3(0.92), txt);
        float mull = aaLine(fx * 3.0, 0.04); vec3 in1 = mix(vec3(0.05, 0.045, 0.04), vec3(0.3, 0.2, 0.12), h21(floor(vec2(x * 22.0, y * 16.0)) + id) * step(y, 0.22) * (1.0 - far)); c = mix(c, mix(in1, vec3(0.5), mull), shop); sR = mix(sR, 0.07, shop); c = mix(c, sc, sign); sR = mix(sR, 0.4, sign);
        sE += uNight * (vec3(1.0, 0.72, 0.4) * shop * (0.3 + 0.9 * h.z) * (1.0 - mull) + sc * sign * 1.1);
      }
    }`,
  { vertPars: 'attribute vec3 aOff; attribute vec4 aInst; varying vec4 vInst;', vertBegin: 'vInst = aInst; transformed += aOff / vDims;', fragPars: 'varying vec4 vInst;', key: 'facade' });
}

const one = (b) => b.build().children[0].geometry;
function hipRoof() { // birim: 1×1×1, saçaklı kırma çatı
  const g = new THREE.BufferGeometry(), a = 0.5, r = 0.22;
  const v = [[-a, 0, a], [a, 0, a], [a, 0, -a], [-a, 0, -a], [-r, 1, 0], [r, 1, 0]], t = [[0, 1, 5], [0, 5, 4], [2, 3, 4], [2, 4, 5], [1, 2, 5], [3, 0, 4], [0, 3, 2], [0, 2, 1]];
  g.setAttribute('position', new THREE.Float32BufferAttribute(t.flat().flatMap((i) => v[i]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(48), 2)); g.computeVertexNormals(); return g;
}

export function cityTypes(sc) {
  treeTypes(sc);
  const facade = facadeMaterial();
  sc.type('bina', buildingGeo(), facade);
  sc.type('cati', hipRoof(), imat('tile'));
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  sc.type('kutu', box, imat('concrete'), { maxDist: 90 });
  let b = new Builder(); b.box('paint', '#ffffff', 1, 0.05, 0.17, 0, 0, 0.085); b.box('paint', '#ffffff', 1, 0.13, 0.012, 0, 0.05, 0.165); b.box('paint', '#ffffff', 0.03, 0.13, 0.17, -0.485, 0.05, 0.085); b.box('paint', '#ffffff', 0.03, 0.13, 0.17, 0.485, 0.05, 0.085);
  sc.type('balkon', one(b), mat('paint'), { maxDist: 40 });
  b = new Builder(); b.box('paint', '#e8e6df', 0.13, 0.09, 0.05); b.add('paint', '#3a3d40', new THREE.CircleGeometry(0.034, 12), -0.02, 0.045, 0.026); b.box('paint', '#8a8a85', 0.1, 0.012, 0.03, 0, -0.012, -0.01);
  sc.type('klima', one(b), mat('paint'), { maxDist: 24, shadow: false });
  b = new Builder(); b.box('paint', '#12233f', 0.3, 0.012, 0.3, 0, 0.1, 0.06, 0, 0.6); b.box('paint', '#9aa4ab', 0.32, 0.008, 0.32, 0, 0.092, 0.06, 0, 0.6); b.add('paint', '#dfe3e6', new THREE.CylinderGeometry(0.055, 0.055, 0.34, 12), 0, 0.25, -0.1, 0, 0, Math.PI / 2); for (const x of [-0.13, 0.13]) { b.box('paint', '#777', 0.012, 0.22, 0.012, x, 0, -0.1); b.box('paint', '#777', 0.012, 0.03, 0.012, x, 0, 0.18); }
  sc.type('gunes', one(b), mat('paint'), { maxDist: 55 });
  b = new Builder(); b.cyl('paint', '#c9ced2', 0.1, 0.1, 0.2, 0, 0.05, 0, 14); b.dome('paint', '#d6dadd', 0.1, 0, 0.25, 0, 0.3, 14); for (const [x, z] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) b.box('paint', '#666', 0.012, 0.06, 0.012, x * 0.06, 0, z * 0.06);
  sc.type('depo', one(b), mat('paint'), { maxDist: 55 });
  b = new Builder(); b.add('paint', '#d9dbdc', new THREE.SphereGeometry(0.08, 14, 6, 0, 6.3, 0, 0.9), 0, 0.17, 0, 2.2, 0, 0, 1, 0.5, 1); b.cyl('paint', '#777', 0.006, 0.006, 0.12, 0, 0, 0, 5);
  sc.type('canak', one(b), mat('paint'), { maxDist: 26, shadow: false });
  b = new Builder(); b.cyl('metal', '#3a3f3d', 0.012, 0.018, 0.62, 0, 0, 0, 6); b.box('metal', '#3a3f3d', 0.22, 0.012, 0.014, 0.09, 0.61, 0);
  const lb = new Builder(); lb.ball('glow', '#ffd9a0', 0.026, 0.19, 0.6, 0, 1.4, 0.6, 1, 8);
  sc.type('lamba', [{ geo: one(b), mat: mat('metal') }, { geo: one(lb), mat: mat('glow') }], null, { maxDist: 75, shadow: false });
  b = new Builder(); for (const y of [0.075, 0.1]) b.box('wood', '#7a4a26', 0.24, 0.01, 0.03, 0, y === 0.1 ? 0.1 : 0.06, y === 0.1 ? -0.045 : 0.0); b.box('wood', '#2c2c2c', 0.01, 0.06, 0.06, -0.09); b.box('wood', '#2c2c2c', 0.01, 0.06, 0.06, 0.09);
  sc.type('bank', one(b), mat('wood'), { maxDist: 22, shadow: false });
}

// simge yapıların görünmesi için çevrelerinde alçak binalar
const LOW = [[-23.9, -23, 11, 2.0], [38, 31, 8, 1.7], [57, 21, 7, 2.6], [9.6, 25, 8, 3.2], [9.6, 8, 9, 2.4], [-54, -31, 12, 1.9], [-42, -31, 8, 1.9]];
const PASTEL = ['#d9c9ac', '#e2d8c6', '#cdb893', '#d8b79a', '#c9c6bd', '#e6dccb', '#b9b4a7', '#d6a98a', '#cfc0a0', '#aebcbf', '#dccfb5', '#c4a27f', '#e4ddd2', '#c0b8a8'];
const OLD = ['#d8c8a4', '#cbb58c', '#dcd2bd', '#c79f77', '#d9bf9b', '#bfa98a', '#b9c0b4'];
const GLASS = ['#7fa6bd', '#8fb0b5', '#6f8fb0', '#9ab3b8', '#a89f8a', '#7c9aa8'];

export function buildCity(sc, mask, tick) {
  const r = rng(1923);
  const PAVED = 'rgb(0,255,0)', GREEN = 'rgb(0,0,255)', ROAD = 'rgb(165,0,0)', MARK = 'rgb(255,0,0)';
  const put = (type, u, v, heading, s, color, dy = 0, a) => sc.add(type, placed(u, v, heightUV(u, v) + dy, heading, ...(Array.isArray(s) ? s : [s])), color, a);
  const tree = (type, u, v, s, pal = GREENS) => Math.hypot((u - 40.4) * 0.8, v - 31.8) < 2.9 || put(type, u, v, r() * 6.28, [s * r.range(0.9, 1.1), s * r.range(0.9, 1.15), s * r.range(0.9, 1.1)], r.pick(pal));

  // --- Yollar ---
  const rowLine = (side, j, n = 90, a = COLS[0], b = COLS[18]) => Array.from({ length: n + 1 }, (_, i) => { const u = lerp(a, b, i / n); return [u, rowV(u, side, j)]; });
  const rowW = (j) => (j === 0 ? 1.25 : j === 3 ? 1.45 : 0.86), colW = (c) => (c % 4 === 1 ? 1.35 : 0.8);
  const rows = (side, fn) => { for (let j = 0; j < 6; j++) { let a = -1; for (let c = 0; c <= 18; c++) { const open = c < 18 && rowOpen(COLS[c] + 1, side, j); if (open && a < 0) a = c; if (!open && a >= 0) { fn(rowLine(side, j, (c - a) * 6, COLS[a], COLS[c]), j); a = -1; } } } };
  const cols = (side, fn) => { for (let c = 0; c < 19; c++) for (let j = 0; j < 5; j++) if (colOpen(c, side, j)) fn([j, j + 0.5, j + 1].map((q) => [COLS[c], lerp(rowV(COLS[c], side, Math.floor(q)), rowV(COLS[c], side, Math.ceil(q)), q % 1)]), c); };
  for (const side of [1, -1]) {
    // nehir kıyısı parkı
    for (let i = 0; i < 90; i++) {
      const a = lerp(-88, 88, i / 90), b = lerp(-88, 88, (i + 1) / 90), e = (u) => riverV(u) + side * (riverHalf(u) + 0.25) / UPD, o = (u) => rowV(u, side, 0);
      mask.poly([[a, e(a)], [b, e(b)], [b, o(b)], [a, o(a)]], GREEN, 0.03);
    }
    mask.line(Array.from({ length: 121 }, (_, i) => { const u = lerp(-88, 88, i / 120); return [u, riverV(u) + side * (riverHalf(u) + 0.75) / UPD]; }), 0.62, PAVED);
    rows(side, (l, j) => mask.line(l, rowW(j) + 0.36, PAVED));
    cols(side, (l, c) => mask.line(l, colW(c) + 0.36, PAVED));
  }
  mask.line(Array.from({ length: 181 }, (_, i) => [i * 2, RAIL_V]), 1.9, 'rgb(60,90,0)');

  const inBlock = (side, c, j, inset) => {
    const du = (u, v) => 1 / (UPD * Math.cos(v * DEG)), pts = [], wa = colW(c) / 2 + inset, wb = colW(c + 1) / 2 + inset, w0 = rowW(j) / 2 + inset, w1 = rowW(j + 1) / 2 + inset;
    const P = (s, t) => { const [u, v] = cellPoint(side, c, j, s, t); const uu = lerp(COLS[c] + wa * du(u, v), COLS[c + 1] - wb * du(u, v), s), a = rowV(uu, side, j) + (side * w0) / UPD, b = rowV(uu, side, j + 1) - (side * w1) / UPD; return [uu, lerp(a, b, t)]; };
    for (let i = 0; i < 8; i++) pts.push(P(i / 8, 0)); pts.push(P(1, 0));
    for (let i = 8; i >= 0; i--) pts.push(P(i / 8, 1));
    return { pts, P };
  };
  const heading = (P, s, t) => { const a = P(Math.max(0, s - 0.05), t), b = P(Math.min(1, s + 0.05), t); return Math.atan2(b[1] - a[1], (b[0] - a[0]) * Math.cos(a[1] * DEG)); };
  const size = (P) => { const a = P(0, 0.5), b = P(1, 0.5), c = P(0.5, 0), d = P(0.5, 1); return [(b[0] - a[0]) * UPD * Math.cos(a[1] * DEG), Math.abs(d[1] - c[1]) * UPD]; };

  const building = (u, v, hd, W, D, H, st, col) => {
    const seed = r(), z = Math.floor(r() * 3), base = heightUV(u, v) - 0.02; const M = (x, y, zz, h2 = 0, s = [1, 1, 1]) => placed(u, v, base, hd).multiply(new THREE.Matrix4().makeRotationY(h2).setPosition(x, y, zz)).multiply(new THREE.Matrix4().makeScale(...s));
    sc.add('bina', placed(u, v, base, hd, W, H, D), col, [st, seed, z, r()]);
    raise(u, v, Math.max(W, D) / 2 + 0.25, base + H);
    if (st === 2) { sc.add('cati', M(0, H - 0.005, 0, 0, [W + 0.16, Math.min(W, D) * 0.27, D + 0.16]), r.pick(['#96573f', '#a06449', '#84503d', '#8f6753', '#7d5545'])); return; }
    // balkonlar: cephe shader'ı ile aynı sütunlar
    if (st === 0) {
      const nc = Math.max(1, Math.floor(W / 0.42 + 0.5)), nf = Math.max(1, Math.floor((H - GF) / FH + 0.5)), cw = W / nc, fh = (H - GF) / nf;
      const bc = r.chance(0.55) ? col : r.pick(['#e8e4da', '#b9b2a4', '#8f9a9c']);
      if (nc > 1) for (let i = 0; i < nc; i++) if ((i + z) % 3 === 0) for (let f = 0; f < nf; f++) for (const k of [0, 1]) sc.add('balkon', M(((i + 0.5) * cw - W / 2) * (1), GF + f * fh, (k ? -1 : 1) * D / 2, k ? Math.PI : 0, [cw * 0.94, 1, 1]), bc);
      for (let i = 0; i < nf * 2; i++) { const k = r.chance(0.5) ? 1 : -1; if (r.chance(0.55)) sc.add('klima', M((k * W) / 2 + k * 0.025, GF + (Math.floor(r() * nf) + 0.12) * fh, (r() - 0.5) * D * 0.8, (k * Math.PI) / 2), 0xffffff); }
    }
    const rx = () => (r() - 0.5) * (W - 0.55), rz = () => (r() - 0.5) * (D - 0.55);
    sc.add('kutu', M(rx() * 0.4, H, rz() * 0.4, 0, [0.42, 0.26, 0.5]), r.pick(['#b8b0a2', '#a59d90', '#c9c1b2']));
    if (st === 0) { for (let i = 0, n = 1 + Math.floor(r() * 4); i < n; i++) sc.add(r.chance(0.7) ? 'gunes' : 'depo', M(rx(), H, rz(), 0.3), 0xffffff); for (let i = 0; i < 3; i++) if (r.chance(0.6)) sc.add('canak', M(rx(), H + 0.07, D / 2 - 0.03, r() - 0.5), 0xffffff); }
    if (st === 1) { sc.add('kutu', M(0, H, 0, 0, [W * 0.55, 0.42, D * 0.55]), '#8a9298'); if (H > 7) sc.add('kutu', M(0, H + 0.4, 0, 0, [0.05, 1.5, 0.05]), '#d0d0d0'); }
    if (st === 3) for (let i = 0; i < 2; i++) sc.add('kutu', M(rx(), H, rz(), 0, [0.35, 0.16, 0.3]), '#9ba1a3');
  };

  // --- Bloklar ---
  const towers = [[-55, 24, 1], [-60, -26, 0.9], [52, -24, 0.95], [70, 22, 0.85], [-18, 32, 0.7], [30, 24, 0.55], [-80, 6, 0.6], [82, -10, 0.55], [4, -36, 0.55]];
  for (const side of [1, -1]) for (let c = 0; c < 18; c++) for (let j = 0; j < 5; j++) {
    const sp = specialOf(side, c, j), { pts, P } = inBlock(side, c, j, 0.02);
    if (sp) {
      if (c === sp.c[0] && j === sp.r[0]) { const U = (s) => lerp(COLS[sp.c[0]] + 0.75, COLS[sp.c[1] + 1] - 0.75, s), a = [], b = []; for (let i = 0; i <= 14; i++) { const u = U(i / 14); a.push([u, rowV(u, side, sp.r[0]) + side * 0.85]); b.unshift([u, rowV(u, side, sp.r[1] + 1) - side * 0.75]); } mask.poly([...a, ...b], sp.kind === 'park' ? GREEN : PAVED); }
      continue;
    }
    mask.poly(pts, PAVED);
    const inn = inBlock(side, c, j, 0.42); mask.poly(inn.pts, r.chance(0.6) ? 'rgb(0,40,60)' : 'rgb(0,0,200)');
    const [W, D] = size(inBlock(side, c, j, 0.3).P), Q = inBlock(side, c, j, 0.3).P, [cu, cv] = Q(0.5, 0.5);
    let tw = 0; for (const [a, b, k] of towers) tw = Math.max(tw, k * smooth(17, 3, Math.hypot(cu - a, (cv - b) * 1.1)));
    const old = side < 0 && cu > -6 && cu < 48 && j <= 2 ? 1 : 0;
    if (!old && tw < 0.3 && r.chance(0.07)) { mask.poly(pts, GREEN); for (let i = 0; i < 26; i++) { const [u, v] = Q(r(), r()); tree(r.pick(['agac', 'cam', 'portakal', 'palmiye']), u, v, r.range(0.8, 1.3)); } continue; }
    for (const half of [0, 1]) {
      let x = 0;
      while (x < W - 0.8) {
        let w = old ? r.range(0.95, 1.5) : tw > 0.5 ? r.range(1.6, 2.5) : r.range(1.35, 2.2);
        if (W - x - w < 1.0) w = W - x; if (w > 2.9) w /= 2;
        const g = old ? 0.04 : r.range(0.12, 0.3), dep = old ? D * r.range(0.36, 0.46) : D * r.range(0.35, 0.42), s = (x + w / 2) / W, t = half ? 1 - dep / 2 / D : dep / 2 / D;
        const [u, v] = Q(s, t), hd = heading(Q, s, t) + (half ? Math.PI : 0) * 1; x += w;
        const nn = 0.5 + 0.5 * noise3(u * 0.11, v * 0.13, 3); if (r.chance(old ? 0.05 : 0.06)) { tree('agac', u, v, 1.1); continue; }
        if (old) { building(u, v, hd, w - g, dep, r.range(0.75, 1.35), 2, r.pick(OLD)); continue; }
        const H0 = GF + FH * Math.round(lerp(4, 10, nn) + r.range(-1.5, 2)); let H = H0, st = r.chance(0.13) ? 3 : 0;
        if (tw > 0.12 && r.chance(0.35 + tw * 0.6)) { H = lerp(H0, 13.5 * r.range(0.62, 1), tw); if (tw > 0.35) st = r.pick([1, 1, 3, 0]); H = GF + FH * Math.round((H - GF) / FH); }
        for (const [a, b, q, cap] of LOW) { const l = Math.hypot((u - a) * Math.cos(v * DEG), v - b) * UPD; if (l < q && H > cap) { H = GF + FH * Math.round((cap * r.range(0.6, 1)) / FH); st = 0; } }
        building(u, v, hd, w - g, Math.min(dep, st === 1 ? w : dep), H, st, st === 1 ? r.pick(GLASS) : r.pick(PASTEL));
      }
    }
    for (let i = 0; i < 5; i++) { const [u, v] = Q(r(), 0.5 + (r() - 0.5) * 0.12); tree(r.pick(['agac', 'portakal', 'palmiye']), u, v, r.range(0.6, 1.05), CITRUS); }
  }
  // asfaltı kaldırımın üstüne çiz
  for (const side of [1, -1]) {
    rows(side, (l, j) => mask.line(l, rowW(j), ROAD));
    cols(side, (l, c) => mask.line(l, colW(c), ROAD));
    rows(side, (l) => mask.line(l, 0.055, MARK, [0.3, 0.3]));
    cols(side, (l, c) => { if (c % 4 === 1) mask.line(l, 0.055, MARK, [0.3, 0.3]); });
    for (let j = 0; j < 6; j++) for (let c = 0; c < 19; c++) { // yaya geçitleri
      const u = COLS[c], v = rowV(u, side, j), cw = 1 / (UPD * Math.cos(v * DEG)); if (!rowOpen(u - 1, side, j) || !rowOpen(u + 1, side, j)) continue;
      for (const k of [-1, 1]) { const uu = u + k * (colW(c) / 2 + 0.28) * cw, vv = rowV(uu, side, j), h = rowW(j) / 2 - 0.1; mask.line([[uu, vv - h / UPD], [uu, vv + h / UPD]], 0.2, MARK, [0.07, 0.09]); }
    }
  }
  // sokak ağaçları, lambalar
  for (const side of [1, -1]) {
    for (let j = 0; j < 6; j++) for (let u = -85; u < 85; u += 1.55) {
      const v = rowV(u, side, j); if (COLS.some((c) => Math.abs(u - c) < 1.5) || !rowOpen(u, side, j)) continue;
      for (const k of [-1, 1]) { const vv = v + (k * (rowW(j) / 2 + 0.17)) / UPD, sl = Math.atan2(rowV(u + 0.5, side, j) - rowV(u - 0.5, side, j), Math.cos(v * DEG));
        if (Math.round(u / 1.55) % 4 === 0) put('lamba', u, vv, sl + (k > 0 ? -1 : 1) * Math.PI / 2 * -1, 1, '#ffffff');
        else if (r.chance(j === 0 || j === 3 ? 0.75 : 0.4)) j === 3 || j === 0 ? tree('palmiye', u, vv, r.range(1.1, 1.6), CITRUS) : tree('portakal', u, vv, r.range(0.45, 0.62), CITRUS); }
    }
    for (let i = 0; i < 620; i++) { // kıyı parkı
      const u = r.range(-86, 86); if (Object.values(BRIDGES).some((b) => Math.abs(b - u) < 1.9)) continue;
      const a = riverHalf(u) + 1.15, b = side * (rowV(u, side, 0) - riverV(u)) * UPD - 0.85; if (b < a) continue;
      tree(r.pick(['agac', 'agac', 'cam', 'portakal', 'palmiye', 'cali']), u, riverV(u) + (side * r.range(a, b)) / UPD, r.range(0.55, 1.15));
    }
    for (let u = -85; u < 85; u += 2.3) { if (Object.values(BRIDGES).some((b) => Math.abs(b - u) < 2)) continue; put('bank', u, riverV(u) + (side * (riverHalf(u) + 1.05)) / UPD, side > 0 ? 0 : Math.PI, 1, '#ffffff'); put('lamba', u + 1, riverV(u + 1) + (side * (riverHalf(u + 1) + 0.42)) / UPD, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0.8, '#ffffff'); }
  }
  // Parklar: Atatürk Parkı ve diğeri
  for (const sp of SPECIAL.filter((s) => s.kind === 'park' && s.id !== 'camii' && s.id !== 'mpark')) {
    const [u0, v0] = [lerp(COLS[sp.c[0]], COLS[sp.c[1] + 1], 0.5), rowV(lerp(COLS[sp.c[0]], COLS[sp.c[1] + 1], 0.5), sp.side, sp.r[0]) + sp.side * 3.2];
    mask.circle(u0, v0, 1.7, PAVED); for (let a = 0; a < 8; a++) mask.line([[u0, v0], [u0 + Math.cos(a * 0.785) * 8.4, v0 + Math.sin(a * 0.785) * 2.7]], 0.3, PAVED);
    for (let i = 0; i < 130; i++) { const u = lerp(COLS[sp.c[0]], COLS[sp.c[1] + 1], r.range(0.06, 0.94)), t = r.range(0.14, 0.86), v = lerp(rowV(u, sp.side, sp.r[0]), rowV(u, sp.side, sp.r[0] + 1), t); if (Math.hypot((u - u0) * 0.75, v - v0) < 2.4) continue; tree(r.pick(['agac', 'agac', 'cam', 'palmiye', 'servi']), u, v, r.range(0.8, 1.5)); }
  }

  // --- Kırsal ---
  const road = (pts, w = 0.7) => { mask.line(pts, w + 0.25, 'rgb(0,90,0)'); mask.line(pts, w, ROAD); };
  for (const c of [1, 5, 9, 13, 17]) road(Array.from({ length: 30 }, (_, i) => [COLS[c], lerp(rowV(COLS[c], -1, 5), -73, i / 29)]), 0.75);
  const back = (u) => -2 + 9 * Math.sin(u * 0.05) + 6 * smooth(100, 150, u) * smooth(-150 + 360, 150, u);
  road(Array.from({ length: 120 }, (_, i) => { const u = lerp(86, 274, i / 119); return [u, lerp(rowV(86, 1, 3), back(u) + 20, smooth(86, 110, u) * smooth(274, 250, u))]; }), 0.8);
  road(Array.from({ length: 120 }, (_, i) => { const u = lerp(86, 274, i / 119); return [u, lerp(rowV(86, -1, 5), -52, smooth(86, 105, u) * smooth(274, 255, u))]; }), 0.8);
  // Güney kutbu: dairesel portakal bahçesi
  mask.circle(0, -89.99, 17, GREEN);
  for (const rr of [14.6, 9.2]) mask.circle(0, -89.99, rr, ROAD, 0.7);
  for (let a = 0; a < 8; a++) mask.line(Array.from({ length: 12 }, (_, i) => [a * 45 + 20, lerp(-73.5, -87.5, i / 11)]), 0.42, PAVED);
  mask.circle(0, -89.99, 2.6, PAVED); mask.circle(0, -89.99, 5.4, PAVED, 0.35);
  for (let rr = 3.4; rr < 14; rr += 0.82) {
    if (Math.abs(rr - 9.2) < 0.75 || Math.abs(rr - 5.4) < 0.45) continue; const n = Math.floor((rr * 6.283) / 0.86);
    for (let i = 0; i < n; i++) { const u = (i / n) * 360; const da = ((((u - 20) % 45) + 45 + 22.5) % 45) - 22.5; if (Math.abs(da * DEG * rr) < 0.45) continue; tree('portakal', u, -90 + rr / UPD, r.range(0.62, 0.8), CITRUS); }
  }
  // dağınık ağaçlar, köyler
  const rockG = new THREE.IcosahedronGeometry(0.5, 3); { const p = rockG.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b2 = p.getY(i), c2 = p.getZ(i), k = 0.85 + 0.5 * noise3(a * 2.1, b2 * 2.1, c2 * 2.1) + 0.16 * noise3(a * 6, b2 * 6, c2 * 6); p.setXYZ(i, a * k, b2 * k * 0.72, c2 * k); } rockG.computeVertexNormals(); }
  sc.type('kaya', rockG, imat('rock'), { maxDist: 75 });
  const rock = (u, v, s) => sc.add('kaya', placed(u, v, heightUV(u, v) - s * 0.08, r() * 6.28, s * r.range(0.7, 1.4), s * r.range(0.6, 1.1), s), r.pick(['#a39a8b', '#b3aa9a', '#8f877a', '#aba08c']));
  for (let i = 0; i < 620; i++) { const a = r() * 6.28, l = r.range(2.9, 8.6); rock(CASTLE.u + (Math.cos(a) * l) / UPD / 0.97, CASTLE.v + (Math.sin(a) * l) / UPD, r.range(0.14, 0.85) * (1.2 - l / 14)); }
  for (let i = 0; i < 520; i++) rock(ANAVARZA.u + r.range(-12, 12), ANAVARZA.v + r.range(-3, 11), r.range(0.1, 0.65));
  for (let i = 0; i < 320; i++) rock(VARDA_U + r.range(-14, 14), r.range(29, 60), r.range(0.15, 0.8));
  const free = (u, v, m = 1) => { const d = dirOf(u, v); if (riverDist(u, v) < m || ((u < -80 || u > 160) && lakeDist(d) < 1.6 + m) || (u > 95 && lagoonDist(d) < m)) return false; if (Math.abs(v - RAIL_V) * UPD < 1.3 + m) return false; if (Math.abs(wrapU(u - VARDA_U)) * UPD * 0.74 < 11 && v > 26 && v < 64) return false; if (Math.abs(wrapU(u - KAPI.u)) * UPD * 0.93 < 10 && Math.abs(v - KAPI.v) * UPD < 8.4) return false; return !(Math.abs(u) < 90 && Math.abs(v) < 43.5); };
  const randUV = () => { const y = r.range(-0.96, 1); return [r.range(-180, 180), Math.asin(y) / DEG]; };
  for (let i = 0; i < 9000; i++) {
    const [u, v] = randUV(); if (v < -72.5 || !free(u, v)) continue; const d = dirOf(u, v), m = mountainMask(d, u, v), h = heightUV(u, v), k = noise3(d.x * 7, d.y * 7, d.z * 7);
    if (m > 0.2 && r.chance(0.3)) rock(u, v, r.range(0.2, 0.9));
    if (m > 0.12) { if (h > 7.2 || k < -0.12) continue; tree(r.chance(0.65) ? 'servi' : 'cam', u, v, r.range(0.65, 1.2), DARKS); }
    else if (k > 0.2 || r.chance(0.12)) tree(r.pick(['agac', 'cam', 'cali', 'servi', 'portakal']), u, v, r.range(0.5, 1.05), GREENS);
  }
  const villages = [[118, 26, 26], [165, 4, 22], [-172, -34, 24], [128, -58, 20], [-138, -34, 26], [-108, -48, 20], [100, 12, 20], [-150, 22, 20], [160, -46, 18], [-96, 32, 18], [45, -58, 16], [-45, -60, 16], [5, -57, 12]];
  for (const [vu, vv, n] of villages) for (let i = 0; i < n; i++) {
    const a = r() * 6.28, l = Math.sqrt(r()) * 4.4, u = vu + (Math.cos(a) * l) / UPD / Math.cos(vv * DEG), v = vv + (Math.sin(a) * l) / UPD; if (!free(u, v, 0.8)) continue;
    if (Math.abs(heightUV(u + 0.8, v) - heightUV(u - 0.8, v)) + Math.abs(heightUV(u, v + 0.8) - heightUV(u, v - 0.8)) > 0.9) continue;
    building(u, v, r() * 6.28, r.range(0.7, 1.1), r.range(0.6, 0.85), r.range(0.45, 0.82), 2, r.pick(OLD)); tree('agac', u + 1.1, v + 0.4, r.range(0.6, 1));
  }
}
