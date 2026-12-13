/**
 * 100% Silent High-DPI Bengali Kawaii Canvas FX Engine for Ellie's Saap Ludo.
 *
 * Renders lightweight tactile visual delight on a full-viewport 2D canvas:
 *  - hopPuff: tiny gentle 6-particle pastel dust/sparkle puff per step landing
 *  - chokkaBurst: joyful golden marigold & 4-point star ring burst on rolling 6
 *  - ladderSparkle: rising shower of golden marigold petals & warm twinkling stars
 *  - snakeBoing: playful cartoon swirl & glossy droplet puff (never scary!)
 *  - launchCelebration: poppable iridescent bubbles, pastel pink lotus petals,
 *    golden marigold blossoms, and twinkling kawaii stars drifting upward
 *  - handlePointer: generous >= 38px kid-friendly hit radius with sparkle ripple
 *
 * Pure ES module, zero external dependencies, DPR capped at 2, auto-pauses RAF
 * when idle or when document.hidden, and safe no-op if canvas/DOM is absent.
 */

const MAX_PARTICLES = 240;
const MIN_POP_HIT_RADIUS = 38;

const BENGALI_KAWAII_PALETTE = [
  '#FFB72B', // golden marigold (genda)
  '#FF8FB8', // pastel pink lotus (poddo)
  '#FF9E3B', // warm marigold tangerine
  '#6ED0F6', // baby elephant sky-blue
  '#B39DF0', // bengal owl lavender
  '#FFE27A', // buttercream gold
];

const MARIGOLD_COLORS = ['#FFB72B', '#FF9E3B', '#FFD54F', '#FFA726'];
const LOTUS_COLORS = ['#FF8FB8', '#FFA8C8', '#F675A8', '#FFBBD4'];

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function easeOutCubic(t) {
  const inv = 1 - clamp(t, 0, 1);
  return 1 - inv * inv * inv;
}

function easeOutQuad(t) {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) * (1 - c);
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = clamp(t, 0, 1) - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
}

function resolveColorArg(colorArg, fallback) {
  if (typeof colorArg === 'string' && colorArg.trim()) {
    return colorArg.trim();
  }
  if (colorArg && typeof colorArg === 'object' && typeof colorArg.color === 'string' && colorArg.color.trim()) {
    return colorArg.color.trim();
  }
  return fallback;
}

function parseColor(colorStr) {
  if (typeof colorStr !== 'string') {
    return { r: 255, g: 183, b: 43 };
  }
  const s = colorStr.trim();

  if (s[0] === '#') {
    const hex = s.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16) || 0,
        g: parseInt(hex[1] + hex[1], 16) || 0,
        b: parseInt(hex[2] + hex[2], 16) || 0,
      };
    }
    if (hex.length === 6 || hex.length === 8) {
      return {
        r: parseInt(hex.slice(0, 2), 16) || 0,
        g: parseInt(hex.slice(2, 4), 16) || 0,
        b: parseInt(hex.slice(4, 6), 16) || 0,
      };
    }
  }

  const rgbMatch = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgbMatch) {
    return {
      r: clamp(Math.round(Number(rgbMatch[1])), 0, 255),
      g: clamp(Math.round(Number(rgbMatch[2])), 0, 255),
      b: clamp(Math.round(Number(rgbMatch[3])), 0, 255),
    };
  }

  return { r: 255, g: 183, b: 43 };
}

