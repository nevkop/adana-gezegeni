import * as THREE from 'three';
import { noise3, rng, clamp } from './math.js';

export const G = {
  uTime: { value: 0 },
  uNight: { value: 0 },
  uNoise: { value: null },
  uGrad: { value: null },
  uSunW: { value: new THREE.Vector3(0, 1, 0) },
};

// --- Döşenebilir gürültü dokusu: R fbm, G ince tane, B hücre, A orta fbm ---
export function makeNoiseTexture(size = 512) {
  const data = new Uint8Array(size * size * 4);
  const r = rng(5);
  const cells = 24;
  const pts = Array.from({ length: cells * cells }, () => [r(), r()]);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      let f = 0, a = 0.5, p = 8;
      for (let o = 0; o < 5; o++) { f += a * noise3(u * p, v * p, 1.5 + o, p); a *= 0.55; p *= 2; }
      let m = 0; a = 0.6; p = 4;
      for (let o = 0; o < 3; o++) { m += a * noise3(u * p, v * p, 7.3 + o, p); a *= 0.5; p *= 2; }
      const cx = Math.floor(u * cells), cy = Math.floor(v * cells);
      let d = 9;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const q = pts[((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)];
        d = Math.min(d, Math.hypot(cx + i + q[0] - u * cells, cy + j + q[1] - v * cells));
      }
      const k = (y * size + x) * 4;
      data[k] = clamp(f * 0.62 + 0.5) * 255;
      data[k + 1] = (0.5 + 0.35 * noise3(u * 128, v * 128, 3.1, 128) + (r() - 0.5) * 0.4) * 255;
      data[k + 2] = clamp(d) * 255;
      data[k + 3] = clamp(m * 0.7 + 0.5) * 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  // yükseklik türevleri (su dalgaları için)
  const gd = new Uint8Array(size * size * 4), at = (x, y) => data[(((y + size) % size) * size + ((x + size) % size)) * 4];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const k = (y * size + x) * 4; gd[k] = clamp(0.5 + (at(x + 2, y) - at(x - 2, y)) / 110) * 255; gd[k + 1] = clamp(0.5 + (at(x, y + 2) - at(x, y - 2)) / 110) * 255; gd[k + 3] = 255; }
  const g = new THREE.DataTexture(gd, size, size, THREE.RGBAFormat); g.wrapS = g.wrapT = THREE.RepeatWrapping; g.minFilter = THREE.LinearMipmapLinearFilter; g.magFilter = THREE.LinearFilter; g.generateMipmaps = true; g.anisotropy = 8; g.needsUpdate = true; G.uGrad.value = g;
  return t;
}

// Ortam ışığı: her noktada "yukarı" gezegenin merkezinden dışarıdır.
const LOCAL_ENV = /* glsl */ `
vec3 adWorldPos() { return cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz; }
vec3 adLocal(vec3 v) {
  vec3 u = normalize(adWorldPos());
  float k = max(1.0 + u.y, 1e-3);
  vec3 s = u + vec3(0.0, 1.0, 0.0);
  return v - s * (dot(s, v) / k) + vec3(0.0, 2.0 * dot(u, v), 0.0);
}
`;
export function patchEnvironment() {
  const k = 'envmap_physical_pars_fragment';
  if (THREE.ShaderChunk[k].includes('adLocal')) return;
  const src = THREE.ShaderChunk[k].replaceAll('envMapRotation * worldNormal', 'adLocal(worldNormal)')
    .replaceAll('envMapRotation * reflectVec', 'adLocal(reflectVec)');
  THREE.ShaderChunk[k] = `#ifdef USE_ENVMAP\n${LOCAL_ENV}\n#endif\n${src}`;
}

