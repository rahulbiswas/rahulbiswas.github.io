/**
 * Pure-silent High-DPI Kawaii Canvas FX Engine for Ellie's Tic-Tac-Toe.
 *
 * Renders pastel kawaii hearts, 4-point stars, sugar sparkles, a sweeping pastel
 * satin-ribbon win stroke, and poppable iridescent bubbles, hearts, and stars.
 * 100% silent, zero external dependencies, auto-pauses RAF when idle or hidden.
 */

const MAX_PARTICLES = 200;
const MIN_POP_HIT_RADIUS = 38;
const WIN_LINE_DURATION = 0.42;
const WIN_LINE_FADE_DURATION = 0.22;

const KAWAII_PALETTE = [
  '#F47EA6', // strawberry milk pink
  '#6AC6B1', // pastel mint
  '#FFD875', // buttercream gold
  '#FFAAC9', // cotton candy blush
  '#D6B4FF', // pastel lavender
  '#FFF8F1', // warm cream
];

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

function parseColor(colorStr) {
  if (typeof colorStr !== 'string') {
    return { r: 255, g: 133, b: 179 };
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

  return { r: 255, g: 133, b: 179 };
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

    // Keep settled static graphics (such as a completed win line) crisp on resize.
    if (!this._rafId && this._winLine) {
      this._render();
    }
  }

  /**
   * Spawns a tactile kawaii burst of pastel hearts, 4-point stars, and sugar sparkles.
   * @param {number} x Viewport X in CSS pixels.
   * @param {number} y Viewport Y in CSS pixels.
   * @param {{ color?: string, count?: number }} [options]
   */
  burstAt(x, y, { color, count = 16 } = {}) {
    if (this._destroyed || !this._ctx) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    const cx = x - this._offsetX;
    const cy = y - this._offsetY;
    const mainColor = color || KAWAII_PALETTE[0];
    const softTint = rgbaString(lightenRgb(parseColor(mainColor), 0.48), 1);
    const palette = [mainColor, softTint, '#FFE082', '#FFF6EA', '#FFB3D1'];
    const total = clamp(Math.round(count || 16), 6, 40);

    // Soft pastel landing rings right under the placed piece
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 10,
      maxRadius: 48,
      lineWidth: 3.0,
      color: mainColor,
      age: 0,
      life: 0.30,
      alpha: 0.56,
    });
    this._pushParticle({
      kind: 'ring',
      x: cx,
      y: cy,
      radius: 6,
      maxRadius: 30,
      lineWidth: 2.0,
      color: '#FFFFFF',
      age: 0,
      life: 0.22,
      alpha: 0.54,
    });

    const heartCount = Math.max(3, Math.round(total * 0.42));
    const starCount = Math.max(3, Math.round(total * 0.33));
    const sparkleCount = Math.max(2, total - heartCount - starCount);

    // Chubby floating pastel kawaii hearts
    for (let i = 0; i < heartCount; i++) {
      const angle = (Math.PI * 2 * i) / heartCount + rand(-0.28, 0.28);
      const speed = rand(56, 138);
      this._pushParticle({
        kind: 'heart',
        x: cx + Math.cos(angle) * 4,
        y: cy + Math.sin(angle) * 4,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(22, 46),
        drag: 0.92,
        gravity: 64,
        swayPhase: rand(0, Math.PI * 2),
        swaySpeed: rand(4.5, 7.5),
        size: rand(7.0, 11.2),
        rotation: rand(-0.35, 0.35),
        rotSpeed: rand(-1.8, 1.8),
        color: i % 2 === 0 ? mainColor : pick(palette),
        age: 0,
        life: rand(0.56, 0.88),
        alpha: 0.95,
      });
    }

    // Twinkling 4-point kawaii stars
    for (let i = 0; i < starCount; i++) {
      const angle = (Math.PI * 2 * i) / starCount + rand(-0.32, 0.32);
      const speed = rand(66, 155);
      this._pushParticle({
        kind: 'star',
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(14, 34),
        drag: 0.91,
        gravity: 52,
        size: rand(5.8, 10.6),
        rotation: rand(0, Math.PI),
        rotSpeed: rand(-3.8, 3.8),
        twinklePhase: rand(0, Math.PI * 2),
        color: i % 2 === 0 ? '#FFE082' : i % 3 === 0 ? '#FFFFFF' : mainColor,
        age: 0,
        life: rand(0.46, 0.78),
        alpha: 0.96,
      });
    }

    // Tiny sugar sparkles drifting softly outward
    for (let i = 0; i < sparkleCount; i++) {
      const angle = rand(0, Math.PI * 2);
      const speed = rand(36, 118);
      this._pushParticle({
        kind: 'sparkle',
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(10, 26),
        drag: 0.93,
        gravity: 34,
        size: rand(2.4, 4.6),
        twinklePhase: rand(0, Math.PI * 2),
        color: pick(palette),
        age: 0,
        life: rand(0.42, 0.74),
        alpha: 0.92,
      });
    }

    this._ensureLoop();
  }

  /**
   * Animates a smooth kawaii pastel ribbon/brush stroke sweeping from p1 to p2
   * over ~420ms and keeps it crisp on screen until `clearWinLine()` is called.
   * @param {{ x: number, y: number }} p1 Start viewport coordinate.
   * @param {{ x: number, y: number }} p2 End viewport coordinate.
   * @param {{ color?: string, secondaryColor?: string }} [options]
   */
  setWinLine(p1, p2, { color, secondaryColor } = {}) {
    if (this._destroyed || !this._ctx) return;
    if (!p1 || !p2 || !Number.isFinite(p1.x) || !Number.isFinite(p2.x)) return;

    const primary = color || '#FF7AA8';
    const secondary = secondaryColor || '#FFD875';

    this._winLine = {
      p1: { x: p1.x, y: p1.y },
      p2: { x: p2.x, y: p2.y },
      color: primary,
      secondaryColor: secondary,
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
   * Updates win line viewport coordinates smoothly on resize so it never misaligns.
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
   * Launches joyful floating, bobbing poppable iridescent kawaii bubbles, hearts, and stars.
   * @param {{ colors?: string[], count?: number }} [options]
   */
  launchCelebration({ colors, count = 28 } = {}) {
    if (this._destroyed || !this._ctx) return;

    if (!this._width || !this._height) {
      this.resize();
    }

    const w = this._width || 400;
    const h = this._height || 700;
    const palette =
      Array.isArray(colors) && colors.length > 0 ? colors : KAWAII_PALETTE;
    const total = clamp(Math.round(count || 28), 8, 48);

    this._celebrations = [];

    for (let i = 0; i < total; i++) {
      const lane = (i + 0.5) / total;
      const baseX = clamp(
        w * (0.07 + lane * 0.86) + rand(-w * 0.04, w * 0.04),
        34,
        Math.max(34, w - 34)
      );

      // First wave spawns in lower viewport so Ellie can pop bubbles right away.
      const startY =
        i < Math.min(8, Math.floor(total * 0.28))
          ? rand(h * 0.66, h * 0.96)
          : h + rand(12, 340);

      // ~55% iridescent soap bubbles, ~25% plump pastel hearts, ~20% chubby stars
      const mod = i % 9;
      const kind = mod < 5 ? 'bubble' : mod < 7 ? 'heart' : 'star';
      const radius = kind === 'bubble' ? rand(23, 33) : rand(20, 28);

      const c1 = palette[i % palette.length];
      const c2 = palette[(i + 2) % palette.length];

      this._celebrations.push({
        kind,
        x: baseX,
        y: startY,
        baseX,
        vy: -rand(44, 80),
        swayAmp: rand(12, 26),
        swaySpeed: rand(1.1, 2.2),
        swayPhase: rand(0, Math.PI * 2),
        wobblePhase: rand(0, Math.PI * 2),
        wobbleSpeed: rand(2.2, 3.6),
        radius,
        hitRadius: Math.max(radius + 14, MIN_POP_HIT_RADIUS),
        rotation: rand(-0.32, 0.32),
        rotSpeed: kind === 'bubble' ? rand(-0.2, 0.2) : rand(-1.0, 1.0),
        color: c1,
        secondaryColor: c2,
        hue: (i * 47 + rand(-12, 12) + 360) % 360,
        age: 0,
        fadeIn: rand(0.24, 0.40),
      });
    }

    this._ensureLoop();
  }

  /**
   * Checks whether a pointer tap at viewport `(x, y)` hits a floating celebration
   * particle (`>= 38px` hit radius). Pops it with a sparkly ripple & burst on hit.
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
    if (this._destroyed || !this._ctx || this._isHidden()) return;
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
    // 1. Win-line sweep or fade-out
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

        // Emit twinkling kawaii trail sparkles from the moving ribbon tip
        wl.trailTimer += dt;
        while (wl.trailTimer >= 0.022) {
          wl.trailTimer -= 0.022;
          const tip = this._sampleWinLinePoint(wl, easeOutCubic(wl.progress));
          if (tip) {
            this._pushParticle({
              kind: Math.random() < 0.65 ? 'star' : 'sparkle',
              x: tip.x + rand(-7, 7),
              y: tip.y + rand(-7, 7),
              vx: rand(-34, 34),
              vy: rand(-42, 16),
              drag: 0.91,
              gravity: 26,
              size: rand(4, 8),
              rotation: rand(0, Math.PI * 2),
              rotSpeed: rand(-4, 4),
              twinklePhase: rand(0, Math.PI * 2),
              color:
                Math.random() < 0.45
                  ? '#FFF9EE'
                  : Math.random() < 0.5
                    ? wl.color
                    : '#FFE082',
              age: 0,
              life: rand(0.32, 0.58),
              alpha: 0.95,
            });
          }
        }

        // Sparkle flourish as the pastel ribbon finishes its sweep
        if (wl.progress >= 1 && !wl.flourished) {
          wl.flourished = true;
          const endTip = this._sampleWinLinePoint(wl, 1);
          if (endTip) {
            for (let k = 0; k < 7; k++) {
              const angle = (Math.PI * 2 * k) / 7 + rand(-0.2, 0.2);
              const speed = rand(46, 104);
              this._pushParticle({
                kind: 'star',
                x: endTip.x,
                y: endTip.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 12,
                drag: 0.91,
                gravity: 28,
                size: rand(5.5, 9.5),
                rotation: rand(0, Math.PI * 2),
                rotSpeed: rand(-5, 5),
                twinklePhase: rand(0, Math.PI * 2),
                color: k % 2 === 0 ? '#FFE082' : wl.color,
                age: 0,
                life: rand(0.42, 0.68),
                alpha: 0.98,
              });
            }
          }
        }
      }
    }

    // 2. Floating poppable celebration bubbles, hearts, and stars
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

    // 3. Burst, trail, and pop particles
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

        if (p.kind === 'heart' && p.swaySpeed) {
          p.swayPhase += p.swaySpeed * dt;
          p.x += Math.sin(p.swayPhase) * 20 * dt;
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

    if (this._winLine) {
      this._drawWinLine(ctx, this._winLine);
    }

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

    if (p.kind === 'heart') {
      const s = p.size * (1 - t * 0.22);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      this._drawGlossyHeart(ctx, s, p.color);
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
      const twinkle = 0.72 + 0.28 * Math.sin(p.twinklePhase);
      const s = p.size * twinkle * (1 - t * 0.22);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      this._drawFourPointStar(ctx, s, p.color);
      ctx.restore();
      return;
    }

    ctx.restore();
  }

  _drawCelebration(ctx, c) {
    if (c.y - c.radius > this._height + 40) return;

    const fadeIn = clamp(c.age / c.fadeIn, 0, 1);
    const topFade =
      c.y < 70 ? clamp((c.y + c.radius) / (70 + c.radius), 0, 1) : 1;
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
    } else if (c.kind === 'heart') {
      ctx.rotate(Math.sin(c.swayPhase) * 0.16);
      this._drawGlossyHeart(ctx, c.radius * 0.9, c.color);
    } else {
      ctx.rotate(c.rotation);
      this._drawPlumpStar(ctx, c.radius * 0.92, c.color, c.secondaryColor);
    }

    ctx.restore();
  }

  _drawIridescentBubble(ctx, r, hue, tintColor) {
    const tint = parseColor(tintColor);

    const bodyGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.32, r * 0.08, 0, 0, r);
    bodyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.56)');
    bodyGrad.addColorStop(0.58, rgbaString(tint, 0.14));
    bodyGrad.addColorStop(0.84, `hsla(${hue}, 92%, 80%, 0.38)`);
    bodyGrad.addColorStop(1, `hsla(${(hue + 68) % 360}, 95%, 82%, 0.64)`);

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    const rimGrad = ctx.createLinearGradient(-r, -r, r, r);
    rimGrad.addColorStop(0, `hsla(${hue}, 95%, 85%, 0.90)`);
    rimGrad.addColorStop(0.5, `hsla(${(hue + 115) % 360}, 92%, 84%, 0.80)`);
    rimGrad.addColorStop(1, `hsla(${(hue + 225) % 360}, 95%, 86%, 0.90)`);
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = 2.1;
    ctx.stroke();

    // Glossy window highlight arc
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.90)';
    ctx.lineWidth = Math.max(2.4, r * 0.13);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, Math.PI * 1.12, Math.PI * 1.44);
    ctx.stroke();

    // Specular pearl dot
    ctx.fillStyle = 'rgba(255, 255, 255, 0.76)';
    ctx.beginPath();
    ctx.arc(r * 0.38, r * 0.38, Math.max(2, r * 0.095), 0, Math.PI * 2);
    ctx.fill();
  }

  _drawGlossyHeart(ctx, r, color) {
    const rgb = parseColor(color);
    const light = lightenRgb(rgb, 0.52);

    const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 1, 0, 0, r * 1.2);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.35, rgbaString(light, 0.96));
    grad.addColorStop(1, color);

    ctx.beginPath();
    ctx.moveTo(0, r * 0.78);
    ctx.bezierCurveTo(-r * 1.16, r * 0.15, -r * 1.1, -r * 0.84, 0, -r * 0.24);
    ctx.bezierCurveTo(r * 1.1, -r * 0.84, r * 1.16, r * 0.15, 0, r * 0.78);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    if (r >= 10) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Cute kawaii shine pill
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.22, r * 0.19, r * 0.11, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawPlumpStar(ctx, r, color, secondaryColor) {
    const rgb = parseColor(color);
    const light = lightenRgb(rgb, 0.58);

    const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.35);
    glow.addColorStop(0, rgbaString(light, 0.50));
    glow.addColorStop(1, rgbaString(light, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.35, 0, Math.PI * 2);
    ctx.fill();

    const spikes = 5;
    const outer = r;
    const inner = r * 0.52;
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
    ctx.strokeStyle = secondaryColor || 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
    ctx.beginPath();
    ctx.arc(-r * 0.16, -r * 0.18, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawFourPointStar(ctx, size, color) {
    const rgb = parseColor(color);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.45);
    glow.addColorStop(0, rgbaString(rgb, 0.52));
    glow.addColorStop(1, rgbaString(rgb, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, size * 1.45, 0, Math.PI * 2);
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

    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ------------------------------------------------------------------------ */
  /* Kawaii pastel ribbon/brush win line                                      */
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

    const ext = Math.min(24, dist * 0.105);
    return {
      sx: x1 - ux * ext,
      sy: y1 - uy * ext,
      ex: x2 + ux * ext,
      ey: y2 + uy * ext,
      dist: dist + ext * 2,
      nx,
      ny,
    };
  }

  _sampleWinLinePoint(wl, u) {
    const geom = this._getWinLineGeometry(wl);
    const wave =
      Math.sin(u * Math.PI * 2.1 + wl.seed) * 1.9 +
      Math.sin(u * Math.PI * 4.5 + wl.seed * 1.7) * 0.75;
    const wobble = wave * Math.sin(u * Math.PI);
    return {
      x: geom.sx + (geom.ex - geom.sx) * u + geom.nx * wobble,
      y: geom.sy + (geom.ey - geom.sy) * u + geom.ny * wobble,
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

      const startTaper = clamp(u / 0.14, 0.28, 1);
      const tipTaper =
        localFrac > 0.82 ? clamp((1 - localFrac) / 0.18, 0.28, 1) : 1;
      const pressure = 0.94 + 0.10 * Math.sin(u * Math.PI * 3.0 + wl.seed);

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

    // 1. Soft pastel luminous aura
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i].x, pts[i].y);
      else ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.strokeStyle = rgbaString(secondaryRgb, 0.38);
    ctx.lineWidth = baseHalfWidth * 3.0;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 2. Tapered satin ribbon / brush body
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
      ctx.lineTo(p.x - geom.nx * p.hw, p.y - geom.ny * p.hw);
    }
    ctx.closePath();

    const strokeGrad = ctx.createLinearGradient(geom.sx, geom.sy, geom.ex, geom.ey);
    strokeGrad.addColorStop(0, rgbaString(primaryRgb, 0.92));
    strokeGrad.addColorStop(0.5, rgbaString(lightenRgb(primaryRgb, 0.16), 0.97));
    strokeGrad.addColorStop(1, rgbaString(primaryRgb, 0.92));
    ctx.fillStyle = strokeGrad;
    ctx.fill();

    // Rounded satin caps at start & leading tip
    const first = pts[0];
    const last = pts[pts.length - 1];
    ctx.beginPath();
    ctx.arc(first.x, first.y, first.hw, 0, Math.PI * 2);
    ctx.arc(last.x, last.y, last.hw, 0, Math.PI * 2);
    ctx.fillStyle = rgbaString(primaryRgb, 0.94);
    ctx.fill();

    // 3. Soft blush inner glow + glossy white ribbon highlight sheen
    const ribbonStreaks = [
      { offset: 0.12, width: baseHalfWidth * 0.42, color: rgbaString(lightRgb, 0.65) },
      { offset: -0.26, width: Math.max(2, baseHalfWidth * 0.28), color: 'rgba(255, 255, 255, 0.68)' },
    ];
    for (const streak of ribbonStreaks) {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const sx = p.x + geom.nx * p.hw * streak.offset;
        const sy = p.y + geom.ny * p.hw * streak.offset;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.strokeStyle = streak.color;
      ctx.lineWidth = streak.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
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

    // Bright pastel flash at pop center
    this._pushParticle({
      kind: 'flash',
      x: cx,
      y: cy,
      radius: c.radius * 0.95,
      color: c.color,
      age: 0,
      life: 0.18,
      alpha: 0.86,
    });

    // Crisp double ripple rings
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
      alpha: 0.88,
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

    // 6 crisp kawaii silent pop-rays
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

    // 12 bursting mini pastel hearts, 4-point stars, and sugar sparkles
    const count = 12;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + rand(-0.22, 0.22);
      const speed = rand(70, 162);
      const kind = i % 3 === 0 ? 'heart' : i % 3 === 1 ? 'star' : 'sparkle';
      this._pushParticle({
        kind,
        x: cx + Math.cos(angle) * (c.radius * 0.32),
        y: cy + Math.sin(angle) * (c.radius * 0.32),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(10, 32),
        drag: 0.91,
        gravity: 88,
        swayPhase: rand(0, Math.PI * 2),
        swaySpeed: kind === 'heart' ? rand(4, 7) : 0,
        size: kind === 'heart' ? rand(6.0, 8.8) : kind === 'star' ? rand(5.2, 9.0) : rand(2.6, 4.5),
        rotation: rand(0, Math.PI * 2),
        rotSpeed: kind === 'heart' ? rand(-2.5, 2.5) : rand(-6, 6),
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
