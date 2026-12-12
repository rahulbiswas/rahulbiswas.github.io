/**
 * Ellie's Storybook Tic-Tac-Toe Toybox — Dieter Rams "Weniger, aber besser" Controller
 * 100% Silent Visual Joy, Zero CDN, Offline-First PWA.
 */

import {
  THEMES,
  OPPONENTS,
  MODES,
  I18N,
  getThemeById,
  getOpponentById,
} from './themes.js';
import {
  createGame,
  getLegalMoves,
  isLegalMove,
  applyMove,
  getExpiringCell,
  getThreatCells,
  isGameOver,
} from './engine.js';
import { chooseAIMove, getOpponentEmotion } from './ai.js';
import { FXEngine } from './fx.js';

const STORAGE_KEYS = {
  theme: 'ellie_ttt_theme',
  mode: 'ellie_ttt_mode',
  opponent: 'ellie_ttt_opponent',
  lang: 'ellie_ttt_lang',
};

const DRAG_THRESHOLD_PX = 6;

const MODE_SVGS = {
  classic: `
    <svg viewBox="0 0 24 24" class="mode-svg" aria-hidden="true">
      <path d="M9 4v16M15 4v16M4 9h16M4 15h16" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>
    </svg>
  `,
  infinity: `
    <svg viewBox="0 0 24 24" class="mode-svg" aria-hidden="true">
      <path d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.356-8-5.096 0-5.096 8 0 8 5.223 0 7.261-8 12.356-8Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `,
  nesting: `
    <svg viewBox="0 0 24 24" class="mode-svg" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.1"/>
      <circle cx="12" cy="12" r="5.3" fill="none" stroke="currentColor" stroke-width="2.1"/>
      <circle cx="12" cy="12" r="2.1" fill="currentColor"/>
    </svg>
  `,
};

const HUMAN_CHIP_SVG = `
  <svg viewBox="0 0 24 24" class="opponent-chip-svg" aria-hidden="true">
    <circle cx="9" cy="8.5" r="3.2" fill="currentColor"/>
    <path d="M3.5 18.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5" fill="currentColor"/>
    <circle cx="16.5" cy="9.5" r="2.6" fill="currentColor" opacity="0.68"/>
    <path d="M13.6 18.5c.4-2.2 2-3.8 4.2-3.8 2.1 0 3.7 1.6 3.7 3.8" fill="currentColor" opacity="0.68"/>
  </svg>
`;

/* ==========================================================================
   Safe localStorage helpers
   ========================================================================== */

function readStorage(key, fallback) {
  try {
    const val = window.localStorage.getItem(key);
    return val !== null ? val : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore private browsing / disabled storage errors.
  }
}

/* ==========================================================================
   DOM References
   ========================================================================== */

const dom = {
  backdropA: document.getElementById('backdrop-a'),
  backdropB: document.getElementById('backdrop-b'),
  themeColorMeta: document.getElementById('theme-color-meta'),

  btnDrawerOpen: document.getElementById('btn-drawer-open'),
  btnRestart: document.getElementById('btn-restart'),

  drawerOverlay: document.getElementById('drawer-overlay'),
  drawerSheet: document.getElementById('toybox-drawer'),
  btnDrawerClose: document.getElementById('btn-drawer-close'),
  themePicker: document.getElementById('theme-picker'),
  modePicker: document.getElementById('mode-picker'),
  opponentPicker: document.getElementById('opponent-picker'),
  btnLang: document.getElementById('btn-lang'),

  opponentMedallion: document.getElementById('opponent-medallion'),
  opponentImg: document.getElementById('opponent-img'),
  trayP1: document.getElementById('tray-p1'),
  trayP2: document.getElementById('tray-p2'),

  btnPlayAgain: document.getElementById('btn-play-again'),
  replayTokens: document.getElementById('replay-tokens'),

  boardBgImg: document.getElementById('board-bg-img'),
  cells: Array.from(document.querySelectorAll('#board-grid .cell')),

  fxCanvas: document.getElementById('fx-canvas'),
  dragGhost: document.getElementById('drag-ghost'),
};

/* ==========================================================================
   Application State
   ========================================================================== */

const app = {
  themeId: getThemeById(readStorage(STORAGE_KEYS.theme, 'garden')).id,
  modeId: MODES.some((m) => m.id === readStorage(STORAGE_KEYS.mode, 'classic'))
    ? readStorage(STORAGE_KEYS.mode, 'classic')
    : 'classic',
  opponentId: getOpponentById(readStorage(STORAGE_KEYS.opponent, 'bunny')).id,
  lang: readStorage(STORAGE_KEYS.lang, 'en') === 'fr' ? 'fr' : 'en',

  state: null,
  selectedSize: { 1: 2, 2: 2 },
  drawerOpen: false,

  // Monotonic concurrency guard for async AI thinking & resets
  gameGen: 0,
  aiTimer: null,
  aiThinking: false,

  // Visual animation trackers
  lastPlaced: null, // { id, cell, gobbled }
  backdropSlot: 'a',
  resizeRaf: null,

  // Active pointer drag state
  drag: null,
};

