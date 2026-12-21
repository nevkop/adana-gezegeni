import * as THREE from 'three';
import { R, DEG, UPD, rng, lerp, clamp, smooth, frameAt, dirOf, placed, localToUV, noise3 } from '../core/math.js';
import { COLS, rowV, riverV, riverHalf, heightUV, BRIDGES, RAIL_V, RAIL_H, RIVER_LEVEL, padOf } from '../core/layout.js';
import { Builder } from '../core/builder.js';
import { mat, inject, G } from '../core/materials.js';
import { tasTop } from './landmarks.js';

const geoOf = (b) => { const m = b.build().children; return m.map((x) => ({ geo: x.geometry, mat: x.material })); };
const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3();

/** Önceden örneklenmiş yol: konum ve yön hızlıca okunur */
class Path {
  constructor(fn, n) {
    this.p = []; let len = 0;
    for (let i = 0; i <= n; i++) { const [u, v, h] = fn(i / n); const d = dirOf(u, v).multiplyScalar(R + h); if (i) len += d.distanceTo(this.p[i - 1]); this.p.push(d); }
    this.n = n; this.len = len;
  }
  matrix(t, side, dir, scale, out, dy = 0) {
    const f = clamp(t, 0, 0.99999) * this.n, i = Math.floor(f), a = this.p[i], b = this.p[i + 1];
    _p.lerpVectors(a, b, f - i); _y.copy(_p).normalize(); _x.subVectors(b, a).multiplyScalar(dir).normalize(); _z.crossVectors(_x, _y).normalize(); _y.crossVectors(_z, _x);
    _p.addScaledVector(_z, side).addScaledVector(_y, dy);
    out.makeBasis(_x, _y, _z); out.elements.forEach((e, k) => { if (k < 12) out.elements[k] = e * scale; }); return out.setPosition(_p);
  }
}

