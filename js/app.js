/*
 * Emberfrost: Court of Beasts — the browser app.
 * Ties the rules engine, the computer opponent, the camera/board, the beasts
 * and the scene choreography together, and runs the user interface.
 */
(function () {
  'use strict';
  const EF = window.EF;
  const { Chess, ChessUtil, AI, View, FX, Scenes, Beasts, Anim, Sound } = EF;
  const { typeOf, colorOf } = ChessUtil;
  const { SIZE, PAL, NAMES } = Beasts;
  const $ = (id) => document.getElementById(id);
  const rand = (a, b) => a + Math.random() * (b - a);

  EF.makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };

  // ------------------------------------------------------------- state
  const DEFAULT_SETTINGS = { speed: 1, battles: 'full', zoom: true, hints: true, sound: true, volume: 0.7 };
  const settings = Object.assign({}, DEFAULT_SETTINGS, load('emberfrost.settings') || {});
  let setup = { mode: 'ai', human: 'w', level: 1 };

  const view = new View();
  const fx = new FX();
  const sound = new Sound();
  sound.setVolume(settings.volume);
  const S = { view, fx, settings, allActors: () => actors, sfx: (n, o) => { if (settings.sound) sound.play(n, o); } };

  let game = new Chess();
  let actors = [];
  let nextId = 1;
  let current = null;           // { sc, player }
  let selected = -1, hoverSq = -1, hoverActor = null;
  let gameOver = null;
  let thinking = false, aiReq = 0;
  let pointer = { x: -1, y: -1, down: -1, inside: false };

  const canvas = $('board');
  const ctx = canvas.getContext('2d');
  let dpr = 1, cssW = 800, cssH = 600;

  function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  function saveSettings() { store('emberfrost.settings', settings); }
  function saveGame() {
    store('emberfrost.game', { setup, flipped: view.flipped, moves: game.played.map((m) => ({ from: m.from, to: m.to, promotion: m.promotion })) });
  }

  // ------------------------------------------------------------ actors
  function makeActor(piece, sq) {
    const c = view.sqCenter(sq);
    const color = colorOf(piece);
    return {
      id: nextId++, piece, type: typeOf(piece), color, sq,
      x: c.x, z: c.z, y: 0, home: color === 'w' ? 1 : -1, facing: color === 'w' ? 1 : -1, turn: 1, turnT: 1,
      pose: Beasts.defaultPose(), visible: true, inScene: false, seed: Math.random() * 100,
      fid: { next: rand(3, 12), kind: 0, t: 0, dur: 0 },
    };
  }
  function rebuildActors() {
    actors = [];
    for (let sq = 0; sq < 64; sq++) { const p = game.board[sq]; if (p) actors.push(makeActor(p, sq)); }
  }
  function actorAt(sq) { return actors.find((a) => a.sq === sq) || null; }
  function syncPositions() {
    for (const a of actors) {
      const c = view.sqCenter(a.sq);
      a.x = c.x; a.z = c.z; a.y = 0;
      const p = game.board[a.sq];
      if (p) { a.piece = p; a.type = typeOf(p); a.color = colorOf(p); }
    }
    // Safety net: if the actors ever disagree with the board, rebuild them.
    const ok = actors.length === game.board.filter(Boolean).length && actors.every((a) => game.board[a.sq] === a.piece);
    if (!ok) rebuildActors();
  }

  // Idle life: breathing is built in; add fidgets, turning home and lifting.
  function idle(a, dt, T) {
    const P = a.pose;
    Object.assign(P, Beasts.defaultPose());
    a.y = 0;
    // turn back to face its court's direction
    if (a.facing !== a.home && a.turnT >= 1) { a._from = a.facing; a.turnT = 0; }
    if (a.turnT < 1) {
      a.turnT = Math.min(1, a.turnT + dt / 0.22);
      a.turn = Math.max(0.12, Math.abs(Math.cos(a.turnT * Math.PI)));
      a.facing = a.turnT < 0.5 ? a._from : a.home;
    } else a.turn = 1;

    // fidgets
    const f = a.fid;
    if (f.kind) {
      f.t += dt;
      const p = Math.min(1, f.t / f.dur), h = Math.sin(Math.PI * p);
      switch (a.type) {
        case 'p': if (f.kind === 1) P.bristle = h; else { P.arm = 0.7 * h; a.y = Math.abs(Math.sin(p * Math.PI * 2)) * 0.04; } break;
        case 'n': if (f.kind === 1) P.head = 0.45 * h; else P.paw = Math.max(0, Math.sin(p * Math.PI * 3)) * h; break;
        case 'b': if (f.kind === 1) P.look = Math.sin(p * Math.PI * 2) * h; else { P.wing = 0.45 * h; P.flap = Math.sin(p * 18) * 0.3 * h; } break;
        case 'r': if (f.kind === 1) { P.tower = 0.8 * h; } else { P.jaw = 0.6 * h; P.stretch = 0.5 * h; } break;
        case 'q': if (f.kind === 1) { P.wing = 0.75 * h; P.flap = Math.sin(p * 10) * 0.2; } else { P.tail = h; P.head = -0.2 * h; } break;
        case 'k': if (f.kind === 1) { P.jaw = 0.65 * h; P.lean = -0.04 * h; } else { P.arm = -0.6 * h; P.glow = h; } break;
      }
      if (p >= 1) { f.kind = 0; f.next = rand(6, 16); }
    } else {
      f.next -= dt;
      if (f.next <= 0) { f.kind = Math.random() < 0.5 ? 1 : 2; f.t = 0; f.dur = rand(1.0, 1.6); }
    }
    // lifted when selected
    if (a.sq === selected && !current) {
      a.y = 0.07 + 0.025 * Math.sin(T * 6);
      if (a.type === 'b' || a.type === 'q') { P.wing = 0.35; P.flap = Math.sin(T * 14) * 0.3; }
    }
    // worried sovereign in check
    if (!gameOver && a.type === 'k' && a.color === game.turn && game.inCheck()) {
      P.arm = Math.min(P.arm, -0.35); P.jaw = Math.max(P.jaw, 0.25 + 0.15 * Math.sin(T * 7));
    }
  }

  // -------------------------------------------------------------- scenes
  function playScene(sc, done) {
    const player = new Anim.Player(sc.tl, {
      reset: () => sc.reset(),
      onDone: (natural) => { sc.end(); current = null; updateSkip(); if (done) done(natural); },
    });
    current = { sc, player };
    updateSkip();
    player.step(0);
  }
  function skipScene() { if (current) current.player.skip(); }

  function doMove(input) {
    const rec = game.move(input);
    if (!rec) return false;
    selected = -1;
    updatePanel();
    saveGame();
    const built = Scenes.sceneForMove(S, rec, actors);
    if (!built) { rebuildActors(); afterMove(); return true; }
    playScene(built.sc, () => {
      actors = built.finish();
      syncPositions();
      afterMove();
    });
    return true;
  }

  function kingActor(color) { return actors.find((a) => a.type === 'k' && a.color === color); }

  function afterMove() {
    const res = game.result();
    if (res.over) {
      gameOver = res;
      updatePanel();
      if (res.reason === 'checkmate') {
        const k = kingActor(res.winner === 'w' ? 'b' : 'w');
        const winners = actors.filter((x) => x.color === res.winner);
        if (k) { playScene(Scenes.buildMate(S, k, winners), () => showGameOver(res)); return; }
      } else S.sfx('draw');
      showGameOver(res);
      return;
    }
    const next = () => { updatePanel(); maybeAI(); };
    if (game.inCheck()) {
      const k = kingActor(game.turn);
      if (k) { playScene(Scenes.buildCheck(S, k), next); return; }
    }
    next();
  }

  // ---------------------------------------------------- computer player
  let worker = null, workerOk = false;
  const pending = {};
  try {
    worker = new Worker('js/ai-worker.js');
    workerOk = true;
    worker.onmessage = (e) => {
      const { id, result, error } = e.data || {};
      const job = pending[id];
      delete pending[id];
      if (!job) return;
      if (error) runLocal(job); else job.deliver(result);
    };
    worker.onerror = (e) => {
      if (e && e.preventDefault) e.preventDefault();
      workerOk = false;
      for (const id of Object.keys(pending)) { const job = pending[id]; delete pending[id]; runLocal(job); }
    };
  } catch (e) { worker = null; workerOk = false; }

  function runLocal(job) {
    // Without a worker the search runs on the page, so keep it short.
    setTimeout(() => {
      let r = null;
      try {
        const lv = AI.LEVELS[job.level];
        r = AI.bestMove(job.fen, job.level, { gameHashes: job.hashes, timeMs: Math.min(lv.timeMs, 1200) });
      } catch (err) { r = null; }
      job.deliver(r);
    }, 30);
  }

  function isHumanTurn() { return setup.mode === 'pvp' || game.turn === setup.human; }

  function maybeAI() {
    if (gameOver || isHumanTurn() || thinking || current) return;
    thinking = true;
    updatePanel();
    const id = ++aiReq;
    const t0 = performance.now();
    const job = {
      id, fen: game.fen(), level: setup.level,
      hashes: game.stack.map((u) => u.hash).concat([game.hash]),
      deliver: (res) => {
        if (id !== aiReq) return;
        const wait = Math.max(0, 500 - (performance.now() - t0));
        setTimeout(() => {
          if (id !== aiReq) return;
          thinking = false;
          if (res && res.move) doMove(res.move);
          else {
            // Fall back to any legal move rather than stall.
            const ms = game.moves();
            if (ms.length) doMove(ms[Math.floor(Math.random() * ms.length)]); else updatePanel();
          }
        }, wait);
      },
    };
    if (worker && workerOk) {
      pending[id] = job;
      worker.postMessage({ id, fen: job.fen, level: job.level, gameHashes: job.hashes });
    } else runLocal(job);
  }

  // ------------------------------------------------------------ actions
  function newGame(opts) {
    while (current) current.player.skip();
    aiReq++; thinking = false;
    setup = Object.assign({}, setup, opts || {});
    if (setup.human === 'random') setup.human = Math.random() < 0.5 ? 'w' : 'b';
    game = new Chess();
    gameOver = null; selected = -1;
    view.flipped = setup.mode === 'ai' && setup.human === 'b';
    fx.clear(); view.resetCam();
    rebuildActors();
    hideGameOver();
    updatePanel();
    saveGame();
    S.sfx('fanfareSmall');
    maybeAI();
  }

  function undo() {
    while (current) current.player.skip();
    aiReq++; thinking = false;
    if (!game.played.length) return;
    game.undo();
    if (setup.mode === 'ai' && game.turn !== setup.human && game.played.length) game.undo();
    gameOver = null; selected = -1;
    hideGameOver();
    fx.clear(); view.resetCam();
    rebuildActors();
    updatePanel();
    saveGame();
    S.sfx('deselect');
    maybeAI();
  }

  function flip() {
    if (current) return;
    view.flipped = !view.flipped;
    syncPositions();
    saveGame();
  }

  function resumeSaved() {
    const g = load('emberfrost.game');
    if (!g || !g.setup) return false;
    setup = Object.assign({}, setup, g.setup);
    game = new Chess();
    for (const m of g.moves || []) if (!game.move(m)) break;
    view.flipped = !!g.flipped;
    rebuildActors();
    const res = game.result();
    gameOver = res.over ? res : null;
    updatePanel();
    if (gameOver) showGameOver(gameOver);
    maybeAI();
    return true;
  }

  // ------------------------------------------------------------- input
  function toLocal(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  // The square under the pointer wins if a beast stands on it; otherwise a
  // tall beast whose body covers the pointer (front-most first).
  function pick(px, py) {
    const sq = view.pickSquare(px, py);
    const onSq = sq >= 0 ? actors.find((a) => a.sq === sq && a.visible) : null;
    if (onSq) return { sq, actor: onSq };
    let best = null;
    for (const a of actors) {
      if (!a.visible) continue;
      const pr = view.project(a.x, a.y, a.z);
      const s = SIZE[a.type];
      const w = Math.max(0.3, s.w) * pr.s, h = (s.h + 0.04) * pr.s;
      if (px >= pr.x - w && px <= pr.x + w && py <= pr.y + 0.12 * pr.s && py >= pr.y - h) {
        if (!best || pr.d < best.d) best = { a, d: pr.d };
      }
    }
    return { sq, actor: best ? best.a : null };
  }
  // Which legal destination did the pointer mean?
  function targetOf(hit) {
    if (selected < 0) return -1;
    const legal = new Set(legalFrom(selected).map((m) => m.to));
    if (legal.has(hit.sq)) return hit.sq;
    if (hit.actor && legal.has(hit.actor.sq)) return hit.actor.sq;
    return -1;
  }
  function legalFrom(sq) { return game.moves({ square: sq }); }

  function canAct() { return !current && !gameOver && !thinking && isHumanTurn(); }

  function tryMoveTo(sq) {
    const ms = legalFrom(selected).filter((m) => m.to === sq);
    if (!ms.length) return false;
    if (ms.some((m) => m.promotion)) {
      const from = selected;
      askPromotion(game.turn, (t) => { if (t) doMove({ from, to: sq, promotion: t }); });
      return true;
    }
    doMove({ from: selected, to: sq });
    return true;
  }

  function onDown(e) {
    sound.unlock();
    const p = toLocal(e);
    pointer.x = p.x; pointer.y = p.y;
    if (current) { skipScene(); e.preventDefault(); return; }
    if (!canAct()) return;
    const hit = pick(p.x, p.y);
    // A tap on a highlighted target square moves there.
    const targetSq = targetOf(hit);
    if (targetSq >= 0 && tryMoveTo(targetSq)) { pointer.down = -1; return; }
    const sq = hit.actor ? hit.actor.sq : hit.sq;
    const pc = sq >= 0 ? game.board[sq] : null;
    if (pc && colorOf(pc) === game.turn) {
      if (selected === sq) { pointer.down = sq; return; }
      selected = sq; pointer.down = sq;
      S.sfx('select');
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    } else {
      if (selected >= 0) S.sfx(sq >= 0 ? 'illegal' : 'deselect');
      selected = -1; pointer.down = -1;
    }
  }
  function onUp(e) {
    const p = toLocal(e);
    if (pointer.down >= 0 && selected === pointer.down && canAct()) {
      const sq = targetOf(pick(p.x, p.y));
      if (sq >= 0) tryMoveTo(sq); // drag and drop
    }
    pointer.down = -1;
  }
  function onMove(e) {
    const p = toLocal(e);
    pointer.x = p.x; pointer.y = p.y; pointer.inside = true;
    if (current) { hoverSq = -1; hoverActor = null; return; }
    const hit = pick(p.x, p.y);
    hoverActor = hit.actor;
    const t = canAct() ? targetOf(hit) : -1;
    hoverSq = t >= 0 ? t : (hit.actor ? hit.actor.sq : hit.sq);
  }
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', () => { pointer.inside = false; hoverSq = -1; hoverActor = null; });

  window.addEventListener('keydown', (e) => {
    sound.unlock();
    if (document.querySelector('dialog[open]')) return;
    if (e.key === ' ' || e.key === 'Escape' || e.key === 'Enter') {
      if (current) { skipScene(); e.preventDefault(); return; }
      if (e.key === 'Escape') selected = -1;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { undo(); e.preventDefault(); }
    else if (!e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'f') flip();
  });

  // ---------------------------------------------------------- rendering
  const renderer = EF.Render.create(view, fx);
  function render(T) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const marks = { T, hover: -1, selected: -1, check: -1, last: null, targets: null };
    if (!current) {
      const lm = game.lastMove();
      if (lm) marks.last = { from: lm.from, to: lm.to };
      marks.hover = hoverSq;
      marks.selected = selected;
      if (game.inCheck() && !(gameOver && gameOver.reason !== 'checkmate')) marks.check = game.kingSq[game.turn];
      if (selected >= 0 && canAct() && settings.hints) {
        marks.targets = dedupe(legalFrom(selected)).map((m) => ({ sq: m.to, capture: !!m.captured, hover: m.to === hoverSq }));
      }
    }
    renderer.draw(ctx, { actors, props: current ? current.sc.props : [], marks, T, dpr });
  }
  function dedupe(ms) { const seen = new Set(); return ms.filter((m) => (seen.has(m.to) ? false : (seen.add(m.to), true))); }

  // ----------------------------------------------------------- main loop
  let lastT = performance.now(), T = 0;
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
    lastT = now; T += dt;
    if (current) current.player.step(dt * settings.speed);
    for (const a of actors) if (!a.inScene) idle(a, dt, T);
    fx.update(dt * (current ? settings.speed : 1));
    view.update(dt, T);
    render(T);
    updateTip();
    requestAnimationFrame(frame);
  }

  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    cssW = Math.max(200, Math.floor(r.width)); cssH = Math.max(200, Math.floor(r.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(cssW * dpr); canvas.height = Math.floor(cssH * dpr);
    canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
    view.resize(cssW, cssH, dpr);
    view._bg = null;
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas.parentElement);
  window.addEventListener('resize', resize);

  // ------------------------------------------------------------- panel
  const courtName = (c) => PAL[c].court;
  const iconCache = {};
  function icon(type, color, size) {
    size = size || 40;
    const k = type + color + size;
    if (iconCache[k]) return iconCache[k];
    const px = size * 2;
    const c = EF.makeCanvas(px, px);
    const g = c.getContext('2d');
    const s = SIZE[type];
    const sc = Math.min(px * 0.9 / (s.h + 0.06), px * 0.9 / (2 * s.w + 0.3));
    g.translate(px / 2, px * 0.95);
    g.scale(sc * (color === 'w' ? 1 : -1), sc);
    Beasts.drawBeast(g, type, color, Beasts.defaultPose(), 0.4, 1);
    iconCache[k] = c.toDataURL();
    return iconCache[k];
  }
  function img(type, color, size, title) {
    const i = document.createElement('img');
    i.src = icon(type, color, size); i.width = size; i.height = size; i.alt = title || NAMES[type].beast;
    i.title = title || `${NAMES[type].beast} (${NAMES[type].piece})`;
    return i;
  }

  function updatePanel() {
    const turn = game.turn;
    $('turnIcon').replaceChildren(img('k', turn, 44, courtName(turn)));
    let status, sub = '';
    if (gameOver) {
      status = gameOver.winner ? `${courtName(gameOver.winner)} wins` : 'Draw';
      sub = gameOver.reason === 'checkmate' ? 'Checkmate' : `By ${gameOver.reason}`;
    } else {
      status = `${courtName(turn)} to move`;
      if (game.inCheck()) sub = 'Check! The Bear Sovereign is under attack.';
      else if (thinking) sub = 'Thinking…';
      else if (setup.mode === 'ai') sub = turn === setup.human ? 'Your move' : `Computer (${AI.LEVELS[setup.level].name})`;
      else sub = 'Two players';
    }
    $('status').textContent = status;
    $('sub').textContent = sub;
    $('panel').classList.toggle('thinking', thinking);

    // captured pieces: what each court has taken
    const capW = $('capW'), capB = $('capB');
    capW.replaceChildren(); capB.replaceChildren();
    const order = { q: 0, r: 1, b: 2, n: 3, p: 4 };
    const taken = { w: [], b: [] };
    for (const m of game.played) if (m.captured) taken[m.color].push(typeOf(m.captured));
    for (const c of ['w', 'b']) {
      taken[c].sort((x, y) => order[x] - order[y]);
      const box = c === 'w' ? capW : capB;
      for (const t of taken[c]) box.appendChild(img(t, c === 'w' ? 'b' : 'w', 26));
      if (!taken[c].length) box.textContent = '—';
    }
    // move list
    const ol = $('moves');
    ol.replaceChildren();
    const sans = game.history();
    for (let i = 0; i < sans.length; i += 2) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="n">${i / 2 + 1}.</span><span class="w"></span><span class="b"></span>`;
      li.children[1].textContent = sans[i];
      li.children[2].textContent = sans[i + 1] || '';
      ol.appendChild(li);
    }
    ol.scrollTop = ol.scrollHeight;
    $('btnUndo').disabled = !game.played.length;
  }

  function updateSkip() { $('skip').classList.toggle('hidden', !(current && current.sc.tl.duration > 1.1)); }

  function updateTip() {
    const tip = $('tip');
    const a = hoverActor;
    if (!a || current || !pointer.inside || !a.visible) { tip.classList.add('hidden'); return; }
    const n = NAMES[a.type];
    const text = `${n.beast} · ${n.piece} · ${courtName(a.color)}`;
    if (tip.textContent !== text) tip.textContent = text;
    tip.style.left = Math.min(cssW - 10, pointer.x + 14) + 'px';
    tip.style.top = Math.max(0, pointer.y - 34) + 'px';
    tip.classList.remove('hidden');
  }

  // ------------------------------------------------------------ dialogs
  function openDialog(d) { if (d.showModal) { if (!d.open) d.showModal(); } else d.setAttribute('open', ''); }
  function closeDialog(d) { if (d.close) d.close(); else d.removeAttribute('open'); }

  function askPromotion(color, cb) {
    const d = $('dlgPromo');
    const box = $('promoChoices');
    box.replaceChildren();
    let done = false;
    for (const t of ['q', 'r', 'b', 'n']) {
      const b = document.createElement('button');
      b.className = 'promo';
      b.appendChild(img(t, color, 64));
      const s = document.createElement('span');
      s.innerHTML = `<b>${NAMES[t].beast}</b><small>${NAMES[t].piece}</small>`;
      b.appendChild(s);
      b.addEventListener('click', () => { done = true; closeDialog(d); cb(t); });
      box.appendChild(b);
    }
    d.onclose = () => { if (!done) { done = true; cb(null); } };
    openDialog(d);
  }

  function showGameOver(res) {
    const b = $('banner');
    const title = res.winner ? `${courtName(res.winner)} wins!` : 'A draw';
    let line;
    if (res.reason === 'checkmate') {
      line = setup.mode === 'ai' ? (res.winner === setup.human ? 'Checkmate. Your court stands victorious.' : 'Checkmate. The computer takes the crown.') : 'Checkmate.';
    } else line = `Drawn by ${res.reason}.`;
    $('bannerTitle').textContent = title;
    $('bannerText').textContent = line;
    $('bannerIcon').replaceChildren(img('k', res.winner || 'w', 72), ...(res.winner ? [] : [img('k', 'b', 72)]));
    b.classList.remove('hidden');
    if (res.winner) S.sfx(res.reason === 'checkmate' ? 'chime' : 'fanfare');
  }
  function hideGameOver() { $('banner').classList.add('hidden'); }

  // Form helpers (work the same in every browser).
  const field = (f, name) => f.querySelector(`[name="${name}"]`);
  function getVal(f, name) {
    const els = f.querySelectorAll(`[name="${name}"]`);
    if (els.length && els[0].type === 'radio') { for (const e of els) if (e.checked) return e.value; return ''; }
    return els[0].type === 'checkbox' ? els[0].checked : els[0].value;
  }
  function setVal(f, name, v) {
    const els = f.querySelectorAll(`[name="${name}"]`);
    if (els.length && els[0].type === 'radio') { for (const e of els) e.checked = e.value === String(v); return; }
    if (els[0].type === 'checkbox') els[0].checked = !!v; else els[0].value = String(v);
  }

  function fillNewGame() {
    const f = $('formNew');
    setVal(f, 'mode', setup.mode); setVal(f, 'side', setup.human);
    const sel = field(f, 'level');
    sel.replaceChildren();
    AI.LEVELS.forEach((lv, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = `${i + 1}. ${lv.name}` + ['  (gentle)', '  (easy)', '  (casual)', '  (strong)', '  (strongest)'][i];
      sel.appendChild(o);
    });
    sel.value = String(setup.level);
    syncNewGame();
  }
  function syncNewGame() {
    const f = $('formNew');
    $('aiOptions').classList.toggle('dim', getVal(f, 'mode') !== 'ai');
  }
  $('formNew').addEventListener('change', syncNewGame);
  $('formNew').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = $('formNew');
    closeDialog($('dlgNew'));
    newGame({ mode: getVal(f, 'mode'), human: getVal(f, 'side'), level: Number(getVal(f, 'level')) });
  });

  function fillSettings() {
    const f = $('formSettings');
    setVal(f, 'speed', settings.speed);
    setVal(f, 'battles', settings.battles);
    setVal(f, 'zoom', settings.zoom);
    setVal(f, 'hints', settings.hints);
    setVal(f, 'sound', settings.sound);
    setVal(f, 'volume', Math.round(settings.volume * 100));
  }
  function readSettings() {
    const f = $('formSettings');
    settings.speed = Number(getVal(f, 'speed')) || 1;
    settings.battles = getVal(f, 'battles') || 'full';
    settings.zoom = getVal(f, 'zoom');
    settings.hints = getVal(f, 'hints');
    settings.sound = getVal(f, 'sound');
    settings.volume = Number(getVal(f, 'volume')) / 100;
    sound.setVolume(settings.volume);
    updateSoundBtn();
    saveSettings();
  }
  $('formSettings').addEventListener('input', readSettings);
  $('formSettings').addEventListener('change', readSettings);
  $('formSettings').addEventListener('submit', (e) => { e.preventDefault(); closeDialog($('dlgSettings')); });

  function fillLegend() {
    const box = $('legendRows');
    if (box.childElementCount) return;
    const how = {
      p: 'Hops forward one square (two from home). Rolls into a spiky ball, then lunges with its spear.',
      n: 'Leaps in an L over anything in the way. Paws the ground, charges and tosses foes with its antlers.',
      b: 'Glides along diagonals. Rakes with its talons, then calls down a pillar of light.',
      r: 'Plods along ranks and files. The tower on its shell lobs a boulder.',
      q: 'Flies in any straight line. Breathes frost (Frost Court) or fire (Ember Court).',
      k: 'Steps one square. Winds up its scepter and smashes. Protect it: if it is trapped, the court falls.',
    };
    for (const t of ['k', 'q', 'r', 'b', 'n', 'p']) {
      const row = document.createElement('div');
      row.className = 'legend-row';
      row.appendChild(img(t, 'w', 52));
      row.appendChild(img(t, 'b', 52));
      const d = document.createElement('div');
      d.innerHTML = `<b></b> <span class="piece"></span><p></p>`;
      d.children[0].textContent = NAMES[t].beast;
      d.children[1].textContent = `plays the ${NAMES[t].piece}`;
      d.children[2].textContent = how[t];
      row.appendChild(d);
      box.appendChild(row);
    }
  }

  function updateSoundBtn() {
    const b = $('btnSound');
    b.textContent = settings.sound ? 'Sound on' : 'Sound off';
    b.setAttribute('aria-pressed', String(settings.sound));
  }

  $('btnNew').addEventListener('click', () => { fillNewGame(); openDialog($('dlgNew')); });
  $('btnUndo').addEventListener('click', undo);
  $('btnFlip').addEventListener('click', flip);
  $('btnSettings').addEventListener('click', () => { fillSettings(); openDialog($('dlgSettings')); });
  $('btnLegend').addEventListener('click', () => { fillLegend(); openDialog($('dlgLegend')); });
  $('btnSound').addEventListener('click', () => { sound.unlock(); settings.sound = !settings.sound; updateSoundBtn(); saveSettings(); });
  $('bannerNew').addEventListener('click', () => { fillNewGame(); openDialog($('dlgNew')); });
  $('bannerClose').addEventListener('click', hideGameOver);
  for (const btn of document.querySelectorAll('[data-close]')) btn.addEventListener('click', () => closeDialog(btn.closest('dialog')));
  $('skip').addEventListener('click', skipScene);

  // -------------------------------------------------------------- start
  resize();
  updateSoundBtn();
  if (!resumeSaved()) {
    rebuildActors();
    updatePanel();
    fillNewGame();
    openDialog($('dlgNew'));
  }
  requestAnimationFrame((t) => { lastT = t; frame(t); });

  // Small hook for debugging in the console.
  EF.app = { get game() { return game; }, get actors() { return actors; }, newGame, undo, flip, settings, doMove };
})();
