/*
 * Animation helpers: easing curves and a stateless Timeline.
 * A Timeline is a list of tweens. apply(t) re-applies every tween that has
 * started (finished ones at progress 1) in start order, so any time t gives
 * the same picture: skipping simply jumps to the end.
 */
(function () {
  'use strict';
  const G = typeof globalThis !== 'undefined' ? globalThis : self;
  const EF = G.EF || (G.EF = {});

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  const Ease = {
    linear: (t) => t,
    in: (t) => t * t,
    out: (t) => 1 - (1 - t) * (1 - t),
    inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    in3: (t) => t * t * t,
    out3: (t) => 1 - Math.pow(1 - t, 3),
    inOut3: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    sine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
    outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    inBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return c3 * t * t * t - c1 * t * t; },
    outElastic: (t) => {
      if (t === 0 || t === 1) return t;
      return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1;
    },
    outBounce: (t) => {
      const n1 = 7.5625, d1 = 2.75;
      if (t < 1 / d1) return n1 * t * t;
      if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
      if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
      return n1 * (t -= 2.625 / d1) * t + 0.984375;
    },
  };
  // 0 -> 1 -> 0 hump
  const hump = (t) => Math.sin(Math.PI * clamp(t, 0, 1));

  class Timeline {
    constructor() {
      this.tweens = [];
      this.events = [];
      this.duration = 0;
      this._seq = 0;
    }
    // fn(p, raw) where p is eased progress 0..1
    tween(start, dur, fn, ease) {
      const e = typeof ease === 'function' ? ease : Ease[ease || 'inOut'];
      this.tweens.push({ start, dur: Math.max(0, dur), fn, ease: e, seq: this._seq++ });
      this.duration = Math.max(this.duration, start + Math.max(0, dur));
      return start + dur;
    }
    // Set something from `time` onward.
    set(time, fn) { return this.tween(time, 0, () => fn(), 'linear'); }
    // One-shot event (sounds, particles). Skipped when fast-forwarding.
    at(time, fn) {
      this.events.push({ time, fn, seq: this._seq++ });
      this.duration = Math.max(this.duration, time);
      return time;
    }
    pad(time) { this.duration = Math.max(this.duration, time); }
    apply(t) {
      const list = this.tweens;
      if (!this._sorted) { list.sort((a, b) => a.start - b.start || a.seq - b.seq); this._sorted = true; }
      for (let i = 0; i < list.length; i++) {
        const tw = list[i];
        if (t < tw.start) continue;
        const raw = tw.dur === 0 ? 1 : clamp((t - tw.start) / tw.dur, 0, 1);
        tw.fn(tw.ease(raw), raw);
      }
    }
    // Events with prev < time <= t (time 0 events fire on first step).
    fire(prev, t, silent) {
      if (!this._evSorted) { this.events.sort((a, b) => a.time - b.time || a.seq - b.seq); this._evSorted = true; }
      for (const ev of this.events) {
        if (ev.time > t) break;
        if (ev.time > prev || (prev < 0 && ev.time <= t)) { if (!silent) ev.fn(); }
      }
    }
  }

  // Runs a Timeline against a clock. reset() restores actors before each apply.
  class Player {
    constructor(tl, opts) {
      this.tl = tl;
      this.t = 0;
      this.prev = -1;
      this.reset = opts.reset || (() => {});
      this.onDone = opts.onDone || (() => {});
      this.done = false;
    }
    step(dt) {
      if (this.done) return;
      this.t = Math.min(this.tl.duration, this.t + dt);
      this.reset();
      this.tl.apply(this.t);
      this.tl.fire(this.prev, this.t, false);
      this.prev = this.t;
      if (this.t >= this.tl.duration) this.finish(true);
    }
    skip() {
      if (this.done) return;
      this.t = this.tl.duration;
      this.reset();
      this.tl.apply(this.t);
      this.tl.fire(this.prev, this.t, true);
      this.prev = this.t;
      this.finish(false);
    }
    finish(natural) {
      if (this.done) return;
      this.done = true;
      this.onDone(natural);
    }
  }

  EF.Anim = { Ease, Timeline, Player, clamp, lerp, hump };
})();
