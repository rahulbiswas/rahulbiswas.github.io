/**
 * Ellie's Storybook Tic-Tac-Toe Toybox — Interactive UI & Controller
 * 100% Silent Visual Joy (Zero Music, Zero Sound Effects), Zero CDN, Offline-First PWA.
 */

import {
  THEMES,
  OPPONENTS,
  MODES,
  I18N,
  ELLIE_AVATAR,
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
const MAX_VISIBLE_STARS = 5;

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

const STAR_SVG = `
  <svg viewBox="0 0 20 20" class="star-pip" aria-hidden="true">
    <path d="M10 1.6l2.45 5.05 5.55.78-4.04 3.9.98 5.52L10 14.22l-4.94 2.63.98-5.52-4.04-3.9 5.55-.78L10 1.6z" fill="currentColor"/>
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
    // Ignore private browsing or disabled storage errors.
  }
}

/* ==========================================================================
   DOM References
   ========================================================================== */

const dom = {
  backdropA: document.getElementById('backdrop-a'),
  backdropB: document.getElementById('backdrop-b'),
  themeColorMeta: document.getElementById('theme-color-meta'),

  themePicker: document.getElementById('theme-picker'),
  modePicker: document.getElementById('mode-picker'),
  opponentPicker: document.getElementById('opponent-picker'),
  btnRestart: document.getElementById('btn-restart'),
  btnLang: document.getElementById('btn-lang'),
  langCode: document.getElementById('lang-code'),

  panelP1: document.getElementById('panel-p1'),
  panelP2: document.getElementById('panel-p2'),
  portraitP1: document.getElementById('portrait-p1'),
  portraitP2: document.getElementById('portrait-p2'),
  portraitImgP1: document.getElementById('portrait-img-p1'),
  portraitImgP2: document.getElementById('portrait-img-p2'),
  portraitHumanP2: document.getElementById('portrait-human-p2'),
  badgeP1: document.getElementById('badge-p1'),
  badgeP2: document.getElementById('badge-p2'),
  starsP1: document.getElementById('stars-p1'),
  starsP2: document.getElementById('stars-p2'),
  turnTextP1: document.getElementById('turn-text-p1'),
  turnTextP2: document.getElementById('turn-text-p2'),
  trayP1: document.getElementById('tray-p1'),
  trayP2: document.getElementById('tray-p2'),

  boardFrame: document.getElementById('board-frame'),
  boardBgImg: document.getElementById('board-bg-img'),
  boardGrid: document.getElementById('board-grid'),
  cells: Array.from(document.querySelectorAll('#board-grid .cell')),

  celebrationDock: document.getElementById('celebration-dock'),
  celebrationMessage: document.getElementById('celebration-message'),
  btnPlayAgain: document.getElementById('btn-play-again'),
  playAgainLabel: document.getElementById('play-again-label'),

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
  scores: { 1: 0, 2: 0 },
  selectedSize: { 1: 2, 2: 2 },
  startingPlayer: 1,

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
  // Prefer Medium -> Large -> Small so a kid always has an intuitive ready piece.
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

/**
 * Creates crisp layered token images (supports Coloring Book ink outline + watercolor fill bloom).
 */
function createTokenElement({ theme, player, size, isTop, isStacked, isNew, isGobbled, isExpiring }) {
  const tokenCfg = getTokenConfig(theme, player);
  const isColoring = theme.id === 'coloring' && Boolean(tokenCfg.lineSrc);

  const el = document.createElement('div');
  el.className = 'token';
  el.dataset.player = String(player);
  el.dataset.size = String(size || 2);

  if (isTop) {
    el.classList.add('token--top');
  } else {
    el.classList.add('token--under');
  }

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

function createTrayTokenImages(theme, player) {
  const tokenCfg = getTokenConfig(theme, player);
  const frag = document.createDocumentFragment();

  const img = document.createElement('img');
  img.src = tokenCfg.src;
  img.alt = '';
  img.draggable = false;
  frag.appendChild(img);

  return frag;
}

/* ==========================================================================
   Top Toy Bar Initialization
   ========================================================================== */

function buildTopBar() {
  // 1. Theme Switcher (4 tactile swatches)
  dom.themePicker.innerHTML = '';
  for (const theme of THEMES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toy-btn toy-btn--theme';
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

  // 2. Mode Shelf (Classic 3x3, Infinity, Nesting)
  dom.modePicker.innerHTML = '';
  for (const mode of MODES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toy-btn toy-btn--mode';
    btn.role = 'radio';
    btn.dataset.modeId = mode.id;
    btn.innerHTML = MODE_SVGS[mode.id] || `<span>${mode.icon}</span>`;

    btn.addEventListener('click', () => selectMode(mode.id));
    dom.modePicker.appendChild(btn);
  }

  // 3. Opponent / 2P Picker (Bunny, Cat, Owl, 2P)
  dom.opponentPicker.innerHTML = '';
  for (const opp of OPPONENTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toy-btn toy-btn--opponent';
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

  // Smooth cross-fading tabletop backdrop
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

  // Hand-painted square board frame
  if (dom.boardBgImg.getAttribute('src') !== theme.boardImage) {
    dom.boardBgImg.src = theme.boardImage;
  }

  // Portrait mini token emblems
  renderPortraitBadge(dom.badgeP1, theme, 1);
  renderPortraitBadge(dom.badgeP2, theme, 2);

  // Sync FX engine theme palette
  fx.setTheme(theme);

  // If a win line is currently showing when Ellie switches themes, repaint it in the new palette!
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

function renderPortraitBadge(container, theme, player) {
  container.innerHTML = '';
  const img = document.createElement('img');
  img.src = getTokenConfig(theme, player).src;
  img.alt = '';
  img.draggable = false;
  container.appendChild(img);
}

function updateLocalization() {
  const strings = t();
  document.documentElement.lang = app.lang;
  document.title = strings.title;

  dom.langCode.textContent = app.lang.toUpperCase();
  dom.btnLang.setAttribute('aria-label', `${strings.languageLabel}: ${app.lang.toUpperCase()}`);
  dom.btnRestart.setAttribute('aria-label', strings.playAgain);
  dom.btnRestart.title = strings.playAgain;
  dom.playAgainLabel.textContent = strings.playAgain;

  dom.themePicker.setAttribute('aria-label', strings.themeLabel);
  dom.modePicker.setAttribute('aria-label', strings.modeLabel);
  dom.opponentPicker.setAttribute('aria-label', strings.opponentLabel);

  for (const btn of dom.themePicker.querySelectorAll('.toy-btn--theme')) {
    const theme = getThemeById(btn.dataset.themeId);
    const label = theme.name[app.lang];
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.setAttribute('aria-checked', String(theme.id === app.themeId));
  }

  for (const btn of dom.modePicker.querySelectorAll('.toy-btn--mode')) {
    const mode = MODES.find((m) => m.id === btn.dataset.modeId) || MODES[0];
    const label = mode.name[app.lang];
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.setAttribute('aria-checked', String(mode.id === app.modeId));
  }

  for (const btn of dom.opponentPicker.querySelectorAll('.toy-btn--opponent')) {
    const opp = getOpponentById(btn.dataset.opponentId);
    const label = opp.name[app.lang];
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.setAttribute('aria-checked', String(opp.id === app.opponentId));
  }
}

/* ==========================================================================
   Rendering: Portraits, Stars, Trays, Board & Celebration
   ========================================================================== */

function renderWinStars(container, count) {
  const prevCount = Number(container.dataset.count || -1);
  if (prevCount === count && container.childElementCount > 0) return;

  container.dataset.count = String(count);
  container.setAttribute('aria-label', `${count} wins`);
  container.innerHTML = '';

  const shown = Math.min(count, MAX_VISIBLE_STARS);
  const totalSlots = Math.max(3, shown);

  for (let i = 0; i < totalSlots; i++) {
    const wrap = document.createElement('span');
    wrap.innerHTML = STAR_SVG;
    const svg = wrap.firstElementChild;
    if (i < shown) {
      svg.classList.add('is-earned');
    }
    container.appendChild(svg);
  }

  if (count > MAX_VISIBLE_STARS) {
    const extra = document.createElement('span');
    extra.className = 'star-overflow';
    extra.textContent = `+${count - MAX_VISIBLE_STARS}`;
    container.appendChild(extra);
  }
}

function renderPlayerPanels() {
  const opp = getOpponent();
  const strings = t();
  const state = app.state;
  const gameOver = isGameOver(state);

  // Portrait images
  if (dom.portraitImgP1.getAttribute('src') !== ELLIE_AVATAR) {
    dom.portraitImgP1.src = ELLIE_AVATAR;
  }
  dom.portraitImgP1.alt = strings.ellieName;

  if (opp.isHuman || !opp.portrait) {
    dom.portraitImgP2.hidden = true;
    dom.portraitHumanP2.hidden = false;
  } else {
    dom.portraitImgP2.hidden = false;
    dom.portraitHumanP2.hidden = true;
    if (dom.portraitImgP2.getAttribute('src') !== opp.portrait) {
      dom.portraitImgP2.src = opp.portrait;
    }
    dom.portraitImgP2.alt = opp.name[app.lang];
  }

  // Active turn & winner glows
  const p1Active = !gameOver && state.currentPlayer === 1;
  const p2Active = !gameOver && state.currentPlayer === 2;

  dom.panelP1.classList.toggle('is-active-turn', p1Active);
  dom.panelP2.classList.toggle('is-active-turn', p2Active);
  dom.panelP1.classList.toggle('is-winner', state.winner === 1);
  dom.panelP2.classList.toggle('is-winner', state.winner === 2);

  // Dynamic Portrait Emotions
  let p1Emotion = 'idle';
  if (state.winner === 1) p1Emotion = 'win';
  else if (state.winner === 2) p1Emotion = 'lose';
  else if (state.isDraw) p1Emotion = 'draw';
  dom.portraitP1.dataset.emotion = p1Emotion;

  let p2Emotion = 'idle';
  if (opp.isHuman) {
    if (state.winner === 2) p2Emotion = 'win';
    else if (state.winner === 1) p2Emotion = 'lose';
    else if (state.isDraw) p2Emotion = 'draw';
  } else if (app.aiThinking && !gameOver) {
    p2Emotion = 'thinking';
  } else {
    p2Emotion = getOpponentEmotion(state, 2);
  }
  dom.portraitP2.dataset.emotion = p2Emotion;

  // Turn text cues
  if (opp.isHuman) {
    dom.turnTextP1.textContent = p1Active ? strings.p1Turn : strings.ellieName;
    dom.turnTextP2.textContent = p2Active ? strings.p2Turn : strings.twoPlayer;
  } else {
    dom.turnTextP1.textContent = p1Active ? strings.yourTurn : strings.ellieName;
    dom.turnTextP2.textContent = app.aiThinking ? strings.thinking : opp.name[app.lang];
  }

  // Win stars
  renderWinStars(dom.starsP1, app.scores[1]);
  renderWinStars(dom.starsP2, app.scores[2]);
}

function renderTokenTrays() {
  renderPlayerTray(dom.trayP1, 1);
  renderPlayerTray(dom.trayP2, 2);
}

function renderPlayerTray(container, player) {
  const theme = getTheme();
  const opp = getOpponent();
  const state = app.state;
  const strings = t();

  const isPlayerHuman = player === 1 || opp.isHuman;
  const isTurn = !isGameOver(state) && state.currentPlayer === player && !app.aiThinking;
  const interactive = isPlayerHuman && isTurn;

  container.innerHTML = '';

  if (app.modeId === 'nesting') {
    const selected = ensureValidSelectedSize(player);
    const reserves = state.reserves[player];

    for (const size of [1, 2, 3]) {
      const count = reserves[size];
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = 'tray-slot tray-slot--nesting';
      slot.dataset.player = String(player);
      slot.dataset.size = String(size);
      slot.setAttribute('aria-label', `${strings.sizes[size]} (${count})`);

      if (count <= 0) {
        slot.classList.add('is-empty');
        slot.disabled = true;
      } else if (interactive) {
        slot.classList.add('is-interactive');
        if (selected === size) {
          slot.classList.add('is-selected');
        }
        slot.addEventListener('pointerdown', onTrayPointerDown);
      } else {
        slot.classList.add('is-readonly');
        if (isPlayerHuman && selected === size) {
          slot.classList.add('is-selected');
        }
      }

      const visual = document.createElement('span');
      visual.className = 'tray-token-visual';
      visual.appendChild(createTrayTokenImages(theme, player));

      const pips = document.createElement('span');
      pips.className = 'tray-pips';
      for (let p = 0; p < 2; p++) {
        const dot = document.createElement('span');
        dot.className = p < count ? 'tray-pip is-filled' : 'tray-pip';
        pips.appendChild(dot);
      }

      slot.append(visual, pips);
      container.appendChild(slot);
    }
    return;
  }

  // Classic & Infinity: single juicy draggable token pedestal
  const slot = document.createElement('button');
  slot.type = 'button';
  slot.className = 'tray-slot tray-slot--single';
  slot.dataset.player = String(player);
  slot.dataset.size = '2';
  slot.setAttribute('aria-label', getTokenConfig(theme, player).alt[app.lang]);

  if (interactive) {
    slot.classList.add('is-interactive', 'is-selected');
    slot.addEventListener('pointerdown', onTrayPointerDown);
  } else {
    slot.classList.add('is-readonly');
  }

  const visual = document.createElement('span');
  visual.className = 'tray-token-visual';
  visual.appendChild(createTrayTokenImages(theme, player));

  slot.appendChild(visual);
  container.appendChild(slot);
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

  // Organic pattern-teaching shimmer on human turn
  const threatMap = new Map();
  if (humanCanAct) {
    const threats = getThreatCells(state, state.currentPlayer);
    for (const item of threats) {
      // Only shimmer cells that the active player can legally interact with
      const legalForCell = getLegalMoves(state, state.currentPlayer).some(
        (m) => m.cell === item.cell,
      );
      if (legalForCell) {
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

    // Accessible label
    if (topPiece) {
      const alt = getTokenConfig(theme, topPiece.player).alt[app.lang];
      cellEl.setAttribute('aria-label', `${i + 1}: ${alt}`);
    } else {
      cellEl.setAttribute('aria-label', `${i + 1}`);
    }

    // Render stack cleanly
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

      // Subtle stack dots showing pieces tucked underneath in Nesting mode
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

function renderCelebration() {
  const state = app.state;
  const strings = t();
  const opp = getOpponent();

  if (!isGameOver(state)) {
    dom.celebrationDock.hidden = true;
    return;
  }

  let message = strings.draw;
  if (state.winner === 1) {
    message = opp.isHuman ? strings.p1Win : strings.ellieWin;
  } else if (state.winner === 2) {
    message = opp.isHuman ? strings.p2Win : strings.opponentWin;
  }

  dom.celebrationMessage.textContent = message;
  dom.celebrationDock.hidden = false;
}

function renderAll() {
  document.body.dataset.mode = app.modeId;
  document.body.dataset.opponent = app.opponentId;
  updateLocalization();
  renderPlayerPanels();
  renderTokenTrays();
  renderBoard();
  renderCelebration();
}

/* ==========================================================================
   Core Move Execution, FX Triggers & AI Turn Scheduling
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
  if (meta.illegal) {
    return false;
  }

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

  // Trigger Infinity poof FX on the vanished piece's cell
  if (meta.expiredCell !== null && meta.expiredCell !== undefined) {
    const expiredCenter = getCellCenter(meta.expiredCell);
    if (expiredCenter) {
      fx.poofAt(expiredCenter.x, expiredCenter.y, getPlayerColor(theme, meta.move.player));
    }
  }

  // Trigger tactile themed landing burst (plus silent Nesting gobble cushion rings) on placed cell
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

  // Update score on win
  if (nextState.winner === 1 || nextState.winner === 2) {
    app.scores[nextState.winner] += 1;
  }

  renderAll();

  // Win or Draw FX celebration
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

  if (nextState.isDraw) {
    fx.launchCelebration({
      style: theme.particleStyle,
      colors: [theme.colors.p1, theme.colors.p2, '#FFD466', theme.colors.accentSoft],
      count: 16,
    });
    return true;
  }

  // Schedule AI turn if opponent is AI and it's P2's turn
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
  renderPlayerPanels();
  renderTokenTrays();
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

function nudgeLargerNestingSlots(player, minSizeNeeded) {
  const tray = player === 1 ? dom.trayP1 : dom.trayP2;
  const slots = tray.querySelectorAll('.tray-slot--nesting');
  for (const slot of slots) {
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
  if (app.drag?.engaged) return;
  if (!isHumanTurn(app.state) || app.aiThinking || isGameOver(app.state)) return;

  const player = app.state.currentPlayer;
  const size = ensureValidSelectedSize(player);
  const move = { cell: cellIndex, size };

  if (isLegalMove(app.state, move, player)) {
    executeMove(move);
    return;
  }

  // Gentle kid-friendly visual hint in Nesting mode when tapping a cell that needs a bigger piece
  if (app.modeId === 'nesting') {
    const top = app.state.board[cellIndex];
    shakeCell(cellIndex);
    if (top && top.size < 3) {
      nudgeLargerNestingSlots(player, top.size + 1);
    }
  }
}

/* ==========================================================================
   Unified Pointer Events Drag-and-Drop (Tray -> Board)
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
  inner.appendChild(createTrayTokenImages(theme, player));

  dom.dragGhost.innerHTML = '';
  dom.dragGhost.appendChild(inner);
  dom.dragGhost.hidden = false;
}

function cancelActiveDrag() {
  if (!app.drag) return;
  const { sourceEl } = app.drag;
  if (sourceEl) {
    sourceEl.classList.remove('is-dragging');
  }
  app.drag = null;
  document.body.classList.remove('is-dragging-token');
  dom.dragGhost.hidden = true;
  dom.dragGhost.innerHTML = '';
  updateDropCellHighlights(null);
}

function onTrayPointerDown(e) {
  // Ignore secondary mouse buttons or concurrent drags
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
      // Update selection ring immediately without destroying slotEl mid-pointerdown
      const tray = player === 1 ? dom.trayP1 : dom.trayP2;
      for (const s of tray.querySelectorAll('.tray-slot--nesting')) {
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
    // Fallback gracefully if pointer capture is unsupported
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
  if (hovered !== drag.hoveredCell) {
    drag.hoveredCell = hovered;
    updateDropCellHighlights(drag);
  } else {
    updateDropCellHighlights(drag);
  }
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
        nudgeLargerNestingSlots(dropPlayer, top.size + 1);
      }
    }
  }
}

/* ==========================================================================
   Game Controls (Reset, Theme, Mode, Opponent, Language)
   ========================================================================== */

function startNewRound({ resetScores = false } = {}) {
  app.gameGen += 1;
  clearAITimer();
  cancelActiveDrag();

  fx.clearWinLine();
  fx.clearCelebration();

  if (resetScores) {
    app.scores = { 1: 0, 2: 0 };
  }

  app.lastPlaced = null;
  app.selectedSize = { 1: 2, 2: 2 };
  app.state = createGame(app.modeId, 1);

  renderAll();
}

function selectTheme(themeId) {
  const next = getThemeById(themeId);
  if (next.id === app.themeId) return;

  const wasAIThinking = app.aiThinking;
  // Advance generation counter so any stale in-flight AI callback aborts cleanly
  app.gameGen += 1;
  clearAITimer();
  cancelActiveDrag();

  app.themeId = next.id;
  writeStorage(STORAGE_KEYS.theme, next.id);
  app.lastPlaced = null; // Avoid replaying old placement bloom animations on theme switch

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
  startNewRound({ resetScores: false });
}

function selectOpponent(opponentId) {
  const next = getOpponentById(opponentId);
  if (next.id === app.opponentId) return;
  app.opponentId = next.id;
  writeStorage(STORAGE_KEYS.opponent, next.id);
  startNewRound({ resetScores: true });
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
  // Board cell tap handlers
  for (let i = 0; i < dom.cells.length; i++) {
    dom.cells[i].addEventListener('click', () => handleCellTap(i));
  }

  // Top bar utility buttons & Replay pill
  dom.btnRestart.addEventListener('click', () => startNewRound());
  dom.btnPlayAgain.addEventListener('click', () => startNewRound());
  dom.btnLang.addEventListener('click', toggleLanguage);

  // Unified pointer listeners for Drag-and-Drop
  window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
  window.addEventListener('pointerup', onWindowPointerUp);
  window.addEventListener('pointercancel', onWindowPointerUp);
  window.addEventListener('blur', cancelActiveDrag);

  // Non-blocking global bubble popping during celebrations!
  window.addEventListener('pointerdown', (e) => {
    if (!isGameOver(app.state)) return;
    if (e.target instanceof Element && e.target.closest('.toy-bar, .celebration-pill')) {
      return;
    }
    fx.handlePointer(e.clientX, e.clientY);
  });

  // Keep win line pixel-perfectly aligned on resize / iPad rotation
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
    (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Offline SW registration failed gracefully (e.g. restricted origin)
      });
    });
  }
}

/* ==========================================================================
   Boot
   ========================================================================== */

function init() {
  buildTopBar();
  bindEvents();

  const initialTheme = getTheme();
  applyThemeVisuals(initialTheme, { immediateBackdrop: true });

  startNewRound({ resetScores: true });
  registerServiceWorker();
}

init();
