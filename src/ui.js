import * as THREE from 'three';
import { R, dirOf, frameAt } from './core/math.js';
import { heightUV } from './core/layout.js';
import { PLACES } from './places.js';

const $ = (s) => document.querySelector(s);
export function buildUI(app) {
  const { controls: c } = app, nav = $('#places'), labels = $('#labels'), card = $('#card'); let open = null;
  const v = new THREE.Vector3(), cam = new THREE.Vector3();
  for (const p of PLACES) {
    p.pos = dirOf(p.u, p.v).multiplyScalar(R + Math.max(0, heightUV(p.u, p.v)) + p.h); p.dir = p.pos.clone().normalize();
    const b = document.createElement('button'); b.textContent = p.name; b.onclick = () => go(p); nav.append(b); p.chip = b;
    const l = document.createElement('button'); l.className = 'label'; l.textContent = p.name; l.tabIndex = -1; l.onclick = () => go(p); labels.append(l); p.el = l;
  }
  const fig = $('#shot'), img = $('#photo img'), cap = $('#shot figcaption'), more = $('#more'), big = $('#big'); let cur = null;
  const link = (href, text) => { const a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = text; return a; };
  const credit = (f) => ['Fotoğraf: ', link(f.page, f.who), ', ', link(f.lic[1], f.lic[0])];
  const setPhoto = (f) => { cur = f; img.style.objectPosition = f.src.includes('saat') ? '50% 4%' : ''; img.src = f.src; img.alt = f.alt; cap.replaceChildren(...credit(f)); [...more.children].forEach((t) => t.setAttribute('aria-pressed', t.f === f)); };
  $('#photo').onclick = () => { big.querySelector('img').src = cur.src; big.querySelector('img').alt = cur.alt; big.querySelector('p').replaceChildren(cur.alt + '. ', ...credit(cur)); big.showModal(); };
  big.onclick = (e) => { if (e.target === big || e.target.tagName === 'BUTTON') big.close(); };
  const place = () => { const m = innerWidth <= 700; app.shift = !open ? null : m ? [0, Math.min(card.offsetHeight * 0.45, innerHeight * 0.24)] : innerWidth > 900 ? [Math.min(200, innerWidth * 0.16), 0] : [0, 0]; }; addEventListener('resize', place);
  const show = (p) => {
    if (p) $('#hint').classList.add('gone'); open?.chip.removeAttribute('aria-current'); open = p; if (!p) { card.hidden = true; place(); return; }
    p.chip.setAttribute('aria-current', 'true'); p.chip.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); $('#card h2').textContent = p.name; $('#card .body p').textContent = p.text;
    fig.hidden = !p.photos.length; more.replaceChildren(...(p.photos.length > 1 ? p.photos : []).map((f) => { const t = document.createElement('button'), i = new Image(); i.src = f.src; i.alt = f.alt; t.append(i); t.f = f; t.onclick = () => setPhoto(f); return t; }));
    if (p.photos.length) setPhoto(p.photos[0]); card.hidden = true; void card.offsetWidth; card.hidden = false; card.scrollTop = 0; place();
  };
  const go = (p) => { if (app.walk.on) app.walk.exit(); const n = c.camera.aspect < 0.8; c.flyTo(p.u, p.v, p.d * (n ? 1.5 : 1), p.rot, 2.6, p.tilt ?? 0, p.lift ?? 0); show(p); app.onPlace?.(p); };
  $('#close').onclick = () => show(null); $('#home').onclick = () => { if (W.on) W.exit(); show(null); c.flyTo(2, -5, c.far); };
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !big.open && !document.body.classList.contains('walking')) { if (pick) { setPick(false); hint.classList.add('gone'); return; } if (open) show(null); else c.flyTo(2, -5, c.far); } });
  // yürüyüş
  const W = app.walk, wb = $('#walk'), hint = $('#hint'), stick = $('#stick'), touch = matchMedia('(pointer: coarse)').matches, base = hint.textContent; let pick = false, ht = 0;
  const say = (t, ms) => { clearTimeout(ht); hint.textContent = t; hint.classList.remove('gone'); if (ms) ht = setTimeout(() => hint.classList.add('gone'), ms); };
  const setPick = (v) => { pick = v; c.hold = v; c.el.classList.toggle('pick', v); if (v) say('Yürümek istediğin yere tıkla'); };
  const setWalk = (v) => { document.body.classList.toggle('walking', v); wb.setAttribute('aria-pressed', v); wb.querySelector('span').textContent = v ? 'Çık' : 'Yürü'; stick.hidden = !(v && touch); };
  const startWalk = (p, look, tilt) => { setPick(false); if (!W.enter(p, look, tilt)) { say('Buraya inilemiyor, başka bir yer dene', 3500); return; } show(null); setWalk(true); c.el.focus(); if (!touch) W.lock(); say(touch ? 'Soldaki çemberle yürü, ekranı sürükleyerek bak' : 'WASD ile yürü, fareyle bak, Shift ile koş, Esc ile çık', 9000); };
  wb.onclick = () => { if (W.on) W.exit(); else if (pick) { setPick(false); hint.classList.add('gone'); } else { show(null); setPick(true); } };
  W.onExit = () => { setWalk(false); say(base, 4000); }; W.onStep = (run) => app.sound.step(run);
  $('#walkhere').onclick = () => { const p = open; c.fly = null; startWalk(dirOf(p.u + (p.wu ?? 0), p.v + (p.wv ?? 0)).multiplyScalar(R), p.deck ? null : dirOf(p.u + (p.lu ?? 0), p.v), p.wp); };
  const sm = (e) => { const r = stick.getBoundingClientRect(), x = (e.clientX - r.x) / r.width * 2 - 1, y = (e.clientY - r.y) / r.height * 2 - 1, l = Math.max(1, Math.hypot(x, y)); W.stick = [x / l, -y / l]; stick.firstElementChild.style.transform = `translate(${x / l * 34}px,${y / l * 34}px)`; };
  stick.onpointerdown = (e) => { stick.setPointerCapture(e.pointerId); sm(e); }; stick.onpointermove = (e) => { if (stick.hasPointerCapture(e.pointerId)) sm(e); }; stick.onpointerup = stick.onpointercancel = () => { W.stick = [0, 0]; stick.firstElementChild.style.transform = ''; };
  const night = $('#night'), snd = $('#sound');
  night.onclick = () => { app.nightT = app.nightT ? 0 : 1; night.setAttribute('aria-pressed', !!app.nightT); night.querySelector('span').textContent = app.nightT ? 'Gündüz' : 'Gece'; };
  const setSnd = async (on) => { const s = await app.sound.toggle(on); snd.setAttribute('aria-pressed', s); snd.querySelector('span').textContent = s ? 'Sesi kapat' : 'Sesi aç'; };
  let asked = false; snd.onclick = () => { asked = true; setSnd(); };
  // tarayıcı izni: ilk dokunuşta ses açılır
  addEventListener('pointerup', (e) => { if (!asked && !e.target.closest?.('#sound')) { asked = true; setSnd(true); } });
  c.onInteract = () => { if (!pick) hint.classList.add('gone'); };
  c.onTap = (x, y) => { const q = c.pick(x, y, R + 1); if (!q || W.on) return; if (pick) { startWalk(q); return; } app.life.scare(q); let best = null, bd = 6; for (const p of PLACES) { const l = Math.min(q.distanceTo(p.pos), q.distanceTo(p.dir.clone().multiplyScalar(R + 1))); if (l < bd) { bd = l; best = p; } } if (best) go(best); else c.flyToPoint(q); };
  let frame = 0;
  return { open: () => open, go, update() {
    if (++frame % 2) return; const w = innerWidth, h = innerHeight; cam.copy(c.camera.position); const boxes = [];
    for (const p of PLACES) {
      const on = !W.on && p !== open && (p.main || c.d < 60 || (c.d > 100 && w > 700)), vis = on && p.pos.dot(cam) - p.pos.lengthSq() * (c.d > 60 ? 1.04 : 1.0) > 0 && p.pos.distanceTo(cam) > 5 && (c.d > 60 || p.pos.distanceTo(cam) < 75); let ok = false;
      if (vis) { v.copy(p.pos).project(c.camera); const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h, W = p.name.length * 4.4 + 16; ok = v.z < 1 && x > 40 && x < w - 40 && y > 70 && y < h - 90 && !boxes.some((b) => Math.abs(b[0] - x) < b[2] + W && Math.abs(b[1] - y) < 30); if (ok) { boxes.push([x, y, W]); p.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; } }
      if (ok !== p.shown) { p.shown = ok; p.el.classList.toggle('on', ok); }
    }
  } };
}
