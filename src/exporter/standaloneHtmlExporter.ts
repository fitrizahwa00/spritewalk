import type { SerializedShowcaseBundle } from '../types';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates a 100% self-contained single-file HTML showcase that clients can open
 * offline or via any static hosting (Vercel, Netlify Drop, itch.io, GitHub Pages).
 */
export function generateStandaloneShowcaseHtml(bundle: SerializedShowcaseBundle): string {
  const safeJson = JSON.stringify(bundle).replace(/<\//g, '<\\/');
  const title = escapeHtml(bundle.name || 'Sprite Showcase');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<title>${title} — Interactive Walk Cycle Showcase</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { height: 100%; overflow: hidden; overscroll-behavior: none; background: #f8f8f9; color: #09090b; font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; font-size: 13px; -webkit-font-smoothing: antialiased; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
  #app { position: relative; width: 100vw; height: 100vh; height: 100dvh; display: flex; flex-direction: column; }
  .topbar {
    height: 48px; flex-shrink: 0; padding: 0 14px;
    background: #ffffff; border-bottom: 1px solid rgba(0,0,0,0.08);
    display: flex; align-items: center; justify-content: space-between; gap: 12px; z-index: 10;
  }
  .brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .title { font-weight: 600; font-size: 13px; color: #09090b; white-space: nowrap; }
  .meta { font-size: 11.5px; color: #71717a; font-family: ui-monospace, SFMono-Regular, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .controls { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #52525b; }
  .controls label { display: inline-flex; align-items: center; gap: 5px; }
  select, input[type="range"] { accent-color: #18181b; }
  select {
    height: 28px; background: #f8f8f9; color: #09090b; border: 1px solid rgba(0,0,0,0.12);
    border-radius: 7px; padding: 0 8px; font-size: 12px; outline: none;
  }
  .top-btn {
    height: 28px; padding: 0 10px; border-radius: 7px; border: 1px solid rgba(0,0,0,0.12);
    background: #f8f8f9; color: #09090b; font-size: 12px; font-weight: 500; cursor: pointer;
  }
  .top-btn.active { background: #18181b; color: #fafafa; border-color: transparent; }
  .tuning-pop {
    position: fixed; top: 54px; right: 12px; width: 270px; max-width: calc(100vw - 24px);
    background: #ffffff; border: 1px solid rgba(0,0,0,0.14); border-radius: 12px;
    box-shadow: 0 14px 36px rgba(0,0,0,0.18); z-index: 40; display: none; overflow: hidden;
  }
  .tuning-pop.open { display: block; }
  .tuning-head {
    display: flex; align-items: center; justify-content: space-between; padding: 10px 12px;
    border-bottom: 1px solid rgba(0,0,0,0.08); font-size: 12px; font-weight: 600;
  }
  .tuning-body { display: flex; flex-direction: column; gap: 11px; padding: 12px; }
  .tuning-row { display: flex; flex-direction: column; gap: 5px; }
  .tuning-row-top { display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: #52525b; }
  .tuning-num {
    display: inline-flex; align-items: center; height: 26px; border-radius: 6px;
    border: 1px solid rgba(0,0,0,0.14); background: #f8f8f9; padding-right: 6px;
  }
  .tuning-num input {
    width: 52px; height: 100%; border: none; background: transparent; color: #09090b;
    font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; text-align: right; outline: none; padding-right: 3px;
  }
  .tuning-num span { font-size: 10px; color: #71717a; font-family: ui-monospace, SFMono-Regular, monospace; }
  .stage-wrap { position: relative; flex: 1; min-height: 0; }
  canvas { width: 100%; height: 100%; display: block; image-rendering: pixelated; -webkit-user-drag: none; }
  .pill-btn {
    height: 32px; padding: 0 10px; border-radius: 8px;
    background: rgba(255, 255, 255, 0.86); color: #52525b;
    border: 1px solid rgba(0,0,0,0.14); backdrop-filter: blur(10px);
    font-size: 12px; cursor: pointer; font-weight: 500;
  }
  .pill-btn:hover { color: #09090b; border-color: rgba(0,0,0,0.28); }
  .pill-btn.active { background: #18181b; border-color: transparent; color: #fafafa; }
  .bottom {
    position: absolute; left: max(16px, env(safe-area-inset-left)); right: max(16px, env(safe-area-inset-right)); bottom: max(16px, env(safe-area-inset-bottom));
    display: flex; align-items: flex-end; justify-content: space-between;
    pointer-events: none; z-index: 10;
  }
  .switchers-stack {
    position: absolute; top: 14px; left: 50%; transform: translateX(-50%);
    z-index: 12; display: flex; flex-direction: column; align-items: center; gap: 6px;
    max-width: calc(100% - 32px); pointer-events: none;
  }
  .set-switcher {
    pointer-events: auto; display: inline-flex; flex-wrap: wrap; justify-content: center;
    gap: 2px; padding: 3px; border-radius: 999px; background: rgba(255, 255, 255, 0.88);
    border: 1px solid rgba(0,0,0,0.14); backdrop-filter: blur(10px);
  }
  .set-pill {
    border: none; background: transparent; color: #52525b; font-size: 12px;
    font-weight: 500; padding: 4px 12px; border-radius: 999px; cursor: pointer;
  }
  .set-pill:hover { color: #09090b; }
  .set-pill.active { background: #18181b; color: #fafafa; font-weight: 600; }
  .pad { pointer-events: auto; display: flex; flex-direction: column; align-items: center; gap: 4px; user-select: none; }
  .pad-row { display: flex; gap: 4px; }
  .key {
    width: 34px; height: 34px; border-radius: 8px; border: 1px solid rgba(0,0,0,0.14);
    background: rgba(255, 255, 255, 0.86); color: #52525b; font-weight: 600; font-size: 11.5px;
    font-family: ui-monospace, SFMono-Regular, monospace;
    cursor: pointer; backdrop-filter: blur(10px); touch-action: none;
  }
  .key.wide { width: 72px; font-size: 10.5px; }
  .key.active, .key:active { background: #18181b; border-color: transparent; color: #fafafa; transform: translateY(1px); }
  .actions { pointer-events: auto; display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
  kbd {
    background: rgba(0,0,0,0.08); color: #09090b;
    border-radius: 4px; padding: 1px 5px; font-size: 10.5px; margin-right: 5px;
  }
  @media (pointer: coarse), (max-width: 640px) {
    .key { width: 46px; height: 46px; font-size: 13px; border-radius: 10px; }
    .key.wide { width: 92px; height: 42px; }
    .pad, .pad-row { gap: 6px; }
    .pill-btn { height: 40px; padding: 0 12px; font-size: 12.5px; }
    .set-pill { padding: 6px 13px; font-size: 12.5px; }
  }
  @media (max-width: 640px) {
    .topbar { padding: 0 10px; gap: 8px; }
    .meta { display: none; }
    .controls { gap: 6px; }
    .controls label { font-size: 11px; gap: 4px; }
    .controls input[type="range"] { width: 56px; }
    .set-switcher { flex-wrap: nowrap; justify-content: flex-start; overflow-x: auto; max-width: 100%; scrollbar-width: none; }
    .set-switcher::-webkit-scrollbar { display: none; }
    kbd { display: none; }
  }
</style>
</head>
<body>
<div id="app">
  <div class="topbar">
    <div class="brand">
      <div class="title">${title}</div>
      <div class="meta" id="hud">Loading...</div>
    </div>
    <div class="controls">
      <label>Zoom <input id="zoom" type="range" min="1" max="10" step="1" /></label>
      <button id="tuning-btn" class="top-btn" type="button">Speed</button>
      <select id="bg">
        <option value="grid-dark">Dark Grid</option>
        <option value="grid-light">Light Grid</option>
        <option value="meadow">Meadow</option>
        <option value="dungeon">Dungeon</option>
        <option value="solid-dark">Solid Dark</option>
        <option value="solid-light">Solid Light</option>
      </select>
    </div>
  </div>
  <div id="tuning-pop" class="tuning-pop">
    <div class="tuning-head">
      <span>Speed &amp; Timing</span>
      <button id="tuning-reset" class="top-btn" type="button" style="height:22px;padding:0 8px;font-size:11px">Reset</button>
    </div>
    <div class="tuning-body">
      <div class="tuning-row">
        <div class="tuning-row-top">
          <span>Walk Speed</span>
          <div class="tuning-num"><input id="walkspeed-num" type="number" min="5" max="500" /><span>px/s</span></div>
        </div>
        <input id="walkspeed-range" type="range" min="10" max="220" step="5" />
      </div>
      <div class="tuning-row">
        <div class="tuning-row-top">
          <span>Idle Timing</span>
          <div class="tuning-num"><input id="idlems-num" type="number" min="0" max="10000" placeholder="auto" /><span>ms</span></div>
        </div>
        <input id="idlems-range" type="range" min="50" max="2000" step="10" />
      </div>
      <div class="tuning-row">
        <div class="tuning-row-top">
          <span>Walk Timing</span>
          <div class="tuning-num"><input id="walkms-num" type="number" min="0" max="10000" placeholder="auto" /><span>ms</span></div>
        </div>
        <input id="walkms-range" type="range" min="30" max="1000" step="10" />
      </div>
    </div>
  </div>
  <div class="stage-wrap">
    <canvas id="stage"></canvas>
    <div class="switchers-stack">
      <div id="char-switcher" class="set-switcher" style="display:none"></div>
      <div id="set-switcher" class="set-switcher" style="display:none"></div>
    </div>
    <div class="bottom">
      <div class="pad" id="pad"></div>
      <div class="actions" id="actions"></div>
    </div>
  </div>
</div>
<script>
const BUNDLE = ${safeJson};
(function () {
  const canvas = document.getElementById('stage');
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') e.preventDefault();
  });
  const ctx = canvas.getContext('2d');
  const hudEl = document.getElementById('hud');
  const zoomEl = document.getElementById('zoom');
  const bgEl = document.getElementById('bg');
  const tuningBtn = document.getElementById('tuning-btn');
  const tuningPop = document.getElementById('tuning-pop');
  const tuningReset = document.getElementById('tuning-reset');
  const walkSpeedNum = document.getElementById('walkspeed-num');
  const walkSpeedRange = document.getElementById('walkspeed-range');
  const idleMsNum = document.getElementById('idlems-num');
  const idleMsRange = document.getElementById('idlems-range');
  const walkMsNum = document.getElementById('walkms-num');
  const walkMsRange = document.getElementById('walkms-range');
  const padEl = document.getElementById('pad');
  const actionsEl = document.getElementById('actions');
  const charSwitcherEl = document.getElementById('char-switcher');
  const setSwitcherEl = document.getElementById('set-switcher');

  const rawChars = (BUNDLE.characters && BUNDLE.characters.length > 0)
    ? BUNDLE.characters
    : [{
        id: 'default',
        name: BUNDLE.name || 'Character',
        frameWidth: BUNDLE.frameWidth,
        frameHeight: BUNDLE.frameHeight,
        atlasDataUrl: BUNDLE.atlasDataUrl,
        columns: BUNDLE.columns,
        clips: BUNDLE.clips,
        mapping: BUNDLE.mapping,
        sets: BUNDLE.sets,
        activeSetId: BUNDLE.activeSetId
      }];

  const allChars = rawChars.map((ch) => {
    const chSets = (ch.sets && ch.sets.length > 0)
      ? ch.sets
      : [{ id: 'default', name: 'Default', mapping: ch.mapping }];
    const img = new Image();
    img.src = ch.atlasDataUrl || BUNDLE.atlasDataUrl;
    return {
      id: ch.id,
      name: ch.name,
      frameWidth: ch.frameWidth,
      frameHeight: ch.frameHeight,
      columns: ch.columns,
      clips: ch.clips,
      clipMap: new Map(ch.clips.map((c) => [c.id, c])),
      sets: chSets,
      activeSetId: (ch.activeSetId && chSets.some((s) => s.id === ch.activeSetId)) ? ch.activeSetId : chSets[0].id,
      atlasImg: img
    };
  });

  let currentChar = allChars.find((c) => c.id === BUNDLE.activeCharacterId) || allChars[0];
  let currentSet = currentChar.sets.find((s) => s.id === currentChar.activeSetId) || currentChar.sets[0];

  function renderActionButtons() {
    actionsEl.innerHTML = '';
    const sprintBtn = document.createElement('button');
    sprintBtn.className = 'pill-btn';
    sprintBtn.innerHTML = '<kbd>Shift</kbd>Sprint';
    sprintBtn.onpointerdown = () => { vkeys.add('shift'); sprintBtn.classList.add('active'); };
    sprintBtn.onpointerup = sprintBtn.onpointerleave = () => { vkeys.delete('shift'); sprintBtn.classList.remove('active'); };
    actionsEl.appendChild(sprintBtn);

    (currentSet.mapping.actions || []).forEach((act) => {
      const btn = document.createElement('button');
      btn.className = 'pill-btn';
      btn.innerHTML = '<kbd>' + act.key.toUpperCase() + '</kbd>' + act.label;
      btn.onclick = () => {
        if (act.mode === 'oneshot') { state.oneshot = act; state.seqIdx = 0; state.timer = 0; }
        else { state.hold = state.hold && state.hold.id === act.id ? null : act; }
      };
      actionsEl.appendChild(btn);
    });
  }

  function renderCharSwitcher() {
    if (allChars.length <= 1) { charSwitcherEl.style.display = 'none'; return; }
    charSwitcherEl.style.display = 'inline-flex';
    charSwitcherEl.innerHTML = '';
    allChars.forEach((ch) => {
      const b = document.createElement('button');
      b.className = 'set-pill' + (ch.id === currentChar.id ? ' active' : '');
      b.textContent = ch.name;
      b.onclick = () => {
        b.blur();
        currentChar = ch;
        currentSet = currentChar.sets.find((s) => s.id === currentChar.activeSetId) || currentChar.sets[0];
        state.oneshot = null; state.hold = null; state.clipId = null; state.seqIdx = 0; state.timer = 0;
        renderCharSwitcher();
        renderSetSwitcher();
        renderActionButtons();
      };
      charSwitcherEl.appendChild(b);
    });
  }

  function renderSetSwitcher() {
    if (currentChar.sets.length <= 1) { setSwitcherEl.style.display = 'none'; return; }
    setSwitcherEl.style.display = 'inline-flex';
    setSwitcherEl.innerHTML = '';
    currentChar.sets.forEach((s) => {
      const b = document.createElement('button');
      b.className = 'set-pill' + (s.id === currentSet.id ? ' active' : '');
      b.textContent = s.name;
      b.onclick = () => {
        b.blur();
        currentChar.activeSetId = s.id;
        currentSet = s;
        state.oneshot = null;
        state.hold = null;
        state.clipId = null;
        state.seqIdx = 0;
        state.timer = 0;
        renderSetSwitcher();
        renderActionButtons();
      };
      setSwitcherEl.appendChild(b);
    });
  }

  const cfg = Object.assign({
    mode: 'topdown', zoom: 5, moveSpeed: 40, runMultiplier: 1.6,
    animSpeed: 1, stage: 'grid-light', showShadow: true, allowDiagonal: false, enableJump: true
  }, BUNDLE.settings || {});
  const defaultMoveSpeed = cfg.moveSpeed;
  const overrides = { idleMs: undefined, walkMs: undefined };

  function syncTuningUi() {
    const g = (currentSet && currentSet.mapping && currentSet.mapping.groupDurationMs) || {};
    const curIdle = overrides.idleMs !== undefined ? overrides.idleMs : g.idle;
    const curWalk = overrides.walkMs !== undefined ? overrides.walkMs : g.walk;
    walkSpeedNum.value = String(cfg.moveSpeed);
    walkSpeedRange.value = String(Math.max(10, Math.min(220, cfg.moveSpeed)));
    idleMsNum.value = curIdle !== undefined && curIdle !== null ? String(curIdle) : '';
    idleMsRange.value = String(Math.max(50, Math.min(2000, curIdle || 1000)));
    walkMsNum.value = curWalk !== undefined && curWalk !== null ? String(curWalk) : '';
    walkMsRange.value = String(Math.max(30, Math.min(1000, curWalk || 180)));
  }

  zoomEl.value = cfg.zoom;
  bgEl.value = cfg.stage;
  zoomEl.oninput = () => cfg.zoom = Number(zoomEl.value);
  bgEl.onchange = () => cfg.stage = bgEl.value;
  tuningBtn.onclick = (e) => {
    e.stopPropagation();
    tuningBtn.blur();
    const isOpen = tuningPop.classList.toggle('open');
    tuningBtn.classList.toggle('active', isOpen);
    if (isOpen) syncTuningUi();
  };
  document.addEventListener('pointerdown', (e) => {
    if (tuningPop.classList.contains('open') && !tuningPop.contains(e.target) && e.target !== tuningBtn) {
      tuningPop.classList.remove('open');
      tuningBtn.classList.remove('active');
    }
  });
  walkSpeedRange.oninput = () => { cfg.moveSpeed = Number(walkSpeedRange.value); walkSpeedNum.value = walkSpeedRange.value; };
  walkSpeedNum.oninput = () => {
    const v = Number(walkSpeedNum.value);
    if (Number.isFinite(v) && v >= 5 && v <= 500) { cfg.moveSpeed = Math.round(v); walkSpeedRange.value = String(Math.max(10, Math.min(220, cfg.moveSpeed))); }
  };
  idleMsRange.oninput = () => { overrides.idleMs = Number(idleMsRange.value); idleMsNum.value = idleMsRange.value; };
  idleMsNum.oninput = () => {
    if (idleMsNum.value.trim() === '') { overrides.idleMs = null; return; }
    const v = Number(idleMsNum.value);
    if (Number.isFinite(v) && v >= 0 && v <= 10000) { overrides.idleMs = Math.round(v); idleMsRange.value = String(Math.max(50, Math.min(2000, overrides.idleMs))); }
  };
  walkMsRange.oninput = () => { overrides.walkMs = Number(walkMsRange.value); walkMsNum.value = walkMsRange.value; };
  walkMsNum.oninput = () => {
    if (walkMsNum.value.trim() === '') { overrides.walkMs = null; return; }
    const v = Number(walkMsNum.value);
    if (Number.isFinite(v) && v >= 0 && v <= 10000) { overrides.walkMs = Math.round(v); walkMsRange.value = String(Math.max(30, Math.min(1000, overrides.walkMs))); }
  };
  tuningReset.onclick = () => {
    cfg.moveSpeed = defaultMoveSpeed;
    overrides.idleMs = undefined;
    overrides.walkMs = undefined;
    syncTuningUi();
  };
  syncTuningUi();

  const keys = new Set();
  const vkeys = new Set();
  const state = {
    x: 0, y: 0, jumpY: 0, vy: 0,
    facing: cfg.mode === 'topdown' ? 'down' : 'right',
    lastAxis: 'y',
    clipId: null, seqIdx: 0, timer: 0, oneshot: null, hold: null
  };

  function bindKeyBtn(label, key, wide) {
    const b = document.createElement('button');
    b.className = 'key' + (wide ? ' wide' : '');
    b.textContent = label;
    b.dataset.key = key;
    const down = (e) => {
      e.preventDefault();
      if (key === 'a' || key === 'd') state.lastAxis = 'x';
      else if (key === 'w' || key === 's') state.lastAxis = 'y';
      vkeys.add(key); b.classList.add('active');
    };
    const up = () => { vkeys.delete(key); b.classList.remove('active'); };
    b.onpointerdown = down; b.onpointerup = up; b.onpointerleave = up; b.onpointercancel = up;
    return b;
  }

  const r1 = document.createElement('div'); r1.className = 'pad-row';
  const r2 = document.createElement('div'); r2.className = 'pad-row';
  if (cfg.mode === 'topdown') {
    r1.appendChild(bindKeyBtn('W', 'w'));
    r2.appendChild(bindKeyBtn('A', 'a'));
    r2.appendChild(bindKeyBtn('S', 's'));
    r2.appendChild(bindKeyBtn('D', 'd'));
  } else {
    if (cfg.enableJump) r1.appendChild(bindKeyBtn('JUMP', ' ', true));
    r2.appendChild(bindKeyBtn('A', 'a'));
    r2.appendChild(bindKeyBtn('D', 'd'));
  }
  padEl.appendChild(r1); padEl.appendChild(r2);
  renderCharSwitcher();
  renderSetSwitcher();
  renderActionButtons();

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)) {
      e.preventDefault();
      if (k === 'a' || k === 'd' || k === 'arrowleft' || k === 'arrowright') state.lastAxis = 'x';
      else if (k === 'w' || k === 's' || k === 'arrowup' || k === 'arrowdown') state.lastAxis = 'y';
    }
    const act = (currentSet.mapping.actions || []).find((a) => a.key.toLowerCase() === k);
    if (act && !e.repeat) {
      if (act.mode === 'oneshot') { state.oneshot = act; state.seqIdx = 0; state.timer = 0; }
      else state.hold = act;
    }
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    keys.delete(k);
    if (state.hold && state.hold.key.toLowerCase() === k) state.hold = null;
  });
  window.addEventListener('blur', () => { keys.clear(); vkeys.clear(); state.hold = null; });

  Promise.all(
    allChars.map((ch) =>
      ch.atlasImg.complete
        ? Promise.resolve()
        : new Promise((resolve) => {
            ch.atlasImg.onload = resolve;
            ch.atlasImg.onerror = resolve;
          })
    )
  ).then(() => start());

  function buildSeq(n, dir) {
    if (n <= 1) return [0];
    const f = Array.from({ length: n }, (_, i) => i);
    if (dir === 'reverse') return f.slice().reverse();
    if (dir === 'pingpong') return f.concat(f.slice(1, -1).reverse());
    if (dir === 'pingpong_reverse') { const r = f.slice().reverse(); return r.concat(r.slice(1, -1).reverse()); }
    return f;
  }

  function start() {
    const get = (id) => (id ? currentChar.clipMap.get(id) || null : null);
    const down = (...arr) => arr.some((k) => keys.has(k) || vkeys.has(k));

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    let last = performance.now();
    let lastHud = 0;

    function resolveClip(moving, running, inAir, vy) {
      const m = currentSet.mapping;
      const sFlip = (slot) => Boolean(m.flipSlots && m.flipSlots[slot]);
      const sLim = (slot) => (m.slotFrameLimit && m.slotFrameLimit[slot]) || undefined;
      const baseDur = m.groupDurationMs || {};
      const gDur = {
        idle: overrides.idleMs !== undefined ? (overrides.idleMs === null ? undefined : overrides.idleMs) : baseDur.idle,
        walk: overrides.walkMs !== undefined ? (overrides.walkMs === null ? undefined : overrides.walkMs) : baseDur.walk,
        run: baseDur.run
      };
      const flipForLeft = m.defaultFacing === 'right';
      const defFlip = (d) => m.autoFlipHorizontal ? (d === 'left' ? flipForLeft : d === 'right' ? !flipForLeft : false) : false;

      if (cfg.mode === 'sidescroller') {
        const f = state.facing === 'left' ? 'left' : 'right';
        const fl = defFlip(f);
        if (inAir) {
          if (vy > 20 && get(m.fall)) return { clip: get(m.fall), flip: fl !== sFlip('fall'), label: 'Fall', maxFrames: sLim('fall') };
          if (get(m.jump)) return { clip: get(m.jump), flip: fl !== sFlip('jump'), label: 'Jump', maxFrames: sLim('jump') };
        }
        if (moving) {
          if (running) {
            const rs = f === 'left' ? 'runLeft' : 'runRight';
            if (get(m[rs])) return { clip: get(m[rs]), flip: sFlip(rs), label: 'Run', maxFrames: sLim(rs), overrideDur: gDur.run };
            const ors = f === 'left' ? 'runRight' : 'runLeft';
            if (get(m[ors]) && m.autoFlipHorizontal) return { clip: get(m[ors]), flip: !sFlip(ors), label: 'Run', maxFrames: sLim(ors), overrideDur: gDur.run };
            if (get(m.run)) return { clip: get(m.run), flip: fl !== sFlip('run'), label: 'Run', maxFrames: sLim('run'), overrideDur: gDur.run };
          }
          const ws = f === 'left' ? 'walkLeft' : 'walkRight';
          if (get(m[ws])) return { clip: get(m[ws]), flip: sFlip(ws), label: running ? 'Run' : 'Walk', maxFrames: sLim(ws), overrideDur: gDur.walk };
          const ows = f === 'left' ? 'walkRight' : 'walkLeft';
          if (get(m[ows]) && m.autoFlipHorizontal) return { clip: get(m[ows]), flip: !sFlip(ows), label: running ? 'Run' : 'Walk', maxFrames: sLim(ows), overrideDur: gDur.walk };
          if (get(m.walk)) return { clip: get(m.walk), flip: fl !== sFlip('walk'), label: running ? 'Run' : 'Walk', maxFrames: sLim('walk'), overrideDur: gDur.walk };
        }
        const islot = f === 'left' ? 'idleLeft' : 'idleRight';
        if (get(m[islot])) return { clip: get(m[islot]), flip: sFlip(islot), label: 'Idle', maxFrames: sLim(islot), overrideDur: gDur.idle };
        const oislot = f === 'left' ? 'idleRight' : 'idleLeft';
        if (get(m[oislot]) && m.autoFlipHorizontal) return { clip: get(m[oislot]), flip: !sFlip(oislot), label: 'Idle', maxFrames: sLim(oislot), overrideDur: gDur.idle };
        return { clip: get(m.idle) || get(m.walk) || currentChar.clips[0], flip: fl !== sFlip('idle'), label: 'Idle', maxFrames: sLim('idle'), overrideDur: gDur.idle };
      }

      const f = state.facing;
      if (moving) {
        if (running) {
          const rs = f === 'down' ? 'runDown' : f === 'up' ? 'runUp' : f === 'left' ? 'runLeft' : 'runRight';
          if (get(m[rs])) return { clip: get(m[rs]), flip: sFlip(rs), label: 'Run', maxFrames: sLim(rs), overrideDur: gDur.run };
          if (f === 'left' && m.autoFlipHorizontal && get(m.runRight)) return { clip: get(m.runRight), flip: !sFlip('runRight'), label: 'Run', maxFrames: sLim('runRight'), overrideDur: gDur.run };
          if (f === 'right' && m.autoFlipHorizontal && get(m.runLeft)) return { clip: get(m.runLeft), flip: !sFlip('runLeft'), label: 'Run', maxFrames: sLim('runLeft'), overrideDur: gDur.run };
          if (get(m.run)) return { clip: get(m.run), flip: defFlip(f) !== sFlip('run'), label: 'Run', maxFrames: sLim('run'), overrideDur: gDur.run };
        }
        const ws = f === 'down' ? 'walkDown' : f === 'up' ? 'walkUp' : f === 'left' ? 'walkLeft' : 'walkRight';
        if (get(m[ws])) return { clip: get(m[ws]), flip: sFlip(ws), label: running ? 'Run' : 'Walk', maxFrames: sLim(ws), overrideDur: gDur.walk };
        if (f === 'left' && m.autoFlipHorizontal && get(m.walkRight)) return { clip: get(m.walkRight), flip: !sFlip('walkRight'), label: running ? 'Run' : 'Walk', maxFrames: sLim('walkRight'), overrideDur: gDur.walk };
        if (f === 'right' && m.autoFlipHorizontal && get(m.walkLeft)) return { clip: get(m.walkLeft), flip: !sFlip('walkLeft'), label: running ? 'Run' : 'Walk', maxFrames: sLim('walkLeft'), overrideDur: gDur.walk };
        const gw = get(m.walk) || get(m.walkDown) || get(m.walkRight) || get(m.walkLeft) || get(m.walkUp);
        const gws = get(m.walk) ? 'walk' : get(m.walkDown) ? 'walkDown' : get(m.walkRight) ? 'walkRight' : get(m.walkLeft) ? 'walkLeft' : 'walkUp';
        if (gw) return { clip: gw, flip: defFlip(f) !== sFlip(gws), label: running ? 'Run' : 'Walk', maxFrames: sLim(gws), overrideDur: gDur.walk };
      }
      const islot = f === 'down' ? 'idleDown' : f === 'up' ? 'idleUp' : f === 'left' ? 'idleLeft' : 'idleRight';
      if (get(m[islot])) return { clip: get(m[islot]), flip: sFlip(islot), label: 'Idle', maxFrames: sLim(islot), overrideDur: gDur.idle };
      if (f === 'left' && m.autoFlipHorizontal && get(m.idleRight)) return { clip: get(m.idleRight), flip: !sFlip('idleRight'), label: 'Idle', maxFrames: sLim('idleRight'), overrideDur: gDur.idle };
      if (f === 'right' && m.autoFlipHorizontal && get(m.idleLeft)) return { clip: get(m.idleLeft), flip: !sFlip('idleLeft'), label: 'Idle', maxFrames: sLim('idleLeft'), overrideDur: gDur.idle };
      const gis = get(m.idle) ? 'idle' : get(m.idleDown) ? 'idleDown' : get(m.idleRight) ? 'idleRight' : get(m.idleLeft) ? 'idleLeft' : 'idleUp';
      return { clip: get(m[gis]) || get(m.walkDown) || currentChar.clips[0], flip: defFlip(f) !== sFlip(gis), label: 'Idle', maxFrames: sLim(gis), overrideDur: gDur.idle };
    }

    function drawBg(w, h, groundY) {
      const tile = Math.max(16, 16 * cfg.zoom);
      if (cfg.stage === 'solid-dark' || cfg.stage === 'solid-light') {
        const dark = cfg.stage === 'solid-dark';
        ctx.fillStyle = dark ? '#0f121b' : '#eef2f6';
        ctx.fillRect(0, 0, w, h);
        if (cfg.mode === 'sidescroller') {
          ctx.fillStyle = dark ? '#1b2030' : '#dbe3ec';
          ctx.fillRect(0, groundY, w, h - groundY);
        }
        return;
      }
      if (cfg.stage === 'grid-dark' || cfg.stage === 'grid-light') {
        const dark = cfg.stage === 'grid-dark';
        ctx.fillStyle = dark ? '#0b0b0d' : '#fafafa';
        ctx.fillRect(0, 0, w, h);
        const minor = Math.max(24, tile);
        const ox = (((-state.x * cfg.zoom) % minor) + minor) % minor;
        const oy = cfg.mode === 'topdown' ? (((-state.y * cfg.zoom) % minor) + minor) % minor : 0;
        ctx.strokeStyle = dark ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.05)';
        ctx.beginPath();
        for (let x = ox; x < w; x += minor) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
        for (let y = oy; y < h; y += minor) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
        ctx.stroke();
        if (cfg.mode === 'sidescroller') {
          ctx.fillStyle = dark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)';
          ctx.fillRect(0, groundY, w, h - groundY);
          ctx.fillStyle = dark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.2)'; ctx.fillRect(0, groundY, w, 1);
        }
        return;
      }
      const meadow = cfg.stage === 'meadow';
      if (cfg.mode === 'sidescroller') {
        ctx.fillStyle = meadow ? '#2b394e' : '#141521';
        ctx.fillRect(0, 0, w, groundY);
        ctx.fillStyle = meadow ? '#3b281c' : '#1e202c';
        ctx.fillRect(0, groundY, w, h - groundY);
        ctx.fillStyle = meadow ? '#3d8b40' : '#474c66';
        ctx.fillRect(0, groundY, w, Math.max(4, cfg.zoom * 3));
        return;
      }
      ctx.fillStyle = meadow ? '#376c44' : '#242736';
      ctx.fillRect(0, 0, w, h);
      const sc = Math.floor((state.x * cfg.zoom - w / 2) / tile) - 1;
      const ec = Math.ceil((state.x * cfg.zoom + w / 2) / tile) + 1;
      const sr = Math.floor((state.y * cfg.zoom - h / 2) / tile) - 1;
      const er = Math.ceil((state.y * cfg.zoom + h / 2) / tile) + 1;
      for (let r = sr; r <= er; r++) {
        for (let c = sc; c <= ec; c++) {
          const sx = Math.round(c * tile - state.x * cfg.zoom + w / 2);
          const sy = Math.round(r * tile - state.y * cfg.zoom + h / 2);
          if ((c + r) % 2 === 0) {
            ctx.fillStyle = meadow ? 'rgba(255,255,255,0.03)' : '#282c3e';
            ctx.fillRect(sx, sy, tile, tile);
          }
        }
      }
    }

    function loop(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const rect = canvas.parentElement.getBoundingClientRect();
      const w = rect.width, h = rect.height;
      const groundY = Math.round(h * 0.68);

      let dx = (down('d', 'arrowright') ? 1 : 0) - (down('a', 'arrowleft') ? 1 : 0);
      let dy = cfg.mode === 'topdown' ? ((down('s', 'arrowdown') ? 1 : 0) - (down('w', 'arrowup') ? 1 : 0)) : 0;
      if (!cfg.allowDiagonal && dx !== 0 && dy !== 0) {
        if (state.lastAxis === 'y') dx = 0;
        else dy = 0;
      }
      const shift = down('shift');
      const moving = !state.hold && (dx !== 0 || dy !== 0);

      if (moving) {
        const len = Math.hypot(dx, dy) || 1;
        const spd = cfg.moveSpeed * (shift ? cfg.runMultiplier : 1);
        state.x += (dx / len) * spd * dt;
        if (cfg.mode === 'topdown') state.y += (dy / len) * spd * dt;
        if (cfg.mode === 'sidescroller') state.facing = dx < 0 ? 'left' : 'right';
        else if (Math.abs(dx) > Math.abs(dy)) state.facing = dx < 0 ? 'left' : 'right';
        else if (dy !== 0) state.facing = dy < 0 ? 'up' : 'down';
      }

      if (cfg.mode === 'sidescroller' && cfg.enableJump) {
        if (down(' ', 'w', 'arrowup') && state.jumpY === 0) state.vy = -215;
        if (state.jumpY < 0 || state.vy < 0) {
          state.vy += 640 * dt; state.jumpY += state.vy * dt;
          if (state.jumpY >= 0) { state.jumpY = 0; state.vy = 0; }
        }
      }

      let clip, flip = false, label = 'Idle', oneshot = false, maxF, overrideDur;
      if (state.oneshot && currentChar.clipMap.has(state.oneshot.clipId)) {
        clip = currentChar.clipMap.get(state.oneshot.clipId);
        label = state.oneshot.label; maxF = state.oneshot.maxFrames; oneshot = true;
      } else if (state.hold && currentChar.clipMap.has(state.hold.clipId)) {
        clip = currentChar.clipMap.get(state.hold.clipId);
        label = state.hold.label; maxF = state.hold.maxFrames;
      } else {
        const res = resolveClip(moving, shift, state.jumpY < 0, state.vy);
        clip = res.clip; flip = res.flip; label = res.label; maxF = res.maxFrames; overrideDur = res.overrideDur;
      }

      const usableLen = maxF ? Math.min(clip.frames.length, Math.max(1, maxF)) : clip.frames.length;
      const seq = buildSeq(usableLen, clip.loopDirection);
      const compositeClipKey = currentChar.id + ':' + clip.id;
      if (state.clipId !== compositeClipKey) { state.clipId = compositeClipKey; state.seqIdx = 0; state.timer = 0; }
      if (state.seqIdx >= seq.length) state.seqIdx = 0;
      const fMeta = clip.frames[seq[Math.min(state.seqIdx, seq.length - 1)]];
      const effDur = Math.max(16, overrideDur !== undefined ? overrideDur : fMeta.duration);
      state.timer += dt * 1000 * cfg.animSpeed;
      if (state.timer >= effDur) {
        state.timer = state.timer % effDur;
        state.seqIdx++;
        if (state.seqIdx >= seq.length) {
          state.seqIdx = 0;
          if (oneshot) state.oneshot = null;
        }
      }

      drawBg(w, h, groundY);
      const drawW = Math.round(currentChar.frameWidth * cfg.zoom);
      const drawH = Math.round(currentChar.frameHeight * cfg.zoom);
      const ax = Math.round(w / 2);
      const ay = cfg.mode === 'sidescroller' ? groundY + Math.round(state.jumpY * cfg.zoom) : Math.round(h / 2 + drawH / 2);
      const sx = (fMeta.index % currentChar.columns) * currentChar.frameWidth;
      const sy = Math.floor(fMeta.index / currentChar.columns) * currentChar.frameHeight;

      if (cfg.showShadow) {
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath();
        ctx.ellipse(ax, cfg.mode === 'sidescroller' ? groundY : ay - Math.round(cfg.zoom * 1.5), Math.round(drawW * 0.28), Math.max(3, Math.round(cfg.zoom * 1.8)), 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      const dxPos = Math.round(ax - drawW / 2);
      const dyPos = Math.round(ay - drawH);
      if (flip) {
        ctx.translate(dxPos + drawW, dyPos); ctx.scale(-1, 1);
        ctx.drawImage(currentChar.atlasImg, sx, sy, currentChar.frameWidth, currentChar.frameHeight, 0, 0, drawW, drawH);
      } else {
        ctx.drawImage(currentChar.atlasImg, sx, sy, currentChar.frameWidth, currentChar.frameHeight, dxPos, dyPos, drawW, drawH);
      }
      ctx.restore();

      if (cfg.stage !== 'chroma-green') {
        const isLightBg = cfg.stage === 'grid-light' || cfg.stage === 'solid-light';
        ctx.save();
        ctx.font = '500 11px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = isLightBg ? 'rgba(9, 9, 11, 0.38)' : 'rgba(255, 255, 255, 0.38)';
        ctx.fillText('made by pipiyopi', Math.round(w / 2), h - 18);
        ctx.restore();
      }

      if (now - lastHud > 80) {
        lastHud = now;
        const prefix = (allChars.length > 1 ? currentChar.name + ' · ' : '') + (currentChar.sets.length > 1 ? currentSet.name + ' · ' : '');
        hudEl.textContent = prefix + label + ' · ' + clip.name + ' (' + (seq[Math.min(state.seqIdx, seq.length - 1)] + 1) + '/' + usableLen + ') · WASD to move';
      }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }
})();
</script>
</body>
</html>`;
}