export const VERT_PARS = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec3 vDims; varying float vSeed; varying vec2 vUvU;
`;
/** Telefon: kabartma tek düzlemden okunur (üçte bir doku okuması) */
export const setLite = () => { FRAG_PARS = '#define AD_LITE\n' + FRAG_PARS; };
export let FRAG_PARS = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec3 vDims; varying float vSeed; varying vec2 vUvU;
uniform sampler2D uNoise; uniform float uTime, uNight; uniform vec3 uSunW;
float sH = 0.0; float sR = 0.8; float sM = 0.0; vec3 sE = vec3(0.0); float sBump = 1.0; vec3 sG = vec3(0.0);
uniform sampler2D uGrad;
#ifdef AD_LITE
vec3 gradT(float s) { vec3 a = abs(vN); if (a.y >= a.x && a.y >= a.z) { vec2 b = texture2D(uGrad, vP.xz * s).rg - 0.5; return vec3(b.x, 0.0, b.y); } if (a.x > a.z) { vec2 b = texture2D(uGrad, vP.zy * s).rg - 0.5; return vec3(0.0, b.y, b.x); } vec2 b = texture2D(uGrad, vP.xy * s).rg - 0.5; return vec3(b, 0.0); }
#else
vec3 gradT(float s) { vec3 w = pow(abs(normalize(vN)), vec3(4.0)); w /= w.x + w.y + w.z; vec2 a = texture2D(uGrad, vP.zy * s).rg - 0.5, b = texture2D(uGrad, vP.xz * s).rg - 0.5, e = texture2D(uGrad, vP.xy * s).rg - 0.5; return vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(e.x, e.y, 0.0) * w.z; }
#endif
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 h23(vec2 p) { return vec3(h21(p), h21(p + 17.3), h21(p + 41.7)); }
vec3 bumpN(vec3 n, vec3 p, float h) {
  vec3 dx = dFdx(p), dy = dFdy(p);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  vec2 dh = vec2(dFdx(h), dFdy(h)) + vec2(dot(sG, dFdx(vP)), dot(sG, dFdy(vP)));
  vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * n - g + n * 1e-9);
}
// çizgi maskesi: x tam sayılarda 1, kalınlık w; uzaklaşınca ortalamaya söner
float aaLine(float x, float w) {
  float fw = max(fwidth(x), 1e-5);
  float d = abs(fract(x - 0.5) - 0.5);
  float l = 1.0 - smoothstep(w * 0.5 - fw * 0.5, w * 0.5 + fw, d);
  return mix(l, w, smoothstep(0.35, 0.9, fw));
}
float box1(float x, float a, float b) { float f = fwidth(x) * 0.7 + 1e-5; return smoothstep(a - f, a + f, x) * (1.0 - smoothstep(b - f, b + f, x)); }
vec2 faceUV() {
  vec3 n = abs(vN);
  if (n.y > 0.65) return vP.xz;
  return n.x > n.z ? vP.zy : vP.xy;
}
// örgü taş: xy uv, dönüş: x derz, y taş kimliği
vec2 blocks(vec2 uv, vec2 sz, float joint) {
  vec2 q = uv / sz; float row = floor(q.y);
  q.x += 0.5 * mod(row, 2.0) + h11(row + 3.0) * 0.3;
  float j = max(aaLine(q.x, joint / sz.x), aaLine(q.y, joint / sz.y));
  return vec2(j, h21(vec2(floor(q.x), row)));
}
`;

