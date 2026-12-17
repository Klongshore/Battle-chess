// A stand-in for a browser 2D canvas context. It records any call that a
// real browser would reject or draw wrongly: non-finite numbers, and
// negative radii (which throw in browsers).
function mockContext(problems) {
  const grad = {
    addColorStop(o) { if (!(o >= 0 && o <= 1)) problems.push('addColorStop offset ' + o); },
  };
  const check = (name, args) => {
    for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) { problems.push(name + ' got ' + a); return; }
  };
  const state = {
    globalAlpha: 1, lineWidth: 1, globalCompositeOperation: 'source-over', fillStyle: '#000', strokeStyle: '#000',
    font: '10px sans-serif', textAlign: 'left', textBaseline: 'alphabetic', lineCap: 'butt', lineJoin: 'miter',
    canvas: { width: 800, height: 600 }, calls: 0,
  };
  const special = {
    createRadialGradient: (...a) => { check('createRadialGradient', a); if (a[2] < 0 || a[5] < 0) problems.push('createRadialGradient negative radius'); return grad; },
    createLinearGradient: (...a) => { check('createLinearGradient', a); return grad; },
    arc: (...a) => { check('arc', a); if (a[2] < 0) problems.push('arc negative radius ' + a[2]); },
    ellipse: (...a) => { check('ellipse', a); if (a[2] < 0 || a[3] < 0) problems.push('ellipse negative radius ' + a[2] + ',' + a[3]); },
    measureText: () => ({ width: 10 }),
  };
  return new Proxy(state, {
    get(t, k) {
      if (k in special) { t.calls++; return special[k]; }
      if (k in t) return t[k];
      return (...a) => { t.calls++; check(String(k), a); };
    },
    set(t, k, v) {
      if (typeof v === 'number' && !Number.isFinite(v)) problems.push('set ' + String(k) + ' = ' + v);
      t[k] = v;
      return true;
    },
  });
}

function mockCanvas(problems) {
  return (w, h) => {
    const ctx = mockContext(problems);
    return { width: w, height: h, getContext: () => ctx };
  };
}

module.exports = { mockContext, mockCanvas };