const fx = new FXEngine(dom.fxCanvas);

/* ==========================================================================
   Helpers
   ========================================================================== */

function getTheme() {
  return getThemeById(app.themeId);
}

function getOpponent() {
  return getOpponentById(app.opponentId);
}

function t() {
  return I18N[app.lang] || I18N.en;
}

function isHumanTurn(state = app.state) {
  if (!state || isGameOver(state)) return false;
  if (state.currentPlayer === 1) return true;
  return Boolean(getOpponent().isHuman);
}

function getCellCenter(cellIndex) {
  const el = dom.cells[cellIndex];
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    width: rect.width,
    height: rect.height,
  };
}

function getCellAtPoint(clientX, clientY) {
  for (let i = 0; i < dom.cells.length; i++) {
    const rect = dom.cells[i].getBoundingClientRect();
    if (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    ) {
      return i;
    }
  }
  return -1;
}

function ensureValidSelectedSize(player) {
  if (app.modeId !== 'nesting' || !app.state?.reserves) {
    app.selectedSize[player] = 2;
    return 2;
  }
  const res = app.state.reserves[player];
  const current = app.selectedSize[player];
  if (current && res[current] > 0) {
    return current;
  }
  for (const preferred of [2, 3, 1]) {
    if (res[preferred] > 0) {
      app.selectedSize[player] = preferred;
      return preferred;
    }
  }
  return current || 2;
}

function getTokenConfig(theme, player) {
  return player === 1 ? theme.p1Token : theme.p2Token;
}

function getPlayerColor(theme, player) {
  return player === 1 ? theme.colors.p1 : theme.colors.p2;
}

function createTokenElement({ theme, player, size, isTop, isStacked, isNew, isGobbled, isExpiring }) {
  const tokenCfg = getTokenConfig(theme, player);
  const isColoring = theme.id === 'coloring' && Boolean(tokenCfg.lineSrc);

  const el = document.createElement('div');
  el.className = 'token';
  el.dataset.player = String(player);
  el.dataset.size = String(size || 2);

  el.classList.add(isTop ? 'token--top' : 'token--under');

  if (isStacked && isTop) {
    el.classList.add('token--stacked');
  }

  if (isColoring) {
    el.classList.add('token--coloring');
    if (isNew && isTop) {
      el.classList.add('token--watercolor-bloom');
    }

    const lineImg = document.createElement('img');
    lineImg.className = 'token-img token-img--line';
    lineImg.src = tokenCfg.lineSrc;
    lineImg.alt = '';
    lineImg.draggable = false;

    const fillImg = document.createElement('img');
    fillImg.className = 'token-img token-img--fill';
    fillImg.src = tokenCfg.src;
    fillImg.alt = '';
    fillImg.draggable = false;

    el.append(lineImg, fillImg);
  } else {
    const img = document.createElement('img');
    img.className = 'token-img';
    img.src = tokenCfg.src;
    img.alt = '';
    img.draggable = false;
    el.appendChild(img);
  }

  if (isNew && isTop) {
    el.classList.add(isGobbled ? 'token--gobble' : 'token--land');
  }

  if (isExpiring && isTop) {
    el.classList.add('token--expiring');
    const ring = document.createElement('span');
    ring.className = 'expiring-ring';
    el.appendChild(ring);
  }

  return el;
}

function createTokenImg(theme, player) {
  const img = document.createElement('img');
  img.src = getTokenConfig(theme, player).src;
  img.alt = '';
  img.draggable = false;
  return img;
}

/* ==========================================================================
   Toy-Box Drawer Initialization & Open/Close
   ========================================================================== */

function buildDrawerControls() {
  // 1. Themes (4 tactile swatches)
  dom.themePicker.innerHTML = '';
  for (const theme of THEMES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'drawer-btn drawer-btn--theme';
    btn.role = 'radio';
    btn.dataset.themeId = theme.id;
    btn.style.setProperty('--swatch-a', theme.colors.accentSoft);
    btn.style.setProperty('--swatch-b', theme.colors.bg);

    const dot = document.createElement('span');
    dot.className = 'theme-swatch-dot';
    dot.textContent = theme.emoji;
    btn.appendChild(dot);

    btn.addEventListener('click', () => selectTheme(theme.id));
    dom.themePicker.appendChild(btn);
  }

  // 2. Modes (3 iconic buttons)
  dom.modePicker.innerHTML = '';
  for (const mode of MODES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'drawer-btn drawer-btn--mode';
    btn.role = 'radio';
    btn.dataset.modeId = mode.id;
    btn.innerHTML = MODE_SVGS[mode.id] || `<span>${mode.icon}</span>`;

    btn.addEventListener('click', () => selectMode(mode.id));
    dom.modePicker.appendChild(btn);
  }

  // 3. Opponents (4 portrait chips)
  dom.opponentPicker.innerHTML = '';
  for (const opp of OPPONENTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'drawer-btn drawer-btn--opponent';
    btn.role = 'radio';
    btn.dataset.opponentId = opp.id;

    if (opp.portrait) {
      const img = document.createElement('img');
      img.className = 'opponent-chip-img';
      img.src = opp.portrait;
      img.alt = '';
      img.draggable = false;
      btn.appendChild(img);
    } else {
      btn.innerHTML = HUMAN_CHIP_SVG;
    }

    btn.addEventListener('click', () => selectOpponent(opp.id));
    dom.opponentPicker.appendChild(btn);
  }
}

