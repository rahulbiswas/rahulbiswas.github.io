/**
 * Ellie's Bengali Kawaii Saap Ludo (সাপ লুডো) — Tactile Silent UI Controller.
 * 100% Silent, Zero External Dependencies, Offline-First PWA.
 *
 * 1P (vs Baby Elephant Bot): Marigold Bengal Tiger vs Sky-Blue Baby Elephant
 * 2P (Two Players): Berry Red Panda vs Lavender Bengal Owl
 */

import { KAWAII_BENGAL } from './theme.js';
import {
  LADDERS,
  SNAKES,
  squareToGrid,
  gridToSquare,
  squareToCoords,
  getSnakeCurve,
  getLadderCurve,
  toBengaliDigits,
} from './board-data.js';
import {
  createGame,
  rollDie,
  applyRoll,
  isGameOver,
  getBotEmotion,
} from './engine.js';
import { FXEngine } from './fx.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STORAGE_OPPONENT_KEY = 'ellie_saapludo_opponent_v1';

// Timing constants (ms) — joyful & legible for a 5-year-old counting along
const DIE_TUMBLE_MS = 420;
const HOP_DURATION_MS = 210;
const HOP_PAUSE_MS = 45;
const LADDER_PAUSE_MS = 180;
const LADDER_CLIMB_MS = 620;
const SNAKE_STARTLE_MS = 220;
const SNAKE_SLIDE_MS = 720;
const BOT_THINK_MS = 480;
const CHOKKA_HOLD_MS = 340;
const OVERSHOOT_HOLD_MS = 440;

const FIDGET_CLASSES = [
  'token--fidget-tiger',
  'token--fidget-elephant',
  'token--fidget-redpanda',
  'token--fidget-owl',
];

