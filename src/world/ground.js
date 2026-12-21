import * as THREE from 'three';
import { R, DEG, UPD, clamp, smooth, dirOf, uvOf } from '../core/math.js';
import { height, cityMask, mountainMask, waterLevel, riverDist, lakeDist, lagoonDist, RIVER_LEVEL, LAKE } from '../core/layout.js';
import { inject } from '../core/materials.js';

/** Yolları, kaldırımları, parkları küp yüzlerine çizer (gnomonik izdüşüm) */
export class MaskPainter {
  constructor(size = 2048) {
    this.size = size;
    this.ctx = Array.from({ length: 6 }, () => {
      const c = document.createElement('canvas'); c.width = c.height = size;
      const x = c.getContext('2d', { alpha: false }); x.fillStyle = '#000'; x.fillRect(0, 0, size, size); x.lineJoin = x.lineCap = 'round';
      return x;
    });
  }
  proj(f, d) {
    const { x, y, z } = d;
    const [s, t, m] = [[-z, -y, x], [z, -y, -x], [x, z, y], [x, -z, -y], [x, -y, z], [-x, -y, -z]][f];
    return m < 0.18 ? null : [((s / m + 1) / 2) * this.size, ((t / m + 1) / 2) * this.size, m];
  }
  poly(pts, color, soft = 0) { // pts [[u,v]..]
    const ds = pts.map((p) => dirOf(p[0], p[1]));
    this.ctx.forEach((c, f) => {
      const q = ds.map((d) => this.proj(f, d)); if (q.some((p) => !p)) return;
      if (q.every((p) => p[0] < 0) || q.every((p) => p[0] > this.size) || q.every((p) => p[1] < 0) || q.every((p) => p[1] > this.size)) return;
      c.fillStyle = c.strokeStyle = color; c.beginPath(); q.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); c.fill();
      if (soft) { c.lineWidth = (soft * this.size) / (2 * R); c.stroke(); }
    });
  }
  line(pts, w, color, dash) {
    const ds = pts.map((p) => dirOf(p[0], p[1]));
    this.ctx.forEach((c, f) => {
      c.strokeStyle = color; c.setLineDash(dash ? dash.map((x) => (x * this.size) / (2 * R)) : []); c.lineCap = dash ? 'butt' : 'round';
      let on = false, m = 1; c.beginPath();
      for (const d of ds) { const p = this.proj(f, d); if (!p) { on = false; continue; } if (on) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); on = true; m = p[2]; }
      c.lineWidth = (w * this.size) / (2 * R) / Math.max(m, 0.57) ** 1.5; c.stroke();
    });
  }
  circle(u, v, r, color, ring = 0) {
    const pts = []; const cv = Math.max(Math.cos(v * DEG), 0.02);
    for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2; pts.push([u + (Math.cos(a) * r) / UPD / cv, v + (Math.sin(a) * r) / UPD]); }
    if (Math.abs(v) > 80) { pts.length = 0; const l = 90 - r / UPD; for (let i = 0; i <= 64; i++) pts.push([(i / 64) * 360, Math.sign(v) * l]); }
    ring ? this.line(pts, ring, color) : this.poly(pts, color);
  }
  texture() {
    const t = new THREE.CubeTexture(this.ctx.map((c) => c.canvas));
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  }
}

