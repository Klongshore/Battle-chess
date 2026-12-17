const test = require('node:test');
const assert = require('node:assert/strict');
const EF = require('./load');
const { Chess, ChessUtil } = EF;
const sq = ChessUtil.sqIndex;

const KIWIPETE = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';

function play(c, list) { for (const m of list) assert.ok(c.move(m), `move ${m} should be legal`); }

test('start position, counting moves to depth 4, matches the known totals', () => {
  const c = new Chess();
  assert.deepEqual([1, 2, 3, 4].map((d) => c.perft(d)), [20, 400, 8902, 197281]);
});

test('Kiwipete position, counting moves to depth 3, matches the known totals', () => {
  const c = new Chess(KIWIPETE);
  assert.deepEqual([1, 2, 3].map((d) => c.perft(d)), [48, 2039, 97862]);
});

test('endgame and promotion test positions, counting moves, match the known totals', () => {
  assert.deepEqual([1, 2, 3, 4].map((d) => new Chess('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1').perft(d)), [14, 191, 2812, 43238]);
  assert.deepEqual([1, 2, 3].map((d) => new Chess('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1').perft(d)), [6, 264, 9467]);
  assert.deepEqual([1, 2, 3].map((d) => new Chess('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8').perft(d)), [44, 1486, 62379]);
});

test('a position, written out as FEN and loaded again, stays the same', () => {
  for (const f of [ChessUtil.START_FEN, KIWIPETE, '8/8/8/3k4/8/8/4K3/8 b - - 12 40']) assert.equal(new Chess(f).fen(), f);
});

test('kingside castling with a clear path, when played, moves king and rook', () => {
  const c = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const m = c.move('O-O');
  assert.ok(m);
  assert.equal(c.get(sq('g1')), 'K');
  assert.equal(c.get(sq('f1')), 'R');
  assert.equal(c.get(sq('h1')), null);
  assert.equal(m.san, 'O-O');
});

test('queenside castling, when played by black, moves king and rook', () => {
  const c = new Chess('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1');
  assert.ok(c.move('O-O-O'));
  assert.equal(c.get(sq('c8')), 'k');
  assert.equal(c.get(sq('d8')), 'r');
});

test('castling through an attacked square, when tried, is refused', () => {
  const c = new Chess('4k3/8/8/8/8/8/5r2/4K2R w K - 0 1');
  assert.equal(c.move('O-O'), null);
});

test('castling while in check, when tried, is refused', () => {
  const c = new Chess('4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1');
  assert.equal(c.move('O-O'), null);
  assert.equal(c.move('O-O-O'), null);
});

test('a rook that has moved, when castling on its side later, is refused', () => {
  const c = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  play(c, ['Rh2', 'Ra7', 'Rh1', 'Ra8']);
  assert.equal(c.move('O-O'), null);
  assert.ok(c.move('O-O-O'));
});

test('a pawn that just moved two squares, when captured en passant, disappears from its square', () => {
  const c = new Chess();
  play(c, ['e4', 'a6', 'e5', 'd5']);
  const m = c.move('exd6');
  assert.ok(m);
  assert.ok(m.flags & ChessUtil.FLAG.EP);
  assert.equal(c.get(sq('d5')), null);
  assert.equal(c.get(sq('d6')), 'P');
});

test('an en passant chance, when not taken at once, is gone the move after', () => {
  const c = new Chess();
  play(c, ['e4', 'a6', 'e5', 'd5', 'Nf3', 'h6']);
  assert.equal(c.move('exd6'), null);
});

test('en passant that would expose the king, when tried, is refused', () => {
  const c = new Chess('8/8/8/K2pP2r/8/8/8/7k w - d6 0 1');
  assert.equal(c.move('exd6'), null);
});

test('a pawn reaching the last rank, when promoted to each piece, becomes that piece', () => {
  for (const p of ['q', 'r', 'b', 'n']) {
    const c = new Chess('8/P7/8/8/8/8/8/k6K w - - 0 1');
    const m = c.move({ from: sq('a7'), to: sq('a8'), promotion: p });
    assert.ok(m);
    assert.equal(c.get(sq('a8')), p.toUpperCase());
    assert.equal(m.san.startsWith('a8=' + p.toUpperCase()), true);
  }
});

