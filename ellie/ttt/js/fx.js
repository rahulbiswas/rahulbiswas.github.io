/**
 * High-DPI full-viewport Canvas FX Engine for Ellie's Storybook Tic-Tac-Toe Toybox.
 *
 * Renders tactile themed bursts, Infinity vanish poofs, hand-painted brush/crayon/ribbon
 * win strokes, and poppable iridescent celebration bubbles/stars/petals/hearts.
 * Auto-pauses RAF whenever idle or when `document.hidden` is true to keep iPads cool.
 */

const MAX_PARTICLES = 240;
const MIN_POP_HIT_RADIUS = 38; // Generous >= 34px hit target for a 5-year-old's finger.
const WIN_LINE_DURATION = 0.42; // seconds
const WIN_LINE_FADE_DURATION = 0.22; // seconds

const DEFAULT_PALETTES = {
  petals: ['#F06AA8', '#FF9EC7', '#FFF3DA', '#FFD166', '#98D8C2'],
  stars: ['#F5B63B', '#EC6BB8', '#C98BF2', '#FFF4CE', '#8ED6FF'],
  watercolor: ['#EC6398', '#3F98D9', '#FFBE55', '#A57CE8', '#68C79F'],
  sprinkles: ['#E66286', '#F4B956', '#7FD4B5', '#92C7F5', '#FFF0D6'],
};

const DEFAULT_THEME = {
  id: 'garden',
  particleStyle: 'petals',
  colors: {
    accent: '#E86CA0',
    accentSoft: '#FDE2EE',
    p1: '#F06AA8',
    p2: '#4CA98C',
    winLine: '#FF6BA9',
    shimmer: 'rgba(255, 206, 102, 0.56)',
  },
};

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function easeOutCubic(t) {
  const inv = 1 - clamp(t, 0, 1);
  return 1 - inv * inv * inv;
}

function easeOutQuad(t) {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) * (1 - c);
}

/**
 * Parses common hex / rgb / rgba color strings into `{ r, g, b }`.
 * Falls back to warm storybook rose pink if unparseable.
 */
