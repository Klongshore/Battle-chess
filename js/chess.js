/*
 * Emberfrost chess rules engine.
 * Full legal chess: castling, en passant, promotion, check, checkmate,
 * stalemate, threefold repetition, fifty-move rule, insufficient material.
 * Board index: a1 = 0, h1 = 7, a8 = 56, h8 = 63 (index = rank * 8 + file).
 * Pieces: uppercase = white (Frost Court), lowercase = black (Ember Court).
 */
(function () {
  'use strict';
  const G = typeof globalThis !== 'undefined' ? globalThis : self;
  const EF = G.EF || (G.EF = {});

  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const FILES = 'abcdefgh';

  const FLAG = { CAPTURE: 1, EP: 2, CASTLE_K: 4, CASTLE_Q: 8, DOUBLE: 16, PROMO: 32 };
  const CR = { K: 1, Q: 2, k: 4, q: 8 };

  function sqName(i) { return FILES[i & 7] + ((i >> 3) + 1); }
  function sqIndex(n) {
    if (typeof n !== 'string' || n.length !== 2) return -1;
    const f = FILES.indexOf(n[0]);
    const r = n.charCodeAt(1) - 49;
    if (f < 0 || r < 0 || r > 7) return -1;
    return r * 8 + f;
  }
  function colorOf(p) { return p === p.toUpperCase() ? 'w' : 'b'; }
  function typeOf(p) { return p.toLowerCase(); }

  // ---- Precomputed attack tables ----
  const KNIGHT_T = [], KING_T = [], RAYS = [];
  const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const ALL_DIRS = ROOK_DIRS.concat(BISHOP_DIRS); // 0-3 orthogonal, 4-7 diagonal
  (function build() {
    const kn = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
    for (let s = 0; s < 64; s++) {
      const f = s & 7, r = s >> 3;
      KNIGHT_T[s] = [];
      for (const [df, dr] of kn) {
        const nf = f + df, nr = r + dr;
        if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) KNIGHT_T[s].push(nr * 8 + nf);
      }
      KING_T[s] = [];
      RAYS[s] = [];
      for (const [df, dr] of ALL_DIRS) {
        const nf = f + df, nr = r + dr;
        if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) KING_T[s].push(nr * 8 + nf);
        const ray = [];
        let cf = f + df, cr = r + dr;
        while (cf >= 0 && cf < 8 && cr >= 0 && cr < 8) {
          ray.push(cr * 8 + cf);
          cf += df; cr += dr;
        }
        RAYS[s].push(ray);
      }
    }
  })();

  // ---- Zobrist hashing (two 32-bit halves) ----
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0);
    };
  }
  const PIECE_CODES = 'PNBRQKpnbrqk';
  const Z = (function () {
    const rnd = mulberry32(0x5eed1234);
    const piece = [[], []];
    for (let h = 0; h < 2; h++) {
      for (let p = 0; p < 12; p++) {
        piece[h][p] = new Int32Array(64);
        for (let s = 0; s < 64; s++) piece[h][p][s] = rnd() | 0;
      }
    }
    const side = [rnd() | 0, rnd() | 0];
    const castle = [new Int32Array(16), new Int32Array(16)];
    const ep = [new Int32Array(8), new Int32Array(8)];
    for (let h = 0; h < 2; h++) {
      for (let i = 0; i < 16; i++) castle[h][i] = rnd() | 0;
      for (let i = 0; i < 8; i++) ep[h][i] = rnd() | 0;
    }
    return { piece, side, castle, ep };
  })();
  function pcode(p) { return PIECE_CODES.indexOf(p); }

  class Chess {
    constructor(fen) {
      this.load(fen || START_FEN);
    }

    load(fen) {
      const parts = String(fen).trim().split(/\s+/);
      if (parts.length < 4) throw new Error('Bad FEN: ' + fen);
      const rows = parts[0].split('/');
      if (rows.length !== 8) throw new Error('Bad FEN board: ' + fen);
      const board = new Array(64).fill(null);
      const kingSq = { w: -1, b: -1 };
      for (let i = 0; i < 8; i++) {
        const rank = 7 - i;
        let file = 0;
        for (const ch of rows[i]) {
          if (/[1-8]/.test(ch)) { file += Number(ch); continue; }
          if (!/[pnbrqkPNBRQK]/.test(ch)) throw new Error('Bad FEN piece: ' + ch);
          if (file > 7) throw new Error('Bad FEN row: ' + rows[i]);
          const sq = rank * 8 + file;
          board[sq] = ch;
          if (ch === 'K') kingSq.w = sq;
          if (ch === 'k') kingSq.b = sq;
          file++;
        }
        if (file !== 8) throw new Error('Bad FEN row length: ' + rows[i]);
      }
      if (kingSq.w < 0 || kingSq.b < 0) throw new Error('FEN needs both kings');
      this.board = board;
      this.kingSq = kingSq;
      this.turn = parts[1] === 'b' ? 'b' : 'w';
      let c = 0;
      if (parts[2] !== '-') for (const ch of parts[2]) c |= CR[ch] || 0;
      this.castling = c;
      this.ep = parts[3] === '-' ? -1 : sqIndex(parts[3]);
      this.half = parts[4] ? parseInt(parts[4], 10) || 0 : 0;
      this.full = parts[5] ? parseInt(parts[5], 10) || 1 : 1;
      this.stack = [];      // undo records (engine level)
      this.played = [];     // public move history (with san)
      this.repCounts = new Map();
      this.hash = this.computeHash();
      this.repKeys = [];
      this._pushRep();
    }

    computeHash() {
      let h1 = 0, h2 = 0;
      for (let s = 0; s < 64; s++) {
        const p = this.board[s];
        if (p) { const c = pcode(p); h1 ^= Z.piece[0][c][s]; h2 ^= Z.piece[1][c][s]; }
      }
      if (this.turn === 'b') { h1 ^= Z.side[0]; h2 ^= Z.side[1]; }
      h1 ^= Z.castle[0][this.castling]; h2 ^= Z.castle[1][this.castling];
      if (this.ep >= 0) { h1 ^= Z.ep[0][this.ep & 7]; h2 ^= Z.ep[1][this.ep & 7]; }
      this.h2 = h2;
      return h1;
    }

    // FIDE-exact key for repetition: en passant only counts if a capture is legal.
    repetitionKey() {
      let ep = '-';
      if (this.ep >= 0) {
        const caps = this.moves().filter((m) => m.flags & FLAG.EP);
        if (caps.length) ep = sqName(this.ep);
      }
      return this.fen().split(' ').slice(0, 3).join(' ') + ' ' + ep;
    }

    _pushRep() {
      const k = this.repetitionKey();
      this.repKeys.push(k);
      this.repCounts.set(k, (this.repCounts.get(k) || 0) + 1);
    }
    _popRep() {
      const k = this.repKeys.pop();
      const n = (this.repCounts.get(k) || 1) - 1;
      if (n <= 0) this.repCounts.delete(k); else this.repCounts.set(k, n);
    }

    fen() {
      let s = '';
      for (let r = 7; r >= 0; r--) {
        let empty = 0;
        for (let f = 0; f < 8; f++) {
          const p = this.board[r * 8 + f];
          if (!p) { empty++; continue; }
          if (empty) { s += empty; empty = 0; }
          s += p;
        }
        if (empty) s += empty;
        if (r) s += '/';
      }
      let c = '';
      if (this.castling & CR.K) c += 'K';
      if (this.castling & CR.Q) c += 'Q';
      if (this.castling & CR.k) c += 'k';
      if (this.castling & CR.q) c += 'q';
      return [s, this.turn, c || '-', this.ep >= 0 ? sqName(this.ep) : '-', this.half, this.full].join(' ');
    }

    get(sq) {
      const i = typeof sq === 'string' ? sqIndex(sq) : sq;
      return i >= 0 ? this.board[i] : null;
    }

    // Is square `sq` attacked by side `by`?
    attacked(sq, by) {
      const b = this.board;
      const f = sq & 7;
      // pawns
      if (by === 'w') {
        if (f > 0 && sq - 9 >= 0 && b[sq - 9] === 'P') return true;
        if (f < 7 && sq - 7 >= 0 && b[sq - 7] === 'P') return true;
      } else {
        if (f < 7 && sq + 9 < 64 && b[sq + 9] === 'p') return true;
        if (f > 0 && sq + 7 < 64 && b[sq + 7] === 'p') return true;
      }
      const N = by === 'w' ? 'N' : 'n', K = by === 'w' ? 'K' : 'k';
      const B = by === 'w' ? 'B' : 'b', R = by === 'w' ? 'R' : 'r', Q = by === 'w' ? 'Q' : 'q';
      const kt = KNIGHT_T[sq];
      for (let i = 0; i < kt.length; i++) if (b[kt[i]] === N) return true;
      const kg = KING_T[sq];
      for (let i = 0; i < kg.length; i++) if (b[kg[i]] === K) return true;
      const rays = RAYS[sq];
      for (let d = 0; d < 8; d++) {
        const ray = rays[d];
        for (let i = 0; i < ray.length; i++) {
          const p = b[ray[i]];
          if (!p) continue;
          if (p === Q || (d < 4 ? p === R : p === B)) return true;
          break;
        }
      }
      return false;
    }

    inCheck(color) {
      const c = color || this.turn;
      return this.attacked(this.kingSq[c], c === 'w' ? 'b' : 'w');
    }

    // Pseudo-legal moves for side to move. capturesOnly for quiescence search.
    pseudoMoves(capturesOnly) {
      const out = [];
      const b = this.board, us = this.turn, them = us === 'w' ? 'b' : 'w';
      const add = (from, to, piece, captured, flags, promo) => {
        out.push({ from, to, piece, captured: captured || null, flags, promotion: promo || null });
      };
      for (let s = 0; s < 64; s++) {
        const p = b[s];
        if (!p || colorOf(p) !== us) continue;
        const t = typeOf(p);
        if (t === 'p') {
          const dir = us === 'w' ? 8 : -8;
          const startRank = us === 'w' ? 1 : 6;
          const lastRank = us === 'w' ? 7 : 0;
          const f = s & 7;
          const one = s + dir;
          const promos = ['q', 'n', 'r', 'b'];
          if (one >= 0 && one < 64 && !b[one]) {
            if ((one >> 3) === lastRank) {
              for (const pr of promos) add(s, one, p, null, FLAG.PROMO, pr);
            } else if (!capturesOnly) {
              add(s, one, p, null, 0);
              const two = one + dir;
              if ((s >> 3) === startRank && !b[two]) add(s, two, p, null, FLAG.DOUBLE);
            }
          }
          for (const df of [-1, 1]) {
            if (f + df < 0 || f + df > 7) continue;
            const to = one + df;
            if (to < 0 || to > 63) continue;
            const q = b[to];
            if (q && colorOf(q) === them) {
              if ((to >> 3) === lastRank) {
                for (const pr of promos) add(s, to, p, q, FLAG.CAPTURE | FLAG.PROMO, pr);
              } else add(s, to, p, q, FLAG.CAPTURE);
            } else if (to === this.ep && this.ep >= 0) {
              add(s, to, p, us === 'w' ? 'p' : 'P', FLAG.CAPTURE | FLAG.EP);
            }
          }
          continue;
        }
        if (t === 'n' || t === 'k') {
          const tab = t === 'n' ? KNIGHT_T[s] : KING_T[s];
          for (let i = 0; i < tab.length; i++) {
            const to = tab[i], q = b[to];
            if (!q) { if (!capturesOnly) add(s, to, p, null, 0); }
            else if (colorOf(q) === them) add(s, to, p, q, FLAG.CAPTURE);
          }
          if (t === 'k' && !capturesOnly) this._castleMoves(s, p, add);
          continue;
        }
        const d0 = t === 'b' ? 4 : 0, d1 = t === 'r' ? 4 : 8;
        for (let d = d0; d < d1; d++) {
          const ray = RAYS[s][d];
          for (let i = 0; i < ray.length; i++) {
            const to = ray[i], q = b[to];
            if (!q) { if (!capturesOnly) add(s, to, p, null, 0); continue; }
            if (colorOf(q) === them) add(s, to, p, q, FLAG.CAPTURE);
            break;
          }
        }
      }
      return out;
    }

    _castleMoves(s, p, add) {
      const us = this.turn, them = us === 'w' ? 'b' : 'w', b = this.board;
      const home = us === 'w' ? 4 : 60;
      if (s !== home) return;
      const kRight = us === 'w' ? CR.K : CR.k, qRight = us === 'w' ? CR.Q : CR.q;
      const rook = us === 'w' ? 'R' : 'r';
      if ((this.castling & kRight) && !b[home + 1] && !b[home + 2] && b[home + 3] === rook) {
        if (!this.attacked(home, them) && !this.attacked(home + 1, them) && !this.attacked(home + 2, them)) {
          add(home, home + 2, p, null, FLAG.CASTLE_K);
        }
      }
      if ((this.castling & qRight) && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] === rook) {
        if (!this.attacked(home, them) && !this.attacked(home - 1, them) && !this.attacked(home - 2, them)) {
          add(home, home - 2, p, null, FLAG.CASTLE_Q);
        }
      }
    }

    // Engine-level make (no legality check). Returns nothing; pushes undo.
    makeMove(m) {
      const b = this.board, us = this.turn;
      const undo = {
        m, castling: this.castling, ep: this.ep, half: this.half, full: this.full,
        hash: this.hash, h2: this.h2, capSq: -1,
      };
      let h1 = this.hash, h2 = this.h2;
      const xor = (p, s) => { const c = pcode(p); h1 ^= Z.piece[0][c][s]; h2 ^= Z.piece[1][c][s]; };
      // remove old castle/ep from hash
      h1 ^= Z.castle[0][this.castling]; h2 ^= Z.castle[1][this.castling];
      if (this.ep >= 0) { h1 ^= Z.ep[0][this.ep & 7]; h2 ^= Z.ep[1][this.ep & 7]; }

      const p = b[m.from];
      xor(p, m.from);
      b[m.from] = null;
      if (m.flags & FLAG.EP) {
        const capSq = m.to + (us === 'w' ? -8 : 8);
        undo.capSq = capSq;
        xor(b[capSq], capSq);
        b[capSq] = null;
      } else if (b[m.to]) {
        undo.capSq = m.to;
        xor(b[m.to], m.to);
      }
      const placed = m.promotion ? (us === 'w' ? m.promotion.toUpperCase() : m.promotion.toLowerCase()) : p;
      b[m.to] = placed;
      xor(placed, m.to);
      if (m.flags & FLAG.CASTLE_K) {
        const rf = m.to + 1, rt = m.to - 1;
        xor(b[rf], rf); b[rt] = b[rf]; b[rf] = null; xor(b[rt], rt);
      } else if (m.flags & FLAG.CASTLE_Q) {
        const rf = m.to - 2, rt = m.to + 1;
        xor(b[rf], rf); b[rt] = b[rf]; b[rf] = null; xor(b[rt], rt);
      }
      if (typeOf(p) === 'k') {
        this.kingSq[us] = m.to;
        this.castling &= us === 'w' ? ~(CR.K | CR.Q) : ~(CR.k | CR.q);
      }
      if (m.from === 0 || m.to === 0) this.castling &= ~CR.Q;
      if (m.from === 7 || m.to === 7) this.castling &= ~CR.K;
      if (m.from === 56 || m.to === 56) this.castling &= ~CR.q;
      if (m.from === 63 || m.to === 63) this.castling &= ~CR.k;
      this.ep = (m.flags & FLAG.DOUBLE) ? (m.from + m.to) >> 1 : -1;
      this.half = (typeOf(p) === 'p' || (m.flags & FLAG.CAPTURE)) ? 0 : this.half + 1;
      if (us === 'b') this.full++;
      this.turn = us === 'w' ? 'b' : 'w';
      h1 ^= Z.side[0]; h2 ^= Z.side[1];
      h1 ^= Z.castle[0][this.castling]; h2 ^= Z.castle[1][this.castling];
      if (this.ep >= 0) { h1 ^= Z.ep[0][this.ep & 7]; h2 ^= Z.ep[1][this.ep & 7]; }
      this.hash = h1; this.h2 = h2;
      this.stack.push(undo);
    }

    unmakeMove() {
      const u = this.stack.pop();
      if (!u) return null;
      const m = u.m, b = this.board;
      this.turn = this.turn === 'w' ? 'b' : 'w';
      const us = this.turn;
      b[m.from] = m.piece;
      b[m.to] = null;
      if (m.flags & FLAG.EP) b[u.capSq] = m.captured;
      else if (m.captured) b[m.to] = m.captured;
      if (m.flags & FLAG.CASTLE_K) { b[m.to + 1] = b[m.to - 1]; b[m.to - 1] = null; }
      else if (m.flags & FLAG.CASTLE_Q) { b[m.to - 2] = b[m.to + 1]; b[m.to + 1] = null; }
      if (typeOf(m.piece) === 'k') this.kingSq[us] = m.from;
      this.castling = u.castling; this.ep = u.ep; this.half = u.half; this.full = u.full;
      this.hash = u.hash; this.h2 = u.h2;
      return m;
    }

    // Legal moves. opts.square limits to one origin square (name or index).
    moves(opts) {
      opts = opts || {};
      let only = -1;
      if (opts.square !== undefined) only = typeof opts.square === 'string' ? sqIndex(opts.square) : opts.square;
      const us = this.turn, them = us === 'w' ? 'b' : 'w';
      const res = [];
      for (const m of this.pseudoMoves(false)) {
        if (only >= 0 && m.from !== only) continue;
        this.makeMove(m);
        if (!this.attacked(this.kingSq[us], them)) res.push(m);
        this.unmakeMove();
      }
      return res;
    }

    // Standard algebraic notation for a legal move in the current position.
    san(m, legal) {
      let s;
      if (m.flags & FLAG.CASTLE_K) s = 'O-O';
      else if (m.flags & FLAG.CASTLE_Q) s = 'O-O-O';
      else {
        const t = typeOf(m.piece);
        if (t === 'p') {
          s = (m.flags & FLAG.CAPTURE) ? FILES[m.from & 7] + 'x' : '';
          s += sqName(m.to);
          if (m.promotion) s += '=' + m.promotion.toUpperCase();
        } else {
          s = t.toUpperCase();
          const all = legal || this.moves();
          const rivals = all.filter((o) => o.to === m.to && o.from !== m.from && o.piece === m.piece);
          if (rivals.length) {
            const sameFile = rivals.some((o) => (o.from & 7) === (m.from & 7));
            const sameRank = rivals.some((o) => (o.from >> 3) === (m.from >> 3));
            if (!sameFile) s += FILES[m.from & 7];
            else if (!sameRank) s += String((m.from >> 3) + 1);
            else s += sqName(m.from);
          }
          if (m.flags & FLAG.CAPTURE) s += 'x';
          s += sqName(m.to);
        }
      }
      this.makeMove(m);
      if (this.inCheck()) s += this.moves().length === 0 ? '#' : '+';
      this.unmakeMove();
      return s;
    }

    _resolve(input) {
      const legal = this.moves();
      if (typeof input === 'string') {
        const clean = (x) => x.replace(/[+#!?]/g, '').replace(/0/g, 'O');
        const want = clean(input.trim());
        for (const m of legal) if (clean(this.san(m, legal)) === want) return m;
        // long algebraic like e2e4 or e7e8q
        const mm = /^([a-h][1-8])-?([a-h][1-8])([qrbn])?$/i.exec(input.trim());
        if (mm) return this._resolve({ from: mm[1].toLowerCase(), to: mm[2].toLowerCase(), promotion: mm[3] });
        return null;
      }
      const from = typeof input.from === 'string' ? sqIndex(input.from) : input.from;
      const to = typeof input.to === 'string' ? sqIndex(input.to) : input.to;
      const promo = input.promotion ? String(input.promotion).toLowerCase() : null;
      for (const m of legal) {
        if (m.from !== from || m.to !== to) continue;
        if (m.flags & FLAG.PROMO) { if ((promo || 'q') === m.promotion) return m; }
        else return m;
      }
      return null;
    }

    // Public move: validates, records SAN and repetition. Returns the move or null.
    move(input) {
      const m = this._resolve(input);
      if (!m) return null;
      const rec = Object.assign({}, m, { san: this.san(m), fromName: sqName(m.from), toName: sqName(m.to), color: this.turn });
      this.makeMove(m);
      this.played.push(rec);
      this._pushRep();
      return rec;
    }

    undo() {
      if (!this.played.length) return null;
      this._popRep();
      this.unmakeMove();
      return this.played.pop();
    }

    history() { return this.played.map((m) => m.san); }
    lastMove() { return this.played[this.played.length - 1] || null; }

    isCheckmate() { return this.inCheck() && this.moves().length === 0; }
    isStalemate() { return !this.inCheck() && this.moves().length === 0; }
    isFiftyMove() { return this.half >= 100; }
    isThreefold() { return (this.repCounts.get(this.repKeys[this.repKeys.length - 1]) || 0) >= 3; }
    isInsufficientMaterial() {
      const minors = [];
      for (let s = 0; s < 64; s++) {
        const p = this.board[s];
        if (!p) continue;
        const t = typeOf(p);
        if (t === 'k') continue;
        if (t === 'b' || t === 'n') minors.push({ t, s });
        else return false;
      }
      if (minors.length === 0) return true;
      if (minors.length === 1) return true;
      if (minors.every((m) => m.t === 'b')) {
        const shade = (s) => ((s & 7) + (s >> 3)) & 1;
        return minors.every((m) => shade(m.s) === shade(minors[0].s));
      }
      return false;
    }
    isDraw() { return this.isStalemate() || this.isFiftyMove() || this.isThreefold() || this.isInsufficientMaterial(); }

    // { over, winner: 'w'|'b'|null, reason }
    result() {
      const legal = this.moves().length;
      if (legal === 0) {
        if (this.inCheck()) return { over: true, winner: this.turn === 'w' ? 'b' : 'w', reason: 'checkmate' };
        return { over: true, winner: null, reason: 'stalemate' };
      }
      if (this.isInsufficientMaterial()) return { over: true, winner: null, reason: 'insufficient material' };
      if (this.isThreefold()) return { over: true, winner: null, reason: 'threefold repetition' };
      if (this.isFiftyMove()) return { over: true, winner: null, reason: 'fifty-move rule' };
      return { over: false, winner: null, reason: null };
    }

    perft(depth) {
      if (depth === 0) return 1;
      const us = this.turn, them = us === 'w' ? 'b' : 'w';
      let n = 0;
      for (const m of this.pseudoMoves(false)) {
        this.makeMove(m);
        if (!this.attacked(this.kingSq[us], them)) n += depth === 1 ? 1 : this.perft(depth - 1);
        this.unmakeMove();
      }
      return n;
    }
  }

  EF.Chess = Chess;
  EF.ChessUtil = { START_FEN, FLAG, sqName, sqIndex, colorOf, typeOf, FILES, KNIGHT_T, KING_T, RAYS };
})();