/** Küp-küre: 6 yüz × n×n */
export async function buildTerrain(n, tick) {
  const land = new THREE.Group(), water = new THREE.Group(), N = n + 1;
  const axes = [[[0, 0, -1], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]]];
  const d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const at = (ax, i, j) => {
    const s = Math.tan(((i / n) * 2 - 1) * Math.PI / 4), t = Math.tan(((j / n) * 2 - 1) * Math.PI / 4);
    return d.set(ax[0][0] * s + ax[1][0] * t + ax[2][0], ax[0][1] * s + ax[1][1] * t + ax[2][1], ax[0][2] * s + ax[1][2] * t + ax[2][2]).normalize();
  };
  for (let f = 0; f < 6; f++) {
    const ax = axes[f], M = N + 2, H = new Float32Array(M * M), P = new Float32Array(M * M * 3);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { // komşu satırlar dahil → dikişsiz normal
      at(ax, i - 1, j - 1); const [u, v] = uvOf(d), h = height(d, u, v), k = j * M + i;
      H[k] = h; P[k * 3] = d.x * (R + h); P[k * 3 + 1] = d.y * (R + h); P[k * 3 + 2] = d.z * (R + h);
    }
    const pos = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3), zone = new Float32Array(N * N * 4), idx = new Uint32Array(n * n * 6);
    const wpos = new Float32Array(N * N * 3), wdep = new Float32Array(N * N), widx = [], wl = new Float32Array(N * N).fill(-99);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i, m = (j + 1) * M + i + 1;
      pos.set(P.subarray(m * 3, m * 3 + 3), k * 3);
      a.fromArray(P, (m + 1) * 3).sub(b.fromArray(P, (m - 1) * 3)); b.fromArray(P, (m + M) * 3).sub(c.fromArray(P, (m - M) * 3));
      a.cross(b).normalize(); nor.set([a.x, a.y, a.z], k * 3);
      at(ax, i, j); const [u, v] = uvOf(d);
      const wd = Math.min(riverDist(u, v), u < -80 || u > 160 ? lakeDist(d) : 99, u > 95 ? lagoonDist(d) : 99);
      zone.set([cityMask(u, v), mountainMask(d, u, v), smooth(2.2, 0, wd), H[m]], k * 4);
      const L = waterLevel(d, u, v);
      if (L !== null && H[m] < L + 0.6) { wl[k] = L; wdep[k] = L - H[m]; }
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * N + i, o = (j * n + i) * 6;
      idx.set([k, k + 1, k + N, k + 1, k + N + 1, k + N], o);
      const q = [k, k + 1, k + N, k + N + 1];
      if (q.some((x) => wl[x] > -50 && wdep[x] > 0)) {
        const L = Math.max(...q.map((x) => wl[x]));
        for (const x of q) if (wl[x] < -50) { wl[x] = L; const jj = Math.floor(x / N), ii = x % N; wdep[x] = L - H[(jj + 1) * M + ii + 1]; }
        widx.push(k, k + 1, k + N, k + 1, k + N + 1, k + N);
      }
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; at(ax, i, j).multiplyScalar(R + Math.max(wl[k], RIVER_LEVEL)); wpos.set([d.x, d.y, d.z], k * 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(N * N * 2), 2));
    g.setAttribute('aZone', new THREE.BufferAttribute(zone, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    land.add(new THREE.Mesh(g));
    if (widx.length) {
      const w = new THREE.BufferGeometry();
      w.setAttribute('position', new THREE.BufferAttribute(wpos, 3));
      const wn = new Float32Array(N * N * 3); for (let i = 0; i < N * N; i++) { d.fromArray(wpos, i * 3).normalize(); wn.set([d.x, d.y, d.z], i * 3); }
      w.setAttribute('normal', new THREE.BufferAttribute(wn, 3)); w.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(N * N * 2), 2)); w.setAttribute('aDepth', new THREE.BufferAttribute(wdep, 1)); w.setIndex(widx);
      water.add(new THREE.Mesh(w));
    }
    await tick?.((f + 1) / 6);
  }
  return { land, water };
}

