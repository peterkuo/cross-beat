'use strict';

(() => {
  const Engine = globalThis.CrossBeatEngine;
  const AudioFx = globalThis.CrossBeatAudio;
  const el = id => document.getElementById(id);

  const STORAGE = {
    lang: 'cross-beat.language',
    theme: 'cross-beat.theme',
    muted: 'cross-beat.muted',
    bestEndless: 'cross-beat.best.endless',
    bestDailyPrefix: 'cross-beat.best.daily.',
    recent: 'cross-beat.recent'
  };

  const language = el('language');
  const dialog = document.querySelector('dialog');
  const toast = el('toast');
  let toastTimer = 0;

  function showToast(message, durationMs = 1800) {
    if (!toast) return;
    clearTimeout(toastTimer);
    toast.textContent = String(message ?? '');
    if (typeof toast.showPopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      try { toast.showPopover(); } catch {}
    }
    toast.classList.add('show');
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      if (typeof toast.hidePopover === 'function') {
        try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      }
    }, durationMs);
  }

  let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
  try { choice ||= matchLanguage(localStorage.getItem(STORAGE.lang)); } catch {}
  el('version').textContent = RELEASE;
  language.add(new Option('', 'auto'));
  for (const [code, text] of Object.entries(messages)) {
    language.add(new Option(text.name, code));
  }

  function currentT() {
    const code = choice || detectLanguage(navigator.languages, navigator.language);
    return { code, t: messages[code] || messages.en };
  }
  function readStore(key, fallback = '') {
    try { const v = localStorage.getItem(key); return v === null ? fallback : v; } catch { return fallback; }
  }
  function writeStore(key, val) { try { localStorage.setItem(key, String(val)); } catch {} }

  let theme = readStore(STORAGE.theme, 'geo') === 'lcd' ? 'lcd' : 'geo';
  let muted = readStore(STORAGE.muted, '0') === '1';
  AudioFx.setMuted(muted);

  function getBest(mode, seed) {
    const key = mode === 'daily' ? STORAGE.bestDailyPrefix + seed : STORAGE.bestEndless;
    return parseInt(readStore(key, '0'), 10) || 0;
  }
  function saveBest(mode, seed, score) {
    if (score > getBest(mode, seed)) {
      const key = mode === 'daily' ? STORAGE.bestDailyPrefix + seed : STORAGE.bestEndless;
      writeStore(key, score);
      return true;
    }
    return false;
  }
  function getRecentRuns() {
    try { const arr = JSON.parse(readStore(STORAGE.recent, '[]')); return Array.isArray(arr) ? arr.slice(0, 5) : []; } catch { return []; }
  }
  function logRun(entry) {
    const list = getRecentRuns();
    list.unshift(entry);
    try { localStorage.setItem(STORAGE.recent, JSON.stringify(list.slice(0, 5))); } catch {}
  }

  const urlParams = new URLSearchParams(location.search);
  const rawMode = urlParams.get('mode');
  const paramMode = rawMode === 'daily' ? 'daily' : (rawMode === 'endless' ? 'endless' : '');
  const paramSeed = urlParams.get('seed') || '';
  const paramTarget = Math.max(0, parseInt(urlParams.get('target') || '0', 10) || 0);
  const initialMode = paramMode || (paramSeed ? 'daily' : 'endless');
  const urlChallenge = { mode: initialMode, seed: paramSeed, target: paramTarget };

  let state = Engine.createInitialState({
    mode: initialMode,
    seed: paramSeed || undefined,
    targetScore: paramTarget
  });
  let isNewBest = false;

  globalThis.webAppCanReload = () => state.status === 'idle' || state.status === 'gameover';

  function applyTheme() {
    document.body.dataset.theme = theme;
    el('themeToggle').textContent = theme === 'lcd' ? 'LCD' : 'GEO';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', theme === 'lcd' ? '#d9dfc9' : '#f5f3ec');
  }
  function applyMuteUI() {
    el('muteBtn').setAttribute('aria-pressed', String(muted));
    el('iconSoundOn').hidden = muted;
    el('iconSoundOff').hidden = !muted;
  }

  function renderRecentRuns() {
    const { t } = currentT();
    const listEl = el('recentList');
    const emptyEl = el('recentEmpty');
    const runs = getRecentRuns();
    listEl.textContent = '';
    emptyEl.hidden = runs.length > 0;
    for (const r of runs) {
      const li = document.createElement('li');
      const left = document.createElement('span');
      left.className = 'recent-tag';
      left.textContent = r.mode === 'daily' ? t.daily : t.endless;
      const right = document.createElement('strong');
      right.className = 'num';
      right.dir = 'ltr';
      right.textContent = String(r.score);
      li.append(left, right);
      listEl.append(li);
    }
  }

  function syncUI() {
    const { t } = currentT();
    const best = Math.max(state.score, getBest(state.mode, state.seed));

    el('scoreVal').textContent = String(state.score);
    el('bestVal').textContent = String(best);
    el('rowsVal').textContent = String(Math.max(0, state.furthestRow - 1));
    el('comboVal').textContent = `×${state.combo}`;

    el('mScoreVal').textContent = String(state.score);
    el('mBestVal').textContent = String(best);
    el('mComboVal').textContent = `×${state.combo}`;

    el('modeEndless').classList.toggle('active', state.mode === 'endless');
    el('modeEndless').setAttribute('aria-pressed', String(state.mode === 'endless'));
    el('modeDaily').classList.toggle('active', state.mode === 'daily');
    el('modeDaily').setAttribute('aria-pressed', String(state.mode === 'daily'));
    el('idleModeTag').textContent = state.mode === 'daily' ? `${t.daily} · ${state.seed}` : t.endless;
    el('seedTag').textContent = state.seed;

    const banner = el('challengeBanner');
    if (state.targetScore > 0) {
      banner.hidden = false;
      el('challengeTargetVal').textContent = String(state.targetScore);
    } else {
      banner.hidden = true;
    }

    const pauseDisabled = state.status === 'idle' || state.status === 'gameover' || state.status === 'countdown';
    el('pauseBtn').disabled = pauseDisabled;
    el('pauseBtn').textContent = state.status === 'paused' ? t.resume : t.pause;
    el('mPauseBtn').disabled = pauseDisabled;

    el('stageOverlay').hidden = state.status === 'playing';
    el('panelIdle').hidden = state.status !== 'idle';
    el('panelPaused').hidden = state.status !== 'paused';
    el('panelCountdown').hidden = state.status !== 'countdown';
    el('panelGameOver').hidden = state.status !== 'gameover';

    if (state.status === 'countdown') {
      el('countdownVal').textContent = String(Math.max(1, Math.ceil(state.countdown / 0.45)));
    }
    if (state.status === 'gameover') {
      el('newBestBadge').hidden = !isNewBest;
      el('finalScoreVal').textContent = String(state.score);
      const out = el('targetOutcome');
      if (state.targetScore > 0) {
        out.hidden = false;
        out.textContent = state.score >= state.targetScore ? (t.targetBeaten || 'Target beaten!') : (t.targetMissed || 'Below target — try again');
      } else {
        out.hidden = true;
      }
    }
  }

  function translate() {
    const { code, t } = currentT();
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = t.appTitle || 'Cross Beat';
    language.options[0].textContent = t.auto;
    language.value = choice || 'auto';
    for (const id of ['language', 'help', 'close']) {
      if (el(id) && t[id]) el(id).setAttribute('aria-label', t[id]);
    }
    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (t[key] !== undefined) node.textContent = t[key];
    }
    const moreApps = el('moreApps');
    if (moreApps) moreApps.setAttribute('aria-label', t.moreAppsAria);
    const fb = el('feedback');
    if (fb) {
      const ver = typeof RELEASE === 'string' ? RELEASE : '';
      const params = new URLSearchParams({ app: 'cross-beat', v: ver, lang: code });
      fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
    }
    renderRecentRuns();
    syncUI();
  }

  language.onchange = () => {
    choice = matchLanguage(language.value);
    try {
      if (choice) localStorage.setItem(STORAGE.lang, choice);
      else localStorage.removeItem(STORAGE.lang);
    } catch {}
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };
  window.addEventListener('languagechange', () => { if (!choice) translate(); });

  function handleStart(modeOverride = null) {
    const mode = modeOverride || state.mode;
    const useChallenge = mode === urlChallenge.mode && (urlChallenge.seed || urlChallenge.target > 0);
    const seed = useChallenge && urlChallenge.seed
      ? urlChallenge.seed
      : (mode === 'daily' ? Engine.todaySeed() : undefined);
    const targetScore = useChallenge ? urlChallenge.target : 0;
    isNewBest = false;
    state = Engine.startRun(state, { mode, seed, targetScore });
    syncUI();
  }

  function handleModeSwitch(newMode) {
    const useChallenge = newMode === urlChallenge.mode && (urlChallenge.seed || urlChallenge.target > 0);
    const seed = useChallenge && urlChallenge.seed
      ? urlChallenge.seed
      : (newMode === 'daily' ? Engine.todaySeed() : undefined);
    const targetScore = useChallenge ? urlChallenge.target : 0;
    isNewBest = false;
    state = Engine.createInitialState({ mode: newMode, seed, targetScore });
    syncUI();
  }

  function handlePauseToggle() {
    if (state.status === 'playing') { Engine.pauseGame(state); syncUI(); }
    else if (state.status === 'paused') { Engine.resumeGame(state, true); AudioFx.countdown(3); syncUI(); }
  }

  function onGameOver(cause) {
    if (cause === 'splash') AudioFx.splash();
    else AudioFx.crash();
    isNewBest = saveBest(state.mode, state.seed, state.score);
    logRun({ mode: state.mode, score: state.score, seed: state.seed });
    renderRecentRuns();
    syncUI();
  }

  function doHop(dir) {
    if (state.status === 'idle') {
      handleStart();
      if (dir !== 'up') return;
    }
    if (!Engine.hop(state, dir)) return;
    for (const ev of state.events) {
      if (ev.type === 'combo') AudioFx.combo(ev.combo);
      else if (ev.type === 'hop') AudioFx.hop();
      else if (ev.type === 'gameover') onGameOver(ev.cause);
    }
    syncUI();
  }

  async function handleShare() {
    const { t } = currentT();
    const displayScore = state.score > 0 ? state.score : getBest(state.mode, state.seed);
    let url = '';
    if (/^https?:$/.test(location.protocol)) {
      const u = new URL(location.origin + location.pathname);
      u.searchParams.set('mode', state.mode);
      u.searchParams.set('seed', state.seed);
      if (displayScore > 0) u.searchParams.set('target', String(displayScore));
      url = u.toString();
    }
    const title = t.appTitle || 'Cross Beat';
    const text = `${title} (${state.mode === 'daily' ? t.daily : t.endless}) — ${displayScore}`;
    const summary = url ? `${text}\n${url}` : text;
    if (typeof navigator.share === 'function') {
      try { await navigator.share(url ? { title, text, url } : { title, text }); return; } catch (err) { if (err?.name === 'AbortError') return; }
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try { await navigator.clipboard.writeText(summary); showToast(t.shareCopied); return; } catch {}
    }
    try {
      const area = document.createElement('textarea');
      area.value = summary;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      showToast(ok ? t.shareCopied : t.shareFailed);
    } catch { showToast(t.shareFailed); }
  }

  el('help').onclick = () => { if (state.status === 'playing') { Engine.pauseGame(state); syncUI(); } dialog.showModal(); };
  el('themeToggle').onclick = () => { theme = theme === 'geo' ? 'lcd' : 'geo'; writeStore(STORAGE.theme, theme); applyTheme(); };
  el('muteBtn').onclick = () => { muted = !muted; AudioFx.setMuted(muted); writeStore(STORAGE.muted, muted ? '1' : '0'); applyMuteUI(); };
  el('startBtn').onclick = () => handleStart();
  el('retryBtn').onclick = () => handleStart();
  el('resumeBtn').onclick = () => handlePauseToggle();
  el('overlayRestartBtn').onclick = () => handleStart();
  el('pauseBtn').onclick = () => handlePauseToggle();
  el('mPauseBtn').onclick = () => handlePauseToggle();
  el('restartBtn').onclick = () => handleStart();
  el('modeEndless').onclick = () => handleModeSwitch('endless');
  el('modeDaily').onclick = () => handleModeSwitch('daily');
  el('share').onclick = () => handleShare();
  el('overlayShareBtn').onclick = () => handleShare();

  el('btnLeft').onclick = () => doHop('left');
  el('btnUp').onclick = () => doHop('up');
  el('btnDown').onclick = () => doHop('down');
  el('btnRight').onclick = () => doHop('right');

  const canvas = el('field');
  let pStartX = null, pStartY = null;
  canvas.addEventListener('pointerdown', e => { pStartX = e.clientX; pStartY = e.clientY; });
  canvas.addEventListener('pointerup', e => {
    if (pStartX === null || pStartY === null) return;
    const dx = e.clientX - pStartX;
    const dy = e.clientY - pStartY;
    pStartX = null; pStartY = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) {
      if (state.status === 'playing') doHop('up');
      return;
    }
    if (Math.abs(dx) > Math.abs(dy)) doHop(dx > 0 ? 'right' : 'left');
    else doHop(dy > 0 ? 'down' : 'up');
  });

  window.addEventListener('keydown', e => {
    if (dialog.open) return;
    if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); doHop('left'); }
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); doHop('right'); }
    else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); doHop('up'); }
    else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); doHop('down'); }
    else if (e.key === ' ' || e.key === 'Enter') {
      if (state.status === 'idle' || state.status === 'gameover') { e.preventDefault(); handleStart(); }
    } else if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
      if (state.status === 'playing' || state.status === 'paused') { e.preventDefault(); handlePauseToggle(); }
    } else if (e.key === 'm' || e.key === 'M') { el('muteBtn').click(); }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.status === 'playing') { Engine.pauseGame(state); syncUI(); }
  });
  window.addEventListener('blur', () => {
    if (state.status === 'playing') { Engine.pauseGame(state); syncUI(); }
  });

  const ctx = canvas.getContext('2d');
  function getPalette() {
    if (theme === 'lcd') {
      return {
        safe: '#b4c096', road: '#a5b287', river: '#8d9b72', line: '#43503d',
        car: '#1e271b', raft: '#1e271b', raftInner: '#b4c096', hero: '#1e271b', heroEye: '#b4c096'
      };
    }
    return {
      safe: '#26332c', road: '#1c2023', river: '#22384c', line: 'rgba(245,243,236,0.16)',
      car: '#d99b26', raft: '#49a078', raftInner: '#1c2023', hero: '#f5f3ec', heroEye: '#1c2023'
    };
  }

  function render() {
    const pal = getPalette();
    ctx.save();
    if (state.shakeTimer > 0) {
      const m = (state.shakeTimer / 0.25) * 5;
      ctx.translate((Math.random() - 0.5) * m * 2, (Math.random() - 0.5) * m * 2);
    }

    const baseRow = Math.floor(state.cameraRow);
    const frac = state.cameraRow - baseRow;

    for (let i = -1; i <= Engine.VISIBLE_ROWS + 1; i++) {
      const r = baseRow + i;
      const lane = state.lanes.get(r);
      const y = Engine.H - (i + 1 - frac) * Engine.CELL;
      const type = lane ? lane.type : 'safe';

      ctx.fillStyle = type === 'road' ? pal.road : (type === 'river' ? pal.river : pal.safe);
      ctx.fillRect(0, y, Engine.W, Engine.CELL);

      if (type === 'road') {
        ctx.fillStyle = pal.line;
        for (let dx = 10; dx < Engine.W; dx += 36) ctx.fillRect(dx, y + Engine.CELL - 2, 18, 2);
      } else if (type === 'river') {
        ctx.fillStyle = pal.line;
        for (let dx = 14; dx < Engine.W; dx += 44) ctx.fillRect(dx, y + Engine.CELL / 2 - 1, 16, 2);
      }

      if (!lane) continue;
      if (type === 'road') {
        ctx.fillStyle = pal.car;
        for (const car of lane.items) {
          ctx.fillRect(car.x, y + 7, car.w, Engine.CELL - 14);
          ctx.fillStyle = pal.raftInner;
          const frontX = lane.speed > 0 ? car.x + car.w - 8 : car.x + 3;
          ctx.fillRect(frontX, y + 11, 5, Engine.CELL - 22);
          ctx.fillStyle = pal.car;
        }
      } else if (type === 'river') {
        for (const raft of lane.items) {
          ctx.fillStyle = pal.raft;
          ctx.fillRect(raft.x, y + 6, raft.w, Engine.CELL - 12);
          ctx.strokeStyle = pal.raftInner;
          ctx.lineWidth = 2;
          ctx.strokeRect(raft.x + 4, y + 10, raft.w - 8, Engine.CELL - 20);
        }
      }
    }

    // Player geometric icon
    const py = Engine.H - (state.row - state.cameraRow + 0.5) * Engine.CELL;
    ctx.fillStyle = pal.hero;
    ctx.beginPath();
    ctx.arc(state.px, py, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.heroEye;
    ctx.fillRect(state.px - 5, py - 5, 3, 4);
    ctx.fillRect(state.px + 2, py - 5, 3, 4);
    ctx.restore();
  }

  let lastTime = performance.now();
  let accumulator = 0;
  let lastUiSync = 0;

  function frame(now) {
    const rawDt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    accumulator += rawDt;

    let changed = false;
    while (accumulator >= Engine.FIXED_DT) {
      const prevStatus = state.status;
      Engine.stepFixed(state, Engine.FIXED_DT);
      accumulator -= Engine.FIXED_DT;
      for (const ev of state.events) {
        if (ev.type === 'countdown') AudioFx.countdown(ev.beat);
        else if (ev.type === 'gameover') { onGameOver(ev.cause); changed = true; }
      }
      if (state.status !== prevStatus) changed = true;
    }

    render();
    if (changed || (state.status === 'playing' && now - lastUiSync >= 90) || state.status === 'countdown') {
      syncUI();
      lastUiSync = now;
    }
    requestAnimationFrame(frame);
  }

  applyTheme();
  applyMuteUI();
  translate();
  requestAnimationFrame(frame);
})();

