import * as THREE from 'three';
import { noise3, R, rng, clamp } from '../core/math.js';
import { G } from '../core/materials.js';

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Bulutlar için döşenebilir 3B gürültü: R perlin-hücre, G ayrıntı */
function cloudTexture(n = 64) {
  const data = new Uint8Array(n * n * n * 2), r = rng(77);
  const worley = (cells) => {
    const p = Array.from({ length: cells ** 3 }, () => [r(), r(), r()]);
    return (x, y, z) => {
      x *= cells; y *= cells; z *= cells;
      const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
      let d = 9;
      for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const a = X + i, b = Y + j, c = Z + k, m = (q) => ((q % cells) + cells) % cells;
        const q = p[(m(c) * cells + m(b)) * cells + m(a)];
        d = Math.min(d, (a + q[0] - x) ** 2 + (b + q[1] - y) ** 2 + (c + q[2] - z) ** 2);
      }
      return 1 - Math.min(1, Math.sqrt(d));
    };
  };
  const w1 = worley(5), w2 = worley(11);
  let o = 0;
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a = x / n, b = y / n, c = z / n;
    const pn = noise3(a * 4, b * 4, c * 4, 4) * 0.6 + noise3(a * 8, b * 8, c * 8, 8) * 0.3 + noise3(a * 16, b * 16, c * 16, 16) * 0.15;
    const W2 = w2(a, b, c);
    data[o++] = clamp(0.5 + pn * 0.55 + (w1(a, b, c) - 0.45) * 0.55) * 255;
    data[o++] = clamp(W2 * 0.75 + (noise3(a * 20, b * 20, c * 20, 20) + 0.5) * 0.25) * 255;
  }
  const t = new THREE.Data3DTexture(data, n, n, n);
  t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

const COMMON = /* glsl */ `
precision highp float; precision highp sampler3D;
varying vec2 vUv;
uniform sampler2D tDepth; uniform mat4 uInvProj, uCamW; uniform vec3 uCam, uSun; uniform float uNight, uTime, uCloud, uCov, uHole;
uniform sampler3D tCloud;
#define PR ${R.toFixed(1)}
vec3 viewPos(vec2 uv, float d) { vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
vec3 rayDir(vec2 uv) { return normalize((uCamW * vec4(viewPos(uv, 0.5), 0.0)).xyz); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec2 sph(vec3 ro, vec3 rd, float r) { float b = dot(ro, rd), c = dot(ro, ro) - r * r, h = b * b - c; if (h < 0.0) return vec2(1e9, -1e9); h = sqrt(h); return vec2(-b - h, -b + h); }
#define C0 (PR + 17.0)
#define C1 (PR + 24.0)
float cover(vec3 p) {
  float a = uTime * 0.0035; float c = cos(a), s = sin(a); p.xz = mat2(c, -s, s, c) * p.xz;
  return texture(tCloud, p * 0.0088 + 0.31).r * 0.72 + texture(tCloud, p * 0.021 + 0.7).r * 0.28;
}
float dens(vec3 p, bool fine) {
  float r = length(p), h = (r - C0) / (C1 - C0);
  if (h < 0.0 || h > 1.0) return 0.0;
  float cv = cover(p * (PR + 20.0) / r) - uCov;
  if (cv < -0.06) return 0.0;
  float a = uTime * 0.0035; float c = cos(a), s = sin(a); vec3 q = p; q.xz = mat2(c, -s, s, c) * q.xz;
  cv -= uHole * smoothstep(0.62, 0.93, dot(p / r, normalize(uCam)));
  float shape = texture(tCloud, q * 0.05 + vec3(0.0, uTime * 0.002, 0.0)).r;
  float prof = smoothstep(0.0, 0.16, h) * smoothstep(1.0, 0.25, h);
  float d = (cv * 7.0 + (shape - 0.5) * 1.5) * prof - (1.0 - prof) * 0.28;
  if (fine && d > 0.0) d -= (1.0 - texture(tCloud, q * 0.17).g) * 0.42 * (1.0 - clamp(d, 0.0, 1.0) * 0.6);
  return clamp(d, 0.0, 1.0);
}
`;

