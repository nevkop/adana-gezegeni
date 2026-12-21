import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { R, frameAt } from './math.js';
import { mat } from './materials.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Parçaları malzemeye göre biriktirip tek ağa indirger */
export class Builder {
  constructor() { this.parts = {}; this.stack = [new THREE.Matrix4()]; }
  get top() { return this.stack[this.stack.length - 1]; }
  push(x = 0, y = 0, z = 0, ry = 0, s = 1) {
    const m = new THREE.Matrix4().compose(V(x, y, z), _q.setFromEuler(_e.set(0, ry, 0)), V(s, s, s));
    this.stack.push(this.top.clone().multiply(m)); return this;
  }
  pop() { this.stack.pop(); return this; }
  at(x, y, z, ry, fn) { this.push(x, y, z, ry); fn(this); return this.pop(); }
  add(kind, color, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.morphAttributes = {};
    _m.compose(V(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), V(sx, sy, sz)).premultiply(this.top);
    g.applyMatrix4(_m);
    const n = g.attributes.position.count, c = new THREE.Color(color), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    (this.parts[kind] ||= []).push(g);
    return this;
  }
  /** Tabanı y'de duran kutu */
  box(kind, color, w, h, d, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    return this.add(kind, color, new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, rx, ry, rz);
  }
  cyl(kind, color, rt, rb, h, x = 0, y = 0, z = 0, seg = 24, open = false) {
    return this.add(kind, color, new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), x, y + h / 2, z);
  }
  dome(kind, color, r, x = 0, y = 0, z = 0, sy = 1, seg = 40, phi = Math.PI * 2, phi0 = 0) {
    return this.add(kind, color, new THREE.SphereGeometry(r, seg, Math.max(8, seg / 3 | 0), phi0, phi, 0, Math.PI / 2), x, y, z, 0, 0, 0, 1, sy, 1);
  }
  ball(kind, color, r, x, y, z, sx = 1, sy = sx, sz = sx, seg = 20) {
    return this.add(kind, color, new THREE.SphereGeometry(r, seg, seg * 0.6 | 0), x, y, z, 0, 0, 0, sx, sy, sz);
  }
  lathe(kind, color, pts, x = 0, y = 0, z = 0, seg = 24) {
    return this.add(kind, color, new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg), x, y, z);
  }
  extrude(kind, color, shape, depth, x = 0, y = 0, z = 0, ry = 0, curve = 10) {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: curve });
    g.translate(0, 0, -depth / 2);
    return this.add(kind, color, g, x, y, z, 0, ry, 0);
  }
  tube(kind, color, pts, r, seg = 24, rs = 6) {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => V(...p)));
    return this.add(kind, color, new THREE.TubeGeometry(c, seg, r, rs, false));
  }
  /** İki nokta arasında kiriş */
  beam(kind, color, a, b, t) {
    const A = V(...a), B = V(...b), l = A.distanceTo(B);
    const g = new THREE.BoxGeometry(t, l, t);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), B.clone().sub(A).normalize()));
    return this.add(kind, color, g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  }
  /** bend: yerel düzlemi küre yüzeyine sarar */
  build({ bend = false, shadow = true, map = null } = {}) {
    const group = new THREE.Group();
    for (const [kind, list] of Object.entries(this.parts)) {
      const g = mergeGeometries(list, false);
      if (bend) bendGeometry(g); if (map) mapGeometry(g, map);
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat(kind, !!map));
      mesh.castShadow = shadow && kind !== 'glow'; mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.parts = {};
    return group;
  }
}

export function bendGeometry(g) {
  const p = g.attributes.position, n = g.attributes.normal, a = V(), b = V(), q = new THREE.Quaternion(), up = V(0, 1, 0);
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(p, i);
    const l = Math.hypot(a.x, a.z);
    if (l < 1e-6) continue;
    const t = l / R, s = Math.sin(t) / l;
    b.set(a.x * s, Math.cos(t), a.z * s);
    q.setFromUnitVectors(up, b);
    const rr = R + a.y;
    p.setXYZ(i, b.x * rr, b.y * rr - R, b.z * rr);
    a.fromBufferAttribute(n, i).applyQuaternion(q);
    n.setXYZ(i, a.x, a.y, a.z);
  }
}

/** fn(x, z) → [u, v]: yerel geometriyi küre üzerindeki bir yola döşer (sonuç dünya uzayında) */
export function mapGeometry(g, fn) {
  const p = g.attributes.position, n = g.attributes.normal, a = V(), m = new THREE.Matrix4();
  g.setAttribute('aP', p.clone()); g.setAttribute('aN', n.clone());
  for (let i = 0; i < p.count; i++) {
    const [u, v, h = 0] = fn(p.getX(i), p.getZ(i)); frameAt(u, v, 0, h, m);
    a.set(0, p.getY(i), 0).applyMatrix4(m); const N = V(n.getX(i), n.getY(i), n.getZ(i)).transformDirection(m);
    p.setXYZ(i, a.x, a.y, a.z); n.setXYZ(i, N.x, N.y, N.z);
  }
}

// --- Kemer şekilleri ---
export function archPath(p, x, w, y0, ySpring, pointed = 0, n = 10) {
  // x merkez, w genişlik; tabandan başlayan kapalı kemer açıklığı
  const r = w / 2, pts = [];
  pts.push([x - r, y0], [x - r, ySpring]);
  for (let i = 1; i < n; i++) {
    const a = Math.PI * (1 - i / n);
    const k = 1 + pointed * (1 - Math.abs(Math.cos(a)));
    pts.push([x + r * Math.cos(a), ySpring + r * Math.sin(a) * k]);
  }
  pts.push([x + r, ySpring], [x + r, y0]);
  pts.forEach(([a, b], i) => (i ? p.lineTo(a, b) : p.moveTo(a, b)));
  p.closePath();
  return p;
}
export function rectShape(x0, y0, x1, y1) {
  const s = new THREE.Shape();
  s.moveTo(x0, y0); s.lineTo(x1, y0); s.lineTo(x1, y1); s.lineTo(x0, y1); s.closePath();
  return s;
}
/** Tabanı açık kemerler içeren duvar: arches [{x,w,s}] , y0 taban */
export function arcadeShape(x0, x1, y0, y1, arches, pointed = 0) {
  const s = new THREE.Shape();
  s.moveTo(x0, y0);
  for (const a of arches) {
    const r = a.w / 2, b = a.y0 ?? y0;
    s.lineTo(a.x - r, y0);
    if (b !== y0) s.lineTo(a.x - r, b);
    s.lineTo(a.x - r, a.s);
    for (let i = 1; i < 14; i++) {
      const t = Math.PI * (1 - i / 14);
      s.lineTo(a.x + r * Math.cos(t), a.s + r * Math.sin(t) * (1 + pointed * (1 - Math.abs(Math.cos(t)))));
    }
    s.lineTo(a.x + r, a.s); s.lineTo(a.x + r, y0);
  }
  s.lineTo(x1, y0); s.lineTo(x1, y1); s.lineTo(x0, y1); s.closePath();
  return s;
}