;(function () {
  const fsBtn = document.getElementById('fullscreenBtn');
  const fsExitBtn = document.getElementById('fsExitBtn');
  const fsTarget = document.querySelector('.play-col, .stage-col, main');
  if (!fsBtn || !fsTarget) return;
  if (!document.fullscreenEnabled) {
    fsBtn.hidden = true;
    return;
  }
  function toggleFs() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(function () {});
    } else {
      fsTarget.requestFullscreen().catch(function () {});
    }
  }
  function syncFs() {
    const isFs = !!document.fullscreenElement;
    if (fsExitBtn) fsExitBtn.hidden = !isFs;
  }
  fsBtn.addEventListener('click', toggleFs);
  if (fsExitBtn) fsExitBtn.addEventListener('click', toggleFs);
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (document.querySelector('dialog[open]')) return;
    if (e.key && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      toggleFs();
    }
  });
})();

;(() => {
  const b = typeof document !== 'undefined' && document.getElementById('helpShareApp');
  if (!b || b.dataset.boundShareApp) return;
  b.dataset.boundShareApp = '1';
  b.addEventListener('click', async () => {
    const u = (location.protocol === 'http:' || location.protocol === 'https:') ? (location.origin + location.pathname) : location.href;
    const title = document.title || '';
    try {
      if (navigator.share) { await navigator.share({ title, url: u }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(u); } catch { const ta = document.createElement('textarea'); ta.value = u; ta.setAttribute('readonly',''); ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch {} document.body.removeChild(ta); }
  });
})();

/* Retro Encyclopedia Fullscreen Max-Fill Fit v2 */
;(function () {
  function fitFsCanvas() {
    const fsEl = document.fullscreenElement;
    const all = document.querySelectorAll('canvas:not(#contactSheet)');
    if (!fsEl) {
      all.forEach(function (cv) {
        cv.style.removeProperty('width');
        cv.style.removeProperty('height');
      });
      return;
    }
    const cv = fsEl.querySelector('canvas:not(#contactSheet)');
    if (!cv) return;
    const wrap = cv.parentElement || fsEl;
    const availW = Math.max(100, wrap.clientWidth);
    const availH = Math.max(100, wrap.clientHeight);
    const cw = cv.width || 480;
    const ch = cv.height || 320;
    const scale = Math.min(availW / cw, availH / ch);
    cv.style.setProperty('width', Math.floor(cw * scale) + 'px', 'important');
    cv.style.setProperty('height', Math.floor(ch * scale) + 'px', 'important');
  }
  function scheduleFit() {
    fitFsCanvas();
    requestAnimationFrame(fitFsCanvas);
    setTimeout(fitFsCanvas, 120);
  }
  document.addEventListener('fullscreenchange', scheduleFit);
  window.addEventListener('resize', function () {
    if (document.fullscreenElement) fitFsCanvas();
  });
})();
