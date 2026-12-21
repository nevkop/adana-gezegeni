import * as THREE from 'three';
import { R, clamp, lerp, uvOf, dirOf } from './core/math.js';
import { heightUV, waterLevel } from './core/layout.js';

const EYE = 0.19, BODY = 0.055, STEP = 0.085, NEARR = 0.75, BIG = 3.4;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const V = () => new THREE.Vector3();
const a = V(), b = V(), c = V(), e1 = V(), e2 = V(), pv = V(), tv = V(), qv = V(), hitN = V(), m4 = new THREE.Matrix4(), q1 = new THREE.Quaternion();

/** İnsan boyunda yürüyüş: WASD/oklar, fareyle bakış, duvar ve su engeli */
export class Walk {
  constructor(controls, statics, buildings) {
    this.c = controls; this.statics = statics; this.buildings = buildings;
    this.on = false; this.keys = new Set(); this.yaw = 0; this.pitch = 0; this.vel = new THREE.Vector2(); this.stick = [0, 0]; this.foot = 0; this.fall = 0; this.phase = 0; this.drag = null; this.onStep = this.onExit = null;
    this.big = []; this.tri = []; this.bigAt = V(); this.triAt = V();
    const el = controls.el, look = (dx, dy, k) => { this.yaw += dx * k; this.pitch = clamp(this.pitch - dy * k, -1.25, 1.35); };
    addEventListener('keydown', (e) => { if (!this.on || e.ctrlKey || e.metaKey) return; if (e.code === 'Escape') { e.stopImmediatePropagation(); this.exit(); return; } if (/^(Key[WASD]|Arrow|Shift)/.test(e.code)) { this.keys.add(e.code); e.preventDefault(); } });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
    el.addEventListener('pointerdown', (e) => { if (!this.on) return; if (e.pointerType === 'mouse' && document.pointerLockElement !== el) this.lock(); this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
    addEventListener('pointermove', (e) => {
      if (!this.on) return; if (document.pointerLockElement === el) { look(clamp(e.movementX, -120, 120), clamp(e.movementY, -120, 120), 0.0022); return; }
      if (this.drag?.id === e.pointerId) { look(e.clientX - this.drag.x, e.clientY - this.drag.y, 0.0045); this.drag.x = e.clientX; this.drag.y = e.clientY; }
    });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => { if (this.drag?.id === e.pointerId) this.drag = null; });
    document.addEventListener('pointerlockchange', () => { if (this.on && this.locked && !document.pointerLockElement) this.exit(); this.locked = !!document.pointerLockElement; });
  }
  lock() { try { this.c.el.requestPointerLock?.()?.catch?.(() => {}); } catch { /* kilit yoksa sürükleyerek bakılır */ } }

  // --- Çarpışma: yakındaki üçgenler ---
  /** p çevresindeki yapı ve bina üçgenleri (dünya koordinatı, 9'lu diziler) */
  gather(p) {
    const T = this.tall ? 16 : 0, un = p.clone().normalize(), pts = [p.clone()]; for (let y = 5; y <= T; y += 5) pts.push(p.clone().addScaledVector(un, y));
    const out = [], rad = BIG, push = (g, m) => {
      const pos = g.attributes.position, ix = g.index?.array, n = ix ? ix.length : pos.count;
      for (let i = 0; i < n; i += 3) {
        a.fromBufferAttribute(pos, ix ? ix[i] : i).applyMatrix4(m); b.fromBufferAttribute(pos, ix ? ix[i + 1] : i + 1).applyMatrix4(m); c.fromBufferAttribute(pos, ix ? ix[i + 2] : i + 2).applyMatrix4(m);
        if (pts.some((q) => near(q, rad))) out.push([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z]);
      }
    };
    for (const s of this.statics) if (s.c.distanceTo(p) < s.r + rad + T) push((s.o.userData.hi ?? s.o.geometry), s.o.matrixWorld);
    for (const s of this.buildings) if (s.c.distanceTo(p) < s.r + rad + T) for (let i = 0; i < s.mesh.count; i++) { s.mesh.getMatrixAt(i, m4); tv.setFromMatrixPosition(m4); if (tv.distanceTo(p) < rad + 3) push(s.geo, m4); }
    this.big = out; this.bigAt.copy(p);
  }
  refine(p) { this.tri = this.big.filter((t) => { a.fromArray(t, 0); b.fromArray(t, 3); c.fromArray(t, 6); return near(p, NEARR); }); this.triAt.copy(p); }
  ensure(p) { if (this.bigAt.distanceTo(p) > BIG - 1.4) { this.gather(p); this.triAt.set(0, 0, 0); } if (this.triAt.distanceTo(p) > 0.3) this.refine(p); }
  /** En yakın çarpma uzaklığı; yön birim olmalı. Yüzey normali hitN'de */
  ray(o, d, max) {
    let best = max, found = false;
    for (const t of this.tri) {
      a.fromArray(t, 0); e1.fromArray(t, 3).sub(a); e2.fromArray(t, 6).sub(a); pv.crossVectors(d, e2); const det = e1.dot(pv); if (Math.abs(det) < 1e-10) continue;
      tv.subVectors(o, a); const u = tv.dot(pv) / det; if (u < 0 || u > 1) continue; qv.crossVectors(tv, e1); const v = d.dot(qv) / det; if (v < 0 || u + v > 1) continue;
      const k = e2.dot(qv) / det; if (k > 0 && k < best) { best = k; found = true; hitN.crossVectors(e1, e2).normalize(); }
    }
    return found ? best : -1;
  }
  /** Ayak altındaki zemin; null = su ya da boşluk */
  groundAt(n, foot, reach) {
    const [u, v] = uvOf(n), h = heightUV(u, v), top = foot + STEP, k = this.ray(b0.copy(n).multiplyScalar(R + top), d0.copy(n).negate(), reach);
    const g = k >= 0 ? top - k : -1e9; if (g >= h) return g;
    const w = waterLevel(n, u, v); if (w !== null && h < w + 0.02) return null; return h;
  }
  blocked(p, up, dir, len) {
    for (const hh of [0.1, 0.17]) for (const s of [0, 0.55, -0.55]) { const k = this.ray(b0.copy(p).addScaledVector(up, hh), d0.copy(dir).applyAxisAngle(up, s), len); if (k >= 0) { nrm.copy(hitN); return true; } }
    return false;
  }

  // --- Giriş ve çıkış ---
  /** Tıklanan yere en yakın, üstü açık ve boş nokta */
  spot(p) {
    const n = p.clone().normalize(), side = V().crossVectors(Math.abs(n.y) > 0.9 ? X : Y, n).normalize(), fw = V().crossVectors(n, side), t = V(), dir = V();
    for (let i = 0; i < 520; i++) {
      const r = 0.11 * Math.sqrt(i), an = i * 2.4; t.copy(n).multiplyScalar(R).addScaledVector(side, Math.cos(an) * r).addScaledVector(fw, Math.sin(an) * r).normalize();
      const [u, v] = uvOf(t), h = heightUV(u, v), base = Math.max(h, -0.5), at = t.clone().multiplyScalar(R + base); this.ensure(at);
      // yukarıdan aşağı ilk yüzey: çatı mı, zemin mi, köprü mü
      const nearTri = this.tri; this.tri = this.big; const k = this.ray(b0.copy(t).multiplyScalar(R + base + 16), d0.copy(t).negate(), 18); this.tri = nearTri; const top = k >= 0 ? base + 16 - k : -1e9, w = waterLevel(t, u, v), wet = w !== null && h < w + 0.05;
      const g = Math.max(top, wet ? -1e9 : h); if (g < -100) continue; const deck = wet || h < -0.4; if (!deck && g > h + 0.14) continue; if (deck && g > 1.7) continue;
      if (hitN.dot(t) ** 2 < 0.5 && top >= h) continue;
      at.copy(t).multiplyScalar(R + g); this.refine(at); let ok = true; for (let q = 0; q < 6 && ok; q++) ok = !this.blocked(at, t, dir.copy(side).addScaledVector(t, -side.dot(t)).normalize().applyAxisAngle(t, q * 1.047), 0.16);
      if (ok) return { n: t.clone(), g };
    }
    return null;
  }
  enter(p, look, tilt = 0.24) {
    this.bigAt.set(0, 0, 0); this.tall = true; const s = this.spot(p); this.tall = false; this.bigAt.set(0, 0, 0); if (!s) return false; const C = this.c;
    C.fly = null; C.vel.set(0, 0, 0); C.pointers.clear(); C.el.classList.remove('grab'); C.startBlend(2.4);
    this.q = new THREE.Quaternion().setFromUnitVectors(V().copy(Z).applyQuaternion(C.q), s.n).multiply(C.q).normalize(); C.q.copy(this.q);
    this.foot = s.g; this.yaw = 0; this.pitch = 0.08; this.fall = 0; this.vel.set(0, 0); this.keys.clear(); this.stick = [0, 0]; this.on = true; C.walk = this; C.tiltUser = C.tiltUserT = C.lift = 0;
    // açık yöne bakarak başla
    let far = -1; const up = s.n, o = up.clone().multiplyScalar(R + s.g); this.ensure(o); if (look) { const d = look.clone().addScaledVector(up, -look.dot(up)); if (d.length() > 0.012) { this.yaw = Math.atan2(d.dot(tv.copy(X).applyQuaternion(C.q)), d.dot(tv.copy(Y).applyQuaternion(C.q))); this.pitch = tilt; return true; } } for (let i = 0; i < 8; i++) { const y = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.785, d = this.heading(y, V()); let k = 0; for (; k < 14; k++) { tv.copy(o).addScaledVector(d, 0.2 * (k + 1)); const [u, v] = uvOf(a.copy(tv).normalize()); if (this.wallNear(tv)) break; } if (k > far) { far = k; this.yaw = y; } }
    return true;
  }
  wallNear(p) { return this.big.some((t) => { a.fromArray(t, 0); b.fromArray(t, 3); c.fromArray(t, 6); if (!near(p, 0.12)) return false; const h0 = p.length(); return Math.max(a.length(), b.length(), c.length()) > h0 + 0.12; }); }
  exit() {
    if (!this.on) return; const C = this.c; this.on = false; this.locked = false; if (document.pointerLockElement) document.exitPointerLock(); C.startBlend(1.4); C.walk = null; C.d = C.dT = 9; C.idle = 0; C.ground = this.foot;
    C.q.multiply(q1.setFromAxisAngle(Z, -this.yaw)).normalize(); C.fly = { l0: 0, l1: 0, from: C.q.clone(), to: C.q.clone(), d0: 9, d1: 24, t: 0, dur: C.reduced ? 0.01 : 2, bump: 0 }; this.onExit?.();
  }
  heading(yaw, out) { return out.copy(X).multiplyScalar(Math.sin(yaw)).addScaledVector(Y, Math.cos(yaw)).applyQuaternion(this.c.q); }

  update(dt) {
    const C = this.c, K = this.keys, on = (...k) => (k.some((x) => K.has(x)) ? 1 : 0);
    let mx = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + this.stick[0], my = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') + this.stick[1]; const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; }
    const sp = on('ShiftLeft', 'ShiftRight') || Math.hypot(...this.stick) > 0.95 ? 1.25 : 0.55, k = 1 - Math.exp(-dt * 9); this.vel.x += (mx * sp - this.vel.x) * k; this.vel.y += (my * sp - this.vel.y) * k;
    const up = upv.copy(Z).applyQuaternion(C.q), p = pos.copy(up).multiplyScalar(R + this.foot); this.ensure(p);
    const mv = mvv.copy(this.heading(this.yaw, d1)).multiplyScalar(this.vel.y * dt).addScaledVector(this.heading(this.yaw + Math.PI / 2, d1), this.vel.x * dt); let len = mv.length(), done = 0;
    for (let i = 0; i < 2 && len > 1e-5; i++) {
      const dir = d1.copy(mv).divideScalar(len);
      if (this.blocked(p, up, dir, len + BODY)) { nrm.addScaledVector(up, -nrm.dot(up)); if (nrm.lengthSq() < 0.05) { len = 0; break; } nrm.normalize(); mv.addScaledVector(nrm, -mv.dot(nrm)); len = mv.length(); if (i === 1) len = 0; continue; } // duvar boyunca kay
      const to = nxt.copy(p).add(mv).normalize(), g = this.groundAt(to, this.foot, 14);
      if (g !== null && g - this.foot < Math.max(STEP, len * 1.6)) { q1.setFromUnitVectors(up, to); C.q.premultiply(q1).normalize(); done = len; }
      break;
    }
    if (!done) this.vel.multiplyScalar(Math.exp(-dt * 12)); up.copy(Z).applyQuaternion(C.q);
    const g = this.groundAt(up, this.foot, 14); if (g !== null) { if (g < this.foot - 0.1) { this.fall += dt * 3; this.foot = Math.max(g, this.foot - this.fall * dt); } else { this.fall = 0; this.foot = lerp(this.foot, g, 1 - Math.exp(-dt * 16)); } }
    // adımlar
    const ph = this.phase; this.phase += done / 0.085; if (done && Math.floor(ph) !== Math.floor(this.phase)) this.onStep?.(sp > 1);
    const bob = C.reduced ? 0 : Math.abs(Math.sin(this.phase * Math.PI)) * 0.0035 * Math.min(1, this.vel.length() * 2);
    // kamera
    const cam = C.camera, f = this.heading(this.yaw, d1).multiplyScalar(Math.cos(this.pitch)).addScaledVector(up, Math.sin(this.pitch)); cam.position.copy(up).multiplyScalar(R + this.foot + EYE + bob); cam.up.copy(up); cam.lookAt(nxt.copy(cam.position).add(f));
    C.focus.copy(up); C.d = C.dT = 3; C.near = 1; C.idle = 0; C.ground = this.foot; C.moved = 9;
  }
}
const b0 = V(), d0 = V(), d1 = V(), nrm = V(), upv = V(), pos = V(), mvv = V(), nxt = V();
function near(p, r) {
  return !(Math.min(a.x, b.x, c.x) > p.x + r || Math.max(a.x, b.x, c.x) < p.x - r || Math.min(a.y, b.y, c.y) > p.y + r || Math.max(a.y, b.y, c.y) < p.y - r || Math.min(a.z, b.z, c.z) > p.z + r || Math.max(a.z, b.z, c.z) < p.z - r);
}
