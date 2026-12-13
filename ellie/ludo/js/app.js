/**
 * Ellie's Bengali Kawaii Ludo (লুডো) — Tactile Silent UI Controller.
 * 100% Silent, Zero External Dependencies, Offline-First PWA.
 *
 * Modes:
 * - 'bot' : 1P vs Bot  -> Red Panda (BL) vs Sky-Blue Baby Elephant Bot (TR)
 * - '2p'  : 2 Humans   -> Marigold Bengal Tiger (BR) vs Emerald Parakeet (TL)
 * - '4p'  : 4-Player   -> Red Panda, Emerald Parakeet, Baby Elephant, Marigold Tiger
 */

import { LUDO_THEME } from './theme.js';
import {
  CELL_SIZE,
  HOME_COLUMNS,
  HOME_ENTRY_INDEX,
  HOME_FINISH_SLOTS,
  HOME_STEP,
  MAX_OUTER_STEP,
  OUTER_TRACK,
  PLAYER_ORDER,
  STAR_ONLY_INDICES,
  START_INDEX,
  SVG_SIZE,
  TOKENS_PER_PLAYER,
  YARD_SLOTS,
  YARD_STEP,
  cellToCoords,
  stepToTrackIndex,
  tokenCoords,
} from './board-data.js';
import {
  applyMove,
  applyRoll,
  chooseBotToken,
  createGame,
  getBotEmotion,
  isGameOver,
  rollDie,
} from './engine.js';
import { FXEngine } from './fx.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STORAGE_MODE_KEY = 'ellie_ludo_mode_v1';
const VALID_MODES = new Set(['bot', '2p', '4p']);

// Joyful, readable timing constants (ms)
const DIE_TUMBLE_MS = 420;
const HOP_DURATION_MS = 160;
const HOP_PAUSE_MS = 32;
const YARD_EXIT_HOP_MS = 230;
const CAPTURE_RETURN_MS = 460;
const AUTO_MOVE_BEAT_MS = 220;
const BOT_THINK_MS = 460;
const BOT_PICK_MS = 260;
const SKIP_HOLD_MS = 400;
const BONUS_HOLD_MS = 280;

// Yard corner origins in 1500x1500 SVG space
const YARD_ORIGINS = {
  green: { x: 0, y: 0 },
  blue: { x: 900, y: 0 },
  red: { x: 0, y: 900 },
  yellow: { x: 900, y: 900 },
};

// Clockwise forward direction (degrees) for subtle start-square entry arrow
const START_ARROW_DEG = {
  red: -90,    // up
  green: 0,    // right
  blue: 90,    // down
  yellow: 180, // left
};

// Direction (degrees) pointing from each home-entry mouth into its colored home column
const HOME_CHEVRON_DEG = {
  red: -90,    // (14,7) -> up into (13,7)
  green: 0,    // (7,0)  -> right into (7,1)
  blue: 90,    // (0,7)  -> down into (1,7)
  yellow: 180, // (7,14) -> left into (7,13)
};

// Non-overlapping micro-cluster offsets (in 1500x1500 SVG units) for multi-token squares
const STACK_LAYOUTS = {
  1: { scale: 1.0, offsets: [{ dx: 0, dy: 0 }] },
  2: { scale: 0.78, offsets: [{ dx: -24, dy: -10 }, { dx: 24, dy: 12 }] },
  3: { scale: 0.75, offsets: [{ dx: 0, dy: -23 }, { dx: -24, dy: 17 }, { dx: 24, dy: 17 }] },
  4: {
    scale: 0.72,
    offsets: [
      { dx: -23, dy: -21 },
      { dx: 23, dy: -21 },
      { dx: -23, dy: 21 },
      { dx: 23, dy: 21 },
    ],
  },
};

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
    // Storage unavailable (private browsing).
  }
}

function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function easeInOutSine(t) {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function tokenKey(playerId, tokenId) {
  return `${playerId}:${tokenId}`;
}

/* ==========================================================================
   DOM References
   ========================================================================== */

const dom = {
  backdropImg: document.getElementById('backdrop-img'),
  themeColorMeta: document.getElementById('theme-color-meta'),

  btnModeBot: document.getElementById('btn-mode-bot'),
  btnMode2p: document.getElementById('btn-mode-2p'),
  btnMode4p: document.getElementById('btn-mode-4p'),
  toggleBotImg: document.getElementById('toggle-bot-img'),
  btnRestart: document.getElementById('btn-restart'),

  flankP2: document.getElementById('flank-p2'),
  flankP1: document.getElementById('flank-p1'),
  botMedallion: document.getElementById('bot-medallion'),
  botImg: document.getElementById('bot-img'),
  p2Saucer: document.getElementById('p2-saucer'),
  p2SaucerImg: document.getElementById('p2-saucer-img'),
  fourpClover: document.getElementById('fourp-clover'),
  cloverDots: {
    green: document.querySelector('.clover-dot--green'),
    blue: document.querySelector('.clover-dot--blue'),
    red: document.querySelector('.clover-dot--red'),
    yellow: document.querySelector('.clover-dot--yellow'),
  },
  cloverImgs: {
    green: document.getElementById('clover-img-green'),
    blue: document.getElementById('clover-img-blue'),
    red: document.getElementById('clover-img-red'),
    yellow: document.getElementById('clover-img-yellow'),
  },

  boardBgImg: document.getElementById('board-bg-img'),
  boardPlayfield: document.getElementById('board-playfield'),
  boardSvg: document.getElementById('board-svg'),
  tokenLayer: document.getElementById('token-layer'),

  dieDock: document.getElementById('die-dock'),
  activeBadge: document.getElementById('active-badge'),
  activeBadgeImg: document.getElementById('active-badge-img'),
  btnRoll: document.getElementById('btn-roll'),
  dieCube: document.getElementById('die-cube'),

  btnPlayAgain: document.getElementById('btn-play-again'),
  replayTokens: document.getElementById('replay-tokens'),

  fxCanvas: document.getElementById('fx-canvas'),
  srStatus: document.getElementById('sr-status'),
};

/* ==========================================================================
   Application State
   ========================================================================== */

const savedMode = readStorage(STORAGE_MODE_KEY, 'bot');

const app = {
  mode: VALID_MODES.has(savedMode) ? savedMode : 'bot',
  state: null,

  // Monotonic async cancellation counter (Restart / Mode switch / mash-taps)
  gameGen: 0,
  animating: false,
  dieValue: 6,
  botEmotionOverride: null,

  // Independent visual steps per player during hop & capture-return animations
  visualSteps: {
    red: [0, -1, -1, -1],
    green: [0, -1, -1, -1],
    blue: [0, -1, -1, -1],
    yellow: [0, -1, -1, -1],
  },

  // Active animating token keys excluded from cluster layout while in mid-air
  flyingTokens: new Set(),

  // Token DOM elements keyed by "player:tokenId"
  tokenEls: new Map(),

  // SVG yard groups keyed by playerId
  yardGroups: new Map(),

  // Idle timers
  botTimer: null,
  fidgetTimer: null,
  dieNudgeTimer: null,
  botCuriousTimer: null,
  resizeRaf: null,
};

const fx = new FXEngine(dom.fxCanvas);

/* ==========================================================================
   Helpers & Cancellation-Safe Async Primitives
   ========================================================================== */

function getPlayerSpec(playerId) {
  return LUDO_THEME.players[playerId];
}

function isBotPlayer(playerId, state = app.state) {
  return Boolean(state && state.bots && state.bots.includes(playerId));
}

function isHumanTurn(state = app.state) {
  if (!state || isGameOver(state)) return false;
  return !isBotPlayer(state.currentPlayer, state);
}

function isVisualGameOver() {
  return isGameOver(app.state) && !app.animating;
}

function announce(text) {
  if (dom.srStatus) {
    dom.srStatus.textContent = text;
  }
}

function sleep(ms, gen) {
  if (ms <= 0 || prefersReducedMotion()) {
    return Promise.resolve(gen === app.gameGen);
  }
  return new Promise((resolve) => {
    window.setTimeout(() => resolve(gen === app.gameGen), ms);
  });
}

function animateTween(durationMs, gen, onFrame) {
  if (durationMs <= 0 || prefersReducedMotion()) {
    if (gen !== app.gameGen) return Promise.resolve(false);
    onFrame(1);
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const start = performance.now();
    function tick(now) {
      if (gen !== app.gameGen) {
        resolve(false);
        return;
      }
      const t = clamp((now - start) / durationMs, 0, 1);
      onFrame(t);
      if (t < 1) {
        window.requestAnimationFrame(tick);
      } else {
        resolve(true);
      }
    }
    window.requestAnimationFrame(tick);
  });
}