function openDrawer() {
  if (app.drawerOpen) return;
  cancelActiveDrag();
  app.drawerOpen = true;
  dom.drawerOverlay.hidden = false;
  dom.btnDrawerOpen.setAttribute('aria-expanded', 'true');
}

function closeDrawer() {
  if (!app.drawerOpen) return;
  app.drawerOpen = false;
  dom.drawerOverlay.hidden = true;
  dom.btnDrawerOpen.setAttribute('aria-expanded', 'false');
}

/* ==========================================================================
   Theme, Localization & Visual Sync
   ========================================================================== */

function applyThemeVisuals(theme, { immediateBackdrop = false } = {}) {
  document.body.dataset.theme = theme.id;

  const root = document.documentElement.style;
  root.setProperty('--bg', theme.colors.bg);
  root.setProperty('--surface', theme.colors.surface);
  root.setProperty('--grid-line', theme.colors.gridLine);
  root.setProperty('--accent', theme.colors.accent);
  root.setProperty('--accent-soft', theme.colors.accentSoft);
  root.setProperty('--p1', theme.colors.p1);
  root.setProperty('--p2', theme.colors.p2);
  root.setProperty('--win-line', theme.colors.winLine);
  root.setProperty('--shimmer', theme.colors.shimmer);
  root.setProperty('--text', theme.colors.text);
  root.setProperty('--ink', theme.colors.ink);

  if (dom.themeColorMeta) {
    dom.themeColorMeta.setAttribute('content', theme.colors.accent);
  }

  const bgUrl = `url("${theme.bgImage}")`;
  if (immediateBackdrop) {
    dom.backdropA.style.backgroundImage = bgUrl;
    dom.backdropA.classList.add('is-visible');
    dom.backdropB.classList.remove('is-visible');
    app.backdropSlot = 'a';
  } else {
    const nextSlot = app.backdropSlot === 'a' ? 'b' : 'a';
    const nextEl = nextSlot === 'a' ? dom.backdropA : dom.backdropB;
    const prevEl = nextSlot === 'a' ? dom.backdropB : dom.backdropA;
    nextEl.style.backgroundImage = bgUrl;
    nextEl.classList.add('is-visible');
    prevEl.classList.remove('is-visible');
    app.backdropSlot = nextSlot;
  }

  if (dom.boardBgImg.getAttribute('src') !== theme.boardImage) {
    dom.boardBgImg.src = theme.boardImage;
  }

  fx.setTheme(theme);

  // Keep painted win line synced in the newly selected theme palette
  if (app.state?.winLine) {
    const p1 = getCellCenter(app.state.winLine.cells[0]);
    const p2 = getCellCenter(app.state.winLine.cells[2]);
    if (p1 && p2) {
      fx.setWinLine(p1, p2, {
        color: theme.colors.winLine,
        secondaryColor: theme.colors.accent,
        style: theme.particleStyle,
      });
    }
  }
}

function updateLocalization() {
  const strings = t();
  document.documentElement.lang = app.lang;
  document.title = strings.title;

  dom.btnRestart.setAttribute('aria-label', strings.playAgain);
  dom.btnRestart.title = strings.playAgain;

  dom.themePicker.setAttribute('aria-label', strings.themeLabel);
  dom.modePicker.setAttribute('aria-label', strings.modeLabel);
  dom.opponentPicker.setAttribute('aria-label', strings.opponentLabel);
  dom.btnLang.setAttribute('aria-label', `${strings.languageLabel}: ${app.lang.toUpperCase()}`);

  for (const opt of dom.btnLang.querySelectorAll('.lang-opt')) {
    opt.classList.toggle('is-current', opt.dataset.lang === app.lang);
  }

  for (const btn of dom.themePicker.querySelectorAll('.drawer-btn--theme')) {
    const theme = getThemeById(btn.dataset.themeId);
    const label = theme.name[app.lang];
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.setAttribute('aria-checked', String(theme.id === app.themeId));
  }

  for (const btn of dom.modePicker.querySelectorAll('.drawer-btn--mode')) {
    const mode = MODES.find((m) => m.id === btn.dataset.modeId) || MODES[0];
    const label = mode.name[app.lang];
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.setAttribute('aria-checked', String(mode.id === app.modeId));
  }

  for (const btn of dom.opponentPicker.querySelectorAll('.drawer-btn--opponent')) {
    const opp = getOpponentById(btn.dataset.opponentId);
    const label = opp.name[app.lang];
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.setAttribute('aria-checked', String(opp.id === app.opponentId));
  }
}

