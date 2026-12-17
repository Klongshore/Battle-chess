/*
 * Choreography: how each beast travels, and the capture battles.
 * Every battle is assembled from three parts that depend on the pair:
 *   1. the defender's reaction (by defender type),
 *   2. the attacker's signature attack (by attacker type, aimed at the
 *      defender's size),
 *   3. the defeat (by the attacker's kind of blow x the defender type).
 * so all 36 attacker/defender pairings play out differently.
 */
(function () {
  'use strict';
  const G = typeof globalThis !== 'undefined' ? globalThis : self;
  const EF = G.EF || (G.EF = {});
  const { Timeline, Ease, lerp, clamp, hump } = EF.Anim;
  const { defaultPose, SIZE, PAL } = EF.Beasts;
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);

  const BASE_CAM = { tx: 4, ty: 0, tz: 3.75, dist: 15, pitch: 0.98, offBlend: 1 };
  const ZOOM = { dist: 5.6, pitch: 0.62, ty: 0.32 };

  // ---------------------------------------------------------------- utils
  function snapshot(a) { return { x: a.x, z: a.z, facing: a.facing, type: a.type, piece: a.piece }; }

  class Scene {
    constructor(S, actors) {
      this.S = S;
      this.tl = new Timeline();
      this.actors = actors.filter(Boolean);
      this.base = this.actors.map(snapshot);
      this.props = [];
      this.usesCam = false;
      for (const a of this.actors) a._f = a.facing;
    }
    prop(p) { p.visible = false; this.props.push(p); return p; }
    add(a) { if (!a || this.actors.includes(a)) return; this.actors.push(a); this.base.push(snapshot(a)); a._f = a.facing; }
    reset() {
      this.actors.forEach((a, i) => {
        const b = this.base[i];
        a.x = b.x; a.z = b.z; a.y = 0; a.facing = b.facing; a.type = b.type; a.piece = b.piece;
        a.pose = defaultPose(); a.visible = true; a.turn = 1; a.inScene = true;
      });
      for (const p of this.props) p.visible = false;
      if (this.usesCam) Object.assign(this.S.view.cam, BASE_CAM);
    }
    end() {
      for (const a of this.actors) a.inScene = false;
      if (this.usesCam) Object.assign(this.S.view.cam, BASE_CAM);
    }
  }

  // Turn to face `dir` (+1 screen-right, -1 left). Returns time after turn.
  function turn(sc, a, t, dir) {
    if (!dir || dir === a._f) return t;
    const from = a._f;
    a._f = dir;
    sc.tl.tween(t, 0.14, (p) => {
      a.facing = p < 0.5 ? from : dir;
      a.turn = Math.max(0.12, Math.abs(Math.cos(p * Math.PI)));
    }, 'linear');
    return t + 0.14;
  }

  function sfx(sc, t, name, o) { sc.tl.at(t, () => sc.S.sfx && sc.S.sfx(name, o)); }
  function shake(sc, t, amp) { sc.tl.at(t, () => sc.S.view.shake(amp)); }
  function fxAt(sc, t, fn) { sc.tl.at(t, () => fn(sc.S.fx)); }
  function dustPuff(fx, x, z, n, big) {
    fx.burst('dust', x, 0.03, z, n || 6, { speed: big ? 0.9 : 0.5, up: 0.15, size: big ? 0.12 : 0.07, life: 0.7, color: 'rgba(200,180,150,0.9)', jitter: 0.1 });
  }

  // ------------------------------------------------------------- travel
  function travelDur(type, d) {
    const T = { p: [0.32, 0.34], n: [0.3, 0.26], b: [0.55, 0.22], r: [0.45, 0.4], q: [0.75, 0.15], k: [0.4, 0.42] }[type];
    return T[0] + T[1] * Math.min(d, 3) + T[1] * 0.45 * Math.max(0, d - 3);
  }

  // Move actor a from `from` to `to` (world {x,z}) starting at t0. Returns end time.
  function travel(sc, a, t0, from, to, o) {
    o = o || {};
    const tl = sc.tl;
    const dx = to.x - from.x, dz = to.z - from.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.01) return t0;
    const dir = Math.abs(dx) > 0.05 ? Math.sign(dx) : 0;
    let t = turn(sc, a, t0, dir);
    const k = o.speed || 1;
    const pos = (p) => { a.x = lerp(from.x, to.x, p); a.z = lerp(from.z, to.z, p); };
    switch (a.type) {
      case 'p': {
        const dur = travelDur('p', d) / k;
        const hops = Math.max(2, Math.round(d * 3));
        tl.tween(t, dur, (p, raw) => {
          pos(p);
          a.y = Math.abs(Math.sin(raw * Math.PI * hops)) * 0.075;
          a.pose.walk = raw < 1 ? 1 : 0;
          a.pose.legPhase = raw * hops * TAU;
          a.pose.lean = 0.12 * hump(raw);
        }, 'inOut');
        for (let i = 1; i <= hops; i++) sfx(sc, t + dur * (i / hops), 'patter');
        return t + dur;
      }
      case 'n': {
        if (o.leap) {
          tl.tween(t, 0.14, (p) => { a.pose.sy = 1 - 0.12 * hump(p); a.pose.head = 0.2 * hump(p); }, 'linear');
          t += 0.1;
          const dur = (0.5 + d * 0.07) / k;
          const H = 0.55 + d * 0.12;
          tl.tween(t, dur, (p, raw) => {
            pos(Ease.inOut(raw));
            a.y = Math.sin(raw * Math.PI) * H;
            a.pose.tuck = Math.pow(Math.sin(raw * Math.PI), 0.6);
            a.pose.rear = 0.32 * Math.cos(raw * Math.PI) * Math.sin(raw * Math.PI) * 1.6;
          }, 'linear');
          sfx(sc, t, 'whoosh');
          const land = t + dur;
          tl.tween(land, 0.18, (p) => { a.pose.sy = 1 - 0.14 * hump(p); a.pose.sx = 1 + 0.06 * hump(p); }, 'linear');
          sfx(sc, land, 'thud', { soft: true });
          fxAt(sc, land, (fx) => dustPuff(fx, to.x, to.z, 8));
          return land + 0.14;
        }
        const dur = travelDur('n', d) / k;
        tl.tween(t, dur, (p, raw) => {
          pos(p);
          a.pose.walk = raw < 1 ? 1 : 0;
          a.pose.legPhase = raw * Math.max(2, d * 2.2) * TAU;
          a.y = Math.abs(Math.sin(raw * Math.max(2, d * 2.2) * Math.PI)) * 0.03;
        }, 'inOut');
        const n = Math.max(2, Math.round(d * 2.2));
        for (let i = 0; i < n; i++) sfx(sc, t + dur * (i + 0.5) / n, 'gallop');
        return t + dur;
      }
      case 'b': {
        const H = o.height !== undefined ? o.height : 0.45 + Math.min(d, 4) * 0.04;
        tl.tween(t, 0.22, (p) => { a.y = H * p; a.pose.wing = p; a.pose.flap = Math.sin(p * 9); a.pose.talon = p; }, 'out');
        sfx(sc, t, 'flap');
        t += 0.22;
        const g = (0.25 + d * 0.2) / k;
        tl.tween(t, g, (p, raw) => {
          pos(p);
          a.y = H + 0.05 * Math.sin(raw * Math.PI);
          a.pose.wing = 1; a.pose.talon = 1;
          a.pose.flap = Math.sin(raw * g * 22) * (0.7 - raw * 0.5);
          a.pose.lean = 0.15;
        }, 'inOut');
        for (let i = 0.3; i < g; i += 0.3) sfx(sc, t + i, 'flap');
        t += g;
        tl.tween(t, 0.26, (p) => {
          a.y = H * (1 - p); a.pose.wing = 1 - p; a.pose.flap = Math.sin(p * 10) * (1 - p) * 0.6;
          a.pose.talon = 1 - p; a.pose.sy = 1 - 0.1 * Math.max(0, (p - 0.75) * 4) * hump(p);
        }, 'inOut');
        return t + 0.26;
      }
      case 'r': {
        const dur = travelDur('r', d) / k;
        const steps = Math.max(2, Math.round(d * 2.5));
        tl.tween(t, dur, (p, raw) => {
          const kk = raw * steps, i = Math.min(steps - 1, Math.floor(kk)), f = kk - i;
          const sp = raw >= 1 ? 1 : (i + Ease.inOut(f)) / steps;
          pos(sp);
          a.pose.walk = raw < 1 ? 1 : 0;
          a.pose.legPhase = raw * steps * Math.PI;
          a.y = Math.abs(Math.sin(kk * Math.PI)) * 0.012;
        }, 'linear');
        for (let i = 1; i <= steps; i++) {
          const ts = t + dur * (i / steps);
          sfx(sc, ts, 'stomp');
          const fr = i / steps;
          fxAt(sc, ts, (fx) => dustPuff(fx, lerp(from.x, to.x, fr), lerp(from.z, to.z, fr), 3));
        }
        return t + dur;
      }
      case 'q': {
        tl.tween(t, 0.14, (p) => { a.pose.sy = 1 - 0.1 * hump(p); a.pose.wing = 0.4 * p; }, 'linear');
        t += 0.12;
        const dur = travelDur('q', d) / k;
        const H = o.height !== undefined ? o.height : 0.5;
        tl.tween(t, dur, (p, raw) => {
          pos(Ease.inOut(raw));
          a.y = H * Math.pow(Math.sin(raw * Math.PI), 0.55);
          const w = Math.min(1, raw * 6) * Math.min(1, (1 - raw) * 5);
          a.pose.wing = Math.max(w, 0.4 * (1 - raw));
          a.pose.flap = Math.sin(raw * dur * 13) * w;
          a.pose.tuck = w * 0.7;
          a.pose.lean = 0.15 * hump(raw);
        }, 'linear');
        for (let i = 0.05; i < dur; i += 0.48) sfx(sc, t + i, 'flap', { big: true });
        sfx(sc, t + dur, 'thud');
        fxAt(sc, t + dur, (fx) => dustPuff(fx, to.x, to.z, 10, true));
        tl.tween(t + dur, 0.2, (p) => { a.pose.sy = 1 - 0.08 * hump(p); }, 'linear');
        return t + dur + 0.1;
      }
      case 'k':
      default: {
        const dur = travelDur('k', d) / k;
        const steps = Math.max(2, Math.round(d * 2.2));
        tl.tween(t, dur, (p, raw) => {
          pos(p);
          a.pose.walk = raw < 1 ? 1 : 0;
          a.pose.legPhase = raw * steps * Math.PI;
          a.y = Math.abs(Math.sin(raw * steps * Math.PI)) * 0.02;
          a.pose.lean = 0.05 * Math.sin(raw * steps * Math.PI);
        }, 'inOut');
        for (let i = 1; i <= steps; i++) sfx(sc, t + dur * (i - 0.5) / steps, 'step');
        return t + dur;
      }
    }
  }

  // ------------------------------------------------------- camera moves
  function zoomIn(sc, t, dur, cx, cz) {
    sc.usesCam = true;
    sc.tl.tween(t, dur, (p) => {
      const c = sc.S.view.cam;
      c.tx = lerp(BASE_CAM.tx, cx, p); c.tz = lerp(BASE_CAM.tz, cz - 0.15, p);
      c.dist = lerp(BASE_CAM.dist, ZOOM.dist, p); c.pitch = lerp(BASE_CAM.pitch, ZOOM.pitch, p);
      c.ty = lerp(0, ZOOM.ty, p); c.offBlend = 1 - p;
    }, 'inOut');
  }
  function zoomOut(sc, t, dur, cx, cz) {
    sc.tl.tween(t, dur, (p) => {
      const c = sc.S.view.cam;
      c.tx = lerp(cx, BASE_CAM.tx, p); c.tz = lerp(cz - 0.15, BASE_CAM.tz, p);
      c.dist = lerp(ZOOM.dist, BASE_CAM.dist, p); c.pitch = lerp(ZOOM.pitch, BASE_CAM.pitch, p);
      c.ty = lerp(ZOOM.ty, 0, p); c.offBlend = p;
    }, 'inOut');
  }

  // --------------------------------------------------------- move scenes
  function buildMove(S, mv, actors) {
    const { a, rook, captured } = actors;
    const sc = new Scene(S, [a, rook, captured]);
    const from = S.view.sqCenter(mv.from), to = S.view.sqCenter(mv.to);
    let end;
    const isKnight = a.type === 'n';
    if (captured && S.settings.battles !== 'off') {
      end = buildBattle(sc, a, captured, mv, from, to);
    } else if (captured) {
      end = travel(sc, a, 0, from, to, { leap: isKnight });
      const cs = S.view.sqCenter(mv.capSq);
      const tHit = Math.max(0, end - 0.18);
      vanish(sc, captured, tHit, cs, 0.25);
      sfx(sc, tHit, 'poof');
    } else {
      end = travel(sc, a, 0, from, to, { leap: isKnight });
    }
    if (rook) {
      const rf = S.view.sqCenter(mv.rookFrom), rt = S.view.sqCenter(mv.rookTo);
      const e2 = travel(sc, rook, 0.25, rf, rt);
      end = Math.max(end, e2);
      sfx(sc, 0.05, 'fanfareSmall');
    }
    if (mv.promotion) end = promote(sc, a, end, to, mv.promotion);
    sc.tl.pad(end + 0.05);
    return sc;
  }

  function vanish(sc, d, t, at, dur) {
    const el = PAL[d.color].element;
    sc.tl.tween(t, dur, (p) => { d.pose.alpha = 1 - p; d.pose.sy = 1 - 0.3 * p; d.pose.flash = 1 - p; }, 'in');
    sc.tl.set(t + dur, () => { d.visible = false; });
    fxAt(sc, t, (fx) => crumble(fx, el, at.x, at.z, SIZE[d.type].c, 18));
  }

  function crumble(fx, element, x, z, h, n) {
    if (element === 'frost') {
      fx.burst('shard', x, h, z, n, { speed: 1.4, up: 0.8, size: 0.06, life: 1.3, color: '#e6f8ff', color2: '#7fd0ff', jitter: 0.12 });
      fx.burst('snow', x, h, z, Math.round(n * 0.7), { speed: 0.6, up: 0.6, size: 0.02, life: 1.6, color: '#ffffff', jitter: 0.15 });
      fx.burst('spark', x, h, z, 6, { speed: 0.7, size: 0.04, life: 0.6, color: '#9fe8ff' });
    } else {
      fx.burst('chunk', x, h, z, Math.round(n * 0.6), { speed: 1.2, up: 0.7, size: 0.045, life: 1.2, color: '#2a2024', color2: '#ff7a24', jitter: 0.12 });
      fx.burst('ash', x, h, z, n, { speed: 0.5, up: 0.5, size: 0.025, life: 1.8, color: '#1a1214', jitter: 0.15 });
      fx.burst('ember', x, h, z, 10, { speed: 0.6, up: 0.9, size: 0.03, life: 1.4, color: '#ff8a32', jitter: 0.15 });
      fx.burst('smoke', x, h, z, 5, { speed: 0.3, up: 0.6, size: 0.12, life: 1.4, color: 'rgba(40,30,30,0.9)', jitter: 0.1 });
    }
  }

  // ------------------------------------------------------------- battles
  function buildBattle(sc, a, d, mv, from, to) {
    const S = sc.S;
    const full = S.settings.battles === 'full';
    const dsq = S.view.sqCenter(mv.capSq);
    let s = Math.sign(from.x - dsq.x);
    if (!s) s = a.color === 'w' ? -1 : 1;
    const wA = SIZE[a.type].w, wD = SIZE[d.type].w;
    // Ranged fighters keep more distance; the fight spills into the next square.
    const extra = { p: 0.2, n: 0.3, b: 0.42, r: 0.55, q: 0.6, k: 0.25 }[a.type];
    const defSpot = { x: dsq.x - s * 0.24, z: dsq.z };
    const attSpot = { x: defSpot.x + s * (wA + wD + extra), z: dsq.z };
    const cx = (defSpot.x + attSpot.x) / 2;
    const B = { sc, a, d, s, defSpot, attSpot, dsq, full, wD, hD: SIZE[d.type].c, topD: SIZE[d.type].h };

    let t = 0;
    if (S.settings.zoom) zoomIn(sc, 0, full ? 0.7 : 0.45, cx, dsq.z);
    // Bystanders standing in the arena step aside visually (fade) for the fight.
    const x0 = Math.min(defSpot.x, attSpot.x) - 1.05, x1 = Math.max(defSpot.x, attSpot.x) + 1.05;
    const bystanders = (S.allActors ? S.allActors() : []).filter((o) => o !== a && o !== d && o.visible &&
      Math.abs(o.z - dsq.z) < 0.8 && o.x > x0 && o.x < x1);
    for (const o of bystanders) sc.add(o);
    // attacker approach
    const approach = a.type === 'n' ? { x: attSpot.x + s * 0.4, z: attSpot.z } : attSpot;
    const tArrive = travel(sc, a, full ? 0.15 : 0.05, from, approach, { leap: a.type === 'n' && Math.abs(from.x - approach.x) + Math.abs(from.z - approach.z) > 1.6 });
    // defender squares up
    const tFace = Math.max(0.1, tArrive - 0.4);
    turn(sc, d, tFace, s);
    sc.tl.tween(tFace + 0.1, 0.28, (p) => {
      d.x = lerp(dsq.x, defSpot.x, p);
      d.y = hump(p) * 0.06;
    }, 'inOut');
    t = turn(sc, a, tArrive, -s);
    t = Math.max(t, tFace + 0.4);
    if (full) t = reaction(B, t) + 0.05;
    const atk = ATTACKS[a.type](B, t);
    const defEnd = defeat(B, atk.hit, atk.kind);
    // attacker settles into the conquered square
    const tGo = Math.max(atk.end, defEnd - 0.25);
    const goFrom = atk.restAt || attSpot;
    const tEnd = travel(sc, a, tGo, goFrom, to, { speed: 1.3, height: 0.3 });
    if (S.settings.zoom) zoomOut(sc, Math.max(tGo, tEnd - 0.6), 0.65, cx, dsq.z);
    const fin = Math.max(tEnd, tGo + 0.65);
    for (const o of bystanders) {
      sc.tl.tween(0.2, 0.4, (p) => { o.pose.alpha = 1 - 0.8 * p; }, 'inOut');
      sc.tl.tween(Math.max(0.6, fin - 0.45), 0.4, (p) => { o.pose.alpha = 0.2 + 0.8 * p; }, 'inOut');
    }
    return fin;
  }

  // Defender's reaction, by defender type.
  function reaction(B, t) {
    const { sc, d } = B, tl = sc.tl;
    const dur = 0.65;
    switch (d.type) {
      case 'p':
        tl.tween(t, dur, (p) => { d.pose.bristle = hump(p); d.y = hump(Math.min(1, p * 2)) * 0.07; d.pose.arm = 0.5 * hump(p); }, 'linear');
        sfx(sc, t, 'squeak');
        break;
      case 'n':
        tl.tween(t, dur, (p) => { d.pose.head = 0.55 * hump(p); d.pose.paw = Math.max(0, Math.sin(p * Math.PI * 3)) * hump(p); }, 'linear');
        sfx(sc, t + 0.1, 'snort');
        fxAt(sc, t + 0.35, (fx) => fx.burst('smoke', d.x - B.s * -0.25, 0.42, d.z, 4, { speed: 0.3, size: 0.04, life: 0.6, color: d.color === 'w' ? 'rgba(230,245,255,0.9)' : 'rgba(255,140,60,0.8)' }));
        break;
      case 'b':
        tl.tween(t, dur, (p) => { d.pose.wing = 0.85 * hump(p); d.pose.flap = Math.sin(p * 14) * 0.4 * hump(p); d.pose.glow = hump(p); d.y = hump(p) * 0.06; }, 'linear');
        sfx(sc, t, 'hoot');
        break;
      case 'r':
        tl.tween(t, dur, (p) => { d.pose.jaw = hump(p); d.pose.stretch = hump(p); d.pose.tower = 0.6 * hump(p); }, 'linear');
        sfx(sc, t + 0.05, 'hiss');
        break;
      case 'q':
        tl.tween(t, dur, (p) => { d.pose.wing = hump(p); d.pose.flap = Math.sin(p * 10) * 0.3; d.pose.jaw = hump(p); d.pose.lean = -0.18 * hump(p); d.pose.head = -0.3 * hump(p); }, 'linear');
        sfx(sc, t + 0.05, 'screech');
        break;
      case 'k':
      default:
        tl.tween(t, dur, (p) => { d.pose.jaw = hump(p); d.pose.arm = -1.3 * hump(p); d.pose.lean = -0.08 * hump(p); }, 'linear');
        sfx(sc, t + 0.05, 'roar');
        shake(sc, t + 0.2, 0.05);
        break;
    }
    return t + dur;
  }

  // Attacks by attacker type. Each returns {hit, end, kind, restAt}.
  const ATTACKS = {
    // Hedgehog: roll-bash, then a leaping spear thrust.
    p(B, t) {
      const { sc, a, d, s, attSpot, defSpot, wD, hD } = B, tl = sc.tl;
      const contact = defSpot.x + s * (wD + 0.16);
      tl.tween(t, 0.18, (p) => { a.pose.curl = p; }, 'out');
      sfx(sc, t, 'squeak');
      t += 0.18;
      tl.tween(t, 0.26, (p) => { a.x = lerp(attSpot.x, contact, p); a.pose.curl = 1; a.pose.spin = -p * 7; }, 'in');
      const bump = t + 0.26;
      sfx(sc, bump, 'bonk');
      fxAt(sc, bump, (fx) => fx.burst('spark', contact - s * 0.12, 0.18, d.z, 7, { speed: 1, size: 0.035, life: 0.4, color: '#ffe08a' }));
      tl.tween(bump, 0.3, (p) => { d.pose.lean = -0.25 * hump(p); d.pose.flash = 1 - p; }, 'out');
      tl.tween(bump, 0.3, (p) => { a.x = lerp(contact, attSpot.x + s * 0.06, p); a.y = hump(p) * 0.2; a.pose.curl = 1; a.pose.spin = -7 + p * 4; }, 'out');
      t = bump + 0.3;
      tl.tween(t, 0.16, (p) => { a.pose.curl = 1 - p; a.pose.spin = -3 * (1 - p); }, 'out');
      tl.tween(t + 0.08, 0.34, (p, raw) => {
        a.x = lerp(attSpot.x + s * 0.06, contact + s * 0.02, p);
        a.y = hump(raw) * (0.18 + hD * 0.4);
        a.pose.arm = 1.25 * Math.min(1, raw * 2);
        a.pose.lean = 0.2 * hump(raw);
      }, 'inOut');
      const hit = t + 0.38;
      tl.tween(hit - 0.08, 0.3, (p) => { a.pose.thrust = hump(p); a.pose.arm = 1.25 * (1 - Math.max(0, p - 0.6) / 0.4); }, 'linear');
      sfx(sc, hit, 'stab');
      tl.tween(hit + 0.25, 0.32, (p) => { a.x = lerp(contact + s * 0.02, attSpot.x, p); a.y = hump(p) * 0.06; a.pose.walk = p < 1 ? 1 : 0; a.pose.legPhase = p * 8; }, 'inOut');
      return { hit, end: hit + 0.6, kind: 'pierce' };
    },
    // Stag: paw the ground, charge, and toss with the antlers.
    n(B, t) {
      const { sc, a, d, s, attSpot, defSpot, wD } = B, tl = sc.tl;
      const runway = attSpot.x + s * 0.4;
      const contact = defSpot.x + s * (wD + 0.2);
      tl.tween(t, 0.5, (p) => { a.pose.paw = Math.max(0, Math.sin(p * Math.PI * 4)); a.pose.head = 0.55 * Math.min(1, p * 2); }, 'linear');
      sfx(sc, t + 0.1, 'snort');
      sfx(sc, t + 0.15, 'scrape'); sfx(sc, t + 0.4, 'scrape');
      fxAt(sc, t + 0.2, (fx) => dustPuff(fx, runway - s * 0.2, d.z, 4));
      t += 0.5;
      tl.tween(t, 0.28, (p, raw) => { a.x = lerp(runway, contact, p); a.pose.walk = 1; a.pose.legPhase = raw * 9; a.pose.head = 0.6; a.pose.lean = 0.06; }, 'in');
      sfx(sc, t, 'gallop'); sfx(sc, t + 0.14, 'gallop');
      const hit = t + 0.28;
      tl.tween(hit, 0.26, (p) => { a.pose.head = lerp(0.6, -0.55, p); a.pose.rear = 0.28 * hump(p); a.pose.walk = 0; a.x = contact - s * 0.05 * hump(p); }, 'out');
      sfx(sc, hit, 'clang');
      shake(sc, hit, 0.06);
      tl.tween(hit + 0.4, 0.38, (p) => { a.x = lerp(contact, attSpot.x, p); a.pose.head = -0.55 * (1 - p); a.pose.walk = p < 1 ? 0.6 : 0; a.pose.legPhase = -p * 6; }, 'inOut');
      return { hit, end: hit + 0.78, kind: 'toss' };
    },
    // Owl: talon swoop, then a rune and a pillar of light.
    b(B, t) {
      const { sc, a, d, s, attSpot, defSpot, topD } = B, tl = sc.tl;
      const H = topD + 0.35;
      tl.tween(t, 0.3, (p) => { a.y = H * p; a.pose.wing = p; a.pose.flap = Math.sin(p * 12); a.pose.talon = p; }, 'out');
      sfx(sc, t, 'flap');
      t += 0.3;
      const far = defSpot.x - s * 0.55;
      tl.tween(t, 0.42, (p, raw) => {
        a.x = lerp(attSpot.x, far, p);
        a.y = H - Math.sin(raw * Math.PI) * (H - topD * 0.75);
        a.pose.wing = 1; a.pose.flap = 0.35; a.pose.talon = 1; a.pose.lean = 0.25;
      }, 'inOut');
      sfx(sc, t, 'whoosh');
      const swipe = t + 0.21;
      sfx(sc, swipe, 'scratch');
      fxAt(sc, swipe, (fx) => fx.burst('spark', defSpot.x, topD * 0.8, d.z, 8, { speed: 0.9, size: 0.035, life: 0.4, color: PAL[a.color].accent }));
      tl.tween(swipe, 0.3, (p) => { d.pose.lean = -0.22 * hump(p); d.pose.flash = 1 - p; }, 'out');
      t += 0.42;
      t = turn(sc, a, t, s);
      const hover = { x: defSpot.x - s * 0.08 };
      tl.tween(t, 0.4, (p, raw) => { a.x = lerp(far, hover.x - s * 0.25, p); a.y = H + 0.1 * p; a.pose.wing = 1; a.pose.flap = Math.sin(raw * 16); a.pose.talon = 1 - p; }, 'inOut');
      t += 0.4;
      // cast
      tl.tween(t, 0.75, (p, raw) => { a.x = hover.x - s * 0.25; a.y = H + 0.1 + Math.sin(raw * 12) * 0.02; a.pose.wing = 1; a.pose.flap = Math.sin(raw * 26) * 0.8; a.pose.glow = p; }, 'linear');
      fxAt(sc, t, (fx) => fx.decal('rune', defSpot.x, d.z, { life: 1.9, r1: 0.55, color: PAL[a.color].accent }));
      sfx(sc, t, 'magic');
      const hit = t + 0.75;
      fxAt(sc, hit, (fx) => {
        fx.spawn('beam', defSpot.x, 0, d.z, { life: 0.9, size: 0.32, color: PAL[a.color].accent });
        fx.burst('mote', defSpot.x, 0.2, d.z, 24, { speed: 0.8, up: 1.2, size: 0.035, life: 1.2, color: PAL[a.color].glow, jitter: 0.25 });
      });
      sfx(sc, hit, 'zap');
      shake(sc, hit, 0.04);
      // return and land
      const back = hit + 0.25;
      t = turn(sc, a, back, -s);
      tl.tween(t, 0.45, (p, raw) => { a.x = lerp(hover.x - s * 0.25, attSpot.x, p); a.y = lerp(H + 0.1, 0, Ease.in(raw)); a.pose.wing = 1 - Math.max(0, raw - 0.6) / 0.4; a.pose.flap = Math.sin(raw * 12) * (1 - raw); a.pose.glow = 1 - p; }, 'inOut');
      return { hit, end: t + 0.45, kind: 'arcane' };
    },
    // Tortoise: brace, and the tower lobs a boulder onto the foe.
    r(B, t) {
      const { sc, a, d, s, attSpot, defSpot, topD } = B, tl = sc.tl;
      const fire = a.color === 'b';
      const boulder = sc.prop({ kind: 'boulder', x: 0, y: 0, z: d.z, r: 0.13, rot: 0, color: fire ? '#3a2a26' : '#d8f1ff', glow: fire ? '#ff7a24' : '#9fe8ff' });
      tl.tween(t, 0.45, (p) => { a.pose.curl = 0.55 * p; a.pose.tower = p; a.pose.sy = 1 - 0.06 * p; }, 'inOut');
      sfx(sc, t, 'creak');
      t += 0.5;
      const sx = attSpot.x - s * 0.02, sy = 0.72;
      const ex = defSpot.x, ey = topD * 0.55;
      const fly = 0.62;
      tl.tween(t, 0.25, (p) => { a.pose.towerKick = -hump(p); a.pose.sy = 0.94 + 0.06 * p; a.pose.tower = 1 - p * 0.6; }, 'linear');
      sfx(sc, t, 'launch');
      fxAt(sc, t, (fx) => fx.burst('smoke', sx, sy + 0.1, d.z, 6, { speed: 0.4, up: 0.8, size: 0.08, life: 0.8, color: fire ? 'rgba(60,40,40,0.9)' : 'rgba(230,240,255,0.9)' }));
      tl.tween(t, fly, (p, raw) => {
        boulder.visible = raw < 1;
        boulder.x = lerp(sx, ex, raw);
        boulder.y = lerp(sy, ey, raw) + Math.sin(raw * Math.PI) * 1.25;
        boulder.rot = raw * 8;
      }, 'linear');
      const hit = t + fly;
      sfx(sc, hit, 'crash');
      shake(sc, hit, 0.12);
      fxAt(sc, hit, (fx) => {
        fx.decal('ring', ex, d.z, { life: 0.6, r0: 0.1, r1: 0.9, color: fire ? 'rgba(255,140,60,0.9)' : 'rgba(200,240,255,0.95)', w: 0.06 });
        if (fire) {
          fx.burst('chunk', ex, ey, d.z, 14, { speed: 1.6, up: 0.9, size: 0.05, life: 1.2, color: '#3a2a26', color2: '#ff7a24' });
          fx.burst('ember', ex, ey, d.z, 14, { speed: 1, size: 0.03, life: 1.2, color: '#ffa040' });
        } else {
          fx.burst('shard', ex, ey, d.z, 18, { speed: 1.6, up: 0.9, size: 0.06, life: 1.2, color: '#e6f8ff', color2: '#7fd0ff' });
        }
        dustPuff(fx, ex, d.z, 10, true);
      });
      tl.tween(hit + 0.2, 0.4, (p) => { a.pose.curl = 0.55 * (1 - p); a.pose.tower = 0.4 * (1 - p); }, 'inOut');
      void attSpot;
      return { hit, end: hit + 0.6, kind: 'crush' };
    },
    // Wyvern: rises and breathes frost (Frost Court) or fire (Ember Court).
    q(B, t) {
      const { sc, a, d, s, attSpot, defSpot, hD } = B, tl = sc.tl;
      const fire = a.color === 'b';
      const H = 0.32;
      tl.tween(t, 0.42, (p, raw) => { a.y = H * p; a.pose.wing = p; a.pose.flap = Math.sin(raw * 11); a.pose.tuck = p * 0.5; }, 'out');
      sfx(sc, t, 'flap', { big: true });
      fxAt(sc, t + 0.1, (fx) => dustPuff(fx, attSpot.x, d.z, 8, true));
      t += 0.42;
      const total = 1.55;
      tl.tween(t, total, (p, raw) => {
        const lt = raw * total;
        a.y = H + Math.sin(lt * 7) * 0.03;
        a.pose.wing = 1; a.pose.tuck = 0.5;
        a.pose.flap = Math.sin(lt * 11);
        const inh = clamp(lt / 0.45, 0, 1), exh = clamp((lt - 0.45) / 0.15, 0, 1), rel = clamp((lt - 1.25) / 0.3, 0, 1);
        a.pose.head = lerp(lerp(0, -0.45, inh), 0.55, exh) * (1 - rel);
        a.pose.jaw = exh * (1 - rel);
        a.pose.glow = inh * (1 - exh * 0.6) * (1 - rel);
      }, 'linear');
      sfx(sc, t, 'inhale');
      const b0 = t + 0.45;
      sfx(sc, b0, fire ? 'fire' : 'frost');
      // breath stream (deterministic times; random spread)
      const mouthX = () => a.x - s * 0.34, mouthY = () => a.y + 0.82;
      for (let i = 0; i < 30; i++) {
        const tt = b0 + i * 0.027;
        fxAt(sc, tt, (fx) => {
          const mx = mouthX(), my = mouthY();
          const tx = defSpot.x + rnd(-0.1, 0.1), ty = hD + rnd(-0.15, 0.2);
          const dur = 0.42;
          for (let j = 0; j < 2; j++) {
            fx.spawn(fire ? 'flame' : 'frost', mx, my, d.z, {
              vx: (tx - mx) / dur + rnd(-0.2, 0.2), vy: (ty - my) / dur + rnd(-0.2, 0.2), vz: rnd(-0.2, 0.2),
              life: 0.55, size: rnd(0.05, 0.08), g: 0, drag: 0.6,
            });
          }
        });
      }
      const hit = b0 + 0.3;
      tl.tween(t + total, 0.4, (p) => { a.y = H * (1 - p); a.pose.wing = 1 - p; a.pose.tuck = 0.5 * (1 - p); a.pose.flap = Math.sin(p * 8) * (1 - p); }, 'inOut');
      sfx(sc, t + total + 0.38, 'thud', { soft: true });
      return { hit, end: t + total + 0.4, kind: fire ? 'burn' : 'freeze' };
    },
    // Bear: wind up the scepter and smash.
    k(B, t) {
      const { sc, a, d, s, attSpot, defSpot, wD } = B, tl = sc.tl;
      const contact = defSpot.x + s * (wD + 0.2);
      tl.tween(t, 0.32, (p, raw) => { a.x = lerp(attSpot.x, contact, p); a.pose.walk = raw < 1 ? 1 : 0; a.pose.legPhase = raw * 6; }, 'inOut');
      sfx(sc, t + 0.1, 'step');
      t += 0.32;
      tl.tween(t, 0.42, (p) => { a.pose.arm = -2.5 * p; a.pose.lean = -0.1 * p; a.pose.jaw = 0.7 * p; a.pose.glow = p; }, 'out');
      sfx(sc, t, 'roar');
      t += 0.42;
      tl.tween(t, 0.2, (p) => { a.pose.arm = lerp(-2.5, 0.75, p); a.pose.lean = lerp(-0.1, 0.18, p); a.y = hump(p) * 0.1; a.pose.jaw = 0.7; }, 'in');
      const hit = t + 0.2;
      sfx(sc, hit, 'smash');
      shake(sc, hit, 0.16);
      fxAt(sc, hit, (fx) => {
        const fire = a.color === 'b';
        fx.decal('ring', defSpot.x, d.z, { life: 0.5, r0: 0.1, r1: 1.1, color: fire ? 'rgba(255,150,60,0.95)' : 'rgba(170,235,255,0.95)', w: 0.07 });
        fx.burst('spark', defSpot.x, B.hD, d.z, 16, { speed: 1.6, size: 0.04, life: 0.5, color: fire ? '#ffb050' : '#bff3ff' });
        dustPuff(fx, defSpot.x, d.z, 10, true);
      });
      tl.tween(hit + 0.18, 0.45, (p) => { a.pose.arm = 0.75 * (1 - p); a.pose.lean = 0.18 * (1 - p); a.pose.jaw = 0.7 * (1 - p); a.pose.glow = 1 - p; a.x = lerp(contact, attSpot.x, p); a.pose.walk = p < 1 ? 0.5 : 0; a.pose.legPhase = -p * 5; }, 'inOut');
      return { hit, end: hit + 0.63, kind: 'smash' };
    },
  };

  // Defeat: blow kind x defender type. Returns time when the defender is gone.
  function defeat(B, h, kind) {
    const { sc, a, d, s, defSpot, hD } = B, tl = sc.tl;
    const away = -s;
    const el = PAL[d.color].element;
    const dc = PAL[d.color];
    tl.tween(h, 0.3, (p) => { d.pose.flash = 1 - p; }, 'linear');
    sfx(sc, h + 0.02, 'hurt', { type: d.type });

    // --- defender flourish (by type)
    switch (d.type) {
      case 'p':
        tl.tween(h, 0.14, (p) => { d.pose.curl = p; }, 'out');
        break;
      case 'n':
        if (kind !== 'toss' && kind !== 'smash') tl.tween(h + 0.12, 0.35, (p) => { d.pose.kneel = p; d.pose.head = 0.5 * p; }, 'inOut');
        else tl.tween(h, 0.6, (p, raw) => { d.pose.walk = 1 - raw; d.pose.legPhase = raw * 20; d.pose.tuck = hump(raw) * 0.6; }, 'linear');
        fxAt(sc, h, (fx) => fx.burst(el === 'frost' ? 'shard' : 'chunk', defSpot.x + away * 0.05, 0.72, d.z, 3, { speed: 0.9, up: 1, size: 0.04, life: 1.1, color: dc.horn, color2: dc.accent }));
        break;
      case 'b':
        fxAt(sc, h, (fx) => fx.burst('feather', defSpot.x, hD, d.z, 14, { speed: 1.1, up: 0.9, size: 0.05, life: 1.7, color: dc.body, color2: dc.shade, jitter: 0.08 }));
        tl.tween(h, 0.55, (p, raw) => { d.pose.wing = hump(raw); d.pose.flap = Math.sin(raw * 30) * 0.8; d.pose.blink = 1; }, 'linear');
        break;
      case 'r':
        tl.tween(h, 0.12, (p) => { d.pose.curl = p; d.pose.flagOff = 1; }, 'out');
        tl.tween(h + 0.12, 0.25, (p) => { d.pose.curl = 1; d.pose.flagOff = 1; d.pose.crack = kind === 'arcane' || kind === 'freeze' || kind === 'burn' ? 0 : p; }, 'out');
        fxAt(sc, h, (fx) => fx.spawn('flag', defSpot.x - 0.02, 0.72, d.z, { vx: away * 0.9, vy: 1.2, life: 1.6, size: 0.1, pal: dc, vr: away * 4, bounce: 0.2 }));
        break;
      case 'q':
        tl.tween(h, 0.7, (p, raw) => { d.pose.wing = 1 - raw * 0.6; d.pose.jaw = hump(raw); d.pose.tail = hump(raw); d.pose.head = -0.25 * hump(raw); }, 'linear');
        sfx(sc, h + 0.05, 'screech', { pain: true });
        break;
      case 'k':
      default:
        tl.set(h, () => { d.pose.crownOff = 1; });
        tl.tween(h, 1.0, (p, raw) => { d.pose.crownOff = 1; d.pose.daze = raw > 0.15 ? 1 : 0; d.pose.jaw = 0.4 * hump(raw); }, 'linear');
        fxAt(sc, h, (fx) => {
          fx.spawn('crown', defSpot.x, 0.92, d.z, { vx: away * 0.8, vy: 2.0, vz: -0.2, life: 2.2, size: 0.1, pal: dc, vr: away * 7, bounce: 0.45 });
          for (let i = 0; i < 4; i++) fx.spawn('star', defSpot.x + Math.cos(i * 1.6) * 0.12, 1.05, d.z, { vx: Math.cos(i * 1.6 + 1) * 0.25, vy: 0.05, life: 1.0, size: 0.04, color: '#ffe680', vr: 3 });
        });
        sfx(sc, h + 0.25, 'clink');
        break;
    }

    // --- the blow (by kind)
    const vanishAt = (t, n) => {
      tl.set(t, () => { d.visible = false; });
      fxAt(sc, t, (fx) => crumble(fx, el, d.x, d.z, Math.max(0.12, d.y + hD * 0.6), n || 22));
      sfx(sc, t, el === 'frost' ? 'shatter' : 'crumble');
      return t;
    };
    switch (kind) {
      case 'pierce': {
        tl.tween(h, 0.3, (p) => { d.x = defSpot.x + away * 0.1 * p; d.pose.lean = -0.25 * p; }, 'out');
        tl.tween(h + 0.3, 0.22, (p) => { d.pose.lean = -0.25 + Math.sin(p * Math.PI * 2) * 0.08; d.x = defSpot.x + away * 0.1; }, 'linear');
        const topple = d.type === 'p' || d.type === 'r' ? 0.9 : 1.45;
        tl.tween(h + 0.52, 0.38, (p) => { d.x = defSpot.x + away * 0.1; d.pose.lean = lerp(-0.25, -topple, p); }, 'in');
        sfx(sc, h + 0.9, 'thud', { soft: true });
        fxAt(sc, h + 0.9, (fx) => dustPuff(fx, defSpot.x + away * 0.35, d.z, 6));
        tl.tween(h + 0.9, 0.12, (p) => { d.pose.lean = -topple + 0.08 * hump(p); }, 'linear');
        tl.tween(h + 1.05, 0.3, (p) => { d.pose.alpha = 1 - p * 0.5; d.pose.tint = p * 0.5; d.pose.tintColor = el === 'frost' ? '#dff6ff' : '#120c0e'; }, 'linear');
        return vanishAt(h + 1.35, 18);
      }
      case 'toss': {
        const L = 0.95 + (d.type === 'p' ? 0.3 : 0);
        const up = d.type === 'r' || d.type === 'k' || d.type === 'q' ? 0.85 : 1.15;
        tl.tween(h, 0.75, (p, raw) => {
          d.x = defSpot.x + away * L * raw;
          d.y = Math.max(0, Math.sin(raw * Math.PI) * up - (raw > 0.5 ? 0 : 0));
          d.pose.rot = away * -raw * TAU * 1.25;
        }, 'linear');
        sfx(sc, h + 0.05, 'whoosh');
        const land = h + 0.75;
        sfx(sc, land, 'thud');
        shake(sc, land, 0.05);
        fxAt(sc, land, (fx) => dustPuff(fx, defSpot.x + away * L, d.z, 9, true));
        tl.tween(land, 0.25, (p) => { d.x = defSpot.x + away * (L + 0.12 * p); d.y = hump(p) * 0.12; d.pose.rot = away * -(TAU * 1.25 + p * 1.2); }, 'out');
        tl.tween(land + 0.25, 0.25, (p) => { d.x = defSpot.x + away * (L + 0.12); d.pose.rot = away * -(TAU * 1.25 + 1.2); d.pose.sy = 1 - 0.15 * p; }, 'linear');
        return vanishAt(land + 0.5, 20);
      }
      case 'arcane': {
        const gc = PAL[a.color].glow;
        tl.tween(h, 0.7, (p, raw) => { d.y = 0.35 * p; d.pose.tint = 0.85 * p; d.pose.tintColor = gc; d.pose.rot = Math.sin(raw * 14) * 0.12 * p; }, 'out');
        tl.tween(h + 0.7, 0.4, (p) => { d.y = 0.35 + 0.1 * p; d.pose.tint = 0.85; d.pose.tintColor = gc; d.pose.sx = 1 - p; d.pose.sy = 1 + 0.5 * p - p * 1.5; d.pose.alpha = 1 - p * 0.3; }, 'in');
        const t2 = h + 1.1;
        tl.set(t2, () => { d.visible = false; });
        fxAt(sc, t2, (fx) => {
          fx.burst('mote', defSpot.x, 0.6, d.z, 30, { speed: 1.2, up: 0.8, size: 0.04, life: 1.3, color: gc, jitter: 0.1 });
          fx.decal('glow', defSpot.x, d.z, { life: 0.8, r0: 0.3, r1: 0.9, color: gc });
        });
        sfx(sc, t2, 'chime');
        return t2;
      }
      case 'crush': {
        tl.tween(h, 0.1, (p) => { d.pose.sy = lerp(1, 0.2, p); d.pose.sx = lerp(1, 1.55, p); }, 'out');
        tl.tween(h + 0.1, 0.25, (p) => { d.pose.sy = 0.2 + 0.08 * hump(p); d.pose.sx = 1.55 - 0.05 * hump(p); }, 'linear');
        tl.tween(h + 0.35, 0.5, (p) => { d.pose.sy = 0.2; d.pose.sx = 1.55; d.pose.alpha = 1 - p * 0.6; }, 'linear');
        return vanishAt(h + 0.85, 14);
      }
      case 'freeze': {
        tl.tween(h, 0.55, (p) => { d.pose.tint = 0.8 * p; d.pose.tintColor = '#c4f1ff'; d.pose.ice = p; }, 'out');
        tl.tween(h + 0.55, 0.45, (p, raw) => { d.pose.tint = 0.8; d.pose.tintColor = '#c4f1ff'; d.pose.ice = 1; d.x = defSpot.x + Math.sin(raw * 60) * 0.01 * raw; }, 'linear');
        sfx(sc, h + 0.6, 'creak', { high: true });
        const t2 = h + 1.0;
        tl.set(t2, () => { d.visible = false; });
        fxAt(sc, t2, (fx) => {
          fx.burst('shard', defSpot.x, hD, d.z, 34, { speed: 1.9, up: 0.9, size: 0.065, life: 1.4, color: '#e6f8ff', color2: '#7fd0ff', jitter: 0.15 });
          fx.burst('frost', defSpot.x, hD, d.z, 10, { speed: 0.6, size: 0.1, life: 0.7 });
          fx.burst('snow', defSpot.x, hD, d.z, 20, { speed: 0.7, up: 0.7, size: 0.02, life: 1.8, color: '#ffffff', jitter: 0.2 });
        });
        sfx(sc, t2, 'shatter');
        shake(sc, t2, 0.05);
        return t2;
      }
      case 'burn': {
        tl.tween(h, 0.7, (p) => { d.pose.tint = 0.9 * p; d.pose.tintColor = '#150d0b'; d.pose.flash = (1 - p) * 0.5; }, 'out');
        for (let i = 0; i < 10; i++) fxAt(sc, h + i * 0.07, (fx) => fx.burst('flame', defSpot.x, hD * rnd(0.4, 1.4), d.z, 2, { speed: 0.4, up: 1.4, size: 0.06, life: 0.6, jitter: 0.15 }));
        fxAt(sc, h + 0.3, (fx) => fx.decal('scorch', defSpot.x, d.z, { life: 2.5, r0: 0.5, r1: 0.5, color: 'rgba(20,10,8,0.8)' }));
        tl.tween(h + 0.7, 0.5, (p) => { d.pose.tint = 0.9; d.pose.tintColor = '#150d0b'; d.pose.sy = 1 - 0.75 * p; d.pose.sx = 1 + 0.15 * p; d.pose.alpha = 1 - p; }, 'in');
        fxAt(sc, h + 0.75, (fx) => {
          fx.burst('ash', defSpot.x, hD, d.z, 30, { speed: 0.6, up: 0.6, size: 0.03, life: 2, color: '#120b0a', jitter: 0.2 });
          fx.burst('ember', defSpot.x, hD, d.z, 14, { speed: 0.6, up: 1, size: 0.03, life: 1.5, color: '#ff8a32', jitter: 0.2 });
          fx.burst('smoke', defSpot.x, hD, d.z, 6, { speed: 0.3, up: 0.8, size: 0.14, life: 1.6, color: 'rgba(30,24,24,0.9)' });
        });
        sfx(sc, h + 0.75, 'crumble');
        tl.set(h + 1.2, () => { d.visible = false; });
        return h + 1.2;
      }
      case 'smash':
      default: {
        tl.tween(h, 0.1, (p) => { d.pose.sy = 1 - 0.3 * p; d.pose.sx = 1 + 0.2 * p; }, 'out');
        tl.tween(h + 0.1, 0.8, (p, raw) => {
          d.pose.sy = 1; d.pose.sx = 1;
          d.x = defSpot.x + away * 3.2 * Ease.out(raw);
          d.y = Math.sin(raw * Math.PI * 0.8) * 1.3;
          d.pose.rot = away * -raw * TAU * 2.2;
          d.pose.alpha = raw > 0.75 ? 1 - (raw - 0.75) / 0.25 : 1;
        }, 'linear');
        sfx(sc, h + 0.1, 'whoosh');
        fxAt(sc, h + 0.85, (fx) => fx.burst('star', defSpot.x + away * 3, 1.2, d.z, 6, { speed: 0.6, size: 0.07, life: 0.7, color: '#fff4a0' }));
        sfx(sc, h + 0.85, 'twinkle');
        tl.set(h + 0.9, () => { d.visible = false; });
        return h + 0.9;
      }
    }
  }

  // ------------------------------------------------------------ promotion
  function promote(sc, a, t, at, newType) {
    const tl = sc.tl;
    const col = PAL[a.color];
    tl.tween(t, 0.55, (p, raw) => { a.pose.glow = p; a.pose.tint = 0.85 * p; a.pose.tintColor = col.glow; a.y = 0.2 * Ease.out(raw); a.pose.rot = raw * TAU * 1.5; }, 'in');
    sfx(sc, t, 'magic');
    fxAt(sc, t, (fx) => fx.decal('rune', at.x, at.z, { life: 1.4, r1: 0.5, color: col.accent }));
    const mid = t + 0.55;
    tl.set(mid, () => { a.type = newType; a.piece = a.color === 'w' ? newType.toUpperCase() : newType; });
    fxAt(sc, mid, (fx) => {
      fx.burst('spark', at.x, 0.4, at.z, 26, { speed: 1.5, size: 0.04, life: 0.8, color: col.glow });
      fx.decal('ring', at.x, at.z, { life: 0.6, r0: 0.1, r1: 1, color: col.accent, w: 0.05 });
    });
    sfx(sc, mid, 'chime');
    tl.tween(mid, 0.5, (p) => { a.type = newType; a.pose.tint = 0.85 * (1 - p); a.pose.tintColor = col.glow; a.y = 0.2 * (1 - Ease.inOut(p)); a.pose.sy = 1 + 0.12 * hump(p); }, 'out');
    return mid + 0.5;
  }

  // --------------------------------------------------- small extra scenes
  // King notices check.
  function buildCheck(S, king) {
    const sc = new Scene(S, [king]);
    sc.tl.tween(0, 0.5, (p) => { king.y = hump(p) * 0.08; king.pose.arm = -0.9 * hump(p); king.pose.jaw = hump(p); king.pose.lean = -0.08 * hump(p); }, 'out');
    sfx(sc, 0, 'alarm');
    return sc;
  }

  // Checkmate: the losing sovereign topples; the winners cheer.
  function buildMate(S, king, winners) {
    const sc = new Scene(S, [king].concat(winners));
    const tl = sc.tl;
    const kc = S.view.sqCenter(king.sq);
    tl.tween(0, 0.6, (p, raw) => { king.pose.jaw = hump(raw); king.pose.arm = -1 * hump(raw); king.pose.lean = Math.sin(raw * 18) * 0.05; }, 'linear');
    sfx(sc, 0, 'roar', { sad: true });
    tl.set(0.6, () => { king.pose.crownOff = 1; });
    tl.tween(0.6, 0.6, (p) => { king.pose.crownOff = 1; king.pose.daze = 1; king.pose.lean = -1.45 * p; }, 'in');
    fxAt(sc, 0.6, (fx) => fx.spawn('crown', kc.x, 0.95, kc.z, { vx: 0.5 * king.facing, vy: 1.8, life: 3, size: 0.1, pal: PAL[king.color], vr: 6, bounce: 0.45 }));
    sfx(sc, 1.2, 'thud');
    shake(sc, 1.2, 0.08);
    fxAt(sc, 1.2, (fx) => dustPuff(fx, kc.x - 0.3 * king.facing, kc.z, 10, true));
    tl.tween(1.2, 0.6, (p) => { king.pose.crownOff = 1; king.pose.daze = 1; king.pose.lean = -1.45; }, 'linear');
    winners.forEach((w, i) => {
      const t0 = 1.3 + (i % 8) * 0.06;
      tl.tween(t0, 0.9, (p, raw) => { w.y = Math.abs(Math.sin(raw * Math.PI * 3)) * 0.18 * (1 - raw * 0.3); w.pose.jaw = hump(raw); w.pose.wing = w.type === 'b' || w.type === 'q' ? hump(raw) : 0; w.pose.arm = w.type === 'k' ? -1.8 * hump(raw) : w.type === 'p' ? 0.6 * hump(raw) : 0; }, 'linear');
    });
    sfx(sc, 1.4, 'fanfare');
    tl.pad(2.4);
    return sc;
  }

  // Map a played move record onto the actors and build its scene.
  // Returns { sc, finish } or null if no actor stands on the from-square.
  // finish() moves the actors to their new squares and returns the list
  // without the captured one.
  function sceneForMove(S, rec, actors) {
    const F = EF.ChessUtil.FLAG;
    const at = (sq) => actors.find((x) => x.sq === sq) || null;
    const a = at(rec.from);
    if (!a) return null;
    let capSq = -1;
    if (rec.flags & F.EP) capSq = rec.to + (rec.color === 'w' ? -8 : 8);
    else if (rec.captured) capSq = rec.to;
    const captured = capSq >= 0 ? at(capSq) : null;
    let rookFrom = -1, rookTo = -1;
    if (rec.flags & F.CASTLE_K) { rookFrom = rec.to + 1; rookTo = rec.to - 1; }
    else if (rec.flags & F.CASTLE_Q) { rookFrom = rec.to - 2; rookTo = rec.to + 1; }
    const rook = rookFrom >= 0 ? at(rookFrom) : null;
    const mv = { from: rec.from, to: rec.to, capSq, rookFrom, rookTo, promotion: rec.promotion };
    const sc = buildMove(S, mv, { a, rook, captured });
    const finish = () => {
      a.sq = rec.to;
      if (rec.promotion) { a.type = rec.promotion; a.piece = a.color === 'w' ? rec.promotion.toUpperCase() : rec.promotion; }
      if (rook) rook.sq = rookTo;
      return captured ? actors.filter((x) => x !== captured) : actors;
    };
    return { sc, finish, actor: a, captured, rook };
  }

  EF.Scenes = { sceneForMove, buildMove, buildCheck, buildMate, BASE_CAM, travel, Scene, ATTACKS, defeat };
})();