test('a promotion with no piece chosen, when played, becomes a queen', () => {
  const c = new Chess('8/P7/8/8/8/8/8/k6K w - - 0 1');
  assert.ok(c.move('a7a8'));
  assert.equal(c.get(sq('a8')), 'Q');
});

test("fool's mate, when played out, is checkmate for black", () => {
  const c = new Chess();
  play(c, ['f3', 'e5', 'g4', 'Qh4#']);
  assert.ok(c.isCheckmate());
  assert.deepEqual(c.result(), { over: true, winner: 'b', reason: 'checkmate' });
});

test('a king with no moves and not in check, when it is its turn, is stalemate', () => {
  const c = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.ok(c.isStalemate());
  assert.deepEqual(c.result(), { over: true, winner: null, reason: 'stalemate' });
});

test('a move that leaves its own king in check, when tried, is refused', () => {
  const k = new Chess('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1');
  assert.equal(k.move('Kf2'), null);
  assert.equal(k.move('Kd2'), null);
  const p = new Chess('4k3/4r3/8/8/8/8/4B3/4K3 w - - 0 1');
  assert.equal(p.move('Bd3'), null);
});

test('one hundred half-moves without a capture or pawn move, when reached, is a draw', () => {
  const c = new Chess('4k3/8/8/8/8/8/8/4K2R w - - 99 80');
  assert.equal(c.result().over, false);
  assert.ok(c.move('Rh2'));
  assert.ok(c.isFiftyMove());
  assert.deepEqual(c.result(), { over: true, winner: null, reason: 'fifty-move rule' });
});

test('the same position three times, when reached, is a draw by repetition', () => {
  const c = new Chess();
  play(c, ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1']);
  assert.equal(c.isThreefold(), false);
  assert.ok(c.move('Ng8'));
  assert.ok(c.isThreefold());
  assert.equal(c.result().reason, 'threefold repetition');
});

test('only kings and at most one minor piece, when on the board, is a draw', () => {
  assert.ok(new Chess('8/8/8/3k4/8/8/4K3/8 w - - 0 1').isInsufficientMaterial());
  assert.ok(new Chess('8/8/8/3k4/8/8/4KB2/8 w - - 0 1').isInsufficientMaterial());
  assert.ok(new Chess('8/8/8/3k4/8/8/4KN2/8 w - - 0 1').isInsufficientMaterial());
  assert.equal(new Chess('8/8/8/3k4/8/8/4KP2/8 w - - 0 1').isInsufficientMaterial(), false);
  assert.equal(new Chess('8/8/8/3k4/8/8/3NKN2/8 w - - 0 1').isInsufficientMaterial(), false);
});

test('bishops all on squares of one colour, when only they remain, is a draw', () => {
  assert.ok(new Chess('8/8/8/3kb3/8/8/4KB2/8 w - - 0 1').isInsufficientMaterial());
  assert.equal(new Chess('8/8/8/3k1b2/8/8/4KB2/8 w - - 0 1').isInsufficientMaterial(), false);
});

test('two knights that can reach the same square, when one moves, get a file in the notation', () => {
  const c = new Chess('4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1');
  const m = c.move({ from: sq('b1'), to: sq('d2') });
  assert.equal(m.san, 'Nbd2');
});

test('a move that gives check, when written in notation, ends with a plus', () => {
  const c = new Chess();
  play(c, ['e4', 'f6']);
  assert.equal(c.move('Qh5').san, 'Qh5+');
});

test('a played move, when undone, restores the earlier position exactly', () => {
  const c = new Chess(KIWIPETE);
  const before = c.fen(), h = c.hash;
  for (const m of c.moves()) {
    assert.ok(c.move(m));
    c.undo();
    assert.equal(c.fen(), before);
    assert.equal(c.hash, h);
  }
});

test('the incremental position key, after many moves, equals a fresh computation', () => {
  const c = new Chess();
  play(c, ['e4', 'd5', 'exd5', 'Nf6', 'Bb5+', 'c6', 'dxc6', 'Qb6', 'cxb7', 'Nbd7', 'bxa8=Q', 'Qxb5', 'Nf3', 'e5', 'd3', 'Bd6', 'O-O']);
  const fresh = new Chess(c.fen());
  assert.equal(c.hash, fresh.hash);
});
