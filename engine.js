'use strict';

(function (root) {
  const FIXED_DT = 1 / 60;
  const COLS = 9;
  const VISIBLE_ROWS = 11;
  const CELL = 40;
  const W = COLS * CELL; // 360
  const H = VISIBLE_ROWS * CELL; // 440

  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    const s = String(str ?? 'cross-beat');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h || 1;
  }

  function createRng(seedValue) {
    let a = typeof seedValue === 'number' ? (seedValue >>> 0) || 1 : hashSeed(seedValue);
    return function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function todaySeed(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function makeLane(row, rng, prevType) {
    if (row <= 1 || row % 5 === 0) {
      return { row, type: 'safe', dir: 1, speed: 0, items: [] };
    }
    const diff = Math.min(1, row / 60);
    const isRiver = prevType === 'river' ? rng() < 0.55 : rng() < 0.42;
    const dir = (row % 2 === 0 ? 1 : -1) * (rng() < 0.25 ? -1 : 1);

    if (isRiver) {
      const speed = (38 + rng() * 36 + diff * 34) * dir;
      const count = rng() < 0.5 ? 2 : 3;
      const len = count === 2 ? 110 : 84;
      const pad = 120;
      const wrapSpan = W + pad * 2;
      const span = wrapSpan / count;
      const offset = rng() * span;
      const items = [];
      for (let i = 0; i < count; i++) {
        items.push({ x: (offset + i * span) % wrapSpan - pad, w: len });
      }
      return { row, type: 'river', dir, speed, items };
    }

    const speed = (58 + rng() * 64 + diff * 68) * dir;
    const count = rng() < 0.55 ? 2 : 3;
    const len = rng() < 0.35 ? 64 : 44;
    const pad = 80;
    const wrapSpan = W + pad * 2;
    const span = wrapSpan / count;
    const offset = rng() * span;
    const items = [];
    for (let i = 0; i < count; i++) {
      items.push({ x: (offset + i * span) % wrapSpan - pad, w: len });
    }
    return { row, type: 'road', dir, speed, items };
  }

  function ensureLanes(state, upToRow) {
    while (state.maxGenRow <= upToRow) {
      const prev = state.lanes.get(state.maxGenRow - 1);
      const lane = makeLane(state.maxGenRow, state._rng, prev ? prev.type : 'safe');
      state.lanes.set(state.maxGenRow, lane);
      state.maxGenRow += 1;
    }
  }

  function createInitialState(options = {}) {
    const mode = options.mode === 'daily' ? 'daily' : 'endless';
    const seed = options.seed ? String(options.seed) : (mode === 'daily' ? todaySeed() : `X${Math.floor(Math.random() * 1e9).toString(36)}`);
    const state = {
      status: 'idle',
      mode,
      seed,
      targetScore: Number(options.targetScore) > 0 ? Math.floor(Number(options.targetScore)) : 0,
      px: 4.5 * CELL,
      row: 1,
      furthestRow: 1,
      cameraRow: 0,
      score: 0,
      combo: 1,
      comboTimer: 0,
      idleTimer: 0,
      countdown: 0,
      shakeTimer: 0,
      lanes: new Map(),
      maxGenRow: 0,
      events: [],
      _rng: createRng(seed)
    };
    ensureLanes(state, VISIBLE_ROWS + 6);
    return state;
  }

  function startRun(state, options = {}) {
    const mode = options.mode || state.mode || 'endless';
    const seed = options.seed
      ? String(options.seed)
      : (mode === 'daily' ? todaySeed() : `X${Math.floor(Math.random() * 1e9).toString(36)}`);
    const next = createInitialState({
      mode,
      seed,
      targetScore: options.targetScore !== undefined ? options.targetScore : state.targetScore
    });
    next.status = 'playing';
    next.events.push({ type: 'start' });
    return next;
  }

  function pauseGame(state) {
    if (state.status !== 'playing') return false;
    state.status = 'paused';
    return true;
  }

  function resumeGame(state, withCountdown = true) {
    if (state.status !== 'paused') return false;
    if (withCountdown) {
      state.status = 'countdown';
      state.countdown = 1.35;
      state.events.push({ type: 'countdown', beat: 3 });
    } else {
      state.status = 'playing';
    }
    return true;
  }

  function endRun(state, cause) {
    state.status = 'gameover';
    state.shakeTimer = 0.25;
    state.events.push({ type: 'gameover', cause, score: state.score, row: state.furthestRow });
  }

  function hop(state, dir) {
    if (state.status !== 'playing') return false;
    let nx = state.px;
    let nrow = state.row;
    if (dir === 'up') nrow += 1;
    else if (dir === 'down') nrow = Math.max(Math.floor(state.cameraRow), state.row - 1);
    else if (dir === 'left') nx -= CELL;
    else if (dir === 'right') nx += CELL;
    else return false;

    if (dir === 'left' || dir === 'right') {
      if (nx < CELL * 0.4 || nx > W - CELL * 0.4) return false;
    } else {
      nx = Math.max(CELL * 0.5, Math.min(W - CELL * 0.5, nx));
    }
    if (nrow === state.row && nx === state.px) return false;

    // Snap X gently to cell center when landing on non-river rows
    const targetLane = state.lanes.get(nrow);
    if (targetLane && targetLane.type !== 'river') {
      const col = Math.max(0, Math.min(COLS - 1, Math.floor(nx / CELL)));
      nx = (col + 0.5) * CELL;
    }

    state.px = nx;
    state.row = nrow;
    state.idleTimer = 0;

    if (nrow > state.furthestRow) {
      state.furthestRow = nrow;
      if (state.comboTimer > 0) state.combo = Math.min(5, state.combo + 1);
      else state.combo = 1;
      state.comboTimer = 1.45;
      state.score += 10 * state.combo;
      ensureLanes(state, state.furthestRow + VISIBLE_ROWS + 6);
      state.events.push({ type: state.combo >= 3 ? 'combo' : 'hop', combo: state.combo });
    } else {
      state.events.push({ type: 'hop', combo: 1 });
    }

    // Immediate collision check on landing
    checkRowHazard(state);
    return true;
  }

  function checkRowHazard(state) {
    const lane = state.lanes.get(state.row);
    if (!lane || lane.type === 'safe') return;
    const half = 12;
    if (lane.type === 'road') {
      for (const car of lane.items) {
        if (state.px + half > car.x + 3 && state.px - half < car.x + car.w - 3) {
          endRun(state, 'crash');
          return;
        }
      }
    } else if (lane.type === 'river') {
      let onLog = false;
      for (const log of lane.items) {
        if (state.px >= log.x - 4 && state.px <= log.x + log.w + 4) {
          onLog = true;
          break;
        }
      }
      if (!onLog) endRun(state, 'splash');
    }
  }

  function stepFixed(state, dt = FIXED_DT) {
    state.events = [];
    if (state.status === 'idle' || state.status === 'paused' || state.status === 'gameover') {
      if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);
      return state;
    }

    if (state.status === 'countdown') {
      const prevBeat = Math.ceil(state.countdown / 0.45);
      state.countdown = Math.max(0, state.countdown - dt);
      const nextBeat = Math.ceil(state.countdown / 0.45);
      if (state.countdown <= 0) state.status = 'playing';
      else if (nextBeat < prevBeat) state.events.push({ type: 'countdown', beat: nextBeat });
      return state;
    }

    if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);
    if (state.comboTimer > 0) {
      state.comboTimer = Math.max(0, state.comboTimer - dt);
      if (state.comboTimer === 0) state.combo = 1;
    }

    // Smooth camera tracking + gentle forward pressure after row 3
    const targetCam = Math.max(0, state.furthestRow - 2);
    if (state.cameraRow < targetCam) {
      state.cameraRow = Math.min(targetCam, state.cameraRow + (targetCam - state.cameraRow) * 7 * dt + 0.4 * dt);
    }
    if (state.furthestRow >= 3) {
      state.cameraRow += (0.28 + Math.min(0.45, state.furthestRow * 0.005)) * dt;
    }

    // Clean old lanes far below camera
    const minKeep = Math.floor(state.cameraRow) - 3;
    for (const k of state.lanes.keys()) {
      if (k < minKeep) state.lanes.delete(k);
    }

    // Move road & river objects with offscreen margin > max item width (no visible pop-in)
    for (const lane of state.lanes.values()) {
      if (lane.speed === 0) continue;
      const pad = lane.type === 'river' ? 120 : 80;
      const wrapSpan = W + pad * 2;
      for (const item of lane.items) {
        item.x += lane.speed * dt;
        if (lane.speed > 0 && item.x > W + pad) item.x -= wrapSpan;
        else if (lane.speed < 0 && item.x + item.w < -pad) item.x += wrapSpan;
      }
    }

    // Ride river log
    const curLane = state.lanes.get(state.row);
    if (curLane && curLane.type === 'river') {
      state.px += curLane.speed * dt;
      if (state.px < 6 || state.px > W - 6) {
        endRun(state, 'splash');
        return state;
      }
    }

    // Check hazard & bottom edge
    checkRowHazard(state);
    if (state.status === 'gameover') return state;

    if (state.row < state.cameraRow - 0.5) {
      endRun(state, 'behind');
    }

    return state;
  }

  const api = {
    FIXED_DT,
    COLS,
    VISIBLE_ROWS,
    CELL,
    W,
    H,
    hashSeed,
    todaySeed,
    createInitialState,
    startRun,
    pauseGame,
    resumeGame,
    hop,
    stepFixed
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CrossBeatEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
