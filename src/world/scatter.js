import * as THREE from 'three';
import { inject, mat } from '../core/materials.js';

const N = 46;
const DIRS = Array.from({ length: N }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), a = i * 2.399963;
  return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
});
const _p = new THREE.Vector3();
const THIN = { agac: 0.3, cam: 0.3, servi: 0.25, portakal: 0.35, cali: 0.4, palmiye: 0.2, kaya: 0.35, klima: 1, canak: 1, gunes: 0.6, depo: 0.6, balkon: 0.35, lamba: 0.4, bank: 0.4 };

// telefonda belli uzaklıktan sonra hiç çizilmeyen küçük parçalar ve uzakta sadeleşme ölçüsü
const LITE_MAX = { insan: 34, bank: 22, kusyer: 26, lamba: 45, cali: 60 }, LITE_CELL = { kaya: 0.7, depo: 0.09, insan: 0.05, kusyer: 0.03 };

/** Köşeleri küçük bir ızgarada birleştirip üçgen sayısını düşürür; köşe verisi ortak kalır */
export function simplify(geo, cell) {
  const p = geo.attributes.position, n = geo.attributes.normal, ix = geo.index, cnt = ix ? ix.count : p.count, reps = new Map(), pos = new Map(), rep = new Int32Array(p.count), pid = new Int32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) / cell)},${Math.round(p.getY(i) / cell)},${Math.round(p.getZ(i) / cell)}`; if (!pos.has(k)) pos.set(k, pos.size); pid[i] = pos.get(k);
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i), a = Math.abs(x), b = Math.abs(y), c = Math.abs(z), f = b >= a && b >= c ? (y > 0 ? 0 : 1) : a > c ? (x > 0 ? 2 : 3) : z > 0 ? 4 : 5, q = pid[i] * 6 + f; if (!reps.has(q)) reps.set(q, i); rep[i] = reps.get(q);
  }
  const out = [], seen = new Set(); for (let i = 0; i < cnt; i += 3) { const v = [0, 1, 2].map((j) => (ix ? ix.getX(i + j) : i + j)), a = pid[v[0]], b = pid[v[1]], c = pid[v[2]]; if (a === b || b === c || a === c) continue; const r = v.map((j) => rep[j]), k = r.slice().sort((x, y) => x - y).join(); if (seen.has(k)) continue; seen.add(k); out.push(...r); }
  const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(out); g.boundingSphere = geo.boundingSphere; return g;
}

/** Örnekleri gezegen dilimlerine ayırır; ufkun arkasındakiler ve uzaktaki ince detaylar çizilmez */
export class Scatter {
  /** lite: telefonda seyrek ağaç, erken sadeleşme */
  constructor(lite = false) { this.lite = lite; this.k = 0; this.types = {}; this.group = new THREE.Group(); this.cells = []; }
  type(name, geo, material, { maxDist = 1e9, shadow = true, receive = true } = {}) {
    const parts = Array.isArray(geo) ? geo : [{ geo, mat: material }];
    this.types[name] = { parts, maxDist, shadow, receive, bins: Array.from({ length: N }, () => []) };
  }
  add(name, m, color = 0xffffff, a = null) {
    if (this.lite && THIN[name] && (this.k = (this.k + 0.618034) % 1) < THIN[name]) return;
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
          const xs = this.lite && LITE_CELL[name] ? (part.xs ??= simplify(part.lo ?? part.geo, LITE_CELL[name])).clone() : null;
          if (list[0][2]) { const a = new Float32Array(list.length * 4); list.forEach((it, k) => a.set(it[2], k * 4)); const ia = new THREE.InstancedBufferAttribute(a, 4); g.setAttribute('aInst', ia); lo?.setAttribute('aInst', ia); xs?.setAttribute('aInst', ia); }
          const mesh = new THREE.InstancedMesh(g, part.mat, list.length);
          list.forEach((it, k) => { mesh.setMatrixAt(k, it[0]); mesh.setColorAt(k, part.noColor ? c.set(0xffffff) : c.set(it[1])); });
          mesh.computeBoundingSphere();
          mesh.castShadow = t.shadow; mesh.receiveShadow = t.receive; mesh.name = name; mesh.matrixAutoUpdate = false;
          this.group.add(mesh); this.cells.push({ hi: g, lo: lo ?? xs ?? undefined, xs, trunk: this.lite && !!part.noColor, mesh, dir: DIRS[i], maxDist: this.lite ? Math.min(t.maxDist * 0.6, LITE_MAX[name] ?? 1e9) : t.maxDist, c: mesh.boundingSphere.center.clone(), r: mesh.boundingSphere.radius });
        }
      });
      t.bins = null;
    }
    return this.group;
  }
  update(cam) {
    const far = this.lite ? 6 : 14;
    const l = cam.length(), cd = _p.copy(cam).divideScalar(l);
    const hor = Math.cos(Math.min(Math.PI, Math.acos(Math.min(1, 50 / l)) + 0.62)); // ufuk + dilim yarıçapı + bina boyu
    for (const c of this.cells) { const d = c.c.distanceTo(cam) - c.r; c.mesh.visible = c.dir.dot(cd) > hor && d < (c.trunk ? 45 : c.maxDist); if (c.lo && c.mesh.visible) c.mesh.geometry = d > far ? (c.xs && d > 18 ? c.xs : c.lo) : c.hi; }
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
