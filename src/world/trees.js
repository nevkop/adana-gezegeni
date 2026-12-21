import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/math.js';
import { inject, mat } from '../core/materials.js';
import { Builder } from '../core/builder.js';

function leafTexture(kind) {
  const c = document.createElement('canvas'), s = 256; c.width = c.height = s;
  const x = c.getContext('2d'), r = rng(kind === 'palm' ? 4 : 8);
  x.clearRect(0, 0, s, s);
  if (kind === 'palm') {
    x.lineWidth = 6; x.strokeStyle = '#9c9570'; x.beginPath(); x.moveTo(0, s / 2); x.lineTo(s, s / 2); x.stroke();
    for (let i = 0; i < 46; i++) for (const k of [-1, 1]) {
      const t = i / 46, px = t * s, l = 118 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.92)) ** 0.7, g = 150 + r() * 105;
      x.strokeStyle = `rgb(${g},${g},${g})`; x.lineWidth = 3.1; x.beginPath(); x.moveTo(px, s / 2); x.quadraticCurveTo(px + l * 0.28, s / 2 + k * l * 0.5, px + l * 0.42, s / 2 + k * l); x.stroke();
    }
  } else {
    for (let i = 0; i < 420; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * (70 + 45 * Math.abs(Math.sin(i * 1.7))), px = s / 2 + Math.cos(a) * d, py = s / 2 + Math.sin(a) * d, g = 105 + r() * 150, l = 6 + r() * 7;
      x.save(); x.translate(px, py); x.rotate(a + (r() - 0.5) * 2.2); x.fillStyle = `rgb(${g},${g},${g})`; x.beginPath(); x.ellipse(0, 0, l, l * 0.38, 0, 0, 6.3); x.fill();
      x.strokeStyle = `rgba(255,255,255,.35)`; x.lineWidth = 1; x.beginPath(); x.moveTo(-l, 0); x.lineTo(l, 0); x.stroke(); x.restore();
    }
  }
  // saydam piksellere yeşil taşmasın
  const im = x.getImageData(0, 0, s, s); for (let i = 0; i < im.data.length; i += 4) if (im.data[i + 3] < 8) im.data[i] = im.data[i + 1] = im.data[i + 2] = 170; x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function leafMaterial(kind) {
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(kind), alphaTest: 0.42, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  inject(m, /* glsl */ `sR = 0.62; vec3 wp = normalize(cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz); c *= 0.8 + 0.6 * smoothstep(0.1, 1.0, vP.y / max(vDims.y, 0.01)); { float g0 = dot(c, vec3(0.33)); c = mix(c, vec3(g0) * vec3(1.05, 1.0, 0.8), 0.18); c *= 0.75 + 0.5 * h11(vSeed * 57.0); } sE = c * vec3(0.5, 0.52, 0.16) * 0.2 * (1.0 - uNight);`,
    { vertBegin: 'float sw = sin(uTime * 1.3 + vSeed * 40.0 + position.x * 3.0) * 0.022 * position.y; transformed.x += sw; transformed.z += sw * 0.6;', key: 'leaf' });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s) => { base(s); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;').replace('normal = bumpN(normal, -vViewPosition, sH * sBump);', ''); };
  return m;
}

/** Yaprak öbekleri: birim boy (taban 0, tepe ~1) */
function crown(seed, n, cy, rx, ry, size) {
  const r = rng(seed), gs = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, q = Math.sqrt(1 - y * y), a = i * 2.4 + r() * 0.6, k = 0.62 + 0.38 * r();
    const d = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
    const g = new THREE.PlaneGeometry(size * (0.8 + r() * 0.5), size * (0.8 + r() * 0.5));
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.2, r() - 0.5)).normalize()));
    g.rotateY((r() - 0.5) * 0.5); g.translate(d.x * rx * k, cy + d.y * ry * k, d.z * rx * k);
    const p = g.attributes.position, nn = g.attributes.normal;
    for (let j = 0; j < p.count; j++) { const v = new THREE.Vector3(p.getX(j) / rx, (p.getY(j) - cy) / ry + 0.25, p.getZ(j) / rx).normalize(); nn.setXYZ(j, v.x, v.y, v.z); }
    gs.push(g);
  }
  return mergeGeometries(gs);
}
function palmCrown(sx = 5, sy = 2) {
  const gs = [];
  for (let i = 0; i < 30; i++) {
    const g = new THREE.PlaneGeometry(0.4, 0.17, sx, sy), p = g.attributes.position, up = i % 3;
    for (let j = 0; j < p.count; j++) { const x = p.getX(j) + 0.2, z = p.getY(j); const y = [0.55, 0.2, -0.25][up] * x - x * x * 1.5 - Math.abs(z) * 0.35; p.setXYZ(j, x, y, z); }
    g.computeVertexNormals(); g.rotateY(i * 2.4); g.translate(0, 0.86, 0);
    const n = g.attributes.normal; for (let j = 0; j < n.count; j++) { const v = new THREE.Vector3(p.getX(j) * 1.5, 0.7, p.getZ(j) * 1.5).normalize(); n.setXYZ(j, v.x, v.y, v.z); }
    gs.push(g);
  }
  return mergeGeometries(gs);
}
const one = (b) => { const m = b.build().children; return m[0].geometry; };

