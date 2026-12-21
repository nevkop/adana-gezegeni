import * as THREE from 'three';
import { R, DEG, UPD, rng, lerp, clamp, smooth, noise3, dirOf, frameAt, placed, localToUV } from '../core/math.js';
import { rowV, heightUV, PARK_U, KAPI, kapiC, kapiRidge, padOf } from '../core/layout.js';
import { Builder } from '../core/builder.js';
import { mat } from '../core/materials.js';

const TAU = Math.PI * 2, PAVED = 'rgb(0,255,0)', GREEN = 'rgb(0,0,255)';
const PV = rowV(PARK_U, -1, 1), PK = 1 / (UPD * Math.cos(PV * DEG));
/** Park düzlemi: x doğu (camiye doğru), z güney; caddelerin kıvrımını izler */
export const parkPoint = (x, z) => { const u = PARK_U + x * PK; return [u, rowV(u, -1, 1) - z / UPD]; };

// === Merkez Park ===
function parkGeo() {
  const b = new Builder(), r = rng(41), KERB = '#b9b1a2', WATER = '#3f8f98';
  // fıskiyeli kanallar
  const canal = (x0, x1, z, w, gaps) => {
    const n = Math.round((x1 - x0) / 0.5); for (let i = 0; i < n; i++) { const x = lerp(x0, x1, (i + 0.5) / n), l = (x1 - x0) / n; b.box('pool', WATER, l, 0.03, w, x, 0.02, z); for (const k of [-1, 1]) b.box('ashlar', KERB, l, 0.108, 0.05, x, 0, z + k * (w / 2 + 0.02)); }
    for (const x of [x0, x1]) b.box('ashlar', KERB, 0.05, 0.108, w + 0.09, x, 0, z);
    for (let x = x0 + 0.2; x < x1 - 0.1; x += 0.24) { if (gaps.some((g) => Math.abs(g - x) < 0.5)) continue; const k = Math.round(x / 0.24) % 2 ? 1 : -1, e = w / 2, h = r.range(0.2, 0.27); b.tube('jet', '#eef7fa', [[x, 0.08, z + k * e], [x, 0.08 + h * 0.8, z + k * e * 0.55], [x, 0.08 + h, z], [x, 0.08 + h * 0.6, z - k * e * 0.5], [x, 0.05, z - k * e * 0.85]], 0.0042, 14, 3); }
    for (const g of gaps) bridge(g, z, w + 0.5);
  };
  const bridge = (x, z, L, rot = 0) => b.at(x, 0, z, rot, () => { const top = (t) => 0.03 + 0.15 * Math.sin(Math.PI * t), N = 12; for (let i = 0; i < N; i++) { const t = (i + 0.5) / N, a = Math.atan2(top((i + 1) / N) - top(i / N), L / N); b.add('wood', '#9c6f3c', new THREE.BoxGeometry(0.5, 0.025, L / N + 0.01), 0, top(t), lerp(-L / 2, L / 2, t), -a); for (const k of [-1, 1]) { b.add('wood', '#a87a44', new THREE.BoxGeometry(0.025, 0.02, L / N + 0.01), k * 0.24, top(t) + 0.13, lerp(-L / 2, L / 2, t), -a); b.box('wood', '#8d6233', 0.016, 0.13, 0.016, k * 0.24, top(t), lerp(-L / 2, L / 2, t)); } } });
  canal(-10.6, 10.2, 3.75, 0.62, [-7, 0, 6.5]); canal(-10.2, 3.4, 1.35, 0.5, [-3.6, 1.2]);
  // gölet: kaya kıyı, adacık, ahşap köprü
  const PX = -6.6, PZ = -2.6, edge = (a) => 1 + 0.16 * Math.sin(a * 2 + 1) + 0.1 * Math.sin(a * 3), s = new THREE.Shape(); for (let i = 0; i <= 48; i++) { const a = (i / 48) * TAU, q = [Math.cos(a) * 2.5 * edge(a), Math.sin(a) * 1.15 * edge(a)]; i ? s.lineTo(...q) : s.moveTo(...q); }
  b.add('pool', '#4c7568', new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), PX, 0.035, PZ);
  const stone = (x, z, q) => b.add('rock', r.pick(['#9d968a', '#b0a798', '#857e73']), new THREE.IcosahedronGeometry(q, 1), x, q * 0.25, z, r() * 3, r() * 3, 0, 1.3, 0.8, 1);
  for (let i = 0; i < 62; i++) { const a = (i / 62) * TAU + r.range(-0.03, 0.03); stone(PX + Math.cos(a) * 2.54 * edge(-a), PZ + Math.sin(a) * 1.18 * edge(-a), r.range(0.09, 0.17)); }
  for (let i = 0; i < 12; i++) stone(PX + 0.9 + r.range(-0.4, 0.4), PZ + r.range(-0.22, 0.22), r.range(0.08, 0.15));
  bridge(PX - 0.7, PZ, 2.9);
  // yerküre heykeli
  b.cyl('marble', '#d8d4ca', 1.05, 1.1, 0.07, 6.4, 0, 0, 40); b.cyl('marble', '#e4e1da', 0.16, 0.3, 0.2, 6.4, 0.07, 0, 20); b.ball('globe', '#5fa0c4', 0.55, 6.4, 0.78, 0, 1, 1, 1, 48);
  // amfi tiyatro (nehre bakar)
  const pr = []; for (let i = 0; i < 8; i++) pr.push(new THREE.Vector2(0.95 + i * 0.17, i * 0.075), new THREE.Vector2(0.95 + i * 0.17, (i + 1) * 0.075)); pr.push(new THREE.Vector2(2.35, 0.6), new THREE.Vector2(2.35, 0));
  b.add('concrete', '#c2b9a7', new THREE.LatheGeometry(pr, 40, -Math.PI / 2, Math.PI), 3.1, 0.01, -3.3); for (const a of [-0.9, 0, 0.9]) for (let i = 0; i < 8; i++) b.box('concrete', '#8d8577', 0.16, 0.038, 0.1, 3.1 + Math.sin(a) * (1.0 + i * 0.17), i * 0.075 + 0.04, -3.3 + Math.cos(a) * (1.0 + i * 0.17), a);
  b.box('wood', '#7a5a3c', 1.7, 0.09, 0.7, 3.1, 0, -3.95); for (const k of [-1, 1]) for (const z of [-4.25, -3.65]) b.box('metal', '#555b5e', 0.035, 0.85, 0.035, 3.1 + k * 0.82, 0.09, z); b.box('metal', '#666c70', 1.8, 0.05, 0.75, 3.1, 0.94, -3.95);
  // çardaklar ve çiçek tarhları
  for (const [x, z] of [[-10, -0.95], [9.6, -1.4], [9.2, 2.2]]) { for (const a of [-1, 1]) for (const c of [-1, 1]) b.box('wood', '#6c4a2c', 0.03, 0.34, 0.03, x + a * 0.26, 0, z + c * 0.26); b.add('tile', '#8d5a45', new THREE.ConeGeometry(0.5, 0.2, 4).rotateY(Math.PI / 4), x, 0.44, z); b.box('wood', '#8a6238', 0.42, 0.02, 0.1, x, 0.09, z); }
  for (let i = 0; i < 460; i++) { const k = r.pick([-1, 1]), x = r.range(-10, 4.8), g = r.chance(0.55); b.ball('plain', g ? r.pick(['#33481f', '#3d5426', '#2c401c']) : ['#8c2a30', '#b08a34', '#c4bcae', '#74406e'][Math.floor(x + 20) % 4], g ? r.range(0.016, 0.03) : r.range(0.007, 0.012), x, g ? 0.012 : 0.034, k * r.range(0.56, 0.7), 1, 0.7, 1, 5); }
  return b.build({ map: parkPoint });
}
/** Park saat kulesi: sarı gövde, çift saçaklı külah; saat gerçek zamanı gösterir */
function parkSaati() {
  const b = new Builder(), Y = '#d8c184', W = 0.62; b.box('ashlar', '#a89f8c', 1.1, 0.12, 1.1, 0, -0.02, 0);
  for (let i = 0; i < 9; i++) { const w = W - i * 0.012; b.box('plaster', i % 2 ? Y : '#cdb476', w, 0.42, w, 0, 0.1 + i * 0.42, 0); b.box('marble', '#e6dcc4', w + 0.035, 0.03, w + 0.035, 0, 0.1 + i * 0.42, 0); for (let s = 0; s < 4; s++) b.at(0, 0, 0, s * Math.PI / 2, () => b.box('glass', '#28302f', 0.1, 0.22, 0.012, 0, 0.21 + i * 0.42, w / 2)); }
  b.box('marble', '#e6dcc4', 0.72, 0.05, 0.72, 0, 3.88, 0); b.box('plaster', Y, 0.6, 0.55, 0.6, 0, 3.93, 0);
  const roof = (w, h, y) => { b.add('tile', '#8f4f3c', new THREE.ConeGeometry(w * 0.707, h, 4).rotateY(Math.PI / 4), 0, y + h / 2, 0); b.box('wood', '#5a3a26', w * 0.98, 0.025, w * 0.98, 0, y - 0.02, 0); }; roof(1.16, 0.3, 4.5); b.box('plaster', Y, 0.34, 0.3, 0.34, 0, 4.62, 0); roof(0.8, 0.42, 4.92); b.cyl('gold', '#c9a24a', 0.008, 0.012, 0.35, 0, 5.3, 0, 6);
  const g = b.build(), hands = [], hm = new THREE.MeshStandardMaterial({ color: '#15110c' });
  for (let s = 0; s < 4; s++) { const f = new THREE.Group(), c = new Builder(), z = 0.305, y = 4.21; f.rotation.y = s * Math.PI / 2; c.add('glow', '#d9d0bb', new THREE.CircleGeometry(0.2, 32), 0, y, z); c.add('metal', '#2a2622', new THREE.TorusGeometry(0.2, 0.009, 6, 32), 0, y, z); f.add(c.build()); for (const [w, l] of [[0.022, 0.11], [0.013, 0.16]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, l, 0.005).translate(0, l * 0.42, 0), hm); m.position.set(0, y, z + (l > 0.13 ? 0.012 : 0.007)); f.add(m); hands.push([m, l > 0.13]); } g.add(f); }
  g.userData.tick = () => { const d = new Date(), m = d.getMinutes() + d.getSeconds() / 60, h = (d.getHours() % 12) + m / 60; for (const [o, min] of hands) { o.rotation.z = -(min ? m / 60 : h / 12) * TAU; o.updateMatrix(); o.matrixWorldNeedsUpdate = true; } }; return g;
}

