/**
 * 100% Silent High-DPI Bengali Kawaii Canvas FX Engine for Ellie's Ludo (লুডো).
 *
 * Pure tactile visual delight on a full-viewport 2D canvas:
 *  - hopPuff(x, y, color): tiny gentle 5-particle pastel puff + sparkle per hop
 *  - chokkaBurst(x, y): joyful golden marigold (genda) & 4-point star ring on 6
 *  - captureBoing(x, y, color): playful comic swirl + pastel stars burst on bump
 *  - homeSparkle(x, y, color): celebratory golden crown & lotus sparkle shower
 *  - launchCelebration({ colors, count }): full-width (left/center/right thirds
 *    from frame 1) poppable iridescent bubbles, pink lotus petals (poddo),
 *    golden marigolds (genda), and kawaii stars
 *  - handlePointer(x, y): generous >= 38px hit radius popping celebration items
 *    with flash + double ripple + mini petals/stars
 *  - clearCelebration() / resize() / destroy()
 *
 * Pure ES module, zero external dependencies, DPR capped at 2, auto-pauses RAF
 * when idle or when document.hidden, and safe no-op if canvas/DOM is absent.
 */

const MAX_PARTICLES = 260;
const MIN_POP_HIT_RADIUS = 38;

const BENGALI_LUDO_PALETTE = [
  '#EE5275', // red panda berry-rose
  '#2EB872', // bengal parakeet emerald
  '#35A7E8', // baby elephant sky-blue
  '#F59E22', // bengal tiger marigold
  '#FFB72B', // golden marigold (genda)
  '#FF8FB8', // pastel pink lotus (poddo)
  '#FFE27A', // buttercream gold
];

