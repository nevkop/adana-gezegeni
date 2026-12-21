/** Bütün sesler Web Audio ile üretilir; ses dosyası yoktur */
export class Sound {
  constructor() { this.on = false; this.ctx = null; this.ch = {}; this.next = {}; }
  async toggle(v = !this.on) {
    this.on = v; if (v && !this.ctx) this.init();
    if (this.ctx) { if (v) await this.ctx.resume(); this.master.gain.setTargetAtTime(v ? 0.8 : 0, this.ctx.currentTime, 0.25); }
    return this.on;
  }
  init() {
    const C = (this.ctx = new (window.AudioContext || window.webkitAudioContext)()), sr = C.sampleRate;
    this.master = C.createGain(); this.master.gain.value = 0; const cp = C.createDynamicsCompressor(); this.master.connect(cp).connect(C.destination);
    const noise = (sec, f) => { const b = C.createBuffer(1, sr * sec, sr), d = b.getChannelData(0); f(d); const n = Math.floor(sr * 0.4); for (let i = 0; i < n; i++) { const k = i / n; d[i] = d[i] * k + d[d.length - n + i] * (1 - k); } const o = C.createBuffer(1, d.length - n, sr); o.copyToChannel(d.subarray(0, d.length - n), 0); return o; };
    this.white = noise(4, (d) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; });
    const brown = noise(6, (d) => { let l = 0; for (let i = 0; i < d.length; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.4; } });
    const crackle = noise(5, (d) => { let e = 0; for (let i = 0; i < d.length; i++) { if (Math.random() < 0.0011) e = 0.3 + Math.random(); e *= 0.991; d[i] = (Math.random() * 2 - 1) * (e * 0.75 + 0.09); } });
    const ir = C.createBuffer(2, sr * 2.2, sr); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
    this.rev = C.createConvolver(); this.rev.buffer = ir; const rg = C.createGain(); rg.gain.value = 0.35; this.rev.connect(rg).connect(this.master);
    const ch = (k) => { const g = C.createGain(); g.gain.value = 0; const p = C.createStereoPanner(); g.connect(p).connect(this.master); this.ch[k] = { g: g.gain, pan: p.pan, node: g }; return g; };
    const loop = (buf, type, f, q, out, gain = 1, rate = 1) => { const s = C.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = C.createGain(); g.gain.value = gain; s.connect(b).connect(g).connect(out); s.start(0, Math.random() * 3); return { b, g }; };
    const lfo = (param, f, amt) => { const o = C.createOscillator(), g = C.createGain(); o.frequency.value = f; g.gain.value = amt; o.connect(g).connect(param); o.start(); };
    const wind = ch('wind'), w1 = loop(brown, 'bandpass', 380, 0.6, wind, 1.5), w2 = loop(this.white, 'bandpass', 900, 2.4, wind, 0.035); lfo(w1.b.frequency, 0.07, 170); lfo(w1.g.gain, 0.11, 0.5); lfo(w2.b.frequency, 0.05, 330); lfo(w2.g.gain, 0.09, 0.025);
    const river = ch('river'), r1 = loop(this.white, 'bandpass', 620, 0.8, river, 0.14), r2 = loop(this.white, 'bandpass', 1900, 1.4, river, 0.05, 0.8); lfo(r1.b.frequency, 0.23, 150); lfo(r1.g.gain, 0.37, 0.04); lfo(r2.g.gain, 0.61, 0.025); loop(brown, 'lowpass', 300, 0.5, river, 0.6);
    const city = ch('city'); loop(brown, 'lowpass', 190, 0.6, city, 1.6); const c2 = loop(this.white, 'bandpass', 480, 0.5, city, 0.028); lfo(c2.g.gain, 0.08, 0.014);
    const siz = ch('sizzle'); loop(crackle, 'highpass', 2600, 0.6, siz, 0.4); loop(crackle, 'bandpass', 1100, 0.9, siz, 0.22, 0.6);
    const crowd = ch('crowd'); // konuşma uğultusu: hece hızında açılıp kapanan formantlar
    for (let i = 0; i < 9; i++) { const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 95 + i * 17 + Math.random() * 12; lfo(o.frequency, 0.6 + Math.random(), 9); const a = C.createBiquadFilter(); a.type = 'bandpass'; a.frequency.value = 420 + Math.random() * 380; a.Q.value = 4; lfo(a.frequency, 2.1 + Math.random() * 2, 190); const b = C.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = 1500; const g = C.createGain(); g.gain.value = 0.045; lfo(g.gain, 2.4 + Math.random() * 2.6, 0.05); o.connect(a).connect(b).connect(g).connect(crowd); g.connect(this.rev); o.start(); }
    loop(brown, 'bandpass', 520, 0.7, crowd, 0.5);
    const tr = ch('train'); loop(brown, 'lowpass', 150, 0.8, tr, 2.4); loop(this.white, 'bandpass', 2300, 3, tr, 0.012);
    ch('birds'); ch('bell');
  }
  tone(out, f, t, dur, g, type = 'sine', att = 0.01) { const C = this.ctx, o = C.createOscillator(), a = C.createGain(); o.type = type; o.frequency.value = f; a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + att); a.gain.exponentialRampToValueAtTime(1e-4, t + dur); o.connect(a).connect(out); o.start(t); o.stop(t + dur + 0.05); return o; }
  coo(t, f = 400 + Math.random() * 90) { const o = this.ch.birds.node; for (const [d, l, k, g] of [[0, 0.16, 0.95, 0.1], [0.22, 0.46, 1.1, 0.2], [0.78, 0.3, 0.98, 0.13]]) { const s = this.tone(o, f * k, t + d, l, g, 'sine', l * 0.35); s.frequency.setValueAtTime(f * k * 0.93, t + d); s.frequency.linearRampToValueAtTime(f * k * 1.05, t + d + l * 0.4); s.frequency.linearRampToValueAtTime(f * k * 0.92, t + d + l); const v = this.ctx.createOscillator(), vg = this.ctx.createGain(); v.frequency.value = 24; vg.gain.value = 15; v.connect(vg).connect(s.frequency); v.start(t + d); v.stop(t + d + l); } }
  flap(n = 26) { if (!this.on) return; const C = this.ctx, t = C.currentTime; for (let i = 0; i < n; i++) { const s = C.createBufferSource(), b = C.createBiquadFilter(), g = C.createGain(), a = t + i * 0.055 + Math.random() * 0.04; s.buffer = this.white; b.type = 'bandpass'; b.frequency.value = 700 + Math.random() * 900; b.Q.value = 1.1; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(0.22 * (1 - i / n), a + 0.012); g.gain.exponentialRampToValueAtTime(1e-4, a + 0.07); s.connect(b).connect(g).connect(this.master); s.start(a, Math.random() * 3); s.stop(a + 0.1); } }
  step(run) { if (!this.on || !this.ctx) return; const C = this.ctx, t = C.currentTime, s = C.createBufferSource(), b = C.createBiquadFilter(), g = C.createGain(); s.buffer = this.white; b.type = 'bandpass'; b.frequency.value = 330 + Math.random() * 260; b.Q.value = 0.9; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(run ? 0.2 : 0.12, t + 0.006); g.gain.exponentialRampToValueAtTime(1e-4, t + 0.1); s.connect(b).connect(g).connect(this.master); s.start(t, Math.random() * 3); s.stop(t + 0.12); }
  bell() { if (!this.on) return; const t = this.ctx.currentTime, o = this.ch.bell.node; o.connect(this.rev); [[1, 0.3, 6], [2.0, 0.22, 4.2], [2.4, 0.18, 3.2], [2.99, 0.12, 2.4], [4.1, 0.08, 1.6], [5.43, 0.05, 1.0], [0.5, 0.2, 7]].forEach(([k, g, d]) => this.tone(o, 233 * k, t, d, g, 'sine', 0.004)); }
  hammer(t) { const f = 1900 + Math.random() * 1100, o = this.ch.crowd.node; this.tone(o, f, t, 0.16, 0.11, 'triangle', 0.001); this.tone(o, f * 2.71, t, 0.08, 0.06, 'sine', 0.001); }
  /** v: her kanal için {vol, pan} */
  update(v) {
    if (!this.on || !this.ctx) return; const t = this.ctx.currentTime;
    for (const k in v) { const c = this.ch[k]; if (!c) continue; c.g.setTargetAtTime(v[k].vol, t, 0.25); c.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, v[k].pan || 0)), t, 0.2); }
    const due = (k, a, b, fn, cond) => { if (this.next[k] === undefined) this.next[k] = t + a * Math.random(); if (t > this.next[k]) { this.next[k] = t + a + Math.random() * b; if (cond) fn(t + 0.02); } };
    due('coo', 0.7, 2.2, (x) => this.coo(x), v.birds?.vol > 0.03); due('ham', 0.22, 0.9, (x) => this.hammer(x), v.hammer?.vol > 0.05);
    due('clk', 0.62, 0.02, (x) => { for (const d of [0, 0.09, 0.31, 0.4]) { const s = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter(), g = this.ctx.createGain(); s.buffer = this.white; b.type = 'bandpass'; b.frequency.value = 260; b.Q.value = 2; g.gain.setValueAtTime(0.9, x + d); g.gain.exponentialRampToValueAtTime(1e-3, x + d + 0.07); s.connect(b).connect(g).connect(this.ch.train.node); s.start(x + d, Math.random() * 3); s.stop(x + d + 0.09); } }, v.train?.vol > 0.03);
    due('horn', 16, 18, (x) => { for (const f of [311, 370, 466]) this.tone(this.ch.train.node, f, x, 1.5, 0.1, 'sawtooth', 0.12); }, v.train?.vol > 0.2);
  }
}