function carGeo(type) {
  const b = new Builder();
  const wheels = (xs, w, r = 0.034) => { for (const x of xs) for (const k of [-1, 1]) { b.add('paint', '#111', new THREE.CylinderGeometry(r, r, 0.028, 12), x, r, k * w, Math.PI / 2); b.add('paint', '#aaa', new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.03, 8), x, r, k * w, Math.PI / 2); } };
  const lights = (x, w, y) => { for (const k of [-1, 1]) { b.box('glow', '#fff3d6', 0.012, 0.022, 0.036, x, y, k * w); b.box('glow', '#c01010', 0.012, 0.022, 0.036, -x, y, k * w); } };
  if (type === 'oto') {
    const s = new THREE.Shape(); [[-0.235, 0.035], [-0.24, 0.1], [-0.2, 0.115], [-0.13, 0.12], [0.1, 0.12], [0.2, 0.105], [0.238, 0.085], [0.238, 0.035]].forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p))); s.closePath(); b.extrude('paint', '#ffffff', s, 0.2);
    const c = new THREE.Shape(); [[-0.17, 0.115], [-0.115, 0.178], [0.035, 0.18], [0.12, 0.115]].forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.closePath(); b.extrude('paint', '#0d1216', c, 0.172); b.box('paint', '#ffffff', 0.15, 0.008, 0.168, -0.04, 0.177, 0); b.box('paint', '#ffffff', 0.012, 0.06, 0.176, -0.04, 0.118, 0); wheels([-0.15, 0.15], 0.095); lights(0.238, 0.07, 0.07);
  } else if (type === 'dolmus') {
    b.box('paint', '#ffffff', 0.5, 0.18, 0.21, 0, 0.045, 0); b.box('paint', '#0f1417', 0.44, 0.075, 0.216, -0.01, 0.125, 0); b.box('paint', '#0f1417', 0.02, 0.075, 0.18, 0.243, 0.125, 0); for (let i = 0; i < 4; i++) b.box('paint', '#ffffff', 0.014, 0.08, 0.22, -0.16 + i * 0.1, 0.122, 0); b.box('paint', '#1d5fb0', 0.505, 0.022, 0.214, 0, 0.085, 0); b.box('paint', '#ffffff', 0.4, 0.02, 0.17, 0, 0.222, 0); wheels([-0.16, 0.16], 0.1); lights(0.252, 0.075, 0.07);
  } else {
    b.box('paint', '#ffffff', 1.1, 0.3, 0.26, 0, 0.05, 0); b.box('paint', '#11171b', 1.02, 0.12, 0.266, 0, 0.18, 0); b.box('paint', '#11171b', 0.02, 0.16, 0.23, 0.545, 0.15, 0); for (let i = 0; i < 7; i++) b.box('paint', '#ffffff', 0.016, 0.13, 0.27, -0.45 + i * 0.15, 0.177, 0); b.box('paint', '#e06a18', 1.105, 0.035, 0.264, 0, 0.1, 0); b.box('paint', '#d8dcde', 0.35, 0.04, 0.18, -0.2, 0.35, 0); wheels([-0.36, 0.36], 0.125, 0.045); lights(0.555, 0.095, 0.08);
  }
  return geoOf(b);
}
/** Yakından görülen insan: gömlek, kemer, eller, yüz. +x'e bakar, boy 0.2 */
function personNear() {
  const b = new Builder(), c = new Builder(), skin = '#b98260', hair = '#1d140e', pant = '#262a33', shoe = '#17120e';
  const loft = (B, col, rings, seg = 12) => { // [y, x yarıçapı, z yarıçapı, x kayması]
    const p = [], q = []; for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < seg; k++) {
      const P = (R0, a) => { const t = (a / seg) * Math.PI * 2; return [Math.cos(t) * R0[1] + (R0[3] || 0), R0[0], Math.sin(t) * R0[2]]; }, a0 = P(rings[i], k), a1 = P(rings[i], k + 1), b0 = P(rings[i + 1], k), b1 = P(rings[i + 1], k + 1); p.push(...a0, ...b0, ...a1, ...a1, ...b0, ...b1);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const n = []; const M = new Map(); g.computeVertexNormals(); const N = g.attributes.normal; // ortak köşelerde yumuşat
    for (let i = 0; i < p.length; i += 3) { const k = p.slice(i, i + 3).map((v) => Math.round(v * 1e5)).join(); const o = M.get(k) || [0, 0, 0]; o[0] += N.array[i]; o[1] += N.array[i + 1]; o[2] += N.array[i + 2]; M.set(k, o); }
    for (let i = 0; i < p.length; i += 3) { const o = M.get(p.slice(i, i + 3).map((v) => Math.round(v * 1e5)).join()), l = Math.hypot(...o) || 1; n.push(o[0] / l, o[1] / l, o[2] / l); }
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); B.add('plain', col, g); void q;
  };
  loft(b, '#ffffff', [[0.092, 0, 0], [0.092, 0.0155, 0.0205], [0.105, 0.015, 0.0195], [0.12, 0.0145, 0.019], [0.137, 0.0165, 0.0225], [0.15, 0.0165, 0.0255], [0.157, 0.0135, 0.0245], [0.162, 0.009, 0.014], [0.166, 0.0072, 0.0082], [0.1665, 0, 0]], 14);
  for (const k of [-1, 1]) {
    b.add('plain', '#ffffff', new THREE.CapsuleGeometry(0.0072, 0.024, 2, 8), k * 0.003, 0.1395, k * 0.0275, k * -0.13, 0, k * 0.16); b.add('plain', '#f0f0f0', new THREE.CapsuleGeometry(0.0058, 0.026, 2, 8), k * 0.008 + 0.003, 0.111, k * 0.0305, k * -0.05, 0, k * 0.2 + 0.12);
    c.ball('plain', skin, 0.0058, k * 0.0115 + 0.006, 0.0915, k * 0.0312, 0.8, 1.45, 0.6, 8);
    const f = k * 0.02; loft(c, pant, [[0.094, 0.0135, 0.0105, 0], [0.075, 0.0115, 0.0098, f * 0.3], [0.05, 0.0088, 0.0082, f * 0.55 + 0.002], [0.03, 0.0082, 0.0075, f * 0.8], [0.008, 0.0078, 0.0072, f]].map((q) => q).reverse(), 10);
    const off = k * 0.0105; for (const g of c.parts.plain.slice(-1)) g.translate(0, 0, off); c.ball('plain', shoe, 0.01, f + 0.005, 0.0045, off, 1.5, 0.55, 0.72, 10);
    c.ball('plain', skin, 0.0032, 0.0005, 0.1855, k * 0.0138, 0.8, 1.3, 0.5, 6); c.ball('plain', '#17100c', 0.0013, 0.0138, 0.1875, k * 0.0052, 1, 0.8, 1.3, 6); c.box('plain', hair, 0.0014, 0.0011, 0.0056, 0.0135, 0.1903, k * 0.0052);
  }
  loft(c, '#1b1512', [[0.0925, 0.0161, 0.0211], [0.0965, 0.0159, 0.0209]], 14); loft(c, skin, [[0.162, 0.0068, 0.0072, 0.001], [0.176, 0.0066, 0.0068, 0.002]], 10);
  loft(c, skin, [[0.172, 0, 0, 0.004], [0.1722, 0.005, 0.0045, 0.0055], [0.176, 0.0095, 0.0085, 0.003], [0.182, 0.0125, 0.0115, 0.0015], [0.189, 0.0135, 0.0128, 0.0008], [0.196, 0.0128, 0.0124, 0], [0.202, 0.0085, 0.0085, -0.001], [0.2045, 0, 0, -0.001]], 14);
  c.add('plain', skin, new THREE.ConeGeometry(0.0024, 0.0075, 5), 0.0148, 0.1842, 0, 0, 0, -0.35); c.box('plain', '#8a4f42', 0.001, 0.0012, 0.0062, 0.0128, 0.1772, 0);
  loft(c, hair, [[0.18, 0.006, 0.0085, -0.0085], [0.187, 0.0105, 0.0136, -0.0042], [0.1935, 0.0128, 0.014, -0.002], [0.2, 0.0128, 0.0125, 0.0005], [0.2055, 0.0085, 0.0085, 0], [0.2078, 0, 0, 0]], 14);
  return [...geoOf(b), ...geoOf(c).map((p) => ({ ...p, noColor: true }))];
}
function personGeo() {
  const b = new Builder(); b.add('plain', '#ffffff', new THREE.CapsuleGeometry(0.021, 0.045, 3, 8), 0, 0.125, 0, 0, 0, 0, 0.8, 1, 1.15); for (const k of [-1, 1]) b.add('plain', '#ffffff', new THREE.CapsuleGeometry(0.0075, 0.055, 2, 6), 0, 0.12, k * 0.031, 0.12 * k);
  const c = new Builder(); for (const k of [-1, 1]) { c.add('plain', '#23262e', new THREE.CapsuleGeometry(0.0105, 0.075, 2, 6), k * 0.009, 0.047, k * 0.012, 0, 0, k * 0.22); c.box('plain', '#1a1410', 0.026, 0.01, 0.014, k * 0.017 + 0.004, 0, k * 0.012); } c.ball('plain', '#c08a63', 0.017, 0.002, 0.188, 0, 1, 1.15, 1, 10); c.ball('plain', '#1c130d', 0.018, -0.003, 0.195, 0, 1, 1, 1.02, 10);
  return [...geoOf(b), ...geoOf(c).map((p) => ({ ...p, noColor: true }))];
}