function parseColor(colorStr) {
  if (typeof colorStr !== 'string') {
    return { r: 240, g: 106, b: 168 };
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

  return { r: 240, g: 106, b: 168 };
}

function rgbaString(rgb, alpha) {
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function lightenRgb(rgb, amount = 0.45) {
  return {
    r: Math.round(rgb.r + (255 - rgb.r) * amount),
    g: Math.round(rgb.g + (255 - rgb.g) * amount),
    b: Math.round(rgb.b + (255 - rgb.b) * amount),
  };
}

function darkenRgb(rgb, amount = 0.22) {
  return {
    r: Math.round(rgb.r * (1 - amount)),
    g: Math.round(rgb.g * (1 - amount)),
    b: Math.round(rgb.b * (1 - amount)),
  };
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

    this._theme = {
      id: DEFAULT_THEME.id,
      particleStyle: DEFAULT_THEME.particleStyle,
      colors: { ...DEFAULT_THEME.colors },
    };

    this._particles = [];
    this._celebrations = [];
    this._winLine = null;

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
      if (typeof window !== 'undefined') {
        window.addEventListener('resize', this._onResize, { passive: true });
        if (window.visualViewport) {
          window.visualViewport.addEventListener('resize', this._onResize, {
            passive: true,
          });
        }
      }
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', this._onVisibilityChange);
      }
    }
  }

  /**
   * Syncs canvas backing store to CSS viewport size x min(devicePixelRatio, 2).
   */
  resize() {
    if (this._destroyed || !this._canvas || !this._ctx) return;

    const dpr =
      typeof window !== 'undefined'
        ? Math.min(window.devicePixelRatio || 1, 2)
        : 1;

    let cssWidth = 0;
    let cssHeight = 0;
    let offsetX = 0;
    let offsetY = 0;

    if (typeof this._canvas.getBoundingClientRect === 'function') {
      const rect = this._canvas.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        cssWidth = rect.width;
        cssHeight = rect.height;
        offsetX = rect.left;
        offsetY = rect.top;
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

    this._ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Keep settled static graphics (such as a completed win line) crisp after resize.
    if (!this._rafId && this._winLine) {
      this._render();
    }
  }

  /**
   * Stores active theme configuration for themed particles & strokes.
   * @param {{ id?: string, particleStyle?: string, colors?: object }} themeConfig
   */
  setTheme(themeConfig) {
    if (!themeConfig || typeof themeConfig !== 'object') return;
    this._theme = {
      id: themeConfig.id || this._theme.id,
      particleStyle: themeConfig.particleStyle || this._theme.particleStyle,
      colors: {
        ...DEFAULT_THEME.colors,
        ...(themeConfig.colors || {}),
      },
    };
  }

  /**
   * Spawns a tactile themed particle burst at viewport coordinates (x, y).
   * @param {number} x Viewport X in CSS pixels.
   * @param {number} y Viewport Y in CSS pixels.
   * @param {{ style?: string, color?: string, count?: number, scale?: number }} [options]
   */
  burstAt(x, y, { style, color, count = 18, scale = 1 } = {}) {
    if (this._destroyed || !this._ctx) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    const cx = x - this._offsetX;
    const cy = y - this._offsetY;
    const fxStyle = this._normalizeStyle(style || this._theme.particleStyle);
    const palette = this._buildPalette(fxStyle, color);
    const n = clamp(Math.round(count || 18), 4, 48);
    const s = clamp(Number.isFinite(scale) ? scale : 1, 0.4, 2.2);

    // Soft landing pulse ring right where the token touches down
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 10 * s,
      maxRadius: 48 * s,
      lineWidth: 3.0 * s,
      color: color || palette[0],
      age: 0,
      life: 0.30,
      alpha: 0.54,
    });
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 6 * s,
      maxRadius: 30 * s,
      lineWidth: 2.0 * s,
      color: '#FFFFFF',
      age: 0,
      life: 0.22,
      alpha: 0.50,
    });

    if (fxStyle === 'watercolor') {
      // Soft translucent watercolor pigment blooms expanding from center
      const bloomCount = Math.max(3, Math.round(n * 0.24));
      for (let i = 0; i < bloomCount; i++) {
        const angle = (Math.PI * 2 * i) / bloomCount + rand(-0.4, 0.4);
        const dist = rand(4, 18) * s;
        this._pushParticle({
          kind: 'bloom',
          x: cx + Math.cos(angle) * dist,
          y: cy + Math.sin(angle) * dist,
          vx: Math.cos(angle) * rand(10, 26) * s,
          vy: Math.sin(angle) * rand(10, 26) * s,
          radius: rand(8, 13) * s,
          maxRadius: rand(26, 44) * s,
          color: i === 0 && color ? color : pick(palette),
          age: 0,
          life: rand(0.48, 0.72),
          alpha: rand(0.28, 0.42),
        });
      }

      // Delicate organic watercolor droplets splattering outward
      const dropCount = Math.max(6, n - bloomCount);
      for (let i = 0; i < dropCount; i++) {
        const angle = (Math.PI * 2 * i) / dropCount + rand(-0.28, 0.28);
        const speed = rand(65, 165) * s;
        this._pushParticle({
          kind: 'droplet',
          x: cx + Math.cos(angle) * rand(2, 8) * s,
          y: cy + Math.sin(angle) * rand(2, 8) * s,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - rand(8, 25) * s,
          drag: 0.91,
          gravity: 135 * s,
          size: rand(3.5, 7.2) * s,
          color: pick(palette),
          age: 0,
          life: rand(0.42, 0.70),
          alpha: 0.85,
        });
      }
    } else if (fxStyle === 'stars') {
      const starCount = Math.max(6, Math.round(n * 0.62));
      const glitterCount = Math.max(4, n - starCount);

      for (let i = 0; i < starCount; i++) {
        const angle = (Math.PI * 2 * i) / starCount + rand(-0.25, 0.25);
        const speed = rand(60, 155) * s;
        this._pushParticle({
          kind: 'star',
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - rand(12, 34) * s,
          drag: 0.92,
          gravity: 75 * s,
          size: rand(6.5, 12.5) * s,
          rotation: rand(0, Math.PI * 2),
          rotSpeed: rand(-4.2, 4.2),
          twinklePhase: rand(0, Math.PI * 2),
          color: pick(palette),
          age: 0,
          life: rand(0.50, 0.82),
          alpha: 0.96,
        });
      }

      for (let i = 0; i < glitterCount; i++) {
        const angle = rand(0, Math.PI * 2);
        const speed = rand(38, 120) * s;
        this._pushParticle({
          kind: 'glitter',
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - rand(10, 26) * s,
          drag: 0.93,
          gravity: 40 * s,
          size: rand(2.2, 4.6) * s,
          twinklePhase: rand(0, Math.PI * 2),
          color: pick(palette),
          age: 0,
          life: rand(0.45, 0.78),
          alpha: 0.92,
        });
      }
    } else if (fxStyle === 'sprinkles') {
      // Soft powdered sugar puffs
      const puffCount = Math.max(4, Math.round(n * 0.28));
      for (let i = 0; i < puffCount; i++) {
        const angle = (Math.PI * 2 * i) / puffCount + rand(-0.35, 0.35);
        const speed = rand(28, 75) * s;
        this._pushParticle({
          kind: 'sugar',
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - rand(8, 22) * s,
          drag: 0.90,
          gravity: 16 * s,
          radius: rand(6, 11) * s,
          maxRadius: rand(16, 26) * s,
          color: i % 2 === 0 ? '#FFF7EB' : palette[0],
          age: 0,
          life: rand(0.40, 0.62),
          alpha: 0.56,
        });
      }

      // Cheerful colorful macaron confetti sprinkles + tiny golden sugar dragees
      const sprinkleCount = Math.max(8, n - puffCount);
      for (let i = 0; i < sprinkleCount; i++) {
        const angle = (Math.PI * 2 * i) / sprinkleCount + rand(-0.22, 0.22);
        const speed = rand(72, 175) * s;
        if (i % 5 === 0) {
          this._pushParticle({
            kind: 'glitter',
            x: cx,
            y: cy,
            vx: Math.cos(angle) * speed * 0.85,
            vy: Math.sin(angle) * speed * 0.85 - rand(22, 46) * s,
            drag: 0.93,
            gravity: 165 * s,
            size: rand(3.0, 4.8) * s,
            twinklePhase: rand(0, Math.PI * 2),
            color: '#FFD972',
            age: 0,
            life: rand(0.48, 0.78),
            alpha: 0.96,
          });
        } else {
          this._pushParticle({
            kind: 'sprinkle',
            x: cx,
            y: cy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - rand(28, 55) * s,
            drag: 0.94,
            gravity: 230 * s,
            length: rand(8, 13) * s,
            thickness: rand(3.2, 4.8) * s,
            rotation: rand(0, Math.PI * 2),
            rotSpeed: rand(-9, 9),
            color: pick(palette),
            age: 0,
            life: rand(0.52, 0.84),
            alpha: 0.95,
          });
        }
      }
    } else {
      // 'petals': soft tumbling pink/cream flower petals + tiny gold sparkles
      const petalCount = Math.max(8, Math.round(n * 0.72));
      const sparkleCount = Math.max(4, n - petalCount);

      for (let i = 0; i < petalCount; i++) {
        const angle = (Math.PI * 2 * i) / petalCount + rand(-0.28, 0.28);
        const speed = rand(52, 140) * s;
        this._pushParticle({
          kind: 'petal',
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - rand(16, 42) * s,
          drag: 0.92,
          gravity: 68 * s,
          swayPhase: rand(0, Math.PI * 2),
          swaySpeed: rand(5, 9),
          flipPhase: rand(0, Math.PI * 2),
          flipSpeed: rand(4, 8),
          size: rand(7.5, 13) * s,
          rotation: rand(0, Math.PI * 2),
          rotSpeed: rand(-3.5, 3.5),
          color: pick(palette),
          age: 0,
          life: rand(0.62, 0.96),
          alpha: 0.94,
        });
      }

      for (let i = 0; i < sparkleCount; i++) {
        const angle = rand(0, Math.PI * 2);
        const speed = rand(45, 130) * s;
        this._pushParticle({
          kind: 'star',
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - rand(10, 30) * s,
          drag: 0.91,
          gravity: 26 * s,
          size: rand(4.5, 7.8) * s,
          rotation: rand(0, Math.PI),
          rotSpeed: rand(-3, 3),
          twinklePhase: rand(0, Math.PI * 2),
          color: i % 2 === 0 ? '#FFD46B' : '#FFF8E2',
          age: 0,
          life: rand(0.42, 0.72),
          alpha: 0.95,
        });
      }
    }

    this._ensureLoop();
  }

  /**
   * Dreamy swirling cloud-ring + 10 mini sparkles when an Infinity piece vanishes.
   * @param {number} x Viewport X in CSS pixels.
   * @param {number} y Viewport Y in CSS pixels.
   * @param {string} [color] Optional tint color.
   */
  poofAt(x, y, color) {
    if (this._destroyed || !this._ctx) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    const cx = x - this._offsetX;
    const cy = y - this._offsetY;
    const accent = color || this._theme.colors.accent || '#F06AA8';
    const softTint = rgbaString(lightenRgb(parseColor(accent), 0.68), 1);

    // Delicate expanding air ring
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 12,
      maxRadius: 56,
      lineWidth: 2.5,
      color: softTint,
      dashed: true,
      age: 0,
      life: 0.44,
      alpha: 0.65,
    });

    // 8 swirling fluffy cloud puffs arranged around a soft ring
    const cloudCount = 8;
    for (let i = 0; i < cloudCount; i++) {
      const baseAngle = (Math.PI * 2 * i) / cloudCount + rand(-0.15, 0.15);
      const radialSpeed = rand(40, 72);
      const swirlSpeed = 36;
      const vx =
        Math.cos(baseAngle) * radialSpeed - Math.sin(baseAngle) * swirlSpeed;
      const vy =
        Math.sin(baseAngle) * radialSpeed + Math.cos(baseAngle) * swirlSpeed - 14;

      this._pushParticle({
        kind: 'cloud',
        x: cx + Math.cos(baseAngle) * 10,
        y: cy + Math.sin(baseAngle) * 10,
        vx,
        vy,
        drag: 0.91,
        gravity: -22,
        radius: rand(9, 14),
        maxRadius: rand(18, 26),
        color: i % 2 === 0 ? '#FFFFFF' : softTint,
        age: 0,
        life: rand(0.46, 0.64),
        alpha: 0.78,
      });
    }

    // 10 twinkling mini sparkles spiraling outward
    for (let i = 0; i < 10; i++) {
      const angle = (Math.PI * 2 * i) / 10 + rand(-0.2, 0.2);
      const speed = rand(52, 118);
      this._pushParticle({
        kind: 'star',
        x: cx + Math.cos(angle) * 6,
        y: cy + Math.sin(angle) * 6,
        vx: Math.cos(angle) * speed - Math.sin(angle) * 24,
        vy: Math.sin(angle) * speed + Math.cos(angle) * 24 - 16,
        drag: 0.92,
        gravity: -12,
        size: rand(4.5, 8.2),
        rotation: rand(0, Math.PI * 2),
        rotSpeed: rand(-5, 5),
        twinklePhase: rand(0, Math.PI * 2),
        color: i % 3 === 0 ? accent : i % 3 === 1 ? '#FFE07A' : '#FFFFFF',
        age: 0,
        life: rand(0.48, 0.76),
        alpha: 0.95,
      });
    }

    this._ensureLoop();
  }

  /**
   * Optional cozy visual pop when a larger piece covers (gobbles) a smaller piece
   * in Nesting mode — tactile concentric rings + cheerful golden pop rays.
   * @param {number} x Viewport X in CSS pixels.
   * @param {number} y Viewport Y in CSS pixels.
   * @param {string} [color]
   */
  gobbleAt(x, y, color) {
    if (this._destroyed || !this._ctx) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    const cx = x - this._offsetX;
    const cy = y - this._offsetY;
    const accent = color || this._theme.colors.accent || '#F06AA8';

    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 14,
      maxRadius: 62,
      lineWidth: 3.6,
      color: accent,
      age: 0,
      life: 0.34,
      alpha: 0.68,
    });
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 8,
      maxRadius: 42,
      lineWidth: 2.2,
      color: '#FFD86E',
      age: 0,
      life: 0.26,
      alpha: 0.72,
    });

    // Crisp little silent "boop!" comic pop-rays around the nested piece
    const rays = 6;
    for (let i = 0; i < rays; i++) {
      const angle = (Math.PI * 2 * i) / rays + rand(-0.18, 0.18);
      this._pushParticle({
        kind: 'ray',
        x: cx,
        y: cy,
        angle,
        innerStart: 22,
        innerEnd: 46,
        length: 12,
        lineWidth: 2.8,
        color: i % 2 === 0 ? accent : '#FFD86E',
        age: 0,
        life: 0.25,
        alpha: 0.88,
      });
    }

    this._ensureLoop();
  }

  /**
   * Animates a hand-painted brush / crayon / ribbon stroke sweeping from p1 to p2
   * over ~420ms and keeps it crisp on screen until `clearWinLine()` is called.
   * @param {{ x: number, y: number }} p1 Start viewport coordinate.
   * @param {{ x: number, y: number }} p2 End viewport coordinate.
   * @param {{ color?: string, secondaryColor?: string, style?: string }} [options]
   */
  setWinLine(p1, p2, { color, secondaryColor, style } = {}) {
    if (this._destroyed || !this._ctx) return;
    if (!p1 || !p2 || !Number.isFinite(p1.x) || !Number.isFinite(p2.x)) return;

    const fxStyle = this._normalizeStyle(style || this._theme.particleStyle);
    const primary = color || this._theme.colors.winLine || '#FF6BA9';
    const secondary =
      secondaryColor ||
      this._theme.colors.shimmer ||
      rgbaString(lightenRgb(parseColor(primary), 0.55), 0.9);

    this._winLine = {
      p1: { x: p1.x, y: p1.y },
      p2: { x: p2.x, y: p2.y },
      color: primary,
      secondaryColor: secondary,
      style: fxStyle,
      elapsed: 0,
      duration: WIN_LINE_DURATION,
      progress: 0,
      alpha: 1,
      fading: false,
      seed: Math.random() * 1000,
      trailTimer: 0,
      flourished: false,
    };

    this._ensureLoop();
  }

  /**
   * Updates win line viewport coordinates cleanly on resize so it never misaligns.
   * @param {{ x: number, y: number }} p1
   * @param {{ x: number, y: number }} p2
   */
  updateWinLineCoords(p1, p2) {
    if (this._destroyed || !this._winLine) return;
    if (!p1 || !p2 || !Number.isFinite(p1.x) || !Number.isFinite(p2.x)) return;

    this._winLine.p1 = { x: p1.x, y: p1.y };
    this._winLine.p2 = { x: p2.x, y: p2.y };

    if (!this._rafId) {
      this._render();
    }
  }

  /**
   * Smoothly fades out and clears the active win line.
   */
  clearWinLine() {
    if (this._destroyed || !this._winLine) return;
    this._winLine.fading = true;
    this._ensureLoop();
  }

  /**
   * Launches joyful floating, bobbing poppable celebration particles across the viewport.
   * @param {{ style?: string, colors?: string[], count?: number }} [options]
   */
  launchCelebration({ style, colors, count = 30 } = {}) {
    if (this._destroyed || !this._ctx) return;

    if (!this._width || !this._height) {
      this.resize();
    }

    const w = this._width || 400;
    const h = this._height || 700;
    const fxStyle = this._normalizeStyle(style || this._theme.particleStyle);
    const palette =
      Array.isArray(colors) && colors.length > 0
        ? colors
        : this._buildPalette(fxStyle);

    const total = clamp(Math.round(count || 30), 8, 48);

    // Replace any leftover celebration particles from a previous round.
    this._celebrations = [];

    for (let i = 0; i < total; i++) {
      // Spread gently across the viewport width with slight organic jitter.
      const lane = (i + 0.5) / total;
      const baseX = clamp(
        w * (0.07 + lane * 0.86) + rand(-w * 0.04, w * 0.04),
        34,
        Math.max(34, w - 34)
      );

      // First batch starts in the lower viewport so Ellie can pop bubbles right away;
      // the rest drift up continuously from below the bottom edge.
      const startY =
        i < Math.min(8, Math.floor(total * 0.28))
          ? rand(h * 0.66, h * 0.96)
          : h + rand(12, 340);

      const kind = this._pickCelebrationKind(fxStyle, i);
      const radius =
        kind === 'bubble' ? rand(23, 33) : rand(20, 28);

      const c1 = palette[i % palette.length];
      const c2 = palette[(i + 2) % palette.length];

      this._celebrations.push({
        kind,
        x: baseX,
        y: startY,
        baseX,
        vy: -rand(44, 82),
        swayAmp: rand(12, 28),
        swaySpeed: rand(1.1, 2.2),
        swayPhase: rand(0, Math.PI * 2),
        wobblePhase: rand(0, Math.PI * 2),
        wobbleSpeed: rand(2.2, 3.8),
        radius,
        hitRadius: Math.max(radius + 14, MIN_POP_HIT_RADIUS),
        rotation: rand(-0.35, 0.35),
        rotSpeed: kind === 'bubble' ? rand(-0.25, 0.25) : rand(-1.1, 1.1),
        color: c1,
        secondaryColor: c2,
        hue: (i * 47 + rand(-12, 12) + 360) % 360,
        age: 0,
        fadeIn: rand(0.24, 0.42),
      });
    }

    this._ensureLoop();
  }

  /**
   * Checks whether a pointer tap/click at viewport `(x, y)` hits a floating celebration
   * particle. If hit, pops it with a juicy mini-burst + ripple and returns `true`.
   * @param {number} x Viewport X in CSS pixels.
   * @param {number} y Viewport Y in CSS pixels.
   * @returns {boolean}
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
      // Skip particles not yet visible on screen.
      if (c.y - c.radius > this._height + 24) continue;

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
   * Cleanly clears active floating celebration particles.
   */
  clearCelebration() {
    if (this._destroyed) return;
    this._celebrations = [];
    if (!this._rafId && this._ctx) {
      this._render();
    }
  }

  /**
   * Cancels animation frame, clears canvas, and removes all event listeners.
   */
  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this._stopLoop();

    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onResize);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', this._onResize);
      }
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibilityChange);
    }

    this._particles = [];
    this._celebrations = [];
    this._winLine = null;

    if (this._ctx && this._width && this._height) {
      this._ctx.clearRect(0, 0, this._width, this._height);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Loop & lifecycle internals                                               */
  /* ------------------------------------------------------------------------ */

  _hasActiveMotion() {
    if (this._particles.length > 0) return true;
    if (this._celebrations.length > 0) return true;
    if (this._winLine && (this._winLine.progress < 1 || this._winLine.fading)) {
      return true;
    }
    return false;
  }

  _isHidden() {
    return typeof document !== 'undefined' && Boolean(document.hidden);
  }

  _ensureLoop() {
    if (this._destroyed || !this._ctx) return;
    if (this._isHidden()) return;
    if (this._rafId !== null) return;
    if (typeof requestAnimationFrame === 'undefined') {
      this._render();
      return;
    }

    this._lastTime =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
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
    } else if (this._winLine && this._ctx) {
      this._render();
    }
  }

  _tick(now) {
    this._rafId = null;
    if (this._destroyed || !this._ctx || this._isHidden()) return;

    const dt = clamp((now - this._lastTime) / 1000, 0.001, 0.05);
    this._lastTime = now;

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
    // 1. Update win line sweep or fade-out
    if (this._winLine) {
      const wl = this._winLine;
      if (wl.fading) {
        wl.alpha -= dt / WIN_LINE_FADE_DURATION;
        if (wl.alpha <= 0) {
          this._winLine = null;
        }
      } else if (wl.progress < 1) {
        wl.elapsed += dt;
        wl.progress = clamp(wl.elapsed / wl.duration, 0, 1);

        // Emit shimmering trail sparkles right at the leading brush tip
        wl.trailTimer += dt;
        while (wl.trailTimer >= 0.022) {
          wl.trailTimer -= 0.022;
          const tip = this._sampleWinLinePoint(wl, easeOutCubic(wl.progress));
          if (tip) {
            this._pushParticle({
              kind: Math.random() < 0.65 ? 'star' : 'glitter',
              x: tip.x + rand(-7, 7),
              y: tip.y + rand(-7, 7),
              vx: rand(-34, 34),
              vy: rand(-42, 16),
              drag: 0.91,
              gravity: 28,
              size: rand(4, 8),
              rotation: rand(0, Math.PI * 2),
              rotSpeed: rand(-4, 4),
              twinklePhase: rand(0, Math.PI * 2),
              color:
                Math.random() < 0.45
                  ? '#FFF9E6'
                  : Math.random() < 0.5
                    ? wl.color
                    : '#FFD86E',
              age: 0,
              life: rand(0.32, 0.58),
              alpha: 0.95,
            });
          }
        }

        // Celebratory sparkle flourish right as the hand-painted brush reaches the finish
        if (wl.progress >= 1 && !wl.flourished) {
          wl.flourished = true;
          const endTip = this._sampleWinLinePoint(wl, 1);
          if (endTip) {
            for (let k = 0; k < 7; k++) {
              const angle = (Math.PI * 2 * k) / 7 + rand(-0.2, 0.2);
              const speed = rand(48, 108);
              this._pushParticle({
                kind: 'star',
                x: endTip.x,
                y: endTip.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 12,
                drag: 0.91,
                gravity: 30,
                size: rand(5.5, 9.5),
                rotation: rand(0, Math.PI * 2),
                rotSpeed: rand(-5, 5),
                twinklePhase: rand(0, Math.PI * 2),
                color: k % 2 === 0 ? '#FFE27A' : wl.color,
                age: 0,
                life: rand(0.42, 0.68),
                alpha: 0.98,
              });
            }
          }
        }
      }
    }

    // 2. Update floating poppable celebration particles
    for (let i = this._celebrations.length - 1; i >= 0; i--) {
      const c = this._celebrations[i];
      c.age += dt;
      c.y += c.vy * dt;
      c.swayPhase += c.swaySpeed * dt;
      c.wobblePhase += c.wobbleSpeed * dt;
      c.rotation += c.rotSpeed * dt;
      c.x = c.baseX + Math.sin(c.swayPhase) * c.swayAmp;

      if (c.y < -c.radius - 36) {
        this._celebrations.splice(i, 1);
      }
    }

    // 3. Update burst / poof / pop / trail particles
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

        if (p.kind === 'petal') {
          p.swayPhase += p.swaySpeed * dt;
          p.flipPhase += p.flipSpeed * dt;
          p.x += Math.sin(p.swayPhase) * 28 * dt;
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

    // 1. Hand-painted win line (drawn beneath celebration bubbles so bubbles float in front)
    if (this._winLine) {
      this._drawWinLine(ctx, this._winLine);
    }

    // 2. Burst, watercolor bloom, poof, and pop particles
    for (let i = 0; i < this._particles.length; i++) {
      this._drawParticle(ctx, this._particles[i]);
    }

    // 3. Floating poppable celebration bubbles / stars / petals / hearts
    for (let i = 0; i < this._celebrations.length; i++) {
      this._drawCelebration(ctx, this._celebrations[i]);
    }
  }

  _drawParticle(ctx, p) {
    const t = clamp(p.age / p.life, 0, 1);
    const fadeOut = 1 - t * t;
    const alpha = p.alpha * fadeOut;
    if (alpha <= 0.01) return;

    ctx.save();

    if (p.kind === 'ring') {
      const r = p.radius + (p.maxRadius - p.radius) * easeOutQuad(t);
      const rgb = parseColor(p.color);
      ctx.beginPath();
      if (p.dashed) {
        ctx.setLineDash([5, 6]);
      }
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = rgbaString(rgb, alpha);
      ctx.lineWidth = Math.max(0.8, p.lineWidth * (1 - t * 0.55));
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (p.kind === 'ray') {
      // Crisp silent-tactile storybook pop-ray shooting radially outward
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
      const r = p.radius * (0.4 + easeOutCubic(t) * 1.1);
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      grad.addColorStop(0, `rgba(255, 255, 255, ${(alpha * 0.95).toFixed(3)})`);
      grad.addColorStop(0.45, rgbaString(parseColor(p.color), alpha * 0.55));
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (p.kind === 'bloom') {
      const r = p.radius + (p.maxRadius - p.radius) * easeOutCubic(t);
      const rgb = parseColor(p.color);
      const edgeRgb = darkenRgb(rgb, 0.16);
      const grad = ctx.createRadialGradient(p.x, p.y, r * 0.12, p.x, p.y, r);
      grad.addColorStop(0, rgbaString(rgb, alpha * 0.55));
      grad.addColorStop(0.76, rgbaString(rgb, alpha * 0.72));
      grad.addColorStop(0.92, rgbaString(edgeRgb, alpha * 0.95));
      grad.addColorStop(1, rgbaString(edgeRgb, 0));

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (p.kind === 'sugar' || p.kind === 'cloud') {
      const r = p.radius + (p.maxRadius - p.radius) * easeOutQuad(t);
      const rgb = parseColor(p.color);
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      grad.addColorStop(0, rgbaString(rgb, alpha * 0.92));
      grad.addColorStop(0.62, rgbaString(rgb, alpha * 0.45));
      grad.addColorStop(1, rgbaString(rgb, 0));

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (p.kind === 'droplet') {
      const speedAngle = Math.atan2(p.vy, p.vx);
      const r = p.size * (1 - t * 0.35);
      ctx.translate(p.x, p.y);
      ctx.rotate(speedAngle);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(r * 1.35, 0);
      ctx.quadraticCurveTo(0, r * 0.95, -r * 0.9, 0);
      ctx.quadraticCurveTo(0, -r * 0.95, r * 1.35, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    if (p.kind === 'sprinkle') {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.thickness;
      ctx.lineCap = 'round';
      const half = p.length * 0.5;
      ctx.beginPath();
      ctx.moveTo(-half, 0);
      ctx.lineTo(half, 0);
      ctx.stroke();

      // Tiny glossy sugar highlight
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = Math.max(1, p.thickness * 0.3);
      ctx.beginPath();
      ctx.moveTo(-half * 0.65, -p.thickness * 0.16);
      ctx.lineTo(half * 0.35, -p.thickness * 0.16);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (p.kind === 'petal') {
      const flipScale = 0.42 + 0.58 * Math.abs(Math.cos(p.flipPhase));
      const s = p.size * (1 - t * 0.2);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.scale(1, flipScale);
      ctx.globalAlpha = alpha;

      const rgb = parseColor(p.color);
      const light = lightenRgb(rgb, 0.55);
      const grad = ctx.createRadialGradient(-s * 0.2, -s * 0.2, 1, 0, 0, s * 1.2);
      grad.addColorStop(0, rgbaString(light, 1));
      grad.addColorStop(1, p.color);
      ctx.fillStyle = grad;

      // Soft organic storybook flower petal shape
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.bezierCurveTo(s * 0.88, -s * 0.72, s * 0.92, s * 0.55, 0, s);
      ctx.bezierCurveTo(-s * 0.92, s * 0.55, -s * 0.88, -s * 0.72, 0, -s);
      ctx.closePath();
      ctx.fill();

      // Delicate translucent petal center crease
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = Math.max(0.9, s * 0.1);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.55);
      ctx.quadraticCurveTo(s * 0.08, 0, 0, s * 0.52);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (p.kind === 'glitter') {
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
      const twinkle = 0.72 + 0.28 * Math.sin(p.twinklePhase);
      const s = p.size * twinkle * (1 - t * 0.22);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      this._drawFourPointStar(ctx, s, p.color, true);
      ctx.restore();
      return;
    }

    ctx.restore();
  }

  _drawCelebration(ctx, c) {
    // Skip drawing particles far below the viewport.
    if (c.y - c.radius > this._height + 40) return;

    const fadeIn = clamp(c.age / c.fadeIn, 0, 1);
    const topFade = c.y < 70 ? clamp((c.y + c.radius) / (70 + c.radius), 0, 1) : 1;
    const alpha = fadeIn * topFade;
    if (alpha <= 0.01) return;

    const scaleIn = 0.55 + 0.45 * easeOutCubic(fadeIn);
    const sx = scaleIn * (1 + Math.sin(c.wobblePhase) * 0.045);
    const sy = scaleIn * (1 - Math.sin(c.wobblePhase) * 0.045);

    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(sx, sy);
    ctx.globalAlpha = alpha;

    if (c.kind === 'bubble') {
      this._drawIridescentBubble(ctx, c.radius, c.hue, c.color);
    } else if (c.kind === 'star') {
      ctx.rotate(c.rotation);
      this._drawPlumpStar(ctx, c.radius * 0.92, c.color, c.secondaryColor);
    } else if (c.kind === 'heart') {
      ctx.rotate(Math.sin(c.swayPhase) * 0.16);
      this._drawGlossyHeart(ctx, c.radius * 0.88, c.color);
    } else {
      ctx.rotate(c.rotation);
      this._drawFloatingBlossom(ctx, c.radius * 0.85, c.color, c.secondaryColor);
    }

    ctx.restore();
  }

  _drawIridescentBubble(ctx, r, hue, tintColor) {
    const tint = parseColor(tintColor);

    // Translucent pearlescent interior
    const bodyGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.32, r * 0.08, 0, 0, r);
    bodyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.52)');
    bodyGrad.addColorStop(0.58, rgbaString(tint, 0.13));
    bodyGrad.addColorStop(0.84, `hsla(${hue}, 92%, 78%, 0.36)`);
    bodyGrad.addColorStop(1, `hsla(${(hue + 68) % 360}, 95%, 80%, 0.62)`);

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Iridescent rainbow rim
    const rimGrad = ctx.createLinearGradient(-r, -r, r, r);
    rimGrad.addColorStop(0, `hsla(${hue}, 95%, 84%, 0.88)`);
    rimGrad.addColorStop(0.5, `hsla(${(hue + 115) % 360}, 92%, 82%, 0.78)`);
    rimGrad.addColorStop(1, `hsla(${(hue + 225) % 360}, 95%, 85%, 0.88)`);
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = 2.1;
    ctx.stroke();

    // Soft curved top-left glossy window highlight
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = Math.max(2.4, r * 0.13);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, Math.PI * 1.12, Math.PI * 1.44);
    ctx.stroke();

    // Tiny lower-right specular dot
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.beginPath();
    ctx.arc(r * 0.38, r * 0.38, Math.max(2, r * 0.095), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawPlumpStar(ctx, r, color, secondaryColor) {
    const rgb = parseColor(color);
    const light = lightenRgb(rgb, 0.58);

    // Soft outer pastel glow
    const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.35);
    glow.addColorStop(0, rgbaString(light, 0.48));
    glow.addColorStop(1, rgbaString(light, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.35, 0, Math.PI * 2);
    ctx.fill();

    // Rounded 5-point storybook star
    const spikes = 5;
    const outer = r;
    const inner = r * 0.5;
    const fillGrad = ctx.createRadialGradient(-r * 0.22, -r * 0.22, 1, 0, 0, outer);
    fillGrad.addColorStop(0, '#FFFFFF');
    fillGrad.addColorStop(0.32, rgbaString(light, 0.96));
    fillGrad.addColorStop(1, color);

    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const rad = i % 2 === 0 ? outer : inner;
      const a = (i * Math.PI) / spikes - Math.PI / 2;
      const x = Math.cos(a) * rad;
      const y = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.fillStyle = fillGrad;
    ctx.fill();
    ctx.strokeStyle = secondaryColor || 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Little sparkle shine dot
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.beginPath();
    ctx.arc(-r * 0.16, -r * 0.18, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawGlossyHeart(ctx, r, color) {
    const rgb = parseColor(color);
    const light = lightenRgb(rgb, 0.52);

    const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 1, 0, 0, r * 1.2);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.35, rgbaString(light, 0.95));
    grad.addColorStop(1, color);

    ctx.beginPath();
    ctx.moveTo(0, r * 0.78);
    ctx.bezierCurveTo(-r * 1.15, r * 0.15, -r * 1.1, -r * 0.82, 0, -r * 0.26);
    ctx.bezierCurveTo(r * 1.1, -r * 0.82, r * 1.15, r * 0.15, 0, r * 0.78);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Cute heart gloss highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.22, r * 0.18, r * 0.11, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawFloatingBlossom(ctx, r, color, secondaryColor) {
    const rgb = parseColor(color);
    const light = lightenRgb(rgb, 0.52);

    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((Math.PI * 2 * i) / 5);
      const grad = ctx.createRadialGradient(0, -r * 0.45, 1, 0, -r * 0.45, r * 0.62);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.38, rgbaString(light, 0.94));
      grad.addColorStop(1, color);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.48, r * 0.34, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Warm golden flower center
    ctx.fillStyle = secondaryColor || '#FFD972';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.27, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.arc(-r * 0.08, -r * 0.08, r * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawFourPointStar(ctx, size, color, withHalo) {
    if (withHalo) {
      const rgb = parseColor(color);
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.45);
      glow.addColorStop(0, rgbaString(rgb, 0.55));
      glow.addColorStop(1, rgbaString(rgb, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, size * 1.45, 0, Math.PI * 2);
      ctx.fill();
    }

    const inner = size * 0.28;
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.quadraticCurveTo(inner * 0.35, -inner * 0.35, size, 0);
    ctx.quadraticCurveTo(inner * 0.35, inner * 0.35, 0, size);
    ctx.quadraticCurveTo(-inner * 0.35, inner * 0.35, -size, 0);
    ctx.quadraticCurveTo(-inner * 0.35, -inner * 0.35, 0, -size);
    ctx.closePath();

    ctx.fillStyle = color;
    ctx.fill();

    // Bright pearl core
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ------------------------------------------------------------------------ */
  /* Hand-painted win line stroke                                             */
  /* ------------------------------------------------------------------------ */

  _getWinLineGeometry(wl) {
    const x1 = wl.p1.x - this._offsetX;
    const y1 = wl.p1.y - this._offsetY;
    const x2 = wl.p2.x - this._offsetX;
    const y2 = wl.p2.y - this._offsetY;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const nx = -uy;
    const ny = ux;

    // Extend brush tips slightly past outer cell centers for an artistic storybook flourish.
    const ext = Math.min(24, dist * 0.105);
    return {
      sx: x1 - ux * ext,
      sy: y1 - uy * ext,
      ex: x2 + ux * ext,
      ey: y2 + uy * ext,
      dist: dist + ext * 2,
      ux,
      uy,
      nx,
      ny,
    };
  }

  _sampleWinLinePoint(wl, u) {
    const geom = this._getWinLineGeometry(wl);
    const wave =
      Math.sin(u * Math.PI * 2.1 + wl.seed) * 2.1 +
      Math.sin(u * Math.PI * 4.5 + wl.seed * 1.7) * 0.85;
    const wobble = wave * Math.sin(u * Math.PI); // pin exact start & end gracefully
    return {
      x: geom.sx + (geom.ex - geom.sx) * u + geom.nx * wobble,
      y: geom.sy + (geom.ey - geom.sy) * u + geom.ny * wobble,
      nx: geom.nx,
      ny: geom.ny,
      dist: geom.dist,
    };
  }

  _drawWinLine(ctx, wl) {
    const eased = easeOutCubic(wl.progress);
    if (eased <= 0.005 || wl.alpha <= 0.01) return;

    const geom = this._getWinLineGeometry(wl);
    const steps = 28;
    const maxIndex = Math.max(2, Math.ceil(steps * eased));
    const baseHalfWidth = clamp(geom.dist * 0.032, 8.5, 13.5);

    const pts = [];
    for (let i = 0; i <= maxIndex; i++) {
      const localFrac = i / maxIndex;
      const u = localFrac * eased;
      const sample = this._sampleWinLinePoint(wl, u);

      // Organic hand-painted taper at entry & leading brush tip, plus gentle brush-pressure swell
      const startTaper = clamp(u / 0.14, 0.24, 1);
      const tipTaper =
        localFrac > 0.82 ? clamp((1 - localFrac) / 0.18, 0.24, 1) : 1;
      const pressure = 0.92 + 0.14 * Math.sin(u * Math.PI * 3.1 + wl.seed);

      pts.push({
        x: sample.x,
        y: sample.y,
        hw: baseHalfWidth * startTaper * tipTaper * pressure,
      });
    }

    const primaryRgb = parseColor(wl.color);
    const secondaryRgb = parseColor(wl.secondaryColor);
    const lightRgb = lightenRgb(primaryRgb, 0.56);

    ctx.save();
    ctx.globalAlpha = clamp(wl.alpha, 0, 1);

    // Layer 1: Soft watercolor / luminous outer aura
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i].x, pts[i].y);
      else ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.strokeStyle = rgbaString(secondaryRgb, 0.34);
    ctx.lineWidth = baseHalfWidth * 3.0;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Layer 2: Main tapered hand-painted brush / ribbon polygon
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const lx = p.x + geom.nx * p.hw;
      const ly = p.y + geom.ny * p.hw;
      if (i === 0) ctx.moveTo(lx, ly);
      else ctx.lineTo(lx, ly);
    }
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      const rx = p.x - geom.nx * p.hw;
      const ry = p.y - geom.ny * p.hw;
      ctx.lineTo(rx, ry);
    }
    ctx.closePath();

    const strokeGrad = ctx.createLinearGradient(geom.sx, geom.sy, geom.ex, geom.ey);
    strokeGrad.addColorStop(0, rgbaString(primaryRgb, 0.90));
    strokeGrad.addColorStop(0.5, rgbaString(lightenRgb(primaryRgb, 0.15), 0.96));
    strokeGrad.addColorStop(1, rgbaString(primaryRgb, 0.92));
    ctx.fillStyle = strokeGrad;
    ctx.fill();

    // Soft rounded paint caps at start & leading tip
    const first = pts[0];
    const last = pts[pts.length - 1];
    ctx.beginPath();
    ctx.arc(first.x, first.y, first.hw, 0, Math.PI * 2);
    ctx.arc(last.x, last.y, last.hw, 0, Math.PI * 2);
    ctx.fillStyle = rgbaString(primaryRgb, 0.92);
    ctx.fill();

    // Layer 3: Organic bristle streaks & glossy ribbon / watercolor edge highlights
    const bristleOffsets = [-0.46, 0.08, 0.48];
    const bristleWidths = [baseHalfWidth * 0.32, baseHalfWidth * 0.44, baseHalfWidth * 0.24];
    const bristleColors = [
      rgbaString(secondaryRgb, 0.42),
      rgbaString(lightRgb, 0.68),
      'rgba(255, 255, 255, 0.50)',
    ];

    for (let b = 0; b < bristleOffsets.length; b++) {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const off = p.hw * bristleOffsets[b];
        const bx = p.x + geom.nx * off;
        const by = p.y + geom.ny * off;
        if (i === 0) ctx.moveTo(bx, by);
        else ctx.lineTo(bx, by);
      }
      ctx.strokeStyle = bristleColors[b];
      ctx.lineWidth = bristleWidths[b];
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // Style-specific artistic texture accent
    if (wl.style === 'watercolor') {
      // Delicate hand-drawn watercolor / crayon edge grain along the stroke
      ctx.fillStyle = rgbaString(darkenRgb(primaryRgb, 0.15), 0.24);
      for (let i = 1; i < pts.length - 1; i += 2) {
        const p = pts[i];
        const side = i % 4 === 1 ? 1 : -1;
        const jitter = Math.sin(wl.seed + i * 2.7) * 2.5;
        ctx.beginPath();
        ctx.arc(
          p.x + geom.nx * (p.hw * 0.92 * side + jitter),
          p.y + geom.ny * (p.hw * 0.92 * side + jitter),
          2.1,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    } else if (wl.style === 'stars' || wl.style === 'sprinkles') {
      // Subtle pearly center sheen along ribbon / icing stroke
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const hx = p.x - geom.nx * p.hw * 0.22;
        const hy = p.y - geom.ny * p.hw * 0.22;
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
      ctx.lineWidth = Math.max(2, baseHalfWidth * 0.26);
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.restore();
  }

  /* ------------------------------------------------------------------------ */
  /* Pop feedback & helpers                                                   */
  /* ------------------------------------------------------------------------ */

  _spawnPopFeedback(c) {
    const cx = c.x;
    const cy = c.y;

    // Bright tiny flash at pop center
    this._pushParticle({
      kind: 'flash',
      x: cx,
      y: cy,
      radius: c.radius * 0.95,
      color: c.color,
      age: 0,
      life: 0.18,
      alpha: 0.85,
    });

    // Crisp double ripple ring
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: c.radius * 0.72,
      maxRadius: c.radius * 2.25,
      lineWidth: 3.2,
      color: c.color,
      age: 0,
      life: 0.34,
      alpha: 0.86,
    });
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: c.radius * 0.45,
      maxRadius: c.radius * 1.60,
      lineWidth: 2.2,
      color: '#FFFFFF',
      age: 0,
      life: 0.26,
      alpha: 0.90,
    });

    // Crisp silent-tactile storybook pop-rays ("POP!" visual burst)
    const rayCount = 6;
    const rayOffset = rand(0, Math.PI / rayCount);
    for (let i = 0; i < rayCount; i++) {
      const angle = (Math.PI * 2 * i) / rayCount + rayOffset;
      this._pushParticle({
        kind: 'ray',
        x: cx,
        y: cy,
        angle,
        innerStart: c.radius * 0.78,
        innerEnd: c.radius * 1.72,
        length: Math.max(9, c.radius * 0.42),
        lineWidth: 2.8,
        color: i % 2 === 0 ? '#FFFFFF' : c.color,
        age: 0,
        life: 0.24,
        alpha: 0.92,
      });
    }

    // Juicy mini-burst of droplets & tiny stars
    const count = 12;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + rand(-0.22, 0.22);
      const speed = rand(72, 168);
      const isStar = i % 2 === 0;
      this._pushParticle({
        kind: isStar ? 'star' : 'droplet',
        x: cx + Math.cos(angle) * (c.radius * 0.32),
        y: cy + Math.sin(angle) * (c.radius * 0.32),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(10, 32),
        drag: 0.91,
        gravity: 95,
        size: isStar ? rand(5.2, 9.2) : rand(3.5, 6.2),
        rotation: rand(0, Math.PI * 2),
        rotSpeed: rand(-6, 6),
        twinklePhase: rand(0, Math.PI * 2),
        color:
          i % 3 === 0 ? '#FFFFFF' : i % 3 === 1 ? c.color : c.secondaryColor,
        age: 0,
        life: rand(0.34, 0.56),
        alpha: 0.96,
      });
    }
  }

  _pickCelebrationKind(style, index) {
    // Keep ~55% iridescent soap bubbles across all themes because 5-year-olds love popping them!
    if (index % 9 < 5) return 'bubble';
    if (style === 'petals') return index % 2 === 0 ? 'petal' : 'heart';
    if (style === 'stars') return index % 3 === 0 ? 'heart' : 'star';
    if (style === 'watercolor') return index % 2 === 0 ? 'star' : 'heart';
    if (style === 'sprinkles') return index % 2 === 0 ? 'heart' : 'star';
    return 'star';
  }

  _normalizeStyle(style) {
    if (
      style === 'petals' ||
      style === 'stars' ||
      style === 'watercolor' ||
      style === 'sprinkles'
    ) {
      return style;
    }
    return 'petals';
  }

  _buildPalette(style, accentColor) {
    const base = [...(DEFAULT_PALETTES[style] || DEFAULT_PALETTES.petals)];
    const tc = this._theme.colors || {};
    if (accentColor) base.unshift(accentColor);
    else if (tc.accent) base.unshift(tc.accent);
    if (tc.p1 && !base.includes(tc.p1)) base.push(tc.p1);
    if (tc.p2 && !base.includes(tc.p2)) base.push(tc.p2);
    return base;
  }

  _pushParticle(particle) {
    if (this._particles.length >= MAX_PARTICLES) {
      this._particles.shift();
    }
    this._particles.push(particle);
  }
}

export default FXEngine;