/* ==========================================================================
   Rendering: Corner Restart, Floating Flanks, Board & Iconic Replay Pill
   ========================================================================== */

function renderCornerControls() {
  const isEmpty = !app.state || app.state.moveCount === 0;
  dom.btnRestart.classList.toggle('is-empty-board', isEmpty);
}

function renderFlanks() {
  const opp = getOpponent();
  const state = app.state;
  const gameOver = isGameOver(state);

  // Top / Left Flank: 1P = Floating Expressive Opponent Medallion; 2P = Floating P2 Saucer(s)
  if (opp.isHuman) {
    dom.opponentMedallion.hidden = true;
    dom.trayP2.hidden = false;
    renderSaucerTray(dom.trayP2, 2);
  } else {
    dom.opponentMedallion.hidden = false;
    dom.trayP2.hidden = true;

    if (opp.portrait && dom.opponentImg.getAttribute('src') !== opp.portrait) {
      dom.opponentImg.src = opp.portrait;
    }
    dom.opponentMedallion.setAttribute('aria-label', opp.name[app.lang]);
    dom.opponentMedallion.title = opp.name[app.lang];

    const emotion = app.aiThinking && !gameOver ? 'thinking' : getOpponentEmotion(state, 2);
    dom.opponentMedallion.dataset.emotion = emotion;
    dom.opponentMedallion.classList.toggle('is-active-turn', !gameOver && state.currentPlayer === 2);
    dom.opponentMedallion.classList.toggle('is-winner', state.winner === 2);
  }

  // Bottom / Right Flank: During play = Ellie's Saucer(s); On Game Over = Iconic Play-Again Pill
  if (gameOver) {
    dom.trayP1.hidden = true;
    renderReplayPill();
  } else {
    dom.btnPlayAgain.hidden = true;
    dom.trayP1.hidden = false;
    renderSaucerTray(dom.trayP1, 1);
  }
}

function renderSaucerTray(container, player) {
  const theme = getTheme();
  const opp = getOpponent();
  const state = app.state;
  const strings = t();

  const isPlayerHuman = player === 1 || opp.isHuman;
  const isTurn = !isGameOver(state) && state.currentPlayer === player && !app.aiThinking;
  const interactive = isPlayerHuman && isTurn;

  container.classList.toggle('is-waiting', !isTurn);
  container.innerHTML = '';

  if (app.modeId === 'nesting') {
    const selected = ensureValidSelectedSize(player);
    const reserves = state.reserves[player];

    for (const size of [1, 2, 3]) {
      const count = reserves[size];
      const item = document.createElement('div');
      item.className = 'saucer-item';

      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = 'saucer saucer--nesting';
      slot.dataset.player = String(player);
      slot.dataset.size = String(size);
      slot.setAttribute('aria-label', `${strings.sizes[size]} (${count})`);

      if (count <= 0) {
        slot.classList.add('is-empty');
        slot.disabled = true;
      } else if (interactive) {
        slot.classList.add('is-interactive', 'is-active-turn');
        if (selected === size) {
          slot.classList.add('is-selected');
        }
        slot.addEventListener('pointerdown', onSaucerPointerDown);
      } else {
        slot.classList.add('is-readonly');
        if (isPlayerHuman && selected === size) {
          slot.classList.add('is-selected');
        }
      }

      const visual = document.createElement('span');
      visual.className = 'saucer-visual';
      visual.appendChild(createTokenImg(theme, player));
      slot.appendChild(visual);

      const pips = document.createElement('span');
      pips.className = 'saucer-pips';
      for (let p = 0; p < 2; p++) {
        const dot = document.createElement('span');
        dot.className = p < count ? 'saucer-pip is-filled' : 'saucer-pip';
        pips.appendChild(dot);
      }

      item.append(slot, pips);
      container.appendChild(item);
    }
    return;
  }

  // Classic & Infinity: Single calm translucent saucer with luminous turn halo
  const slot = document.createElement('button');
  slot.type = 'button';
  slot.className = 'saucer saucer--single';
  slot.dataset.player = String(player);
  slot.dataset.size = '2';
  slot.setAttribute('aria-label', getTokenConfig(theme, player).alt[app.lang]);

  if (interactive) {
    slot.classList.add('is-interactive', 'is-active-turn', 'is-selected');
    slot.addEventListener('pointerdown', onSaucerPointerDown);
  } else {
    slot.classList.add('is-readonly');
  }

  const visual = document.createElement('span');
  visual.className = 'saucer-visual';
  visual.appendChild(createTokenImg(theme, player));
  slot.appendChild(visual);

  container.appendChild(slot);
}