export function treeTypes(sc) {
  const leaf = leafMaterial('leaf'), palm = leafMaterial('palm'), plain = mat('rock');
  const trunk = (h, r0, r1, fruit, bare, lo) => {
    const b = new Builder(); b.cyl('rock', '#5b4634', r1, r0, h, 0, -0.06, 0, lo ? 4 : 7);
    if (!fruit && !bare && !lo) for (let i = 0; i < 3; i++) b.beam('rock', '#5b4634', [0, h * 0.7, 0], [Math.cos(i * 2.1) * 0.2, h + 0.18, Math.sin(i * 2.1) * 0.2], r1 * 1.1);
    if (fruit) { const r = rng(12); for (let i = 0; i < 18; i++) { const y = 1 - 2 * r(), q = Math.sqrt(1 - y * y), a = r() * 6.3; b.add('rock', '#d9771c', lo ? new THREE.TetrahedronGeometry(0.044, 0) : new THREE.IcosahedronGeometry(0.032, 0), Math.cos(a) * q * 0.4, 0.6 + y * 0.32, Math.sin(a) * q * 0.4); } }
    const o = one(b); o.userData.solid = true; return o; // yürürken çarpılır
  };
  sc.type('agac', [{ geo: crown(1, 46, 0.64, 0.36, 0.33, 0.36), lo: crown(1, 19, 0.64, 0.36, 0.33, 0.51), mat: leaf }, { geo: trunk(0.42, 0.04, 0.025), lo: trunk(0.42, 0.04, 0.025, false, false, true), mat: plain, noColor: true }]);
  sc.type('portakal', [{ geo: crown(2, 40, 0.6, 0.38, 0.34, 0.36), lo: crown(2, 17, 0.6, 0.38, 0.34, 0.51), mat: leaf }, { geo: trunk(0.36, 0.045, 0.03, true), lo: trunk(0.36, 0.045, 0.03, true, false, true), mat: plain, noColor: true }]);
  sc.type('servi', [{ geo: crown(3, 44, 0.54, 0.11, 0.45, 0.2), lo: crown(3, 18, 0.54, 0.11, 0.45, 0.28), mat: leaf }, { geo: trunk(0.2, 0.025, 0.02), mat: plain, noColor: true }]);
  sc.type('cam', [{ geo: crown(4, 40, 0.7, 0.34, 0.2, 0.32), lo: crown(4, 17, 0.7, 0.34, 0.2, 0.45), mat: leaf }, { geo: trunk(0.6, 0.035, 0.02), lo: trunk(0.6, 0.035, 0.02, false, false, true), mat: plain, noColor: true }]);
  sc.type('palmiye', [{ geo: palmCrown(), lo: palmCrown(3, 1), mat: palm }, { geo: trunk(0.88, 0.032, 0.022, false, true), lo: trunk(0.88, 0.032, 0.022, false, true, true), mat: plain, noColor: true }]);
  sc.type('cali', [{ geo: crown(6, 12, 0.4, 0.5, 0.4, 0.62), lo: crown(6, 5, 0.4, 0.5, 0.4, 0.88), mat: leaf }], null, { maxDist: 70 });
}
export const GREENS = ['#5a6b38', '#66743f', '#4d5f33', '#747a45', '#485a35'];
export const CITRUS = ['#455e2c', '#4d6630', '#3f5629'];
export const DARKS = ['#3a4a2c', '#414f31', '#344428'];