function clearIdleTimers() {
  if (app.botTimer !== null) {
    window.clearTimeout(app.botTimer);
    app.botTimer = null;
  }
  if (app.fidgetTimer !== null) {
    window.clearTimeout(app.fidgetTimer);
    app.fidgetTimer = null;
  }
  if (app.dieNudgeTimer !== null) {
    window.clearTimeout(app.dieNudgeTimer);
    app.dieNudgeTimer = null;
  }
  if (app.botCuriousTimer !== null) {
    window.clearTimeout(app.botCuriousTimer);
    app.botCuriousTimer = null;
  }
}

function boardCoordsToViewport(svgX, svgY) {
  const rect = dom.boardPlayfield.getBoundingClientRect();
  return {
    x: rect.left + (svgX / SVG_SIZE) * rect.width,
    y: rect.top + (svgY / SVG_SIZE) * rect.height,
  };
}

function getDieCenterViewport() {
  const rect = dom.btnRoll.getBoundingClientRect();
  return {
    x: rect.left + rect.width * 0.5,
    y: rect.top + rect.height * 0.5,
  };
}

/* ==========================================================================
   Theme Synchronization
   ========================================================================== */

function applyKawaiiTheme() {
  const { colors, assets, boardInset, players, title } = LUDO_THEME;
  const root = document.documentElement.style;

  root.setProperty('--bg', colors.bg);
  root.setProperty('--cream', colors.cream);
  root.setProperty('--grid-line', colors.gridLine);
  root.setProperty('--outline', colors.outline);
  root.setProperty('--glass', colors.glass);
  root.setProperty('--glass-border', colors.glassBorder);
  root.setProperty('--ink', colors.ink);
  root.setProperty('--board-inset', boardInset);

  for (const pid of PLAYER_ORDER) {
    const p = players[pid];
    root.setProperty(`--${pid}`, p.color);
    root.setProperty(`--${pid}-light`, p.light);
    root.setProperty(`--${pid}-soft`, p.soft);
    root.setProperty(`--${pid}-dark`, p.dark);
  }

  document.title = title;
  if (dom.themeColorMeta) {
    dom.themeColorMeta.setAttribute('content', players.red.color);
  }

  dom.backdropImg.style.backgroundImage = `url("${assets.bg}")`;
  dom.boardBgImg.src = assets.board;
  dom.toggleBotImg.src = assets.elephantBot;
  dom.botImg.src = assets.elephantBot;
  dom.p2SaucerImg.src = players.green.src;

  for (const pid of PLAYER_ORDER) {
    if (dom.cloverImgs[pid]) {
      dom.cloverImgs[pid].src = players[pid].src;
    }
  }
}

function syncActivePlayerCssVars(playerId) {
  const spec = getPlayerSpec(playerId);
  if (!spec) return;
  const root = document.documentElement.style;
  root.setProperty('--active-color', spec.color);
  root.setProperty('--active-light', spec.light);
  root.setProperty('--active-soft', spec.soft);
  root.setProperty('--active-dark', spec.dark);
  document.body.dataset.turnPlayer = playerId;
}

/* ==========================================================================
   Handcrafted Bengali Kawaii 15x15 SVG Ludo Board (1500x1500)
   ========================================================================== */

function buildStarPath(cx, cy, outerR, innerR, points = 5) {
  const step = Math.PI / points;
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + i * step;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    d += `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)} `;
  }
  return `${d}Z`;
}

function buildAlponaCornerFlourish(x, y, rotateDeg) {
  const g = createSvgEl('g', {
    transform: `translate(${x}, ${y}) rotate(${rotateDeg})`,
    opacity: '0.52',
  });
  // Delicate ivory Bengali alpona lotus petals tucked cleanly in each yard corner
  g.append(
    createSvgEl('ellipse', { cx: 28, cy: 28, rx: 14, ry: 7, transform: 'rotate(45 28 28)', fill: '#FFFDF7' }),
    createSvgEl('ellipse', { cx: 48, cy: 18, rx: 10, ry: 5, transform: 'rotate(12 48 18)', fill: '#FFFDF7' }),
    createSvgEl('ellipse', { cx: 18, cy: 48, rx: 10, ry: 5, transform: 'rotate(78 18 48)', fill: '#FFFDF7' }),
    createSvgEl('circle', { cx: 16, cy: 16, r: 4.5, fill: '#FFFDF7' }),
    createSvgEl('circle', { cx: 66, cy: 14, r: 3.2, fill: '#FFFDF7' }),
    createSvgEl('circle', { cx: 14, cy: 66, r: 3.2, fill: '#FFFDF7' }),
  );
  return g;
}