function renderReplayPill() {
  const theme = getTheme();
  const state = app.state;
  const strings = t();
  const opp = getOpponent();

  dom.replayTokens.innerHTML = '';
  dom.replayTokens.classList.toggle('replay-tokens--draw', state.isDraw);

  let ariaSummary = strings.draw;
  if (state.winner === 1) {
    ariaSummary = opp.isHuman ? strings.p1Win : strings.ellieWin;
    const img = createTokenImg(theme, 1);
    img.className = 'replay-token-img';
    dom.replayTokens.appendChild(img);
  } else if (state.winner === 2) {
    ariaSummary = opp.isHuman ? strings.p2Win : strings.opponentWin;
    const img = createTokenImg(theme, 2);
    img.className = 'replay-token-img';
    dom.replayTokens.appendChild(img);
  } else {
    const img1 = createTokenImg(theme, 1);
    img1.className = 'replay-token-img';
    const img2 = createTokenImg(theme, 2);
    img2.className = 'replay-token-img';
    dom.replayTokens.append(img1, img2);
  }

  dom.btnPlayAgain.setAttribute('aria-label', `${ariaSummary} — ${strings.playAgain}`);
  dom.btnPlayAgain.hidden = false;
}

function renderBoard() {
  const theme = getTheme();
  const state = app.state;
  const gameOver = isGameOver(state);
  const humanCanAct = isHumanTurn(state) && !app.aiThinking;

  const expiringCell =
    state.mode === 'infinity' && !gameOver
      ? getExpiringCell(state, state.currentPlayer)
      : null;

  const winSet = new Set(state.winLine ? state.winLine.cells : []);

  const threatMap = new Map();
  if (humanCanAct) {
    const threats = getThreatCells(state, state.currentPlayer);
    const legalMoves = getLegalMoves(state, state.currentPlayer);
    for (const item of threats) {
      if (legalMoves.some((m) => m.cell === item.cell)) {
        threatMap.set(item.cell, item.kind);
      }
    }
  }

  const activeSize = humanCanAct ? ensureValidSelectedSize(state.currentPlayer) : 2;

  for (let i = 0; i < 9; i++) {
    const cellEl = dom.cells[i];
    const stack = state.stacks[i];
    const topPiece = stack.length > 0 ? stack[stack.length - 1] : null;
    const canTap =
      humanCanAct && isLegalMove(state, { cell: i, size: activeSize }, state.currentPlayer);

    cellEl.classList.toggle('is-clickable', canTap);
    cellEl.classList.toggle('cell--win-member', winSet.has(i));
    cellEl.classList.toggle('cell--hint-win', threatMap.get(i) === 'win');
    cellEl.classList.toggle('cell--hint-block', threatMap.get(i) === 'block');
    cellEl.disabled = gameOver || !humanCanAct;

    if (topPiece) {
      const alt = getTokenConfig(theme, topPiece.player).alt[app.lang];
      cellEl.setAttribute('aria-label', `${i + 1}: ${alt}`);
    } else {
      cellEl.setAttribute('aria-label', `${i + 1}`);
    }

    cellEl.innerHTML = '';
    if (stack.length > 0) {
      const stackEl = document.createElement('div');
      stackEl.className = 'cell-stack';

      for (let s = 0; s < stack.length; s++) {
        const piece = stack[s];
        const isTop = s === stack.length - 1;
        const isNew = Boolean(
          isTop && app.lastPlaced && app.lastPlaced.id === piece.id,
        );
        const isGobbled = Boolean(isNew && app.lastPlaced.gobbled);
        const isExpiring = Boolean(isTop && expiringCell === i);

        const tokenEl = createTokenElement({
          theme,
          player: piece.player,
          size: piece.size,
          isTop,
          isStacked: stack.length > 1,
          isNew,
          isGobbled,
          isExpiring,
        });
        stackEl.appendChild(tokenEl);
      }

      if (stack.length > 1) {
        const badge = document.createElement('div');
        badge.className = 'stack-badge';
        for (let s = 0; s < stack.length - 1; s++) {
          const dot = document.createElement('span');
          dot.className = `stack-badge-dot stack-badge-dot--p${stack[s].player}`;
          badge.appendChild(dot);
        }
        stackEl.appendChild(badge);
      }

      cellEl.appendChild(stackEl);
    }
  }
}

function renderAll() {
  document.body.dataset.mode = app.modeId;
  document.body.dataset.opponent = app.opponentId;
  updateLocalization();
  renderCornerControls();
  renderFlanks();
  renderBoard();
}

/* ==========================================================================
   Core Move Execution, FX Triggers & AI Scheduling
   ========================================================================== */

function clearAITimer() {
  if (app.aiTimer !== null) {
    clearTimeout(app.aiTimer);
    app.aiTimer = null;
  }
  app.aiThinking = false;
}

