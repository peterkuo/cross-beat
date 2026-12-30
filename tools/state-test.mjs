import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../engine.js');

test('daily seed generates identical road and river lanes', () => {
  const a = Engine.startRun(Engine.createInitialState({ mode: 'daily', seed: '2026-12-31' }), { mode: 'daily', seed: '2026-12-31' });
  const b = Engine.startRun(Engine.createInitialState({ mode: 'daily', seed: '2026-12-31' }), { mode: 'daily', seed: '2026-12-31' });
  for (let r = 0; r <= 12; r++) {
    assert.deepEqual(a.lanes.get(r), b.lanes.get(r));
  }
});

test('forward hopping increments score and combo, collision ends run', () => {
  const s = Engine.startRun(Engine.createInitialState({ mode: 'endless', seed: 'test-cross' }), { mode: 'endless', seed: 'test-cross' });
  s.lanes.set(2, { row: 2, type: 'safe', dir: 1, speed: 0, items: [] });
  s.lanes.set(3, { row: 3, type: 'safe', dir: 1, speed: 0, items: [] });
  assert.equal(Engine.hop(s, 'up'), true);
  assert.equal(s.score, 10);
  assert.equal(s.combo, 1);
  assert.equal(Engine.hop(s, 'up'), true);
  assert.equal(s.combo, 2);
  assert.equal(s.score, 30);

  s.lanes.set(4, { row: 4, type: 'road', dir: 1, speed: 60, items: [{ x: s.px - 20, w: 44 }] });
  Engine.hop(s, 'up');
  assert.equal(s.status, 'gameover');
});

test('wrapped road and river objects re-enter strictly offscreen without pop-in', () => {
  const s = Engine.startRun(Engine.createInitialState({ mode: 'endless', seed: 'wrap-test' }), { mode: 'endless', seed: 'wrap-test' });
  s.lanes.set(2, { row: 2, type: 'road', dir: 1, speed: 120, items: [{ x: Engine.W + 81, w: 64 }] });
  s.lanes.set(3, { row: 3, type: 'road', dir: -1, speed: -120, items: [{ x: -145, w: 64 }] });
  s.lanes.set(4, { row: 4, type: 'river', dir: 1, speed: 80, items: [{ x: Engine.W + 121, w: 110 }] });
  s.lanes.set(5, { row: 5, type: 'river', dir: -1, speed: -80, items: [{ x: -231, w: 110 }] });
  Engine.stepFixed(s);
  assert.ok(s.lanes.get(2).items[0].x + 64 < 0, 'Right-moving road car must wrap strictly offscreen left');
  assert.ok(s.lanes.get(3).items[0].x > Engine.W, 'Left-moving road car must wrap strictly offscreen right');
  assert.ok(s.lanes.get(4).items[0].x + 110 < 0, 'Right-moving raft must wrap strictly offscreen left');
  assert.ok(s.lanes.get(5).items[0].x > Engine.W, 'Left-moving raft must wrap strictly offscreen right');
});

test('river raft riding, vertical escape near edge, and pause/resume countdown', () => {
  const s = Engine.startRun(Engine.createInitialState({ mode: 'endless', seed: 'raft-test' }), { mode: 'endless', seed: 'raft-test' });
  s.lanes.set(2, { row: 2, type: 'river', dir: -1, speed: -60, items: [{ x: 0, w: 110 }] });
  s.lanes.set(3, { row: 3, type: 'safe', dir: 1, speed: 0, items: [] });
  s.row = 2;
  s.px = 10; // near left edge on raft
  assert.equal(Engine.hop(s, 'up'), true, 'Vertical escape from raft near left edge must succeed');
  assert.equal(s.row, 3);

  assert.equal(Engine.pauseGame(s), true);
  assert.equal(s.status, 'paused');
  assert.equal(Engine.resumeGame(s, true), true);
  assert.equal(s.status, 'countdown');
  for (let i = 0; i < 90; i++) Engine.stepFixed(s);
  assert.equal(s.status, 'playing');
});
