import * as THREE from 'three';
import { R, clamp, lerp, smooth, frameAt, dirOf, uvOf } from './core/math.js';
import { heightUV } from './core/layout.js';

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const q1 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();

/** Gezegeni sürükleyerek döndüren, atalet ve yumuşak yakınlaşma içeren kamera */
export class PlanetControls {
  constructor(camera, el) {
    this.camera = camera; this.el = el;
    this.q = new THREE.Quaternion();
    this.vel = new THREE.Vector3(); // yerel x,y,z açısal hız
    this.minD = 4; this.d = this.dT = 330; this.tiltUser = this.tiltUserT = 0; this.lift = 0;
    this.focus = new THREE.Vector3(0, 0, 1);
    this.pointers = new Map(); this.idle = 0; this.fly = null; this.clear = 0; this.moved = 0;
    this.heightAt = null; this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.onTap = null; this.onInteract = null;
    this.setView(2, -5, 0);
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, (e) => this.up(e, n === 'pointerup'));
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.wheel(e); }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => this.key(e));
  }
  get far() { const a = this.camera.aspect; return a >= 1 ? 142 : Math.min(330, 142 / a * 0.93 + 14); }
  quatFor(u, v, heading) {
    const m = frameAt(u, v, 0, 0), e = v1.setFromMatrixColumn(m, 0).clone(), up = v1.setFromMatrixColumn(m, 1).clone(), n = v1.setFromMatrixColumn(m, 2).clone().negate();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(e, n, up)).multiply(q1.setFromAxisAngle(Z, heading));
  }
  setView(u, v, heading = 0) { this.q.copy(this.quatFor(u, v, heading)); }
  flyTo(u, v, d, heading = 0, dur = 2.6, tilt = 0, lift = 0) {
    const to = this.quatFor(u, v, heading), ang = this.q.angleTo(to);
    this.vel.set(0, 0, 0); this.tiltUserT = tilt;
    this.fly = { l0: this.lift, l1: lift, from: this.q.clone(), to, d0: this.d, d1: d ?? this.far, t: 0, dur: this.reduced ? 0.01 : dur + ang * 0.35, bump: Math.min(1.1, ang * 0.9) };
    this.idle = 0;
  }
  /** Dünya üzerindeki noktaya, bakış yönünü koruyarak yaklaş */
  flyToPoint(p) {
    const f = v2.copy(Z).applyQuaternion(this.q), to = new THREE.Quaternion().setFromUnitVectors(f, v3.copy(p).normalize()).multiply(this.q), d1 = Math.max(this.minD * 1.6, this.d > 60 ? 26 : this.d * 0.55);
    this.vel.set(0, 0, 0); this.fly = { l0: this.lift, l1: 0, from: this.q.clone(), to, d0: this.d, d1, t: 0, dur: this.reduced ? 0.01 : 1.7, bump: 0 }; this.idle = 0;
  }
  perPixel() {
    const h = this.el.clientHeight || 1;
    return Math.min((2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.d) / h / R, 0.0055);
  }
  touch() { this.idle = 0; this.fly = null; this.onInteract?.(); }
  /** Kameranın şimdiki duruşundan yeni duruşa yumuşak geçiş */
  startBlend(dur) { this.blend = { p: this.camera.position.clone(), q: this.camera.quaternion.clone(), t: 0, dur: this.reduced ? 0.01 : dur }; }
  finish(dt) {
    const c = this.camera, p = c.position, B = this.blend;
    if (B) { B.t = Math.min(1, B.t + dt / B.dur); const k = 1 - (1 - B.t) ** 3; p.lerpVectors(B.p, p, k); c.quaternion.slerpQuaternions(B.q, c.quaternion.clone(), B.t * B.t * (3 - 2 * B.t)); if (B.t >= 1) this.blend = null; }
    const alt = p.length() - R;
    c.near = this.walk ? clamp((alt - this.ground) * 0.08, 0.012, 4) : clamp(alt * 0.06, 0.05, 20); c.far = p.length() + R + 30;
    c.updateProjectionMatrix(); c.updateMatrixWorld(); this.alt = alt;
  }
  down(e) {
    if (this.walk) return;
    this.el.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button });
    this.vel.set(0, 0, 0); this.moved = 0; this.touch(); this.el.classList.add('grab');
  }
  move(e) {
    if (this.walk) return;
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    this.moved += Math.abs(dx) + Math.abs(dy); this.lift *= Math.exp(-Math.abs(dx + dy) * 0.002);
    this.touch();
    if (this.pointers.size === 1) {
      if (p.b === 2 || e.shiftKey) { this.rot(0, 0, dx * 0.005); this.vel.set(0, 0, dx * 0.12); this.tiltUserT = clamp(this.tiltUserT - dy * 0.004, -0.7, 0.35); }
      else {
        const a = this.perPixel(); this.rot(-dy * a, -dx * a, 0);
        const k = 0.35, s = 60; this.vel.x = lerp(this.vel.x, -dy * a * s, k); this.vel.y = lerp(this.vel.y, -dx * a * s, k); this.vel.z = 0;
      }
      this.lastMove = performance.now();
    } else if (this.pointers.size === 2) {
      const o = [...this.pointers.entries()].find(([id]) => id !== e.pointerId)[1];
      const l0 = Math.hypot(p.x - o.x, p.y - o.y), l1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      const a0 = Math.atan2(p.y - o.y, p.x - o.x), a1 = Math.atan2(e.clientY - o.y, e.clientX - o.x);
      let da = a1 - a0; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
      if (l1 > 0) this.zoom(l0 / l1);
      const a = this.perPixel() * 0.5; this.rot(-dy * a, -dx * a, da); this.vel.set(0, 0, 0);
    }
    p.x = e.clientX; p.y = e.clientY;
  }
  up(e, tap) {
    const had = this.pointers.delete(e.pointerId);
    this.el.classList.remove('grab');
    if (performance.now() - (this.lastMove || 0) > 90) this.vel.set(0, 0, 0);
    if (had && tap && this.moved < 6 && !this.pointers.size) this.onTap?.(e.clientX, e.clientY);
  }
  zoom(k) { this.dT = clamp(this.dT * k, this.minD, Math.max(this.far * 1.25, 170)); }
  wheel(e) {
    if (this.walk) return;
    this.touch();
    const dy = clamp(e.deltaY * (e.deltaMode === 1 ? 30 : 1), -160, 160), before = this.dT;
    this.zoom(Math.exp(dy * 0.0017));
    // imlecin gösterdiği yere doğru yaklaş
    if (dy < 0 && before > this.minD * 1.01) {
      const p = this.pick(e.clientX, e.clientY);
      if (p) {
        const f = v2.copy(Z).applyQuaternion(this.q), k = clamp((1 - this.dT / before) * 0.85, 0, 0.4);
        q1.setFromUnitVectors(f, p.normalize()); q1.slerp(new THREE.Quaternion(), 1 - k); this.q.premultiply(q1).normalize();
      }
    }
  }
  key(e) {
    if (this.walk || e.target.closest?.('input,button,dialog')) return;
    const s = 0.9 * clamp(this.d / 60, 0.05, 1), k = e.key;
    const m = { ArrowLeft: [0, -s], ArrowRight: [0, s], ArrowUp: [-s, 0], ArrowDown: [s, 0] }[k];
    if (m) { this.touch(); this.vel.set(m[0], m[1], 0); e.preventDefault(); }
    if (k === '+' || k === '=') { this.touch(); this.zoom(0.8); }
    if (k === '-') { this.touch(); this.zoom(1.25); }
  }
  /** Ekran noktasının küre üzerindeki karşılığı */
  pick(x, y, rad = R + 0.3) {
    const b = this.el.getBoundingClientRect();
    v1.set(((x - b.left) / b.width) * 2 - 1, -((y - b.top) / b.height) * 2 + 1, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    const o = this.camera.position, bq = o.dot(v1), h = bq * bq - o.lengthSq() + rad * rad;
    return h < 0 ? null : v1.clone().multiplyScalar(-bq - Math.sqrt(h)).add(o);
  }
  rot(x, y, z) {
    if (x) this.q.multiply(q1.setFromAxisAngle(X, x));
    if (y) this.q.multiply(q1.setFromAxisAngle(Y, y));
    if (z) this.q.multiply(q1.setFromAxisAngle(Z, z));
    this.q.normalize();
  }
  update(dt) {
    if (this.walk) { this.walk.update(dt); this.finish(dt); return; }
    this.idle = this.hold ? 0 : this.idle + dt;
    if (this.fly) {
      const f = this.fly; f.t = Math.min(1, f.t + dt / f.dur);
      const k = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
      this.q.slerpQuaternions(f.from, f.to, k); this.lift = lerp(f.l0, f.l1, k);
      this.d = this.dT = Math.exp(lerp(Math.log(f.d0), Math.log(f.d1), k) + Math.sin(Math.PI * k) * f.bump * clamp(1 - Math.min(f.d0, f.d1) / 140));
      if (f.t >= 1) this.fly = null;
    } else {
      if (!this.pointers.size) {
        this.rot(this.vel.x * dt, this.vel.y * dt, this.vel.z * dt);
        this.vel.multiplyScalar(Math.exp(-dt * 2.6));
        if (this.idle > 7 && this.d > 70 && !this.reduced) this.q.premultiply(q1.setFromAxisAngle(Y, dt * 0.035 * smooth(7, 11, this.idle)));
      }
      this.d += (this.dT - this.d) * (1 - Math.exp(-dt * 7));
    }
    this.tiltUser += (this.tiltUserT - this.tiltUser) * (1 - Math.exp(-dt * 8));
    const L = Math.log(this.d);
    this.near = 1 - smooth(Math.log(9), Math.log(105), L); // 0 uzak, 1 yakın
    const tilt = clamp(1.12 * this.near + this.tiltUser * smooth(0, 0.4, this.near), 0, 1.5);
    const f = this.focus.copy(Z).applyQuaternion(this.q), up = v2.copy(Y).applyQuaternion(this.q);
    const [u, v] = uvOf(f), gh = Math.max(heightUV(u, v), -0.5);
    this.ground = this.ground === undefined ? gh : lerp(this.ground, gh, 1 - Math.exp(-dt * 4));
    const tgt = v3.copy(f).multiplyScalar(R + 0.9 + this.ground + this.lift * this.near);
    const c = this.camera, p = c.position.copy(tgt).addScaledVector(f, Math.cos(tilt) * this.d).addScaledVector(up, -Math.sin(tilt) * this.d);
    // binaların içine girme
    if (this.heightAt && this.d < 60) {
      const need = this.heightAt(p) + 0.55, alt = p.length() - R;
      this.clear = lerp(this.clear, Math.max(0, need - (alt)), 1 - Math.exp(-dt * 5));
    } else this.clear *= Math.exp(-dt * 5);
    if (this.clear > 1e-3) p.setLength(p.length() + this.clear);
    c.up.copy(up); c.lookAt(tgt);
    this.finish(dt);
  }
}
export { dirOf };