function syncWinLineCoords() {
  if (!app.state?.winLine) return;
  const p1 = getCellCenter(app.state.winLine.cells[0]);
  const p2 = getCellCenter(app.state.winLine.cells[2]);
  if (p1 && p2) {
    fx.updateWinLineCoords(p1, p2);
  }
}

function executeMove(move) {
  const theme = getTheme();
  const { state: nextState, meta } = applyMove(app.state, move);
  if (meta.illegal) return false;

  app.state = nextState;
  app.lastPlaced = {
    id: meta.move.id,
    cell: meta.move.cell,
    gobbled: Boolean(meta.gobbled),
  };

  if (app.modeId === 'nesting') {
    ensureValidSelectedSize(1);
    ensureValidSelectedSize(2);
  }

  // Infinity vanish poof
  if (meta.expiredCell !== null && meta.expiredCell !== undefined) {
    const expiredCenter = getCellCenter(meta.expiredCell);
    if (expiredCenter) {
      fx.poofAt(expiredCenter.x, expiredCenter.y, getPlayerColor(theme, meta.move.player));
    }
  }

  // Tactile placement burst (+ Nesting gobble rings)
  const placedCenter = getCellCenter(meta.move.cell);
  if (placedCenter) {
    const playerColor = getPlayerColor(theme, meta.move.player);
    const burstScale =
      app.modeId === 'nesting'
        ? meta.move.size === 3
          ? 1.25
          : meta.move.size === 1
            ? 0.85
            : 1.05
        : 1.05;
    if (meta.gobbled && typeof fx.gobbleAt === 'function') {
      fx.gobbleAt(placedCenter.x, placedCenter.y, playerColor);
    }
    fx.burstAt(placedCenter.x, placedCenter.y, {
      style: theme.particleStyle,
      color: playerColor,
      count: meta.gobbled ? 24 : 18,
      scale: meta.gobbled ? burstScale * 1.15 : burstScale,
    });
  }

  renderAll();

  // Win celebration
  if (nextState.winner !== null && nextState.winLine) {
    const p1 = getCellCenter(nextState.winLine.cells[0]);
    const p2 = getCellCenter(nextState.winLine.cells[2]);
    if (p1 && p2) {
      fx.setWinLine(p1, p2, {
        color: theme.colors.winLine,
        secondaryColor: theme.colors.accent,
        style: theme.particleStyle,
      });
    }
    fx.launchCelebration({
      style: theme.particleStyle,
      colors: [
        theme.colors.p1,
        theme.colors.p2,
        theme.colors.accent,
        theme.colors.winLine,
        '#FFD466',
      ],
      count: 34,
    });
    return true;
  }

  // Draw gentle bubbles
  if (nextState.isDraw) {
    fx.launchCelebration({
      style: theme.particleStyle,
      colors: [theme.colors.p1, theme.colors.p2, '#FFD466', theme.colors.accentSoft],
      count: 16,
    });
    return true;
  }

  if (!isHumanTurn(nextState)) {
    scheduleAITurn();
  }

  return true;
}

function scheduleAITurn() {
  clearAITimer();
  const opp = getOpponent();
  if (opp.isHuman || isGameOver(app.state) || app.state.currentPlayer !== 2) {
    return;
  }

  const gen = app.gameGen;
  app.aiThinking = true;
  renderFlanks();
  renderBoard();

  const delayMs = 420 + Math.floor(Math.random() * 160);
  app.aiTimer = window.setTimeout(() => {
    app.aiTimer = null;
    if (app.gameGen !== gen || isGameOver(app.state) || app.state.currentPlayer !== 2) {
      return;
    }
    app.aiThinking = false;
    const aiMove = chooseAIMove(app.state, opp.id);
    if (!aiMove || app.gameGen !== gen) {
      renderAll();
      return;
    }
    executeMove(aiMove);
  }, delayMs);
}

/* ==========================================================================
   Human Tap & Tactile Nesting Feedback
   ========================================================================== */

function nudgeLargerNestingSaucers(player, minSizeNeeded) {
  const tray = player === 1 ? dom.trayP1 : dom.trayP2;
  for (const slot of tray.querySelectorAll('.saucer--nesting')) {
    const sz = Number(slot.dataset.size);
    if (sz >= minSizeNeeded && !slot.classList.contains('is-empty')) {
      slot.classList.remove('is-nudged');
      void slot.offsetWidth;
      slot.classList.add('is-nudged');
    }
  }
}

function shakeCell(cellIndex) {
  const el = dom.cells[cellIndex];
  if (!el) return;
  el.classList.remove('cell--shake');
  void el.offsetWidth;
  el.classList.add('cell--shake');
}