/** Hareketli örnek grubu */
class Movers {
  constructor(parts, n, colors, shadow = true) {
    this.meshes = parts.map((p) => { const m = new THREE.InstancedMesh(p.geo, p.mat, n); m.frustumCulled = false; m.castShadow = shadow && p.mat !== mat('glow'); m.receiveShadow = true; const c = new THREE.Color(); for (let i = 0; i < n; i++) m.setColorAt(i, c.set(p.noColor ? '#ffffff' : colors(i))); return m; });
  }
  set(i, m) { for (const x of this.meshes) x.setMatrixAt(i, m); }
  flush() { for (const x of this.meshes) x.instanceMatrix.needsUpdate = true; }
  show(v) { for (const x of this.meshes) x.visible = v; }
}

function pigeonGeo() {
  const g = [], b = new Builder();
  b.ball('plain', '#9aa0a8', 0.05, 0, 0, 0, 0.55, 0.55, 1.35, 12); b.ball('plain', '#5e6a72', 0.026, 0, 0.018, 0.075, 1, 1, 1.1, 10); b.add('plain', '#d08a4a', new THREE.ConeGeometry(0.007, 0.025, 5), 0, 0.014, 0.11, Math.PI / 2);
  const tri = (c, pts) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); q.computeVertexNormals(); b.add('plain', c, q); };
  tri('#4a4f57', [-0.012, 0.004, -0.05, 0.012, 0.004, -0.05, 0.034, 0.004, -0.13, -0.012, 0.004, -0.05, 0.034, 0.004, -0.13, -0.034, 0.004, -0.13]);
  for (const k of [-1, 1]) { tri('#b4b9c0', [k * 0.015, 0.012, 0.04, k * 0.09, 0.012, 0.055, k * 0.085, 0.012, -0.03, k * 0.015, 0.012, 0.04, k * 0.085, 0.012, -0.03, k * 0.015, 0.012, -0.035]); tri('#5b6068', [k * 0.09, 0.012, 0.055, k * 0.2, 0.012, 0.0, k * 0.085, 0.012, -0.03]); }
  void g; return geoOf(b)[0].geo;
}
function pigeonMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide });
  return inject(m, 'sR = 0.8;', { vertPars: 'attribute vec4 aInst;', vertBegin: 'float ww = max(abs(position.x) - 0.014, 0.0); float gl = smoothstep(-0.2, 0.5, sin(uTime * 0.9 + aInst.x * 6.28)); float fa = sin(uTime * (15.0 + aInst.y * 5.0) + aInst.x * 30.0) * 0.95 * mix(0.12, 1.0, gl) * aInst.z + 0.12; float s2 = sin(fa); transformed.y += ww * s2 * (1.0 + ww * 3.0 * sign(s2)); transformed.x *= mix(1.0, cos(fa), step(0.001, ww)); if (aInst.z < 0.5) { transformed.x *= mix(1.0, 0.25, step(0.02, ww)); transformed.z -= ww * 0.4; float pk = smoothstep(0.55, 0.95, sin(uTime * 2.2 + aInst.x * 40.0)); transformed.y -= pk * 0.045 * smoothstep(0.0, 0.1, position.z); }', key: 'pigeon' });
}