const KINDS = {
  // Sıva
  plaster: /* glsl */ `
    vec2 uv = faceUV(); vec4 n1 = texture2D(uNoise, uv * 0.9), n2 = texture2D(uNoise, uv * 0.13);
    c *= 0.86 + 0.3 * n2.a; c = mix(c, c * vec3(0.72, 0.66, 0.6), smoothstep(0.56, 0.8, n2.r) * 0.5);
    sG = gradT(1.5) * 0.12; sR = 0.86;`,
  // Kesme taş
  ashlar: /* glsl */ `
    vec2 uv = faceUV(); float far = smoothstep(0.012, 0.07, fwidth(uv.y)); vec4 n1 = texture2D(uNoise, uv * 1.7), n2 = texture2D(uNoise, uv * 0.11), n3 = texture2D(uNoise, uv * 5.3);
    vec2 b = blocks(uv + (n1.ra - 0.5) * 0.012, vec2(0.115, 0.056), 0.005);
    c *= 0.84 + 0.28 * mix(b.y, 0.5, far); c = mix(c, c * mix(vec3(1.07, 0.97, 0.86), vec3(0.92, 0.95, 0.98), fract(b.y * 7.0)), 0.7 * (1.0 - far)); c *= 0.78 + 0.34 * n1.r + 0.12 * n3.g; c *= 1.0 - 0.3 * b.x * (1.0 - far);
    c = mix(c, c * vec3(0.5, 0.48, 0.44), smoothstep(0.5, 0.76, n2.r + (n1.a - 0.5) * 0.3) * 0.55); c = mix(c, vec3(0.13, 0.125, 0.1), smoothstep(0.62, 0.8, n1.a * 0.6 + n2.a * 0.5) * 0.35);
    sH = (1.0 - b.x) * 0.006 * (0.6 + 0.8 * b.y) ; sG = gradT(1.7) * 0.35 + gradT(5.3) * 0.3; sR = 0.93; sE = c * vec3(1.0, 0.6, 0.28) * uNight * 0.42;`,
  // Mermer / işlenmiş açık taş
  marble: /* glsl */ `
    vec2 uv = faceUV(); float far = smoothstep(0.012, 0.07, fwidth(uv.y)); vec2 b = blocks(uv, vec2(0.2, 0.09), 0.003); vec4 n1 = texture2D(uNoise, uv * 0.7), n2 = texture2D(uNoise, uv * 0.09), n4 = texture2D(uNoise, vec2(uv.x * 1.3, uv.y * 0.12));
    c *= 0.95 + 0.09 * mix(b.y, 0.5, far); c *= 0.87 + 0.22 * n1.r; c *= 1.0 - 0.13 * b.x * (1.0 - far); c = mix(c, c * vec3(0.72, 0.68, 0.62), smoothstep(0.48, 0.78, n2.a) * 0.45); c *= 1.0 - 0.2 * smoothstep(0.52, 0.75, n4.r);
    sH = (1.0 - b.x) * 0.0015 + n1.r * 0.002; sR = 0.72; sE = c * vec3(1.0, 0.7, 0.4) * uNight * 0.5;`,
  // Tuğla
  brick: /* glsl */ `
    vec2 uv = faceUV(); vec2 b = blocks(uv, vec2(0.075, 0.024), 0.0055); vec4 n1 = texture2D(uNoise, uv * 2.0), n2 = texture2D(uNoise, uv * 0.15); float far = smoothstep(0.004, 0.025, fwidth(uv.y));
    c *= 0.74 + 0.48 * mix(b.y, 0.5, far); c = mix(c, vec3(0.56, 0.5, 0.43), mix(b.x, 0.28, far) * 0.6); c *= 0.7 + 0.55 * n2.r; c *= 0.85 + 0.3 * n1.r; sH = (1.0 - b.x) * 0.003 * (1.0 - far) + n1.r * 0.004; sR = 0.93; sE = c * vec3(1.0, 0.6, 0.28) * uNight * 0.35;`,
  // Siyah-beyaz almaşık taş (Ulu Cami)
  ablaq: /* glsl */ `
    vec2 uv = faceUV(); float row = floor(vP.y / 0.075); float s = step(mod(row, 6.0), 0.5) + step(abs(mod(row, 6.0) - 2.0), 0.4) * 0.8; s = min(s, 1.0); float fw = smoothstep(0.05, 0.2, fwidth(vP.y)); vec2 b = blocks(uv, vec2(0.17, 0.075), 0.005); vec4 n1 = texture2D(uNoise, uv * 1.5), n2 = texture2D(uNoise, uv * 0.2);
    c = mix(vec3(0.66, 0.61, 0.52), vec3(0.085, 0.085, 0.088), mix(s, 0.26, fw)); c *= 0.76 + 0.4 * n1.r; c *= 0.8 + 0.4 * n2.a; c *= 1.0 - 0.25 * b.x; sH = (1.0 - b.x) * 0.003 + n1.r * 0.005; sR = 0.85; sE = c * vec3(1.0, 0.7, 0.4) * uNight * 0.45;`,
  // Kiremit
  tile: /* glsl */ `
    vec2 uv = abs(vN.x) > abs(vN.z) ? vP.zx : vP.xz; vec2 q = uv / vec2(0.046, 0.075); float rowh = fract(q.y), w = abs(sin(q.x * 3.14159)), far = smoothstep(0.14, 0.42, fwidth(q.x)); float id = h21(floor(q)); vec4 n1 = texture2D(uNoise, uv * 0.9), n2 = texture2D(uNoise, uv * 0.22);
    float g0 = dot(c, vec3(0.3, 0.5, 0.2)); c = mix(vec3(g0), c, 0.72); c *= mix(0.42 + 0.62 * w, 0.82, far) * (0.7 + 0.5 * mix(id, 0.5, far)); c = mix(c, c * vec3(1.25, 1.08, 0.85), step(0.8, id) * (1.0 - far)); c *= 0.62 + 0.7 * n2.r; c = mix(c, vec3(0.12, 0.11, 0.085), smoothstep(0.5, 0.78, n2.a * 0.7 + n1.r * 0.4) * 0.65);
    sH = mix(w * 0.012 + rowh * 0.007, 0.0, far); sR = 0.92;`,
  // Kurşun kubbe: uv.x çevre 0..1
  lead: /* glsl */ `
    float u32 = vUvU.x * 40.0; float ribs = aaLine(u32, 0.07), rings = aaLine(vP.y * 6.0, 0.03); vec4 n1 = texture2D(uNoise, vP.xz * 0.35 + vP.y * 0.1), n2 = texture2D(uNoise, vec2(vUvU.x * 6.0, vUvU.y * 0.8)); float pan = h21(vec2(floor(u32), floor(vP.y * 6.0)));
    c *= 0.88 + 0.16 * pan * (1.0 - smoothstep(0.2, 0.8, fwidth(u32))); c *= 0.7 + 0.5 * n1.r; c = mix(c, c * vec3(1.18, 1.14, 1.05), smoothstep(0.5, 0.75, n2.r) * 0.6); c *= 1.0 - rings * 0.12;
    sH = ribs * 0.008 + n1.r * 0.004; sR = 0.62 + 0.2 * n1.a; sM = 0.18; sE = c * vec3(1.0, 0.75, 0.5) * uNight * 0.2;`,
  wood: /* glsl */ `
    vec2 uv = faceUV(); float pl = aaLine(uv.x * 14.0, 0.08); vec4 n1 = texture2D(uNoise, uv * vec2(4.0, 0.3));
    c *= 0.7 + 0.6 * n1.r; c *= 1.0 - 0.45 * pl; sH = -pl * 0.006 + n1.r * 0.004; sR = 0.75;`,
  concrete: /* glsl */ `
    vec2 uv = faceUV(); vec4 n1 = texture2D(uNoise, uv * 0.8), n2 = texture2D(uNoise, vec2(uv.x * 0.5, uv.y * 0.06));
    c *= 0.8 + 0.4 * n1.r; c *= 0.8 + 0.4 * n2.r; c *= 1.0 - 0.14 * max(aaLine(uv.x * 1.4, 0.02), aaLine(uv.y * 1.7, 0.02));
    sH = n1.g * 0.003; sR = 0.85;`,
  metal: /* glsl */ `
    vec4 n1 = texture2D(uNoise, faceUV() * 0.9); c *= 0.8 + 0.4 * n1.r; sR = 0.42 + 0.3 * n1.a; sM = 0.75;`,
  paint: /* glsl */ `
    vec4 n1 = texture2D(uNoise, faceUV() * 0.7); c *= 0.88 + 0.24 * n1.r; sR = 0.42; sM = 0.0;`,
  copper: /* glsl */ `
    vec4 n1 = texture2D(uNoise, vP.xz * 0.8 + vP.y); float d = texture2D(uNoise, vUvU * vec2(3.0, 1.0) + vP.xz * 0.6).b;
    c *= 0.75 + 0.45 * n1.r; sG = gradT(1.9) * 0.4; sH = d * 0.004; sR = 0.26 + 0.2 * n1.a; sM = 1.0; sE += c * vec3(1.0, 0.72, 0.45) * uNight * 0.8;`,
  rock: /* glsl */ `
    vec2 uv = faceUV(); vec4 n1 = texture2D(uNoise, uv * 0.5), n2 = texture2D(uNoise, uv * 2.1);
    c *= 0.6 + 0.8 * n1.r; c *= 0.8 + 0.4 * n2.r; sH = 0.0; sG = gradT(0.7) * 1.0 + gradT(2.3) * 0.75; sR = 0.95;`,
  fabric: /* glsl */ `
    float s = aaLine(vP.x * 5.0 + 0.25, 0.5); vec4 n1 = texture2D(uNoise, vP.xz * 0.8);
    c = mix(c, vec3(0.86, 0.82, 0.74), s); c *= 0.8 + 0.35 * n1.r; sR = 0.95; sE = c * 0.12 * (1.0 - uNight);`,
  // Yontma moloz taş (Varda)
  rubble: /* glsl */ `
    vec2 uv = faceUV(); vec4 n1 = texture2D(uNoise, uv * 1.6), n2 = texture2D(uNoise, uv * 0.12), n3 = texture2D(uNoise, uv * 4.1); float far = smoothstep(0.02, 0.1, fwidth(uv.y)); vec2 b = blocks(uv + (n1.ra - 0.5) * 0.05, vec2(0.2, 0.105), 0.014);
    c *= 0.72 + 0.46 * mix(b.y, 0.5, far); c *= 0.62 + 0.75 * n1.r; c = mix(c, c * vec3(1.15, 0.93, 0.7), smoothstep(0.5, 0.7, n2.a) * 0.6); c *= 1.0 - 0.45 * b.x * (1.0 - far); sH = (1.0 - b.x) * 0.014; sG = gradT(1.6) * 0.8 + gradT(4.1) * 0.4; sR = 0.95; sE = c * vec3(1.0, 0.65, 0.35) * uNight * 0.3;`,
  canvas: /* glsl */ `vec4 n1 = texture2D(uNoise, vP.xz * 0.8 + vP.y), n2 = texture2D(uNoise, vP.xz * 0.25); c *= 0.72 + 0.4 * n1.r; c *= 0.75 + 0.4 * n2.a; sG = gradT(0.6) * 0.35; sR = 0.95; sE = c * 0.06 * (1.0 - uNight) + c * vec3(1.0, 0.6, 0.3) * uNight * 0.3;`,
  shop: /* glsl */ `vec2 q = faceUV(); vec2 g = floor(q * vec2(24.0, 18.0)); vec3 h = h23(g + floor(vP.xz * 1.3)); c = mix(vec3(0.03, 0.025, 0.02), h * vec3(0.32, 0.24, 0.17), step(0.35, h.x) * 0.8); c *= 0.5 + smoothstep(0.5, 0.0, fract(q.y)) ; sR = 0.8; sE = vec3(1.0, 0.66, 0.36) * (0.05 + 0.5 * uNight) * (0.3 + 0.7 * h.y);`,
  foam: /* glsl */ `vec4 n1 = texture2D(uNoise, vP.xz * 0.9 + vec2(0.0, -uTime * 0.12) + vec2(0.0, vP.y * 0.7 + uTime * 0.25)), n2 = texture2D(uNoise, vP.xz * 2.6 + vec2(uTime * 0.05, vP.y * 1.4 + uTime * 0.4)); float f = smoothstep(0.38, 0.62, n1.r * 0.6 + n2.r * 0.45); f *= mix(1.0, smoothstep(0.0, 0.75, vUvU.y) * smoothstep(0.0, 0.18, vUvU.x) * smoothstep(1.0, 0.82, vUvU.x), step(0.7, abs(vN.y))); c = mix(vec3(0.035, 0.13, 0.13), c, f); sG = gradT(1.2) * 0.4; sR = 0.4;`,
  plain: /* glsl */ `sR = 0.7;`,
  pool: /* glsl */ `vec4 n1 = texture2D(uNoise, vP.xz * 0.5 + vec2(uTime * 0.012, uTime * 0.02)), n2 = texture2D(uNoise, vP.xz * 1.7 - vec2(uTime * 0.03, 0.0)); c *= 0.62 + 0.4 * n1.r + 0.35 * n2.r; sG = gradT(1.3) * 0.12; sR = 0.12;`,
  jet: /* glsl */ `float q = vUvU.x * 24.0 - uTime * 9.0; if (fract(q) > 0.62 || h11(floor(q) + floor(vP.x * 8.0) * 7.0) < 0.3) discard; sR = 0.2; sE = c * 0.25 * (1.0 - 0.7 * uNight);`,
  // Yerküre heykeli: mavi deniz, soluk kıtalar, enlem-boylam çizgileri
  globe: /* glsl */ `vec4 n1 = texture2D(uNoise, vUvU * vec2(1.0, 0.5) + 0.21); float ld = smoothstep(0.5, 0.53, n1.r); c = mix(c, vec3(0.62, 0.6, 0.5), ld); c *= 1.0 - 0.35 * max(aaLine(vUvU.x * 18.0, 0.05), aaLine(vUvU.y * 9.0, 0.05)); sR = 0.45; sE = c * uNight * 0.3;`,
  glass: /* glsl */ `
    vec2 g = faceUV(); float m = max(aaLine(g.x * 7.0, 0.1), aaLine(g.y * 6.0, 0.1));
    float on = step(0.35, h21(floor(g * vec2(1.3, 0.8)) + 3.0));
    c = mix(c, vec3(0.2, 0.17, 0.12), m); sR = mix(0.06, 0.6, m); sM = 0.1; sE = vec3(1.0, 0.62, 0.26) * uNight * (1.0 - m) * mix(0.5, 1.5, on);`,
  glow: /* glsl */ `sR = 0.5; sE = c * (0.25 + 2.6 * uNight);`,
  gold: /* glsl */ `sR = 0.22; sM = 1.0; sE = c * 0.25 * uNight;`,
  // --- Yiyecekler ---
  meat: /* glsl */ `
    vec2 q = vP.xz * vec2(1.0, 1.3) + vP.y * 0.4; vec4 n1 = texture2D(uNoise, q * 0.8), n2 = texture2D(uNoise, q * 1.9), n3 = texture2D(uNoise, q * 3.7); float ch = smoothstep(0.46, 0.74, n1.r * 0.65 + n2.a * 0.45);
    c = mix(vec3(0.27, 0.085, 0.03), vec3(0.40, 0.15, 0.05), n2.r); c = mix(c, vec3(0.09, 0.035, 0.016), ch * 0.75); c = mix(c, vec3(0.45, 0.07, 0.02), smoothstep(0.6, 0.74, n3.r) * 0.5); c = mix(c, vec3(0.1, 0.15, 0.03), smoothstep(0.69, 0.76, n3.a) * 0.75);
    sG = gradT(0.9) * 0.8 + gradT(2.1) * 0.8 + gradT(4.5) * 0.35; sR = 0.24 + 0.4 * n2.a; sE += c * vec3(1.0, 0.72, 0.45) * uNight * 0.45;`,
  bread: /* glsl */ `
    vec4 n1 = texture2D(uNoise, vP.xz * 0.6), n2 = texture2D(uNoise, vP.xz * 2.3), n3 = texture2D(uNoise, vP.xz * 1.1); float sp = smoothstep(0.66, 0.76, n1.r) * 0.6 + smoothstep(0.68, 0.76, n2.r) * 0.7;
    c = mix(vec3(0.74, 0.62, 0.45), vec3(0.84, 0.76, 0.62), n1.a); c = mix(c, vec3(0.42, 0.2, 0.07), clamp(sp, 0.0, 1.0) * 0.7); sG = gradT(0.7) * 0.6 + gradT(2.3) * 0.25; sR = 0.92; sE += c * vec3(1.0, 0.72, 0.45) * uNight * 0.45;`,
  veg: /* glsl */ `
    vec4 n1 = texture2D(uNoise, vP.xz * 1.1 + vP.y * 0.7), n2 = texture2D(uNoise, vP.zx * 0.6 + vP.y);
    c *= 0.7 + 0.6 * n1.r; c = mix(c, vec3(0.045, 0.025, 0.015), smoothstep(0.6, 0.76, n2.r) * 0.75); sH = n1.r * 0.02; sR = 0.32; sE += c * vec3(1.0, 0.72, 0.45) * uNight * 0.45;`,
  glaze: /* glsl */ `
    vec4 n1 = texture2D(uNoise, vP.xz * 1.6 + vP.y * 0.8); c = mix(c * 0.55, c * 1.25, n1.r); sH = n1.r * 0.02; sR = 0.12; sE += c * vec3(1.0, 0.72, 0.45) * uNight * 0.45;`,
  ice: /* glsl */ `
    vec4 n1 = texture2D(uNoise, vP.xz * 1.3 + vP.y * 1.1), n2 = texture2D(uNoise, vP.xz * 3.4 - vP.y * 2.0); c = mix(c * 0.72, mix(c, vec3(0.95), 0.35), smoothstep(0.35, 0.75, n2.r)); c *= 0.85 + 0.3 * n1.r; sG = gradT(1.8) * 0.9 + gradT(4.4) * 0.8; sR = 0.16; sE = c * 0.05; sE += c * vec3(1.0, 0.72, 0.45) * uNight * 0.45;`,
  ember: /* glsl */ `
    vec4 n1 = texture2D(uNoise, vP.xz * 1.1), n2 = texture2D(uNoise, vP.xz * 0.5 + uTime * 0.012);
    float e = smoothstep(0.45, 0.7, n1.b * 0.6 + n2.r * 0.6); c = mix(vec3(0.03), vec3(0.3, 0.28, 0.26), n1.g * 0.6);
    sE = vec3(3.2, 0.55, 0.06) * e * (0.8 + 0.4 * sin(uTime * 3.0 + n1.r * 30.0)); sH = n1.b * 0.06; sR = 0.95;`,
};

