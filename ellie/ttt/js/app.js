/**
 * Morpion d'Ellie — Interface tactile kawaii 3x3, 100 % silencieuse et sans indices.
 */

import { KAWAII_THEME } from './themes.js';
import { createGame, isLegalMove, applyMove, isGameOver } from './engine.js';
import { chooseBotMove, getBotEmotion } from './ai.js';
import { FXEngine } from './fx.js';

const STORAGE_OPPONENT_KEY = 'ellie_ttt_opponent_v3';
const DRAG_THRESHOLD_PX = 6;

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
    // Stockage local indisponible (navigation privée).
  }
}

/* ==========================================================================
   Références DOM
   ========================================================================== */

const dom = {
  backdropImg: document.getElementById('backdrop-img'),
  themeColorMeta: document.getElementById('theme-color-meta'),

  btnModeBot: document.getElementById('btn-mode-bot'),
  btnModeHuman: document.getElementById('btn-mode-human'),
  toggleBotImg: document.getElementById('toggle-bot-img'),
  btnRestart: document.getElementById('btn-restart'),

  botMedallion: document.getElementById('bot-medallion'),
  botImg: document.getElementById('bot-img'),
  trayP1: document.getElementById('tray-p1'),
  trayP2: document.getElementById('tray-p2'),
  btnPlayAgain: document.getElementById('btn-play-again'),
  replayTokens: document.getElementById('replay-tokens'),

  boardBgImg: document.getElementById('board-bg-img'),
  boardGrid: document.getElementById('board-grid'),
  cells: Array.from(document.querySelectorAll('#board-grid .cell')),

  fxCanvas: document.getElementById('fx-canvas'),
  dragGhost: document.getElementById('drag-ghost'),
};

/* ==========================================================================
   État de l'application
   ========================================================================== */

const app = {
  opponent: readStorage(STORAGE_OPPONENT_KEY, 'bot') === 'human' ? 'human' : 'bot',
  state: null,

  // Garde monotone contre les réponses retardées ou les taps rapides
  gameGen: 0,
  botTimer: null,
  botThinking: false,

  // Suivi d'animation de la dernière pièce posée
  lastPlacedCell: -1,
  lastPlacedMoveCount: 0,
  resizeRaf: null,

  // État actif de glisser-déposer (Pointer Events)
  drag: null,
};

const fx = new FXEngine(dom.fxCanvas);

/* ==========================================================================
   Utilitaires
   ========================================================================== */

function isHumanTurn(state = app.state) {
  if (!state || isGameOver(state)) return false;
  return state.currentPlayer === 1 || app.opponent === 'human';
}

function getTokenSrc(player) {
  return player === 1 ? KAWAII_THEME.assets.unicorn : KAWAII_THEME.assets.bunny;
}

function getTokenLabel(player) {
  return player === 1 ? KAWAII_THEME.labels.unicorn : KAWAII_THEME.labels.bunny;
}

function getPlayerColor(player) {
  return player === 1 ? KAWAII_THEME.colors.p1 : KAWAII_THEME.colors.p2;
}