const MARIGOLD_COLORS = ['#FFB72B', '#F59E22', '#FFD54F', '#FFA726'];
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
  if (
    colorArg &&
    typeof colorArg === 'object' &&
    typeof colorArg.color === 'string' &&
    colorArg.color.trim()
  ) {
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
  const safeRx = Math.max(0.1, rx);
  const safeRy = Math.max(0.1, ry);
  if (typeof ctx.ellipse === 'function') {
    ctx.beginPath();
    ctx.ellipse(x, y, safeRx, safeRy, rotation, 0, Math.PI * 2);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(safeRx, safeRy);
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.restore();
}

export class FXEngine {
  /**
   * @param {HTMLCanvasElement|null} [canvasElement]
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
        if (
          window.visualViewport &&
          typeof window.visualViewport.addEventListener === 'function'
        ) {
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

    const prevWidth = this._width;

    this._dpr = dpr;
    this._width = cssWidth;
    this._height = cssHeight;
    this._offsetX = offsetX;
    this._offsetY = offsetY;

    // Keep floating celebration items evenly spread across width if viewport rotates/resizes
    if (prevWidth > 0 && prevWidth !== cssWidth && this._celebrations.length > 0) {
      const ratio = cssWidth / prevWidth;
      const maxX = Math.max(28, cssWidth - 28);
      for (let i = 0; i < this._celebrations.length; i++) {
        const c = this._celebrations[i];
        c.baseX = clamp(c.baseX * ratio, 28, maxX);
        c.x = clamp(c.baseX + Math.sin(c.swayPhase) * c.swayAmp, 20, Math.max(20, cssWidth - 20));
      }
    }

    const backingW = Math.max(1, Math.round(cssWidth * dpr));
    const backingH = Math.max(1, Math.round(cssHeight * dpr));

    if (this._canvas.width !== backingW || this._canvas.height !== backingH) {
      this._canvas.width = backingW;
      this._canvas.height = backingH;
    }

    if (typeof this._ctx.setTransform === 'function') {
      this._ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    if (!this._rafId && this._hasActiveMotion() && !this._isHidden()) {
      this._render();
    }
  }

  /**
   * Tiny gentle 5-particle pastel puff + sparkle when a token lands on a
   * square during step-by-step hopping — lightweight and crisp!
   * @param {number} x Viewport X in CSS pixels.
   * @param {number} y Viewport Y in CSS pixels.
   * @param {string|{color?:string}} [color] Active player accent color.
   */
  hopPuff(x, y, color) {
    if (this._destroyed || !this._ctx) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this._ensureSized();

    const cx = x - this._offsetX;
    const cy = y - this._offsetY;
    const mainColor = resolveColorArg(color, '#FFB72B');
    const pastelTint = rgbaString(lightenRgb(parseColor(mainColor), 0.54), 1);

    // 3 tiny airy pastel dust puffs fanning softly sideways & upward
    const puffAngles = [-Math.PI * 0.84, -Math.PI * 0.5, -Math.PI * 0.16];
    for (let i = 0; i < 3; i++) {
      const angle = puffAngles[i] + rand(-0.14, 0.14);
      const speed = rand(22, 48);
      this._pushParticle({
        kind: 'dust',
        x: cx + Math.cos(angle) * 4,
        y: cy + 3 + Math.sin(angle) * 2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(4, 12),
        drag: 0.88,
        gravity: 22,
        size: rand(3.2, 5.0),
        color: i === 1 ? '#FFF9EF' : pastelTint,
        age: 0,
        life: rand(0.24, 0.34),
        alpha: 0.78,
      });
    }

    // 2 crisp tiny 4-point kawaii sparkles for joyful tactile hop feedback (total = 5 particles)
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      this._pushParticle({
        kind: 'star',
        x: cx + side * rand(4, 8),
        y: cy - rand(1, 5),
        vx: side * rand(24, 46),
        vy: -rand(26, 52),
        drag: 0.90,
        gravity: 32,
        size: rand(3.2, 4.8),
        rotation: rand(0, Math.PI),
        rotSpeed: side * rand(2.5, 4.5),
        twinklePhase: rand(0, Math.PI * 2),
        color: i === 0 ? mainColor : '#FFE27A',
        age: 0,
        life: rand(0.24, 0.33),
        alpha: 0.92,
      });
    }

    this._ensureLoop();
  }

  /**
   * Joyful golden marigold (genda) & 4-point star ring burst around the die
   * when someone rolls a 6 (Chokka)!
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
      alpha: 0.84,
    });

    // Dual celebratory golden & warm-cream Chokka rings
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 22,
      maxRadius: 84,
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
        innerEnd: 68,
        length: 15,
        lineWidth: 3.0,
        color: i % 2 === 0 ? '#FFD966' : '#F59E22',
        age: 0,
        life: 0.30,
        alpha: 0.92,
      });
    }

    // Ring of 6 cheerful golden marigold blossoms (genda phool)
    const marigoldCount = 6;
    for (let i = 0; i < marigoldCount; i++) {
      const angle = (Math.PI * 2 * i) / marigoldCount + rand(-0.18, 0.18);
      const speed = rand(82, 136);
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
      const speed = rand(94, 164);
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
        color: i % 3 === 0 ? '#FFFFFF' : i % 2 === 0 ? '#FFE27A' : '#F59E22',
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
   * Playful cute comic swirl + pastel stars burst when a token gets gently
   * bumped back to its cozy yard (Kete Dewa — fun & bouncy, never scary!).
   * @param {number} x Viewport X in CSS pixels.
   * @param {number} y Viewport Y in CSS pixels.
   * @param {string|{color?:string}} [color] Bumped or capturing player accent color.
   */
  captureBoing(x, y, color) {
    if (this._destroyed || !this._ctx) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this._ensureSized();

    const cx = x - this._offsetX;
    const cy = y - this._offsetY;
    const baseColor = resolveColorArg(color, '#FF8FB8');
    const softTint = rgbaString(lightenRgb(parseColor(baseColor), 0.48), 1);

    // Soft bouncy pastel flash
    this._pushParticle({
      kind: 'flash',
      x: cx,
      y: cy,
      radius: 30,
      color: softTint,
      age: 0,
      life: 0.18,
      alpha: 0.78,
    });

    // Double bouncy pastel "boing" shockwave rings
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 10,
      maxRadius: 54,
      lineWidth: 3.4,
      color: baseColor,
      age: 0,
      life: 0.36,
      alpha: 0.84,
    });
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 6,
      maxRadius: 38,
      lineWidth: 2.2,
      color: '#FFF9F2',
      age: 0,
      life: 0.28,
      alpha: 0.88,
    });

    // 2 playful spinning kawaii comic swirls popping off left & right
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      this._pushParticle({
        kind: 'swirl',
        x: cx + side * 11,
        y: cy - 6,
        vx: side * rand(48, 78),
        vy: -rand(50, 80),
        drag: 0.91,
        gravity: 68,
        size: rand(10.8, 14.0),
        rotation: rand(0, Math.PI * 2),
        rotSpeed: side * rand(4.8, 7.2),
        color: i === 0 ? baseColor : '#FF9BC2',
        age: 0,
        life: rand(0.56, 0.76),
        alpha: 0.96,
      });
    }

    // 8 joyful pastel stars bursting outward in a full comic boop ring
    const starPalette = [baseColor, softTint, '#FFE27A', '#FF9BC2', '#8FD8FA', '#FFFDF6'];
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI * 2 * i) / 8 + rand(-0.2, 0.2);
      const speed = rand(66, 134);
      const isPlump = i % 3 === 0;
      this._pushParticle({
        kind: isPlump ? 'plumpStar' : 'star',
        x: cx + Math.cos(angle) * 8,
        y: cy + Math.sin(angle) * 8,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(16, 36),
        drag: 0.91,
        gravity: 78,
        size: isPlump ? rand(6.4, 8.8) : rand(5.0, 8.2),
        rotation: rand(0, Math.PI),
        rotSpeed: rand(-4.8, 4.8),
        twinklePhase: rand(0, Math.PI * 2),
        color: starPalette[i % starPalette.length],
        secondaryColor: '#FFFFFF',
        age: 0,
        life: rand(0.46, 0.72),
        alpha: 0.96,
      });
    }

    // 5 glossy cartoon boop droplets arcing playfully so bumps feel giggly
    const dropPalette = [baseColor, softTint, '#FFB3D1', '#7ED8F8', '#FFE27A'];
    for (let i = 0; i < 5; i++) {
      const spread = -Math.PI * 0.84 + (Math.PI * 0.68 * i) / 4 + rand(-0.12, 0.12);
      const speed = rand(68, 122);
      this._pushParticle({
        kind: 'droplet',
        x: cx + Math.cos(spread) * 6,
        y: cy + Math.sin(spread) * 6,
        vx: Math.cos(spread) * speed,
        vy: Math.sin(spread) * speed - rand(14, 32),
        drag: 0.95,
        gravity: 205,
        size: rand(4.4, 6.8),
        color: dropPalette[i % dropPalette.length],
        age: 0,
        life: rand(0.44, 0.66),
        alpha: 0.94,
      });
    }

    this._ensureLoop();
  }

  /**
   * Celebratory golden crown & Bengali lotus sparkle shower when a token
   * arrives proudly in the Center Home triangle!
   * @param {number} x Viewport X in CSS pixels.
   * @param {number} y Viewport Y in CSS pixels.
   * @param {string|{color?:string}} [color] Active player jewel-pastel accent color.
   */
  homeSparkle(x, y, color) {
    if (this._destroyed || !this._ctx) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this._ensureSized();

    const cx = x - this._offsetX;
    const cy = y - this._offsetY;
    const accentColor = resolveColorArg(color, '#FFB72B');
    const softAccent = rgbaString(lightenRgb(parseColor(accentColor), 0.42), 1);

    // Radiant sunlit golden flash at Home arrival
    this._pushParticle({
      kind: 'flash',
      x: cx,
      y: cy,
      radius: 46,
      color: '#FFD54F',
      age: 0,
      life: 0.28,
      alpha: 0.88,
    });

    // Dual celebratory Home rings (royal marigold gold + player jewel pastel)
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 14,
      maxRadius: 72,
      lineWidth: 3.6,
      color: '#FFB72B',
      age: 0,
      life: 0.46,
      alpha: 0.88,
    });
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 10,
      maxRadius: 52,
      lineWidth: 2.6,
      color: accentColor,
      age: 0,
      life: 0.36,
      alpha: 0.84,
    });

    // Floating kawaii golden crown popping joyfully above the Home triangle!
    this._pushParticle({
      kind: 'crown',
      x: cx,
      y: cy - 6,
      vx: 0,
      vy: -54,
      drag: 0.93,
      gravity: 16,
      size: 17,
      rotation: 0,
      rotSpeed: 0,
      swayPhase: 0,
      swaySpeed: 5.5,
      swayAmp: 6,
      color: '#FFC83D',
      secondaryColor: accentColor,
      age: 0,
      life: 0.98,
      alpha: 1.0,
    });

    // 8 buoyant pink Bengali lotus petals (poddo) rising & fluttering outward
    for (let i = 0; i < 8; i++) {
      const spreadX = rand(-26, 26);
      const spreadY = rand(-10, 14);
      this._pushParticle({
        kind: 'lotusPetal',
        x: cx + spreadX,
        y: cy + spreadY,
        vx: rand(-56, 56),
        vy: -rand(72, 148),
        drag: 0.94,
        gravity: 18,
        swayPhase: rand(0, Math.PI * 2),
        swaySpeed: rand(4.2, 6.8),
        swayAmp: rand(20, 38),
        size: rand(6.4, 9.8),
        rotation: rand(-0.6, 0.6),
        rotSpeed: rand(-3.0, 3.0),
        color: LOTUS_COLORS[i % LOTUS_COLORS.length],
        age: 0,
        life: rand(0.72, 1.06),
        alpha: 0.96,
      });
    }

    // 6 warm golden marigold petals (genda) dancing in the shower
    for (let i = 0; i < 6; i++) {
      this._pushParticle({
        kind: 'marigoldPetal',
        x: cx + rand(-22, 22),
        y: cy + rand(-10, 12),
        vx: rand(-48, 48),
        vy: -rand(82, 158),
        drag: 0.94,
        gravity: 10,
        swayPhase: rand(0, Math.PI * 2),
        swaySpeed: rand(4.6, 7.2),
        swayAmp: rand(18, 34),
        size: rand(5.8, 9.0),
        rotation: rand(-0.6, 0.6),
        rotSpeed: rand(-3.4, 3.4),
        color: MARIGOLD_COLORS[i % MARIGOLD_COLORS.length],
        age: 0,
        life: rand(0.68, 1.00),
        alpha: 0.96,
      });
    }

    // 10 sparkling golden & player-colored 4-point kawaii stars
    const starColors = ['#FFE57F', '#FFFDF6', accentColor, '#FFB72B', softAccent];
    for (let i = 0; i < 10; i++) {
      const angle = (Math.PI * 2 * i) / 10 + rand(-0.22, 0.22);
      const speed = rand(66, 154);
      this._pushParticle({
        kind: 'star',
        x: cx + Math.cos(angle) * 10,
        y: cy + Math.sin(angle) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(28, 66),
        drag: 0.92,
        gravity: 22,
        size: rand(5.2, 9.6),
        rotation: rand(0, Math.PI),
        rotSpeed: rand(-4.0, 4.0),
        twinklePhase: rand(0, Math.PI * 2),
        color: starColors[i % starColors.length],
        age: 0,
        life: rand(0.56, 0.92),
        alpha: 0.98,
      });
    }

    // 6 tiny rising warm sugar sparkles
    for (let i = 0; i < 6; i++) {
      this._pushParticle({
        kind: 'sparkle',
        x: cx + rand(-24, 24),
        y: cy + rand(-12, 12),
        vx: rand(-36, 36),
        vy: -rand(56, 128),
        drag: 0.94,
        gravity: -10,
        size: rand(2.4, 4.4),
        twinklePhase: rand(0, Math.PI * 2),
        color: i % 2 === 0 ? '#FFFDF6' : '#FFD54F',
        age: 0,
        life: rand(0.50, 0.84),
        alpha: 0.92,
      });
    }

    this._ensureLoop();
  }

  /**
   * Full-width victory celebration evenly distributed across left, center, and
   * right thirds from frame 1: floating poppable iridescent bubbles, pink
   * lotus petals (poddo), golden marigolds (genda), and kawaii stars!
   * @param {{ colors?: string[], count?: number }} [options]
   */
  launchCelebration({ colors, count = 34 } = {}) {
    if (this._destroyed || !this._ctx) return;
    this.resize();
    this._ensureSized();

    const w = this._width || 400;
    const h = this._height || 700;
    const userColors =
      Array.isArray(colors) && colors.length > 0 ? colors : BENGALI_LUDO_PALETTE;
    const safeCount =
      typeof count === 'number' && Number.isFinite(count) && count > 0
        ? count
        : 34;
    const total = clamp(Math.round(safeCount), 6, 64);

    this._celebrations = [];

    // Mix: ~38% bubbles, ~25% pink lotus petals, ~19% golden marigolds, ~18% kawaii stars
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

    // Exact multiple of 3 for the on-screen frame-1 wave so Left, Center, and Right
    // thirds ALWAYS have identical, balanced visual coverage from frame 1!
    const perThird = clamp(Math.round((total * 0.48) / 3), 2, 6);
    const initialWaveCount = Math.min(total, perThird * 3);
    const trailingCount = Math.max(0, total - initialWaveCount);

    const thirdW = w / 3;
    const outerMargin = Math.min(34, thirdW * 0.22);
    const innerPad = Math.min(16, thirdW * 0.12);
    const thirdBounds = [
      [outerMargin, Math.max(outerMargin, thirdW - innerPad)],
      [thirdW + innerPad, Math.max(thirdW + innerPad, thirdW * 2 - innerPad)],
      [thirdW * 2 + innerPad, Math.max(thirdW * 2 + innerPad, w - outerMargin)],
    ];

    const phi = 0.61803398875;
    const maxSway = Math.max(8, thirdW * 0.18);

    for (let i = 0; i < total; i++) {
      const isInitial = i < initialWaveCount;
      let third;
      let slotInThird;
      let slotsPerThird;

      if (isInitial) {
        // Interleave thirds (0, 1, 2, 0, 1, 2...) so all 4 item kinds appear in every third
        third = i % 3;
        slotInThird = Math.floor(i / 3);
        slotsPerThird = Math.max(1, Math.ceil(initialWaveCount / 3));
      } else {
        const trailingIdx = i - initialWaveCount;
        third = trailingIdx % 3;
        slotInThird = Math.floor(trailingIdx / 3);
        slotsPerThird = Math.max(1, Math.ceil(trailingCount / 3));
      }

      const [minX, maxX] = thirdBounds[third];
      const span = Math.max(1, maxX - minX);
      const laneFrac = (slotInThird + 0.5) / slotsPerThird;
      const jitter = (span / slotsPerThird) * 0.28;
      const baseX = clamp(minX + laneFrac * span + rand(-jitter, jitter), minX, maxX);

      let startY;
      if (isInitial) {
        // Stratified heights strictly inside visible viewport [18%..88% of height]
        // offset by third so left, center, and right feel delightfully organic
        const heightOrder = ((slotInThird + third * 1.7) * phi) % 1;
        startY = clamp(
          h * (0.18 + heightOrder * 0.70) + rand(-h * 0.025, h * 0.025),
          Math.min(h * 0.2, 110),
          Math.max(h * 0.22, h - 42),
        );
      } else {
        const trailingIdx = i - initialWaveCount;
        startY = h + 20 + ((trailingIdx * phi) % 1) * 340 + rand(-12, 12);
      }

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

      // Frame-1 items start at swayPhase 0 or PI (sin === 0) so x === baseX
      // strictly inside their assigned third on frame 1 while alternating initial sway!
      const swayPhase = isInitial ? (i % 2 === 0 ? 0 : Math.PI) : rand(0, Math.PI * 2);
      const swayAmp = Math.min(
        kind === 'lotusPetal' ? rand(16, 30) : rand(12, 24),
        maxSway,
      );

      this._celebrations.push({
        kind,
        x: baseX,
        y: startY,
        baseX,
        vy: -rand(42, 76),
        swayAmp,
        swaySpeed: rand(1.1, 2.2),
        swayPhase,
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
        fadeIn: rand(0.22, 0.34),
        initialVisible: isInitial,
      });
    }

    if (!this._isHidden()) {
      this._render();
    }
    this._ensureLoop();
  }

  /**
   * Checks whether a pointer tap at viewport (x, y) hits a floating victory
   * bubble, lotus petal, marigold blossom, or kawaii star (>= 38px hit radius).
   * Pops it with flash + double ripple + bursting mini petals/stars!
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
      if (
        window.visualViewport &&
        typeof window.visualViewport.removeEventListener === 'function'
      ) {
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
    // 1. Floating poppable celebration items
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

    // 2. Burst, hop, boing, home sparkle, and pop particles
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
          p.x += Math.sin(p.swayPhase) * (p.swayAmp || 20) * dt;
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
      const r = Math.max(0.5, p.radius + (p.maxRadius - p.radius) * easeOutQuad(t));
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
      const r = Math.max(1, p.radius * (0.42 + easeOutCubic(t) * 1.05));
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
      const r = Math.max(0.5, p.size * (0.75 + easeOutQuad(t) * 0.55));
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
      ctx.arc(p.x, p.y, Math.max(0.5, p.size * (0.7 + 0.3 * twinkle)), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (p.kind === 'star') {
      const twinkle = 0.74 + 0.26 * Math.sin(p.twinklePhase);
      const s = Math.max(0.5, p.size * twinkle * (1 - t * 0.2));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      this._drawFourPointStar(ctx, s, p.color);
      ctx.restore();
      return;
    }

    if (p.kind === 'plumpStar') {
      const popIn = t < 0.2 ? 0.55 + 0.45 * easeOutBack(t / 0.2) : 1 - (t - 0.2) * 0.2;
      const s = Math.max(1, p.size * popIn);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      this._drawPlumpStar(ctx, s, p.color, p.secondaryColor);
      ctx.restore();
      return;
    }

    if (p.kind === 'crown') {
      const popIn = t < 0.24 ? 0.35 + 0.65 * easeOutBack(t / 0.24) : 1 - (t - 0.24) * 0.14;
      const crownAlpha = t > 0.72 ? clamp((1 - t) / 0.28, 0, 1) : 1;
      const tilt = Math.sin(p.swayPhase || 0) * 0.12;
      ctx.translate(p.x, p.y);
      ctx.rotate(tilt);
      ctx.globalAlpha = p.alpha * crownAlpha;
      this._drawKawaiiCrown(ctx, Math.max(2, p.size * popIn), p.color, p.secondaryColor);
      ctx.restore();
      return;
    }

    if (p.kind === 'marigold') {
      const scale = t < 0.2 ? 0.5 + 0.5 * easeOutBack(t / 0.2) : 1 - (t - 0.2) * 0.22;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      this._drawMarigoldBlossom(
        ctx,
        Math.max(1, p.size * scale),
        p.color,
        p.secondaryColor,
      );
      ctx.restore();
      return;
    }

    if (p.kind === 'marigoldPetal') {
      const s = Math.max(0.8, p.size * (1 - t * 0.22));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      this._drawMarigoldPetal(ctx, s, p.color);
      ctx.restore();
      return;
    }

    if (p.kind === 'lotusPetal') {
      const s = Math.max(0.8, p.size * (1 - t * 0.2));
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
      this._drawCartoonSwirl(ctx, Math.max(1, p.size * popIn), p.color);
      ctx.restore();
      return;
    }

    if (p.kind === 'droplet') {
      const s = Math.max(0.8, p.size * (1 - t * 0.24));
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

    const rawFade = clamp(c.age / c.fadeIn, 0, 1);
    const fadeIn = c.initialVisible ? 0.78 + 0.22 * rawFade : rawFade;
    const topFade =
      c.y < 64 ? clamp((c.y + c.radius) / (64 + c.radius), 0, 1) : 1;
    const alpha = fadeIn * topFade;
    if (alpha <= 0.01) return;

    const scaleIn = c.initialVisible
      ? 0.86 + 0.14 * easeOutCubic(rawFade)
      : 0.55 + 0.45 * easeOutCubic(rawFade);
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

  _drawKawaiiCrown(ctx, r, goldColor, jewelColor) {
    const goldRgb = parseColor(goldColor);
    const lightGold = lightenRgb(goldRgb, 0.58);

    // Warm sunlit halo behind the crown
    const glow = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r * 1.65);
    glow.addColorStop(0, rgbaString(lightGold, 0.62));
    glow.addColorStop(0.6, rgbaString(goldRgb, 0.22));
    glow.addColorStop(1, rgbaString(goldRgb, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.65, 0, Math.PI * 2);
    ctx.fill();

    // Plump 3-peak golden kawaii crown body
    const bodyGrad = ctx.createLinearGradient(0, -r * 0.9, 0, r * 0.72);
    bodyGrad.addColorStop(0, '#FFF5B8');
    bodyGrad.addColorStop(0.45, goldColor);
    bodyGrad.addColorStop(1, '#E89614');

    ctx.beginPath();
    ctx.moveTo(-r * 0.78, r * 0.58);
    ctx.lineTo(-r * 0.94, -r * 0.34);
    ctx.quadraticCurveTo(-r * 0.44, r * 0.04, 0, -r * 0.72);
    ctx.quadraticCurveTo(r * 0.44, r * 0.04, r * 0.94, -r * 0.34);
    ctx.lineTo(r * 0.78, r * 0.58);
    ctx.quadraticCurveTo(0, r * 0.76, -r * 0.78, r * 0.58);
    ctx.closePath();

    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = Math.max(1.6, r * 0.11);
    ctx.stroke();

    // Three pearl crown tips
    const tips = [
      { x: -r * 0.94, y: -r * 0.38, rad: r * 0.14 },
      { x: 0, y: -r * 0.78, rad: r * 0.17 },
      { x: r * 0.94, y: -r * 0.38, rad: r * 0.14 },
    ];
    for (let i = 0; i < tips.length; i++) {
      const tip = tips[i];
      ctx.fillStyle = '#FFFDF2';
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, Math.max(1.2, tip.rad), 0, Math.PI * 2);
      ctx.fill();
    }

    // Center jewel tinted with active player's jewel-pastel color + 2 rosy side gems
    const gems = [
      { x: -r * 0.42, y: r * 0.26, rad: r * 0.12, fill: '#FF8FB8' },
      { x: 0, y: r * 0.22, rad: r * 0.16, fill: jewelColor || '#EE5275' },
      { x: r * 0.42, y: r * 0.26, rad: r * 0.12, fill: '#FF8FB8' },
    ];
    for (let i = 0; i < gems.length; i++) {
      const g = gems[i];
      ctx.fillStyle = g.fill;
      ctx.beginPath();
      ctx.arc(g.x, g.y, Math.max(1.2, g.rad), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(g.x - g.rad * 0.28, g.y - g.rad * 0.28, Math.max(0.6, g.rad * 0.34), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawIridescentBubble(ctx, r, hue, tintColor) {
    const tint = parseColor(tintColor);

    const bodyGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.32, r * 0.08, 0, 0, r);
    bodyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.64)');
    bodyGrad.addColorStop(0.56, rgbaString(tint, 0.18));
    bodyGrad.addColorStop(0.84, `hsla(${hue}, 92%, 80%, 0.42)`);
    bodyGrad.addColorStop(1, `hsla(${(hue + 64) % 360}, 95%, 82%, 0.68)`);

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    const rimGrad = ctx.createLinearGradient(-r, -r, r, r);
    rimGrad.addColorStop(0, `hsla(${hue}, 95%, 84%, 0.92)`);
    rimGrad.addColorStop(0.5, `hsla(${(hue + 115) % 360}, 92%, 84%, 0.84)`);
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
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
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
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.86)';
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
    const centerGrad = ctx.createRadialGradient(-r * 0.1, -r * 0.1, 0.5, 0, 0, Math.max(1, r * 0.42));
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
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.86)';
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

    const grad = ctx.createRadialGradient(-s * 0.22, s * 0.12, 0.4, 0, s * 0.15, Math.max(1, s * 1.15));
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
    const fillGrad = ctx.createRadialGradient(-r * 0.22, -r * 0.22, 0.5, 0, 0, Math.max(1, outer));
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
    ctx.arc(-r * 0.16, -r * 0.18, Math.max(0.8, r * 0.14), 0, Math.PI * 2);
    ctx.fill();
  }

  _drawFourPointStar(ctx, size, color) {
    const rgb = parseColor(color);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(1, size * 1.48));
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
    ctx.arc(0, 0, Math.max(0.6, size * 0.2), 0, Math.PI * 2);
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
