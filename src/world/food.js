import * as THREE from 'three';
import { rng, noise3, lerp, localToUV, placed } from '../core/math.js';
import { padOf, heightUV } from '../core/layout.js';
import { Builder } from '../core/builder.js';
import { CITRUS } from './trees.js';

const TAU = Math.PI * 2;
function deform(g, fn) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = fn(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, q[0], q[1], q[2]); } g.computeVertexNormals(); return g; }
/** Adana kebap: zırhla çekilmiş kıymanın şişteki parmak izleri */
function kebabGeo(L, w = 0.24, flat = 0.55, seed = 0) {
  const n = 120, m = 22, g = new THREE.CylinderGeometry(1, 1, 1, m, n, false); g.rotateZ(Math.PI / 2);
  return deform(g, (x, y, z) => { const t = x * 2, e = Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 7)), k = 1 + 0.13 * Math.abs(Math.sin(x * L * 6.2)) + 0.13 * noise3(x * L * 3, y * 2 + seed, z * 2); return [x * L, y * w * flat * e * k, z * w * e * k + 0.03 * Math.sin(x * L * 2 + seed)]; });
}
function lavash(rx, rz, seed) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 64, 1); const top = new THREE.CircleGeometry(1, 64, 0, TAU); void top; g.dispose();
  const s = new THREE.PlaneGeometry(2, 2, 56, 56).rotateX(-Math.PI / 2);
  return deform(s, (x, y, z) => { const l = Math.hypot(x, z), q = Math.max(Math.abs(x), Math.abs(z)) || 1, k = l > 0 ? q / l : 1; const X = x * k, Z = z * k, r = Math.hypot(X, Z), rim = 1 + 0.05 * noise3(X * 2, Z * 2, seed); return [X * rx * rim, 0.07 * noise3(X * 4, Z * 4, seed) + 0.05 * Math.max(0, noise3(X * 9, Z * 9, seed + 3)) + (r > 0.9 ? 0.03 : 0), Z * rz * rim]; });
}
function plate(b, kind, color, r, x, y, z, sx = 1, rim = 0.12) {
  b.add(kind, color, new THREE.LatheGeometry([[0, 0], [r * 0.62, 0], [r * 0.7, 0.02], [r * 0.94, rim], [r, rim + 0.012], [r, rim + 0.03], [r * 0.93, rim + 0.022], [r * 0.68, 0.055], [0, 0.05]].map((p) => new THREE.Vector2(...p)), 64), x, y, z, 0, 0, 0, sx, 1, 1);
}
const pedestal = (b, r, x, z, sx = 1) => { b.add('marble', '#cfc4ae', new THREE.CylinderGeometry(r * 0.8, r * 0.86, 0.34, 48), x, 0.1, z, 0, 0, 0, sx, 1, 1); b.add('marble', '#ded4bf', new THREE.CylinderGeometry(r * 0.86, r * 0.82, 0.06, 48), x, 0.29, z, 0, 0, 0, sx, 1, 1); };
const tomato = (b, x, y, z, s, ry = 0) => { b.add('veg', '#c8230e', new THREE.SphereGeometry(s, 24, 12, 0, TAU, 0, Math.PI / 2), x, y, z, Math.PI, ry, 0.1, 1, 0.75, 1); b.add('veg', '#d94a24', new THREE.CircleGeometry(s, 24), x, y + 0.002, z, -Math.PI / 2 + 0.08, 0, ry); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; b.ball('glaze', '#e0813a', s * 0.17, x + Math.cos(a) * s * 0.55, y + 0.005, z + Math.sin(a) * s * 0.55, 1, 0.35, 1.5, 8); } };
const pepper = (b, x, y, z, L, ry, col = '#5f8a2a') => { b.push(x, y, z, ry); const pts = Array.from({ length: 9 }, (_, i) => new THREE.Vector3((i / 8 - 0.5) * L, 0.02 * Math.sin(i), 0.09 * L * Math.sin((i / 8) * 3))); const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.075 * L ** 0.5, 10); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getX(i) / L + 0.5, c = 0.09 * L * Math.sin(t * 3), k = 0.35 + 0.75 * Math.sqrt(Math.max(0, 1 - t)); p.setZ(i, c + (p.getZ(i) - c) * k); p.setY(i, p.getY(i) * k * 0.8); } g.computeVertexNormals(); b.add('veg', col, g); b.beam('veg', '#6d7a35', [-L * 0.5, 0, 0], [-L * 0.62, 0.05, 0.02], 0.03); b.pop(); };