function handleCellTap(cellIndex) {
  if (app.drawerOpen || app.drag?.engaged) return;
  if (!isHumanTurn(app.state) || app.aiThinking || isGameOver(app.state)) return;

  const player = app.state.currentPlayer;
  const size = ensureValidSelectedSize(player);
  const move = { cell: cellIndex, size };

  if (isLegalMove(app.state, move, player)) {
    executeMove(move);
    return;
  }

  if (app.modeId === 'nesting') {
    const top = app.state.board[cellIndex];
    shakeCell(cellIndex);
    if (top && top.size < 3) {
      nudgeLargerNestingSaucers(player, top.size + 1);
    }
  }
}

/* ==========================================================================
   Unified Pointer Events Drag-and-Drop (Saucer -> Board)
   ========================================================================== */

function updateDropCellHighlights(drag) {
  for (let i = 0; i < dom.cells.length; i++) {
    const cellEl = dom.cells[i];
    if (!drag || !drag.engaged) {
      cellEl.classList.remove('cell--drop-legal', 'cell--drop-hover');
      continue;
    }
    const legal = isLegalMove(app.state, { cell: i, size: drag.size }, drag.player);
    cellEl.classList.toggle('cell--drop-legal', legal);
    cellEl.classList.toggle('cell--drop-hover', legal && drag.hoveredCell === i);
  }
}

function showDragGhost(player, size, clientX, clientY) {
  const theme = getTheme();
  const sampleRect = dom.cells[4]?.getBoundingClientRect();
  const cellDim = sampleRect ? Math.min(sampleRect.width, sampleRect.height) : 84;
  const scaleFactor =
    app.modeId === 'nesting'
      ? size === 1
        ? 0.56
        : size === 3
          ? 0.94
          : 0.76
      : 0.84;
  const ghostPx = Math.max(46, Math.round(cellDim * scaleFactor));

  dom.dragGhost.style.width = `${ghostPx}px`;
  dom.dragGhost.style.height = `${ghostPx}px`;
  dom.dragGhost.style.transform = `translate3d(${clientX}px, ${clientY}px, 0)`;

  const inner = document.createElement('div');
  inner.className = 'drag-ghost-inner';
  inner.appendChild(createTokenImg(theme, player));

  dom.dragGhost.innerHTML = '';
  dom.dragGhost.appendChild(inner);
  dom.dragGhost.hidden = false;
}

function cancelActiveDrag() {
  if (!app.drag) return;
  if (app.drag.sourceEl) {
    app.drag.sourceEl.classList.remove('is-dragging');
  }
  app.drag = null;
  document.body.classList.remove('is-dragging-token');
  dom.dragGhost.hidden = true;
  dom.dragGhost.innerHTML = '';
  updateDropCellHighlights(null);
}

function onSaucerPointerDown(e) {
  if (app.drawerOpen) return;
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  if (app.drag !== null) return;

  const slotEl = e.currentTarget;
  const player = Number(slotEl.dataset.player);
  const size = Number(slotEl.dataset.size) || 2;

  if (!isHumanTurn(app.state) || app.aiThinking || app.state.currentPlayer !== player) {
    return;
  }

  if (app.modeId === 'nesting') {
    if (!app.state.reserves || app.state.reserves[player][size] <= 0) return;
    if (app.selectedSize[player] !== size) {
      app.selectedSize[player] = size;
      const tray = player === 1 ? dom.trayP1 : dom.trayP2;
      for (const s of tray.querySelectorAll('.saucer--nesting')) {
        s.classList.toggle('is-selected', Number(s.dataset.size) === size);
      }
      renderBoard();
    }
  }

  e.preventDefault();

  app.drag = {
    pointerId: e.pointerId,
    player,
    size,
    sourceEl: slotEl,
    startX: e.clientX,
    startY: e.clientY,
    engaged: false,
    hoveredCell: -1,
  };

  try {
    slotEl.setPointerCapture(e.pointerId);
  } catch {
    // Graceful fallback
  }
}

function onWindowPointerMove(e) {
  const drag = app.drag;
  if (!drag || e.pointerId !== drag.pointerId) return;

  const dx = e.clientX - drag.startX;
  const dy = e.clientY - drag.startY;

  if (!drag.engaged) {
    if (dx * dx + dy * dy < DRAG_THRESHOLD_PX * DRAG_THRESHOLD_PX) {
      return;
    }
    drag.engaged = true;
    drag.sourceEl.classList.add('is-dragging');
    document.body.classList.add('is-dragging-token');
    showDragGhost(drag.player, drag.size, e.clientX, e.clientY);
  }

  dom.dragGhost.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;

  const hovered = getCellAtPoint(e.clientX, e.clientY);
  drag.hoveredCell = hovered;
  updateDropCellHighlights(drag);
}