function getCellCenter(cellIndex) {
  const el = dom.cells[cellIndex];
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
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

function createTokenImg(player, className = '') {
  const img = document.createElement('img');
  if (className) img.className = className;
  img.src = getTokenSrc(player);
  img.alt = '';
  img.draggable = false;
  return img;
}

/* ==========================================================================
   Synchronisation du thème kawaii
   ========================================================================== */

function applyKawaiiTheme() {
  const { colors, assets, boardInset, labels, shortTitle } = KAWAII_THEME;
  const root = document.documentElement.style;

  root.setProperty('--bg', colors.bg);
  root.setProperty('--surface', colors.surface);
  root.setProperty('--glass', colors.glass);
  root.setProperty('--glass-border', colors.glassBorder);
  root.setProperty('--grid-line', colors.gridLine);
  root.setProperty('--accent', colors.accent);
  root.setProperty('--accent-soft', colors.accentSoft);
  root.setProperty('--p1', colors.p1);
  root.setProperty('--p2', colors.p2);
  root.setProperty('--win-line', colors.winLine);
  root.setProperty('--ink', colors.ink);
  root.setProperty('--board-inset', boardInset);

  document.title = shortTitle;
  if (dom.themeColorMeta) {
    dom.themeColorMeta.setAttribute('content', colors.accent);
  }

  dom.backdropImg.style.backgroundImage = `url("${assets.bg}")`;
  dom.boardBgImg.src = assets.board;
  dom.toggleBotImg.src = assets.bunnyBot;
  dom.botImg.src = assets.bunnyBot;

  dom.btnModeBot.setAttribute('aria-label', labels.vsBot);
  dom.btnModeHuman.setAttribute('aria-label', labels.vsHuman);
  dom.btnRestart.setAttribute('aria-label', labels.restart);
  dom.boardGrid.setAttribute('aria-label', labels.board);
}

/* ==========================================================================
   Rendu des contrôles, flancs, plateau (zéro indice !) et bouton Rejouer
   ========================================================================== */

function renderControls() {
  const isBot = app.opponent === 'bot';
  document.body.dataset.opponent = app.opponent;
  dom.btnModeBot.setAttribute('aria-checked', String(isBot));
  dom.btnModeHuman.setAttribute('aria-checked', String(!isBot));

  const isEmpty = !app.state || app.state.moveCount === 0;
  dom.btnRestart.classList.toggle('is-empty-board', isEmpty);
}

function renderSaucer(container, player) {
  const state = app.state;
  const isTurn = !isGameOver(state) && state.currentPlayer === player && !app.botThinking;
  const interactive = (player === 1 || app.opponent === 'human') && isTurn;

  container.classList.toggle('is-waiting', !isTurn);
  container.innerHTML = '';

  const saucer = document.createElement('button');
  saucer.type = 'button';
  saucer.className = 'saucer';
  saucer.dataset.player = String(player);
  saucer.setAttribute('aria-label', getTokenLabel(player));

  if (interactive) {
    saucer.classList.add('is-interactive', 'is-active-turn');
    saucer.addEventListener('pointerdown', onSaucerPointerDown);
  } else {
    saucer.classList.add('is-readonly');
  }

  const visual = document.createElement('span');
  visual.className = 'saucer-visual';
  visual.appendChild(createTokenImg(player));
  saucer.appendChild(visual);

  container.appendChild(saucer);
}

function renderReplayPill() {
  const state = app.state;
  const { labels } = KAWAII_THEME;

  dom.replayTokens.innerHTML = '';
  dom.replayTokens.classList.toggle('replay-tokens--draw', state.isDraw);

  if (state.winner === 1) {
    dom.replayTokens.appendChild(createTokenImg(1, 'replay-token-img'));
    dom.btnPlayAgain.setAttribute('aria-label', `${labels.unicorn} — ${labels.playAgain}`);
  } else if (state.winner === 2) {
    dom.replayTokens.appendChild(createTokenImg(2, 'replay-token-img'));
    dom.btnPlayAgain.setAttribute('aria-label', `${labels.bunny} — ${labels.playAgain}`);
  } else {
    dom.replayTokens.append(
      createTokenImg(1, 'replay-token-img'),
      createTokenImg(2, 'replay-token-img'),
    );
    dom.btnPlayAgain.setAttribute('aria-label', labels.playAgain);
  }

  dom.btnPlayAgain.hidden = false;
}

function renderFlanks() {
  const state = app.state;
  const gameOver = isGameOver(state);

  // Flanc haut (portrait) / gauche (paysage) : médaillon Lapin ou soucoupe J2
  if (app.opponent === 'human') {
    dom.botMedallion.hidden = true;
    dom.trayP2.hidden = false;
    renderSaucer(dom.trayP2, 2);
  } else {
    dom.botMedallion.hidden = false;
    dom.trayP2.hidden = true;
    const emotion = app.botThinking && !gameOver ? 'thinking' : getBotEmotion(state, 2);
    dom.botMedallion.dataset.emotion = emotion;
    dom.botMedallion.classList.toggle('is-active-turn', !gameOver && state.currentPlayer === 2);
    dom.botMedallion.classList.toggle('is-winner', state.winner === 2);
  }

  // Flanc bas (portrait) / droite (paysage) : soucoupe Licorne ou pilule Rejouer
  if (gameOver) {
    dom.trayP1.hidden = true;
    renderReplayPill();
  } else {
    dom.btnPlayAgain.hidden = true;
    dom.trayP1.hidden = false;
    renderSaucer(dom.trayP1, 1);
  }
}

function renderBoard() {
  const state = app.state;
  const gameOver = isGameOver(state);
  const humanCanAct = isHumanTurn(state) && !app.botThinking;
  const winSet = new Set(state.winLine ? state.winLine.cells : []);
  const { labels } = KAWAII_THEME;

  for (let i = 0; i < 9; i++) {
    const cellEl = dom.cells[i];
    const occupant = state.board[i];
    const canTap = humanCanAct && occupant === null;

    cellEl.classList.toggle('is-clickable', canTap);
    cellEl.classList.toggle('cell--win-member', winSet.has(i));
    cellEl.disabled = gameOver || !humanCanAct;

    cellEl.setAttribute(
      'aria-label',
      occupant ? `${labels.cell} ${i + 1} : ${getTokenLabel(occupant)}` : `${labels.cell} ${i + 1}`,
    );

    cellEl.innerHTML = '';
    if (occupant !== null) {
      const tokenEl = document.createElement('div');
      tokenEl.className = 'token';
      tokenEl.dataset.player = String(occupant);

      if (i === app.lastPlacedCell && state.moveCount === app.lastPlacedMoveCount) {
        tokenEl.classList.add('token--land');
      }

      tokenEl.appendChild(createTokenImg(occupant, 'token-img'));
      cellEl.appendChild(tokenEl);
    }
  }
}

function renderAll() {
  renderControls();
  renderFlanks();
  renderBoard();
}

/* ==========================================================================
   Coups, effets visuels silencieux et tour de Lapin (Bot)
   ========================================================================== */

function clearBotTimer() {
  if (app.botTimer !== null) {
    clearTimeout(app.botTimer);
    app.botTimer = null;
  }
  app.botThinking = false;
}

function syncWinLineCoords() {
  if (!app.state?.winLine) return;
  const p1 = getCellCenter(app.state.winLine.cells[0]);
  const p2 = getCellCenter(app.state.winLine.cells[2]);
  if (p1 && p2) {
    fx.updateWinLineCoords(p1, p2);
  }
}

function executeMove(cell) {
  const mover = app.state.currentPlayer;
  const { state: nextState, meta } = applyMove(app.state, cell);
  if (meta.illegal) return false;

  app.state = nextState;
  app.lastPlacedCell = cell;
  app.lastPlacedMoveCount = nextState.moveCount;

  const placedCenter = getCellCenter(cell);
  if (placedCenter) {
    fx.burstAt(placedCenter.x, placedCenter.y, {
      color: getPlayerColor(mover),
      count: 16,
    });
  }

  renderAll();

  const { colors } = KAWAII_THEME;
  if (nextState.winner !== null && nextState.winLine) {
    const p1 = getCellCenter(nextState.winLine.cells[0]);
    const p2 = getCellCenter(nextState.winLine.cells[2]);
    if (p1 && p2) {
      fx.setWinLine(p1, p2, {
        color: colors.winLine,
        secondaryColor: colors.winLineAlt,
      });
    }
    fx.launchCelebration({
      colors: [colors.p1, colors.p2, colors.winLineAlt, colors.accentSoft, '#FFFFFF'],
      count: 30,
    });
    return true;
  }

  if (nextState.isDraw) {
    fx.launchCelebration({
      colors: [colors.p1, colors.p2, colors.winLineAlt, colors.accentSoft],
      count: 16,
    });
    return true;
  }

  if (!isHumanTurn(nextState)) {
    scheduleBotTurn();
  }

  return true;
}

function scheduleBotTurn() {
  clearBotTimer();
  if (app.opponent !== 'bot' || isGameOver(app.state) || app.state.currentPlayer !== 2) {
    return;
  }

  const gen = app.gameGen;
  app.botThinking = true;
  renderFlanks();
  renderBoard();

  const delayMs = 420 + Math.floor(Math.random() * 160);
  app.botTimer = window.setTimeout(() => {
    app.botTimer = null;
    if (app.gameGen !== gen || isGameOver(app.state) || app.state.currentPlayer !== 2) {
      return;
    }
    app.botThinking = false;
    const cell = chooseBotMove(app.state);
    if (cell === null || app.gameGen !== gen) {
      renderAll();
      return;
    }
    executeMove(cell);
  }, delayMs);
}

function handleCellTap(cellIndex) {
  if (app.drag?.engaged) return;
  if (!isHumanTurn(app.state) || app.botThinking || isGameOver(app.state)) return;
  if (isLegalMove(app.state, cellIndex)) {
    executeMove(cellIndex);
  }
}

/* ==========================================================================
   Glisser-déposer tactile (Pointer Events : Soucoupe -> Case)
   ========================================================================== */

function updateDropCellHighlights(drag) {
  for (let i = 0; i < dom.cells.length; i++) {
    const cellEl = dom.cells[i];
    if (!drag || !drag.engaged) {
      cellEl.classList.remove('cell--drop-legal', 'cell--drop-hover');
      continue;
    }
    const legal = isLegalMove(app.state, i);
    cellEl.classList.toggle('cell--drop-legal', legal);
    cellEl.classList.toggle('cell--drop-hover', legal && drag.hoveredCell === i);
  }
}

function showDragGhost(player, clientX, clientY) {
  const sampleRect = dom.cells[4]?.getBoundingClientRect();
  const cellDim = sampleRect ? Math.min(sampleRect.width, sampleRect.height) : 84;
  const ghostPx = Math.max(48, Math.round(cellDim * 0.84));

  dom.dragGhost.style.width = `${ghostPx}px`;
  dom.dragGhost.style.height = `${ghostPx}px`;
  dom.dragGhost.style.transform = `translate3d(${clientX}px, ${clientY}px, 0)`;

  const inner = document.createElement('div');
  inner.className = 'drag-ghost-inner';
  inner.appendChild(createTokenImg(player));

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
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  if (app.drag !== null) return;

  const slotEl = e.currentTarget;
  const player = Number(slotEl.dataset.player);

  if (!isHumanTurn(app.state) || app.botThinking || app.state.currentPlayer !== player) {
    return;
  }

  e.preventDefault();

  app.drag = {
    pointerId: e.pointerId,
    player,
    sourceEl: slotEl,
    startX: e.clientX,
    startY: e.clientY,
    engaged: false,
    hoveredCell: -1,
  };

  try {
    slotEl.setPointerCapture(e.pointerId);
  } catch {
    // Repli doux si la capture de pointeur n'est pas disponible.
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
    showDragGhost(drag.player, e.clientX, e.clientY);
  }

  dom.dragGhost.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;

  drag.hoveredCell = getCellAtPoint(e.clientX, e.clientY);
  updateDropCellHighlights(drag);
}

function onWindowPointerUp(e) {
  const drag = app.drag;
  if (!drag || e.pointerId !== drag.pointerId) return;

  const wasEngaged = drag.engaged;
  const dropCell = wasEngaged ? getCellAtPoint(e.clientX, e.clientY) : -1;
  const dropPlayer = drag.player;

  cancelActiveDrag();

  if (
    e.type === 'pointerup' &&
    wasEngaged &&
    dropCell !== -1 &&
    !isGameOver(app.state) &&
    app.state.currentPlayer === dropPlayer &&
    !app.botThinking &&
    isLegalMove(app.state, dropCell)
  ) {
    executeMove(dropCell);
  }
}

/* ==========================================================================
   Nouvelle partie & changement d'adversaire
   ========================================================================== */

function startNewRound() {
  app.gameGen += 1;
  clearBotTimer();
  cancelActiveDrag();

  fx.clearWinLine();
  fx.clearCelebration();

  app.lastPlacedCell = -1;
  app.lastPlacedMoveCount = 0;
  app.state = createGame(1);

  renderAll();
}

function selectOpponent(nextOpponent) {
  const normalized = nextOpponent === 'human' ? 'human' : 'bot';
  if (normalized === app.opponent) return;
  app.opponent = normalized;
  writeStorage(STORAGE_OPPONENT_KEY, normalized);
  startNewRound();
}

/* ==========================================================================
   Événements & Service Worker hors ligne
   ========================================================================== */

function bindEvents() {
  for (let i = 0; i < dom.cells.length; i++) {
    dom.cells[i].addEventListener('click', () => handleCellTap(i));
  }

  dom.btnModeBot.addEventListener('click', () => selectOpponent('bot'));
  dom.btnModeHuman.addEventListener('click', () => selectOpponent('human'));
  dom.btnRestart.addEventListener('click', startNewRound);
  dom.btnPlayAgain.addEventListener('click', startNewRound);

  window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
  window.addEventListener('pointerup', onWindowPointerUp);
  window.addEventListener('pointercancel', onWindowPointerUp);
  window.addEventListener('blur', cancelActiveDrag);

  // Éclater les bulles de célébration sans jamais bloquer les boutons
  window.addEventListener('pointerdown', (e) => {
    if (!isGameOver(app.state)) return;
    if (e.target instanceof Element && e.target.closest('.corner-toggle, .corner-btn, .replay-pill')) {
      return;
    }
    fx.handlePointer(e.clientX, e.clientY);
  });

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
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

function init() {
  applyKawaiiTheme();
  bindEvents();
  startNewRound();
  registerServiceWorker();
}

init();
