/*
 * Camera, projection and board drawing.
 * World: the board spans x 0..8 (files) and z 0..8 (ranks, z grows away
 * from the viewer); y is height. One world unit is one square.
 */
(function () {
  'use strict';
  const G = typeof globalThis !== 'undefined' ? globalThis : self;
  const EF = G.EF || (G.EF = {});

  const BASE = { tx: 4, ty: 0, tz: 3.75, dist: 15, pitch: 0.98, offBlend: 1 };

  class View {
    constructor() {
      this.W = 800; this.H = 600; this.dpr = 1;
      this.flipped = false;
      this.cam = Object.assign({}, BASE);
      this.focal = 600;
      this.ox = 0; this.oy = 0;
      this.shakeAmp = 0; this.shakeX = 0; this.shakeY = 0;
      this.theme = 'night';
    }

    resetCam() { Object.assign(this.cam, BASE); }

    resize(w, h, dpr) {
      this.W = w; this.H = h; this.dpr = dpr || 1;
      // Fit the board with the base camera.
      const save = Object.assign({}, this.cam);
      this.resetCam();
      this.focal = 1; this.ox = 0; this.oy = 0;
      const pts = [];
      for (const x of [-0.7, 8.7]) for (const z of [-0.7, 8.7]) { pts.push([x, 0, z]); pts.push([x, -0.45, z]); }
      for (const x of [0.5, 7.5]) pts.push([x, 1.15, 7.5]);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [x, y, z] of pts) {
        const p = this.project(x, y, z, true);
        x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
      }
      const f = Math.min((w * 0.97) / (x1 - x0), (h * 0.95) / (y1 - y0));
      this.focal = f;
      this.ox = -((x0 + x1) / 2) * f;
      this.oy = -((y0 + y1) / 2) * f;
      Object.assign(this.cam, save);
    }

    shake(a) { this.shakeAmp = Math.max(this.shakeAmp, a); }
    update(dt, T) {
      this.shakeAmp *= Math.pow(0.02, dt);
      if (this.shakeAmp < 0.002) this.shakeAmp = 0;
      this.shakeX = Math.sin(T * 61) * this.shakeAmp * 40;
      this.shakeY = Math.cos(T * 53) * this.shakeAmp * 30;
    }

    // Project world point. Returns {x, y, s (px per unit), d (depth)}.
    project(x, y, z, raw) {
      const c = this.cam;
      const sp = Math.sin(c.pitch), cp = Math.cos(c.pitch);
      // camera position = target - forward * dist; forward = (0, -sp, cp)
      const camY = c.ty + sp * c.dist, camZ = c.tz - cp * c.dist;
      const px = x - c.tx, py = y - camY, pz = z - camZ;
      const yc = py * cp + pz * sp;
      const zc = -py * sp + pz * cp;
      const inv = this.focal / Math.max(0.05, zc);
      const blend = c.offBlend === undefined ? 1 : c.offBlend;
      const sx = raw ? 0 : this.W / 2 + this.ox * blend + this.shakeX;
      const sy = raw ? 0 : this.H / 2 + this.oy * blend + this.shakeY;
      return { x: sx + px * inv, y: sy - yc * inv, s: inv, d: zc };
    }

    // World centre of a square index (0..63), honouring board flip.
    sqCenter(sq) {
      let f = sq & 7, r = sq >> 3;
      if (this.flipped) { f = 7 - f; r = 7 - r; }
      return { x: f + 0.5, z: r + 0.5 };
    }
    worldToSq(x, z) {
      let f = Math.floor(x), r = Math.floor(z);
      if (f < 0 || f > 7 || r < 0 || r > 7) return -1;
      if (this.flipped) { f = 7 - f; r = 7 - r; }
      return r * 8 + f;
    }

    quad(ctx, x0, z0, x1, z1, y) {
      y = y || 0;
      const a = this.project(x0, y, z0), b = this.project(x1, y, z0), c = this.project(x1, y, z1), d = this.project(x0, y, z1);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath();
    }

    // Ground ellipse (circle of radius r around x,z), projected.
    groundEllipse(ctx, x, z, rx, rz, y) {
      y = y || 0; rz = rz === undefined ? rx : rz;
      ctx.beginPath();
      const n = 28;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const p = this.project(x + Math.cos(a) * rx, y, z + Math.sin(a) * rz);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
    }

    // Find the square under a screen point.
    pickSquare(px, py) {
      for (let sq = 0; sq < 64; sq++) {
        const c = this.sqCenter(sq);
        const pts = [[c.x - 0.5, c.z - 0.5], [c.x + 0.5, c.z - 0.5], [c.x + 0.5, c.z + 0.5], [c.x - 0.5, c.z + 0.5]]
          .map(([x, z]) => this.project(x, 0, z));
        if (pointInPoly(px, py, pts)) return sq;
      }
      return -1;
    }

    drawBackground(ctx, T) {
      const W = this.W, H = this.H;
      if (!this._bg || this._bg.w !== W || this._bg.h !== H) this._bg = makeBackground(W, H, this.dpr);
      ctx.drawImage(this._bg.canvas, 0, 0, W, H);
      // drifting aurora band
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createLinearGradient(0, 0, W, 0);
      const k = (Math.sin(T * 0.15) + 1) / 2;
      g.addColorStop(0, 'rgba(60,160,255,0)');
      g.addColorStop(0.25 + k * 0.1, 'rgba(70,170,255,0.10)');
      g.addColorStop(0.5, 'rgba(120,90,200,0.05)');
      g.addColorStop(0.75 - k * 0.1, 'rgba(255,120,50,0.10)');
      g.addColorStop(1, 'rgba(255,120,50,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.12);
      for (let i = 0; i <= 12; i++) {
        const x = (i / 12) * W;
        ctx.lineTo(x, H * (0.1 + 0.04 * Math.sin(i * 0.9 + T * 0.4)));
      }
      for (let i = 12; i >= 0; i--) {
        const x = (i / 12) * W;
        ctx.lineTo(x, H * (0.26 + 0.05 * Math.sin(i * 0.7 - T * 0.3)));
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    drawBoard(ctx, marks) {
      const T = 0.38; // frame thickness
      // Frame outer slab and its front face
      const fx0 = -0.55, fx1 = 8.55, fz0 = -0.55, fz1 = 8.55;
      const P = (x, y, z) => this.project(x, y, z);
      // side faces
      ctx.fillStyle = '#1d140f';
      for (const xs of [fx0, fx1]) {
        const a = P(xs, 0, fz0), b = P(xs, 0, fz1), c = P(xs, -T, fz1), d = P(xs, -T, fz0);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath(); ctx.fill();
      }
      // front face
      {
        const a = P(fx0, 0, fz0), b = P(fx1, 0, fz0), c = P(fx1, -T, fz0), d = P(fx0, -T, fz0);
        const g = ctx.createLinearGradient(0, a.y, 0, d.y);
        g.addColorStop(0, '#5a3d2b'); g.addColorStop(1, '#22160f');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(232,190,120,0.55)'; ctx.lineWidth = Math.max(1, a.s * 0.012);
        const e = P(fx0, -0.05, fz0), f2 = P(fx1, -0.05, fz0);
        ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(f2.x, f2.y); ctx.stroke();
      }
      // frame top
      {
        const a = P(fx0, 0, fz0), b = P(fx1, 0, fz0), c = P(fx1, 0, fz1), d = P(fx0, 0, fz1);
        const g = ctx.createLinearGradient(0, d.y, 0, a.y);
        g.addColorStop(0, '#3e2a1f'); g.addColorStop(1, '#6b4a34');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath(); ctx.fill();
        // inlay line
        ctx.strokeStyle = 'rgba(240,200,130,0.45)';
        ctx.lineWidth = Math.max(1, a.s * 0.01);
        this.quad(ctx, -0.12, -0.12, 8.12, 8.12, 0);
        ctx.stroke();
      }
      // squares
      for (let f = 0; f < 8; f++) {
        for (let r = 0; r < 8; r++) {
          const light = (f + r) % 2 === 1;
          this.quad(ctx, f, r, f + 1, r + 1, 0);
          ctx.fillStyle = light ? '#cdbf9f' : '#6f5c4e';
          ctx.fill();
        }
      }
      // subtle stone sheen
      {
        const a = P(0, 0, 8), b = P(0, 0, 0);
        const g = ctx.createLinearGradient(0, a.y, 0, b.y);
        g.addColorStop(0, 'rgba(20,20,50,0.28)');
        g.addColorStop(0.6, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(255,230,190,0.08)');
        ctx.fillStyle = g;
        this.quad(ctx, 0, 0, 8, 8, 0);
        ctx.fill();
      }
      // coordinates
      const fs = Math.max(9, P(4, 0, 0).s * 0.2);
      ctx.font = `600 ${fs}px Georgia, serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(240,215,170,0.85)';
      for (let i = 0; i < 8; i++) {
        const file = this.flipped ? 7 - i : i;
        const rank = this.flipped ? 7 - i : i;
        const pf = P(i + 0.5, 0, -0.33);
        ctx.fillText('abcdefgh'[file], pf.x, pf.y);
        const pr = P(-0.3, 0, i + 0.5);
        const s = pr.s / P(4, 0, 0).s;
        ctx.font = `600 ${fs * s}px Georgia, serif`;
        ctx.fillText(String(rank + 1), pr.x, pr.y);
        ctx.font = `600 ${fs}px Georgia, serif`;
      }
      if (marks) this.drawMarks(ctx, marks);
    }

    drawMarks(ctx, m) {
      const sq = (s, color) => {
        const c = this.sqCenter(s);
        this.quad(ctx, c.x - 0.5, c.z - 0.5, c.x + 0.5, c.z + 0.5, 0);
        ctx.fillStyle = color; ctx.fill();
      };
      if (m.last) { sq(m.last.from, 'rgba(255,214,90,0.30)'); sq(m.last.to, 'rgba(255,214,90,0.40)'); }
      if (m.hover >= 0) sq(m.hover, 'rgba(255,255,255,0.12)');
      if (m.selected >= 0) sq(m.selected, 'rgba(90,220,255,0.38)');
      if (m.check >= 0) {
        const c = this.sqCenter(m.check);
        const p = this.project(c.x, 0, c.z);
        const pulse = 0.65 + 0.35 * Math.sin(m.T * 6);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s * 0.75);
        g.addColorStop(0, `rgba(255,40,30,${0.75 * pulse})`);
        g.addColorStop(1, 'rgba(255,40,30,0)');
        ctx.fillStyle = g;
        this.quad(ctx, c.x - 0.5, c.z - 0.5, c.x + 0.5, c.z + 0.5, 0);
        ctx.fill();
      }
      if (m.targets) {
        for (const t of m.targets) {
          const c = this.sqCenter(t.sq);
          if (t.capture) {
            this.groundEllipse(ctx, c.x, c.z, 0.42);
            ctx.strokeStyle = 'rgba(255,110,80,0.85)';
            ctx.lineWidth = Math.max(2, this.project(c.x, 0, c.z).s * 0.06);
            ctx.stroke();
          } else {
            this.groundEllipse(ctx, c.x, c.z, 0.14);
            ctx.fillStyle = t.hover ? 'rgba(120,235,255,0.95)' : 'rgba(80,210,255,0.7)';
            ctx.fill();
          }
        }
      }
    }
  }

  function pointInPoly(x, y, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
      if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }

  function makeBackground(W, H, dpr) {
    const canvas = EF.makeCanvas ? EF.makeCanvas(Math.ceil(W * dpr), Math.ceil(H * dpr)) : null;
    if (!canvas) return { canvas: { width: 1, height: 1 }, w: W, h: H };
    const c = canvas.getContext('2d');
    c.scale(dpr, dpr);
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b0d22');
    g.addColorStop(0.45, '#22204a');
    g.addColorStop(0.75, '#3b2a45');
    g.addColorStop(1, '#1a1218');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // stars
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 160; i++) {
      const x = rnd() * W, y = rnd() * H * 0.55, r = rnd() * 1.3 + 0.2;
      c.fillStyle = `rgba(255,255,255,${0.2 + rnd() * 0.6})`;
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }
    // moon
    const mx = W * 0.82, my = H * 0.13, mr = Math.min(W, H) * 0.045;
    const mg = c.createRadialGradient(mx, my, mr * 0.2, mx, my, mr * 4);
    mg.addColorStop(0, 'rgba(255,245,220,0.35)'); mg.addColorStop(1, 'rgba(255,245,220,0)');
    c.fillStyle = mg; c.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
    c.fillStyle = '#f4ecd6'; c.beginPath(); c.arc(mx, my, mr, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#22204a'; c.beginPath(); c.arc(mx + mr * 0.35, my - mr * 0.15, mr * 0.85, 0, Math.PI * 2); c.fill();
    // mountains: icy on the left, volcanic on the right
    const ridge = (base, amp, col, seedOff, warm) => {
      c.beginPath(); c.moveTo(0, H);
      for (let i = 0; i <= 40; i++) {
        const x = (i / 40) * W;
        const y = H * base - amp * H * (0.5 + 0.5 * Math.sin(i * 0.55 + seedOff) * Math.cos(i * 0.23 + seedOff * 2));
        c.lineTo(x, y);
      }
      c.lineTo(W, H); c.closePath();
      const gg = c.createLinearGradient(0, 0, W, 0);
      gg.addColorStop(0, col[0]); gg.addColorStop(1, col[1]);
      c.fillStyle = gg; c.fill();
      if (warm) {
        // lava glow at the volcanic end
        const lg = c.createRadialGradient(W * 0.93, H * base, 0, W * 0.93, H * base, H * 0.25);
        lg.addColorStop(0, 'rgba(255,110,40,0.35)'); lg.addColorStop(1, 'rgba(255,110,40,0)');
        c.fillStyle = lg; c.fillRect(0, 0, W, H);
      }
    };
    ridge(0.42, 0.14, ['#3d5c86', '#4a2d3a'], 1.3, false);
    ridge(0.5, 0.1, ['#2a3d5e', '#3a1e22'], 4.1, true);
    // snow caps hint on left
    c.globalCompositeOperation = 'lighter';
    const sg = c.createLinearGradient(0, 0, W * 0.5, 0);
    sg.addColorStop(0, 'rgba(180,220,255,0.10)'); sg.addColorStop(1, 'rgba(180,220,255,0)');
    c.fillStyle = sg; c.fillRect(0, H * 0.25, W * 0.5, H * 0.2);
    c.globalCompositeOperation = 'source-over';
    // floor fog
    const fg = c.createLinearGradient(0, H * 0.55, 0, H);
    fg.addColorStop(0, 'rgba(20,14,24,0)'); fg.addColorStop(1, 'rgba(10,6,10,0.85)');
    c.fillStyle = fg; c.fillRect(0, H * 0.55, W, H * 0.45);
    return { canvas, w: W, h: H };
  }

  EF.View = View;
  EF.pointInPoly = pointInPoly;
})();