export function buildFood(sc, mask, r) {
  const pad = padOf('lezzet'), b = new Builder(), q = rng(301);
  const at = (x, z) => localToUV(pad.u, pad.v, x, z);
  mask.circle(pad.u, pad.v, 3.6, 'rgb(0,0,255)'); mask.circle(pad.u, pad.v, 3.35, 'rgb(0,255,0)');
  // --- 1. Adana kebap tabağı ---
  pedestal(b, 2.0, 0, 0.35, 1.5); plate(b, 'copper', '#c8743c', 2.0, 0, 0.32, 0.35, 1.5, 0.16);
  b.add('bread', '#dcb67a', lavash(2.3, 1.35, 1), 0, 0.47, 0.35); b.add('bread', '#e2bf86', lavash(1.5, 0.95, 5), 1.1, 0.53, -0.25, 0, 0.5, 0);
  for (let i = 0; i < 3; i++) b.add('meat', ['#ffffff', '#ffffff', '#ffffff'][i], kebabGeo(3.5 - i * 0.12, 0.27, 0.55, i * 7), -0.12 + i * 0.08, 0.7, -0.16 + i * 0.52, 0, 0.03 * (i - 1), 0);
  for (const [x, z, s] of [[-2.15, 0.1, 0.27], [-2.2, 0.72, 0.25], [2.15, 0.85, 0.27]]) tomato(b, x, 0.7, z, s, x); pepper(b, 2.0, 0.68, 0.15, 1.15, 0.6); pepper(b, 2.15, 0.64, -0.2, 1.05, 0.8, '#5d861f'); pepper(b, -1.7, 0.64, 1.22, 1.1, -0.2, '#476f1b');
  for (let i = 0; i < 46; i++) { const a = q() * TAU, l = Math.sqrt(q()) * 0.52; b.add('glaze', q.pick(['#e9d3d8', '#b04a78', '#d9a6bb', '#efe6dd']), new THREE.TorusGeometry(q.range(0.08, 0.17), 0.018, 5, 18, q.range(3, 6)), -0.9 + Math.cos(a) * l, 0.6 + q() * 0.16, -0.72 + Math.sin(a) * l * 0.6, 1.2 + q() * 0.8, q() * 3, 0); }
  for (let i = 0; i < 90; i++) { const a = q() * TAU, l = Math.sqrt(q()) * 0.36; b.add('veg', q.pick(['#2f6b18', '#3d7f20', '#27591a']), new THREE.CircleGeometry(0.05, 5), 0.3 + Math.cos(a) * l * 1.4, 0.6 + q() * 0.14, 1.32 + Math.sin(a) * l * 0.5, q() * 3, q() * 3, q() * 3); }
  for (let i = 0; i < 260; i++) b.add('plain', q.pick(['#6e1016', '#8b1a14', '#4e0d12']), new THREE.TetrahedronGeometry(0.012 + q() * 0.012), q.range(-2, 1.9), 0.565 + q() * 0.02, q.range(-0.7, 1.4)); // sumak, pul biber
  b.add('glaze', '#e6c92a', new THREE.SphereGeometry(0.2, 20, 10, 0, TAU, 0, Math.PI / 2), 1.55, 0.62, 1.15, -0.5, 0, 0.5);

  // --- 2. Şalgam ---
  const G = [-5.35, -1.35]; pedestal(b, 0.85, ...G); b.lathe('glaze', '#6a0f22', [[0, 0.02], [0.4, 0.02], [0.47, 1.75], [0, 1.75]], G[0], 0.34, G[1], 40);
  for (let i = 0; i < 4; i++) b.add('veg', ['#5a1030', '#7a1c3c', '#4a0d2a', '#d0621a'][i], new THREE.CylinderGeometry(0.05, 0.075, 1.5, 8), G[0] - 0.14 + i * 0.11, 1.85, G[1] + (i % 2 ? 0.12 : -0.1), 0.12 * (i - 1.5), 0, 0.14 * (i - 1.2)); pepper(b, G[0] + 0.35, 2.32, G[1], 0.5, 0.4, '#93a52c');
  plate(b, 'copper', '#cd7a40', 0.68, G[0], 0.31, G[1], 1, 0.05);
  // --- 3. Bici bici ---
  const B = [5.3, -1.35]; pedestal(b, 1.05, ...B); b.lathe('glaze', '#e8ebea', [[0, 0], [0.42, 0], [0.46, 0.08], [0.85, 0.42], [1.02, 0.78], [0.97, 0.78], [0.8, 0.45], [0, 0.2]], B[0], 0.32, B[1], 48);
  for (let i = 0; i < 90; i++) { const a = q() * TAU, l = Math.sqrt(q()) * 0.86; b.add('ice', q.pick(['#f3e6e2', '#f7efe9', '#eed0cd']), new THREE.BoxGeometry(0.17, 0.15, 0.17), B[0] + Math.cos(a) * l, 0.98 + q() * 0.12, B[1] + Math.sin(a) * l, q(), q() * 3, q()); }
  b.add('ice', '#e9d4d6', deform(new THREE.SphereGeometry(0.72, 48, 24, 0, TAU, 0, Math.PI / 2), (x, y, z) => { const k = 1 + 0.16 * noise3(x * 5, y * 5, z * 5); return [x * k, y * k, z * k]; }), B[0], 1.05, B[1]);
  b.add('ice', '#b8101f', deform(new THREE.SphereGeometry(0.8, 56, 28, 0, TAU, 0, Math.PI / 2), (x, y, z) => { const k = 1 + 0.16 * noise3(x * 5, y * 5, z * 5) + 0.02; return [x * k, y * k - Math.max(0, noise3(x * 4, 2, z * 4)) * 0.1, z * k]; }), B[0], 1.05, B[1]); const on = (a, l) => [B[0] + Math.cos(a) * l, 1.07 + Math.sqrt(Math.max(0, 0.66 - l * l)), B[1] + Math.sin(a) * l];
  for (let i = 0; i < 5; i++) { const p = on(i * 1.25, 0.24); b.add('bread', '#e8d9a8', new THREE.CylinderGeometry(0.2, 0.2, 0.05, 20), p[0], p[1], p[2], Math.sin(i * 1.25) * 0.45, i, -Math.cos(i * 1.25) * 0.45); } for (let i = 0; i < 6; i++) { const p = on(i * 1.05 + 0.5, 0.52); b.ball('glaze', '#1c1220', 0.1, ...p, 1, 1.05, 1.25, 16); } for (let i = 0; i < 4; i++) { const p = on(i * 1.57 + 0.2, 0.63); b.box('veg', '#b9cc7a', 0.12, 0.3, 0.1, p[0], p[1] - 0.08, p[2], i, 0.3, 0.3); }
  // --- 4. Şırdan ---
  const S = [-5.2, 2.05]; pedestal(b, 1.15, ...S, 1.15); plate(b, 'glaze', '#e9e4d8', 1.15, S[0], 0.31, S[1], 1.15, 0.1);
  for (let i = 0; i < 4; i++) { b.push(S[0] - 0.66 + i * 0.44, 0.55, S[1] + (i % 2) * 0.12, 1.35 + (i - 1.5) * 0.12); b.tube('veg', ['#c9a27a', '#d1ac84', '#bd9268', '#cba57d'][i], [[-0.62, 0, 0], [-0.3, 0.03, 0.09], [0.1, 0.03, 0.05], [0.5, 0, -0.1]], 0.16, 26, 14); b.ball('veg', '#c49a70', 0.165, -0.62, 0, 0, 1, 1, 1, 14); b.ball('veg', '#c49a70', 0.16, 0.5, 0, -0.1, 1.1, 1, 1, 14); b.pop(); } for (let i = 0; i < 90; i++) b.add('plain', '#9c1d12', new THREE.TetrahedronGeometry(0.015), S[0] + q.range(-0.85, 0.85), 0.68 + q() * 0.05, S[1] + q.range(-0.5, 0.5)); b.add('glaze', '#e6c92a', new THREE.SphereGeometry(0.15, 16, 8, 0, TAU, 0, Math.PI / 2), S[0] + 1.0, 0.44, S[1] + 0.35);
  // --- 5. Halka tatlı ---
  const H = [5.25, 2.05]; pedestal(b, 1.1, ...H); plate(b, 'copper', '#cf8145', 1.1, H[0], 0.31, H[1], 1, 0.08);
  [[0, 0, 0], [0.42, 0, 1], [-0.42, 0.05, 2], [0.02, 0.42, 3], [-0.05, -0.42, 4], [0.2, 0.15, 5], [-0.18, -0.12, 6], [0.02, 0.05, 8]].forEach(([x, z, k]) => { const g = new THREE.TorusGeometry(0.27, 0.085, 14, 44); deform(g, (X, Y, Z) => { const a = Math.atan2(Y, X), c = Math.hypot(X, Y), phi = Math.atan2(Z, c - 0.27), rr = 0.085 * (1 + 0.24 * Math.cos(phi * 6 + a * 3)); return [Math.cos(a) * (0.27 + Math.cos(phi) * rr), Math.sin(a) * (0.27 + Math.cos(phi) * rr), Math.sin(phi) * rr]; }); b.add('glaze', q.pick(['#c06a14', '#b85f10', '#cb7a1e']), g, H[0] + x, 0.48 + (k > 4 ? 0.17 : 0) + (k > 7 ? 0.15 : 0), H[1] + z, Math.PI / 2 + (q() - 0.5) * 0.3, (q() - 0.5) * 0.3, 0); });

  // --- 6. Dev mangal ---
  const M = [0, -3.0]; b.box('metal', '#33302c', 4.6, 0.1, 1.0, M[0], 0.62, M[1]); for (const k of [-1, 1]) { b.box('metal', '#3b3733', 4.7, 0.32, 0.06, M[0], 0.62, M[1] + k * 0.52); b.box('metal', '#3b3733', 0.06, 0.32, 1.0, M[0] + k * 2.32, 0.62, M[1]); for (const j of [-1, 1]) b.box('metal', '#2b2825', 0.09, 0.66, 0.09, M[0] + k * 2.1, 0, M[1] + j * 0.42); } b.box('ember', '#ffffff', 4.5, 0.1, 0.94, M[0], 0.72, M[1]); for (let i = 0; i < 70; i++) b.add('ember', '#ffffff', new THREE.DodecahedronGeometry(q.range(0.05, 0.1)), M[0] + q.range(-2.2, 2.2), 0.84, M[1] + q.range(-0.42, 0.42), q() * 3, q() * 3);
  for (let i = 0; i < 9; i++) { const x = M[0] - 1.95 + i * 0.49; b.push(x, 1.0, M[1], Math.PI / 2); b.add('metal', '#b9bdc0', new THREE.BoxGeometry(1.75, 0.012, 0.07), 0.1, 0, 0); b.add('meat', ['#7a3018', '#8a3a1e', '#6e2a15'][i % 3], kebabGeo(1.02, 0.115, 0.6, i * 3), 0, 0, 0); b.pop(); }

  const g = b.build();
  const glass = new THREE.Mesh(new THREE.LatheGeometry([[0.42, 0], [0.5, 1.98], [0.47, 1.98], [0.4, 0.03], [0, 0.03]].map((p) => new THREE.Vector2(...p)), 40), new THREE.MeshStandardMaterial({ color: '#dfeef0', transparent: true, opacity: 0.22, roughness: 0.03, side: THREE.DoubleSide, depthWrite: false })); glass.position.set(G[0], 0.34, G[1]); g.add(glass);

  // --- Tezgâhlar ---
  const s = new Builder(); const stall = (x, z, ry, i) => s.at(x, 0.02, z, ry, () => {
    s.box('wood', '#7a5330', 1.0, 0.3, 0.42); s.box('paint', '#c9ced0', 1.04, 0.02, 0.46, 0, 0.3, 0); for (const k of [-1, 1]) for (const j of [-1, 1]) s.box('wood', '#5c3d22', 0.025, 0.86, 0.025, k * 0.5, 0, j * 0.28); const c = ['#a3201c', '#c76a1a', '#1f6a58', '#24508a', '#8a2246'][i % 5]; s.add('fabric', c, new THREE.BoxGeometry(1.14, 0.014, 0.42), 0, 0.93, 0.19, 0.38, 0, 0); s.add('fabric', c, new THREE.BoxGeometry(1.14, 0.014, 0.42), 0, 0.93, -0.19, -0.38, 0, 0); s.ball('glow', '#ffd08a', 0.03, 0, 0.78, 0, 1, 1, 1, 8);
    const k = i % 5;
    if (k === 0) { s.box('metal', '#33302c', 0.8, 0.09, 0.26, 0, 0.32, 0); s.box('ember', '#fff', 0.76, 0.02, 0.22, 0, 0.4, 0); for (let n = 0; n < 9; n++) { s.push(-0.34 + n * 0.085, 0.44, 0, Math.PI / 2); s.box('metal', '#b9bdc0', 0.42, 0.004, 0.014); s.add('meat', '#7a3018', new THREE.CapsuleGeometry(0.017, 0.19, 3, 8).rotateZ(Math.PI / 2)); s.pop(); } }
    else if (k === 1) for (let n = 0; n < 40; n++) s.ball('veg', q.pick(['#f07a0c', '#f28d1e']), 0.036, q.range(-0.42, 0.42), 0.345 + q() * 0.06, q.range(-0.16, 0.16), 1, 1, 1, 8);
    else if (k === 2) for (let n = 0; n < 18; n++) { const X = -0.42 + (n % 9) * 0.105, Z = n < 9 ? -0.08 : 0.1; s.cyl('glaze', '#6a0f22', 0.03, 0.026, 0.12, X, 0.32, Z, 10); }
    else if (k === 3) for (let n = 0; n < 14; n++) { const X = -0.4 + (n % 7) * 0.13, Z = n < 7 ? -0.09 : 0.1; s.lathe('glaze', '#e8ebea', [[0, 0], [0.03, 0], [0.05, 0.045]], X, 0.32, Z, 12); s.dome('ice', '#e2304a', 0.045, X, 0.36, Z, 0.8, 10); }
    else for (let n = 0; n < 26; n++) s.add('glaze', '#c06a14', new THREE.TorusGeometry(0.035, 0.013, 6, 14), q.range(-0.4, 0.4), 0.335 + q() * 0.05, q.range(-0.15, 0.15), Math.PI / 2, 0, 0);
  });
  let i = 0; for (const x of [-6.6, -5.2, -3.8, 3.8, 5.2, 6.6]) stall(x, -3.75, 0, i++); for (const x of [-6.4, -5.0, -3.6, -2.2, 2.2, 3.6, 5.0, 6.4]) stall(x, 3.85, Math.PI, i++);
  for (let n = 0; n < 16; n++) { const x = q.range(-3.6, 3.6), z = q.pick([2.85, 3.2, 3.6]); if (Math.abs(x) > 1.8) continue; s.cyl('wood', '#8a5f37', 0.14, 0.14, 0.015, x, 0.24, z, 14); s.cyl('metal', '#444', 0.012, 0.02, 0.24, x, 0, z, 6); for (let k = 0; k < 4; k++) s.box('wood', '#6f4a2a', 0.07, 0.13, 0.07, x + Math.cos(k * 1.57) * 0.21, 0, z + Math.sin(k * 1.57) * 0.21); }
  g.add(...s.build().children); g.updateMatrixWorld(true);
  for (const [x, z] of [[-7.6, -2], [-7.6, 0], [-7.6, 2], [7.6, -2], [7.6, 0], [7.6, 2], [-2.9, -3.9], [2.9, -3.9], [-7.6, 3.8], [7.6, 3.8], [-3.4, 1.9], [3.4, 1.9]]) { const [u, v] = at(x, z); sc.add(q.chance(0.5) ? 'portakal' : 'palmiye', placed(u, v, heightUV(u, v), q() * 6, 1.15), q.pick(CITRUS)); }
  return { group: g, u: pad.u, v: pad.v, h: pad.y, mangal: M, at };
}
