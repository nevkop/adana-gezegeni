import * as THREE from 'three';
import { inject, mat } from '../core/materials.js';

const N = 46;
const DIRS = Array.from({ length: N }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), a = i * 2.399963;
  return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
});
const _p = new THREE.Vector3();

/** Örnekleri gezegen dilimlerine ayırır; ufkun arkasındakiler ve uzaktaki ince detaylar çizilmez */
export class Scatter {
  constructor() { this.types = {}; this.group = new THREE.Group(); this.cells = []; }
  type(name, geo, material, { maxDist = 1e9, shadow = true, receive = true } = {}) {
    const parts = Array.isArray(geo) ? geo : [{ geo, mat: material }];
    this.types[name] = { parts, maxDist, shadow, receive, bins: Array.from({ length: N }, () => []) };
  }
  add(name, m, color = 0xffffff, a = null) {
    _p.setFromMatrixPosition(m).normalize();
    let b = 0, bd = -2;
    for (let i = 0; i < N; i++) { const d = DIRS[i].dot(_p); if (d > bd) { bd = d; b = i; } }
    this.types[name].bins[b].push([m, color, a]);
  }
  build() {
    const c = new THREE.Color();
    for (const [name, t] of Object.entries(this.types)) {
      t.bins.forEach((list, i) => {
        if (!list.length) return;
        for (const part of t.parts) {
          const g = part.geo.clone(), lo = part.lo?.clone(); // lo: uzaktan çizilen yalın model
          if (list[0][2]) { const a = new Float32Array(list.length * 4); list.forEach((it, k) => a.set(it[2], k * 4)); const ia = new THREE.InstancedBufferAttribute(a, 4); g.setAttribute('aInst', ia); lo?.setAttribute('aInst', ia); }
          const mesh = new THREE.InstancedMesh(g, part.mat, list.length);
          list.forEach((it, k) => { mesh.setMatrixAt(k, it[0]); mesh.setColorAt(k, part.noColor ? c.set(0xffffff) : c.set(it[1])); });
          mesh.computeBoundingSphere();
          mesh.castShadow = t.shadow; mesh.receiveShadow = t.receive; mesh.name = name; mesh.matrixAutoUpdate = false;
          this.group.add(mesh); this.cells.push({ hi: g, lo, mesh, dir: DIRS[i], maxDist: t.maxDist, c: mesh.boundingSphere.center.clone(), r: mesh.boundingSphere.radius });
        }
      });
      t.bins = null;
    }
    return this.group;
  }
  update(cam, detail = 1) {
    const l = cam.length(), cd = _p.copy(cam).divideScalar(l);
    const hor = Math.cos(Math.min(Math.PI, Math.acos(Math.min(1, 50 / l)) + 0.62)); // ufuk + dilim yarıçapı + bina boyu
    for (const c of this.cells) { const d = c.c.distanceTo(cam) - c.r; c.mesh.visible = c.dir.dot(cd) > hor && d < c.maxDist * detail; if (c.lo && c.mesh.visible) c.mesh.geometry = d > 14 ? c.lo : c.hi; }
  }
}

const cache = {};
/** Tek renk örneklenen (köşe rengi olmayan) malzeme */
export function imat(kind) {
  if (cache[kind]) return cache[kind];
  const m = mat(kind).clone(); m.vertexColors = false;
  const src = mat(kind);
  m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey;
  return (cache[kind] = m);
}
export { inject };