function rgbaString(rgb, alpha) {
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function lightenRgb(rgb, amount = 0.5) {
  return {
    r: Math.round(rgb.r + (255 - rgb.r) * amount),
    g: Math.round(rgb.g + (255 - rgb.g) * amount),
    b: Math.round(rgb.b + (255 - rgb.b) * amount),
  };
}

function drawEllipsePath(ctx, x, y, rx, ry, rotation = 0) {
  if (typeof ctx.ellipse === 'function') {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(rx, ry);
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.restore();
}

export class FXEngine {
  /**
   * @param {HTMLCanvasElement|null} canvasElement
   */
  constructor(canvasElement) {
    this._canvas = canvasElement || null;
    this._ctx = null;
    this._width = 0;
    this._height = 0;
    this._dpr = 1;
    this._offsetX = 0;
    this._offsetY = 0;

    this._particles = [];
    this._celebrations = [];

    this._rafId = null;
    this._lastTime = 0;
    this._destroyed = false;

    this._onResize = () => this.resize();
    this._onVisibilityChange = () => this._handleVisibilityChange();

    if (this._canvas && typeof this._canvas.getContext === 'function') {
      try {
        this._ctx = this._canvas.getContext('2d');
      } catch {
        this._ctx = null;
      }
    }

    if (this._ctx) {
      this.resize();
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('resize', this._onResize, { passive: true });
        if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
          window.visualViewport.addEventListener('resize', this._onResize, {
            passive: true,
          });
        }
      }
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', this._onVisibilityChange);
      }
    }
  }

  /**
   * Syncs canvas backing store to CSS viewport size x min(devicePixelRatio, 2).
   */
  resize() {
    if (this._destroyed || !this._canvas || !this._ctx) return;

    const rawDpr =
      typeof window !== 'undefined' ? Number(window.devicePixelRatio) : 1;
    const dpr = clamp(Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1, 1, 2);

    let cssWidth = 0;
    let cssHeight = 0;
    let offsetX = 0;
    let offsetY = 0;

    if (typeof this._canvas.getBoundingClientRect === 'function') {
      const rect = this._canvas.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        cssWidth = rect.width;
        cssHeight = rect.height;
        offsetX = Number.isFinite(rect.left) ? rect.left : 0;
        offsetY = Number.isFinite(rect.top) ? rect.top : 0;
      }
    }

    if ((!cssWidth || !cssHeight) && typeof window !== 'undefined') {
      cssWidth = window.innerWidth || 0;
      cssHeight = window.innerHeight || 0;
      offsetX = 0;
      offsetY = 0;
    }

    if (!cssWidth || !cssHeight) return;

    this._dpr = dpr;
    this._width = cssWidth;
    this._height = cssHeight;
    this._offsetX = offsetX;
    this._offsetY = offsetY;

    const backingW = Math.max(1, Math.round(cssWidth * dpr));
    const backingH = Math.max(1, Math.round(cssHeight * dpr));

    if (this._canvas.width !== backingW || this._canvas.height !== backingH) {
      this._canvas.width = backingW;
      this._canvas.height = backingH;
    }

    if (typeof this._ctx.setTransform === 'function') {
      this._ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    if (!this._rafId && this._hasActiveMotion()) {
      this._render();
    }
  }

  /**
   * Tiny gentle 6-particle pastel dust & sparkle puff when a token lands on a
   * square during step-by-step hopping — crisp, lightweight, never messy.
   * @param {number} x Viewport X in CSS pixels.
   * @param {number} y Viewport Y in CSS pixels.
   * @param {string} [color] Active player accent hex/rgb color.
   */
  hopPuff(x, y, color) {
    if (this._destroyed || !this._ctx) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this._ensureSized();

    const cx = x - this._offsetX;
    const cy = y - this._offsetY;
    const mainColor = resolveColorArg(color, '#FFB72B');
    const pastelTint = rgbaString(lightenRgb(parseColor(mainColor), 0.52), 1);

    // 4 tiny airy pastel dust puffs fanning softly sideways & upward from landing spot
    const puffAngles = [-Math.PI * 0.88, -Math.PI * 0.64, -Math.PI * 0.36, -Math.PI * 0.12];
    for (let i = 0; i < 4; i++) {
      const angle = puffAngles[i] + rand(-0.14, 0.14);
      const speed = rand(24, 52);
      this._pushParticle({
        kind: 'dust',
        x: cx + Math.cos(angle) * 4,
        y: cy + 3 + Math.sin(angle) * 2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(4, 14),
        drag: 0.88,
        gravity: 22,
        size: rand(3.2, 5.2),
        color: i % 2 === 0 ? pastelTint : '#FFF9EF',
        age: 0,
        life: rand(0.26, 0.36),
        alpha: 0.78,
      });
    }

    // 2 crisp tiny 4-point kawaii sparkles for tactile landing feedback
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      this._pushParticle({
        kind: 'star',
        x: cx + side * rand(4, 8),
        y: cy - rand(1, 5),
        vx: side * rand(24, 48),
        vy: -rand(26, 54),
        drag: 0.90,
        gravity: 34,
        size: rand(3.2, 4.8),
        rotation: rand(0, Math.PI),
        rotSpeed: side * rand(2.5, 4.5),
        twinklePhase: rand(0, Math.PI * 2),
        color: i === 0 ? mainColor : '#FFE27A',
        age: 0,
        life: rand(0.25, 0.35),
        alpha: 0.90,
      });
    }

    this._ensureLoop();
  }

  /**
   * Joyful golden marigold & 4-point star ring burst around the die when
   * someone rolls a 6 (Chokka)!
   * @param {number} x Viewport X in CSS pixels (center of die).
   * @param {number} y Viewport Y in CSS pixels (center of die).
   */
  chokkaBurst(x, y) {
    if (this._destroyed || !this._ctx) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this._ensureSized();

    const cx = x - this._offsetX;
    const cy = y - this._offsetY;

    // Warm sunlit golden flash behind the die
    this._pushParticle({
      kind: 'flash',
      x: cx,
      y: cy,
      radius: 44,
      color: '#FFD54F',
      age: 0,
      life: 0.24,
      alpha: 0.82,
    });

    // Dual celebratory golden & cream Chokka shockwave rings
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 22,
      maxRadius: 82,
      lineWidth: 4.0,
      color: '#FFB72B',
      age: 0,
      life: 0.44,
      alpha: 0.88,
    });
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 16,
      maxRadius: 62,
      lineWidth: 2.6,
      color: '#FFF9E6',
      age: 0,
      life: 0.34,
      alpha: 0.90,
    });

    // 6 golden sunburst rays celebrating a 6
    const rayOffset = rand(0, Math.PI / 3);
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI * 2 * i) / 6 + rayOffset;
      this._pushParticle({
        kind: 'ray',
        x: cx,
        y: cy,
        angle,
        innerStart: 28,
        innerEnd: 66,
        length: 15,
        lineWidth: 3.0,
        color: i % 2 === 0 ? '#FFD966' : '#FF9E3B',
        age: 0,
        life: 0.30,
        alpha: 0.92,
      });
    }

    // Ring of 6 cheerful golden marigold blossoms (genda phool)
    const marigoldCount = 6;
    for (let i = 0; i < marigoldCount; i++) {
      const angle = (Math.PI * 2 * i) / marigoldCount + rand(-0.18, 0.18);
      const speed = rand(82, 134);
      this._pushParticle({
        kind: 'marigold',
        x: cx + Math.cos(angle) * 18,
        y: cy + Math.sin(angle) * 18,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(14, 34),
        drag: 0.91,
        gravity: 54,
        size: rand(7.6, 10.8),
        rotation: rand(0, Math.PI * 2),
        rotSpeed: rand(-3.0, 3.0),
        color: MARIGOLD_COLORS[i % MARIGOLD_COLORS.length],
        secondaryColor: '#FFE57F',
        age: 0,
        life: rand(0.62, 0.88),
        alpha: 0.98,
      });
    }

    // Ring of 8 twinkling 4-point kawaii stars interleaved around the die
    const starCount = 8;
    for (let i = 0; i < starCount; i++) {
      const angle = (Math.PI * 2 * (i + 0.5)) / starCount + rand(-0.2, 0.2);
      const speed = rand(94, 162);
      this._pushParticle({
        kind: 'star',
        x: cx + Math.cos(angle) * 14,
        y: cy + Math.sin(angle) * 14,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(16, 36),
        drag: 0.90,
        gravity: 46,
        size: rand(6.0, 10.6),
        rotation: rand(0, Math.PI),
        rotSpeed: rand(-4.4, 4.4),
        twinklePhase: rand(0, Math.PI * 2),
        color: i % 3 === 0 ? '#FFFFFF' : i % 2 === 0 ? '#FFE27A' : '#FF9E3B',
        age: 0,
        life: rand(0.50, 0.78),
        alpha: 0.98,
      });
    }

    // 4 soft golden shimmer sparkles
    for (let i = 0; i < 4; i++) {
      const angle = rand(0, Math.PI * 2);
      const speed = rand(52, 118);
      this._pushParticle({
        kind: 'sparkle',
        x: cx + Math.cos(angle) * 12,
        y: cy + Math.sin(angle) * 12,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(10, 26),
        drag: 0.92,
        gravity: 28,
        size: rand(2.5, 4.4),
        twinklePhase: rand(0, Math.PI * 2),
        color: i % 2 === 0 ? '#FFFDF6' : '#FFD54F',
        age: 0,
        life: rand(0.45, 0.72),
        alpha: 0.94,
      });
    }

    this._ensureLoop();
  }

  /**
   * Rising shower of golden marigold petals & warm twinkling stars when
   * climbing a bamboo ladder!
   * @param {number} x Viewport X in CSS pixels.
   * @param {number} y Viewport Y in CSS pixels.
   */
  ladderSparkle(x, y) {
    if (this._destroyed || !this._ctx) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this._ensureSized();

    const cx = x - this._offsetX;
    const cy = y - this._offsetY;

    // Gentle sunlit golden bloom ring at climb point
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 10,
      maxRadius: 46,
      lineWidth: 2.8,
      color: '#FFD54F',
      age: 0,
      life: 0.36,
      alpha: 0.72,
    });

    // 10 buoyant golden marigold petals rising & fluttering smoothly upward
    for (let i = 0; i < 10; i++) {
      const spreadX = rand(-28, 28);
      const spreadY = rand(-10, 14);
      this._pushParticle({
        kind: 'marigoldPetal',
        x: cx + spreadX,
        y: cy + spreadY,
        vx: rand(-34, 34),
        vy: -rand(78, 152),
        drag: 0.94,
        gravity: -24, // buoyant lift
        swayPhase: rand(0, Math.PI * 2),
        swaySpeed: rand(4.5, 7.2),
        swayAmp: rand(22, 42),
        size: rand(6.0, 9.8),
        rotation: rand(-0.6, 0.6),
        rotSpeed: rand(-3.2, 3.2),
        color: MARIGOLD_COLORS[i % MARIGOLD_COLORS.length],
        age: 0,
        life: rand(0.68, 1.04),
        alpha: 0.96,
      });
    }

    // 10 warm twinkling 4-point stars drifting upward along the climb
    for (let i = 0; i < 10; i++) {
      this._pushParticle({
        kind: 'star',
        x: cx + rand(-26, 26),
        y: cy + rand(-12, 12),
        vx: rand(-42, 42),
        vy: -rand(86, 174),
        drag: 0.93,
        gravity: -18,
        size: rand(4.8, 9.2),
        rotation: rand(0, Math.PI),
        rotSpeed: rand(-3.6, 3.6),
        twinklePhase: rand(0, Math.PI * 2),
        color: i % 3 === 0 ? '#FFFDF6' : i % 2 === 0 ? '#FFE57F' : '#FFB72B',
        age: 0,
        life: rand(0.56, 0.92),
        alpha: 0.96,
      });
    }

    // 4 tiny rising warm sparkles
    for (let i = 0; i < 4; i++) {
      this._pushParticle({
        kind: 'sparkle',
        x: cx + rand(-20, 20),
        y: cy + rand(-8, 10),
        vx: rand(-24, 24),
        vy: -rand(60, 128),
        drag: 0.94,
        gravity: -14,
        size: rand(2.4, 4.2),
        twinklePhase: rand(0, Math.PI * 2),
        color: i % 2 === 0 ? '#FFF9E6' : '#FFD54F',
        age: 0,
        life: rand(0.48, 0.78),
        alpha: 0.90,
      });
    }

    this._ensureLoop();
  }

  /**
   * Playful cute cartoon swirl & glossy droplet puff (never scary!) when
   * sliding down a smiling kawaii snake.
   * @param {number} x Viewport X in CSS pixels.
   * @param {number} y Viewport Y in CSS pixels.
   * @param {string} [color] Snake or player pastel accent color.
   */
  snakeBoing(x, y, color) {
    if (this._destroyed || !this._ctx) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this._ensureSized();

    const cx = x - this._offsetX;
    const cy = y - this._offsetY;
    const baseColor = resolveColorArg(color, '#6AD4B5');
    const softTint = rgbaString(lightenRgb(parseColor(baseColor), 0.45), 1);

    // Bouncy pastel "boing" ring
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 10,
      maxRadius: 48,
      lineWidth: 3.2,
      color: baseColor,
      age: 0,
      life: 0.34,
      alpha: 0.76,
    });

    // 2 playful spinning kawaii cartoon swirls popping off left & right
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      this._pushParticle({
        kind: 'swirl',
        x: cx + side * 10,
        y: cy - 6,
        vx: side * rand(46, 74),
        vy: -rand(48, 76),
        drag: 0.91,
        gravity: 72,
        size: rand(10.5, 13.5),
        rotation: rand(0, Math.PI * 2),
        rotSpeed: side * rand(4.5, 6.8),
        color: i === 0 ? baseColor : '#FF9BC2',
        age: 0,
        life: rand(0.56, 0.74),
        alpha: 0.94,
      });
    }

    // 7 cute glossy cartoon boing droplets arcing playfully outward
    const dropPalette = [baseColor, '#7ED8F8', softTint, '#FFB3D1', '#C8B6FF'];
    for (let i = 0; i < 7; i++) {
      const spread = -Math.PI * 0.85 + (Math.PI * 0.7 * i) / 6 + rand(-0.12, 0.12);
      const speed = rand(72, 134);
      this._pushParticle({
        kind: 'droplet',
        x: cx + Math.cos(spread) * 6,
        y: cy + Math.sin(spread) * 6,
        vx: Math.cos(spread) * speed,
        vy: Math.sin(spread) * speed - rand(12, 32),
        drag: 0.95,
        gravity: 210,
        size: rand(4.6, 7.2),
        color: dropPalette[i % dropPalette.length],
        age: 0,
        life: rand(0.46, 0.70),
        alpha: 0.95,
      });
    }

    // 4 tiny playful sparkles so snake slides feel giggly & lighthearted
    for (let i = 0; i < 4; i++) {
      const angle = rand(0, Math.PI * 2);
      const speed = rand(40, 92);
      this._pushParticle({
        kind: 'star',
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(10, 26),
        drag: 0.91,
        gravity: 48,
        size: rand(4.0, 6.8),
        rotation: rand(0, Math.PI),
        rotSpeed: rand(-4.0, 4.0),
        twinklePhase: rand(0, Math.PI * 2),
        color: i % 2 === 0 ? '#FFFDF6' : softTint,
        age: 0,
        life: rand(0.40, 0.64),
        alpha: 0.92,
      });
    }

    this._ensureLoop();
  }

  /**
   * Joyful Bengali kawaii victory celebration on reaching 100:
   * floating poppable iridescent bubbles, pastel pink lotus petals, golden
   * marigold blossoms, and twinkling kawaii stars drifting upward!
   * @param {{ colors?: string[], count?: number }} [options]
   */
  launchCelebration({ colors, count = 32 } = {}) {
    if (this._destroyed || !this._ctx) return;
    this._ensureSized();

    const w = this._width || 400;
    const h = this._height || 700;
    const userColors =
      Array.isArray(colors) && colors.length > 0 ? colors : BENGALI_KAWAII_PALETTE;
    const total = clamp(Math.round(count || 32), 8, 60);

    this._celebrations = [];

    // Pattern distributes ~38% bubbles, ~24% pink lotus petals, ~20% golden marigolds, ~18% twinkling stars
    const kindPattern = [
      'bubble',
      'lotusPetal',
      'marigold',
      'bubble',
      'star',
      'lotusPetal',
      'bubble',
      'marigold',
      'bubble',
      'star',
      'lotusPetal',
      'bubble',
    ];

    const initialWaveCount = Math.min(12, Math.max(6, Math.floor(total * 0.35)));
    const trailingCount = Math.max(1, total - initialWaveCount);
    const phi = 0.61803398875;

    for (let i = 0; i < total; i++) {
      const isInitial = i < initialWaveCount;
      const lane = isInitial
        ? (i + 0.5) / initialWaveCount
        : (i - initialWaveCount + 0.5) / trailingCount;
      const jitter = Math.min(w * 0.035, (w * 0.88) / (isInitial ? initialWaveCount : trailingCount) * 0.35);
      const baseX = clamp(
        w * (0.06 + lane * 0.88) + rand(-jitter, jitter),
        34,
        Math.max(34, w - 34)
      );

      // First wave spawns evenly across the full viewport width & staggered heights
      // for instant popping joy; trailing wave also spans full width smoothly.
      const startY = isInitial
        ? h * (0.48 + ((i * phi) % 1) * 0.46) + rand(-h * 0.03, h * 0.03)
        : h + 16 + (((i - initialWaveCount) * phi) % 1) * 340 + rand(-14, 14);

      const kind = kindPattern[i % kindPattern.length];
      let radius;
      let primaryColor;
      let secondaryColor;

      if (kind === 'bubble') {
        radius = rand(23, 33);
        primaryColor = userColors[i % userColors.length];
        secondaryColor = userColors[(i + 2) % userColors.length];
      } else if (kind === 'lotusPetal') {
        radius = rand(21, 28);
        primaryColor = LOTUS_COLORS[i % LOTUS_COLORS.length];
        secondaryColor = '#FFF2F7';
      } else if (kind === 'marigold') {
        radius = rand(20, 27);
        primaryColor = MARIGOLD_COLORS[i % MARIGOLD_COLORS.length];
        secondaryColor = '#FFE57F';
      } else {
        radius = rand(20, 27);
        primaryColor = i % 2 === 0 ? '#FFE27A' : userColors[i % userColors.length];
        secondaryColor = '#FFFDF6';
      }

      this._celebrations.push({
        kind,
        x: baseX,
        y: startY,
        baseX,
        vy: -rand(42, 78),
        swayAmp: kind === 'lotusPetal' ? rand(18, 34) : rand(12, 26),
        swaySpeed: rand(1.1, 2.3),
        swayPhase: rand(0, Math.PI * 2),
        wobblePhase: rand(0, Math.PI * 2),
        wobbleSpeed: rand(2.2, 3.8),
        twinklePhase: rand(0, Math.PI * 2),
        radius,
        hitRadius: Math.max(radius + 14, MIN_POP_HIT_RADIUS),
        rotation: rand(-0.35, 0.35),
        rotSpeed:
          kind === 'bubble'
            ? rand(-0.2, 0.2)
            : kind === 'lotusPetal'
              ? rand(-0.7, 0.7)
              : rand(-1.1, 1.1),
        color: primaryColor,
        secondaryColor,
        hue: (i * 43 + rand(-12, 12) + 360) % 360,
        age: 0,
        fadeIn: rand(0.24, 0.40),
      });
    }

    this._ensureLoop();
  }

  /**
   * Checks whether a pointer tap at viewport (x, y) hits a floating victory
   * bubble, lotus petal, marigold blossom, or kawaii star (>= 38px radius).
   * Pops it with a snappy sparkle ripple on hit.
   * @param {number} x Viewport X in CSS pixels.
   * @param {number} y Viewport Y in CSS pixels.
   * @returns {boolean} True if a celebration item was popped.
   */
  handlePointer(x, y) {
    if (this._destroyed || !this._ctx || this._celebrations.length === 0) {
      return false;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;

    const px = x - this._offsetX;
    const py = y - this._offsetY;

    let bestIndex = -1;
    let bestDistSq = Infinity;

    for (let i = this._celebrations.length - 1; i >= 0; i--) {
      const c = this._celebrations[i];
      if (this._height > 0 && c.y - c.radius > this._height + 24) continue;
      if (c.y + c.radius < -24) continue;

      const dx = px - c.x;
      const dy = py - c.y;
      const distSq = dx * dx + dy * dy;
      const hr = Math.max(c.hitRadius, MIN_POP_HIT_RADIUS);

      if (distSq <= hr * hr && distSq < bestDistSq) {
        bestDistSq = distSq;
        bestIndex = i;
      }
    }

    if (bestIndex === -1) return false;

    const popped = this._celebrations.splice(bestIndex, 1)[0];
    this._spawnPopFeedback(popped);
    this._ensureLoop();
    return true;
  }

  /**
   * Cleanly clears active floating celebration items.
   */
  clearCelebration() {
    if (this._destroyed) return;
    this._celebrations = [];
    if (!this._hasActiveMotion()) {
      this._stopLoop();
      if (this._ctx) {
        this._render();
      }
    }
  }

  /**
   * Cancels animation frame, clears canvas, and removes all event listeners.
   */
  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this._stopLoop();

    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('resize', this._onResize);
      if (window.visualViewport && typeof window.visualViewport.removeEventListener === 'function') {
        window.visualViewport.removeEventListener('resize', this._onResize);
      }
    }
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', this._onVisibilityChange);
    }

    this._particles = [];
    this._celebrations = [];

    if (this._ctx && this._width && this._height) {
      this._ctx.clearRect(0, 0, this._width, this._height);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Loop & lifecycle internals                                               */
  /* ------------------------------------------------------------------------ */

  _ensureSized() {
    if (!this._width || !this._height) {
      this.resize();
    }
  }

  _hasActiveMotion() {
    return this._particles.length > 0 || this._celebrations.length > 0;
  }

  _isHidden() {
    return typeof document !== 'undefined' && Boolean(document.hidden);
  }

  _ensureLoop() {
    if (this._destroyed || !this._ctx || this._isHidden()) return;
    if (!this._hasActiveMotion()) return;
    if (this._rafId !== null) return;

    if (typeof requestAnimationFrame === 'undefined') {
      this._render();
      return;
    }

    this._lastTime =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    this._rafId = requestAnimationFrame((ts) => this._tick(ts));
  }

  _stopLoop() {
    if (this._rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._rafId);
    }
    this._rafId = null;
  }

  _handleVisibilityChange() {
    if (this._destroyed) return;
    if (this._isHidden()) {
      this._stopLoop();
    } else if (this._hasActiveMotion()) {
      this._ensureLoop();
    }
  }

  _tick(now) {
    this._rafId = null;
    if (this._destroyed || !this._ctx || this._isHidden()) return;

    const timestamp =
      typeof now === 'number' && Number.isFinite(now)
        ? now
        : typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : Date.now();

    const dt = clamp((timestamp - this._lastTime) / 1000, 0.001, 0.05);
    this._lastTime = timestamp;

    this._update(dt);
    this._render();

    if (this._hasActiveMotion()) {
      this._rafId = requestAnimationFrame((ts) => this._tick(ts));
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Simulation updates                                                       */
  /* ------------------------------------------------------------------------ */

  _update(dt) {
    // 1. Floating poppable celebration bubbles, lotus petals, marigolds, and stars
    for (let i = this._celebrations.length - 1; i >= 0; i--) {
      const c = this._celebrations[i];
      c.age += dt;
      c.y += c.vy * dt;
      c.swayPhase += c.swaySpeed * dt;
      c.wobblePhase += c.wobbleSpeed * dt;
      c.twinklePhase += dt * 5.2;
      c.rotation += c.rotSpeed * dt;
      c.x = c.baseX + Math.sin(c.swayPhase) * c.swayAmp;

      if (c.y < -c.radius - 40) {
        this._celebrations.splice(i, 1);
      }
    }

    // 2. Burst, puff, climb, boing, and pop particles
    const dragStep = dt * 60;
    for (let i = this._particles.length - 1; i >= 0; i--) {
      const p = this._particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this._particles.splice(i, 1);
        continue;
      }

      if (p.vx !== undefined) {
        if (p.drag) {
          const factor = Math.pow(p.drag, dragStep);
          p.vx *= factor;
          p.vy *= factor;
        }
        if (p.gravity) {
          p.vy += p.gravity * dt;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        if (p.swaySpeed) {
          p.swayPhase += p.swaySpeed * dt;
          p.x += Math.sin(p.swayPhase) * (p.swayAmp || 22) * dt;
        }
      }

      if (p.rotSpeed) {
        p.rotation += p.rotSpeed * dt;
      }
      if (p.twinklePhase !== undefined) {
        p.twinklePhase += dt * 11;
      }
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Rendering                                                                */
  /* ------------------------------------------------------------------------ */

  _render() {
    const ctx = this._ctx;
    if (!ctx || !this._width || !this._height) return;

    ctx.clearRect(0, 0, this._width, this._height);

    for (let i = 0; i < this._particles.length; i++) {
      this._drawParticle(ctx, this._particles[i]);
    }

    for (let i = 0; i < this._celebrations.length; i++) {
      this._drawCelebration(ctx, this._celebrations[i]);
    }
  }

  _drawParticle(ctx, p) {
    const t = clamp(p.age / p.life, 0, 1);
    const alpha = p.alpha * (1 - t * t);
    if (alpha <= 0.01) return;

    ctx.save();

    if (p.kind === 'ring') {
      const r = p.radius + (p.maxRadius - p.radius) * easeOutQuad(t);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = rgbaString(parseColor(p.color), alpha);
      ctx.lineWidth = Math.max(0.8, p.lineWidth * (1 - t * 0.55));
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (p.kind === 'ray') {
      const eased = easeOutCubic(t);
      const r0 = p.innerStart + (p.innerEnd - p.innerStart) * eased;
      const r1 = r0 + p.length * (1 - t * 0.65);
      const cos = Math.cos(p.angle);
      const sin = Math.sin(p.angle);
      ctx.strokeStyle = rgbaString(parseColor(p.color), alpha);
      ctx.lineWidth = Math.max(1, p.lineWidth * (1 - t * 0.45));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x + cos * r0, p.y + sin * r0);
      ctx.lineTo(p.x + cos * r1, p.y + sin * r1);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (p.kind === 'flash') {
      const r = p.radius * (0.42 + easeOutCubic(t) * 1.05);
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      grad.addColorStop(0, `rgba(255, 255, 255, ${(alpha * 0.92).toFixed(3)})`);
      grad.addColorStop(0.45, rgbaString(parseColor(p.color), alpha * 0.52));
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (p.kind === 'dust') {
      const r = p.size * (0.75 + easeOutQuad(t) * 0.55);
      const rgb = parseColor(p.color);
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      grad.addColorStop(0, rgbaString(rgb, alpha * 0.9));
      grad.addColorStop(0.6, rgbaString(rgb, alpha * 0.45));
      grad.addColorStop(1, rgbaString(rgb, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (p.kind === 'sparkle') {
      const twinkle = 0.55 + 0.45 * Math.sin(p.twinklePhase);
      ctx.globalAlpha = alpha * twinkle;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.7 + 0.3 * twinkle), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (p.kind === 'star') {
      const twinkle = 0.74 + 0.26 * Math.sin(p.twinklePhase);
      const s = p.size * twinkle * (1 - t * 0.2);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      this._drawFourPointStar(ctx, s, p.color);
      ctx.restore();
      return;
    }

    if (p.kind === 'marigold') {
      const scale = t < 0.2 ? 0.5 + 0.5 * easeOutBack(t / 0.2) : 1 - (t - 0.2) * 0.22;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      this._drawMarigoldBlossom(ctx, p.size * scale, p.color, p.secondaryColor);
      ctx.restore();
      return;
    }

    if (p.kind === 'marigoldPetal') {
      const s = p.size * (1 - t * 0.22);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      this._drawMarigoldPetal(ctx, s, p.color);
      ctx.restore();
      return;
    }

    if (p.kind === 'lotusPetal') {
      const s = p.size * (1 - t * 0.2);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      this._drawLotusPetal(ctx, s, p.color);
      ctx.restore();
      return;
    }

    if (p.kind === 'swirl') {
      const popIn = t < 0.22 ? easeOutBack(t / 0.22) : 1 - (t - 0.22) * 0.18;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      this._drawCartoonSwirl(ctx, p.size * popIn, p.color);
      ctx.restore();
      return;
    }

    if (p.kind === 'droplet') {
      const s = p.size * (1 - t * 0.24);
      const angle = Math.atan2(p.vy || 0, p.vx || 0) + Math.PI / 2;
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      ctx.globalAlpha = alpha;
      this._drawCartoonDroplet(ctx, s, p.color);
      ctx.restore();
      return;
    }

    ctx.restore();
  }

  _drawCelebration(ctx, c) {
    if (this._height > 0 && c.y - c.radius > this._height + 40) return;

    const fadeIn = clamp(c.age / c.fadeIn, 0, 1);
    const topFade =
      c.y < 70 ? clamp((c.y + c.radius) / (70 + c.radius), 0, 1) : 1;
    const alpha = fadeIn * topFade;
    if (alpha <= 0.01) return;

    const scaleIn = 0.55 + 0.45 * easeOutCubic(fadeIn);
    const wobble = Math.sin(c.wobblePhase) * 0.048;
    const sx = scaleIn * (1 + wobble);
    const sy = scaleIn * (1 - wobble);

    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(sx, sy);
    ctx.globalAlpha = alpha;

    if (c.kind === 'bubble') {
      this._drawIridescentBubble(ctx, c.radius, c.hue, c.color);
    } else if (c.kind === 'lotusPetal') {
      ctx.rotate(Math.sin(c.swayPhase) * 0.28 + c.rotation * 0.25);
      this._drawLotusPetal(ctx, c.radius * 0.96, c.color);
    } else if (c.kind === 'marigold') {
      ctx.rotate(c.rotation);
      this._drawMarigoldBlossom(ctx, c.radius * 0.88, c.color, c.secondaryColor);
    } else {
      const twinkle = 0.88 + 0.12 * Math.sin(c.twinklePhase);
      ctx.scale(twinkle, twinkle);
      ctx.rotate(c.rotation);
      this._drawPlumpStar(ctx, c.radius * 0.92, c.color, c.secondaryColor);
    }

    ctx.restore();
  }

  /* ------------------------------------------------------------------------ */
  /* Bengali Kawaii Canvas 2D shape painters                                  */
  /* ------------------------------------------------------------------------ */

  _drawIridescentBubble(ctx, r, hue, tintColor) {
    const tint = parseColor(tintColor);

    const bodyGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.32, r * 0.08, 0, 0, r);
    bodyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.62)');
    bodyGrad.addColorStop(0.56, rgbaString(tint, 0.16));
    bodyGrad.addColorStop(0.84, `hsla(${hue}, 92%, 80%, 0.40)`);
    bodyGrad.addColorStop(1, `hsla(${(hue + 64) % 360}, 95%, 82%, 0.66)`);

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    const rimGrad = ctx.createLinearGradient(-r, -r, r, r);
    rimGrad.addColorStop(0, `hsla(${hue}, 95%, 84%, 0.92)`);
    rimGrad.addColorStop(0.5, `hsla(${(hue + 115) % 360}, 92%, 84%, 0.82)`);
    rimGrad.addColorStop(1, `hsla(${(hue + 225) % 360}, 95%, 86%, 0.92)`);
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = 2.1;
    ctx.stroke();

    // Glossy kawaii window highlight arc
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = Math.max(2.4, r * 0.13);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, Math.PI * 1.12, Math.PI * 1.44);
    ctx.stroke();

    // Specular pearl dot
    ctx.fillStyle = 'rgba(255, 255, 255, 0.80)';
    ctx.beginPath();
    ctx.arc(r * 0.38, r * 0.38, Math.max(2, r * 0.095), 0, Math.PI * 2);
    ctx.fill();
  }

  _drawLotusPetal(ctx, r, color) {
    const rgb = parseColor(color);
    const blush = lightenRgb(rgb, 0.46);

    const grad = ctx.createLinearGradient(0, -r, 0, r * 0.92);
    grad.addColorStop(0, color);
    grad.addColorStop(0.55, rgbaString(blush, 0.96));
    grad.addColorStop(1, '#FFF8FB');

    // Plump kawaii pink Bengali lotus petal (poddo papri)
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.95);
    ctx.bezierCurveTo(r * 0.82, -r * 0.42, r * 0.78, r * 0.56, 0, r * 0.90);
    ctx.bezierCurveTo(-r * 0.78, r * 0.56, -r * 0.82, -r * 0.42, 0, -r * 0.95);
    ctx.closePath();

    ctx.fillStyle = grad;
    ctx.fill();

    if (r >= 9) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Subtle luminous central petal vein
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.lineWidth = Math.max(1.1, r * 0.065);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, r * 0.58);
    ctx.quadraticCurveTo(r * 0.04, 0, 0, -r * 0.55);
    ctx.stroke();

    // Cute glossy highlight pill on upper-left cheek of petal
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    drawEllipsePath(ctx, -r * 0.24, -r * 0.22, r * 0.14, r * 0.24, -0.35);
    ctx.fill();
  }

  _drawMarigoldBlossom(ctx, r, primaryColor, accentColor) {
    const baseRgb = parseColor(primaryColor);
    const brightRgb = parseColor(accentColor || '#FFE57F');

    // Soft sunny golden aura
    const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.38);
    glow.addColorStop(0, rgbaString(brightRgb, 0.48));
    glow.addColorStop(1, rgbaString(brightRgb, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.38, 0, Math.PI * 2);
    ctx.fill();

    // Outer lush scalloped marigold petals (8 plump lobes)
    const outerCount = 8;
    const outerPetalR = r * 0.44;
    const outerDist = r * 0.54;
    ctx.fillStyle = primaryColor;
    for (let i = 0; i < outerCount; i++) {
      const a = (Math.PI * 2 * i) / outerCount;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * outerDist, Math.sin(a) * outerDist, outerPetalR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Inner bright golden ruffled petal ring (7 offset lobes)
    const innerCount = 7;
    const innerPetalR = r * 0.34;
    const innerDist = r * 0.34;
    ctx.fillStyle = accentColor || '#FFD95A';
    for (let i = 0; i < innerCount; i++) {
      const a = (Math.PI * 2 * (i + 0.5)) / innerCount;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * innerDist, Math.sin(a) * innerDist, innerPetalR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Warm sunlit center cushion
    const centerGrad = ctx.createRadialGradient(-r * 0.1, -r * 0.1, 1, 0, 0, r * 0.42);
    centerGrad.addColorStop(0, '#FFFDF2');
    centerGrad.addColorStop(0.55, '#FFE066');
    centerGrad.addColorStop(1, rgbaString(baseRgb, 0.96));
    ctx.fillStyle = centerGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
    ctx.fill();

    // Cute specular dot
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.beginPath();
    ctx.arc(-r * 0.13, -r * 0.13, Math.max(1.4, r * 0.12), 0, Math.PI * 2);
    ctx.fill();
  }

  _drawMarigoldPetal(ctx, s, color) {
    const rgb = parseColor(color);
    const tip = lightenRgb(rgb, 0.45);

    const grad = ctx.createLinearGradient(0, -s, 0, s);
    grad.addColorStop(0, rgbaString(tip, 0.98));
    grad.addColorStop(0.65, color);
    grad.addColorStop(1, rgbaString(rgb, 0.92));

    // Plump scalloped saffron-gold marigold petal
    ctx.beginPath();
    ctx.moveTo(0, s * 0.88);
    ctx.bezierCurveTo(s * 0.68, s * 0.38, s * 0.64, -s * 0.56, s * 0.16, -s * 0.84);
    ctx.quadraticCurveTo(0, -s * 0.62, -s * 0.16, -s * 0.84);
    ctx.bezierCurveTo(-s * 0.64, -s * 0.56, -s * 0.68, s * 0.38, 0, s * 0.88);
    ctx.closePath();

    ctx.fillStyle = grad;
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    drawEllipsePath(ctx, -s * 0.16, -s * 0.14, s * 0.12, s * 0.22, -0.25);
    ctx.fill();
  }

  _drawCartoonSwirl(ctx, r, color) {
    const turns = 1.8;
    const steps = 26;
    const maxAngle = turns * Math.PI * 2;

    const buildSpiral = () => {
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const a = u * maxAngle;
        const rad = r * (0.14 + 0.86 * u);
        const sx = Math.cos(a) * rad;
        const sy = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
    };

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Crisp creamy-white cushion stroke for kawaii pop
    buildSpiral();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.84)';
    ctx.lineWidth = Math.max(4.4, r * 0.36);
    ctx.stroke();

    // Playful pastel swirl ink
    buildSpiral();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2.3, r * 0.2);
    ctx.stroke();
  }

  _drawCartoonDroplet(ctx, s, color) {
    const rgb = parseColor(color);
    const light = lightenRgb(rgb, 0.55);

    const grad = ctx.createRadialGradient(-s * 0.22, s * 0.12, 0.6, 0, s * 0.15, s * 1.15);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.38, rgbaString(light, 0.96));
    grad.addColorStop(1, color);

    ctx.beginPath();
    ctx.moveTo(0, -s * 1.08);
    ctx.bezierCurveTo(s * 0.76, -s * 0.12, s * 0.78, s * 0.86, 0, s * 0.92);
    ctx.bezierCurveTo(-s * 0.78, s * 0.86, -s * 0.76, -s * 0.12, 0, -s * 1.08);
    ctx.closePath();

    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.84)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Cute shine dot
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.beginPath();
    ctx.arc(-s * 0.22, s * 0.22, Math.max(1.2, s * 0.2), 0, Math.PI * 2);
    ctx.fill();
  }

  _drawPlumpStar(ctx, r, color, secondaryColor) {
    const rgb = parseColor(color);
    const light = lightenRgb(rgb, 0.56);

    const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.38);
    glow.addColorStop(0, rgbaString(light, 0.52));
    glow.addColorStop(1, rgbaString(light, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.38, 0, Math.PI * 2);
    ctx.fill();

    const spikes = 5;
    const outer = r;
    const inner = r * 0.54;
    const fillGrad = ctx.createRadialGradient(-r * 0.22, -r * 0.22, 1, 0, 0, outer);
    fillGrad.addColorStop(0, '#FFFFFF');
    fillGrad.addColorStop(0.32, rgbaString(light, 0.96));
    fillGrad.addColorStop(1, color);

    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const rad = i % 2 === 0 ? outer : inner;
      const a = (i * Math.PI) / spikes - Math.PI / 2;
      const sx = Math.cos(a) * rad;
      const sy = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.fillStyle = fillGrad;
    ctx.fill();
    ctx.strokeStyle = secondaryColor || 'rgba(255, 255, 255, 0.90)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.beginPath();
    ctx.arc(-r * 0.16, -r * 0.18, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawFourPointStar(ctx, size, color) {
    const rgb = parseColor(color);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.48);
    glow.addColorStop(0, rgbaString(rgb, 0.52));
    glow.addColorStop(1, rgbaString(rgb, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, size * 1.48, 0, Math.PI * 2);
    ctx.fill();

    const inner = size * 0.3;
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.quadraticCurveTo(inner * 0.35, -inner * 0.35, size, 0);
    ctx.quadraticCurveTo(inner * 0.35, inner * 0.35, 0, size);
    ctx.quadraticCurveTo(-inner * 0.35, inner * 0.35, -size, 0);
    ctx.quadraticCurveTo(-inner * 0.35, -inner * 0.35, 0, -size);
    ctx.closePath();

    ctx.fillStyle = color;
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ------------------------------------------------------------------------ */
  /* Pop feedback & particle pool                                             */
  /* ------------------------------------------------------------------------ */

  _spawnPopFeedback(c) {
    const cx = c.x;
    const cy = c.y;

    // Bright pastel flash at pop center
    this._pushParticle({
      kind: 'flash',
      x: cx,
      y: cy,
      radius: c.radius * 0.96,
      color: c.color,
      age: 0,
      life: 0.18,
      alpha: 0.88,
    });

    // Crisp double sparkle ripple rings
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: c.radius * 0.72,
      maxRadius: c.radius * 2.3,
      lineWidth: 3.2,
      color: c.color,
      age: 0,
      life: 0.34,
      alpha: 0.90,
    });
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: c.radius * 0.44,
      maxRadius: c.radius * 1.62,
      lineWidth: 2.2,
      color: '#FFFFFF',
      age: 0,
      life: 0.26,
      alpha: 0.92,
    });

    // 6 snappy kawaii pop-rays
    const rayCount = 6;
    const rayOffset = rand(0, Math.PI / rayCount);
    for (let i = 0; i < rayCount; i++) {
      const angle = (Math.PI * 2 * i) / rayCount + rayOffset;
      this._pushParticle({
        kind: 'ray',
        x: cx,
        y: cy,
        angle,
        innerStart: c.radius * 0.76,
        innerEnd: c.radius * 1.74,
        length: Math.max(9, c.radius * 0.42),
        lineWidth: 2.8,
        color: i % 2 === 0 ? '#FFFFFF' : c.color,
        age: 0,
        life: 0.24,
        alpha: 0.94,
      });
    }

    // 10 themed bursting mini petals, stars, and sugar sparkles
    const petalKind =
      c.kind === 'lotusPetal'
        ? 'lotusPetal'
        : c.kind === 'marigold'
          ? 'marigoldPetal'
          : 'star';

    const count = 10;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + rand(-0.22, 0.22);
      const speed = rand(72, 160);
      const kind = i % 3 === 0 ? petalKind : i % 3 === 1 ? 'star' : 'sparkle';
      this._pushParticle({
        kind,
        x: cx + Math.cos(angle) * (c.radius * 0.3),
        y: cy + Math.sin(angle) * (c.radius * 0.3),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(12, 32),
        drag: 0.91,
        gravity: 84,
        swayPhase: rand(0, Math.PI * 2),
        swaySpeed: kind === 'lotusPetal' || kind === 'marigoldPetal' ? rand(4, 7) : 0,
        size:
          kind === 'lotusPetal' || kind === 'marigoldPetal'
            ? rand(6.2, 9.2)
            : kind === 'star'
              ? rand(5.2, 8.8)
              : rand(2.6, 4.4),
        rotation: rand(0, Math.PI * 2),
        rotSpeed: rand(-5.5, 5.5),
        twinklePhase: rand(0, Math.PI * 2),
        color:
          i % 3 === 0 ? c.color : i % 3 === 1 ? '#FFFFFF' : c.secondaryColor,
        age: 0,
        life: rand(0.36, 0.58),
        alpha: 0.96,
      });
    }
  }

  _pushParticle(particle) {
    if (this._particles.length >= MAX_PARTICLES) {
      this._particles.shift();
    }
    this._particles.push(particle);
  }
}

export default FXEngine;