// === Gar önündeki buharlı lokomotif (TCDD 3315) ===
function lokomotif() {
  const b = new Builder(), K = '#17181a', D = '#101113', RED = '#b3261c', WH = '#e4e0d8'; // ön yüz -x
  b.box('rock', '#a79f92', 1.75, 0.17, 0.5, 0.02, -0.14, 0); for (let i = 0; i < 15; i++) b.box('wood', '#4b3a2c', 0.06, 0.03, 0.36, -0.78 + i * 0.114, 0.02, 0); for (const k of [-1, 1]) b.box('metal', '#5d5f61', 1.7, 0.03, 0.022, 0.02, 0.045, k * 0.11);
  b.push(0, 0.075, 0);
  const cx = (kind, c, rad, len, x, y, z = 0, seg = 28) => b.add(kind, c, new THREE.CylinderGeometry(rad, rad, len, seg).rotateZ(Math.PI / 2), x, y, z);
  cx('paint', K, 0.118, 0.7, -0.2, 0.335); cx('paint', D, 0.124, 0.17, -0.5, 0.335); for (const x of [-0.41, -0.2, 0.0]) cx('metal', '#2b2d2f', 0.121, 0.012, x, 0.335);
  b.add('paint', D, new THREE.SphereGeometry(0.112, 24, 8, 0, TAU, 0, Math.PI / 2).rotateZ(Math.PI / 2), -0.585, 0.335, 0, 0, 0, 0, 0.35, 1, 1); b.add('metal', '#3a3c3e', new THREE.TorusGeometry(0.1, 0.007, 6, 28).rotateY(Math.PI / 2), -0.588, 0.335, 0); b.box('metal', '#3a3c3e', 0.012, 0.012, 0.15, -0.628, 0.33, 0);
  b.lathe('paint', D, [[0.042, 0], [0.04, 0.14], [0.05, 0.145], [0.05, 0.16], [0.03, 0.16]], -0.5, 0.44, 0, 20); b.box('paint', RED, 0.006, 0.03, 0.07, -0.552, 0.55, 0);
  for (const [x, q] of [[-0.27, 0.062], [-0.09, 0.05]]) { b.cyl('paint', K, q, q + 0.006, 0.075, x, 0.44, 0, 20); b.dome('paint', K, q, x, 0.515, 0, 0.7, 20); }
  for (const k of [-1, 1]) {
    b.box('paint', K, 0.5, 0.17, 0.075, -0.06, 0.165, k * 0.145); for (let i = 0; i < 16; i++) for (const y of [0.175, 0.325]) b.ball('metal', '#303234', 0.0035, -0.3 + i * 0.032, y, k * 0.184, 1, 1, 1, 4);
    b.cyl('metal', '#26282a', 0.02, 0.024, 0.16, -0.4, 0.23, k * 0.14, 10); for (let i = 0; i < 6; i++) b.cyl('metal', '#3a3d3f', 0.029, 0.029, 0.006, -0.4, 0.245 + i * 0.014, k * 0.14, 10);
    b.box('paint', D, 0.15, 0.1, 0.07, -0.42, 0.055, k * 0.15); cx('paint', K, 0.05, 0.16, -0.42, 0.1, k * 0.16, 16); b.box('paint', '#c39a35', 0.05, 0.06, 0.004, -0.4, 0.08, k * 0.212);
    for (const x of [-0.24, -0.02, 0.2]) { // kırmızı tekerlek, beyaz bandaj
      b.add('paint', WH, new THREE.TorusGeometry(0.088, 0.01, 8, 30), x, 0.095, k * 0.125); b.add('paint', RED, new THREE.TorusGeometry(0.075, 0.009, 6, 26), x, 0.095, k * 0.125); b.add('paint', RED, new THREE.CylinderGeometry(0.02, 0.02, 0.03, 12).rotateX(Math.PI / 2), x, 0.095, k * 0.128); for (let i = 0; i < 6; i++) b.add('paint', RED, new THREE.BoxGeometry(0.15, 0.009, 0.01), x, 0.095, k * 0.125, 0, 0, (i * Math.PI) / 6); b.add('paint', RED, new THREE.CircleGeometry(0.036, 12, 0, Math.PI), x, 0.095, k * 0.134);
    }
    b.box('paint', RED, 0.5, 0.016, 0.01, -0.02, 0.062, k * 0.15); b.box('metal', '#d9d9d6', 0.42, 0.014, 0.01, -0.16, 0.1, k * 0.163); b.box('metal', '#e8e6e0', 0.05, 0.05, 0.02, -0.25, 0.085, k * 0.166); cx('paint', RED, 0.014, 0.2, 0.28, 0.17, k * 0.13, 8);
    b.box('paint', K, 0.32, 0.26, 0.012, 0.35, 0.16, k * 0.17); for (const x of [0.27, 0.39]) { b.box('metal', '#3a3c3e', 0.085, 0.085, 0.004, x, 0.315, k * 0.177); b.box('glass', '#59676a', 0.07, 0.07, 0.006, x, 0.322, k * 0.178); }
    for (const [y, h, w] of [[0.255, 0.04, 0.032], [0.224, 0.022, 0.036], [0.19, 0.022, 0.03]]) b.box('paint', RED, w, h, 0.005, 0.33, y, k * 0.179); b.add('paint', WH, new THREE.TorusGeometry(0.009, 0.003, 5, 16, 4.6), 0.33, 0.276, k * 0.183);
    b.box('metal', '#2c2e30', 0.02, 0.18, 0.01, 0.5, 0.0, k * 0.16); for (const y of [0.02, 0.07]) b.box('metal', '#2c2e30', 0.1, 0.008, 0.05, 0.46, y, k * 0.165);
    cx('paint', D, 0.017, 0.1, -0.7, 0.13, k * 0.105, 12); cx('paint', WH, 0.034, 0.01, -0.75, 0.13, k * 0.105, 20); cx('paint', D, 0.017, 0.07, 0.68, 0.13, k * 0.105, 12); cx('paint', K, 0.034, 0.01, 0.72, 0.13, k * 0.105, 20); b.ball('glow', '#d8d2bd', 0.018, -0.66, 0.2, k * 0.1, 0.5, 1, 1, 10);
  }
  b.box('paint', K, 1.22, 0.022, 0.36, -0.03, 0.148, 0); b.box('paint', D, 0.95, 0.09, 0.15, 0, 0.06, 0); b.box('paint', RED, 0.03, 0.055, 0.35, -0.65, 0.105, 0); b.box('paint', RED, 0.03, 0.055, 0.35, 0.64, 0.105, 0);
  b.box('paint', K, 0.012, 0.29, 0.34, 0.195, 0.16, 0); b.box('paint', K, 0.012, 0.29, 0.34, 0.505, 0.16, 0); b.add('paint', '#232527', new THREE.CylinderGeometry(0.235, 0.235, 0.38, 20, 1, false, Math.PI - 0.83, 1.66).rotateX(Math.PI / 2).rotateY(Math.PI / 2), 0.35, 0.26, 0); b.box('paint', K, 0.13, 0.19, 0.33, 0.57, 0.16, 0);
  b.pop(); return b.build();
}

