/*
 * Particles and ground effects in world space.
 */
(function () {
  'use strict';
  const G = typeof globalThis !== 'undefined' ? globalThis : self;
  const EF = G.EF || (G.EF = {});
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);

  const KINDS = {
    spark: { add: true, g: -0.2, drag: 2.5 },
    mote: { add: true, g: -0.6, drag: 1.2 },
    flame: { add: true, g: -1.2, drag: 3 },
    frost: { add: true, g: -0.1, drag: 3.2 },
    beam: { add: true, g: 0, drag: 0 },
    shard: { add: false, g: 6, drag: 0.4, bounce: 0.35 },
    chunk: { add: false, g: 7, drag: 0.3, bounce: 0.3 },
    ash: { add: false, g: 0.25, drag: 1.5 },
    smoke: { add: false, g: -0.5, drag: 1.4 },
    dust: { add: false, g: -0.15, drag: 3 },
    feather: { add: false, g: 0.5, drag: 2.5 },
    star: { add: true, g: 0, drag: 0 },
    crown: { add: false, g: 6, drag: 0.2, bounce: 0.45 },
    flag: { add: false, g: 2.5, drag: 1.5, bounce: 0.1 },
    snow: { add: false, g: 0.08, drag: 0.5 },
    ember: { add: true, g: -0.25, drag: 0.6 },
  };

  class FX {
    constructor() { this.parts = []; this.decals = []; this.max = 900; }
    clear() { this.parts.length = 0; this.decals.length = 0; }

    spawn(kind, x, y, z, o) {
      o = o || {};
      if (this.parts.length >= this.max) this.parts.shift();
      const k = KINDS[kind] || {};
      const p = {
        kind, x, y, z,
        vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0,
        life: o.life || 1, age: 0,
        size: o.size || 0.05, grow: o.grow || 0,
        color: o.color || '#ffffff', color2: o.color2 || null,
        rot: o.rot !== undefined ? o.rot : rand(0, TAU), vr: o.vr !== undefined ? o.vr : rand(-6, 6),
        g: o.g !== undefined ? o.g : (k.g || 0), drag: o.drag !== undefined ? o.drag : (k.drag || 0),
        bounce: o.bounce !== undefined ? o.bounce : k.bounce, add: k.add, pal: o.pal || null,
        sway: rand(0, TAU), ground: o.ground || 0,
      };
      this.parts.push(p);
      return p;
    }

    // Spray n particles from a point in a cone/sphere.
    burst(kind, x, y, z, n, o) {
      o = o || {};
      const sp = o.speed || 1;
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU), up = o.up !== undefined ? o.up : 0.6;
        const s = sp * rand(0.4, 1);
        const dir = o.dir || 0;
        this.spawn(kind, x + rand(-1, 1) * (o.jitter || 0), y + rand(-1, 1) * (o.jitter || 0) * 0.6, z + rand(-1, 1) * (o.jitter || 0) * 0.4, Object.assign({}, o, {
          vx: Math.cos(a) * s * (1 - Math.abs(dir) * 0.5) + dir * s,
          vy: rand(0.2, 1) * s * up * 2 + (o.vy || 0),
          vz: Math.sin(a) * s * 0.5,
          life: (o.life || 1) * rand(0.6, 1.2),
          size: (o.size || 0.05) * rand(0.6, 1.3),
        }));
      }
    }

    decal(kind, x, z, o) {
      o = o || {};
      this.decals.push({ kind, x, z, age: 0, life: o.life || 1, r0: o.r0 || 0.1, r1: o.r1 || 1, color: o.color || '#ffffff', w: o.w || 0.05, glyph: o.glyph || 0 });
    }

    update(dt) {
      const ps = this.parts;
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.age += dt;
        if (p.age >= p.life) { ps.splice(i, 1); continue; }
        const d = Math.exp(-p.drag * dt);
        p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.g * dt;
        if (p.kind === 'feather' || p.kind === 'ash' || p.kind === 'snow') { p.x += Math.sin(p.age * 3 + p.sway) * dt * 0.25; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.rot += p.vr * dt;
        p.size += p.grow * dt;
        if (p.bounce !== undefined && p.y < p.ground) {
          p.y = p.ground; p.vy = -p.vy * p.bounce; p.vx *= 0.6; p.vz *= 0.6; p.vr *= 0.5;
          if (Math.abs(p.vy) < 0.25) { p.vy = 0; p.g = 0; p.vr = 0; }
        }
      }
      for (let i = this.decals.length - 1; i >= 0; i--) {
        const d = this.decals[i];
        d.age += dt;
        if (d.age >= d.life) this.decals.splice(i, 1);
      }
    }

    drawDecals(ctx, view) {
      for (const d of this.decals) {
        const t = d.age / d.life;
        ctx.save();
        if (d.kind === 'ring') {
          const r = d.r0 + (d.r1 - d.r0) * (1 - Math.pow(1 - t, 2));
          view.groundEllipse(ctx, d.x, d.z, r);
          ctx.strokeStyle = d.color; ctx.globalAlpha = (1 - t) * 0.9;
          ctx.lineWidth = Math.max(1, view.project(d.x, 0, d.z).s * d.w * (1 - t * 0.6));
          ctx.stroke();
        } else if (d.kind === 'glow' || d.kind === 'scorch') {
          const p = view.project(d.x, 0, d.z);
          const r = p.s * (d.r0 + (d.r1 - d.r0) * t);
          const a = d.kind === 'glow' ? Math.sin(Math.PI * t) : (1 - t);
          ctx.globalAlpha = a;
          if (d.kind === 'glow') ctx.globalCompositeOperation = 'lighter';
          ctx.translate(p.x, p.y); ctx.scale(1, 0.45);
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
          g.addColorStop(0, d.color); g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
        } else if (d.kind === 'rune') {
          const p = view.project(d.x, 0, d.z);
          const a = Math.min(1, t * 5) * Math.min(1, (1 - t) * 4);
          const r = p.s * d.r1;
          ctx.globalAlpha = a; ctx.globalCompositeOperation = 'lighter';
          ctx.translate(p.x, p.y); ctx.scale(1, 0.42); ctx.rotate(d.age * 1.6);
          ctx.strokeStyle = d.color; ctx.lineWidth = Math.max(1.5, p.s * 0.025);
          ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
          ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, TAU); ctx.stroke();
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a1 = i / 6 * TAU, a2 = ((i + 2) % 6) / 6 * TAU;
            ctx.moveTo(Math.cos(a1) * r * 0.72, Math.sin(a1) * r * 0.72); ctx.lineTo(Math.cos(a2) * r * 0.72, Math.sin(a2) * r * 0.72);
          }
          ctx.stroke();
          for (let i = 0; i < 12; i++) {
            const a1 = i / 12 * TAU;
            ctx.save(); ctx.translate(Math.cos(a1) * r * 0.86, Math.sin(a1) * r * 0.86); ctx.rotate(a1);
            ctx.beginPath(); ctx.moveTo(-r * 0.04, -r * 0.05); ctx.lineTo(0, r * 0.05); ctx.lineTo(r * 0.04, -r * 0.05); ctx.stroke();
            ctx.restore();
          }
        }
        ctx.restore();
      }
    }

    // Returns draw items {d, draw} for depth sorting with the beasts.
    items(view) {
      const out = [];
      for (const p of this.parts) {
        const pr = view.project(p.x, p.y, p.z);
        out.push({ d: pr.d, draw: (ctx, T) => drawPart(ctx, p, pr, view, T) });
      }
      return out;
    }
  }

  function drawPart(ctx, p, pr, view, T) {
    const t = p.age / p.life;
    const s = pr.s * p.size;
    if (s < 0.2) return;
    ctx.save();
    ctx.translate(pr.x, pr.y);
    switch (p.kind) {
      case 'spark': case 'mote': case 'ember': {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (1 - t) * (p.kind === 'ember' ? 0.5 + 0.5 * Math.sin(T * 9 + p.sway) : 1);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 2.2);
        g.addColorStop(0, p.color); g.addColorStop(0.35, p.color); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, s * 2.2, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.globalAlpha *= 0.8; ctx.beginPath(); ctx.arc(0, 0, s * 0.45, 0, TAU); ctx.fill();
        break;
      }
      case 'flame': case 'frost': {
        ctx.globalCompositeOperation = 'lighter';
        const a = (1 - t);
        ctx.globalAlpha = a * 0.85;
        const r = s * (1 + t * 1.6);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        if (p.kind === 'flame') {
          g.addColorStop(0, t < 0.3 ? '#fff3c0' : '#ffb040'); g.addColorStop(0.45, t < 0.5 ? '#ff7a1a' : '#c0300c'); g.addColorStop(1, 'rgba(120,20,0,0)');
        } else {
          g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, t < 0.5 ? '#9fe8ff' : '#4fa8e8'); g.addColorStop(1, 'rgba(40,120,220,0)');
        }
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
        break;
      }
      case 'beam': {
        ctx.globalCompositeOperation = 'lighter';
        const a = Math.sin(Math.PI * t);
        const h = pr.s * 3.2, w = s * (1 + 0.2 * Math.sin(T * 30));
        const g = ctx.createLinearGradient(-w, 0, w, 0);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, p.color); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = a; ctx.fillStyle = g; ctx.fillRect(-w, -h, w * 2, h);
        ctx.fillStyle = '#ffffff'; ctx.globalAlpha = a * 0.8; ctx.fillRect(-w * 0.18, -h, w * 0.36, h);
        break;
      }
      case 'shard': {
        ctx.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1;
        ctx.rotate(p.rot);
        ctx.beginPath(); ctx.moveTo(-s * 0.6, s * 0.5); ctx.lineTo(0, -s); ctx.lineTo(s * 0.7, s * 0.4); ctx.closePath();
        ctx.fillStyle = p.color; ctx.fill();
        ctx.strokeStyle = p.color2 || 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(0.8, s * 0.15); ctx.stroke();
        break;
      }
      case 'chunk': {
        ctx.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1;
        ctx.rotate(p.rot);
        ctx.beginPath(); ctx.moveTo(-s, -s * 0.3); ctx.lineTo(-s * 0.2, -s); ctx.lineTo(s * 0.9, -s * 0.4); ctx.lineTo(s * 0.6, s * 0.7); ctx.lineTo(-s * 0.5, s * 0.8); ctx.closePath();
        ctx.fillStyle = p.color; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = Math.max(0.8, s * 0.12); ctx.stroke();
        if (p.color2) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = p.color2; ctx.globalAlpha *= 0.5; ctx.fill(); }
        break;
      }
      case 'ash': {
        ctx.globalAlpha = 1 - t; ctx.rotate(p.rot);
        ctx.fillStyle = p.color; ctx.fillRect(-s / 2, -s / 3, s, s * 0.66);
        break;
      }
      case 'smoke': case 'dust': {
        ctx.globalAlpha = (1 - t) * (p.kind === 'dust' ? 0.55 : 0.6);
        const r = s * (1 + t * 1.5);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, p.color); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
        break;
      }
      case 'feather': {
        ctx.globalAlpha = t > 0.75 ? (1 - t) / 0.25 : 1;
        ctx.rotate(p.rot * 0.4 + Math.sin(p.age * 4 + p.sway) * 0.6);
        ctx.beginPath(); ctx.ellipse(0, 0, s, s * 0.32, 0, 0, TAU);
        ctx.fillStyle = p.color; ctx.fill();
        ctx.strokeStyle = p.color2 || 'rgba(0,0,0,0.5)'; ctx.lineWidth = Math.max(0.6, s * 0.08);
        ctx.beginPath(); ctx.moveTo(-s * 1.1, 0); ctx.lineTo(s, 0); ctx.stroke();
        break;
      }
      case 'snow': {
        ctx.globalAlpha = Math.min(1, (1 - t) * 3) * 0.8;
        ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill();
        break;
      }
      case 'star': {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(1, (1 - t) * 3);
        ctx.rotate(p.rot);
        ctx.beginPath();
        for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - Math.PI / 2, r = i % 2 ? s * 0.45 : s; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        ctx.closePath(); ctx.fillStyle = p.color; ctx.fill();
        break;
      }
      case 'crown': {
        ctx.globalAlpha = t > 0.8 ? (1 - t) / 0.2 : 1;
        ctx.rotate(p.rot);
        ctx.scale(pr.s, pr.s);
        if (EF.Beasts && p.pal) EF.Beasts.drawCrown(ctx, p.pal);
        break;
      }
      case 'flag': {
        ctx.globalAlpha = t > 0.8 ? (1 - t) / 0.2 : 1;
        ctx.rotate(p.rot * 0.3);
        ctx.scale(pr.s, pr.s);
        if (EF.Beasts && p.pal) {
          ctx.strokeStyle = p.pal.line; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.moveTo(0, 0.07); ctx.lineTo(0, -0.08); ctx.stroke();
          EF.Beasts.drawPennant(ctx, p.pal, p.age * 2, 0, -0.08);
        }
        break;
      }
      default:
        break;
    }
    ctx.restore();
  }

  EF.FX = FX;
})();