function smokeMaterial() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: G.uTime, uNight: G.uNight, uNoise: G.uNoise },
    vertexShader: /* glsl */ `attribute vec4 aInst; varying vec2 vU; varying float vA; varying float vS; uniform float uTime;
      void main() { float life = fract(uTime * aInst.x + aInst.y); vec3 b = instanceMatrix[3].xyz, up = normalize(b); vec3 e = normalize(cross(up, vec3(0.31, 0.9, 0.2)));
      vec3 p = b + up * life * aInst.w * (1.0 - life * 0.25) + e * (life * life * aInst.w * 0.45 + sin(uTime * 0.7 + aInst.y * 20.0) * 0.09 * life); vec4 v = viewMatrix * vec4(p, 1.0); float s = aInst.z * (0.35 + life * 2.4), a = aInst.y * 40.0 + life * 1.4; vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy; v.xy += q * s; vU = uv; vS = aInst.y; vA = smoothstep(0.0, 0.12, life) * (1.0 - life) * (1.0 - life); gl_Position = projectionMatrix * v; }`,
    fragmentShader: /* glsl */ `varying vec2 vU; varying float vA; varying float vS; uniform sampler2D uNoise; uniform float uNight, uTime;
      void main() { float d = length(vU - 0.5) * 2.0; float n = texture2D(uNoise, vU * 0.32 + vS * 7.0 + uTime * 0.01).a; float a = smoothstep(1.0, 0.15, d + (n - 0.5) * 1.3) * vA * 0.5; vec3 c = mix(vec3(0.72, 0.74, 0.78) * (0.7 + 0.5 * vU.y), vec3(0.16, 0.10, 0.06), uNight); gl_FragColor = vec4(c, a); }` });
}