const FRAG = {
  ao: COMMON + /* glsl */ `
uniform vec2 uRes; uniform mat4 uProj;
void main() {
  float d = texture2D(tDepth, vUv).r;
  if (d >= 1.0) { gl_FragColor = vec4(1.0); return; }
  vec2 e = 1.0 / uRes; vec3 p = viewPos(vUv, d);
  vec3 px = viewPos(vUv + vec2(e.x, 0.), texture2D(tDepth, vUv + vec2(e.x, 0.)).r), nx = viewPos(vUv - vec2(e.x, 0.), texture2D(tDepth, vUv - vec2(e.x, 0.)).r);
  vec3 py = viewPos(vUv + vec2(0., e.y), texture2D(tDepth, vUv + vec2(0., e.y)).r), ny = viewPos(vUv - vec2(0., e.y), texture2D(tDepth, vUv - vec2(0., e.y)).r);
  vec3 dx = abs(px.z - p.z) < abs(p.z - nx.z) ? px - p : p - nx, dy = abs(py.z - p.z) < abs(p.z - ny.z) ? py - p : p - ny;
  vec3 n = normalize(cross(dx, dy));
  float rad = clamp(-p.z * 0.02, 0.18, 1.9), scr = min(rad * uProj[1][1] / -p.z * 0.5, 0.16); rad = min(rad, scr * -p.z * 2.0 / uProj[1][1] + 0.01);
  float a0 = ign(gl_FragCoord.xy) * 6.2831, occ = 0.0;
  for (int i = 0; i < 12; i++) {
    float f = (float(i) + 0.5) / 12.0, a = a0 + float(i) * 2.39996;
    vec2 u = vUv + vec2(cos(a) * uRes.y / uRes.x, sin(a)) * f * scr;
    vec3 v = viewPos(u, texture2D(tDepth, u).r) - p; float l = length(v);
    occ += max(0.0, dot(v, n) / (l + 1e-4) - 0.12) * smoothstep(rad * 1.6, rad * 0.5, l);
  }
  gl_FragColor = vec4(clamp(1.0 - occ / 12.0 * 2.0, 0.0, 1.0));
}`,
  cloud: COMMON + /* glsl */ `
uniform float uSteps;
void main() {
  vec3 ro = uCam, rd = rayDir(vUv);
  float z = texture2D(tDepth, vUv).r; float tMax = z >= 1.0 ? 1e6 : length(viewPos(vUv, z));
  vec2 o = sph(ro, rd, C1), i = sph(ro, rd, C0), g = sph(ro, rd, PR);
  if (g.x > 0.0) tMax = min(tMax, g.x);
  float r0 = length(ro), t0, t1;
  if (r0 > C1) { if (o.y < 0.0) { gl_FragColor = vec4(0., 0., 0., 1.); return; } t0 = max(o.x, 0.0); t1 = i.x < 1e8 && i.x > 0.0 ? i.x : o.y; }
  else if (r0 > C0) { t0 = 0.0; t1 = i.x > 0.0 && i.x < 1e8 ? i.x : o.y; }
  else { t0 = i.y; t1 = o.y; }
  t1 = min(t1, tMax);
  if (t1 <= t0 || uCloud < 0.01) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
  t1 = min(t1, t0 + 70.0);
  float n = uSteps, dt = (t1 - t0) / n, t = t0 + dt * ign(gl_FragCoord.xy), T = 1.0; vec3 L = vec3(0.0);
  float mu = dot(rd, uSun); float ph = mix(0.9, 2.4, pow(max(mu, 0.0), 6.0));
  vec3 sunC = mix(vec3(3.1, 2.85, 2.5), vec3(0.16, 0.2, 0.34), uNight);
  for (float k = 0.0; k < n; k++) {
    vec3 p = ro + rd * t; float d = dens(p, true) * uCloud * smoothstep(5.0, 26.0, t);
    if (d > 0.004) {
      float s = 0.0; for (int j = 1; j <= 3; j++) s += dens(p + uSun * float(j) * 1.25, false);
      float h = (length(p) - C0) / (C1 - C0);
      vec3 amb = mix(mix(vec3(0.42, 0.52, 0.68), vec3(0.8, 0.95, 1.2), h), mix(vec3(0.10, 0.07, 0.05), vec3(0.03, 0.045, 0.08), h), uNight);
      float up = max(dot(normalize(p), uSun) + 0.35, 0.05);
      vec3 c = sunC * ph * (exp(-s * 1.5) * 0.75 + exp(-s * 0.35) * 0.18) * min(up, 1.0) * 0.55 + amb * 0.72;
      float a = 1.0 - exp(-d * dt * 0.95); L += T * a * c; T *= 1.0 - a; if (T < 0.02) break;
    }
    t += dt;
  }
  gl_FragColor = vec4(L, T);
}`,
  comp: COMMON + /* glsl */ `
uniform sampler2D tColor, tAO, tClouds; uniform vec2 uHalf; uniform float uAO;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 sky(vec3 rd) {
  float r = length(uCam), m = dot(uCam, rd), b = sqrt(max(r * r - m * m, 0.0));
  if (m > 0.0) b = r + (r - b) * 3.2;
  float a = max(b - PR, 0.0);
  vec3 deep = vec3(0.012, 0.115, 0.43), mid = vec3(0.045, 0.30, 0.78), pale = vec3(0.80, 0.93, 1.06);
  vec3 c = mix(deep, mid, exp(-a / 46.0)); c = mix(c, pale, exp(-a / 10.5) * 0.96);
  float s = max(dot(rd, uSun), 0.0); c += vec3(1.0, 0.85, 0.62) * (pow(s, 1400.0) * 14.0 + pow(s, 60.0) * 0.28 + pow(s, 8.0) * 0.07);
  vec3 nc = mix(vec3(0.0022, 0.004, 0.012), vec3(0.008, 0.019, 0.055), exp(-a / 40.0)); nc += vec3(0.10, 0.075, 0.06) * exp(-a / 7.0);
  vec3 q = rd * 260.0; vec3 id = floor(q); float st = hash(id); float tw = 0.7 + 0.3 * sin(uTime * 2.0 + st * 90.0);
  nc += vec3(0.9, 0.95, 1.1) * smoothstep(0.42, 0.0, length(fract(q) - 0.5)) * step(0.9975, st) * tw * 1.3 * smoothstep(3.0, 25.0, a);
  nc += vec3(0.9, 0.95, 1.0) * (smoothstep(0.99965, 0.99972, dot(rd, uSun)) * 1.6 + pow(s, 400.0) * 0.12);
  return mix(c, nc, uNight);
}
void main() {
  float z = texture2D(tDepth, vUv).r; vec3 rd = rayDir(vUv); vec3 c;
  vec4 src = texture2D(tColor, vUv); float cov = clamp(src.a, 0.0, 1.0); src.rgb /= max(cov, 0.02); // kenar yumuşatma: örtme oranı alfada
  if (z >= 1.0) { c = sky(rd); if (cov > 0.02) c = mix(c, src.rgb, cov); }
  else {
    c = src.rgb; vec3 vp = viewPos(vUv, z); float dist = length(vp); vec3 wp = uCam + rd * dist;
    if (uAO > 0.0) { float ao = 0.0, w = 0.0; for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
      vec2 o = (vec2(x, y) - 0.5) / uHalf; float zz = texture2D(tDepth, vUv + o).r; float k = 1.0 / (0.02 + abs(viewPos(vUv + o, zz).z - vp.z)); ao += texture2D(tAO, vUv + o).r * k; w += k; }
      ao /= w; c *= mix(vec3(1.0), mix(vec3(0.10, 0.085, 0.09), vec3(1.0), ao), uAO); }
    // bulut gölgesi
    float bs = dot(wp, uSun), cs = dot(wp, wp) - (PR + 20.0) * (PR + 20.0); float ts = -bs + sqrt(max(bs * bs - cs, 0.0));
    float sh = smoothstep(uCov, uCov + 0.1, cover(wp + uSun * ts)); c *= 1.0 - 0.42 * sh * uCloud * (1.0 - uNight) * smoothstep(-0.1, 0.3, dot(normalize(wp), uSun));
    vec2 at = sph(uCam, rd, PR + 26.0); float path = dist - max(at.x, 0.0);
    float f = 1.0 - exp(-max(path - 6.0, 0.0) * 0.0048); f *= mix(1.0, 0.45, uNight);
    vec3 hz = mix(vec3(0.60, 0.77, 0.98), vec3(0.028, 0.034, 0.06), uNight); float s = max(dot(rd, uSun), 0.0); hz += vec3(0.4, 0.3, 0.15) * pow(s, 6.0) * (1.0 - uNight);
    c = mix(c, hz, f * 0.8); if (cov < 0.99) c = mix(sky(rd), c, cov);
  }
  vec2 h = 0.75 / uHalf; vec4 cl = (texture2D(tClouds, vUv + h) + texture2D(tClouds, vUv - h) + texture2D(tClouds, vUv + vec2(h.x, -h.y)) + texture2D(tClouds, vUv + vec2(-h.x, h.y))) * 0.25;
  c = c * cl.a + cl.rgb;
  gl_FragColor = vec4(min(max(c, 0.0), 60.0), 1.0);
}`,
  down: /* glsl */ `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFirst;
void main(){ vec3 s = texture2D(tSrc, vUv).rgb * 4.0; s += texture2D(tSrc, vUv + uPx).rgb + texture2D(tSrc, vUv - uPx).rgb + texture2D(tSrc, vUv + vec2(uPx.x, -uPx.y)).rgb + texture2D(tSrc, vUv + vec2(-uPx.x, uPx.y)).rgb; s /= 8.0;
 if (uFirst > 0.5) { float l = max(s.r, max(s.g, s.b)); s *= smoothstep(1.1, 2.4, l); s = min(s, 14.0); } gl_FragColor = vec4(s, 1.0); }`,
  up: /* glsl */ `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx;
void main(){ vec3 s = vec3(0.0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture2D(tSrc, vUv + vec2(x, y) * uPx).rgb * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0); gl_FragColor = vec4(s / 16.0 * 0.9, 1.0); }`,
  final: /* glsl */ `varying vec2 vUv; uniform sampler2D tSrc, tBloom; uniform vec2 uPx; uniform float uExp, uNight, uTime;
vec3 aces(vec3 v) { v = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * v; vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * (a / b), 0.0, 1.0); }
void main(){ vec3 c = texture2D(tSrc, vUv).rgb; vec3 n = texture2D(tSrc, vUv + vec2(uPx.x, 0.)).rgb + texture2D(tSrc, vUv - vec2(uPx.x, 0.)).rgb + texture2D(tSrc, vUv + vec2(0., uPx.y)).rgb + texture2D(tSrc, vUv - vec2(0., uPx.y)).rgb;
 c = max(c + clamp((c - n * 0.25) * 0.22, -0.12, 0.12), 0.0); c += texture2D(tBloom, vUv).rgb * mix(0.05, 0.16, uNight); vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.38;
 c = aces(c * uExp); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, 1.05);
 c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uTime) * 43758.5453) - 0.5) / 255.0 * 1.5; gl_FragColor = vec4(c, 1.0); }`,
};

