import * as THREE from 'three';
import { R, uvOf } from './core/math.js';
import { riverDist, cityMask } from './core/layout.js';
import { G, setLite, makeNoiseTexture, patchEnvironment } from './core/materials.js';
import { MaskPainter, buildTerrain, groundMaterial, waterMaterial } from './world/ground.js';
import { Pipeline, makeEnvironment } from './fx/pipeline.js';
import { PlanetControls } from './controls.js';
import { Scatter, simplify } from './world/scatter.js';
import { buildLandmarks } from './world/landmarks.js';
import { buildLife } from './world/life.js';
import { buildUI } from './ui.js';
import { Walk } from './walk.js';
import { Sound } from './audio.js';
import { PLACES } from './places.js';
import { cityTypes, buildCity, clearanceAt } from './world/city.js';

const $ = (s) => document.querySelector(s);
const wait = () => new Promise((r) => { let d = false; const f = () => { if (!d) { d = true; r(); } }; requestAnimationFrame(() => setTimeout(f)); setTimeout(f, 60); });

/** Küp yüzlerini n×n parçaya böler; köşe verisi ortak kalır, yalnızca görünen parçalar çizilir */
function splitFaces(group, n) {
  const c = new THREE.Vector3(), lo = new THREE.Vector3(), hi = new THREE.Vector3();
  for (const m of [...group.children]) {
    const g = m.geometry, ix = g.index?.array, p = g.attributes.position; if (!ix) continue;
    const box = new THREE.Box3().setFromBufferAttribute(p); box.getCenter(c); const k = ['x', 'y', 'z'].reduce((a, b) => (Math.abs(c[b]) > Math.abs(c[a]) ? b : a)), [e, f] = ['x', 'y', 'z'].filter((a) => a !== k), bins = {};
    for (let i = 0; i < ix.length; i += 3) {
      c.fromBufferAttribute(p, ix[i]); const s = Math.abs(c[k]) || 1, q = (v) => Math.max(0, Math.min(n - 1, Math.floor(((Math.atan(v / s) / (Math.PI / 4)) * 0.5 + 0.5) * n)));
      (bins[q(c[e]) * n + q(c[f])] ??= []).push(ix[i], ix[i + 1], ix[i + 2]);
    }
    group.remove(m);
    for (const l of Object.values(bins)) {
      const h = new THREE.BufferGeometry(); for (const [name, a] of Object.entries(g.attributes)) h.setAttribute(name, a);
      h.setIndex(new THREE.BufferAttribute(new Uint32Array(l), 1)); lo.setScalar(1e9); hi.setScalar(-1e9); for (const i of l) { c.fromBufferAttribute(p, i); lo.min(c); hi.max(c); }
      h.boundingBox = new THREE.Box3(lo.clone(), hi.clone()); h.boundingSphere = h.boundingBox.getBoundingSphere(new THREE.Sphere());
      const o = new THREE.Mesh(h, m.material); o.castShadow = m.castShadow; o.receiveShadow = m.receiveShadow; o.renderOrder = m.renderOrder; group.add(o);
    }
  }
}

