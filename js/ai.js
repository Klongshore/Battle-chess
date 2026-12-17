/*
 * Emberfrost computer opponent: alpha-beta search with quiescence,
 * transposition table, killer/history move ordering and piece-square tables.
 */
(function () {
  'use strict';
  const G = typeof globalThis !== 'undefined' ? globalThis : self;
  const EF = G.EF || (G.EF = {});
  const { FLAG, typeOf, colorOf } = EF.ChessUtil;

  const VAL = { p: 100, n: 320, b: 335, r: 500, q: 920, k: 0 };
  // Tables written from White's view, rank 8 first (index 0 = a8).
  const PST = {
    p: [
      0, 0, 0, 0, 0, 0, 0, 0,
      50, 50, 50, 50, 50, 50, 50, 50,
      12, 12, 22, 32, 32, 22, 12, 12,
      6, 6, 12, 27, 27, 12, 6, 6,
      0, 0, 0, 22, 22, 0, 0, 0,
      5, -5, -10, 0, 0, -10, -5, 5,
      5, 10, 10, -22, -22, 10, 10, 5,
      0, 0, 0, 0, 0, 0, 0, 0],
    n: [
      -50, -40, -30, -30, -30, -30, -40, -50,
      -40, -20, 0, 0, 0, 0, -20, -40,
      -30, 0, 10, 15, 15, 10, 0, -30,
      -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30,
      -30, 5, 10, 15, 15, 10, 5, -30,
      -40, -20, 0, 5, 5, 0, -20, -40,
      -50, -40, -30, -30, -30, -30, -40, -50],
    b: [
      -20, -10, -10, -10, -10, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 10, 10, 5, 0, -10,
      -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10,
      -10, 10, 10, 10, 10, 10, 10, -10,
      -10, 5, 0, 0, 0, 0, 5, -10,
      -20, -10, -10, -10, -10, -10, -10, -20],
    r: [
      0, 0, 0, 0, 0, 0, 0, 0,
      5, 10, 10, 10, 10, 10, 10, 5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      0, 0, 0, 5, 5, 0, 0, 0],
    q: [
      -20, -10, -10, -5, -5, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 5, 5, 5, 0, -10,
      -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5,
      -10, 5, 5, 5, 5, 5, 0, -10,
      -10, 0, 5, 0, 0, 0, 0, -10,
      -20, -10, -10, -5, -5, -10, -10, -20],
    k: [
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -20, -30, -30, -40, -40, -30, -30, -20,
      -10, -20, -20, -20, -20, -20, -20, -10,
      20, 20, 0, 0, 0, 0, 20, 20,
      20, 30, 10, 0, 0, 10, 30, 20],
    ke: [
      -50, -40, -30, -20, -20, -30, -40, -50,
      -30, -20, -10, 0, 0, -10, -20, -30,
      -30, -10, 20, 30, 30, 20, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 20, 30, 30, 20, -10, -30,
      -30, -30, 0, 0, 0, 0, -30, -30,
      -50, -30, -30, -30, -30, -30, -30, -50],
  };
  function pstIndex(sq, color) {
    const f = sq & 7, r = sq >> 3;
    return color === 'w' ? (7 - r) * 8 + f : r * 8 + f;
  }

  // Static evaluation from the side to move's point of view.
  function evaluate(chess) {
    const b = chess.board;
    let mg = 0, nonPawn = 0;
    let wb = 0, bb = 0;
    for (let s = 0; s < 64; s++) {
      const p = b[s];
      if (!p) continue;
      const t = typeOf(p);
      if (t !== 'p' && t !== 'k') nonPawn += VAL[t];
    }
    const endgame = nonPawn <= 1300;
    for (let s = 0; s < 64; s++) {
      const p = b[s];
      if (!p) continue;
      const t = typeOf(p), c = colorOf(p);
      const table = t === 'k' && endgame ? PST.ke : PST[t];
      const v = VAL[t] + table[pstIndex(s, c)];
      if (c === 'w') { mg += v; if (t === 'b') wb++; } else { mg -= v; if (t === 'b') bb++; }
    }
    if (wb >= 2) mg += 30;
    if (bb >= 2) mg -= 30;
    return chess.turn === 'w' ? mg : -mg;
  }

  const MATE = 100000;
  const TT_SIZE = 1 << 18;
  const TT_EXACT = 1, TT_LOWER = 2, TT_UPPER = 3;

  function encode(m) { return m.from | (m.to << 6) | ((m.promotion ? 'qrbn'.indexOf(m.promotion) + 1 : 0) << 12); }

  class Searcher {
    constructor() {
      this.ttKey = new Int32Array(TT_SIZE);
      this.ttH2 = new Int32Array(TT_SIZE);
      this.ttDepth = new Int8Array(TT_SIZE);
      this.ttFlag = new Int8Array(TT_SIZE);
      this.ttScore = new Int32Array(TT_SIZE);
      this.ttMove = new Int32Array(TT_SIZE);
    }

    order(chess, moves, ply, ttMove) {
      const killers = this.killers[ply] || [];
      for (const m of moves) {
        let s = 0;
        const code = encode(m);
        if (code === ttMove) s = 1e7;
        else if (m.flags & FLAG.CAPTURE) s = 1e6 + 10 * VAL[typeOf(m.captured)] - VAL[typeOf(m.piece)];
        else if (m.flags & FLAG.PROMO) s = 9e5;
        else if (killers[0] === code) s = 8e5;
        else if (killers[1] === code) s = 7e5;
        else s = this.history[(m.from << 6) | m.to] || 0;
        if (m.promotion === 'q') s += 5e5;
        m._s = s;
      }
      moves.sort((a, b) => b._s - a._s);
      return moves;
    }

    timeUp() {
      if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline) this.stopped = true;
      return this.stopped;
    }

    quiesce(chess, alpha, beta, ply) {
      if (this.timeUp()) return 0;
      const stand = evaluate(chess);
      if (stand >= beta) return beta;
      if (stand > alpha) alpha = stand;
      if (ply > 30) return stand;
      const us = chess.turn, them = us === 'w' ? 'b' : 'w';
      const moves = this.order(chess, chess.pseudoMoves(true), ply, -1);
      for (const m of moves) {
        if (m.captured && stand + VAL[typeOf(m.captured)] + 200 < alpha && !(m.flags & FLAG.PROMO)) continue;
        chess.makeMove(m);
        if (chess.attacked(chess.kingSq[us], them)) { chess.unmakeMove(); continue; }
        const sc = -this.quiesce(chess, -beta, -alpha, ply + 1);
        chess.unmakeMove();
        if (this.stopped) return 0;
        if (sc >= beta) return beta;
        if (sc > alpha) alpha = sc;
      }
      return alpha;
    }

    search(chess, depth, alpha, beta, ply) {
      if (this.timeUp()) return 0;
      if (ply > 0) {
        if (chess.half >= 100) return 0;
        // repetition along the path or with game history
        const key = chess.hash;
        for (let i = this.path.length - 3; i >= 0; i -= 2) if (this.path[i] === key) return 0;
      }
      const inCheck = chess.inCheck();
      if (inCheck) depth++;
      if (depth <= 0) return this.quiesce(chess, alpha, beta, ply);

      const idx = chess.hash & (TT_SIZE - 1);
      let ttMove = -1;
      if (this.ttKey[idx] === chess.hash && this.ttH2[idx] === chess.h2) {
        ttMove = this.ttMove[idx];
        if (ply > 0 && this.ttDepth[idx] >= depth) {
          let sc = this.ttScore[idx];
          if (sc > MATE - 500) sc -= ply; else if (sc < -MATE + 500) sc += ply;
          const fl = this.ttFlag[idx];
          if (fl === TT_EXACT) return sc;
          if (fl === TT_LOWER && sc >= beta) return sc;
          if (fl === TT_UPPER && sc <= alpha) return sc;
        }
      }

      const us = chess.turn, them = us === 'w' ? 'b' : 'w';
      const moves = this.order(chess, chess.pseudoMoves(false), ply, ttMove);
      let best = -Infinity, bestMove = null, legal = 0;
      const a0 = alpha;
      for (const m of moves) {
        chess.makeMove(m);
        if (chess.attacked(chess.kingSq[us], them)) { chess.unmakeMove(); continue; }
        legal++;
        this.path.push(chess.hash);
        let sc;
        if (legal === 1) sc = -this.search(chess, depth - 1, -beta, -alpha, ply + 1);
        else {
          // late move reduction for quiet moves
          let r = 0;
          if (depth >= 3 && legal > 4 && !inCheck && !m.captured && !m.promotion) r = 1;
          sc = -this.search(chess, depth - 1 - r, -alpha - 1, -alpha, ply + 1);
          if (sc > alpha && (r || sc < beta)) sc = -this.search(chess, depth - 1, -beta, -alpha, ply + 1);
        }
        this.path.pop();
        chess.unmakeMove();
        if (this.stopped) return 0;
        if (sc > best) { best = sc; bestMove = m; }
        if (sc > alpha) alpha = sc;
        if (alpha >= beta) {
          if (!m.captured) {
            const code = encode(m);
            const k = this.killers[ply] || (this.killers[ply] = [0, 0]);
            if (k[0] !== code) { k[1] = k[0]; k[0] = code; }
            const hi = (m.from << 6) | m.to;
            this.history[hi] = (this.history[hi] || 0) + depth * depth;
          }
          break;
        }
      }
      if (legal === 0) return inCheck ? -MATE + ply : 0;
      let store = best;
      if (store > MATE - 500) store += ply; else if (store < -MATE + 500) store -= ply;
      this.ttKey[idx] = chess.hash; this.ttH2[idx] = chess.h2;
      this.ttDepth[idx] = depth; this.ttScore[idx] = store;
      this.ttFlag[idx] = best <= a0 ? TT_UPPER : best >= beta ? TT_LOWER : TT_EXACT;
      this.ttMove[idx] = bestMove ? encode(bestMove) : -1;
      return best;
    }

    // Returns { move: {from,to,promotion}, score, depth }
    think(chess, opts) {
      const maxDepth = opts.depth || 4;
      const timeMs = opts.timeMs || 1000;
      const noise = opts.noise || 0;
      const rnd = opts.random || Math.random;
      this.deadline = Date.now() + timeMs;
      this.stopped = false;
      this.nodes = 0;
      this.killers = [];
      this.history = {};
      // gameHashes: hashes of earlier positions in the game, ending with the current one.
      this.path = (opts.gameHashes || []).slice(-100);
      if (this.path[this.path.length - 1] !== chess.hash) this.path.push(chess.hash);
      const legal = chess.moves();
      if (!legal.length) return null;
      if (legal.length === 1) return { move: legal[0], score: 0, depth: 0 };

      let bestMove = legal[0], bestScore = -Infinity, doneDepth = 0;
      let rootOrder = legal.slice();
      for (let d = 1; d <= maxDepth; d++) {
        const scored = [];
        let alpha = -Infinity;
        for (const m of rootOrder) {
          chess.makeMove(m);
          this.path.push(chess.hash);
          // With noise we need true scores for every move (full window).
          const sc = noise ? -this.search(chess, d - 1, -Infinity, Infinity, 1)
            : -this.search(chess, d - 1, -Infinity, -alpha, 1);
          this.path.pop();
          chess.unmakeMove();
          if (this.stopped) break;
          scored.push({ m, sc });
          if (sc > alpha) alpha = sc;
        }
        if (this.stopped && scored.length === 0) break;
        if (this.stopped) {
          // partial iteration: only trust it if it found something better than before
          const top = scored.reduce((a, b) => (b.sc > a.sc ? b : a));
          if (top.sc > bestScore && top.m !== bestMove) { bestMove = top.m; bestScore = top.sc; }
          break;
        }
        scored.sort((a, b) => b.sc - a.sc);
        rootOrder = scored.map((s) => s.m);
        bestMove = scored[0].m; bestScore = scored[0].sc; doneDepth = d;
        if (noise) {
          let pick = scored[0], pickVal = -Infinity;
          for (const s of scored) {
            const v = s.sc + (rnd() * 2 - 1) * noise;
            if (v > pickVal) { pickVal = v; pick = s; }
          }
          bestMove = pick.m;
        }
        if (Math.abs(bestScore) > MATE - 500) break;
        if (Date.now() > this.deadline) break;
      }
      return { move: { from: bestMove.from, to: bestMove.to, promotion: bestMove.promotion }, score: bestScore, depth: doneDepth };
    }
  }

  const LEVELS = [
    { name: 'Hatchling', depth: 1, timeMs: 400, noise: 140 },
    { name: 'Squire', depth: 2, timeMs: 600, noise: 60 },
    { name: 'Knight', depth: 3, timeMs: 900, noise: 20 },
    { name: 'Warden', depth: 6, timeMs: 1500, noise: 0 },
    { name: 'Sovereign', depth: 9, timeMs: 3000, noise: 0 },
  ];

  let shared = null;
  function bestMove(fenOrChess, level, extra) {
    const chess = typeof fenOrChess === 'string' ? new EF.Chess(fenOrChess) : fenOrChess;
    const lv = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, level | 0))];
    shared = shared || new Searcher();
    return shared.think(chess, Object.assign({}, lv, extra || {}));
  }

  EF.AI = { evaluate, bestMove, LEVELS, Searcher, MATE };
})();