export class Pipeline {
  constructor(renderer, lite = false) {
    this.r = renderer; this.lite = lite;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.u = {
      tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uCamW: { value: new THREE.Matrix4() },
      uCam: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3() }, uNight: G.uNight, uTime: G.uTime, uCloud: { value: 1 }, uCov: { value: 0.545 }, uHole: { value: 0.2 },
      tCloud: { value: cloudTexture() }, uRes: { value: new THREE.Vector2() }, uHalf: { value: new THREE.Vector2() }, uSteps: { value: 28 }, uAO: { value: 1 },
      tColor: { value: null }, tAO: { value: null }, tClouds: { value: null }, tSrc: { value: null }, tBloom: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 }, uExp: { value: 0.92 },
    };
    this.m = {};
    for (const k in FRAG) this.m[k] = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG[k], depthTest: false, depthWrite: false, toneMapped: false });
    this.m.up.blending = THREE.AdditiveBlending; this.m.up.transparent = true;
    this.samples = 4; this.w = this.h = 0;
  }
  setSize(w, h) {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
    if (w === this.w && h === this.h && this.main?.samples === this.samples) return;
    this.w = w; this.h = h;
    this.main?.depthTexture.dispose();
    for (const t of [this.main, this.ao, this.cl, this.out, ...(this.mips || [])]) t?.dispose();
    const mk = (a, b, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, a), Math.max(1, b), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.main = mk(w, h, { samples: this.samples, depthBuffer: true });
    this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    const a = w >> 1, b = h >> 1;
    this.ao = mk(a, b, { type: THREE.UnsignedByteType }); this.cl = this.lite ? mk(a >> 1, b >> 1) : mk(a, b); this.out = mk(w, h);
    this.mips = []; for (let i = 1; i <= (this.lite ? 4 : 6); i++) this.mips.push(mk(w >> i, h >> i));
    this.u.uRes.value.set(w, h); this.u.uHalf.value.set(a, b);
  }
  pass(mat, target) {
    this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam);
  }
  render(scene, camera, sun) {
    const { r, u, m } = this, auto = r.shadowMap.autoUpdate;
    r.setRenderTarget(this.main); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, camera);
    r.shadowMap.autoUpdate = false;
    u.tDepth.value = this.main.depthTexture; u.tColor.value = this.main.texture;
    u.uInvProj.value.copy(camera.projectionMatrixInverse); u.uProj.value.copy(camera.projectionMatrix); u.uCamW.value.copy(camera.matrixWorld);
    u.uCam.value.setFromMatrixPosition(camera.matrixWorld); u.uSun.value.copy(sun);
    if (u.uAO.value > 0) this.pass(m.ao, this.ao);
    this.pass(m.cloud, this.cl);
    u.tAO.value = this.ao.texture; u.tClouds.value = this.cl.texture;
    this.pass(m.comp, this.out);
    let src = this.out;
    this.mips.forEach((t, i) => { u.tSrc.value = src.texture; u.uPx.value.set(0.7 / t.width, 0.7 / t.height); u.uFirst.value = i ? 0 : 1; this.pass(m.down, t); src = t; });
    r.autoClear = false;
    for (let i = this.mips.length - 1; i > 0; i--) { const t = this.mips[i]; u.tSrc.value = t.texture; u.uPx.value.set(1 / t.width, 1 / t.height); this.pass(m.up, this.mips[i - 1]); }
    r.autoClear = true;
    u.tSrc.value = this.out.texture; u.tBloom.value = this.mips[0].texture; u.uPx.value.set(1 / this.w, 1 / this.h);
    this.pass(m.final, null);
    r.shadowMap.autoUpdate = auto;
  }
}