/** Standart malzemeye yordamsal yüzey ekler */
export function inject(mat, code, { vertPars = '', vertBegin = '', fragPars = '', key = code, normal = 'normal = bumpN(normal, -vViewPosition, sH * sBump);' } = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, mat.userData.uniforms || {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n#ifdef AD_LOCAL\nattribute vec3 aP; attribute vec3 aN;\n#endif\n${VERT_PARS}\nuniform float uTime;\n${vertPars}`)
      .replace('#include <begin_vertex>', /* glsl */ `
        vec3 transformed = position; vDims = vec3(1.0); vSeed = 0.0; vUvU = uv;
        #ifdef USE_INSTANCING
          vDims = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vSeed = fract(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719)) * 0.37);
        #endif
        ${vertBegin}
        vP = transformed * vDims; vN = objectNormal;
        #ifdef AD_LOCAL
          vP = aP; vN = aN;
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}\n${fragPars}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ vec3 c = diffuseColor.rgb;\n${code}\n diffuseColor.rgb = max(c, 0.0); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(sR, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sM;')
      .replace('#include <normal_fragment_maps>', normal)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += sE;');
  };
  mat.customProgramCacheKey = () => key + vertBegin + vertPars;
  return mat;
}

const cache = {};
export function mat(kind, local = false) {
  const id = kind + (local ? '*' : ''); if (cache[id]) return cache[id];
  if (!KINDS[kind]) throw new Error('Bilinmeyen malzeme: ' + kind);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  if (local) m.defines = { ...m.defines, AD_LOCAL: '' };
  return (cache[id] = inject(m, KINDS[kind], { key: 'k_' + id }));
}