export function buildLife(sc, food, opt = {}) {
  const group = new THREE.Group(), r = rng(555), add = (mv) => { mv.meshes.forEach((m) => group.add(m)); return mv; };
  // --- Yollar ---
  const deck = (u, v) => { const x = Math.abs(v - riverV(u)) * UPD; return x < 6.8 ? 0.6 - 0.56 * smooth(3.6, 6.8, x) + 0.012 : -9; };
  const lanes = [];
  for (const [side, js] of [[1, [0, 2, 4, 5]], [-1, [0, 2, 3, 4, 5]]]) for (const j of js) { const p = new Path((t) => { const u = lerp(-85, 85, t), v = rowV(u, side, j); return [u, v, Math.max(heightUV(u, v), 0) + 0.012]; }, 340); const w = j === 0 ? 0.3 : j === 3 ? 0.36 : 0.2; lanes.push([p, w, j === 0 || j === 3 ? 3 : 1.6]); }
  for (const u of [BRIDGES.girne, BRIDGES.regulator]) { const p = new Path((t) => { const k = lerp(-5, 5, t), a = Math.abs(k), side = Math.sign(k) || 1; const v = a < 0.001 ? riverV(u) : a < 1 ? lerp(riverV(u), rowV(u, side, 0), a) : lerp(rowV(u, side, Math.floor(a)), rowV(u, side, Math.min(5, Math.floor(a) + 1)), a % 1); return [u, v, Math.max(heightUV(u, v) + 0.012, deck(u, v))]; }, 300); lanes.push([p, u === BRIDGES.girne ? 0.28 : 0.2, 2.6]); }
  const fleet = [['oto', 330, 1], ['dolmus', 46, 0.92], ['otobus', 16, 0.8]].map(([type, n0, sp]) => { const n = Math.round(n0 * (opt.lite ? 0.4 : 1));
    const mv = add(new Movers(carGeo(type), n, (i) => type === 'oto' ? (i % 5 === 0 ? '#d9a514' : r.pick(['#e9e9e7', '#c6c9cb', '#8d9296', '#2a2d31', '#7a1518', '#1c3c66', '#f2f2f0', '#54585c'])) : type === 'dolmus' ? r.pick(['#f3f3f0', '#e9eef2']) : r.pick(['#f2f4f5', '#e8ecee'])));
    return { mv, cars: Array.from({ length: n }, () => { const l = lanes[Math.min(lanes.length - 1, Math.floor(r() * lanes.length))]; return { l, t: r(), dir: r.chance(0.5) ? 1 : -1, s: r.range(0.75, 1.15) * sp }; }) };
  });
  // --- Yayalar ---
  const walks = []; for (const side of [1, -1]) walks.push(new Path((t) => { const u = lerp(-84, 84, t), v = riverV(u) + (side * (riverHalf(u) + 0.75)) / UPD; return [u, v, heightUV(u, v) + 0.005]; }, 400));
  walks.push(new Path((t) => { const x = lerp(-6.1, 6.1, t), u = BRIDGES.tas, v = riverV(u) + x / UPD; return [u, v, Math.max(tasTop(x) + 0.025, heightUV(u, v))]; }, 60));
  const NP = opt.lite ? 90 : 260, far = personGeo(), pg = personNear().map((p, i) => ({ ...p, lo: far[i].geo })), CL = ['#6f2f2a', '#33475c', '#cfc9bb', '#33443c', '#8a7a55', '#4a3f52', '#55665e', '#1f2430', '#7d6a5c', '#7f8c98', '#e2dfd6', '#2b2b2d'];
  const ped = add(new Movers(pg, NP, () => r.pick(CL))), peds = Array.from({ length: NP }, (_, i) => ({ p: walks[i < NP * 0.15 ? 2 : i % 2], t: r(), dir: r.chance(0.5) ? 1 : -1, s: r.range(0.09, 0.15), o: r.range(-0.26, 0.26), sc: r.range(0.9, 1.08) }));
  sc.type('insan', pg, null, { maxDist: 30 });
  const crowd = (id, n, f) => { const p = padOf(id); for (let i = 0; i < n; i++) { const [x, z] = f(); const [u, v] = localToUV(p.u, p.v, x, z); sc.add('insan', placed(u, v, heightUV(u, v), r() * 6.28, r.range(0.9, 1.08)), r.pick(CL)); } };
  crowd('lezzet', 170, () => { const a = r() * 6.28, k = r(); return k < 0.6 ? [r.range(-6.8, 6.8), r.pick([-1, 1]) * r.range(2.85, 3.4)] : [Math.cos(a) * r.range(3.4, 4.0), Math.sin(a) * r.range(2.1, 2.6)]; });
  crowd('camii', 90, () => r.chance(0.5) ? [r.range(-9, 9), r.pick([-1, 1]) * r.range(4.15, 4.4)] : [r.pick([-1, 1]) * r.range(7.5, 9.2), r.range(-4, 4)]);
  const cp = padOf('ulucami'); for (let i = 0; i < 190; i++) { const [x, z] = r.pick([[r.range(4.9, 11), -2 + r.range(-0.55, 0.55)], [r.range(4.9, 11), 1.9 + r.range(-0.6, 0.6)], [r.range(-11, -5.6), r.range(1.3, 2.3)], [r.range(-11, -5.6), r.range(-2.4, -1.4)], [r.range(-10.6, -8), r.range(-1, 1)], [r.range(-3, 3), r.range(3, 4)]]); const [u, v] = localToUV(23.9, cp.v, x, z); sc.add('insan', placed(u, v, heightUV(u, v), r() * 6.28, r.range(0.9, 1.08)), r.pick(CL)); }

  opt.people?.((u, v, a, s, c, h) => sc.add('insan', placed(u, v, h ?? heightUV(u, v), a, s), c));

  // --- Tren ---
  const train = []; for (let i = 0; i < 8; i++) {
    const b = new Builder();
    if (i === 0) { const s = new THREE.Shape(); [[-0.75, 0.08], [-0.75, 0.42], [0.5, 0.42], [0.7, 0.3], [0.78, 0.18], [0.78, 0.08]].forEach((p, k) => (k ? s.lineTo(...p) : s.moveTo(...p))); s.closePath(); b.extrude('paint', '#c8201c', s, 0.3); b.box('paint', '#f3f1ea', 1.5, 0.05, 0.306, 0.0, 0.17, 0); b.box('paint', '#0d1216', 0.4, 0.09, 0.308, 0.22, 0.29, 0); b.add('paint', '#0d1216', new THREE.PlaneGeometry(0.24, 0.2), 0.605, 0.365, 0, -Math.PI / 2, 0, 0); b.box('metal', '#777', 0.7, 0.04, 0.2, -0.25, 0.42, 0); for (const k of [-1, 1]) b.box('glow', '#fff1cf', 0.012, 0.03, 0.04, 0.782, 0.12, k * 0.09); }
    else { b.box('paint', '#eceae2', 1.42, 0.32, 0.29, 0, 0.09, 0); b.box('paint', '#b81f1b', 1.425, 0.07, 0.295, 0, 0.1, 0); b.add('paint', '#8f9598', new THREE.CylinderGeometry(0.15, 0.15, 1.42, 14, 1, false, 0, Math.PI).rotateX(0), 0, 0.4, 0, Math.PI / 2, 0, Math.PI / 2, 1, 1, 0.35); for (let k = 0; k < 8; k++) b.box('glass', '#10181d', 0.12, 0.1, 0.297, -0.58 + k * 0.166, 0.24, 0); }
    for (const x of [-0.5, 0.5]) { b.box('metal', '#26282a', 0.34, 0.06, 0.22, x, 0.03, 0); for (const q of [-0.1, 0.1]) for (const k of [-1, 1]) b.add('metal', '#4a4d50', new THREE.CylinderGeometry(0.04, 0.04, 0.02, 12), x + q, 0.04, k * 0.105, Math.PI / 2); }
    const g = b.build(); g.matrixAutoUpdate = false; g.traverse((o) => { o.frustumCulled = false; }); group.add(g); train.push(g);
  }
  // --- Tekneler ---
  const boats = Array.from({ length: 7 }, (_, i) => { const b = new Builder(), c = r.pick(['#b23a2a', '#e8e2d2', '#2d6b7a', '#d8a53a']); const s = new THREE.Shape(); s.moveTo(-0.34, -0.09); s.lineTo(0.12, -0.1); s.quadraticCurveTo(0.34, -0.06, 0.44, 0); s.quadraticCurveTo(0.34, 0.06, 0.12, 0.1); s.lineTo(-0.34, 0.09); s.closePath(); b.add('paint', c, new THREE.ExtrudeGeometry(s, { depth: 0.09, bevelEnabled: false }).rotateX(-Math.PI / 2), 0, -0.02, 0); b.box('wood', '#8a5f37', 0.5, 0.01, 0.15, -0.04, 0.066, 0); if (i % 2) { b.box('fabric', '#c6402f', 0.36, 0.01, 0.2, -0.1, 0.24, 0); for (const x of [-0.26, 0.06]) for (const k of [-1, 1]) b.box('wood', '#5c3d22', 0.01, 0.18, 0.01, x, 0.07, k * 0.08); } b.ball('glow', '#ffd9a0', 0.014, 0.38, 0.1, 0, 1, 1, 1, 6); const g = b.build(); g.matrixAutoUpdate = false; group.add(g); return { g, u: r.range(-80, 80), dir: r.chance(0.5) ? 1 : -1, o: r.range(-0.5, 0.5), s: r.range(0.16, 0.34) }; });

  for (let i = 0; i < 3; i++) { // Merkez Park gondolları
    const b = new Builder(), h = new THREE.Shape(); h.moveTo(-0.62, 0.2); h.quadraticCurveTo(-0.5, 0.0, -0.3, -0.02); h.lineTo(0.3, -0.02); h.quadraticCurveTo(0.55, 0.0, 0.66, 0.24); h.quadraticCurveTo(0.5, 0.09, 0.3, 0.075); h.lineTo(-0.3, 0.075); h.quadraticCurveTo(-0.5, 0.08, -0.62, 0.2);
    b.extrude('paint', '#15161a', h, 0.15); b.box('fabric', '#8e2a2a', 0.34, 0.03, 0.11, -0.02, 0.07, 0); b.box('gold', '#c9a24a', 0.012, 0.13, 0.03, 0.645, 0.17, 0); for (const x of [-0.12, 0.1]) { b.ball('plain', i % 2 ? '#a34a3a' : '#33475c', 0.028, x, 0.14, 0, 1, 1.3, 1, 8); b.ball('plain', '#b98260', 0.016, x, 0.19, 0, 1, 1.15, 1, 8); }
    b.box('plain', '#23262e', 0.02, 0.09, 0.03, -0.4, 0.08, 0); b.box('plain', '#ded9ce', 0.03, 0.075, 0.045, -0.4, 0.165, 0); b.ball('plain', '#b98260', 0.016, -0.4, 0.262, 0, 1, 1.15, 1, 8); b.cyl('fabric', '#c9b27a', 0.028, 0.03, 0.008, -0.4, 0.275, 0, 12); b.beam('wood', '#5c3d22', [-0.36, 0.24, 0.03], [-0.52, -0.04, 0.16], 0.008);
    const g = b.build(); g.matrixAutoUpdate = false; group.add(g); boats.push({ g, u: -62 + i * 9, dir: i % 2 ? -1 : 1, o: -0.45 + i * 0.4, s: 0.15, lo: -67, hi: -40 });
  }
  // --- Güvercinler ---
  const flocks = [{ id: 'camii', x: -3.2, n: 90, rad: 4.6, h: 3.4 }, { id: 'camii', x: 3.5, n: 60, rad: 5.2, h: 8.0 }, { id: 'saat', x: 0, n: 40, rad: 2.6, h: 4.2 }, { id: 'lezzet', x: 0, n: 34, rad: 5.5, h: 4.2 }];
  if (opt.lite) for (const f of flocks) f.n = Math.round(f.n * 0.4);
  const NB = flocks.reduce((a, f) => a + f.n, 0), birds = new THREE.InstancedMesh(pigeonGeo(), pigeonMaterial(), NB), bi = new Float32Array(NB * 4), bd = []; let k = 0;
  const col = new THREE.Color();
  for (const f of flocks) { const p = padOf(f.id); f.m = frameAt(...localToUV(p.u, p.v, f.x, 0), p.y); f.scare = 0; for (let i = 0; i < f.n; i++, k++) { bi.set([r(), r(), 1, 0], k * 4); bd.push({ f, a: r() * 1.6 + (i % 3) * 2.1, rr: r.range(0.72, 1.2), h: r.range(-0.7, 0.9), s: r.range(0.95, 1.1), p: r() * 100 }); birds.setColorAt(k, col.set(r.chance(0.16) ? '#ffffff' : r.pick(['#a9b0ba', '#8c939d', '#b9bec6', '#77706c']))); } }
  birds.geometry.setAttribute('aInst', new THREE.InstancedBufferAttribute(bi, 4)); birds.frustumCulled = false; birds.castShadow = true; group.add(birds);
  sc.type('kusyer', pigeonGeo(), birds.material, { maxDist: 28 });
  const ground = (id, n, f) => { const p = padOf(id); for (let i = 0; i < n; i++) { const [x, z] = f(), [u, v] = localToUV(p.u, p.v, x, z); sc.add('kusyer', placed(u, v, heightUV(u, v) + 0.035, r() * 6.28, 0.8), r.chance(0.15) ? '#ffffff' : '#9aa0a8', [r(), r(), 0, 0]); } };
  ground('camii', 80, () => [r.range(-9.2, -7.4), r.range(-3.5, 3.5)]); ground('saat', 50, () => [r.range(-1.4, 1.6), r.range(0.85, 1.9)]); ground('lezzet', 30, () => [r.range(-3, 3), r.range(2.7, 3.1)]);
  sc.finalize?.();

  // --- Duman ---
  const em = []; const E = (u, v, h, n, size, rise, sp) => { for (let i = 0; i < n; i++) em.push([dirOf(u, v).multiplyScalar(R + h), [sp * r.range(0.8, 1.2), r(), size, rise]]); };
  for (let i = 0; i < 6; i++) E(...food.at(-1.9 + i * 0.76, -3), 1.15, 8, 0.32, 3.4, 0.13); for (const [x, z] of [[-6.6, -3.75], [5.2, -3.75], [6.4, 3.85], [2.2, 3.85], [-5, 3.85]]) E(...food.at(x, z), 0.55, 6, 0.1, 1.3, 0.2);
  for (const [u, v] of [[118, 26], [165, 4], [-138, -34], [128, -58]]) E(u, v, 0.9 + heightUV(u, v), 9, 0.2, 2.6, 0.08);
  const sg = new THREE.PlaneGeometry(1, 1), smoke = new THREE.InstancedMesh(sg, smokeMaterial(), em.length), sa = new Float32Array(em.length * 4); em.forEach(([p, a], i) => { smoke.setMatrixAt(i, _m.makeTranslation(p)); sa.set(a, i * 4); }); sg.setAttribute('aInst', new THREE.InstancedBufferAttribute(sa, 4)); smoke.frustumCulled = false; smoke.renderOrder = 5; group.add(smoke);

  const state = { group, trainU: 60, trainPos: new THREE.Vector3(), flocks };
  state.scare = (p) => { for (const f of flocks) if (_q.setFromMatrixPosition(f.m).distanceTo(p) < 9) f.scare = 1; };
  state.update = (t, dt, cam, d) => {
    const near = d < 95;
    for (const f of fleet) { f.mv.show(near); f.cars.forEach((c, i) => { c.t += (c.dir * c.s * c.l[2] * 0.42 * dt) / c.l[0].len; if (c.t > 1) c.t -= 1; if (c.t < 0) c.t += 1; if (near) f.mv.set(i, c.l[0].matrix(c.t, c.l[1] * 1, c.dir, clamp(Math.min(c.t, 1 - c.t) * 60, 0.001, 1), _m)); }); if (near) f.mv.flush(); }
    const pn = d < 34; ped.show(pn); peds.forEach((p, i) => { p.t += (p.dir * p.s * dt) / p.p.len; if (p.t > 1) p.t -= 1; if (p.t < 0) p.t += 1; if (pn) ped.set(i, p.p.matrix(p.t, p.o, p.dir, p.sc, _m, Math.abs(Math.sin(t * 7 + i)) * 0.006)); }); if (pn) { ped.flush(); ped.meshes.forEach((m, i) => { m.geometry = d < 14 ? pg[i].geo : pg[i].lo; }); }
    state.trainU += dt * 1.55; train.forEach((g, i) => { frameAt(state.trainU - (i * 1.56) / (UPD * Math.cos(RAIL_V * DEG)), RAIL_V, RAIL_H + 0.085, 0, g.matrix); g.matrixWorldNeedsUpdate = true; }); state.trainPos.setFromMatrixPosition(train[2].matrix);
    for (const b of boats) { b.u += (b.dir * b.s * dt) / UPD; if (b.u > (b.hi ?? 84)) b.dir = -1; else if (b.u < (b.lo ?? -84)) b.dir = 1; const v = riverV(b.u) + (b.o * riverHalf(b.u)) / UPD, sl = Math.atan2(riverV(b.u + 0.5) - riverV(b.u - 0.5), 1); frameAt(b.u, v, RIVER_LEVEL + 0.01 + Math.sin(t * 1.7 + b.o * 9) * 0.012, sl + (b.dir < 0 ? Math.PI : 0), b.g.matrix); b.g.matrixWorldNeedsUpdate = true; b.g.visible = d < 90; }
    birds.visible = d < 150;
    if (birds.visible) { for (const f of flocks) f.scare *= Math.exp(-dt * 0.35); bd.forEach((b, i) => {
      const f = b.f, at = (tt, o) => { const a = b.a + tt * (0.42 + 0.06 * Math.sin(b.p)), n = Math.sin(tt * 0.31 + b.p), e = 1 + f.scare * 0.5; return o.set(Math.cos(a) * f.rad * b.rr * e * (1 + 0.22 * Math.sin(tt * 0.23 + f.h)), f.h + b.h + 0.6 * n + 0.7 * Math.sin(tt * 0.4 + f.rad) + f.scare * 2.4, Math.sin(a) * f.rad * b.rr * e * 0.82 + 0.4 * n); };
      at(t, _p); at(t + 0.12, _q); _z.subVectors(_q, _p).normalize(); _y.set(-_p.x, 9, -_p.z).normalize(); _x.crossVectors(_y, _z).normalize(); _y.crossVectors(_z, _x); _x.multiplyScalar(b.s); _y.multiplyScalar(b.s); _z.multiplyScalar(b.s); _m.makeBasis(_x, _y, _z).setPosition(_p).premultiply(f.m); birds.setMatrixAt(i, _m); }); birds.instanceMatrix.needsUpdate = true; }
    smoke.visible = d < 90;
  };
  return state;
}
