/*
 * Draws one frame: sky, board, ground effects, shadows, then beasts, props
 * and particles sorted back to front.
 */
(function () {
  'use strict';
  const G = typeof globalThis !== 'undefined' ? globalThis : self;
  const EF = G.EF || (G.EF = {});

  function create(view, fx) {
    const { SIZE } = EF.Beasts;
    let scratch = null;

    function drawActor(ctx, a, T, dpr) {
      const P = a.pose;
      if (!a.visible || P.alpha <= 0.01) return;
      const pr = view.project(a.x, a.y, a.z);
      const sx = a.facing * Math.max(0.12, a.turn);
      if ((P.tint > 0.01 || P.flash > 0.01) && EF.makeCanvas) {
        // Draw on a scratch canvas so a colour wash only covers the beast.
        const bw = 2.8, bh = 2.2, footY = 1.6;
        const s = pr.s * dpr;
        const W = Math.max(2, Math.min(2048, Math.ceil(bw * s))), H = Math.max(2, Math.min(2048, Math.ceil(bh * s)));
        if (!scratch || scratch.width < W || scratch.height < H) {
          scratch = EF.makeCanvas(Math.max(W, scratch ? scratch.width : 0), Math.max(H, scratch ? scratch.height : 0));
        }
        const g = scratch.getContext('2d');
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
        g.clearRect(0, 0, W + 2, H + 2);
        g.setTransform(s * sx, 0, 0, s, W / 2, footY * s);
        EF.Beasts.drawBeast(g, a.type, a.color, P, T, a.seed);
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalCompositeOperation = 'source-atop';
        if (P.tint > 0.01) { g.globalAlpha = Math.min(1, P.tint); g.fillStyle = P.tintColor || '#ffffff'; g.fillRect(0, 0, W, H); }
        if (P.flash > 0.01) { g.globalAlpha = Math.min(1, P.flash) * 0.8; g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); }
        g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, P.alpha));
        ctx.drawImage(scratch, 0, 0, W, H, pr.x - W / 2 / dpr, pr.y - footY * s / dpr, W / dpr, H / dpr);
        ctx.restore();
        return;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, P.alpha));
      ctx.translate(pr.x, pr.y);
      ctx.scale(pr.s * sx, pr.s);
      EF.Beasts.drawBeast(ctx, a.type, a.color, P, T, a.seed);
      ctx.restore();
    }

    function drawShadow(ctx, x, z, y, r, alpha) {
      const k = 1 / (1 + y * 1.6);
      view.groundEllipse(ctx, x, z, r * (0.7 + 0.3 * k), r * 0.62 * (0.7 + 0.3 * k), 0.002);
      ctx.fillStyle = `rgba(10,6,20,${(0.34 * k * alpha).toFixed(3)})`;
      ctx.fill();
    }

    function drawProp(ctx, p) {
      if (p.kind !== 'boulder' || !p.visible) return;
      const pr = view.project(p.x, p.y, p.z);
      const r = p.r * pr.s;
      ctx.save();
      ctx.translate(pr.x, pr.y);
      const halo = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 2.2);
      halo.addColorStop(0, p.glow); halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45;
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, r * 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      ctx.rotate(p.rot);
      ctx.beginPath();
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2, rr = r * (0.85 + 0.15 * Math.sin(i * 2.7));
        if (i) ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.moveTo(rr, 0);
      }
      ctx.closePath();
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, p.color); g.addColorStop(1, '#1a1418');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = p.glow; ctx.lineWidth = Math.max(1, r * 0.08);
      ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.1); ctx.lineTo(0, r * 0.15); ctx.lineTo(r * 0.4, -r * 0.3); ctx.stroke();
      ctx.restore();
    }

    // state: { actors, props, marks, T, dpr }
    function draw(ctx, st) {
      const T = st.T || 0, dpr = st.dpr || 1;
      const actors = st.actors || [], props = st.props || [];
      view.drawBackground(ctx, T);
      view.drawBoard(ctx, st.marks || null);
      fx.drawDecals(ctx, view);
      for (const a of actors) if (a.visible) drawShadow(ctx, a.x, a.z, a.y, SIZE[a.type].w * 1.05, a.pose.alpha);
      for (const p of props) if (p.visible) drawShadow(ctx, p.x, p.z, p.y, p.r, 0.8);
      const items = [];
      for (const a of actors) if (a.visible) items.push({ d: view.project(a.x, 0, a.z).d - (a.inScene ? 0.001 : 0), draw: (c, t) => drawActor(c, a, t, dpr) });
      for (const p of props) if (p.visible) items.push({ d: view.project(p.x, 0, p.z).d - 0.05, draw: (c) => drawProp(c, p) });
      for (const it of fx.items(view)) items.push(it);
      items.sort((p, q) => q.d - p.d);
      for (const it of items) it.draw(ctx, T);
    }

    return { draw, drawActor };
  }

  EF.Render = { create };
})();