export function groundMaterial(mask) {
  const m = new THREE.MeshStandardMaterial();
  m.userData.uniforms = { uMask: { value: mask } };
  return inject(m, /* glsl */ `
    vec3 d = normalize(vP); vec3 w = pow(abs(normalize(vN)), vec3(5.0)); w /= w.x + w.y + w.z; float dist = length(vViewPosition);
    #define TRI(s) (texture2D(uNoise, vP.zy * (s)) * w.x + texture2D(uNoise, vP.xz * (s)) * w.y + texture2D(uNoise, vP.xy * (s)) * w.z)
    vec4 nA = TRI(0.045), nB = TRI(0.29), nC = TRI(1.45);
    float slope = 1.0 - dot(normalize(vN), d); vec3 mk = textureCube(uMask, d).rgb; float cityK = vZone.x, mtn = vZone.y, bank = vZone.z, hh = vZone.w;
    // kırsal: tarla parselleri
    float va = asin(clamp(d.y, -1.0, 1.0)) * 50.0, row = floor(va / 3.3 + 0.13 * sin(d.x * 9.0)), cl = cos((row + 0.5) * 3.3 / 50.0);
    float ua = atan(d.x, d.z) * 50.0 * cl, wd = 2.4 + 2.6 * h11(row + 9.0), cell = floor(ua / wd); vec2 pc = vec2(cell, row); float kt = h21(pc + 5.0);
    float ang = h21(pc + 2.0) < 0.5 ? 0.0 : 1.57; float ln = (ang < 1.0 ? va : ua) * 4.2; float fr = smoothstep(0.7, 0.2, fwidth(ln)); float rows = 0.5 + 0.5 * cos(ln * 6.2831) * fr;
    vec3 soil = mix(vec3(0.27, 0.15, 0.08), vec3(0.36, 0.22, 0.12), nB.r), crop;
    if (kt < 0.3) { crop = mix(soil, vec3(0.085, 0.15, 0.035), 0.35 + 0.6 * rows); float bl = smoothstep(0.33, 0.14, TRI(1.05).b) * smoothstep(0.25, 0.6, rows + 0.3); crop = mix(crop, vec3(0.86, 0.85, 0.8), mix(0.17, bl, smoothstep(60.0, 16.0, dist))); sH = rows * 0.09 + bl * 0.05; }
    else if (kt < 0.45) { crop = mix(vec3(0.46, 0.31, 0.1), vec3(0.63, 0.46, 0.17), nC.r * 0.7 + rows * 0.3); sH = rows * 0.03 ; }
    else if (kt < 0.6) { crop = soil * (0.65 + 0.55 * rows); sH = rows * 0.08; }
    else if (kt < 0.86) { crop = mix(soil * 0.8, mix(vec3(0.08, 0.13, 0.035), vec3(0.15, 0.21, 0.06), nB.g), 0.4 + 0.6 * rows); sH = rows * 0.1 ; }
    else { crop = mix(vec3(0.1, 0.17, 0.03), vec3(0.75, 0.48, 0.03), smoothstep(0.36, 0.12, TRI(1.6).b) * 0.75); sH = rows * 0.08; }
    crop *= 0.75 + 0.5 * nA.a; float ed = min(min(fract(ua / wd), 1.0 - fract(ua / wd)) * wd, min(fract(va / 3.3 + 0.13 * sin(d.x * 9.0)), 1.0 - fract(va / 3.3 + 0.13 * sin(d.x * 9.0))) * 3.3);
    crop = mix(mix(vec3(0.4, 0.32, 0.2), vec3(0.12, 0.17, 0.05), smoothstep(0.4, 0.6, nB.r)), crop, smoothstep(0.08, 0.16, ed));
    vec3 grass = mix(vec3(0.105, 0.125, 0.045), vec3(0.27, 0.225, 0.11), smoothstep(0.35, 0.68, nB.r + (nA.r - 0.5) * 0.8)); grass *= 0.72 + 0.55 * nC.g;
    float wild = clamp(mtn * 3.0 + smoothstep(0.02, 0.06, slope) + bank * 0.8 + smoothstep(1.5, 2.4, hh) + smoothstep(-0.4, -1.5, hh) + smoothstep(0.55, 0.68, nA.a), 0.0, 1.0);
    c = mix(crop, grass, wild); sH *= 1.0 - wild; sG = (gradT(1.45) * 0.3 + gradT(0.29) * 0.2) * wild;
    // dağ: maki → kaya → kar
    vec3 rk = mix(vec3(0.25, 0.225, 0.19), vec3(0.45, 0.41, 0.345), nB.r) * (0.65 + 0.7 * nC.r); float strata = texture2D(uNoise, vec2(hh * 0.25 + nB.r * 0.12, 0.3)).r; rk *= 0.8 + 0.4 * strata;
    float rockK = smoothstep(0.17, 0.36, slope + (nB.r - 0.5) * 0.2 + smoothstep(3.0, 7.0, hh) * 0.14); c = mix(c, rk, rockK * (1.0 - cityK)); sH *= 1.0 - rockK * (1.0 - cityK); sG = mix(sG, gradT(0.22) * 1.0 + gradT(0.63) * 0.9 + gradT(1.9) * 0.6, rockK * (1.0 - cityK));
    float snow = smoothstep(6.2, 8.0, hh + (nB.r - 0.5) * 2.6 - slope * 5.0) * mtn; c = mix(c, vec3(0.86, 0.9, 0.95), snow); sR = mix(0.95, 0.6, snow); sG *= 1.0 - 0.7 * snow;
    // şehir zemini
    vec3 lot = mix(vec3(0.33, 0.29, 0.24), vec3(0.45, 0.42, 0.37), nB.r) * (0.75 + 0.5 * nC.r); lot = mix(lot, grass, smoothstep(0.5, 0.62, nA.r) * 0.75); c = mix(c, lot, cityK); sG = mix(sG, gradT(1.45) * 0.12, cityK); sH *= 1.0 - cityK;
    // park, kaldırım, asfalt
    float gr = smoothstep(0.35, 0.65, mk.b) * (1.0 - rockK * (1.0 - cityK)) * smoothstep(0.24, 0.12, slope), pv = smoothstep(0.35, 0.65, mk.g), rd = smoothstep(0.25, 0.45, mk.r), lnk = smoothstep(0.84, 0.97, mk.r);
    vec3 lawn = mix(vec3(0.085, 0.125, 0.038), vec3(0.17, 0.195, 0.075), nB.r) * (0.65 + 0.7 * nC.g); c = mix(c, lawn, gr); sG = mix(sG, gradT(2.4) * 0.25, gr); sH *= 1.0 - gr;
    vec2 pq = w.y > 0.5 ? vP.xz : (w.x > w.z ? vP.zy : vP.xy); vec2 pb = blocks(pq, vec2(0.1, 0.05), 0.005); float pf = smoothstep(0.02, 0.07, fwidth(pq.y));
    vec3 pav = mix(vec3(0.47, 0.42, 0.36), vec3(0.58, 0.53, 0.46), mix(pb.y, 0.5, pf)) * (0.72 + 0.5 * nB.r) * (1.0 - 0.35 * pb.x * (1.0 - pf)); c = mix(c, pav, pv); sH = mix(sH, (1.0 - pb.x) * 0.006 * (1.0 - pf), pv);
    vec3 asp = vec3(0.135, 0.132, 0.126) * (0.7 + 0.65 * nB.r) * (0.8 + 0.4 * nC.g); asp = mix(asp, asp * 0.74, smoothstep(0.56, 0.72, nB.a)); asp *= 1.0 - 0.35 * smoothstep(0.035, 0.0, abs(nB.r - 0.5)) * nC.r; asp = mix(asp, vec3(0.52), lnk * smoothstep(0.25, 0.6, nC.r + 0.1)); c = mix(c, asp, rd); sG *= 1.0 - rd; sH *= 1.0 - rd; sR = mix(sR, 0.8, max(max(rd, pv), cityK));
    // kıyı: rıhtım taşı / kum
    float shore = smoothstep(0.25, -0.15, hh) * bank; vec3 quay = vec3(0.42, 0.38, 0.32) * (0.6 + 0.7 * nC.r) * (0.75 + 0.35 * step(0.12, fract(hh * 7.0))); vec3 sand = mix(vec3(0.42, 0.34, 0.22), vec3(0.24, 0.2, 0.13), nB.r); c = mix(c, mix(sand, quay, cityK), shore * step(-90.0, hh)); c = mix(c, vec3(0.05, 0.075, 0.06), smoothstep(-0.55, -0.75, hh) * step(hh, 5.0) * bank);
    float lamp = pow(1.0 - nB.b, 3.0); sE = vec3(1.0, 0.56, 0.2) * uNight * (rd * 0.16 + pv * 0.13) * (0.35 + lamp * 1.6);`,
  { vertPars: 'attribute vec4 aZone; varying vec4 vZone;', vertBegin: 'vZone = aZone;', fragPars: 'varying vec4 vZone; uniform samplerCube uMask;', key: 'ground' });
}