// === Kapıkaya Kanyonu ===
const FLOOR = 0.3, kapiAt = (x, y, z, out) => { const [u, v] = localToUV(KAPI.u, KAPI.v, x, z); return dirOf(u, v, out).multiplyScalar(R + y); };
function kapikaya() {
  const g = new THREE.Group(), N = 150, M = 44, SH = 8, p = new THREE.Vector3(), q = new THREE.Vector3(), W1 = new THREE.Color('#c08d5e'), W2 = new THREE.Color('#96918a'), W3 = new THREE.Color('#5f5a54'), W4 = new THREE.Color('#6c7043'), c = new THREE.Color();
  for (const k of [-1, 1]) {
    const pos = [], loc = [], col = [], uv = [], idx = [], row = M + SH + 1;
    for (let i = 0; i <= N; i++) {
      const z = lerp(-7.4, 4.75, i / N), cz = kapiC(z), rd = kapiRidge(cz + k * 1.75, z), T = FLOOR - 0.25 + rd + 0.35 * smooth(0.1, 1, rd), H = Math.max(0, T - FLOOR), amp = smooth(0.2, 1.8, H);
      const w = (t, y) => 1.0 + 0.12 * noise3(z * 0.7, k * 9, 1) + amp * (0.34 * t ** 1.6 + 0.3 * noise3(z * 0.9, y * 0.35, k * 5) + 0.16 * noise3(z * 2.7, y * 0.6, k * 3) + 0.07 * noise3(z * 7, y * 1.5, k) + 0.4 * Math.exp(-(((y - 0.75) / 0.42) ** 2)) * smooth(-0.1, 0.4, noise3(z * 0.55 + 3, k * 4, 2)) + 0.45 * Math.exp(-(((t - 0.62) / 0.13) ** 2)) * smooth(0.05, 0.45, noise3(z * 0.6 + 9, k * 6, 5)));
      let dx = 0; for (let j = 0; j < row; j++) {
        let y; if (j <= M) { const t = j / M; y = FLOOR - 0.5 + (T - FLOOR + 0.5) * t; dx = Math.max(0.86, w(t, y)); } else { const e = (j - M) / SH, d1 = lerp(Math.max(0.86, w(1, T)), 2.75, e); dx = d1; y = lerp(T, FLOOR + kapiRidge(cz + k * d1, z) + (e === 1 || rd < 0.4 ? -0.25 : 0.1), smooth(0, 0.4, e)) + (0.16 * noise3(z * 1.7, d1 * 1.7, 4) + 0.07 * noise3(z * 4.5, d1 * 4.5, 4)) * Math.sin(Math.PI * Math.min(1, e + 0.15)) * smooth(0.2, 1.2, rd); }
        kapiAt(cz + k * dx, y, z, p); pos.push(p.x, p.y, p.z); uv.push(z, y); loc.push(cz + k * dx, y, z);
        const t = Math.min(1, j / M), o = clamp(0.5 + 1.1 * noise3(z * 0.55, y * 0.45, k * 7) + 0.35 * (t - 0.45)), st = smooth(0.12, 0.5, noise3(z * 6.5, y * 0.35, k * 2 + 8)); c.copy(W2).lerp(W1, o * (j > M ? 0.2 : 1)).lerp(W3, st * 0.55 * amp); if (j > M) c.lerp(W4, smooth(-0.05, 0.3, noise3(z * 0.8, dx * 0.8, k + 6)) * smooth(2.6, 4, y) * 0.8); col.push(c.r, c.g, c.b);
      }
      if (i < N) for (let j = 0; j < row - 1; j++) { const a = i * row + j, d = a + row; k > 0 ? idx.push(a, d, a + 1, d, d + 1, a + 1) : idx.push(a, a + 1, d, d, a + 1, d + 1); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    // normaller vadiye baksın
    const nn = geo.attributes.normal, m = Math.floor(N / 2) * row + (M >> 1); p.fromBufferAttribute(geo.attributes.position, m); kapiAt(kapiC(lerp(-7.4, 4.75, 0.5)), 2, lerp(-7.4, 4.75, 0.5), q).sub(p); if (q.dot(new THREE.Vector3().fromBufferAttribute(nn, m)) < 0) for (let i = 0; i < nn.array.length; i++) nn.array[i] *= -1;
    // duvar kaplaması yerel (u: vadi boyu, v: yükseklik) koordinatla döşenir
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(loc, 3)); lg.setIndex(idx); lg.computeVertexNormals(); const aN = lg.attributes.normal; if (aN.getX(m) * k > 0) for (let i = 0; i < aN.array.length; i++) aN.array[i] *= -1; geo.setAttribute('aP', lg.attributes.position); geo.setAttribute('aN', aN);
    geo.computeBoundingSphere(); const mesh = new THREE.Mesh(geo, mat('rock', true)); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
  }
  // Çakıt çayı, yürüyüş yolu ve korkuluk
  const b = new Builder(), r = rng(77), map = (x, z) => localToUV(KAPI.u, KAPI.v, x, z);
  for (let i = 0; i < 46; i++) {
    const z0 = lerp(-7.3, 7.6, i / 46), z1 = lerp(-7.3, 7.6, (i + 1) / 46), z = (z0 + z1) / 2, x = kapiC(z), a = Math.atan2(kapiC(z1) - kapiC(z0), z1 - z0), l = Math.hypot(z1 - z0, kapiC(z1) - kapiC(z0)) + 0.04;
    b.box('pool', '#8f957d', 0.82 + 0.1 * Math.sin(i), 0.03, l, x - 0.22, FLOOR + 0.02, z, a);
    if (z < 6.8) { b.box('ashlar', '#b9a88c', 0.5, 0.16, l, x + 0.58, FLOOR - 0.04, z, a); b.box('wood', '#7c4f2e', 0.016, 0.018, l, x + 0.35, FLOOR + 0.24, z, a); b.box('wood', '#7c4f2e', 0.014, 0.014, l, x + 0.35, FLOOR + 0.18, z, a); for (const e of [-0.08, 0.08]) b.box('wood', '#8d7a58', 0.02, 0.13, 0.02, x + 0.35, FLOOR + 0.12, z + e); }
  }
  for (let i = 0; i < 120; i++) { const z = r.range(-7, 7.4), x = kapiC(z) + (r.chance(0.6) ? -r.range(0.6, 0.85) : r.range(0.14, 0.26)), s = r.range(0.04, 0.13); b.add('rock', r.pick(['#a59d90', '#c0b4a0', '#8a8379']), new THREE.IcosahedronGeometry(s, 1), x, FLOOR + s * 0.3, z, r() * 3, r() * 3, 0, 1.2, 0.8, 1); }
  g.add(...b.build({ map }).children); return g;
}

/** Üç yeni yer: yapıları kurar, zemini boyar, ağaç ve insan serper */
export function buildExtras(sc, mask, { addAt, tree, raise, group, ticks, GREENS, CITRUS, DARKS }) {
  const r = rng(909), PEOPLE = ['#6f2f2a', '#33475c', '#cfc9bb', '#33443c', '#8a7a55', '#55665e', '#e2dfd6', '#2b2b2d', '#7f8c98'], extra = [];
  const P = (x, z) => parkPoint(x, z), line = (pts, w, c = PAVED) => mask.line(pts.map(([x, z]) => P(x, z)), w, c), seg = (a, b, n = 24) => Array.from({ length: n + 1 }, (_, i) => [lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n)]);
  // --- Merkez Park ---
  line(seg([-11.4, 0], [11.4, 0], 40), 0.95); line(seg([-11.4, 4.35], [11.2, 4.35], 40), 0.4); line(seg([-10.6, 1.85], [10.6, 1.85], 40), 0.32); line(seg([-7, 4.7], [-7, 0]), 0.42); line(seg([0, 4.7], [0, 0]), 0.42); line(seg([6.5, 4.7], [6.5, 0]), 0.42); line(seg([-3.6, 1.9], [-3.6, -4.8]), 0.42); line(seg([0.6, 0], [0.6, -4.8]), 0.36);
  line(Array.from({ length: 40 }, (_, i) => { const a = (i / 39) * TAU; return [-6.6 + Math.cos(a) * 3.35, -2.55 + Math.sin(a) * 1.85]; }), 0.3); line(Array.from({ length: 30 }, (_, i) => [lerp(5.6, 10.6, i / 29), -2.6 + 1.1 * Math.sin(i * 0.3)]), 0.3);
  mask.circle(...P(6.4, 0), 1.55, PAVED); mask.circle(...P(3.1, -3.3), 1.05, PAVED); mask.circle(...P(-1.5, -2.5), 0.95, PAVED);
  const pg = parkGeo(); pg.traverse((o) => { o.matrixAutoUpdate = false; }); group.add(pg);
  const [tu, tv] = P(-1.5, -2.5), saat = addAt(parkSaati(), tu, tv, heightUV(tu, tv) + 0.02, 0, 0.6, 5.2); ticks.push(saat.userData.tick); raise(...P(6.4, 0), 0.6, 1.4); raise(...P(3.1, -2.4), 1.6, 0.8);
  const pt = (t, x, z, s, pal) => tree(t, ...P(x, z), s, pal), clear = (x, z) => Math.abs(z) > 0.75 && Math.hypot((x + 6.6) / 3.7, (z + 2.55) / 2.15) > 1 && Math.hypot(x - 3.1, z + 3) > 2.7 && Math.hypot(x + 1.5, z + 2.5) > 1.05 && Math.hypot(x - 6.4, z) > 1.7 && [-7, 0, 6.5].every((q) => Math.abs(x - q) > 0.4) && Math.abs(x + 3.6) > 0.4 && Math.abs(z - 3.75) > 0.55 && Math.abs(z - 1.6) > 0.7;
  for (let x = -10.6; x < 10.8; x += 0.95) { if (Math.abs(x - 6.4) < 1.9 || [-7, 0, -3.6, 0.6].some((q) => Math.abs(q - x) < 0.45)) continue; for (const k of [-1, 1]) pt('portakal', x, k * 0.95, 0.62, CITRUS); }
  for (let x = -10.8; x < 10.9; x += 0.8) if ([-7, 0, 6.5].every((q) => Math.abs(q - x) > 0.4)) pt(Math.round(x / 0.8) % 3 ? 'servi' : 'palmiye', x, 4.62, Math.round(x / 0.8) % 3 ? 0.42 : 1.35, DARKS);
  for (let i = 0; i < 150; i++) { const x = r.range(-11, 11), z = r.range(-4.7, 3.2); if (!clear(x, z) || (z > 2 && x > -6 && x < 6)) continue; pt(r.pick(['agac', 'cam', 'palmiye', 'agac', 'servi']), x, z, r.range(0.7, 1.35), GREENS); }
  for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU; pt(i % 5 ? 'cali' : 'palmiye', -6.6 + Math.cos(a) * 2.95, -2.6 + Math.sin(a) * 1.52, i % 5 ? r.range(0.22, 0.4) : 1.3, GREENS); }
  for (let x = -10; x < 11; x += 1.9) for (const k of [-1, 1]) { const [u, v] = P(x, k * 0.6); sc.add('lamba', placed(u, v, heightUV(u, v), k > 0 ? Math.PI / 2 : -Math.PI / 2, 0.75)); const [bu, bv] = P(x + 0.95, k * 0.58); sc.add('bank', placed(bu, bv, heightUV(bu, bv), k > 0 ? Math.PI : 0, 1)); }
  extra.push((add) => { for (let i = 0; i < 130; i++) { const [x, z] = r.pick([[r.range(-11, 11), r.range(-0.4, 0.4)], [r.range(-11, 11), r.range(-0.4, 0.4)], [r.range(-10, 10), r.range(1.75, 1.95)], [r.range(-10, 10), r.range(4.25, 4.45)], [6.4 + r.range(-1.4, 1.4), r.pick([-1, 1]) * r.range(1.12, 1.4)], [-3.6 + r.range(-0.12, 0.12), r.range(-4.6, -0.6)]]); if (Math.hypot(x - 6.4, z) < 1.12) continue; const [u, v] = P(x, z); add(u, v, r() * TAU, r.range(0.9, 1.08), r.pick(PEOPLE)); } });
  // --- Lokomotif ---
  const ga = padOf('gar'), [lu, lv] = localToUV(ga.u, ga.v, 1.5, 4.7); mask.circle(lu, lv, 1.75, 'rgb(0,90,0)'); mask.circle(lu, lv, 1.6, GREEN); addAt(lokomotif(), lu, lv, heightUV(lu, lv), 0.12, 0.8, 0.6);
  for (const [x, z] of [[-1.35, -0.55], [-0.75, -1.15], [0.8, -1.15], [1.4, -0.5]]) { const [u, v] = localToUV(lu, lv, x, z); tree('palmiye', u, v, r.range(1.5, 1.9), CITRUS); }
  extra.push((add) => { for (let i = 0; i < 26; i++) { const a = r() * TAU, l = r.range(1.85, 3), [u, v] = localToUV(lu, lv, Math.cos(a) * l * 1.3, Math.sin(a) * l * 0.8); add(u, v, r() * TAU, r.range(0.9, 1.08), r.pick(PEOPLE)); } });
  // --- Kapıkaya ---
  const kg = kapikaya(); kg.traverse((o) => { o.matrixAutoUpdate = false; }); group.add(kg); const K = (x, z) => localToUV(KAPI.u, KAPI.v, x, z);
  for (let i = 0; i < 330; i++) { const x = r.range(-9.4, 9.4), z = r.range(-7.6, 7), dx = Math.abs(x - kapiC(z)); if (dx < 2.7) continue; const [u, v] = K(x, z); r.chance(0.55) ? tree('cali', u, v, r.range(0.18, 0.5), DARKS) : r.chance(0.6) ? tree(r.pick(['cam', 'agac']), u, v, r.range(0.3, 0.62), DARKS) : sc.add('kaya', placed(u, v, heightUV(u, v) - 0.03, r() * TAU, r.range(0.12, 0.5)), r.pick(['#a39a8b', '#b3aa9a', '#aba08c'])); }
  for (let i = 0; i < 70; i++) { const z = r.range(-5.6, 2.6), k = r.pick([-1, 1]), dx = r.range(1.7, 2.5), x = kapiC(z) + k * dx, [u, v] = K(x, z), h = kapiRidge(x, z); if (h < 0.8) continue; sc.add(r.chance(0.7) ? 'cali' : 'cam', placed(u, v, FLOOR + h + 0.02, r() * TAU, r.range(0.2, 0.5)), r.pick(DARKS)); }
  extra.push((add) => { for (let i = 0; i < 16; i++) { const z = r.range(-6, 6.4), [u, v] = K(kapiC(z) + 0.6 + r.range(-0.08, 0.08), z); add(u, v, (r.chance(0.5) ? 1 : -1) * Math.PI / 2, r.range(0.9, 1.08), r.pick(PEOPLE), FLOOR + 0.12); } });
  return { people: (add) => extra.forEach((f) => f(add)) };
}