export async function boot() {
  const T0 = performance.now(), mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
  const canvas = $('#scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  patchEnvironment(); G.uNoise.value = makeNoiseTexture(); if (mobile) { setLite(); G.uNoise.value.anisotropy = G.uGrad.value.anisotropy = 2; }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.5, 400);
  scene.environment = makeEnvironment(renderer); scene.environmentIntensity = 0.8;
  const sun = new THREE.DirectionalLight('#ffe6c2', 5.6), sunDir = new THREE.Vector3();
  sun.castShadow = true; sun.shadow.mapSize.setScalar(mobile ? 1024 : 4096); scene.add(sun, sun.target);
  const progress = async (p, t) => { const b = $('#bar'); if (b) { b.style.transform = `scaleX(${p})`; $('#step').textContent = t; } await wait(); };

  await progress(0.05, 'Çukurova şekilleniyor');
  const { land, water } = await buildTerrain(mobile ? 150 : 240, (p) => progress(0.05 + p * 0.35, 'Seyhan yatağını buluyor'));
  const mask = new MaskPainter(mobile ? 1024 : 2048), sc = new Scatter(mobile);
  await progress(0.45, 'Mahalleler kuruluyor');
  cityTypes(sc); buildCity(sc, mask);
  await progress(0.55, 'Taşköprü örülüyor');
  const lm = buildLandmarks(sc, mask); scene.add(lm.group);
  await progress(0.58, 'Güvercinler havalanıyor');
  const life = buildLife(sc, lm.food, { lite: mobile, people: lm.extras.people }); scene.add(life.group);
  await progress(0.6, 'Ağaçlar dikiliyor');
  const gm = groundMaterial(mask.texture()), wm = waterMaterial();
  land.children.forEach((m) => { m.material = gm; m.receiveShadow = true; m.castShadow = !mobile; }); water.children.forEach((m) => { m.material = wm; m.receiveShadow = true; });
  splitFaces(land, 6); splitFaces(water, 6); scene.add(land, water, sc.build());

  const controls = new PlanetControls(camera, canvas); controls.heightAt = clearanceAt;
  const pipe = new Pipeline(renderer, mobile);
  const Q = { scale: Math.min(devicePixelRatio, mobile ? 1.3 : 1.75) };
  const resize = () => { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(1); renderer.setSize(w * Q.scale, h * Q.scale, false); pipe.setSize(w * Q.scale, h * Q.scale); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize(); controls.d = controls.dT = controls.far;

  // ufkun arkasında kalan zemin, su ve yapı parçaları çizilmez
  scene.updateMatrixWorld(true); const cull = [];
  for (const g of [land, water, lm.group]) g.traverse((o) => {
    if (!o.isMesh) return; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const s = o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld), l = s.center.length();
    if (s.radius < 42 && l > 20) cull.push({ o, dir: s.center.clone().normalize(), a: Math.asin(Math.min(1, s.radius / l)) + 0.4 });
  });
  const cullFar = (cam) => { const l = cam.length(), h = Math.acos(Math.min(1, R / l)); for (const c of cull) c.o.visible = Math.acos(THREE.MathUtils.clamp((c.dir.x * cam.x + c.dir.y * cam.y + c.dir.z * cam.z) / l, -1, 1)) < h + c.a; };
  const clock = { last: performance.now(), t: 0 }, v = new THREE.Vector3();
  const sunCol = [new THREE.Color('#ffe6c2'), new THREE.Color('#9db8ff')], V = {}, q = new THREE.Vector3(), lastQ = new THREE.Quaternion(9, 9, 9, 9);
  // kart açıkken yer, kartın yanında ortalansın
  const sh = { x: 0, y: 0 };
  const shiftView = (dt) => { const t = app.shift || [0, 0], k = 1 - Math.exp(-dt * 4), w = innerWidth, h = innerHeight; sh.x += (t[0] - sh.x) * k; sh.y += (t[1] - sh.y) * k; if (Math.abs(sh.x) + Math.abs(sh.y) < 0.5 && !t[0] && !t[1]) { if (camera.view?.enabled) camera.clearViewOffset(); return; } camera.setViewOffset(w, h, -sh.x, sh.y, w, h); };
  const statics = []; for (const root of [lm.group, land]) root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) { const s = o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld); statics.push({ o, c: s.center, r: s.radius }); } });
  // telefonda yapıların uzaktan görünen yalın hâlleri
  const lods = []; if (mobile) for (const s of statics) { const g = s.o.geometry, n = (g.index || g.attributes.position).count / 3; if (n < 400 || s.r > 30 || s.o.material === gm) continue; s.o.userData.hi = g; lods.push({ ...s, g: [g, simplify(g, 0.05), simplify(g, 0.12)] }); }
  const lodUpdate = (cam) => { for (const s of lods) if (s.o.visible) { const d = s.c.distanceTo(cam) - s.r; s.o.geometry = s.g[d > 48 ? 2 : d > 15 ? 1 : 0]; } };
  const walk = new Walk(controls, statics, sc.cells.filter((k) => k.mesh.name === 'bina' || k.hi.userData.solid).map((k) => ({ mesh: k.mesh, geo: k.hi, c: k.c, r: k.r })));
  const app = { walk, sound: new Sound(), life, nightT: 0, scene, camera, renderer, controls, pipe, sc, sun, G, Q, resize, frame: null, fps: 0 };
  app.frame = (dt) => {
    clock.t += dt; G.uTime.value = clock.t; controls.update(dt); shiftView(dt);
    sunDir.set(-0.74, 0.2, 0.64).normalize().applyQuaternion(controls.q); G.uSunW.value.copy(sunDir);
    const half = controls.walk && !controls.blend ? 5 : Math.min(66, Math.max(7, controls.d * 0.62 + 3)), full = half > 45;
    v.copy(controls.focus).multiplyScalar(full ? 0 : R - 1); if (!full) v.addScaledVector(controls.focus, 0);
    sun.target.position.copy(v); sun.position.copy(v).addScaledVector(sunDir, 110); sun.target.updateMatrixWorld();
    const s = sun.shadow.camera; s.left = s.bottom = -half; s.right = s.top = half; s.near = 5; s.far = 220; s.updateProjectionMatrix();
    sun.shadow.normalBias = half * 0.0011; sun.shadow.bias = -0.0002; sun.shadow.radius = 1.6;
    const cd = controls.d; pipe.u.uCloud.value = Math.max(THREE.MathUtils.smoothstep(cd, 78, 120), 1 - THREE.MathUtils.smoothstep(controls.alt, 11, 17));
    sc.update(camera.position); cullFar(camera.position); lodUpdate(camera.position); lm.update(clock.t, camera.position); life.update(clock.t, dt, camera.position, cd);
    // gece/gündüz
    const n = (G.uNight.value += (app.nightT - G.uNight.value) * (1 - Math.exp(-dt * 1.6))); sun.color.lerpColors(sunCol[0], sunCol[1], n); sun.intensity = 5.6 * (1 - n) + 0.5 * n; scene.environmentIntensity = 0.86 * (1 - n) + (controls.walk ? 0.17 : 0.045) * n; pipe.u.uExp.value = 1.12 + 0.3 * n;
    // gölge haritası yalnızca gerektiğinde yenilenir
    app.fc = (app.fc || 0) + 1; const moved = 1 - Math.abs(lastQ.dot(controls.q)) > 1e-9 || Math.abs((app.ld || 0) - cd) > 0.01; renderer.shadowMap.autoUpdate = false; if ((moved || cd < 95) && app.fc % (mobile ? 4 : 2) === 0 || app.fc < 5) { renderer.shadowMap.needsUpdate = true; lastQ.copy(controls.q); app.ld = cd; }
    app.ui?.update(); if (app.sound.on && app.fc % 6 === 0) mix(cd); renderer.info.reset(); pipe.render(scene, camera, sunDir);
  };
  const at = Object.fromEntries(PLACES.map((p) => [p.id, new THREE.Vector3().setFromSphericalCoords(R + 0.5, Math.PI / 2 - (p.v * Math.PI) / 180, (p.u * Math.PI) / 180)]));
  const mix = (cd) => {
    const ear = controls.focus, near = THREE.MathUtils.clamp(1 - (cd - 6) / 70, 0.02, 1) ** 1.6;
    const src = (p, rad, g) => { q.copy(p).sub(v.copy(ear).multiplyScalar(R + 0.5)); const l = q.length(); q.applyQuaternion(lastQ.clone().invert()); return { vol: (g * near) / (1 + (l / rad) ** 2), pan: q.x / 14 }; };
    const max = (...a) => a.reduce((x, y) => (y.vol > x.vol ? y : x)), [u, vv] = uvOf(ear), rd = Math.max(0, Math.min(riverDist(u, vv), 60)), ct = cityMask(u, vv);
    app.sound.update({ wind: { vol: 0.1 + 0.16 * (1 - near) + 0.12 * (1 - ct) }, river: { vol: (0.75 * near) / (1 + (rd / 3) ** 2) }, city: { vol: 0.28 * ct * near }, sizzle: src(at.kebap, 4, 0.8), crowd: max(src(at.kebap, 5, 0.4), src(at.carsi, 5, 0.55)), hammer: src(at.carsi, 3.5, 1), birds: max(src(at.camii, 6, 1), src(at.saat, 4, 0.8)), train: src(life.trainPos, 7, 0.9), bell: { vol: 0.6 } });
  };
  app.ui = buildUI(app); app.onPlace = (p) => { if (p.id === 'saat') setTimeout(() => app.sound.bell(), 2600); };
  const sc0 = life.scare; life.scare = (p) => { sc0(p); if (life.flocks.some((f) => f.scare > 0.98)) app.sound.flap(); };
  await progress(0.95, 'Işıklar açılıyor');
  app.frame(0.016); window.__app = app; app.loadMs = Math.round(performance.now() - T0);
  $('#loader')?.classList.add('done');
  // uyarlanır kalite: kare süresine göre çözünürlük ve efektler
  const S = mobile ? [1, 0.9, 0.82, 0.74, 0.66] : [1, 0.92, 0.84, 0.76, 0.7], base = Q.scale; let lv = 0, back = 1200, slow = 0, fast = 0, settle = 240, cool = 0;
  const setLevel = (l) => { lv = l; Q.scale = base * S[l]; Q.level = l; pipe.u.uSteps.value = (mobile ? [16, 14, 12, 10, 8] : [28, 24, 20, 16, 12])[l]; pipe.samples = mobile ? (l < 3 ? 2 : 0) : l < 2 ? 4 : 2; const sm = l < 2 || mobile ? sun.shadow.mapSize.x : 2048; if (sm !== sun.shadow.mapSize.x) { sun.shadow.mapSize.setScalar(sm); sun.shadow.map?.dispose(); sun.shadow.map = null; } pipe.u.uAO.value = l < (mobile ? 1 : 4) ? 1 : 0; resize(); settle = 40; };
  app.setLevel = setLevel; if (mobile) setLevel(1);
  // Kademe düşünce kare süresi kısalmıyorsa sınır ekran/tarayıcıdadır: kaliteyi geri al
  let avg = 0, cnt = 0, trial = null, frozen = 0;
  const adapt = (ms) => {
    if (document.hidden || ms > 250 || settle-- > 0) return; const now = performance.now();
    if (trial) { avg += ms; if (++cnt < 50) return; const m = avg / cnt; if (!mobile && m > trial.ms * 0.92) { setLevel(trial.from); frozen = now + 90000; } trial = null; slow = fast = 0; return; }
    if (ms > 24) { slow++; fast = 0; avg += ms; cnt++; } else { slow = Math.max(0, slow - 0.5); fast++; }
    if (slow > 45 && lv < 4 && now > frozen) { trial = { ms: avg / cnt, from: lv }; avg = cnt = slow = 0; setLevel(Math.min(4, lv + 2)); cool = back; back = Math.min(back * 2, 30000); }
    else if (fast > 400 && lv > 0 && cool <= 0 && ms < 18) { fast = 0; cool = 1500; avg = cnt = 0; setLevel(lv - 1); }
    if (fast > 60) avg = cnt = 0; cool--;
  };
  const loop = (now) => { if (!app.lock) adapt(now - clock.last); requestAnimationFrame(loop); const dt = Math.min(0.05, (now - clock.last) / 1000); clock.last = now; if (app.paused) return; app.fps = app.fps * 0.95 + (dt > 0 ? 1 / dt : 60) * 0.05; app.frame(dt); };
  requestAnimationFrame(loop);
}