const START_COORDS = {
  1: { x: 48, y: 1038 },
  2: { x: 132, y: 1038 },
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

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeInOutSine(t) {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/* ==========================================================================
   DOM References
   ========================================================================== */

const dom = {
  backdropImg: document.getElementById('backdrop-img'),
  themeColorMeta: document.getElementById('theme-color-meta'),

  btnModeBot: document.getElementById('btn-mode-bot'),
  btnModeHuman: document.getElementById('btn-mode-human'),
  toggleBotImg: document.getElementById('toggle-bot-img'),
  btnRestart: document.getElementById('btn-restart'),

  flankP2: document.getElementById('flank-p2'),
  flankP1: document.getElementById('flank-p1'),
  botMedallion: document.getElementById('bot-medallion'),
  botImg: document.getElementById('bot-img'),
  p2Saucer: document.getElementById('p2-saucer'),
  p2SaucerImg: document.getElementById('p2-saucer-img'),

  boardBgImg: document.getElementById('board-bg-img'),
  boardPlayfield: document.getElementById('board-playfield'),
  boardSvg: document.getElementById('board-svg'),
  startPad: document.getElementById('start-pad'),

  tokens: {
    1: document.getElementById('token-p1'),
    2: document.getElementById('token-p2'),
  },
  tokenImgs: {
    1: document.getElementById('token-p1-img'),
    2: document.getElementById('token-p2-img'),
  },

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

const app = {
  opponent: readStorage(STORAGE_OPPONENT_KEY, 'bot') === 'human' ? 'human' : 'bot',
  state: null,

  // Monotonic cancellation guard for mash-taps, Restart, and 1P/2P switching
  gameGen: 0,
  animating: false,
  dieValue: 6,
  botEmotionOverride: null,

  // Visual positions tracked independently during step-by-step animation
  visualPos: { 1: 0, 2: 0 },

  // Idle timers
  botTimer: null,
  fidgetTimer: null,
  dieNudgeTimer: null,
  botCuriousTimer: null,
  lastFidgetPlayer: 0,
  resizeRaf: null,

  // SVG references for trigger glow highlights
  ladderGroups: new Map(),
  snakeGroups: new Map(),
  tileRects: new Map(),
};

const fx = new FXEngine(dom.fxCanvas);

/* ==========================================================================
   Active Character Pair Helpers
   ========================================================================== */

function getActivePair() {
  return app.opponent === 'human' ? KAWAII_BENGAL.pairs.human : KAWAII_BENGAL.pairs.bot;
}

function getPlayerSpec(player) {
  const pair = getActivePair();
  return player === 1 ? pair.p1 : pair.p2;
}

function isHumanTurn(state = app.state) {
  if (!state || isGameOver(state)) return false;
  return state.currentPlayer === 1 || app.opponent === 'human';
}

function announce(text) {
  if (dom.srStatus) {
    dom.srStatus.textContent = text;
  }
}

/* ==========================================================================
   Cancellation-Safe Async Helpers
   ========================================================================== */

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

/* ==========================================================================
   Theme Synchronization
   ========================================================================== */

function applyKawaiiTheme() {
  const { colors, assets, boardInset, title } = KAWAII_BENGAL;
  const root = document.documentElement.style;

  root.setProperty('--bg', colors.bg);
  root.setProperty('--cream', colors.cream);
  root.setProperty('--grid-line', colors.gridLine);
  root.setProperty('--outline', colors.outline);
  root.setProperty('--accent', colors.accent);
  root.setProperty('--accent-soft', colors.accentSoft);
  root.setProperty('--glass', colors.glass);
  root.setProperty('--glass-border', colors.glassBorder);
  root.setProperty('--ink', colors.ink);
  root.setProperty('--board-inset', boardInset);

  document.title = title;
  if (dom.themeColorMeta) {
    dom.themeColorMeta.setAttribute('content', colors.accent);
  }

  dom.backdropImg.style.backgroundImage = `url("${assets.bg}")`;
  dom.boardBgImg.src = assets.board;
  dom.toggleBotImg.src = assets.elephantBot;
  dom.botImg.src = assets.elephantBot;
  dom.p2SaucerImg.src = assets.owl;
}

function syncActivePairTheme() {
  const pair = getActivePair();
  const root = document.documentElement.style;

  root.setProperty('--p1', pair.p1.color);
  root.setProperty('--p1-soft', pair.p1.soft);
  root.setProperty('--p2', pair.p2.color);
  root.setProperty('--p2-soft', pair.p2.soft);

  dom.tokenImgs[1].src = pair.p1.src;
  dom.tokenImgs[2].src = pair.p2.src;
  dom.tokens[1].setAttribute('aria-label', pair.p1.label);
  dom.tokens[2].setAttribute('aria-label', pair.p2.label);

  // Staggered plush breathing phases so tokens never pulse in lockstep
  dom.tokens[1].style.setProperty('--idle-delay', '-0.4s');
  dom.tokens[1].style.setProperty('--idle-duration', '3.15s');
  dom.tokens[2].style.setProperty('--idle-delay', '-1.85s');
  dom.tokens[2].style.setProperty('--idle-duration', '3.45s');

  dom.flankP2.setAttribute('aria-label', pair.p2.label);
  dom.p2SaucerImg.src = pair.p2.src;
}

/* ==========================================================================
   Handcrafted Bengali Kawaii SVG Board (100 Tiles + 7 Ladders + 7 Snakes)
   ========================================================================== */

function buildLotusDecoration(cx, cy, scale = 1, fill = '#FFB6CC', stroke = '#6B4539') {
  const g = createSvgEl('g', {
    transform: `translate(${cx}, ${cy}) scale(${scale})`,
    opacity: '0.88',
  });
  // Back petals
  g.append(
    createSvgEl('ellipse', {
      cx: -10, cy: 1, rx: 9.5, ry: 5.5,
      transform: 'rotate(-26 -10 1)',
      fill: '#FFD0DF', stroke, 'stroke-width': 1.8,
    }),
    createSvgEl('ellipse', {
      cx: 10, cy: 1, rx: 9.5, ry: 5.5,
      transform: 'rotate(26 10 1)',
      fill: '#FFD0DF', stroke, 'stroke-width': 1.8,
    }),
  );
  // Center petal
  g.append(
    createSvgEl('ellipse', {
      cx: 0, cy: -2, rx: 6.5, ry: 10.5,
      fill, stroke, 'stroke-width': 1.8,
    }),
  );
  // Golden center dot
  g.append(
    createSvgEl('circle', {
      cx: 0, cy: 3, r: 3.2,
      fill: '#FFD15C', stroke, 'stroke-width': 1.4,
    }),
  );
  return g;
}

function buildCrownDecoration(cx, cy) {
  const g = createSvgEl('g', {
    transform: `translate(${cx}, ${cy})`,
  });
  // Soft sunlit lotus halo behind crown
  g.append(
    createSvgEl('circle', {
      cx: 0, cy: 0, r: 22,
      fill: '#FFE588', opacity: '0.42',
    }),
  );
  // Kawaii golden crown
  g.append(
    createSvgEl('path', {
      d: 'M -15 8 L -18 -7 L -7 0 L 0 -12 L 7 0 L 18 -7 L 15 8 Z',
      fill: '#FFD04D',
      stroke: '#6B4539',
      'stroke-width': 2.5,
      'stroke-linejoin': 'round',
    }),
    createSvgEl('rect', {
      x: -15, y: 7, width: 30, height: 5.5, rx: 2.8,
      fill: '#FFB52E',
      stroke: '#6B4539',
      'stroke-width': 2.2,
    }),
    // Cute ruby/pink lotus gem in crown center
    createSvgEl('circle', {
      cx: 0, cy: 3, r: 3.1,
      fill: '#F26D9E',
    }),
    // Tiny sparkles
    createSvgEl('circle', { cx: -18, cy: -9, r: 2.2, fill: '#FFFDF6', stroke: '#6B4539', 'stroke-width': 1.5 }),
    createSvgEl('circle', { cx: 0, cy: -14, r: 2.5, fill: '#FFFDF6', stroke: '#6B4539', 'stroke-width': 1.5 }),
    createSvgEl('circle', { cx: 18, cy: -9, r: 2.2, fill: '#FFFDF6', stroke: '#6B4539', 'stroke-width': 1.5 }),
  );
  return g;
}

function buildLeafSprout(x, y, angleDeg, flip = 1) {
  const g = createSvgEl('g', {
    transform: `translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${angleDeg.toFixed(1)}) scale(${flip}, 1)`,
  });
  g.append(
    createSvgEl('path', {
      d: 'M 0 0 C 6 -9, 17 -10, 21 -2 C 15 5, 5 5, 0 0 Z',
      fill: '#86D67E',
      stroke: '#6B4539',
      'stroke-width': 2.3,
      'stroke-linejoin': 'round',
    }),
    createSvgEl('path', {
      d: 'M 3 -1 C 8 -3, 13 -3, 17 -2',
      fill: 'none',
      stroke: '#58A852',
      'stroke-width': 1.4,
      'stroke-linecap': 'round',
    }),
  );
  return g;
}

function buildBambooLadderSvg(ladder) {
  const { colors } = KAWAII_BENGAL;
  const curve = getLadderCurve(ladder);
  const start = curve.start || curve.sample(0);
  const end = curve.end || curve.sample(1);

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  const railHalf = 16;
  const woodColor = ladder.color || colors.ladderWood;
  const hiColor = colors.ladderHighlight;
  const outline = colors.ladderOutline || colors.outline;

  const g = createSvgEl('g', {
    class: 'ladder-group',
    'data-ladder-id': ladder.id,
    filter: 'url(#kawaii-shadow)',
  });

  // Left and right rail endpoints (slightly inset from tile center so rails stay crisp)
  const trim = Math.min(8, len * 0.04);
  const sX = start.x + ux * trim;
  const sY = start.y + uy * trim;
  const eX = end.x - ux * trim;
  const eY = end.y - uy * trim;

  const lStart = { x: sX + nx * railHalf, y: sY + ny * railHalf };
  const lEnd = { x: eX + nx * railHalf, y: eY + ny * railHalf };
  const rStart = { x: sX - nx * railHalf, y: sY - ny * railHalf };
  const rEnd = { x: eX - nx * railHalf, y: eY - ny * railHalf };

  // 1. Bamboo Rungs (behind rails for tidy overlap)
  const usableLen = Math.max(40, len - trim * 2 - 36);
  const rungCount = Math.max(3, Math.round(usableLen / 34));
  const rungsLayer = createSvgEl('g');

  for (let i = 0; i < rungCount; i++) {
    const frac = (i + 1) / (rungCount + 1);
    const rx = sX + (eX - sX) * frac;
    const ry = sY + (eY - sY) * frac;
    const x1 = rx + nx * (railHalf + 1.5);
    const y1 = ry + ny * (railHalf + 1.5);
    const x2 = rx - nx * (railHalf + 1.5);
    const y2 = ry - ny * (railHalf + 1.5);

    rungsLayer.append(
      createSvgEl('line', {
        x1: x1.toFixed(1), y1: y1.toFixed(1),
        x2: x2.toFixed(1), y2: y2.toFixed(1),
        stroke: outline,
        'stroke-width': 9.2,
        'stroke-linecap': 'round',
      }),
      createSvgEl('line', {
        x1: x1.toFixed(1), y1: y1.toFixed(1),
        x2: x2.toFixed(1), y2: y2.toFixed(1),
        stroke: woodColor,
        'stroke-width': 5.2,
        'stroke-linecap': 'round',
      }),
      createSvgEl('line', {
        x1: (x1 - ux * 1.1).toFixed(1), y1: (y1 - uy * 1.1).toFixed(1),
        x2: (x2 - ux * 1.1).toFixed(1), y2: (y2 - uy * 1.1).toFixed(1),
        stroke: hiColor,
        'stroke-width': 1.7,
        'stroke-linecap': 'round',
        opacity: '0.85',
      }),
    );
  }
  g.appendChild(rungsLayer);

  // 2. Two Bamboo Side Rails (triple-stroke: outline + wood + sunlit highlight)
  const rails = [
    [lStart, lEnd],
    [rStart, rEnd],
  ];
  for (const [p1, p2] of rails) {
    g.append(
      createSvgEl('line', {
        x1: p1.x.toFixed(1), y1: p1.y.toFixed(1),
        x2: p2.x.toFixed(1), y2: p2.y.toFixed(1),
        stroke: outline,
        'stroke-width': 11.4,
        'stroke-linecap': 'round',
      }),
      createSvgEl('line', {
        x1: p1.x.toFixed(1), y1: p1.y.toFixed(1),
        x2: p2.x.toFixed(1), y2: p2.y.toFixed(1),
        stroke: woodColor,
        'stroke-width': 7.0,
        'stroke-linecap': 'round',
      }),
      createSvgEl('line', {
        x1: (p1.x + nx * 1.4).toFixed(1), y1: (p1.y + ny * 1.4).toFixed(1),
        x2: (p2.x + nx * 1.4).toFixed(1), y2: (p2.y + ny * 1.4).toFixed(1),
        stroke: hiColor,
        'stroke-width': 2.0,
        'stroke-linecap': 'round',
        opacity: '0.85',
      }),
    );
  }

  // 3. Cute bamboo joint lashings where rungs meet rails
  for (let i = 0; i < rungCount; i++) {
    const frac = (i + 1) / (rungCount + 1);
    const rx = sX + (eX - sX) * frac;
    const ry = sY + (eY - sY) * frac;
    for (const side of [1, -1]) {
      const jx = rx + nx * railHalf * side;
      const jy = ry + ny * railHalf * side;
      g.appendChild(
        createSvgEl('circle', {
          cx: jx.toFixed(1),
          cy: jy.toFixed(1),
          r: 3.1,
          fill: '#F29F58',
          stroke: outline,
          'stroke-width': 1.5,
        }),
      );
    }
  }

  // 4. Tiny playful kawaii green bamboo leaf sprouts
  const railAngleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const leafFracs = len > 240 ? [0.28, 0.72] : [0.5];
  leafFracs.forEach((f, idx) => {
    const side = idx % 2 === 0 ? 1 : -1;
    const lx = sX + (eX - sX) * f + nx * (railHalf + 3) * side;
    const ly = sY + (eY - sY) * f + ny * (railHalf + 3) * side;
    g.appendChild(buildLeafSprout(lx, ly, railAngleDeg + (side > 0 ? -38 : 38), side));
  });

  // 5. Subtle golden petal ring at the ladder base so Ellie spots climb spots easily
  g.appendChild(
    createSvgEl('circle', {
      cx: start.x.toFixed(1),
      cy: start.y.toFixed(1),
      r: 7,
      fill: '#FFE588',
      stroke: outline,
      'stroke-width': 2,
      opacity: '0.78',
    }),
  );

  return g;
}

function buildKawaiiSnakeSvg(snake, index) {
  const { colors } = KAWAII_BENGAL;
  const palette = colors.snakeColors;
  const sc = palette[(snake.colorIndex ?? index) % palette.length];
  const outline = colors.outline;

  const curve = getSnakeCurve(snake);
  const SAMPLES = 56;
  const pts = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const t = i / SAMPLES;
    const s = curve.sample(t);
    pts.push({ x: s.x, y: s.y, t });
  }

  // Compute smooth tangent & perpendicular normals along sampled points
  const normals = [];
  const tangents = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(SAMPLES, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const d = Math.hypot(dx, dy) || 1;
    tangents.push({ x: dx / d, y: dy / d });
    normals.push({ x: -dy / d, y: dx / d });
  }

  // Plump mochi body radius tapering gracefully to a cute tail tip
  function radiusAt(t) {
    if (t < 0.08) {
      // Smooth blend out from under the head
      return 13.5 + (t / 0.08) * 3.8;
    }
    if (t < 0.52) {
      return 17.3 - ((t - 0.08) / 0.44) * 2.3;
    }
    const tailT = (t - 0.52) / 0.48;
    return Math.max(3.6, 15.0 * Math.pow(1 - tailT, 0.88) + 3.4);
  }

  const leftEdge = [];
  const rightEdge = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const p = pts[i];
    const n = normals[i];
    const r = radiusAt(p.t);
    leftEdge.push({ x: p.x + n.x * r, y: p.y + n.y * r });
    rightEdge.push({ x: p.x - n.x * r, y: p.y - n.y * r });
  }

  // Build closed tapered ribbon path with rounded tail tip
  const tailPt = pts[SAMPLES];
  const tailTan = tangents[SAMPLES];
  const tailR = radiusAt(1);
  const tipCap = {
    x: tailPt.x + tailTan.x * (tailR * 1.45),
    y: tailPt.y + tailTan.y * (tailR * 1.45),
  };

  let bodyPath = `M ${leftEdge[0].x.toFixed(1)} ${leftEdge[0].y.toFixed(1)}`;
  for (let i = 1; i <= SAMPLES; i++) {
    bodyPath += ` L ${leftEdge[i].x.toFixed(1)} ${leftEdge[i].y.toFixed(1)}`;
  }
  bodyPath += ` Q ${tipCap.x.toFixed(1)} ${tipCap.y.toFixed(1)}, ${rightEdge[SAMPLES].x.toFixed(1)} ${rightEdge[SAMPLES].y.toFixed(1)}`;
  for (let i = SAMPLES - 1; i >= 0; i--) {
    bodyPath += ` L ${rightEdge[i].x.toFixed(1)} ${rightEdge[i].y.toFixed(1)}`;
  }
  bodyPath += ' Z';

  // Soft glossy top-edge highlight curve along the body
  let hiPath = '';
  for (let i = 3; i <= SAMPLES - 4; i += 2) {
    const p = pts[i];
    const n = normals[i];
    const r = radiusAt(p.t) * 0.44;
    const hx = p.x + n.x * r;
    const hy = p.y + n.y * r;
    hiPath += (hiPath ? ' L ' : 'M ') + `${hx.toFixed(1)} ${hy.toFixed(1)}`;
  }

  const g = createSvgEl('g', {
    class: 'snake-group',
    'data-snake-id': snake.id,
    filter: 'url(#kawaii-shadow)',
  });

  // 1. Plump pastel body silhouette with warm cocoa kawaii outline
  g.appendChild(
    createSvgEl('path', {
      d: bodyPath,
      fill: sc.fill,
      stroke: outline,
      'stroke-width': 3.6,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
    }),
  );

  // 2. Cute kawaii polka-dots & pastel belly stripes along centerline
  for (let i = 7; i <= SAMPLES - 6; i += 5) {
    const p = pts[i];
    const tan = tangents[i];
    const r = radiusAt(p.t);
    const angleDeg = (Math.atan2(tan.y, tan.x) * 180) / Math.PI;
    const isStripe = (i / 5) % 2 >= 1;

    if (isStripe) {
      g.appendChild(
        createSvgEl('ellipse', {
          cx: p.x.toFixed(1),
          cy: p.y.toFixed(1),
          rx: (r * 0.34).toFixed(1),
          ry: (r * 0.72).toFixed(1),
          transform: `rotate(${angleDeg.toFixed(1)} ${p.x.toFixed(1)} ${p.y.toFixed(1)})`,
          fill: sc.belly,
          opacity: '0.88',
        }),
      );
    } else {
      g.appendChild(
        createSvgEl('circle', {
          cx: p.x.toFixed(1),
          cy: p.y.toFixed(1),
          r: (r * 0.34).toFixed(1),
          fill: sc.stripe,
          opacity: '0.52',
        }),
      );
    }
  }

  // 3. Soft plush shine highlight
  if (hiPath) {
    g.appendChild(
      createSvgEl('path', {
        d: hiPath,
        fill: 'none',
        stroke: '#FFFFFF',
        'stroke-width': 3.0,
        'stroke-linecap': 'round',
        opacity: '0.32',
      }),
    );
  }

  // 4. Adorable Smiling Kawaii Snake Head inside snake.from!
  const headPt = curve.head || pts[0];
  const neckTan = tangents[2] || tangents[0];
  // Gently tilt head toward curve direction, always clamped upright so face stays cute & friendly!
  const tiltDeg = clamp(neckTan.x * 22, -22, 22);

  const headG = createSvgEl('g', {
    transform: `translate(${headPt.x.toFixed(1)}, ${headPt.y.toFixed(1)}) rotate(${tiltDeg.toFixed(1)})`,
  });

  // Tiny playful forked pink tongue sticking happily from chin
  headG.append(
    createSvgEl('path', {
      d: 'M 0 14 L 0 23 M 0 22 L -3.5 26 M 0 22 L 3.5 26',
      fill: 'none',
      stroke: '#FF759F',
      'stroke-width': 2.6,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );

  // Chubby mochi head oval
  headG.append(
    createSvgEl('ellipse', {
      cx: 0, cy: 0, rx: 22.5, ry: 18.5,
      fill: sc.fill,
      stroke: outline,
      'stroke-width': 3.6,
    }),
    // Soft plush forehead gleam
    createSvgEl('ellipse', {
      cx: -6, cy: -9.5, rx: 7.5, ry: 3.4,
      transform: 'rotate(-16 -6 -9.5)',
      fill: '#FFFFFF',
      opacity: '0.38',
    }),
    // Cute pastel forehead spot
    createSvgEl('circle', {
      cx: 0, cy: -10.5, r: 3.2,
      fill: sc.belly,
      opacity: '0.92',
    }),
  );

  // Rosy kawaii blush cheeks
  headG.append(
    createSvgEl('ellipse', {
      cx: -13.5, cy: 3.8, rx: 4.8, ry: 2.8,
      fill: sc.cheek || '#FF9BB2',
      opacity: '0.84',
    }),
    createSvgEl('ellipse', {
      cx: 13.5, cy: 3.8, rx: 4.8, ry: 2.8,
      fill: sc.cheek || '#FF9BB2',
      opacity: '0.84',
    }),
  );

  // Expressive sparkling dot eyes
  headG.append(
    createSvgEl('circle', { cx: -8.6, cy: -2.2, r: 3.8, fill: '#4A2D26' }),
    createSvgEl('circle', { cx: -9.8, cy: -3.5, r: 1.4, fill: '#FFFFFF' }),
    createSvgEl('circle', { cx: 8.6, cy: -2.2, r: 3.8, fill: '#4A2D26' }),
    createSvgEl('circle', { cx: 7.4, cy: -3.5, r: 1.4, fill: '#FFFFFF' }),
  );

  // Sweet tiny kawaii smile
  headG.appendChild(
    createSvgEl('path', {
      d: 'M -4.8 3.6 Q 0 8.6 4.8 3.6',
      fill: 'none',
      stroke: '#4A2D26',
      'stroke-width': 2.4,
      'stroke-linecap': 'round',
    }),
  );

  g.appendChild(headG);
  return g;
}

function renderBoardSvg() {
  const { colors } = KAWAII_BENGAL;
  const svg = dom.boardSvg;
  svg.innerHTML = '';
  app.ladderGroups.clear();
  app.snakeGroups.clear();
  app.tileRects.clear();

  // <defs>: warm kawaii drop shadow & special square gradients
  const defs = createSvgEl('defs');

  const shadowFilter = createSvgEl('filter', {
    id: 'kawaii-shadow',
    x: '-18%', y: '-18%', width: '136%', height: '136%',
  });
  shadowFilter.appendChild(
    createSvgEl('feDropShadow', {
      dx: 0, dy: 3.2, stdDeviation: 2.4,
      'flood-color': '#6B4539',
      'flood-opacity': '0.22',
    }),
  );
  defs.appendChild(shadowFilter);

  const sq100Grad = createSvgEl('radialGradient', { id: 'sq100-grad', cx: '50%', cy: '45%', r: '65%' });
  sq100Grad.append(
    createSvgEl('stop', { offset: '0%', 'stop-color': '#FFFDF0' }),
    createSvgEl('stop', { offset: '100%', 'stop-color': '#FFE694' }),
  );
  defs.appendChild(sq100Grad);

  const sq1Grad = createSvgEl('radialGradient', { id: 'sq1-grad', cx: '50%', cy: '50%', r: '65%' });
  sq1Grad.append(
    createSvgEl('stop', { offset: '0%', 'stop-color': '#FFF9FB' }),
    createSvgEl('stop', { offset: '100%', 'stop-color': '#FFE4EE' }),
  );
  defs.appendChild(sq1Grad);

  // Clip tile backgrounds cleanly to board.webp's rounded inner cocoa frame
  const clipR = KAWAII_BENGAL.boardClipRadius || 52;
  const tilesClip = createSvgEl('clipPath', { id: 'board-tiles-clip' });
  tilesClip.appendChild(
    createSvgEl('rect', {
      x: 0,
      y: 0,
      width: 1000,
      height: 1000,
      rx: clipR,
      ry: clipR,
    }),
  );
  defs.appendChild(tilesClip);

  svg.appendChild(defs);

  // Layer 1: 100 Warm Pastel Bengali Tiles in exact boustrophedon order
  const tileFillsLayer = createSvgEl('g', {
    id: 'layer-tile-fills',
    'clip-path': 'url(#board-tiles-clip)',
  });
  const tileDetailsLayer = createSvgEl('g', { id: 'layer-tile-details' });
  const tileNumbersLayer = createSvgEl('g', { id: 'layer-tile-numbers' });
  const tilePalette = colors.tilePalette;

  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 10; col++) {
      const sq = gridToSquare(row, col);
      const x = col * 100;
      const y = row * 100;

      let fill = tilePalette[(row * 2 + col) % tilePalette.length];
      let stroke = colors.gridLine;
      let strokeWidth = 1.8;

      if (sq === 1) {
        fill = 'url(#sq1-grad)';
        stroke = 'rgba(232, 109, 136, 0.45)';
        strokeWidth = 2.4;
      } else if (sq === 100) {
        fill = 'url(#sq100-grad)';
        stroke = '#E6A82E';
        strokeWidth = 3.0;
      }

      const rect = createSvgEl('rect', {
        class: 'tile-rect',
        'data-square': sq,
        x: x + 2,
        y: y + 2,
        width: 96,
        height: 96,
        rx: 12,
        fill,
        stroke,
        'stroke-width': strokeWidth,
      });
      tileFillsLayer.appendChild(rect);
      app.tileRects.set(sq, rect);

      // Square 1: soft pink lotus blossom + subtle Bengali ১ watermark
      if (sq === 1) {
        tileDetailsLayer.appendChild(buildLotusDecoration(x + 64, y + 64, 0.95));
        const bn = createSvgEl('text', {
          x: x + 88,
          y: y + 88,
          'text-anchor': 'end',
          'font-size': 16,
          class: 'tile-bengali',
        });
        bn.textContent = toBengaliDigits(1);
        tileDetailsLayer.appendChild(bn);
      }

      // Square 100: golden crown/lotus celebration badge + subtle Bengali ১০০ watermark
      if (sq === 100) {
        tileDetailsLayer.appendChild(buildCrownDecoration(x + 58, y + 60));
        const bn = createSvgEl('text', {
          x: x + 90,
          y: y + 90,
          'text-anchor': 'end',
          'font-size': 15,
          class: 'tile-bengali',
        });
        bn.textContent = toBengaliDigits(100);
        tileDetailsLayer.appendChild(bn);
      }

      // Whisper-quiet upward turn chevron tucked cleanly in top-right on row ends (10->11..90->91)
      if (sq % 10 === 0 && sq < 100) {
        tileDetailsLayer.appendChild(
          createSvgEl('path', {
            d: `M ${x + 76} ${y + 18} L ${x + 82} ${y + 11} L ${x + 88} ${y + 18}`,
            fill: 'none',
            stroke: colors.outline,
            'stroke-width': 2.3,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            opacity: '0.26',
          }),
        );
      }

      // Crisp Arabic numeral tucked cleanly in the top-left corner of every tile
      // Placed above ladders & snakes with a soft cream halo so every number stays 100% legible
      const numX = sq === 100 ? x + 20 : x + 10;
      const numY = sq === 100 ? y + 32 : y + 27;
      const numText = createSvgEl('text', {
        x: numX,
        y: numY,
        'font-size': sq === 100 ? 21 : 24,
        class: sq === 1 || sq === 100 ? 'tile-num tile-num--special' : 'tile-num',
      });
      numText.textContent = String(sq);
      tileNumbersLayer.appendChild(numText);
    }
  }
  svg.appendChild(tileFillsLayer);
  svg.appendChild(tileDetailsLayer);

  // Layer 2: 7 Handcrafted Kawaii Bamboo Ladders (Moi)
  const laddersLayer = createSvgEl('g', { id: 'layer-ladders' });
  for (const ladder of LADDERS) {
    const ladderGroup = buildBambooLadderSvg(ladder);
    laddersLayer.appendChild(ladderGroup);
    app.ladderGroups.set(ladder.id, ladderGroup);
  }
  svg.appendChild(laddersLayer);

  // Layer 3: 7 Adorable Smiling Kawaii Snakes (Saap)
  const snakesLayer = createSvgEl('g', { id: 'layer-snakes' });
  SNAKES.forEach((snake, idx) => {
    const snakeGroup = buildKawaiiSnakeSvg(snake, idx);
    snakesLayer.appendChild(snakeGroup);
    app.snakeGroups.set(snake.id, snakeGroup);
  });
  svg.appendChild(snakesLayer);

  // Layer 4: Crisp top-left tile numerals (1..100) above ladder/snake edges, below player tokens
  svg.appendChild(tileNumbersLayer);
}

/* ==========================================================================
   Board Coordinate & Token Positioning Helpers
   ========================================================================== */

function getSquareTokenCoords(player, sq) {
  if (sq <= 0) {
    return START_COORDS[player];
  }
  const c = squareToCoords(sq);
  // Subtle +6 vertical tuck keeps the top-left square numeral always visible
  return { x: c.x, y: c.y + 6 };
}

function boardCoordsToViewport(x, y) {
  const rect = dom.boardPlayfield.getBoundingClientRect();
  return {
    x: rect.left + (x / 1000) * rect.width,
    y: rect.top + (y / 1000) * rect.height,
  };
}

function getDieCenterViewport() {
  const rect = dom.btnRoll.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}

function setTokenPosition(player, x, y) {
  const el = dom.tokens[player];
  el.style.setProperty('--tx', `${(x / 10).toFixed(3)}%`);
  el.style.setProperty('--ty', `${(y / 10).toFixed(3)}%`);
}

function setTokenJumpState(player, { yPx = 0, sx = 1, sy = 1, rotDeg = 0, shadowScale = 1, shadowOpacity = 0.85 } = {}) {
  const el = dom.tokens[player];
  el.style.setProperty('--hop-y', `${yPx.toFixed(2)}px`);
  el.style.setProperty('--hop-sx', sx.toFixed(3));
  el.style.setProperty('--hop-sy', sy.toFixed(3));
  el.style.setProperty('--hop-rot', `${rotDeg.toFixed(2)}deg`);
  el.style.setProperty('--shadow-scale', shadowScale.toFixed(3));
  el.style.setProperty('--shadow-opacity', shadowOpacity.toFixed(3));
}

function syncTokenLayout({ movingPlayer = 0 } = {}) {
  const p1 = app.visualPos[1];
  const p2 = app.visualPos[2];
  const shared = p1 > 0 && p1 === p2 && movingPlayer === 0;
  const gameOver = app.state && isGameOver(app.state);

  dom.startPad.classList.toggle('is-empty', p1 > 0 && p2 > 0);

  for (const player of [1, 2]) {
    const el = dom.tokens[player];
    const pos = app.visualPos[player];
    const isMoving = movingPlayer === player;

    if (!isMoving) {
      const pt = getSquareTokenCoords(player, pos);
      setTokenPosition(player, pt.x, pt.y);
      setTokenJumpState(player);
    }

    el.classList.toggle('is-at-start', pos === 0);
    el.classList.toggle('is-shared', shared);
    el.style.setProperty('--share-x', shared ? (player === 1 ? '-22%' : '22%') : '0%');
    el.classList.toggle('is-moving', isMoving);
    el.classList.toggle('is-alive', !isMoving && !gameOver);
    el.classList.toggle('is-active-turn', !gameOver && app.state && app.state.currentPlayer === player);
    el.classList.toggle('is-winner', Boolean(gameOver && app.state.winner === player));
  }
}

function clearTokenTransientClasses(player) {
  const el = dom.tokens[player];
  el.classList.remove('is-snake-oops', 'is-overshoot', 'is-land-squash', ...FIDGET_CLASSES);
}

/* ==========================================================================
   UI Rendering (Controls, Companion Medallion, Die Dock, Replay Pill)
   ========================================================================== */

function renderControls() {
  const isBot = app.opponent === 'bot';
  document.body.dataset.opponent = app.opponent;
  dom.btnModeBot.setAttribute('aria-checked', String(isBot));
  dom.btnModeHuman.setAttribute('aria-checked', String(!isBot));

  const isEmpty = !app.state || app.state.turnCount === 0;
  dom.btnRestart.classList.toggle('is-empty-board', isEmpty);
}

function renderActivePlayerAccent() {
  const state = app.state;
  const activePlayer = state ? (state.winner || state.currentPlayer) : 1;
  const spec = getPlayerSpec(activePlayer);
  const root = document.documentElement.style;

  document.body.dataset.turnPlayer = String(activePlayer);
  root.setProperty('--active-color', spec.color);
  root.setProperty('--active-soft', spec.soft);

  if (dom.activeBadgeImg.getAttribute('src') !== spec.src) {
    dom.activeBadgeImg.src = spec.src;
    dom.activeBadge.classList.remove('is-popping');
    void dom.activeBadge.offsetWidth;
    dom.activeBadge.classList.add('is-popping');
  }
}

function renderCompanionFlank() {
  const state = app.state;
  const gameOver = isGameOver(state);

  if (app.opponent === 'human') {
    dom.botMedallion.hidden = true;
    dom.p2Saucer.hidden = false;
    const isP2Turn = !gameOver && state.currentPlayer === 2;
    dom.p2Saucer.classList.toggle('is-active-turn', isP2Turn);
    dom.p2Saucer.classList.toggle('is-waiting', !isP2Turn && state.winner !== 2);
    dom.p2Saucer.classList.toggle('is-winner', state.winner === 2);
  } else {
    dom.botMedallion.hidden = false;
    dom.p2Saucer.hidden = true;

    const phase = app.botEmotionOverride
      || (!gameOver && state.currentPlayer === 2 && app.animating ? 'rolling' : 'idle');
    const emotion = app.botEmotionOverride || getBotEmotion(state, 2, phase);

    dom.botMedallion.dataset.emotion = emotion;
    dom.botMedallion.classList.toggle('is-active-turn', !gameOver && state.currentPlayer === 2);
    dom.botMedallion.classList.toggle('is-winner', state.winner === 2);
  }
}

function renderDieDock() {
  const state = app.state;
  const gameOver = isGameOver(state);

  if (gameOver) {
    dom.dieDock.hidden = true;
    renderReplayPill();
    return;
  }

  dom.btnPlayAgain.hidden = true;
  dom.dieDock.hidden = false;

  const humanTurn = isHumanTurn(state);
  const canRoll = humanTurn && !app.animating;
  const isBotTurn = app.opponent === 'bot' && state.currentPlayer === 2;

  dom.btnRoll.disabled = !canRoll;
  dom.btnRoll.classList.toggle('is-ready', canRoll);
  dom.btnRoll.classList.toggle('is-bot-turn', isBotTurn);
  dom.dieCube.dataset.value = String(app.dieValue);

  const activeSpec = getPlayerSpec(state.currentPlayer);
  dom.btnRoll.setAttribute(
    'aria-label',
    canRoll ? `Roll die for ${activeSpec.label}` : `${activeSpec.label} rolling`,
  );
}

function renderReplayPill() {
  const state = app.state;
  const winnerSpec = getPlayerSpec(state.winner || 1);

  document.documentElement.style.setProperty('--replay-accent', winnerSpec.color);
  dom.replayTokens.innerHTML = '';

  const img = document.createElement('img');
  img.className = 'replay-token-img';
  img.src = winnerSpec.src;
  img.alt = '';
  img.draggable = false;
  dom.replayTokens.appendChild(img);

  dom.btnPlayAgain.setAttribute('aria-label', `${winnerSpec.label} won — Play Again`);
  dom.btnPlayAgain.hidden = false;
}

function renderAll({ movingPlayer = 0 } = {}) {
  renderControls();
  renderActivePlayerAccent();
  renderCompanionFlank();
  renderDieDock();
  syncTokenLayout({ movingPlayer });
}

/* ==========================================================================
   Alive While Thinking — Idle Fidgets, Die Nudge & Curious Elephant Bob
   ========================================================================== */

function triggerTokenFidget() {
  if (document.hidden || app.animating || !app.state || isGameOver(app.state)) return;

  // Pick a player to fidget (alternating when possible for lively variety)
  const candidates = [1, 2];
  const player = app.lastFidgetPlayer === 1 ? 2 : app.lastFidgetPlayer === 2 ? 1 : candidates[Math.floor(Math.random() * 2)];
  app.lastFidgetPlayer = player;

  const el = dom.tokens[player];
  const spec = getPlayerSpec(player);
  const cls = `token--fidget-${spec.id}`;

  el.classList.remove(...FIDGET_CLASSES);
  void el.offsetWidth;
  el.classList.add(cls);
  el.addEventListener(
    'animationend',
    () => el.classList.remove(cls),
    { once: true },
  );
}

function scheduleIdleChoreography(gen) {
  clearIdleTimers();
  if (prefersReducedMotion() || document.hidden || app.animating || !app.state || isGameOver(app.state)) {
    return;
  }

  // Only run playful waiting fidgets when waiting on a human roll
  if (!isHumanTurn(app.state)) return;

  const scheduleNextFidget = () => {
    const delay = 2500 + Math.random() * 1900;
    app.fidgetTimer = window.setTimeout(() => {
      if (gen !== app.gameGen || document.hidden || app.animating || !isHumanTurn(app.state)) return;
      triggerTokenFidget();
      scheduleNextFidget();
    }, delay);
  };
  scheduleNextFidget();

  // Gentle die anticipation wiggle if human hasn't rolled for >4s
  const scheduleDieNudge = () => {
    const delay = 4200 + Math.random() * 2400;
    app.dieNudgeTimer = window.setTimeout(() => {
      if (gen !== app.gameGen || document.hidden || app.animating || !isHumanTurn(app.state)) return;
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

  // Curious Baby Elephant ear/head bob while waiting in 1P mode
  if (app.opponent === 'bot') {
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
   Tactile Die Roll & Token Motion Choreography
   ========================================================================== */

async function animateDieRoll(finalRoll, gen) {
  dom.btnRoll.classList.remove('is-landed', 'is-chokka', 'die-btn--nudge');
  void dom.btnRoll.offsetWidth;
  dom.btnRoll.classList.add('is-rolling');

  if (!prefersReducedMotion()) {
    // Flicker through intermediate die faces during the springy tumble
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

  const ok = await sleep(DIE_TUMBLE_MS, gen);
  if (!ok) return false;

  app.dieValue = finalRoll;
  dom.dieCube.dataset.value = String(finalRoll);
  dom.btnRoll.classList.remove('is-rolling');
  void dom.btnRoll.offsetWidth;
  dom.btnRoll.classList.add('is-landed');

  // Golden Chokka (6) ring + marigold star burst!
  if (finalRoll === 6) {
    dom.btnRoll.classList.add('is-chokka');
    const center = getDieCenterViewport();
    fx.chokkaBurst(center.x, center.y);
  }

  return true;
}

async function animateSingleHop(player, fromPt, toPt, gen) {
  const playfieldRect = dom.boardPlayfield.getBoundingClientRect();
  const arcPeakPx = Math.max(18, Math.min(44, playfieldRect.height * 0.064));
  const dirX = toPt.x === fromPt.x ? 0 : toPt.x > fromPt.x ? 1 : -1;

  const ok = await animateTween(HOP_DURATION_MS, gen, (t) => {
    const moveT = easeInOutSine(t);
    const x = fromPt.x + (toPt.x - fromPt.x) * moveT;
    const y = fromPt.y + (toPt.y - fromPt.y) * moveT;

    // Parabolic jump arc 4*t*(1-t) peaking at t = 0.5
    const parabola = 4 * t * (1 - t);
    const yPx = -arcPeakPx * parabola;

    // Playful squash-and-stretch on takeoff & airtime
    const sx = 1 - 0.08 * parabola;
    const sy = 1 + 0.10 * parabola;
    const rotDeg = dirX * 8 * Math.sin(t * Math.PI);
    const shadowScale = 1 - 0.42 * parabola;
    const shadowOpacity = 0.85 - 0.42 * parabola;

    setTokenPosition(player, x, y);
    setTokenJumpState(player, { yPx, sx, sy, rotDeg, shadowScale, shadowOpacity });
  });

  if (!ok) return false;

  // Crisp landing squash + gentle 6-particle pastel dust puff
  setTokenPosition(player, toPt.x, toPt.y);
  setTokenJumpState(player);

  const el = dom.tokens[player];
  el.classList.remove('is-land-squash');
  void el.offsetWidth;
  el.classList.add('is-land-squash');

  const spec = getPlayerSpec(player);
  const vp = boardCoordsToViewport(toPt.x, toPt.y + 18);
  fx.hopPuff(vp.x, vp.y, spec.color);

  return true;
}

async function animateLadderClimb(player, ladder, gen) {
  const curve = getLadderCurve(ladder);
  const ladderEl = app.ladderGroups.get(ladder.id);
  if (ladderEl) ladderEl.classList.add('is-triggered');

  // If Bot climbs a ladder, Baby Elephant cheers happily!
  if (app.opponent === 'bot' && player === 2) {
    app.botEmotionOverride = 'happy';
    renderCompanionFlank();
  }

  const startPt = curve.sample(0);
  const startVp = boardCoordsToViewport(startPt.x, startPt.y);
  fx.ladderSparkle(startVp.x, startVp.y);

  if (!(await sleep(LADDER_PAUSE_MS, gen))) return false;

  let firedMidSparkle = false;
  const ok = await animateTween(LADDER_CLIMB_MS, gen, (t) => {
    const easeT = easeInOutCubic(t);
    const p = curve.sample(easeT);
    const stepBob = -Math.abs(Math.sin(t * Math.PI * 5)) * 7;
    const happyTilt = Math.sin(t * Math.PI * 5) * 9;

    setTokenPosition(player, p.x, p.y + 4);
    setTokenJumpState(player, {
      yPx: stepBob,
      sx: 0.97 + 0.05 * Math.sin(t * Math.PI * 5),
      sy: 1.04 - 0.04 * Math.sin(t * Math.PI * 5),
      rotDeg: happyTilt,
      shadowScale: 0.72,
      shadowOpacity: 0.45,
    });

    if (!firedMidSparkle && t >= 0.52) {
      firedMidSparkle = true;
      const midVp = boardCoordsToViewport(p.x, p.y);
      fx.ladderSparkle(midVp.x, midVp.y);
    }
  });

  if (ladderEl) ladderEl.classList.remove('is-triggered');
  if (!ok) return false;

  const endPt = getSquareTokenCoords(player, ladder.to);
  setTokenPosition(player, endPt.x, endPt.y);
  setTokenJumpState(player);

  const endVp = boardCoordsToViewport(endPt.x, endPt.y);
  fx.ladderSparkle(endVp.x, endVp.y);

  const el = dom.tokens[player];
  el.classList.remove('is-land-squash');
  void el.offsetWidth;
  el.classList.add('is-land-squash');

  return true;
}

async function animateSnakeSlide(player, snake, gen) {
  const curve = getSnakeCurve(snake);
  const snakeEl = app.snakeGroups.get(snake.id);
  const snakeColor = KAWAII_BENGAL.colors.snakeColors[(snake.colorIndex ?? 0) % KAWAII_BENGAL.colors.snakeColors.length];

  if (snakeEl) snakeEl.classList.add('is-triggered');

  // If Bot hits a snake, Baby Elephant gets cute dizzy oops emotion!
  if (app.opponent === 'bot' && player === 2) {
    app.botEmotionOverride = 'oops';
    renderCompanionFlank();
  }

  // Cute brief startled wiggle at snake head + boing puff
  const el = dom.tokens[player];
  el.classList.remove('is-snake-oops');
  void el.offsetWidth;
  el.classList.add('is-snake-oops');

  const headPt = curve.sample(0);
  const headVp = boardCoordsToViewport(headPt.x, headPt.y);
  fx.snakeBoing(headVp.x, headVp.y, snakeColor.fill);

  if (!(await sleep(SNAKE_STARTLE_MS, gen))) return false;
  el.classList.remove('is-snake-oops');

  // Smooth playful glide along the snake's exact S-curve sample(t)
  const ok = await animateTween(SNAKE_SLIDE_MS, gen, (t) => {
    const easeT = easeInOutSine(t);
    const p = curve.sample(easeT);
    const swayRot = Math.sin(t * Math.PI * 3.5) * 14;
    const wiggleLift = -4 * Math.sin(t * Math.PI);

    setTokenPosition(player, p.x, p.y + 4);
    setTokenJumpState(player, {
      yPx: wiggleLift,
      sx: 1.03,
      sy: 0.96,
      rotDeg: swayRot,
      shadowScale: 0.78,
      shadowOpacity: 0.52,
    });
  });

  if (snakeEl) snakeEl.classList.remove('is-triggered');
  if (!ok) return false;

  const tailPt = getSquareTokenCoords(player, snake.to);
  setTokenPosition(player, tailPt.x, tailPt.y);
  setTokenJumpState(player);

  const tailVp = boardCoordsToViewport(tailPt.x, tailPt.y);
  fx.snakeBoing(tailVp.x, tailVp.y, snakeColor.fill);

  el.classList.remove('is-land-squash');
  void el.offsetWidth;
  el.classList.add('is-land-squash');

  return true;
}

/* ==========================================================================
   Turn Execution Loop (Human & Bot)
   ========================================================================== */

async function executeTurn(gen) {
  if (gen !== app.gameGen || app.animating || !app.state || isGameOver(app.state)) return;

  clearIdleTimers();
  app.animating = true;
  app.botEmotionOverride = null;

  const actingPlayer = app.state.currentPlayer;
  const roll = rollDie();
  const { state: nextState, meta } = applyRoll(app.state, roll);
  if (meta.illegal) {
    app.animating = false;
    return;
  }

  // Lock UI & show rolling state
  if (app.opponent === 'bot' && actingPlayer === 2) {
    app.botEmotionOverride = 'rolling';
  }
  renderControls();
  renderCompanionFlank();
  renderDieDock();

  // 1. Tactile Die Tumble
  if (!(await animateDieRoll(roll, gen))) return;

  // Extra joyous sparkle beat on Chokka (6)
  if (meta.isChokka) {
    if (!(await sleep(160, gen))) return;
  }

  // Commit state logically so Restart dims cleanly and turnCount updates
  app.state = nextState;
  renderControls();

  // 2. Step-by-step Parabolic Hopping (or cute overshoot boing-nope)
  if (meta.overshot) {
    const el = dom.tokens[actingPlayer];
    el.classList.remove('is-overshoot');
    void el.offsetWidth;
    el.classList.add('is-overshoot');
    announce(`${getPlayerSpec(actingPlayer).label} rolled ${roll} and stays on ${meta.from}.`);
    if (!(await sleep(OVERSHOOT_HOLD_MS, gen))) return;
    el.classList.remove('is-overshoot');
  } else {
    // Move step-by-step along hopPath so Ellie can count 1, 2, 3, 4...
    syncTokenLayout({ movingPlayer: actingPlayer });
    if (meta.from === 0) {
      dom.tokens[actingPlayer].classList.remove('is-at-start');
      const otherPos = app.visualPos[actingPlayer === 1 ? 2 : 1];
      if (otherPos > 0) {
        dom.startPad.classList.add('is-empty');
      }
    }
    let prevPt = getSquareTokenCoords(actingPlayer, meta.from);

    for (let i = 0; i < meta.hopPath.length; i++) {
      const targetSq = meta.hopPath[i];
      const nextPt = getSquareTokenCoords(actingPlayer, targetSq);

      if (!(await animateSingleHop(actingPlayer, prevPt, nextPt, gen))) return;
      app.visualPos[actingPlayer] = targetSq;
      dom.startPad.classList.toggle('is-empty', app.visualPos[1] > 0 && app.visualPos[2] > 0);
      prevPt = nextPt;

      if (i < meta.hopPath.length - 1) {
        if (!(await sleep(HOP_PAUSE_MS, gen))) return;
      }
    }

    // 3. Ladder Climb or Smiling Snake Slide
    if (meta.jump) {
      if (meta.jump.type === 'ladder') {
        const ladder = LADDERS.find((l) => l.id === meta.jump.id) || meta.jump;
        if (!(await animateLadderClimb(actingPlayer, ladder, gen))) return;
        app.visualPos[actingPlayer] = meta.to;
      } else if (meta.jump.type === 'snake') {
        const snake = SNAKES.find((s) => s.id === meta.jump.id) || meta.jump;
        if (!(await animateSnakeSlide(actingPlayer, snake, gen))) return;
        app.visualPos[actingPlayer] = meta.to;
      }
    }

    announce(`${getPlayerSpec(actingPlayer).label} rolled ${roll} and moved to ${meta.to}.`);
  }

  // Clear temporary rolling/climb/snake emotion after brief expressive beat
  if (app.botEmotionOverride === 'happy' || app.botEmotionOverride === 'oops') {
    await sleep(320, gen);
    if (gen !== app.gameGen) return;
  } else if (meta.bonusTurn && !isGameOver(app.state)) {
    await sleep(CHOKKA_HOLD_MS, gen);
    if (gen !== app.gameGen) return;
  }

  app.botEmotionOverride = null;
  app.animating = false;
  dom.btnRoll.classList.remove('is-chokka', 'is-landed');

  // 4. Victory Celebration on Reaching 100!
  if (isGameOver(app.state)) {
    renderAll();
    const pair = getActivePair();
    const winnerSpec = getPlayerSpec(app.state.winner);
    fx.launchCelebration({
      colors: [winnerSpec.color, pair.p1.color, pair.p2.color, '#FFB72B', '#FF8FB8'],
      count: 36,
    });
    announce(`${winnerSpec.label} reached 100 and won!`);
    return;
  }

  // 5. Render next turn & either auto-roll for Bot or start playful human idle choreography
  renderAll();

  if (app.opponent === 'bot' && app.state.currentPlayer === 2) {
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
    executeTurn(gen);
  }, BOT_THINK_MS);
}

/* ==========================================================================
   Lifecycle: Start / Restart / Switch Opponent
   ========================================================================== */

function startNewGame() {
  app.gameGen += 1;
  const gen = app.gameGen;

  clearIdleTimers();
  fx.clearCelebration();

  app.animating = false;
  app.botEmotionOverride = null;
  app.state = createGame(1);
  app.visualPos[1] = app.state.positions[1];
  app.visualPos[2] = app.state.positions[2];
  app.dieValue = 6;

  // Clean any in-flight animation classes on die, tokens, ladders & snakes
  dom.btnRoll.classList.remove('is-rolling', 'is-landed', 'is-chokka', 'die-btn--nudge');
  dom.botMedallion.classList.remove('bot-medallion--curious');
  clearTokenTransientClasses(1);
  clearTokenTransientClasses(2);
  for (const el of app.ladderGroups.values()) el.classList.remove('is-triggered');
  for (const el of app.snakeGroups.values()) el.classList.remove('is-triggered');

  syncActivePairTheme();
  renderAll();
  scheduleIdleChoreography(gen);
}

function setOpponent(mode) {
  const next = mode === 'human' ? 'human' : 'bot';
  if (next === app.opponent) return;
  app.opponent = next;
  writeStorage(STORAGE_OPPONENT_KEY, next);
  startNewGame();
}

/* ==========================================================================
   Event Listeners
   ========================================================================== */

function bindEvents() {
  dom.btnModeBot.addEventListener('click', () => setOpponent('bot'));
  dom.btnModeHuman.addEventListener('click', () => setOpponent('human'));
  dom.btnRestart.addEventListener('click', () => startNewGame());
  dom.btnPlayAgain.addEventListener('click', () => startNewGame());

  dom.btnRoll.addEventListener('click', () => {
    if (!app.state || isGameOver(app.state) || app.animating) return;
    if (!isHumanTurn(app.state)) return;
    executeTurn(app.gameGen);
  });

  // Keyboard support: Space or Enter rolls die on a human turn
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.key !== ' ' && e.key !== 'Enter') return;

    const target = e.target;
    const isInteractiveBtn = target instanceof HTMLElement && target.tagName === 'BUTTON';

    // Let focused buttons handle their own native click without double-firing
    if (isInteractiveBtn) return;

    if (!app.state || app.animating) return;
    if (isGameOver(app.state)) {
      e.preventDefault();
      startNewGame();
      return;
    }
    if (isHumanTurn(app.state)) {
      e.preventDefault();
      executeTurn(app.gameGen);
    }
  });

  // Poppable victory bubbles, lotus petals, marigold blossoms & stars!
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!app.state || !isGameOver(app.state)) return;
      const target = e.target;
      if (target instanceof Element && target.closest('button')) return;
      fx.handlePointer(e.clientX, e.clientY);
    },
    { passive: true },
  );

  // Pause idle CSS & JS animations cleanly when tab/app is backgrounded
  document.addEventListener('visibilitychange', () => {
    const hidden = document.hidden;
    document.body.classList.toggle('is-page-hidden', hidden);
    if (hidden) {
      clearIdleTimers();
    } else if (!app.animating && app.state && !isGameOver(app.state)) {
      if (app.opponent === 'bot' && app.state.currentPlayer === 2) {
        scheduleBotTurn(app.gameGen);
      } else {
        scheduleIdleChoreography(app.gameGen);
      }
    }
  });

  // Keep canvas FX sharp across viewport / orientation resizes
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
  bindEvents();
  startNewGame();
  registerServiceWorker();
}

init();
