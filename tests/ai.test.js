const test = require('node:test');
const assert = require('node:assert/strict');
const EF = require('./load');
const { Chess, AI, ChessUtil } = EF;
const sq = ChessUtil.sqIndex;

function legal(fen, mv) {
  const c = new Chess(fen);
  return !!c.move({ from: mv.from, to: mv.to, promotion: mv.promotion || undefined });
}

test('every difficulty level, asked for a move from the start, returns a legal move', () => {
  AI.LEVELS.forEach((lv, i) => {
    const r = AI.bestMove(ChessUtil.START_FEN, i, { timeMs: 300 });
    assert.ok(r && r.move, `${lv.name} returned a move`);
    assert.ok(legal(ChessUtil.START_FEN, r.move), `${lv.name} move is legal`);
  });
});

test('a mate in one on the board, at a strong level, is found', () => {
  const fen = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';
  const r = AI.bestMove(fen, 3, { timeMs: 800 });
  assert.equal(r.move.from, sq('a1'));
  assert.equal(r.move.to, sq('a8'));
});

test('a queen left hanging, at a medium level, is captured', () => {
  const fen = '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1';
  const r = AI.bestMove(fen, 2, { timeMs: 500 });
  assert.equal(r.move.from, sq('d1'));
  assert.equal(r.move.to, sq('d5'));
});

test('a side about to be mated, at a strong level, plays the only defence', () => {
  // Black threatens Qxh2#; the only way to stop it with material intact is to cover h2.
  const fen = '6k1/5ppp/8/8/8/6Pq/5P1P/5RK1 w - - 0 1';
  const r = AI.bestMove(fen, 3, { timeMs: 800 });
  const c = new Chess(fen);
  c.move(r.move);
  const replies = c.moves().filter((m) => { c.makeMove(m); const mate = c.moves().length === 0 && c.inCheck(); c.unmakeMove(); return mate; });
  assert.equal(replies.length, 0, 'the chosen move leaves no mate in one');
});

test('a position with one legal move, at any level, plays that move', () => {
  const fen = '7k/8/8/8/8/8/1r6/K7 w - - 0 1';
  const only = new Chess(fen).moves();
  assert.equal(only.length, 1);
  const r = AI.bestMove(fen, 4, { timeMs: 500 });
  assert.equal(r.move.to, only[0].to);
});
