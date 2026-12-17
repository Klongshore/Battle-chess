const test = require('node:test');
const assert = require('node:assert/strict');
const EF = require('./load');
const { mockContext, mockCanvas } = require('./mockcanvas');
const { Chess, ChessUtil, View, FX, Scenes, Beasts, Render, Anim } = EF;
const sq = ChessUtil.sqIndex;

const problems = [];
EF.makeCanvas = mockCanvas(problems);

function fenFrom(pieces, turn) {
  const rows = [];
  for (let r = 7; r >= 0; r--) {
    let row = '', empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = pieces['abcdefgh'[f] + (r + 1)];
      if (p) { if (empty) row += empty; empty = 0; row += p; } else empty++;
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return rows.join('/') + ' ' + turn + ' - - 0 1';
}

function makeActors(view, chess) {
  const out = [];
  for (let s = 0; s < 64; s++) {
    const p = chess.board[s];
    if (!p) continue;
    const c = view.sqCenter(s);
    const color = ChessUtil.colorOf(p);
    out.push({ piece: p, type: ChessUtil.typeOf(p), color, sq: s, x: c.x, z: c.z, y: 0, facing: color === 'w' ? 1 : -1, turn: 1, pose: Beasts.defaultPose(), visible: true, inScene: false, seed: s });
  }
  return out;
}

function finiteActor(a) {
  for (const k of ['x', 'y', 'z', 'facing', 'turn']) if (!Number.isFinite(a[k])) return k;
  for (const [k, v] of Object.entries(a.pose)) if (typeof v === 'number' && !Number.isFinite(v)) return 'pose.' + k;
  return null;
}

// Plays a move as the app does: build the scene, step it frame by frame,
// draw frames with a stand-in canvas, then finish.
function runMove(fen, move, opts) {
  opts = opts || {};
  const view = new View();
  view.flipped = !!opts.flipped;
  view.resize(800, 600, 1);
  const fx = new FX();
  let actors;
  const sounds = [];
  const S = { view, fx, settings: { battles: opts.battles || 'full', zoom: opts.zoom !== false, speed: 1 }, sfx: (n) => sounds.push(n), allActors: () => actors };
  const chess = new Chess(fen);
  actors = makeActors(view, chess);
  const rec = chess.move(move);
  assert.ok(rec, 'move is legal: ' + JSON.stringify(move));
  const built = Scenes.sceneForMove(S, rec, actors);
  assert.ok(built, 'scene was built');
  const renderer = Render.create(view, fx);
  const ctx = mockContext(problems);
  const before = problems.length;
  const player = new Anim.Player(built.sc.tl, { reset: () => built.sc.reset(), onDone: () => built.sc.end() });
  let frames = 0;
  if (opts.skipAt !== undefined) {
    while (player.t < opts.skipAt && !player.done) player.step(1 / 30);
    player.skip();
  }
  while (!player.done) {
    player.step(1 / 30);
    fx.update(1 / 30);
    view.update(1 / 30, frames / 30);
    if (frames % 3 === 0) renderer.draw(ctx, { actors, props: built.sc.props, marks: null, T: frames / 30, dpr: 1 });
    for (const a of actors) { const bad = finiteActor(a); if (bad) problems.push(`actor ${a.piece} ${bad} not finite`); }
    frames++;
    if (frames > 30 * 20) { problems.push('scene longer than 20 s'); break; }
  }
  const duration = built.sc.tl.duration;
  const mover = built.actor;
  const captured = built.captured;
  actors = built.finish();
  const dest = view.sqCenter(rec.to);
  return { rec, duration, mover, captured, actors, dest, view, sounds, newProblems: problems.slice(before), chess };
}

const DEST = { w: { p: 'e5', n: 'e6', b: 'f6', r: 'd7', q: 'f6', k: 'e5' }, b: { p: 'e4', n: 'e3', b: 'f3', r: 'd2', q: 'f3', k: 'e4' } };

function pairFen(A, D, color) {
  const from = color === 'w' ? 'd4' : 'd5';
  const to = DEST[color][A];
  const pieces = { h1: 'K', h8: 'k', a2: 'P', a7: 'p' };
  pieces[from] = color === 'w' ? A.toUpperCase() : A;
  pieces[to] = color === 'w' ? D : D.toUpperCase();
  if (A === 'k') delete pieces[color === 'w' ? 'h1' : 'h8'];
  return { fen: fenFrom(pieces, color), move: { from: sq(from), to: sq(to) } };
}

for (const color of ['w', 'b']) {
  for (const A of ['p', 'n', 'b', 'r', 'q', 'k']) {
    test(`${color === 'w' ? 'Frost' : 'Ember'} ${Beasts.NAMES[A].beast}, capturing each kind of beast, plays a clean battle and ends on the square`, () => {
      for (const D of ['p', 'n', 'b', 'r', 'q']) {
        const { fen, move } = pairFen(A, D, color);
        const r = runMove(fen, move);
        assert.deepEqual(r.newProblems, [], `${A}x${D}: drawing problems`);
        assert.ok(r.duration > 2 && r.duration < 9, `${A}x${D}: battle lasts ${r.duration.toFixed(2)} s`);
        assert.equal(r.captured.visible, false, `${A}x${D}: defeated beast is gone`);
        assert.ok(!r.actors.includes(r.captured), `${A}x${D}: defeated beast removed`);
        assert.ok(Math.abs(r.mover.x - r.dest.x) < 1e-6 && Math.abs(r.mover.z - r.dest.z) < 1e-6, `${A}x${D}: attacker ends on its square`);
        assert.ok(Math.abs(r.mover.y) < 1e-6, `${A}x${D}: attacker lands`);
        assert.ok(r.sounds.length > 3, `${A}x${D}: battle has sound cues`);
      }
    });
  }
}

test('each attacker and defender pairing, built the same way, gives a different battle', () => {
  const durations = new Map();
  for (const A of ['p', 'n', 'b', 'r', 'q', 'k']) {
    for (const D of ['p', 'n', 'b', 'r', 'q']) {
      const { fen, move } = pairFen(A, D, 'w');
      const r = runMove(fen, move);
      durations.set(A + D, r.sounds.join(','));
    }
  }
  assert.equal(new Set(durations.values()).size, durations.size, 'every pairing has its own sequence of sound cues');
});

test('short battles, when chosen, are shorter than full battles', () => {
  const { fen, move } = pairFen('q', 'n', 'w');
  const full = runMove(fen, move, { battles: 'full' });
  const short = runMove(fen, move, { battles: 'short' });
  assert.ok(short.duration < full.duration);
  assert.deepEqual(short.newProblems, []);
});

test('battles turned off, when a capture is made, still removes the beast quickly', () => {
  const { fen, move } = pairFen('b', 'r', 'w');
  const r = runMove(fen, move, { battles: 'off' });
  assert.ok(r.duration < 2.5);
  assert.equal(r.captured.visible, false);
  assert.deepEqual(r.newProblems, []);
});

test('a battle, when skipped part way through, ends in the same place as one played out', () => {
  const { fen, move } = pairFen('n', 'q', 'w');
  const r = runMove(fen, move, { skipAt: 1.2 });
  assert.equal(r.captured.visible, false);
  assert.ok(Math.abs(r.mover.x - r.dest.x) < 1e-6 && Math.abs(r.mover.z - r.dest.z) < 1e-6);
  assert.deepEqual(r.newProblems, []);
});

test('the battle camera, after a battle, returns to its starting view', () => {
  const { fen, move } = pairFen('k', 'r', 'w');
  const r = runMove(fen, move);
  assert.deepEqual(r.view.cam, Scenes.BASE_CAM);
});

test('every beast, making a quiet move, walks or flies to its square cleanly', () => {
  for (const [p, from, to] of [['P', 'e2', 'e4'], ['N', 'b1', 'c3'], ['B', 'c1', 'g5'], ['R', 'a1', 'a5'], ['Q', 'd1', 'h5'], ['K', 'e1', 'e2']]) {
    const pieces = { e1: 'K', e8: 'k' };
    pieces[from] = p;
    const r = runMove(fenFrom(pieces, 'w'), { from: sq(from), to: sq(to) });
    assert.deepEqual(r.newProblems, [], p + ' move');
    assert.ok(r.duration > 0.3 && r.duration < 4, `${p} move lasts ${r.duration.toFixed(2)} s`);
    assert.ok(Math.abs(r.mover.x - r.dest.x) < 1e-6 && Math.abs(r.mover.z - r.dest.z) < 1e-6, p + ' ends on its square');
  }
});

test('castling on either side, when played, moves the bear and the tortoise together', () => {
  for (const san of ['O-O', 'O-O-O']) {
    const r = runMove('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', san);
    assert.deepEqual(r.newProblems, []);
    const rook = r.actors.find((a) => a.type === 'r' && a.color === 'w' && a.sq === (san === 'O-O' ? sq('f1') : sq('d1')));
    assert.ok(rook, 'the tortoise is on its castled square');
  }
});

test('an en passant capture, when played, defeats the hedgehog beside the attacker', () => {
  const r = runMove('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'exd6');
  assert.deepEqual(r.newProblems, []);
  assert.equal(r.captured.sq, sq('d5'));
  assert.equal(r.captured.visible, false);
});

test('a promotion with a capture, when played, fights and then transforms the hedgehog', () => {
  const r = runMove('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1', { from: sq('a7'), to: sq('b8'), promotion: 'n' });
  assert.deepEqual(r.newProblems, []);
  assert.equal(r.mover.type, 'n');
  assert.equal(r.captured.visible, false);
});

test('a flipped board, when a battle is played, draws cleanly and ends on the square', () => {
  const { fen, move } = pairFen('q', 'b', 'b');
  const r = runMove(fen, move, { flipped: true });
  assert.deepEqual(r.newProblems, []);
  assert.ok(Math.abs(r.mover.x - r.dest.x) < 1e-6);
});

test('a check and a checkmate, when they happen, play their scenes cleanly', () => {
  const view = new View(); view.resize(800, 600, 1);
  const fx = new FX();
  const chess = new Chess();
  for (const m of ['f3', 'e5', 'g4', 'Qh4#']) chess.move(m);
  const actors = makeActors(view, chess);
  const S = { view, fx, settings: { battles: 'full', zoom: true }, sfx: () => {}, allActors: () => actors };
  const king = actors.find((a) => a.type === 'k' && a.color === 'w');
  const renderer = Render.create(view, fx);
  const ctx = mockContext(problems);
  const before = problems.length;
  for (const sc of [Scenes.buildCheck(S, king), Scenes.buildMate(S, king, actors.filter((a) => a.color === 'b'))]) {
    const p = new Anim.Player(sc.tl, { reset: () => sc.reset(), onDone: () => sc.end() });
    let f = 0;
    while (!p.done) { p.step(1 / 30); fx.update(1 / 30); if (f++ % 2 === 0) renderer.draw(ctx, { actors, props: [], marks: null, T: f / 30 }); }
  }
  assert.deepEqual(problems.slice(before), []);
  assert.equal(king.pose.crownOff, 1, 'the defeated sovereign has lost its crown');
});

test('the board with every marker, when drawn, raises no drawing problems', () => {
  const view = new View(); view.resize(500, 900, 2);
  const fx = new FX();
  const chess = new Chess();
  const actors = makeActors(view, chess);
  const ctx = mockContext(problems);
  const before = problems.length;
  Render.create(view, fx).draw(ctx, { actors, props: [], marks: { T: 1, hover: 12, selected: 12, check: 4, last: { from: 52, to: 36 }, targets: [{ sq: 20 }, { sq: 28, capture: true, hover: true }] }, T: 1, dpr: 2 });
  assert.deepEqual(problems.slice(before), []);
  // every square can be found again from its centre on screen
  for (let s = 0; s < 64; s++) {
    const c = view.sqCenter(s);
    const p = view.project(c.x, 0, c.z);
    assert.equal(view.pickSquare(p.x, p.y), s);
  }
});
