/*
 * Sound effects, synthesised with the Web Audio API (no sound files).
 */
(function () {
  'use strict';
  const G = typeof globalThis !== 'undefined' ? globalThis : self;
  const EF = G.EF || (G.EF = {});

  class Sound {
    constructor() {
      this.ctx = null; this.out = null; this.noiseBuf = null;
      this.volume = 0.7; this.muted = false;
      this.last = {};
    }
    // Must be called from a user gesture before sounds can play.
    unlock() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = G.AudioContext || G.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14; comp.ratio.value = 6;
        this.out = this.ctx.createGain();
        this.out.gain.value = this.volume;
        this.out.connect(comp); comp.connect(this.ctx.destination);
        const len = this.ctx.sampleRate * 1.5;
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { this.ctx = null; }
    }
    setVolume(v) { this.volume = v; if (this.out) this.out.gain.value = v; }
    setMuted(m) { this.muted = m; }

    // --- building blocks
    env(g, t, a, peak, d, end) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
      void end;
    }
    tone(o) {
      const c = this.ctx, t = c.currentTime + (o.delay || 0);
      const osc = c.createOscillator(), g = c.createGain();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.f, t);
      if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + (o.slide || o.d || 0.2));
      if (o.vib) {
        const l = c.createOscillator(), lg = c.createGain();
        l.frequency.value = o.vib; lg.gain.value = o.vibAmt || o.f * 0.04;
        l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + (o.a || 0.01) + (o.d || 0.2) + 0.05);
      }
      let node = osc;
      if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; node.connect(f); node = f; }
      node.connect(g); g.connect(this.out);
      this.env(g, t, o.a || 0.005, o.v || 0.3, o.d || 0.2);
      osc.start(t); osc.stop(t + (o.a || 0.005) + (o.d || 0.2) + 0.05);
    }
    noise(o) {
      const c = this.ctx, t = c.currentTime + (o.delay || 0);
      const src = c.createBufferSource(); src.buffer = this.noiseBuf;
      src.playbackRate.value = o.rate || 1;
      const f = c.createBiquadFilter();
      f.type = o.ft || 'bandpass'; f.frequency.setValueAtTime(o.f || 1000, t); f.Q.value = o.q || 1;
      if (o.f2) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.f2), t + (o.a || 0.005) + (o.d || 0.2));
      const g = c.createGain();
      src.connect(f); f.connect(g); g.connect(this.out);
      this.env(g, t, o.a || 0.005, o.v || 0.3, o.d || 0.2);
      src.start(t, Math.random() * 0.5); src.stop(t + (o.a || 0.005) + (o.d || 0.2) + 0.05);
    }

    play(name, o) {
      if (this.muted || !this.ctx || !this.out) return;
      o = o || {};
      // Avoid stacking identical sounds in the same instant.
      const now = this.ctx.currentTime;
      if (this.last[name] && now - this.last[name] < 0.03) return;
      this.last[name] = now;
      const fn = SFX[name];
      if (fn) { try { fn(this, o); } catch (e) { /* ignore audio errors */ } }
    }
  }

  const r = (a, b) => a + Math.random() * (b - a);
  const SFX = {
    // UI
    select: (s) => s.tone({ f: 660, f2: 880, d: 0.08, v: 0.12, type: 'triangle' }),
    deselect: (s) => s.tone({ f: 600, f2: 420, d: 0.08, v: 0.08, type: 'triangle' }),
    illegal: (s) => s.tone({ f: 180, d: 0.12, v: 0.12, type: 'square', lp: 800 }),
    click: (s) => s.tone({ f: 1200, d: 0.03, v: 0.08, type: 'triangle' }),
    // movement
    patter: (s) => s.noise({ f: r(1800, 2600), q: 3, d: 0.04, v: 0.12 }),
    step: (s) => { s.tone({ f: 90, f2: 55, d: 0.12, v: 0.3, lp: 300 }); s.noise({ f: 400, q: 1, d: 0.06, v: 0.08 }); },
    stomp: (s) => { s.tone({ f: 70, f2: 40, d: 0.18, v: 0.35, lp: 250 }); s.noise({ f: 300, q: 0.8, d: 0.1, v: 0.12 }); },
    gallop: (s) => { s.tone({ f: r(240, 300), f2: 120, d: 0.05, v: 0.18, type: 'triangle' }); s.noise({ f: 1500, q: 2, d: 0.03, v: 0.1 }); },
    flap: (s, o) => s.noise({ f: o.big ? 500 : 900, f2: o.big ? 250 : 500, q: 0.7, a: 0.03, d: o.big ? 0.2 : 0.12, v: o.big ? 0.3 : 0.18 }),
    whoosh: (s) => s.noise({ f: 400, f2: 2200, q: 1.2, a: 0.06, d: 0.25, v: 0.22 }),
    thud: (s, o) => { s.tone({ f: o.soft ? 110 : 80, f2: 40, d: 0.25, v: o.soft ? 0.25 : 0.45, lp: 300 }); s.noise({ f: 250, q: 0.7, d: 0.15, v: 0.15 }); },
    poof: (s) => s.noise({ f: 1200, f2: 300, q: 0.8, a: 0.01, d: 0.35, v: 0.25 }),
    fanfareSmall: (s) => [523, 659, 784].forEach((f, i) => s.tone({ f, d: 0.18, v: 0.13, type: 'triangle', delay: i * 0.09 })),
    // voices
    squeak: (s) => s.tone({ f: 1400, f2: 2100, d: 0.09, v: 0.12, type: 'triangle', vib: 30 }),
    snort: (s) => s.noise({ f: 600, f2: 300, q: 1.5, a: 0.02, d: 0.25, v: 0.25 }),
    hoot: (s) => { s.tone({ f: 420, f2: 380, a: 0.04, d: 0.22, v: 0.2 }); s.tone({ f: 400, f2: 330, a: 0.04, d: 0.3, v: 0.2, delay: 0.28 }); },
    hiss: (s) => s.noise({ f: 5000, q: 0.6, ft: 'highpass', a: 0.05, d: 0.45, v: 0.18 }),
    screech: (s, o) => { s.tone({ f: o.pain ? 900 : 700, f2: o.pain ? 400 : 1100, d: 0.4, v: 0.15, type: 'sawtooth', lp: 2500, vib: 22, vibAmt: 60 }); s.noise({ f: 2500, q: 2, d: 0.3, v: 0.08 }); },
    roar: (s, o) => { s.tone({ f: o.sad ? 120 : 95, f2: o.sad ? 60 : 75, a: 0.08, d: o.sad ? 0.9 : 0.6, v: 0.35, type: 'sawtooth', lp: 700, vib: 13, vibAmt: 8 }); s.noise({ f: 350, q: 1, a: 0.1, d: 0.5, v: 0.22 }); },
    hurt: (s, o) => {
      const base = { p: 1500, n: 600, b: 800, r: 300, q: 500, k: 160 }[o.type] || 500;
      s.tone({ f: base, f2: base * 0.6, d: 0.22, v: 0.16, type: 'triangle', vib: 25 });
    },
    // impacts
    bonk: (s) => s.tone({ f: 500, f2: 250, d: 0.12, v: 0.25, type: 'square', lp: 1500 }),
    stab: (s) => { s.noise({ f: 3500, q: 2, d: 0.08, v: 0.2 }); s.tone({ f: 1800, f2: 1200, d: 0.12, v: 0.12, type: 'triangle' }); },
    scrape: (s) => s.noise({ f: 900, q: 1, a: 0.02, d: 0.18, v: 0.16 }),
    clang: (s) => { s.tone({ f: 620, d: 0.5, v: 0.18, type: 'square', lp: 3000 }); s.tone({ f: 930, d: 0.45, v: 0.1, type: 'triangle' }); s.noise({ f: 2500, q: 1, d: 0.08, v: 0.15 }); },
    scratch: (s) => { s.noise({ f: 2500, f2: 1200, q: 3, d: 0.08, v: 0.18 }); s.noise({ f: 2800, f2: 1400, q: 3, d: 0.08, v: 0.15, delay: 0.07 }); },
    magic: (s) => [0, 1, 2, 3, 4, 5].forEach((i) => s.tone({ f: 600 * Math.pow(1.26, i), d: 0.35, v: 0.07, type: 'sine', delay: i * 0.07, vib: 6 })),
    zap: (s) => { s.tone({ f: 1500, f2: 200, d: 0.45, v: 0.18, type: 'sawtooth', lp: 4000 }); s.noise({ f: 4000, q: 0.5, d: 0.35, v: 0.12 }); },
    creak: (s, o) => s.tone({ f: o.high ? 900 : 160, f2: o.high ? 1300 : 220, a: 0.05, d: 0.4, v: 0.1, type: 'sawtooth', lp: 1500, vib: 18, vibAmt: 12 }),
    launch: (s) => { s.tone({ f: 140, f2: 60, d: 0.2, v: 0.35, lp: 400 }); s.noise({ f: 500, f2: 1600, q: 1, a: 0.03, d: 0.4, v: 0.15 }); },
    crash: (s) => { s.tone({ f: 70, f2: 30, d: 0.5, v: 0.5, lp: 300 }); s.noise({ f: 700, f2: 200, q: 0.6, d: 0.6, v: 0.4 }); },
    inhale: (s) => s.noise({ f: 600, f2: 1800, q: 1, a: 0.35, d: 0.08, v: 0.14 }),
    fire: (s) => { s.noise({ f: 500, f2: 900, q: 0.5, a: 0.06, d: 0.9, v: 0.35, ft: 'lowpass' }); s.noise({ f: 2500, q: 1, a: 0.05, d: 0.8, v: 0.08 }); },
    frost: (s) => { s.noise({ f: 5000, q: 0.8, a: 0.05, d: 0.9, v: 0.2, ft: 'highpass' }); [0, 1, 2, 3].forEach((i) => s.tone({ f: 2400 + i * 380, d: 0.2, v: 0.05, delay: 0.1 + i * 0.15 })); },
    smash: (s) => { s.tone({ f: 90, f2: 35, d: 0.45, v: 0.55, lp: 300 }); s.noise({ f: 900, f2: 250, q: 0.6, d: 0.35, v: 0.4 }); s.tone({ f: 700, d: 0.3, v: 0.08, type: 'square', lp: 2500 }); },
    shatter: (s) => { s.noise({ f: 6000, q: 0.7, ft: 'highpass', d: 0.5, v: 0.3 }); for (let i = 0; i < 6; i++) s.tone({ f: r(2500, 5000), d: 0.12, v: 0.05, delay: i * 0.04 }); },
    crumble: (s) => { s.noise({ f: 300, q: 0.7, a: 0.02, d: 0.6, v: 0.35 }); for (let i = 0; i < 5; i++) s.noise({ f: r(800, 1600), q: 2, d: 0.05, v: 0.12, delay: i * 0.07 }); },
    clink: (s) => { s.tone({ f: 2200, d: 0.25, v: 0.12, type: 'triangle' }); s.tone({ f: 2900, d: 0.2, v: 0.08, delay: 0.18 }); },
    chime: (s) => [880, 1109, 1319, 1760].forEach((f, i) => s.tone({ f, d: 0.6, v: 0.08, delay: i * 0.05 })),
    twinkle: (s) => [1760, 2093, 2637].forEach((f, i) => s.tone({ f, d: 0.15, v: 0.07, delay: i * 0.06 })),
    alarm: (s) => { s.tone({ f: 740, d: 0.12, v: 0.14, type: 'square', lp: 2000 }); s.tone({ f: 740, d: 0.12, v: 0.14, type: 'square', lp: 2000, delay: 0.16 }); },
    fanfare: (s) => [[523, 0], [659, 0.12], [784, 0.24], [1047, 0.38], [784, 0.56], [1047, 0.66]].forEach(([f, d], i) => s.tone({ f, d: i === 5 ? 0.6 : 0.16, v: 0.14, type: 'triangle', delay: d })),
    draw: (s) => [523, 494, 523].forEach((f, i) => s.tone({ f, d: 0.25, v: 0.1, type: 'triangle', delay: i * 0.2 })),
  };

  EF.Sound = Sound;
  EF.SFX_NAMES = Object.keys(SFX);
})();