/** Yansımalar için yordamsal gökyüzü (yerel "yukarı" = +Y) */
export function makeEnvironment(renderer) {
  const w = 256, h = 128, d = new Float32Array(w * h * 4), r = rng(3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const el = Math.sin(((y + 0.5) / h - 0.5) * Math.PI), az = (x / w) * Math.PI * 2, k = (y * w + x) * 4;
    let c;
    if (el > 0) {
      const t = Math.pow(1 - el, 3.2);
      c = [0.24 + 0.78 * t, 0.42 + 0.58 * t, 0.74 + 0.28 * t];
      const cl = clamp((noise3(Math.cos(az) * 3 * (1.2 - el), el * 6, Math.sin(az) * 3 * (1.2 - el)) * 0.5 + noise3(Math.cos(az) * 8, el * 14, Math.sin(az) * 8) * 0.3 - 0.08) * 4) * clamp(el * 6);
      c = c.map((v) => v + (1.35 - v) * cl * 0.8);
    } else {
      const t = clamp(-el * 5); // yansıyan şehir/zemin
      const n = 0.8 + 0.5 * noise3(Math.cos(az) * 9, el * 9, Math.sin(az) * 9) + (r() - 0.5) * 0.1;
      c = [0.62, 0.68, 0.74].map((v, i) => v + ([0.25, 0.235, 0.2][i] * n - v) * t);
    }
    d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 1;
  }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true;
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromEquirectangular(t);
  t.dispose(); pm.dispose();
  return rt.texture;
}
