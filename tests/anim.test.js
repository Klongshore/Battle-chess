const test = require('node:test');
const assert = require('node:assert/strict');
const EF = require('./load');
const { Timeline, Player, Ease } = EF.Anim;

test('an easing curve, at its ends, starts at 0 and finishes at 1', () => {
  for (const [name, f] of Object.entries(Ease)) {
    assert.ok(Math.abs(f(0)) < 1e-9, name + ' starts at 0');
    assert.ok(Math.abs(f(1) - 1) < 1e-9, name + ' ends at 1');
  }
});

test('a timeline, when skipped, ends in the same state as when played through', () => {
  const make = () => {
    const o = { x: 0, y: 0 };
    const tl = new Timeline();
    tl.tween(0, 1, (p) => { o.x = 10 * p; });
    tl.tween(0.5, 1, (p) => { o.y = o.x + 5 * p; });
    return { o, tl };
  };
  const a = make(), b = make();
  const pa = new Player(a.tl, { reset: () => { a.o.x = 0; a.o.y = 0; } });
  while (!pa.done) pa.step(1 / 60);
  const pb = new Player(b.tl, { reset: () => { b.o.x = 0; b.o.y = 0; } });
  pb.step(0.2); pb.skip();
  assert.deepEqual(a.o, b.o);
});

test('one-shot events, when the timeline is skipped, do not fire', () => {
  const tl = new Timeline();
  let fired = 0;
  tl.at(0.5, () => fired++);
  tl.pad(1);
  const p = new Player(tl, {});
  p.skip();
  assert.equal(fired, 0);
  const tl2 = new Timeline();
  tl2.at(0.5, () => fired++);
  tl2.pad(1);
  const p2 = new Player(tl2, {});
  while (!p2.done) p2.step(0.1);
  assert.equal(fired, 1);
});

test('a player, when it reaches the end, reports done exactly once', () => {
  const tl = new Timeline();
  tl.pad(0.3);
  let calls = 0;
  const p = new Player(tl, { onDone: () => calls++ });
  for (let i = 0; i < 20; i++) p.step(0.1);
  p.skip();
  assert.equal(calls, 1);
});
