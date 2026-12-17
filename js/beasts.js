/*
 * The Court of Beasts: vector drawings of the six piece types, posable for
 * animation. Every beast is drawn in its own units (1 = one board square),
 * standing on (0,0), facing +x, with up being -y.
 *
 *   Pawn   = Hedgehog Squire     Knight = Stag Runner
 *   Bishop = Owl Oracle          Rook   = Tower Tortoise
 *   Queen  = Wyvern Matriarch    King   = Bear Sovereign
 */
(function () {
  'use strict';
  const G = typeof globalThis !== 'undefined' ? globalThis : self;
  const EF = G.EF || (G.EF = {});
  const TAU = Math.PI * 2;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const PAL = {
    w: {
      court: 'Frost Court', element: 'frost',
      body: '#eef5fb', body2: '#c9dbeb', shade: '#93adc8', dark: '#5f7896', line: '#1f2f48',
      belly: '#ffffff', accent: '#4fcaff', glow: '#c8f6ff', eye: '#1d78c8',
      metal: '#e4edf6', metal2: '#93a9c2', cloth: '#2d64b8', cloth2: '#183e7e', trim: '#ffffff',
      horn: '#d9f4ff', membrane: 'rgba(150,215,255,0.78)', membrane2: 'rgba(95,160,220,0.8)',
      gem: '#7fe3ff', crown: '#e9f3ff', crown2: '#9bb6d3', rim: 'rgba(150,225,255,0.55)',
      spike: '#f4fbff', spike2: '#8fc9ee',
    },
    b: {
      court: 'Ember Court', element: 'fire',
      body: '#4d4148', body2: '#3a3036', shade: '#241c21', dark: '#150f13', line: '#090507',
      belly: '#6f5d63', accent: '#ff7a24', glow: '#ffc45c', eye: '#ffa030',
      metal: '#c99550', metal2: '#7a5226', cloth: '#b8291d', cloth2: '#6a120c', trim: '#2b1e1b',
      horn: '#2c2327', membrane: 'rgba(150,30,22,0.9)', membrane2: 'rgba(90,16,12,0.92)',
      gem: '#ff4a2a', crown: '#f0c060', crown2: '#a8742a', rim: 'rgba(255,130,50,0.6)',
      spike: '#2a2024', spike2: '#ff8a32',
    },
  };

  const NAMES = {
    p: { beast: 'Hedgehog Squire', piece: 'Pawn' },
    n: { beast: 'Stag Runner', piece: 'Knight' },
    b: { beast: 'Owl Oracle', piece: 'Bishop' },
    r: { beast: 'Tower Tortoise', piece: 'Rook' },
    q: { beast: 'Wyvern Matriarch', piece: 'Queen' },
    k: { beast: 'Bear Sovereign', piece: 'King' },
  };
  // Height (top), body centre height and half-width, in squares.
  const SIZE = {
    p: { h: 0.44, c: 0.2, w: 0.22 },
    n: { h: 0.78, c: 0.42, w: 0.27 },
    b: { h: 0.62, c: 0.3, w: 0.19 },
    r: { h: 0.78, c: 0.28, w: 0.33 },
    q: { h: 0.98, c: 0.52, w: 0.24 },
    k: { h: 0.98, c: 0.46, w: 0.24 },
  };

  function defaultPose() {
    return {
      walk: 0, legPhase: 0, lean: 0, rot: 0, sx: 1, sy: 1,
      head: 0, jaw: 0, arm: 0, thrust: 0, wing: 0, flap: 0, curl: 0, spin: 0, tuck: 0,
      rear: 0, kneel: 0, paw: 0, bristle: 0, talon: 0, glow: 0, blink: 0, tower: 0,
      towerKick: 0, crack: 0, crownOff: 0, flagOff: 0, daze: 0, flash: 0, tint: 0,
      tintColor: null, alpha: 1, ice: 0, breath: 1, tail: 0, stretch: 0, look: 0,
    };
  }

  // ---------- drawing helpers ----------
  function ell(ctx, x, y, rx, ry, rot) {
    ctx.beginPath(); ctx.ellipse(x, y, Math.max(1e-4, rx), Math.max(1e-4, ry), rot || 0, 0, TAU);
  }
  function fs(ctx, fill, stroke, lw) {
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 0.016; ctx.stroke(); }
  }
  function poly(ctx, pts, close) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if (close !== false) ctx.closePath();
  }
  // Thick limb drawn as an outlined rounded stroke.
  function limb(ctx, pts, w, fill, line) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.strokeStyle = line; ctx.lineWidth = w + 0.026; ctx.stroke();
    ctx.strokeStyle = fill; ctx.lineWidth = w; ctx.stroke();
  }
  function glowDot(ctx, x, y, r, color, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save(); ctx.globalAlpha *= a === undefined ? 1 : a;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
  }
  function grad(ctx, x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
    return g;
  }
  function rgrad(ctx, x, y, r, stops, fx, fy) {
    const g = ctx.createRadialGradient(fx === undefined ? x : fx, fy === undefined ? y : fy, 0, x, y, r);
    stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
    return g;
  }
  function hash(i) { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  // Idle blink: closed briefly every few seconds.
  function idleBlink(T, seed) { const t = (T + seed * 3.7) % 4.3; return t < 0.12 ? 1 : 0; }
  function eye(ctx, C, x, y, r, P, T, seed, glowing) {
    const blink = Math.max(P.blink, idleBlink(T, seed));
    if (P.daze > 0.5) {
      ctx.strokeStyle = C.line; ctx.lineWidth = r * 0.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke();
      return;
    }
    if (blink > 0.5) {
      ctx.strokeStyle = C.line; ctx.lineWidth = r * 0.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.stroke();
      return;
    }
    if (glowing) glowDot(ctx, x, y, r * 3, C.eye, 0.55 + P.glow * 0.4);
    ell(ctx, x, y, r, r); fs(ctx, glowing ? C.eye : C.line);
    ell(ctx, x + r * 0.35, y - r * 0.35, r * 0.35, r * 0.35); fs(ctx, glowing ? '#fff6d0' : '#ffffff');
  }

  // ======================= HEDGEHOG SQUIRE (pawn) =======================
  function drawHedgehog(ctx, P, C, T, seed) {
    const curl = clamp(P.curl, 0, 1);
    const fire = C.element === 'fire';
    const br = Math.sin(T * 3 + seed) * 0.006 * P.breath;
    const cy = lerp(-0.19, -0.17, curl);
    const rx = lerp(0.19, 0.155, curl), ry = lerp(0.145, 0.155, curl) + br;
    // feet
    if (curl < 0.85) {
      const k = 1 - curl / 0.85;
      [[-0.08, 0, C.shade], [0.09, Math.PI, C.body2]].forEach(([fx, off, col]) => {
        const s = Math.sin(P.legPhase + off);
        const lift = Math.max(0, s) * 0.04 * P.walk;
        ell(ctx, fx + s * 0.045 * P.walk, -0.028 - lift, 0.048 * k, 0.03 * k); fs(ctx, col, C.line, 0.012);
      });
    }
    ctx.save();
    ctx.translate(0, cy);
    ctx.rotate(P.spin);
    const n = Math.round(lerp(12, 22, curl));
    const a0 = lerp(-Math.PI * 1.06, -Math.PI, curl), a1 = lerp(-Math.PI * 0.12, Math.PI, curl);
    const sweep = lerp(-0.45, 0, curl);
    const len = 0.085 + 0.04 * P.bristle;
    const spike = (i, layer) => {
      const t = (i + (layer ? 0.5 : 0)) / n;
      const a = a0 + (a1 - a0) * t;
      const bx = Math.cos(a) * rx * (layer ? 0.98 : 0.9), by = Math.sin(a) * ry * (layer ? 0.98 : 0.9);
      const d = a + sweep * (1 - curl) * Math.cos(a * 0.5) * 0.9 + (hash(i + seed) - 0.5) * 0.15;
      const L = len * (layer ? 1 : 1.1) * (0.85 + 0.3 * hash(i * 3.1 + layer));
      const tx = bx + Math.cos(d) * L, ty = by + Math.sin(d) * L;
      const nx = -Math.sin(a) * 0.03, ny = Math.cos(a) * 0.03;
      poly(ctx, [[bx - nx, by - ny], [tx, ty], [bx + nx, by + ny]]);
      if (fire) {
        ctx.fillStyle = grad(ctx, bx, by, tx, ty, layer ? [C.spike, C.spike, C.spike2] : [C.dark, C.shade]);
      } else {
        ctx.fillStyle = grad(ctx, bx, by, tx, ty, layer ? [C.spike2, C.spike] : [C.dark, C.shade]);
      }
      ctx.fill();
      ctx.strokeStyle = C.line; ctx.lineWidth = 0.009; ctx.stroke();
      if (layer && fire && hash(i + 9) > 0.45) glowDot(ctx, tx, ty, 0.03, C.spike2, 0.9);
    };
    for (let i = 0; i < n; i++) spike(i, 0);
    ell(ctx, 0, 0, rx, ry);
    fs(ctx, rgrad(ctx, 0.04, 0.03, rx * 1.3, [C.body, C.body2, C.shade], 0.06, -0.02), C.line, 0.016);
    for (let i = 0; i < n; i++) spike(i, 1);
    ctx.restore();

    if (curl < 0.6) {
      const k = 1 - curl / 0.6;
      ctx.save();
      ctx.globalAlpha *= k;
      // face patch & snout
      ell(ctx, 0.1, -0.15, 0.1, 0.085); fs(ctx, C.belly);
      poly(ctx, [[0.14, -0.22], [0.285, -0.16], [0.14, -0.1]]);
      fs(ctx, C.belly, C.line, 0.012);
      ell(ctx, 0.285, -0.16, 0.02, 0.018); fs(ctx, C.line);
      eye(ctx, C, 0.155, -0.205, 0.019, P, T, seed, fire);
      ell(ctx, 0.07, -0.285, 0.032, 0.028, -0.4); fs(ctx, C.body2, C.line, 0.01);
      // spear
      const ang = -1.25 + P.arm;
      const hx = 0.12 + P.thrust * 0.1, hy = -0.1 - P.thrust * 0.02;
      const dx = Math.cos(ang), dy = Math.sin(ang);
      const bx = hx - dx * 0.1, by = hy - dy * 0.1, tx = hx + dx * 0.28, ty = hy + dy * 0.28;
      limb(ctx, [[bx, by], [tx, ty]], 0.016, fire ? '#5a3a24' : '#b9c9da', C.line);
      const px = -dy * 0.028, py = dx * 0.028;
      poly(ctx, [[tx + px, ty + py], [tx + dx * 0.08, ty + dy * 0.08], [tx - px, ty - py]]);
      fs(ctx, fire ? C.metal : '#bfeeff', C.line, 0.01);
      if (!fire) glowDot(ctx, tx + dx * 0.04, ty + dy * 0.04, 0.05, C.accent, 0.4);
      ell(ctx, hx, hy, 0.03, 0.026); fs(ctx, C.body2, C.line, 0.01);
      ctx.restore();
    }
  }

  // ======================= STAG RUNNER (knight) =======================
  function stagLeg(ctx, x0, y0, a1, a2, len, C, far) {
    const x1 = x0 + Math.sin(a1) * len, y1 = y0 + Math.cos(a1) * len;
    const x2 = x1 + Math.sin(a2) * len * 1.05, y2 = y1 + Math.cos(a2) * len * 1.05;
    limb(ctx, [[x1, y1], [x2, y2]], 0.026, far ? C.shade : C.body2, C.line);
    limb(ctx, [[x0, y0 - 0.02], [x1, y1]], 0.05, far ? C.shade : C.body2, C.line);
    ell(ctx, x1, y1, 0.016, 0.016); fs(ctx, far ? C.shade : C.body2);
    ell(ctx, x2, y2 + 0.005, 0.022, 0.016); fs(ctx, C.dark, C.line, 0.008);
  }
  function drawStag(ctx, P, C, T, seed) {
    const fire = C.element === 'fire';
    const ph = P.legPhase, w = P.walk, tuck = P.tuck, kneel = P.kneel;
    const br = Math.sin(T * 2.6 + seed) * 0.005 * P.breath;
    ctx.save();
    // rear up around the hind feet
    ctx.translate(-0.15, 0); ctx.rotate(-P.rear); ctx.translate(0.15, 0);
    const legAngles = (off, front) => {
      const s = Math.sin(ph + off), c = Math.cos(ph + off);
      let a1 = s * 0.6 * w + (front ? 0.06 : -0.22), a2 = a1 + (front ? -1 : 1) * Math.max(0, -c) * 0.9 * w + (front ? -0.08 : 0.42);
      if (front) { a1 = lerp(a1, -1.0, tuck); a2 = lerp(a2, 1.7, tuck); a1 = lerp(a1, 0.5, kneel); a2 = lerp(a2, 2.6, kneel); }
      else { a1 = lerp(a1, 0.9, tuck); a2 = lerp(a2, -1.4, tuck); a1 = lerp(a1, 0.6, kneel * 0.6); a2 = lerp(a2, -0.6, kneel * 0.6); }
      if (front && P.paw) { a1 += -0.8 * P.paw; a2 += 1.2 * P.paw; }
      return [a1, a2];
    };
    const sink = kneel * 0.12;
    // far legs
    let [fa1, fa2] = legAngles(Math.PI * 0.6, true); stagLeg(ctx, 0.15, -0.36 + sink, fa1, fa2, 0.17, C, true);
    [fa1, fa2] = legAngles(Math.PI * 1.6, false); stagLeg(ctx, -0.14, -0.36 + sink, fa1, fa2, 0.17, C, true);
    ctx.translate(0, sink);
    // tail
    poly(ctx, [[-0.2, -0.45], [-0.27, -0.52 - br], [-0.235, -0.43]]); fs(ctx, C.belly, C.line, 0.01);
    // body
    ctx.beginPath();
    ctx.moveTo(-0.22, -0.42);
    ctx.bezierCurveTo(-0.22, -0.52, 0.1, -0.53 - br, 0.18, -0.47);
    ctx.bezierCurveTo(0.24, -0.42, 0.21, -0.32, 0.14, -0.3);
    ctx.bezierCurveTo(0.05, -0.28, -0.1, -0.29, -0.17, -0.31);
    ctx.bezierCurveTo(-0.23, -0.33, -0.23, -0.38, -0.22, -0.42);
    ctx.closePath();
    fs(ctx, grad(ctx, 0, -0.53, 0, -0.29, [C.body, C.body2, C.shade]), C.line, 0.016);
    ell(ctx, 0.0, -0.33, 0.13, 0.03); fs(ctx, C.belly);
    if (fire) {
      ctx.strokeStyle = 'rgba(255,120,40,0.55)'; ctx.lineWidth = 0.008;
      ctx.beginPath(); ctx.moveTo(-0.15, -0.45); ctx.lineTo(-0.08, -0.4); ctx.lineTo(-0.02, -0.46); ctx.lineTo(0.06, -0.41); ctx.stroke();
    }
    ctx.translate(0, -sink);
    // near legs
    [fa1, fa2] = legAngles(0, true); stagLeg(ctx, 0.12, -0.34 + sink, fa1, fa2, 0.17, C, false);
    [fa1, fa2] = legAngles(Math.PI, false); stagLeg(ctx, -0.16, -0.34 + sink, fa1, fa2, 0.17, C, false);
    ctx.translate(0, sink);
    // neck + head
    ctx.save();
    ctx.translate(0.14, -0.44);
    const na = -1.05 + P.head * 0.95 + Math.sin(T * 1.3 + seed) * 0.03;
    ctx.rotate(na);
    poly(ctx, [[-0.02, -0.055], [0.19, -0.035], [0.19, 0.035], [0.0, 0.06]]);
    fs(ctx, grad(ctx, 0, -0.05, 0, 0.06, [C.body, C.body2]), C.line, 0.014);
    // chest ruff
    poly(ctx, [[0.0, 0.03], [0.1, 0.045], [0.05, 0.075], [0.08, 0.09], [-0.01, 0.07]]); fs(ctx, C.belly);
    ctx.translate(0.19, 0);
    ctx.rotate(-na + 0.45 + P.head * 0.5);
    // ear
    poly(ctx, [[-0.02, -0.03], [-0.1, -0.07], [-0.03, -0.0]]); fs(ctx, C.body2, C.line, 0.01);
    // antlers (far then near)
    const antler = (ox, col, w2) => {
      ctx.save(); ctx.translate(ox, 0);
      const pts = [[0, -0.04], [-0.04, -0.13], [-0.02, -0.22], [-0.07, -0.3]];
      const tines = [[[-0.04, -0.13], [0.03, -0.17]], [[-0.02, -0.22], [0.045, -0.26]], [[-0.025, -0.08], [0.035, -0.1]], [[-0.07, -0.3], [-0.12, -0.33]]];
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const draw = (lw, color) => {
        ctx.strokeStyle = color; ctx.lineWidth = lw;
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const p of pts) ctx.lineTo(p[0], p[1]); ctx.stroke();
        for (const [a, b] of tines) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
      };
      draw(w2 + 0.02, C.line);
      draw(w2, col);
      const tips = [pts[3], ...tines.map((t) => t[1])];
      for (const tp of tips) {
        if (fire) glowDot(ctx, tp[0], tp[1], 0.035, C.accent, 0.9);
        else { poly(ctx, [[tp[0], tp[1] - 0.025], [tp[0] + 0.012, tp[1]], [tp[0], tp[1] + 0.012], [tp[0] - 0.012, tp[1]]]); fs(ctx, '#ffffff', C.dark, 0.006); }
      }
      ctx.restore();
    };
    antler(0.035, fire ? C.dark : C.shade, 0.017);
    antler(0.0, C.horn, 0.02);
    // head
    ctx.beginPath();
    ctx.moveTo(-0.04, -0.03);
    ctx.quadraticCurveTo(0.05, -0.06, 0.14, 0.0);
    ctx.quadraticCurveTo(0.155, 0.035, 0.12, 0.045);
    ctx.quadraticCurveTo(0.03, 0.05, -0.04, 0.035);
    ctx.closePath();
    fs(ctx, grad(ctx, 0, -0.05, 0, 0.05, [C.body, C.body2]), C.line, 0.014);
    ell(ctx, 0.14, 0.018, 0.018, 0.016); fs(ctx, C.line);
    eye(ctx, C, 0.03, -0.012, 0.014, P, T, seed, fire);
    ctx.restore();
    ctx.restore();
  }

  // ======================= OWL ORACLE (bishop) =======================
  function owlWing(ctx, C, P, near, T) {
    const s = clamp(P.wing, 0, 1);
    const flap = P.flap * s;
    const L = lerp(0.27, 0.46, s), W = lerp(0.075, 0.15, s);
    const ang = lerp(1.82, -2.6, s) + flap * 0.45 + (near ? 0 : 0.25 * s);
    ctx.save();
    ctx.translate(near ? -0.06 : -0.09, -0.37);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, -0.03);
    ctx.quadraticCurveTo(L * 0.55, -W * 0.75, L, -0.005);
    const nF = 6;
    for (let i = 0; i < nF; i++) {
      const t0 = i / nF, t1 = (i + 1) / nF;
      const x1 = lerp(L, L * 0.12, t1);
      const y1 = lerp(0, W, Math.pow(t1, 0.7));
      const cx = lerp(L, L * 0.12, (t0 + t1) / 2) + 0.01;
      const cy = lerp(0, W, Math.pow((t0 + t1) / 2, 0.7)) + 0.045;
      ctx.quadraticCurveTo(cx, cy, x1, y1);
    }
    ctx.lineTo(0, 0.04);
    ctx.closePath();
    fs(ctx, grad(ctx, 0, -W, 0, W, near ? [C.body, C.body2, C.shade] : [C.shade, C.dark]), C.line, 0.014);
    ctx.strokeStyle = near ? C.shade : C.line; ctx.lineWidth = 0.007;
    for (let i = 1; i < 5; i++) {
      const x = L * (0.25 + i * 0.15);
      ctx.beginPath(); ctx.moveTo(x - 0.05, 0.0); ctx.lineTo(x, W * 0.55 * (1 - i * 0.12)); ctx.stroke();
    }
    if (C.element === 'fire' && near) {
      ctx.strokeStyle = 'rgba(255,130,40,0.6)'; ctx.lineWidth = 0.008;
      ctx.beginPath(); ctx.moveTo(L * 0.3, 0.01); ctx.lineTo(L * 0.9, 0.0); ctx.stroke();
    }
    ctx.restore();
  }
  function drawOwl(ctx, P, C, T, seed) {
    const fire = C.element === 'fire';
    const br = Math.sin(T * 2.4 + seed) * 0.006 * P.breath;
    owlWing(ctx, C, P, false, T);
    // talons
    const tl = P.talon;
    [[-0.04, C.metal2], [0.05, C.metal]].forEach(([x, col]) => {
      const y = 0 + tl * 0.04;
      ctx.strokeStyle = C.line; ctx.lineWidth = 0.02; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, -0.06); ctx.lineTo(x, y - 0.01); ctx.stroke();
      ctx.strokeStyle = fire ? '#3a2a22' : '#c9a86a'; ctx.lineWidth = 0.012;
      for (const d of [-0.5 - tl * 0.6, 0, 0.5 + tl * 0.6]) {
        ctx.beginPath(); ctx.moveTo(x, y - 0.01); ctx.lineTo(x + Math.sin(d) * 0.035 + 0.01, y + Math.cos(d) * 0.012 - 0.002); ctx.stroke();
      }
      void col;
    });
    // body egg
    ctx.beginPath();
    ctx.moveTo(0.0, -0.53 - br);
    ctx.bezierCurveTo(0.17, -0.53, 0.2, -0.2, 0.12, -0.07);
    ctx.bezierCurveTo(0.06, -0.03, -0.08, -0.03, -0.12, -0.07);
    ctx.bezierCurveTo(-0.2, -0.2, -0.16, -0.53, 0.0, -0.53 - br);
    ctx.closePath();
    fs(ctx, rgrad(ctx, 0.0, -0.3, 0.3, [C.body, C.body2, C.shade], 0.05, -0.38), C.line, 0.016);
    // belly with chevrons
    ell(ctx, 0.035, -0.22, 0.095, 0.14); fs(ctx, C.belly);
    ctx.strokeStyle = fire ? 'rgba(255,120,40,0.75)' : C.shade; ctx.lineWidth = 0.009;
    for (let r = 0; r < 4; r++) {
      for (let c = -1; c <= 1; c++) {
        const x = 0.035 + c * 0.045 + (r % 2) * 0.02, y = -0.3 + r * 0.05;
        ctx.beginPath(); ctx.moveTo(x - 0.015, y - 0.01); ctx.lineTo(x, y); ctx.lineTo(x + 0.015, y - 0.01); ctx.stroke();
      }
    }
    // rune amulet
    const gx = 0.04, gy = -0.335;
    glowDot(ctx, gx, gy, 0.07 + P.glow * 0.14, C.accent, 0.5 + P.glow * 0.5);
    poly(ctx, [[gx, gy - 0.03], [gx + 0.022, gy], [gx, gy + 0.03], [gx - 0.022, gy]]);
    fs(ctx, fire ? C.glow : C.gem, C.line, 0.008);
    // ear tufts
    poly(ctx, [[-0.08, -0.47], [-0.11, -0.58], [-0.03, -0.5]]); fs(ctx, C.body2, C.line, 0.012);
    poly(ctx, [[0.08, -0.5], [0.13, -0.58], [0.12, -0.47]]); fs(ctx, C.body2, C.line, 0.012);
    // face disk
    const look = P.look * 0.03;
    ctx.save(); ctx.translate(look, 0);
    ell(ctx, -0.015, -0.42, 0.065, 0.06); fs(ctx, C.belly, C.shade, 0.008);
    ell(ctx, 0.075, -0.42, 0.065, 0.06); fs(ctx, C.belly, C.shade, 0.008);
    const eyeR = 0.034;
    for (const ex of [-0.015, 0.075]) {
      if (Math.max(P.blink, idleBlink(T, seed)) > 0.5 && P.daze < 0.5) {
        ctx.strokeStyle = C.line; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.arc(ex, -0.425, eyeR * 0.8, 0.2, Math.PI - 0.2); ctx.stroke();
        continue;
      }
      if (P.daze > 0.5) { eye(ctx, C, ex, -0.42, 0.02, P, T, seed, false); continue; }
      glowDot(ctx, ex, -0.42, 0.07, fire ? C.eye : C.accent, 0.35 + P.glow * 0.6);
      ell(ctx, ex, -0.42, eyeR, eyeR); fs(ctx, fire ? C.eye : '#8fe6ff', C.line, 0.01);
      ell(ctx, ex + 0.008, -0.42, eyeR * 0.5, eyeR * 0.5); fs(ctx, C.line);
      ell(ctx, ex + 0.016, -0.43, eyeR * 0.22, eyeR * 0.22); fs(ctx, '#ffffff');
    }
    poly(ctx, [[0.02, -0.395], [0.03, -0.355], [0.045, -0.395]]); fs(ctx, fire ? '#d9a040' : '#f2c66a', C.line, 0.008);
    ctx.restore();
    owlWing(ctx, C, P, true, T);
  }

  // ======================= TOWER TORTOISE (rook) =======================
  function drawTortoise(ctx, P, C, T, seed) {
    const fire = C.element === 'fire';
    const curl = clamp(P.curl, 0, 1);
    const ph = P.legPhase, w = P.walk;
    const legH = 0.12 * (1 - curl * 0.85);
    const leg = (x, off, far) => {
      const s = Math.sin(ph + off);
      const dx = s * 0.035 * w, lift = Math.max(0, s) * 0.035 * w;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x - 0.045 + dx, -0.1 - lift, 0.09, legH + 0.0, 0.035);
      else ctx.rect(x - 0.045 + dx, -0.1 - lift, 0.09, legH);
      fs(ctx, far ? C.shade : C.body2, C.line, 0.013);
      for (let i = 0; i < 3; i++) { ell(ctx, x - 0.026 + i * 0.026 + dx, -0.1 - lift + legH - 0.005, 0.01, 0.008); fs(ctx, fire ? '#2a1d18' : '#ffffff'); }
    };
    leg(-0.21, Math.PI * 0.5, true); leg(0.15, Math.PI * 1.5, true);
    // tail
    poly(ctx, [[-0.3, -0.13], [-0.37, -0.09], [-0.29, -0.09]]); fs(ctx, C.body2, C.line, 0.01);
    // neck & head
    const out = (1 - curl) * (1 + P.stretch * 0.6);
    if (out > 0.02) {
      const hx = 0.25 + 0.16 * out, hy = -0.2 - 0.03 * out + P.head * 0.05;
      limb(ctx, [[0.2, -0.17], [hx - 0.03, hy + 0.01]], 0.065 * Math.min(1, out + 0.3), C.body2, C.line);
      ctx.save(); ctx.translate(hx, hy); ctx.scale(Math.min(1, out + 0.2), Math.min(1, out + 0.2));
      // lower jaw
      ctx.save(); ctx.translate(-0.02, 0.012); ctx.rotate(P.jaw * 0.6);
      poly(ctx, [[0, 0], [0.085, 0.004], [0.06, 0.03], [0, 0.03]]); fs(ctx, C.body2, C.line, 0.01);
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(-0.05, 0.01);
      ctx.quadraticCurveTo(-0.04, -0.06, 0.04, -0.05);
      ctx.quadraticCurveTo(0.1, -0.04, 0.095, 0.005);
      ctx.quadraticCurveTo(0.05, 0.02, -0.05, 0.02);
      ctx.closePath();
      fs(ctx, grad(ctx, 0, -0.06, 0, 0.02, [C.body, C.body2]), C.line, 0.012);
      eye(ctx, C, 0.035, -0.022, 0.013, P, T, seed, fire);
      ctx.restore();
    }
    // shell
    const domeY = -0.1;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-0.34, domeY);
    ctx.bezierCurveTo(-0.34, -0.47, 0.3, -0.47, 0.31, domeY);
    ctx.closePath();
    fs(ctx, rgrad(ctx, -0.02, -0.3, 0.42, fire ? ['#5a4a4f', '#3b3035', '#1e171b'] : ['#e8f3fb', '#b7cfe3', '#7f9cb9'], -0.1, -0.36), C.line, 0.018);
    ctx.clip();
    // plates
    ctx.strokeStyle = fire ? '#120c0f' : '#7f9ab6'; ctx.lineWidth = 0.012;
    const plates = [[-0.2, -0.24], [-0.02, -0.3], [0.16, -0.24], [-0.29, -0.13], [-0.11, -0.15], [0.07, -0.15], [0.24, -0.13]];
    for (const [px, py] of plates) {
      const r = 0.085;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU + Math.PI / 6;
        const x = px + Math.cos(a) * r, y = py + Math.sin(a) * r * 0.75;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.stroke();
      if (fire) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(255,${110 + 40 * Math.sin(T * 2 + px * 9)},30,0.55)`; ctx.lineWidth = 0.007; ctx.stroke(); ctx.restore();
      } else {
        ell(ctx, px - 0.02, py - 0.02, 0.03, 0.012, -0.3); fs(ctx, 'rgba(255,255,255,0.5)');
      }
    }
    if (P.crack > 0) {
      ctx.strokeStyle = fire ? '#ffb050' : '#ffffff'; ctx.lineWidth = 0.014 * P.crack;
      ctx.beginPath(); ctx.moveTo(-0.05, -0.38); ctx.lineTo(0.0, -0.3); ctx.lineTo(-0.06, -0.24); ctx.lineTo(0.02, -0.17); ctx.lineTo(-0.02, -0.1);
      ctx.moveTo(0.0, -0.3); ctx.lineTo(0.1, -0.28); ctx.lineTo(0.14, -0.2); ctx.stroke();
    }
    ctx.restore();
    // rim band
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-0.36, -0.13, 0.69, 0.05, 0.025); else ctx.rect(-0.36, -0.13, 0.69, 0.05);
    fs(ctx, fire ? '#2a2125' : '#d6e6f3', C.line, 0.012);
    if (!fire) { // icicles
      for (let i = 0; i < 6; i++) { const x = -0.3 + i * 0.11; poly(ctx, [[x - 0.012, -0.08], [x, -0.05 + hash(i) * 0.02], [x + 0.012, -0.08]]); fs(ctx, '#e6f8ff', C.shade, 0.006); }
    } else {
      for (let i = 0; i < 5; i++) glowDot(ctx, -0.28 + i * 0.13, -0.105, 0.025, C.accent, 0.5 + 0.4 * Math.sin(T * 3 + i));
    }
    // tower
    ctx.save();
    ctx.translate(-0.02, -0.36 + P.towerKick * 0.04);
    const tw = 0.18, th = 0.27;
    poly(ctx, [[-tw / 2 - 0.01, 0.02], [-tw / 2, -th], [tw / 2, -th], [tw / 2 + 0.01, 0.02]]);
    fs(ctx, grad(ctx, -tw / 2, 0, tw / 2, 0, fire ? ['#3a2f33', '#55464b', '#2a2125'] : ['#c4d7e8', '#f3f9ff', '#a7bfd6']), C.line, 0.014);
    ctx.strokeStyle = fire ? '#151012' : '#8aa4bf'; ctx.lineWidth = 0.007;
    for (let r = 0; r < 4; r++) {
      const y = -0.04 - r * 0.06;
      ctx.beginPath(); ctx.moveTo(-tw / 2, y); ctx.lineTo(tw / 2, y); ctx.stroke();
      const off = r % 2 ? 0.045 : 0;
      for (let c = -1; c <= 1; c++) { const x = c * 0.06 + off; if (Math.abs(x) < tw / 2) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 0.06); ctx.stroke(); } }
    }
    // merlons
    for (let i = 0; i < 3; i++) {
      const x = -tw / 2 + i * (tw - 0.05) / 2;
      ctx.beginPath(); ctx.rect(x, -th - 0.045, 0.05, 0.05);
      fs(ctx, fire ? '#4a3c41' : '#e6f1fa', C.line, 0.012);
    }
    // window
    const wg = 0.35 + P.tower * 0.65;
    glowDot(ctx, 0, -th * 0.55, 0.06 + P.tower * 0.12, C.accent, wg);
    ctx.beginPath(); ctx.moveTo(-0.022, -th * 0.4); ctx.lineTo(-0.022, -th * 0.62); ctx.arc(0, -th * 0.62, 0.022, Math.PI, 0); ctx.lineTo(0.022, -th * 0.4); ctx.closePath();
    fs(ctx, P.tower > 0.1 ? C.glow : (fire ? '#ff8a3a' : '#5fd0ff'), C.line, 0.008);
    // banner
    if (P.flagOff < 0.5) {
      ctx.strokeStyle = C.line; ctx.lineWidth = 0.012;
      ctx.beginPath(); ctx.moveTo(0, -th - 0.045); ctx.lineTo(0, -th - 0.2); ctx.stroke();
      drawPennant(ctx, C, T + seed, 0, -th - 0.2);
    }
    ctx.restore();
  }
  function drawPennant(ctx, C, T, x, y) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    const n = 6;
    for (let i = 1; i <= n; i++) { const t = i / n; ctx.lineTo(x + t * 0.14, y + 0.025 * t + Math.sin(T * 5 - t * 4) * 0.012 * t); }
    for (let i = n; i >= 0; i--) { const t = i / n; ctx.lineTo(x + t * 0.14, y + 0.06 - 0.01 * t + Math.sin(T * 5 - t * 4) * 0.012 * t - 0.035 * t); }
    ctx.closePath();
    fs(ctx, C.cloth, C.line, 0.008);
  }

  // ======================= WYVERN MATRIARCH (queen) =======================
  const WING_FOLD = { elbow: [-0.05, -0.12], wrist: [-0.02, -0.26], tips: [[-0.16, -0.08], [-0.15, 0.06], [-0.1, 0.17]], anchor: [-0.09, 0.2] };
  const WING_SPREAD = { elbow: [-0.13, -0.15], wrist: [-0.24, -0.33], tips: [[-0.58, -0.4], [-0.56, -0.12], [-0.4, 0.08]], anchor: [-0.09, 0.2] };
  function wyvernWing(ctx, C, P, near) {
    const s = clamp(P.wing, 0, 1);
    const L = (a, b) => [lerp(a[0], b[0], s), lerp(a[1], b[1], s)];
    const elbow = L(WING_FOLD.elbow, WING_SPREAD.elbow), wrist = L(WING_FOLD.wrist, WING_SPREAD.wrist);
    const tips = WING_FOLD.tips.map((t, i) => L(t, WING_SPREAD.tips[i])), anchor = WING_FOLD.anchor;
    ctx.save();
    ctx.translate(near ? 0.02 : 0.07, near ? -0.56 : -0.6);
    ctx.rotate(P.flap * 0.6 * s + (near ? 0 : -0.12));
    if (!near) ctx.scale(0.88, 0.92);
    // membrane
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(elbow[0], elbow[1]); ctx.lineTo(wrist[0], wrist[1]);
    ctx.lineTo(tips[0][0], tips[0][1]);
    let prev = tips[0];
    for (let i = 1; i < tips.length; i++) {
      const t = tips[i];
      const mx = (prev[0] + t[0]) / 2 + 0.05, my = (prev[1] + t[1]) / 2 + 0.03;
      ctx.quadraticCurveTo(mx, my, t[0], t[1]);
      prev = t;
    }
    ctx.quadraticCurveTo((prev[0] + anchor[0]) / 2 + 0.03, (prev[1] + anchor[1]) / 2 + 0.05, anchor[0], anchor[1]);
    ctx.closePath();
    fs(ctx, near ? C.membrane : C.membrane2, C.line, 0.012);
    // bones
    ctx.lineCap = 'round';
    const bone = (a, b, w) => { ctx.strokeStyle = C.line; ctx.lineWidth = w + 0.014; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.strokeStyle = near ? C.body2 : C.shade; ctx.lineWidth = w; ctx.stroke(); };
    bone([0, 0], elbow, 0.03); bone(elbow, wrist, 0.024);
    for (const t of tips) bone(wrist, t, 0.011);
    if (C.element === 'fire' && near) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = 'rgba(255,120,40,0.45)'; ctx.lineWidth = 0.006;
      for (const t of tips) { ctx.beginPath(); ctx.moveTo(wrist[0], wrist[1]); ctx.quadraticCurveTo((wrist[0] + t[0]) / 2 + 0.03, (wrist[1] + t[1]) / 2 + 0.04, t[0] * 0.9, t[1] * 0.9); ctx.stroke(); }
      ctx.restore();
    }
    // wrist claw
    poly(ctx, [[wrist[0], wrist[1]], [wrist[0] + 0.03, wrist[1] - 0.04], [wrist[0] + 0.012, wrist[1] + 0.005]]); fs(ctx, C.horn, C.line, 0.006);
    ctx.restore();
  }
  function taper(ctx, pts, w0, w1) {
    const n = pts.length; const L = [], R = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
      const w = lerp(w0, w1, i / (n - 1)) / 2;
      L.push([pts[i][0] - dy * w, pts[i][1] + dx * w]); R.push([pts[i][0] + dy * w, pts[i][1] - dx * w]);
    }
    ctx.beginPath(); ctx.moveTo(L[0][0], L[0][1]);
    for (const p of L) ctx.lineTo(p[0], p[1]);
    for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
    ctx.closePath();
  }
  function bez(p0, p1, p2, p3, n) {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      out.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
    }
    return out;
  }
  function drawWyvern(ctx, P, C, T, seed) {
    const fire = C.element === 'fire';
    const sway = Math.sin(T * 1.6 + seed) * 0.03 + P.tail * 0.12 * Math.sin(T * 14);
    const br = Math.sin(T * 2.2 + seed) * 0.006 * P.breath;
    wyvernWing(ctx, C, P, false);
    // tail
    const tail = bez([-0.04, -0.3], [-0.22, -0.28], [-0.3, -0.04 + sway], [-0.46, -0.06 + sway * 1.6], 14);
    taper(ctx, tail, 0.09, 0.012);
    fs(ctx, grad(ctx, 0, -0.3, 0, -0.02, [C.body, C.body2]), C.line, 0.014);
    const tp = tail[tail.length - 1];
    poly(ctx, [[tp[0] + 0.01, tp[1]], [tp[0] - 0.04, tp[1] - 0.04], [tp[0] - 0.08, tp[1] + 0.005], [tp[0] - 0.04, tp[1] + 0.035]]);
    fs(ctx, fire ? C.accent : C.horn, C.line, 0.01);
    // legs
    const leg = (hx, off, far) => {
      const s = Math.sin(P.legPhase + off) * P.walk, c = Math.max(0, Math.cos(P.legPhase + off)) * P.walk;
      const tuck = P.tuck;
      const knee = [hx + 0.07 + s * 0.04 - tuck * 0.02, -0.19 - c * 0.04 - tuck * 0.06];
      const ankle = [hx + 0.0 + s * 0.06 - tuck * 0.06, -0.07 - c * 0.05 - tuck * 0.06];
      const toe = [hx + 0.07 + s * 0.07 - tuck * 0.03, -0.005 - c * 0.04 - tuck * 0.08];
      limb(ctx, [[hx, -0.3], knee], 0.07, far ? C.shade : C.body2, C.line);
      limb(ctx, [knee, ankle, toe], 0.034, far ? C.shade : C.body2, C.line);
      for (const d of [-0.02, 0.0, 0.02]) { poly(ctx, [[toe[0] + 0.01, toe[1] - 0.01 + d * 0.3], [toe[0] + 0.05, toe[1] + d * 0.5], [toe[0] + 0.01, toe[1] + 0.008 + d * 0.3]]); fs(ctx, C.horn, C.line, 0.005); }
    };
    leg(0.0, Math.PI, true);
    // body
    ctx.beginPath();
    ctx.moveTo(-0.08, -0.27);
    ctx.bezierCurveTo(-0.12, -0.42, -0.05, -0.6 - br, 0.06, -0.62 - br);
    ctx.bezierCurveTo(0.15, -0.6, 0.15, -0.46, 0.11, -0.36);
    ctx.bezierCurveTo(0.08, -0.27, 0.02, -0.22, -0.08, -0.27);
    ctx.closePath();
    fs(ctx, grad(ctx, -0.1, -0.6, 0.12, -0.3, [C.body, C.body2, C.shade]), C.line, 0.016);
    // belly plates
    ctx.save(); ctx.clip();
    for (let i = 0; i < 6; i++) {
      const y = -0.56 + i * 0.05;
      ell(ctx, 0.1 - i * 0.008, y, 0.05, 0.022, -0.3); fs(ctx, fire ? '#7a5a50' : '#ffffff', C.shade, 0.006);
    }
    ctx.restore();
    if (P.glow > 0) glowDot(ctx, 0.07, -0.5, 0.12 + P.glow * 0.1, fire ? C.accent : C.accent, P.glow);
    leg(0.03, 0, false);
    // neck + head
    const hd = P.head;
    const headBase = [0.12 + hd * 0.12, -0.82 + hd * 0.08];
    const neck = bez([0.06, -0.56], [0.02 - hd * 0.02, -0.68], [0.05 + hd * 0.08, -0.78 + hd * 0.05], headBase, 10);
    taper(ctx, neck, 0.1, 0.06);
    fs(ctx, grad(ctx, 0, -0.85, 0, -0.55, [C.body, C.body2]), C.line, 0.014);
    // neck ridge spikes
    for (let i = 2; i < neck.length - 1; i += 2) { const p = neck[i]; poly(ctx, [[p[0] - 0.04, p[1] + 0.005], [p[0] - 0.075, p[1] - 0.01], [p[0] - 0.04, p[1] - 0.025]]); fs(ctx, fire ? C.accent : C.horn, C.line, 0.006); }
    ctx.save();
    ctx.translate(headBase[0], headBase[1]);
    ctx.rotate(-0.08 + hd * 0.35);
    // horns
    for (const [ox, col] of [[0.012, C.shade], [0, C.horn]]) {
      ctx.beginPath(); ctx.moveTo(-0.01 + ox, -0.035); ctx.quadraticCurveTo(-0.08 + ox, -0.07, -0.14 + ox, -0.05); ctx.quadraticCurveTo(-0.07 + ox, -0.04, -0.03 + ox, -0.015); ctx.closePath();
      fs(ctx, col, C.line, 0.008);
    }
    // lower jaw
    ctx.save(); ctx.translate(-0.0, 0.012); ctx.rotate(P.jaw * 0.55);
    poly(ctx, [[-0.03, 0], [0.12, 0.006], [0.1, 0.025], [-0.02, 0.03]]); fs(ctx, C.body2, C.line, 0.01);
    if (P.jaw > 0.2) { for (let i = 0; i < 4; i++) { const x = 0.02 + i * 0.025; poly(ctx, [[x, 0.004], [x + 0.008, -0.012], [x + 0.016, 0.004]]); fs(ctx, '#ffffff'); } }
    ctx.restore();
    // skull
    ctx.beginPath();
    ctx.moveTo(-0.05, 0.02);
    ctx.quadraticCurveTo(-0.06, -0.05, 0.02, -0.045);
    ctx.lineTo(0.13, -0.005);
    ctx.quadraticCurveTo(0.14, 0.012, 0.12, 0.016);
    ctx.lineTo(-0.02, 0.025);
    ctx.closePath();
    fs(ctx, grad(ctx, 0, -0.05, 0, 0.03, [C.body, C.body2]), C.line, 0.012);
    ell(ctx, 0.115, -0.002, 0.007, 0.005); fs(ctx, C.line);
    eye(ctx, C, 0.02, -0.018, 0.013, P, T, seed, true);
    // circlet
    ctx.strokeStyle = C.crown; ctx.lineWidth = 0.012;
    ctx.beginPath(); ctx.moveTo(-0.045, -0.03); ctx.quadraticCurveTo(-0.01, -0.055, 0.03, -0.04); ctx.stroke();
    for (const [x, y, h] of [[-0.035, -0.04, 0.035], [-0.012, -0.05, 0.05], [0.012, -0.05, 0.035]]) {
      poly(ctx, [[x - 0.008, y], [x, y - h], [x + 0.008, y]]); fs(ctx, C.crown, C.line, 0.005);
    }
    glowDot(ctx, -0.012, -0.075, 0.03, C.gem, 0.9);
    ctx.restore();
    wyvernWing(ctx, C, P, true);
  }

  // ======================= BEAR SOVEREIGN (king) =======================
  function drawCrown(ctx, C) {
    ctx.beginPath();
    ctx.moveTo(-0.075, 0); ctx.lineTo(-0.08, -0.045); ctx.lineTo(-0.05, -0.02); ctx.lineTo(-0.025, -0.065); ctx.lineTo(0, -0.025);
    ctx.lineTo(0.025, -0.065); ctx.lineTo(0.05, -0.02); ctx.lineTo(0.08, -0.045); ctx.lineTo(0.075, 0); ctx.closePath();
    fs(ctx, grad(ctx, 0, -0.065, 0, 0, [C.crown, C.crown2]), C.line, 0.01);
    ell(ctx, 0, -0.012, 0.014, 0.01); fs(ctx, C.gem, C.line, 0.005);
    glowDot(ctx, 0, -0.012, 0.03, C.gem, 0.6);
  }
  function drawBear(ctx, P, C, T, seed) {
    const fire = C.element === 'fire';
    const ph = P.legPhase, w = P.walk;
    const br = Math.sin(T * 2 + seed) * 0.008 * P.breath;
    // cape
    ctx.beginPath();
    ctx.moveTo(-0.08, -0.7);
    const hem = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      hem.push([lerp(-0.3, 0.02, t), -0.05 + Math.sin(T * 2.3 + i * 1.1 + seed) * 0.015 * (1 + w * 2) - t * 0.02]);
    }
    ctx.bezierCurveTo(-0.22, -0.62, -0.3 - w * 0.06, -0.3, hem[0][0] - w * 0.06, hem[0][1]);
    for (const p of hem) ctx.lineTo(p[0], p[1]);
    ctx.lineTo(0.06, -0.66);
    ctx.closePath();
    fs(ctx, grad(ctx, -0.3, 0, 0.05, 0, [C.cloth2, C.cloth]), C.line, 0.014);
    ctx.strokeStyle = fire ? C.accent : '#ffffff'; ctx.lineWidth = 0.014;
    ctx.beginPath(); ctx.moveTo(hem[0][0] - w * 0.06, hem[0][1]); for (const p of hem) ctx.lineTo(p[0], p[1]); ctx.stroke();
    // legs
    const leg = (x, off, far) => {
      const s = Math.sin(ph + off);
      const dx = s * 0.05 * w, lift = Math.max(0, s) * 0.04 * w;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x - 0.05 + dx * 0.5, -0.26, 0.1, 0.24 - lift, 0.04); else ctx.rect(x - 0.05, -0.26, 0.1, 0.24 - lift);
      fs(ctx, far ? C.shade : C.body2, C.line, 0.014);
      ell(ctx, x + 0.015 + dx, -0.025 - lift, 0.065, 0.03); fs(ctx, far ? C.dark : C.shade, C.line, 0.012);
    };
    leg(-0.07, Math.PI, true);
    // far arm
    limb(ctx, [[-0.06, -0.6], [-0.13, -0.47], [-0.1, -0.37]], 0.07, C.shade, C.line);
    leg(0.06, 0, false);
    // body
    ell(ctx, 0, -0.44 - br, 0.2, 0.25 + br);
    fs(ctx, rgrad(ctx, 0.02, -0.45, 0.32, [C.body, C.body2, C.shade], 0.06, -0.55), C.line, 0.018);
    ell(ctx, 0.06, -0.4, 0.11, 0.16); fs(ctx, C.belly);
    // fur mantle
    for (let i = 0; i < 7; i++) {
      const t = i / 6, x = lerp(-0.14, 0.15, t), y = -0.64 + Math.sin(t * Math.PI) * -0.03;
      ell(ctx, x, y, 0.05, 0.04); fs(ctx, fire ? '#2d2124' : '#ffffff', fire ? C.line : C.body2, 0.008);
      if (fire && i % 2 === 0) glowDot(ctx, x, y - 0.01, 0.03, C.accent, 0.5 + 0.3 * Math.sin(T * 4 + i));
    }
    // head
    const jaw = P.jaw;
    ctx.save();
    ctx.translate(0.07, -0.76);
    ctx.rotate(-jaw * 0.12);
    ell(ctx, -0.06, -0.09, 0.042, 0.042); fs(ctx, C.body2, C.line, 0.012);
    ell(ctx, 0.06, -0.1, 0.042, 0.042); fs(ctx, C.body2, C.line, 0.012);
    ell(ctx, 0.06, -0.1, 0.022, 0.022); fs(ctx, fire ? '#2a1c1e' : '#c9d9e9');
    ell(ctx, 0, 0, 0.12, 0.112); fs(ctx, rgrad(ctx, 0, 0, 0.16, [C.body, C.body2], 0.03, -0.05), C.line, 0.016);
    // mouth / jaw
    if (jaw > 0.05) {
      ctx.save(); ctx.translate(0.06, 0.04); ctx.rotate(jaw * 0.5);
      ell(ctx, 0.05, 0.01, 0.06, 0.035); fs(ctx, C.belly, C.line, 0.01);
      ctx.restore();
      ell(ctx, 0.11, 0.035, 0.04, 0.03 * jaw + 0.005); fs(ctx, '#4a0e12');
    }
    ell(ctx, 0.1, 0.025, 0.075, 0.052); fs(ctx, C.belly, C.line, 0.012);
    ell(ctx, 0.165, 0.005, 0.024, 0.019); fs(ctx, C.line);
    eye(ctx, C, 0.04, -0.03, 0.017, P, T, seed, fire);
    // brow
    ctx.strokeStyle = C.line; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.moveTo(0.015, -0.06 - jaw * 0.01); ctx.lineTo(0.07, -0.052 + jaw * 0.015); ctx.stroke();
    if (P.crownOff < 0.5) { ctx.save(); ctx.translate(-0.005, -0.095); ctx.rotate(-0.12); drawCrown(ctx, C); ctx.restore(); }
    ctx.restore();
    // near arm + scepter
    ctx.save();
    ctx.translate(0.08, -0.6);
    ctx.rotate(Math.PI / 2 - 0.55 + P.arm);
    // scepter (behind paw)
    ctx.save();
    ctx.translate(0.22, 0);
    ctx.rotate(-Math.PI / 2 - 0.35 + 0.9 * clamp(P.arm, 0, 1));
    limb(ctx, [[-0.1, 0], [0.38, 0]], 0.022, fire ? '#6a4524' : '#dfe9f3', C.line);
    if (fire) {
      glowDot(ctx, 0.42, 0, 0.12, C.accent, 0.6 + P.glow * 0.4);
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; poly(ctx, [[0.42 + Math.cos(a + 0.25) * 0.04, Math.sin(a + 0.25) * 0.04], [0.42 + Math.cos(a) * 0.08, Math.sin(a) * 0.08], [0.42 + Math.cos(a - 0.25) * 0.04, Math.sin(a - 0.25) * 0.04]]); fs(ctx, C.metal2, C.line, 0.006); }
      ell(ctx, 0.42, 0, 0.055, 0.055); fs(ctx, rgrad(ctx, 0.42, 0, 0.06, [C.metal, C.metal2], 0.405, -0.02), C.line, 0.01);
    } else {
      glowDot(ctx, 0.43, 0, 0.12, C.accent, 0.5 + P.glow * 0.5);
      for (const [dx, dy, s] of [[0.03, -0.04, 0.7], [0.03, 0.04, 0.7], [0.05, 0, 1]]) {
        poly(ctx, [[0.36 + dx * 0.3, dy], [0.4 + dx, dy - 0.03 * s], [0.4 + dx + 0.07 * s, dy], [0.4 + dx, dy + 0.03 * s]]);
        fs(ctx, '#d8f6ff', C.eye, 0.008);
      }
    }
    ctx.restore();
    limb(ctx, [[0, 0], [0.2, 0]], 0.075, C.body2, C.line);
    ell(ctx, 0.22, 0, 0.045, 0.045); fs(ctx, C.body2, C.line, 0.012);
    ctx.restore();
  }

  const DRAW = { p: drawHedgehog, n: drawStag, b: drawOwl, r: drawTortoise, q: drawWyvern, k: drawBear };

  // Draw a beast in its own coordinates (caller sets transform to the foot).
  function drawBeast(ctx, type, color, P, T, seed) {
    const fn = DRAW[type];
    const C = PAL[color];
    ctx.save();
    // lean around the foot, spin around body centre, squash from the foot
    ctx.rotate(P.lean);
    ctx.scale(P.sx, P.sy);
    if (P.rot) { const c = SIZE[type].c; ctx.translate(0, -c); ctx.rotate(P.rot); ctx.translate(0, c); }
    fn(ctx, P, C, T, seed || 0);
    if (P.ice > 0) drawIce(ctx, type, P.ice, C);
    ctx.restore();
  }

  function drawIce(ctx, type, k, C) {
    const s = SIZE[type];
    const w = s.w + 0.08, h = s.h + 0.08;
    ctx.save();
    ctx.globalAlpha *= clamp(k, 0, 1);
    ctx.beginPath();
    const x0 = -w, y0 = -h;
    poly(ctx, [[x0, -0.0], [x0 - 0.02, y0 * 0.6], [x0 + 0.05, y0], [w * 0.5, y0 - 0.04], [w + 0.03, y0 * 0.7], [w, 0]]);
    ctx.fillStyle = 'rgba(190,240,255,0.42)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 0.012; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 0.008;
    ctx.beginPath(); ctx.moveTo(x0 + 0.06, y0 * 0.85); ctx.lineTo(x0 + 0.16, y0 * 0.55); ctx.moveTo(x0 + 0.1, y0 * 0.9); ctx.lineTo(x0 + 0.13, y0 * 0.8); ctx.stroke();
    void C;
    ctx.restore();
  }

  EF.Beasts = { PAL, NAMES, SIZE, defaultPose, drawBeast, drawCrown, drawPennant, glowDot };
})();