function buildDirectionalChevron(cx, cy, deg, color, strokeColor) {
  const g = createSvgEl('g', {
    transform: `translate(${cx}, ${cy}) rotate(${deg})`,
  });
  // Soft ivory halo + crisp colored chevron arrow pointing straight into the home column
  g.append(
    createSvgEl('path', {
      d: 'M -16 -18 L 10 0 L -16 18',
      fill: 'none',
      stroke: '#FFFDF7',
      'stroke-width': 15,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: '0.88',
    }),
    createSvgEl('path', {
      d: 'M -16 -18 L 10 0 L -16 18',
      fill: 'none',
      stroke: color,
      'stroke-width': 8.5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
    createSvgEl('path', {
      d: 'M 4 -12 L 22 0 L 4 12',
      fill: 'none',
      stroke: strokeColor,
      'stroke-width': 3.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: '0.32',
    }),
  );
  return g;
}

function buildStartCellBadge(cx, cy, deg, outlineColor) {
  const g = createSvgEl('g', {
    transform: `translate(${cx}, ${cy})`,
  });
  // Crisp white/gold kawaii 5-point safe star
  g.append(
    createSvgEl('path', {
      d: buildStarPath(0, 0, 27, 12.5, 5),
      fill: '#FFFDF7',
      stroke: outlineColor,
      'stroke-width': 3,
      'stroke-linejoin': 'round',
      opacity: '0.96',
    }),
    createSvgEl('circle', {
      cx: 0,
      cy: 0,
      r: 5.5,
      fill: '#FFD15C',
    }),
  );
  // Tiny subtle clockwise entry arrow tucked near the forward edge of the start cell
  const arrow = createSvgEl('g', {
    transform: `rotate(${deg}) translate(35, 0)`,
  });
  arrow.append(
    createSvgEl('path', {
      d: 'M -6 -7 L 3 0 L -6 7',
      fill: 'none',
      stroke: '#FFFDF7',
      'stroke-width': 4.5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: '0.92',
    }),
  );
  g.append(arrow);
  return g;
}

function buildSafeStarCellBadge(cx, cy, starGold, outlineColor) {
  const g = createSvgEl('g', {
    transform: `translate(${cx}, ${cy})`,
  });
  // Soft sunlit lotus halo behind star
  g.append(
    createSvgEl('circle', {
      cx: 0,
      cy: 0,
      r: 34,
      fill: '#FFE8A0',
      opacity: '0.45',
    }),
    createSvgEl('path', {
      d: buildStarPath(0, 0, 29, 13.5, 5),
      fill: starGold,
      stroke: outlineColor,
      'stroke-width': 3.2,
      'stroke-linejoin': 'round',
    }),
    createSvgEl('circle', {
      cx: 0,
      cy: 0,
      r: 6.2,
      fill: '#FFFDF7',
      opacity: '0.90',
    }),
  );
  return g;
}

function buildCenterLotusCrown(cx, cy, outlineColor) {
  const g = createSvgEl('g', {
    transform: `translate(${cx}, ${cy})`,
  });

  // Soft sunlit halo (kept compact r=44 so HOME_FINISH_SLOTS around it stay crystal clear)
  g.append(
    createSvgEl('circle', {
      cx: 0,
      cy: 0,
      r: 44,
      fill: '#FFFDF7',
      stroke: outlineColor,
      'stroke-width': 3.5,
      opacity: '0.96',
    }),
    createSvgEl('circle', {
      cx: 0,
      cy: 0,
      r: 37,
      fill: '#FFF1B8',
      stroke: '#F5B82E',
      'stroke-width': 2.6,
    }),
  );

  // Delicate 8-petal Bengali lotus ring inside medallion
  for (let i = 0; i < 8; i++) {
    const angle = i * 45;
    g.append(
      createSvgEl('ellipse', {
        cx: 0,
        cy: -23,
        rx: 5.5,
        ry: 10,
        transform: `rotate(${angle})`,
        fill: i % 2 === 0 ? '#FFB8CF' : '#FFE082',
        stroke: outlineColor,
        'stroke-width': 1.6,
        opacity: '0.88',
      }),
    );
  }

  // Tiny cheerful kawaii golden crown right at center
  g.append(
    createSvgEl('path', {
      d: 'M -15 8 L -18 -7 L -7 0 L 0 -13 L 7 0 L 18 -7 L 15 8 Z',
      fill: '#FFD04D',
      stroke: outlineColor,
      'stroke-width': 2.6,
      'stroke-linejoin': 'round',
    }),
    createSvgEl('rect', {
      x: -15,
      y: 7,
      width: 30,
      height: 5.5,
      rx: 2.8,
      fill: '#F59E22',
      stroke: outlineColor,
      'stroke-width': 2.2,
    }),
    createSvgEl('circle', { cx: 0, cy: 3, r: 3.1, fill: '#EE5275' }),
    createSvgEl('circle', { cx: -18, cy: -9, r: 2.3, fill: '#FFFDF7', stroke: outlineColor, 'stroke-width': 1.5 }),
    createSvgEl('circle', { cx: 0, cy: -15, r: 2.6, fill: '#FFFDF7', stroke: outlineColor, 'stroke-width': 1.5 }),
    createSvgEl('circle', { cx: 18, cy: -9, r: 2.3, fill: '#FFFDF7', stroke: outlineColor, 'stroke-width': 1.5 }),
  );

  return g;
}

function renderBoardSvg() {
  const svg = dom.boardSvg;
  svg.innerHTML = '';
  app.yardGroups.clear();

  const { colors, players, boardClipRadius } = LUDO_THEME;
  const clipR = Number.isFinite(boardClipRadius) ? boardClipRadius : 72;
  const outline = colors.outline || '#6B4539';
  const starGold = colors.starGold || '#F5B82E';

  // Defs: Clip path matching board.webp inner curve + lush jewel-pastel gradients
  const defs = createSvgEl('defs');

  const clipPath = createSvgEl('clipPath', { id: 'board-inner-clip' });
  clipPath.append(
    createSvgEl('rect', {
      x: 0,
      y: 0,
      width: SVG_SIZE,
      height: SVG_SIZE,
      rx: clipR,
      ry: clipR,
    }),
  );
  defs.append(clipPath);

  for (const pid of PLAYER_ORDER) {
    const p = players[pid];
    // Yard plush gradient
    const yardGrad = createSvgEl('linearGradient', {
      id: `yard-grad-${pid}`,
      x1: '0%',
      y1: '0%',
      x2: '100%',
      y2: '100%',
    });
    yardGrad.append(
      createSvgEl('stop', { offset: '0%', 'stop-color': p.color, 'stop-opacity': '0.92' }),
      createSvgEl('stop', { offset: '100%', 'stop-color': p.color, 'stop-opacity': '1' }),
    );
    defs.append(yardGrad);

    // Home column warm pastel-jewel gradient
    const colGrad = createSvgEl('linearGradient', {
      id: `col-grad-${pid}`,
      x1: '0%',
      y1: '0%',
      x2: '100%',
      y2: '100%',
    });
    colGrad.append(
      createSvgEl('stop', { offset: '0%', 'stop-color': p.light }),
      createSvgEl('stop', { offset: '100%', 'stop-color': p.color, 'stop-opacity': '0.52' }),
    );
    defs.append(colGrad);

    // Center Home triangle rich jewel-pastel gradient
    const triGrad = createSvgEl('linearGradient', {
      id: `tri-grad-${pid}`,
      x1: '0%',
      y1: '0%',
      x2: '100%',
      y2: '100%',
    });
    triGrad.append(
      createSvgEl('stop', { offset: '0%', 'stop-color': p.light }),
      createSvgEl('stop', { offset: '42%', 'stop-color': p.color, 'stop-opacity': '0.82' }),
      createSvgEl('stop', { offset: '100%', 'stop-color': p.color }),
    );
    defs.append(triGrad);
  }

  svg.append(defs);

  // Clipped inner board container
  const boardRoot = createSvgEl('g', { 'clip-path': 'url(#board-inner-clip)' });

  // 1. Warm ivory cream base
  boardRoot.append(
    createSvgEl('rect', {
      x: 0,
      y: 0,
      width: SVG_SIZE,
      height: SVG_SIZE,
      fill: colors.cream || '#FFFDF7',
    }),
  );

  // Index lookups for Start squares, Home Entry mouths, and Mid-arm Stars
  const startByTrackIdx = new Map();
  const homeEntryByTrackIdx = new Map();
  for (const pid of PLAYER_ORDER) {
    startByTrackIdx.set(START_INDEX[pid], pid);
    homeEntryByTrackIdx.set(HOME_ENTRY_INDEX[pid], pid);
  }
  const starOnlySet = new Set(STAR_ONLY_INDICES);

  // 2. 52 Outer Track Squares
  const trackLayer = createSvgEl('g', { class: 'track-layer' });
  for (let idx = 0; idx < OUTER_TRACK.length; idx++) {
    const [row, col] = OUTER_TRACK[idx];
    const x = col * CELL_SIZE;
    const y = row * CELL_SIZE;
    const { x: cx, y: cy } = cellToCoords(row, col);

    const startPid = startByTrackIdx.get(idx);
    const homeEntryPid = homeEntryByTrackIdx.get(idx);
    const isMidStar = starOnlySet.has(idx);

    let fill = colors.cream || '#FFFDF7';
    if (startPid) {
      fill = players[startPid].color;
    } else if (isMidStar) {
      fill = '#FFF5D8';
    } else if (homeEntryPid) {
      fill = players[homeEntryPid].light;
    }

    trackLayer.append(
      createSvgEl('rect', {
        x,
        y,
        width: CELL_SIZE,
        height: CELL_SIZE,
        fill,
        stroke: outline,
        'stroke-opacity': '0.28',
        'stroke-width': 3.2,
      }),
    );

    // Subtle ivory inner cell highlight for handmade tactile cardboard sheen
    if (!startPid) {
      trackLayer.append(
        createSvgEl('rect', {
          x: x + 5,
          y: y + 5,
          width: CELL_SIZE - 10,
          height: CELL_SIZE - 10,
          rx: 12,
          fill: 'none',
          stroke: '#FFFFFF',
          'stroke-opacity': '0.62',
          'stroke-width': 2.2,
        }),
      );
    }

    if (startPid) {
      trackLayer.append(buildStartCellBadge(cx, cy, START_ARROW_DEG[startPid], outline));
    } else if (isMidStar) {
      trackLayer.append(buildSafeStarCellBadge(cx, cy, starGold, outline));
    } else if (homeEntryPid) {
      trackLayer.append(
        buildDirectionalChevron(cx, cy, HOME_CHEVRON_DEG[homeEntryPid], players[homeEntryPid].color, outline),
      );
    }
  }
  boardRoot.append(trackLayer);

  // 3. 4x5 Colored Home Columns
  const homeColLayer = createSvgEl('g', { class: 'home-col-layer' });
  for (const pid of PLAYER_ORDER) {
    const p = players[pid];
    const cells = HOME_COLUMNS[pid];
    for (let i = 0; i < cells.length; i++) {
      const [row, col] = cells[i];
      const x = col * CELL_SIZE;
      const y = row * CELL_SIZE;
      const { x: cx, y: cy } = cellToCoords(row, col);

      homeColLayer.append(
        createSvgEl('rect', {
          x,
          y,
          width: CELL_SIZE,
          height: CELL_SIZE,
          fill: p.light,
          stroke: outline,
          'stroke-opacity': '0.28',
          'stroke-width': 3.2,
        }),
        createSvgEl('rect', {
          x: x + 6,
          y: y + 6,
          width: CELL_SIZE - 12,
          height: CELL_SIZE - 12,
          rx: 16,
          fill: p.color,
          'fill-opacity': '0.52',
          stroke: '#FFFDF7',
          'stroke-opacity': '0.78',
          'stroke-width': 2.4,
        }),
        // Tiny jewel dot marking home-stretch rhythm
        createSvgEl('circle', {
          cx,
          cy,
          r: i === cells.length - 1 ? 8.5 : 5.5,
          fill: '#FFFDF7',
          'fill-opacity': '0.72',
        }),
      );
    }
  }
  boardRoot.append(homeColLayer);

  // 4. 4 Lush Pastel Home Yards (6x6 corners)
  const yardsLayer = createSvgEl('g', { class: 'yards-layer' });
  for (const pid of PLAYER_ORDER) {
    const p = players[pid];
    const origin = YARD_ORIGINS[pid];

    const yardGroup = createSvgEl('g', {
      class: 'yard-group',
      'data-player': pid,
    });

    // Outer colored yard mat
    yardGroup.append(
      createSvgEl('rect', {
        x: origin.x,
        y: origin.y,
        width: 600,
        height: 600,
        fill: `url(#yard-grad-${pid})`,
        stroke: outline,
        'stroke-width': 4.5,
      }),
    );

    // Subtle Bengali alpona lotus-petal corner flourishes
    yardGroup.append(
      buildAlponaCornerFlourish(origin.x + 6, origin.y + 6, 0),
      buildAlponaCornerFlourish(origin.x + 594, origin.y + 6, 90),
      buildAlponaCornerFlourish(origin.x + 594, origin.y + 594, 180),
      buildAlponaCornerFlourish(origin.x + 6, origin.y + 594, 270),
    );

    // Warm turn-glow ring around the inner courtyard (visible when it's this player's turn)
    yardGroup.append(
      createSvgEl('rect', {
        class: 'yard-turn-glow',
        x: origin.x + 78,
        y: origin.y + 78,
        width: 444,
        height: 444,
        rx: 68,
        fill: 'none',
        stroke: '#FFF7D6',
        'stroke-width': 14,
      }),
    );

    // Crisp warm-white rounded inner courtyard
    yardGroup.append(
      createSvgEl('rect', {
        x: origin.x + 90,
        y: origin.y + 90,
        width: 420,
        height: 420,
        rx: 58,
        fill: '#FFFDF8',
        stroke: outline,
        'stroke-opacity': '0.32',
        'stroke-width': 4,
      }),
    );

    // Subtle pastel inner stitching frame
    yardGroup.append(
      createSvgEl('rect', {
        x: origin.x + 106,
        y: origin.y + 106,
        width: 388,
        height: 388,
        rx: 46,
        fill: 'none',
        stroke: p.color,
        'stroke-opacity': '0.24',
        'stroke-width': 3,
        'stroke-dasharray': '10 10',
      }),
    );

    // 4 Circular Colored Nest Rings centered strictly on YARD_SLOTS[pid]
    const slots = YARD_SLOTS[pid];
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      yardGroup.append(
        createSvgEl('circle', {
          cx: slot.x,
          cy: slot.y,
          r: 62,
          fill: p.light,
          stroke: p.color,
          'stroke-width': 6.5,
        }),
        createSvgEl('circle', {
          cx: slot.x,
          cy: slot.y,
          r: 50,
          fill: '#FFFDF9',
          'fill-opacity': '0.72',
          stroke: p.color,
          'stroke-opacity': '0.28',
          'stroke-width': 2.5,
          'stroke-dasharray': '6 6',
        }),
      );
    }

    yardsLayer.append(yardGroup);
    app.yardGroups.set(pid, yardGroup);
  }
  boardRoot.append(yardsLayer);

  // 5. Center 3x3 Home Crown (4 Jewel-Pastel Triangles + Golden Bengali Lotus Crown)
  const centerLayer = createSvgEl('g', { class: 'center-home-layer' });
  const triangles = [
    { pid: 'blue', points: '600,600 900,600 750,750' },   // Top
    { pid: 'yellow', points: '900,600 900,900 750,750' }, // Right
    { pid: 'red', points: '900,900 600,900 750,750' },    // Bottom
    { pid: 'green', points: '600,900 600,600 750,750' },  // Left
  ];

  for (const tri of triangles) {
    centerLayer.append(
      createSvgEl('polygon', {
        points: tri.points,
        fill: `url(#tri-grad-${tri.pid})`,
        stroke: outline,
        'stroke-width': 4,
        'stroke-linejoin': 'round',
      }),
    );
  }

  // Crisp cocoa outer box framing the 3x3 Home Crown
  centerLayer.append(
    createSvgEl('rect', {
      x: 600,
      y: 600,
      width: 300,
      height: 300,
      fill: 'none',
      stroke: outline,
      'stroke-width': 5,
    }),
  );

  // Glowing golden Bengali lotus/crown emblem right at (750, 750)
  centerLayer.append(buildCenterLotusCrown(750, 750, outline));

  boardRoot.append(centerLayer);

  // Subtle cocoa perimeter trim around clipped playfield
  boardRoot.append(
    createSvgEl('rect', {
      x: 2,
      y: 2,
      width: SVG_SIZE - 4,
      height: SVG_SIZE - 4,
      rx: Math.max(0, clipR - 2),
      ry: Math.max(0, clipR - 2),
      fill: 'none',
      stroke: outline,
      'stroke-opacity': '0.32',
      'stroke-width': 4,
    }),
  );

  svg.append(boardRoot);
}

/* ==========================================================================
   Token Overlay Pool & Multi-Token Smart Stacking
   ========================================================================== */

function createTokenDomPool() {
  dom.tokenLayer.innerHTML = '';
  app.tokenEls.clear();

  let phaseIdx = 0;
  for (const pid of PLAYER_ORDER) {
    const spec = getPlayerSpec(pid);
    for (let tokenId = 0; tokenId < TOKENS_PER_PLAYER; tokenId++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ludo-token ludo-token--${pid}`;
      btn.dataset.player = pid;
      btn.dataset.tokenId = String(tokenId);
      btn.setAttribute('aria-label', `${spec.label} piece ${tokenId + 1}`);
      btn.disabled = true;

      // Staggered breathing durations/delays so tokens feel gently alive, never in lockstep
      const duration = (3.0 + ((phaseIdx * 0.27) % 1.1)).toFixed(2);
      const delay = (-((phaseIdx * 0.63) % 3.1)).toFixed(2);
      btn.style.setProperty('--idle-duration', `${duration}s`);
      btn.style.setProperty('--idle-delay', `${delay}s`);
      phaseIdx += 1;

      btn.innerHTML = `
        <div class="token-jump">
          <span class="token-ground-shadow" aria-hidden="true"></span>
          <div class="token-body">
            <span class="token-pick-ring" aria-hidden="true"></span>
            <span class="token-disc">
              <span class="token-cushion">
                <img class="token-img" src="${spec.src}" alt="" draggable="false">
              </span>
            </span>
          </div>
        </div>
      `;

      btn.addEventListener('click', () => {
        handleTokenPick(pid, tokenId);
      });

      dom.tokenLayer.append(btn);
      app.tokenEls.set(tokenKey(pid, tokenId), btn);
    }
  }
}

function setTokenSvgPos(el, svgX, svgY) {
  el.style.setProperty('--tx', `${((svgX / SVG_SIZE) * 100).toFixed(3)}%`);
  el.style.setProperty('--ty', `${((svgY / SVG_SIZE) * 100).toFixed(3)}%`);
}

function setTokenJumpState(el, { yPx = 0, sx = 1, sy = 1, rotDeg = 0, shadowScale = 1, shadowOpacity = 0.84 } = {}) {
  el.style.setProperty('--hop-y', `${yPx.toFixed(2)}px`);
  el.style.setProperty('--hop-sx', sx.toFixed(3));
  el.style.setProperty('--hop-sy', sy.toFixed(3));
  el.style.setProperty('--hop-rot', `${rotDeg.toFixed(2)}deg`);
  el.style.setProperty('--shadow-scale', shadowScale.toFixed(3));
  el.style.setProperty('--shadow-opacity', shadowOpacity.toFixed(3));
}

function getStackOffsets(count) {
  if (STACK_LAYOUTS[count]) {
    return STACK_LAYOUTS[count];
  }
  // 5+ tokens on a safe star square: neat radial micro-ring
  const offsets = [];
  const radius = 27;
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / count;
    offsets.push({
      dx: Math.round(Math.cos(angle) * radius),
      dy: Math.round(Math.sin(angle) * radius),
    });
  }
  return { scale: 0.68, offsets };
}

function syncTokenLayout() {
  if (!app.state) return;

  const activeSet = new Set(app.state.activePlayers);
  const currentPlayer = app.state.currentPlayer;
  const over = isVisualGameOver();
  const pickPhase = !over && !app.animating && app.state.phase === 'move' && isHumanTurn(app.state);
  const movableSet = new Set(pickPhase ? app.state.movableTokenIds : []);

  // Group stationary active tokens sharing the exact same track or home-column square
  const cellGroups = new Map();

  for (const pid of PLAYER_ORDER) {
    const isActivePlayerInMode = activeSet.has(pid);

    for (let tokenId = 0; tokenId < TOKENS_PER_PLAYER; tokenId++) {
      const key = tokenKey(pid, tokenId);
      const el = app.tokenEls.get(key);
      if (!el) continue;

      if (!isActivePlayerInMode) {
        el.hidden = true;
        el.disabled = true;
        el.classList.remove('is-movable', 'is-alive', 'is-winner', 'is-active-player');
        continue;
      }

      el.hidden = false;
      const step = app.visualSteps[pid][tokenId];
      const isFlying = app.flyingTokens.has(key);
      const isMovable = pickPhase && pid === currentPlayer && movableSet.has(tokenId) && !isFlying;
      const isWinner = over && app.state.winner === pid;

      el.classList.toggle('is-in-yard', step === YARD_STEP);
      el.classList.toggle('is-finished', step === HOME_STEP);
      el.classList.toggle('is-active-player', !over && pid === currentPlayer);
      el.classList.toggle('is-movable', isMovable);
      el.classList.toggle('is-winner', isWinner);
      el.classList.toggle('is-alive', !over && !isFlying && step !== HOME_STEP);
      el.disabled = !isMovable;

      if (isFlying) continue;

      // Dedicated Yard slots and Home Finish slots never collide with other tokens
      if (step === YARD_STEP || step === HOME_STEP) {
        const pt = tokenCoords(pid, tokenId, step);
        setTokenSvgPos(el, pt.x, pt.y);
        el.style.setProperty('--token-scale', '1');
        continue;
      }

      // Track squares (0..50) share globally by trackIndex; Home Columns (51..55) share per player
      let groupKey;
      if (step <= MAX_OUTER_STEP) {
        groupKey = `track:${stepToTrackIndex(pid, step)}`;
      } else {
        groupKey = `home:${pid}:${step}`;
      }

      if (!cellGroups.has(groupKey)) {
        cellGroups.set(groupKey, []);
      }
      cellGroups.get(groupKey).push({ pid, tokenId, step, el, isMovable });
    }
  }

  // Position every occupied track / home-column square with smart non-overlapping stacking
  for (const group of cellGroups.values()) {
    // Keep movable / active-player tokens cleanly ordered on top
    group.sort((a, b) => {
      if (a.isMovable !== b.isMovable) return a.isMovable ? 1 : -1;
      if (a.pid === currentPlayer && b.pid !== currentPlayer) return 1;
      if (b.pid === currentPlayer && a.pid !== currentPlayer) return -1;
      if (a.pid !== b.pid) return PLAYER_ORDER.indexOf(a.pid) - PLAYER_ORDER.indexOf(b.pid);
      return a.tokenId - b.tokenId;
    });

    const { scale, offsets } = getStackOffsets(group.length);
    for (let i = 0; i < group.length; i++) {
      const item = group[i];
      const basePt = tokenCoords(item.pid, item.tokenId, item.step);
      const off = offsets[i];
      setTokenSvgPos(item.el, basePt.x + off.dx, basePt.y + off.dy);
      item.el.style.setProperty('--token-scale', String(scale));
    }
  }
}

/* ==========================================================================
   UI Rendering (Controls, Companion Flank, Die Dock, Yards, Replay Pill)
   ========================================================================== */

function renderControls() {
  document.body.dataset.mode = app.mode;
  dom.btnModeBot.setAttribute('aria-checked', String(app.mode === 'bot'));
  dom.btnMode2p.setAttribute('aria-checked', String(app.mode === '2p'));
  dom.btnMode4p.setAttribute('aria-checked', String(app.mode === '4p'));

  const isFresh = !app.state || app.state.turnCount === 0;
  dom.btnRestart.classList.toggle('is-empty-board', isFresh);
}

function renderYardStates() {
  if (!app.state) return;
  const activeSet = new Set(app.state.activePlayers);
  const over = isVisualGameOver();

  for (const pid of PLAYER_ORDER) {
    const g = app.yardGroups.get(pid);
    if (!g) continue;
    const active = activeSet.has(pid);
    g.classList.toggle('is-inactive', !active);
    g.classList.toggle('is-active-turn', !over && active && app.state.currentPlayer === pid);
  }
}

function renderCompanionFlank() {
  if (!app.state) return;
  const over = isVisualGameOver();
  const root = document.documentElement.style;

  const isBotMode = app.mode === 'bot';
  const is2pMode = app.mode === '2p';
  const is4pMode = app.mode === '4p';

  dom.botMedallion.hidden = !isBotMode;
  dom.p2Saucer.hidden = !is2pMode;
  dom.fourpClover.hidden = !is4pMode;

  if (isBotMode) {
    const botSpec = getPlayerSpec('blue');
    root.setProperty('--p2', botSpec.color);
    root.setProperty('--p2-soft', botSpec.soft);
    dom.flankP2.setAttribute('aria-label', botSpec.label);

    const emotion = app.botEmotionOverride
      || (isGameOver(app.state) && app.animating
        ? (app.state.winner === 'blue' ? 'happy' : 'nervous')
        : getBotEmotion(app.state, 'blue', 'idle'));
    dom.botMedallion.dataset.emotion = emotion;
    dom.botMedallion.classList.toggle('is-active-turn', !over && app.state.currentPlayer === 'blue');
    dom.botMedallion.classList.toggle('is-winner', over && app.state.winner === 'blue');
  } else if (is2pMode) {
    const p2Spec = getPlayerSpec('green');
    root.setProperty('--p2', p2Spec.color);
    root.setProperty('--p2-soft', p2Spec.soft);
    dom.flankP2.setAttribute('aria-label', p2Spec.label);

    const isP2Turn = !over && app.state.currentPlayer === 'green';
    dom.p2Saucer.classList.toggle('is-active-turn', isP2Turn);
    dom.p2Saucer.classList.toggle('is-waiting', !over && !isP2Turn);
    dom.p2Saucer.classList.toggle('is-winner', over && app.state.winner === 'green');
  } else if (is4pMode) {
    dom.flankP2.setAttribute('aria-label', 'Four-Player Turn Order');
    for (const pid of PLAYER_ORDER) {
      const dot = dom.cloverDots[pid];
      if (!dot) continue;
      dot.classList.toggle('is-active-turn', !over && app.state.currentPlayer === pid);
      dot.classList.toggle('is-winner', over && app.state.winner === pid);
    }
  }
}

function renderDieDock() {
  if (!app.state) return;
  const over = isVisualGameOver();

  if (over) {
    dom.dieDock.hidden = true;
    dom.btnPlayAgain.hidden = false;

    const winnerSpec = getPlayerSpec(app.state.winner);
    document.documentElement.style.setProperty('--replay-accent', winnerSpec.color);
    dom.replayTokens.innerHTML = '';
    const img = document.createElement('img');
    img.className = 'replay-token-img';
    img.src = winnerSpec.src;
    img.alt = winnerSpec.label;
    img.draggable = false;
    dom.replayTokens.append(img);
    return;
  }

  dom.dieDock.hidden = false;
  dom.btnPlayAgain.hidden = true;

  const currentPlayer = app.state.currentPlayer;
  const activeSpec = getPlayerSpec(currentPlayer);
  syncActivePlayerCssVars(currentPlayer);

  // Update active character badge smoothly
  const nextSrc = activeSpec.src;
  if (dom.activeBadgeImg.getAttribute('src') !== nextSrc) {
    dom.activeBadgeImg.setAttribute('src', nextSrc);
    dom.activeBadge.classList.remove('is-popping');
    void dom.activeBadge.offsetWidth;
    dom.activeBadge.classList.add('is-popping');
  }

  const botTurn = isBotPlayer(currentPlayer, app.state);
  const awaitingRoll = !botTurn && !app.animating && app.state.phase === 'roll';
  const awaitingPick = !botTurn && !app.animating && app.state.phase === 'move';

  dom.btnRoll.classList.toggle('is-ready', awaitingRoll);
  dom.btnRoll.classList.toggle('is-pick-wait', awaitingPick);
  dom.btnRoll.classList.toggle('is-bot-turn', botTurn);
  // Keep die clickable during awaitingPick so tapping it gently nudges the glowing movable buddies!
  dom.btnRoll.disabled = !(awaitingRoll || awaitingPick);
  dom.btnRoll.setAttribute(
    'aria-label',
    awaitingPick
      ? `Rolled ${app.dieValue}. Tap a glowing ${activeSpec.label} piece to move`
      : awaitingRoll
        ? `Roll Die (${activeSpec.label}'s turn)`
        : `${activeSpec.label} rolling`,
  );

  dom.dieCube.dataset.value = String(app.dieValue);
}

function renderAll() {
  renderControls();
  renderYardStates();
  renderCompanionFlank();
  renderDieDock();
  syncTokenLayout();
}

/* ==========================================================================
   Playful Waiting Choreography (Alive Tokens, Die Nudge, Curious Bot Tilt)
   ========================================================================== */

function triggerRandomTokenFidget() {
  if (!app.state || isGameOver(app.state) || app.animating) return;
  const active = app.state.activePlayers;
  const candidates = [];
  for (const pid of active) {
    for (let tokenId = 0; tokenId < TOKENS_PER_PLAYER; tokenId++) {
      const step = app.visualSteps[pid][tokenId];
      if (step !== HOME_STEP) {
        const el = app.tokenEls.get(tokenKey(pid, tokenId));
        if (el && !el.hidden && !el.classList.contains('is-movable') && !el.classList.contains('is-moving')) {
          candidates.push(el);
        }
      }
    }
  }
  if (!candidates.length) return;
  const el = candidates[Math.floor(Math.random() * candidates.length)];
  el.classList.remove('token--fidget');
  void el.offsetWidth;
  el.classList.add('token--fidget');
  el.addEventListener('animationend', () => el.classList.remove('token--fidget'), { once: true });
}

function nudgeMovableTokens() {
  if (!app.state || app.state.phase !== 'move') return;
  const pid = app.state.currentPlayer;
  for (const tokenId of app.state.movableTokenIds) {
    const el = app.tokenEls.get(tokenKey(pid, tokenId));
    if (!el) continue;
    el.classList.remove('is-pick-nudge');
    void el.offsetWidth;
    el.classList.add('is-pick-nudge');
    el.addEventListener('animationend', () => el.classList.remove('is-pick-nudge'), { once: true });
  }
}

function scheduleIdleChoreography(gen) {
  clearIdleTimers();
  if (gen !== app.gameGen || !app.state || isGameOver(app.state) || app.animating || document.hidden) {
    return;
  }
  if (!isHumanTurn(app.state)) return;

  // Occasional playful plush fidget on stationary tokens
  const scheduleFidget = () => {
    const delay = 2600 + Math.random() * 2000;
    app.fidgetTimer = window.setTimeout(() => {
      if (gen !== app.gameGen || document.hidden || app.animating || !isHumanTurn(app.state)) return;
      triggerRandomTokenFidget();
      scheduleFidget();
    }, delay);
  };
  scheduleFidget();

  // Gentle die wiggle nudge when waiting for a human roll
  if (app.state.phase === 'roll') {
    const scheduleDieNudge = () => {
      const delay = 4400 + Math.random() * 2200;
      app.dieNudgeTimer = window.setTimeout(() => {
        if (
          gen !== app.gameGen ||
          document.hidden ||
          app.animating ||
          !app.state ||
          app.state.phase !== 'roll' ||
          !isHumanTurn(app.state)
        ) {
          return;
        }
        dom.btnRoll.classList.remove('die-btn--nudge');
        void dom.btnRoll.offsetWidth;
        dom.btnRoll.classList.add('die-btn--nudge');
        dom.btnRoll.addEventListener(
          'animationend',
          () => dom.btnRoll.classList.remove('die-btn--nudge'),
          { once: true },
        );
        scheduleDieNudge();
      }, delay);
    };
    scheduleDieNudge();
  }

  // Curious Baby Elephant tilt while waiting in bot mode
  if (app.mode === 'bot') {
    const scheduleCuriousBob = () => {
      const delay = 3600 + Math.random() * 2200;
      app.botCuriousTimer = window.setTimeout(() => {
        if (gen !== app.gameGen || document.hidden || app.animating || !isHumanTurn(app.state)) return;
        if (dom.botMedallion.dataset.emotion === 'idle') {
          dom.botMedallion.classList.remove('bot-medallion--curious');
          void dom.botMedallion.offsetWidth;
          dom.botMedallion.classList.add('bot-medallion--curious');
          dom.botMedallion.addEventListener(
            'animationend',
            () => dom.botMedallion.classList.remove('bot-medallion--curious'),
            { once: true },
          );
        }
        scheduleCuriousBob();
      }, delay);
    };
    scheduleCuriousBob();
  }
}

/* ==========================================================================
   Tactile Animations (Die Tumble, Parabolic Hops, Capture Return, Home Arrival)
   ========================================================================== */

async function animateDieRoll(finalRoll, gen) {
  dom.btnRoll.classList.remove('is-landed', 'is-chokka', 'die-btn--nudge');
  void dom.btnRoll.offsetWidth;
  dom.btnRoll.classList.add('is-rolling');

  if (!prefersReducedMotion()) {
    const flickers = [55, 115, 180, 250, 325];
    let lastShown = app.dieValue;
    for (const ms of flickers) {
      window.setTimeout(() => {
        if (gen !== app.gameGen) return;
        let next = ((lastShown + Math.floor(Math.random() * 5)) % 6) + 1;
        if (next === lastShown) next = (next % 6) + 1;
        lastShown = next;
        dom.dieCube.dataset.value = String(next);
      }, ms);
    }
  }

  if (!(await sleep(DIE_TUMBLE_MS, gen))) return false;

  app.dieValue = finalRoll;
  dom.dieCube.dataset.value = String(finalRoll);
  dom.btnRoll.classList.remove('is-rolling');
  void dom.btnRoll.offsetWidth;
  dom.btnRoll.classList.add('is-landed');

  if (finalRoll === 6) {
    dom.btnRoll.classList.add('is-chokka');
    const center = getDieCenterViewport();
    fx.chokkaBurst(center.x, center.y);
  }

  return true;
}

async function animateSingleHop(playerId, tokenId, fromPt, toPt, durationMs, gen, isHomeArrival = false) {
  const el = app.tokenEls.get(tokenKey(playerId, tokenId));
  if (!el) return true;

  const playfieldRect = dom.boardPlayfield.getBoundingClientRect();
  const basePeak = Math.max(14, Math.min(34, playfieldRect.height * 0.052));
  const arcPeakPx = isHomeArrival ? basePeak * 1.25 : basePeak;
  const dirX = toPt.x === fromPt.x ? 0 : toPt.x > fromPt.x ? 1 : -1;

  const ok = await animateTween(durationMs, gen, (t) => {
    const moveT = easeInOutSine(t);
    const x = fromPt.x + (toPt.x - fromPt.x) * moveT;
    const y = fromPt.y + (toPt.y - fromPt.y) * moveT;

    const parabola = 4 * t * (1 - t);
    const yPx = -arcPeakPx * parabola;
    const sx = 1 - 0.08 * parabola;
    const sy = 1 + 0.11 * parabola;
    const rotDeg = dirX * 9 * Math.sin(t * Math.PI);
    const shadowScale = 1 - 0.44 * parabola;
    const shadowOpacity = 0.84 - 0.44 * parabola;

    setTokenSvgPos(el, x, y);
    setTokenJumpState(el, { yPx, sx, sy, rotDeg, shadowScale, shadowOpacity });
  });

  if (!ok) return false;

  setTokenSvgPos(el, toPt.x, toPt.y);
  setTokenJumpState(el);

  el.classList.remove('is-land-squash');
  void el.offsetWidth;
  el.classList.add('is-land-squash');

  const spec = getPlayerSpec(playerId);
  const vp = boardCoordsToViewport(toPt.x, toPt.y + 12);
  if (isHomeArrival) {
    fx.homeSparkle(vp.x, vp.y, spec.color);
  } else {
    fx.hopPuff(vp.x, vp.y, spec.color);
  }

  return true;
}

async function animateCaptureReturn(capturedItems, gen) {
  if (!capturedItems || !capturedItems.length) return true;

  const playfieldRect = dom.boardPlayfield.getBoundingClientRect();
  const highArcPx = Math.max(36, Math.min(82, playfieldRect.height * 0.12));

  const flights = capturedItems.map((item) => {
    const key = tokenKey(item.player, item.tokenId);
    const el = app.tokenEls.get(key);
    const fromPt = tokenCoords(item.player, item.tokenId, item.fromStep);
    const toPt = tokenCoords(item.player, item.tokenId, YARD_STEP);
    const spec = getPlayerSpec(item.player);

    app.flyingTokens.add(key);
    if (el) {
      el.classList.add('is-captured-flying');
      el.style.setProperty('--token-scale', '1');
    }

    // Playful boing swirl burst right where the gentle bump happened!
    const impactVp = boardCoordsToViewport(fromPt.x, fromPt.y);
    fx.captureBoing(impactVp.x, impactVp.y, spec.color);

    return { item, key, el, fromPt, toPt, spec };
  });

  const ok = await animateTween(CAPTURE_RETURN_MS, gen, (t) => {
    const easeT = easeInOutCubic(t);
    const parabola = 4 * t * (1 - t);

    for (const f of flights) {
      if (!f.el) continue;
      const x = f.fromPt.x + (f.toPt.x - f.fromPt.x) * easeT;
      const y = f.fromPt.y + (f.toPt.y - f.fromPt.y) * easeT;
      const yPx = -highArcPx * parabola;
      const rotDeg = Math.sin(t * Math.PI * 2) * 26;
      const sx = 1 - 0.06 * parabola;
      const sy = 1 + 0.08 * parabola;
      const shadowScale = 1 - 0.52 * parabola;
      const shadowOpacity = 0.80 - 0.50 * parabola;

      setTokenSvgPos(f.el, x, y);
      setTokenJumpState(f.el, { yPx, sx, sy, rotDeg, shadowScale, shadowOpacity });
    }
  });

  for (const f of flights) {
    app.flyingTokens.delete(f.key);
    if (f.el) {
      f.el.classList.remove('is-captured-flying');
      setTokenJumpState(f.el);
    }
  }

  if (!ok) return false;

  // Settle victims softly into their Home Yard nests
  for (const f of flights) {
    app.visualSteps[f.item.player][f.item.tokenId] = YARD_STEP;
    if (f.el) {
      setTokenSvgPos(f.el, f.toPt.x, f.toPt.y);
      f.el.classList.remove('is-land-squash');
      void f.el.offsetWidth;
      f.el.classList.add('is-land-squash');
    }
    const nestVp = boardCoordsToViewport(f.toPt.x, f.toPt.y);
    fx.hopPuff(nestVp.x, nestVp.y, f.spec.color);
  }

  syncTokenLayout();
  return true;
}

/* ==========================================================================
   Turn Execution Flow (Roll -> Auto-Move or Pick -> Hop -> Capture/Home -> Next)
   ========================================================================== */

function hasOnlyOneDistinctChoice(state) {
  if (!state || state.phase !== 'move' || !state.movableTokenIds.length) return false;
  if (state.movableTokenIds.length === 1) return true;
  const steps = state.tokens[state.currentPlayer];
  const uniqueSteps = new Set(state.movableTokenIds.map((id) => steps[id]));
  return uniqueSteps.size === 1;
}

async function handleRoll(gen) {
  if (gen !== app.gameGen || app.animating || !app.state || isGameOver(app.state)) return;
  if (app.state.phase !== 'roll') return;

  clearIdleTimers();
  app.animating = true;
  app.botEmotionOverride = null;

  const actingPlayer = app.state.currentPlayer;
  const botTurn = isBotPlayer(actingPlayer, app.state);

  if (app.mode === 'bot' && actingPlayer === 'blue') {
    app.botEmotionOverride = 'rolling';
  }
  renderCompanionFlank();
  renderDieDock();

  const roll = rollDie();
  const { state: rolledState, meta } = applyRoll(app.state, roll);
  if (meta.illegal) {
    app.animating = false;
    return;
  }

  // 1. Tactile Die Tumble
  if (!(await animateDieRoll(roll, gen))) return;

  // Commit rolled state logically
  app.state = rolledState;
  renderControls();

  // Joyful sparkle beat on Chokka (6)
  if (meta.isChokka) {
    if (app.mode === 'bot' && actingPlayer === 'blue') {
      app.botEmotionOverride = 'happy';
      renderCompanionFlank();
    }
    if (!(await sleep(160, gen))) return;
  }

  // 2. Auto-skipped (no legal moves for this roll)
  if (meta.autoSkipped) {
    if (app.mode === 'bot' && actingPlayer === 'blue') {
      app.botEmotionOverride = 'oops';
      renderCompanionFlank();
    }
    announce(`${getPlayerSpec(actingPlayer).label} rolled ${roll} with no moves.`);
    if (!(await sleep(SKIP_HOLD_MS, gen))) return;

    app.botEmotionOverride = null;
    app.animating = false;
    dom.btnRoll.classList.remove('is-chokka', 'is-landed');
    renderAll();

    if (isBotPlayer(app.state.currentPlayer, app.state)) {
      scheduleBotTurn(gen);
    } else {
      scheduleIdleChoreography(gen);
    }
    return;
  }

  // 3. Bot chooses a token naturally and hops!
  if (botTurn) {
    if (!(await sleep(BOT_PICK_MS, gen))) return;
    const chosenId = chooseBotToken(app.state);
    await executeMove(chosenId, gen);
    return;
  }

  // 4. Human turn: if only 1 distinct legal choice exists, auto-move smoothly after 220ms!
  if (hasOnlyOneDistinctChoice(app.state)) {
    const autoTokenId = app.state.movableTokenIds[0];
    if (!(await sleep(AUTO_MOVE_BEAT_MS, gen))) return;
    await executeMove(autoTokenId, gen);
    return;
  }

  // 5. Human has 2+ distinct legal tokens: light them up & wait joyfully for tap!
  app.animating = false;
  renderAll();
  announce(
    `${getPlayerSpec(actingPlayer).label} rolled ${roll}. Tap a glowing piece to move.`,
  );
  scheduleIdleChoreography(gen);
}

function handleTokenPick(playerId, tokenId) {
  if (!app.state || app.animating || isGameOver(app.state)) return;
  if (app.state.phase !== 'move') return;
  if (app.state.currentPlayer !== playerId) return;
  if (!isHumanTurn(app.state)) return;
  if (!app.state.movableTokenIds.includes(tokenId)) return;

  executeMove(tokenId, app.gameGen);
}

async function executeMove(tokenId, gen) {
  if (gen !== app.gameGen || !app.state || app.state.phase !== 'move') return;

  clearIdleTimers();
  app.animating = true;

  const { state: nextState, meta } = applyMove(app.state, tokenId);
  if (meta.illegal) {
    app.animating = false;
    renderAll();
    return;
  }

  const actingPlayer = meta.player;
  const key = tokenKey(actingPlayer, tokenId);
  const el = app.tokenEls.get(key);

  // Commit logical state right away (visual steps follow square-by-square)
  app.state = nextState;

  // Prepare flying token
  app.flyingTokens.add(key);
  if (el) {
    el.classList.remove('is-movable', 'is-pick-nudge', 'is-in-yard');
    el.classList.add('is-moving');
    el.style.setProperty('--token-scale', '1');
  }
  syncTokenLayout();
  renderDieDock();

  // 1. Parabolic Square-by-Square Hopping along hopSteps
  let prevPt = tokenCoords(actingPlayer, tokenId, meta.fromStep);

  for (let i = 0; i < meta.hopSteps.length; i++) {
    const targetStep = meta.hopSteps[i];
    const nextPt = tokenCoords(actingPlayer, tokenId, targetStep);
    const isHomeArrival = targetStep === HOME_STEP;
    const hopMs = meta.leftYard ? YARD_EXIT_HOP_MS : HOP_DURATION_MS;

    if (isHomeArrival && el) {
      el.classList.add('is-finished');
    }

    if (!(await animateSingleHop(actingPlayer, tokenId, prevPt, nextPt, hopMs, gen, isHomeArrival))) {
      app.flyingTokens.delete(key);
      if (el) el.classList.remove('is-moving');
      return;
    }

    app.visualSteps[actingPlayer][tokenId] = targetStep;
    prevPt = nextPt;

    if (i < meta.hopSteps.length - 1) {
      if (!(await sleep(HOP_PAUSE_MS, gen))) {
        app.flyingTokens.delete(key);
        if (el) el.classList.remove('is-moving');
        return;
      }
    }
  }

  app.flyingTokens.delete(key);
  if (el) {
    el.classList.remove('is-moving');
    setTokenJumpState(el);
  }
  syncTokenLayout();

  // 2. Smooth Capture Return (Kete Dewa) if an opponent was bumped!
  if (meta.captured.length > 0) {
    if (app.mode === 'bot') {
      if (actingPlayer === 'blue') {
        app.botEmotionOverride = 'happy';
      } else if (meta.captured.some((c) => c.player === 'blue')) {
        app.botEmotionOverride = 'oops';
      }
      renderCompanionFlank();
    }

    if (!(await animateCaptureReturn(meta.captured, gen))) return;
  } else if (meta.reachedHome && app.mode === 'bot' && actingPlayer === 'blue') {
    app.botEmotionOverride = 'happy';
    renderCompanionFlank();
  }

  // Expressive beat after capture, home arrival, or bonus turn
  if (meta.captured.length > 0 || meta.reachedHome) {
    if (!(await sleep(280, gen))) return;
  } else if (meta.bonusTurn && !isGameOver(app.state)) {
    if (!(await sleep(BONUS_HOLD_MS, gen))) return;
  }

  app.botEmotionOverride = null;
  app.animating = false;
  dom.btnRoll.classList.remove('is-chokka', 'is-landed');

  // 3. Victory Celebration when all 4 tokens reach Center Home!
  if (isGameOver(app.state)) {
    renderAll();
    const winnerSpec = getPlayerSpec(app.state.winner);
    fx.launchCelebration({
      colors: [
        winnerSpec.color,
        LUDO_THEME.players.red.color,
        LUDO_THEME.players.green.color,
        LUDO_THEME.players.blue.color,
        LUDO_THEME.players.yellow.color,
        '#FFB72B',
        '#FF8FB8',
      ],
      count: 36,
    });
    announce(`${winnerSpec.label} brought all four pieces home and won!`);
    return;
  }

  // 4. Advance cleanly to next turn (or bonus roll!)
  renderAll();
  announce(`${getPlayerSpec(app.state.currentPlayer).label}'s turn to roll.`);

  if (isBotPlayer(app.state.currentPlayer, app.state)) {
    scheduleBotTurn(gen);
  } else {
    scheduleIdleChoreography(gen);
  }
}

function scheduleBotTurn(gen) {
  clearIdleTimers();
  if (gen !== app.gameGen || !app.state || isGameOver(app.state)) return;

  app.botEmotionOverride = 'rolling';
  renderCompanionFlank();
  renderDieDock();

  app.botTimer = window.setTimeout(() => {
    app.botTimer = null;
    if (gen !== app.gameGen) return;
    handleRoll(gen);
  }, BOT_THINK_MS);
}

/* ==========================================================================
   Lifecycle: Start / Restart / Switch Mode (bot | 2p | 4p)
   ========================================================================== */

function startNewGame() {
  app.gameGen += 1;
  const gen = app.gameGen;

  clearIdleTimers();
  fx.clearCelebration();

  app.animating = false;
  app.botEmotionOverride = null;
  app.flyingTokens.clear();
  app.state = createGame(app.mode);
  app.dieValue = 6;

  // Mirror visual steps cleanly from fresh state
  for (const pid of PLAYER_ORDER) {
    const steps = app.state.tokens[pid];
    app.visualSteps[pid] = steps ? [...steps] : [0, -1, -1, -1];
  }

  // Strip any transient animation classes cleanly
  dom.btnRoll.classList.remove('is-rolling', 'is-landed', 'is-chokka', 'die-btn--nudge', 'is-pick-wait');
  dom.botMedallion.classList.remove('bot-medallion--curious');
  for (const el of app.tokenEls.values()) {
    el.classList.remove(
      'is-moving',
      'is-captured-flying',
      'is-movable',
      'is-pick-nudge',
      'is-land-squash',
      'is-winner',
      'token--fidget',
    );
    setTokenJumpState(el);
  }

  renderAll();
  scheduleIdleChoreography(gen);
}

function setMode(nextMode) {
  if (!VALID_MODES.has(nextMode) || nextMode === app.mode) return;
  app.mode = nextMode;
  writeStorage(STORAGE_MODE_KEY, nextMode);
  startNewGame();
}

/* ==========================================================================
   Event Listeners
   ========================================================================== */

function bindEvents() {
  dom.btnModeBot.addEventListener('click', () => setMode('bot'));
  dom.btnMode2p.addEventListener('click', () => setMode('2p'));
  dom.btnMode4p.addEventListener('click', () => setMode('4p'));
  dom.btnRestart.addEventListener('click', () => startNewGame());
  dom.btnPlayAgain.addEventListener('click', () => startNewGame());

  dom.btnRoll.addEventListener('click', () => {
    if (!app.state || isGameOver(app.state) || app.animating) return;
    if (!isHumanTurn(app.state)) return;

    if (app.state.phase === 'move') {
      // Gentle helpful cue if Ellie taps the die while waiting to pick a glowing buddy
      nudgeMovableTokens();
      return;
    }

    handleRoll(app.gameGen);
  });

  // Keyboard accessibility: Space or Enter rolls die on human turn
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.key !== ' ' && e.key !== 'Enter') return;

    const target = e.target;
    const isInteractiveBtn = target instanceof HTMLElement && target.tagName === 'BUTTON';
    if (isInteractiveBtn) return;

    if (!app.state || app.animating) return;
    if (isGameOver(app.state)) {
      e.preventDefault();
      startNewGame();
      return;
    }
    if (isHumanTurn(app.state) && app.state.phase === 'roll') {
      e.preventDefault();
      handleRoll(app.gameGen);
    } else if (isHumanTurn(app.state) && app.state.phase === 'move') {
      e.preventDefault();
      nudgeMovableTokens();
    }
  });

  // Poppable full-width victory celebration items (bubbles, lotus petals, marigolds, stars)
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!app.state || !isVisualGameOver()) return;
      const target = e.target;
      if (target instanceof Element && target.closest('button')) return;
      fx.handlePointer(e.clientX, e.clientY);
    },
    { passive: true },
  );

  // Pause idle animations cleanly when backgrounded
  document.addEventListener('visibilitychange', () => {
    const hidden = document.hidden;
    document.body.classList.toggle('is-page-hidden', hidden);
    if (hidden) {
      clearIdleTimers();
    } else if (!app.animating && app.state && !isGameOver(app.state)) {
      if (isBotPlayer(app.state.currentPlayer, app.state)) {
        scheduleBotTurn(app.gameGen);
      } else {
        scheduleIdleChoreography(app.gameGen);
      }
    }
  });

  window.addEventListener('resize', () => {
    if (app.resizeRaf !== null) return;
    app.resizeRaf = window.requestAnimationFrame(() => {
      app.resizeRaf = null;
      fx.resize();
    });
  });
}

/* ==========================================================================
   Offline-First Service Worker Registration
   ========================================================================== */

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      // Service worker registration optional on non-HTTPS/file preview
    });
  });
}

/* ==========================================================================
   Boot
   ========================================================================== */

function init() {
  applyKawaiiTheme();
  renderBoardSvg();
  createTokenDomPool();
  bindEvents();
  startNewGame();
  registerServiceWorker();
}

init();