function onWindowPointerUp(e) {
  const drag = app.drag;
  if (!drag || e.pointerId !== drag.pointerId) return;

  const wasEngaged = drag.engaged;
  const dropCell = wasEngaged ? getCellAtPoint(e.clientX, e.clientY) : -1;
  const dropSize = drag.size;
  const dropPlayer = drag.player;

  cancelActiveDrag();

  if (
    e.type === 'pointerup' &&
    wasEngaged &&
    dropCell !== -1 &&
    !isGameOver(app.state) &&
    app.state.currentPlayer === dropPlayer &&
    !app.aiThinking
  ) {
    const move = { cell: dropCell, size: dropSize };
    if (isLegalMove(app.state, move, dropPlayer)) {
      executeMove(move);
    } else if (app.modeId === 'nesting') {
      shakeCell(dropCell);
      const top = app.state.board[dropCell];
      if (top && top.size < 3) {
        nudgeLargerNestingSaucers(dropPlayer, top.size + 1);
      }
    }
  }
}

/* ==========================================================================
   Game Controls (Reset, Theme, Mode, Opponent, Language)
   ========================================================================== */

function startNewRound() {
  app.gameGen += 1;
  clearAITimer();
  cancelActiveDrag();

  fx.clearWinLine();
  fx.clearCelebration();

  app.lastPlaced = null;
  app.selectedSize = { 1: 2, 2: 2 };
  app.state = createGame(app.modeId, 1);

  renderAll();
}

function selectTheme(themeId) {
  const next = getThemeById(themeId);
  if (next.id === app.themeId) return;

  const wasAIThinking = app.aiThinking;
  app.gameGen += 1;
  clearAITimer();
  cancelActiveDrag();

  app.themeId = next.id;
  writeStorage(STORAGE_KEYS.theme, next.id);
  app.lastPlaced = null;

  applyThemeVisuals(next);
  renderAll();

  if (wasAIThinking && !isGameOver(app.state) && !isHumanTurn(app.state)) {
    scheduleAITurn();
  }
}

function selectMode(modeId) {
  if (!MODES.some((m) => m.id === modeId) || modeId === app.modeId) return;
  app.modeId = modeId;
  writeStorage(STORAGE_KEYS.mode, modeId);
  startNewRound();
}

function selectOpponent(opponentId) {
  const next = getOpponentById(opponentId);
  if (next.id === app.opponentId) return;
  app.opponentId = next.id;
  writeStorage(STORAGE_KEYS.opponent, next.id);
  startNewRound();
}

function toggleLanguage() {
  app.lang = app.lang === 'en' ? 'fr' : 'en';
  writeStorage(STORAGE_KEYS.lang, app.lang);
  renderAll();
}

/* ==========================================================================
   Event Wiring & Offline Service Worker
   ========================================================================== */

function bindEvents() {
  for (let i = 0; i < dom.cells.length; i++) {
    dom.cells[i].addEventListener('click', () => handleCellTap(i));
  }

  dom.btnDrawerOpen.addEventListener('click', openDrawer);
  dom.opponentMedallion.addEventListener('click', openDrawer);
  dom.btnDrawerClose.addEventListener('click', closeDrawer);
  dom.drawerOverlay.addEventListener('click', (e) => {
    if (e.target === dom.drawerOverlay) closeDrawer();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && app.drawerOpen) {
      closeDrawer();
    }
  });

  dom.btnRestart.addEventListener('click', startNewRound);
  dom.btnPlayAgain.addEventListener('click', startNewRound);
  dom.btnLang.addEventListener('click', toggleLanguage);

  // Unified pointer listeners for Drag-and-Drop
  window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
  window.addEventListener('pointerup', onWindowPointerUp);
  window.addEventListener('pointercancel', onWindowPointerUp);
  window.addEventListener('blur', cancelActiveDrag);

  // Non-blocking global bubble popping during celebrations
  window.addEventListener('pointerdown', (e) => {
    if (app.drawerOpen || !isGameOver(app.state)) return;
    if (
      e.target instanceof Element &&
      e.target.closest('.corner-btn, .replay-pill, .opponent-medallion, .drawer-sheet')
    ) {
      return;
    }
    fx.handlePointer(e.clientX, e.clientY);
  });

  // Keep win line pixel-perfectly aligned on resize / rotation
  const handleResize = () => {
    if (app.resizeRaf !== null) cancelAnimationFrame(app.resizeRaf);
    app.resizeRaf = requestAnimationFrame(() => {
      app.resizeRaf = null;
      fx.resize();
      syncWinLineCoords();
    });
  };
  window.addEventListener('resize', handleResize, { passive: true });
  window.addEventListener('orientationchange', handleResize, { passive: true });
}

function registerServiceWorker() {
  if (
    'serviceWorker' in navigator &&
    (window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1')
  ) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Offline SW registration failed gracefully
      });
    });
  }
}

/* ==========================================================================
   Boot
   ========================================================================== */

function init() {
  buildDrawerControls();
  bindEvents();

  const initialTheme = getTheme();
  applyThemeVisuals(initialTheme, { immediateBackdrop: true });

  startNewRound();
  registerServiceWorker();
}

init();