export function waterMaterial() {
  const m = new THREE.MeshStandardMaterial({ transparent: true });
  return inject(m, /* glsl */ `
    vec3 d = normalize(vP); vec3 w = pow(abs(d), vec3(5.0)); w /= w.x + w.y + w.z; float dist = length(vViewPosition);
    #define TRI(s, o) (texture2D(uNoise, vP.zy * (s) + (o)) * w.x + texture2D(uNoise, vP.xz * (s) + (o)) * w.y + texture2D(uNoise, vP.xy * (s) + (o)) * w.z)
    float t = uTime; vec4 a = TRI(0.16, vec2(-t * 0.010, t * 0.003)), b = TRI(0.41, vec2(-t * 0.021, -t * 0.006)), e = TRI(1.1, vec2(-t * 0.045, t * 0.02));
    float dp = vDep; vec3 deep = vec3(0.012, 0.085, 0.085), shal = vec3(0.10, 0.20, 0.135);
    c = mix(shal, deep, smoothstep(0.0, 0.85, dp + (a.r - 0.5) * 0.3)); float foam = smoothstep(0.16, 0.0, dp + (b.r - 0.5) * 0.25) * smoothstep(0.42, 0.62, e.r + 0.08 * sin(t * 1.3 + dp * 30.0)); c = mix(c, vec3(0.7, 0.75, 0.72), foam * 0.55);
    float nr = smoothstep(110.0, 10.0, dist);
    #define TG(s, o, k) { vec2 g0 = texture2D(uGrad, vP.zy * (s) + (o)).rg - 0.5, g1 = texture2D(uGrad, vP.xz * (s) + (o)).rg - 0.5, g2 = texture2D(uGrad, vP.xy * (s) + (o)).rg - 0.5; gr += (k) * (vec3(0.0, g0.y, g0.x) * w.x + vec3(g1.x, 0.0, g1.y) * w.y + vec3(g2.x, g2.y, 0.0) * w.z); }
    vec3 gr = vec3(0.0); TG(0.10, vec2(-t * 0.008, t * 0.003), 0.55) TG(0.27, vec2(-t * 0.016, -t * 0.007), 0.5) TG(0.7, vec2(-t * 0.03, t * 0.017), 0.42 * nr) TG(1.6, vec2(t * 0.02, -t * 0.05), 0.22 * nr * nr)
    wN = normalize(d - (gr - d * dot(gr, d)) * mix(0.35, 0.8, nr)); sR = mix(0.16, 0.07, nr) + foam * 0.5; diffuseColor.a = clamp(0.45 + dp * 1.4, 0.0, 0.97);
    sE = vec3(1.0, 0.55, 0.2) * uNight * smoothstep(0.52, 0.7, b.r) * 0.02;`,
  { vertPars: 'attribute float aDepth; varying float vDep;', vertBegin: 'vDep = aDepth;', fragPars: 'varying float vDep; vec3 wN = vec3(0.0, 1.0, 0.0);', key: 'water', normal: 'normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);' });
}
