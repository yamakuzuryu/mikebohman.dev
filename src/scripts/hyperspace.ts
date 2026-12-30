/*!
 * hyperspace.ts — Star Wars-style hyperspace background (Canvas 2D, zero dependencies)
 *
 *   const hs = new Hyperspace(document.querySelector('canvas'), { autoStart: true });
 *   hs.enter();   // jump to lightspeed -> tunnel
 *   hs.exit();    // drop back out to open space
 *   hs.toggle();
 *   hs.destroy();
 *
 * States: 'idle' -> 'entering' -> 'tunnel' -> 'exiting' -> 'idle'
 * Every transition is interruptible: calling enter()/exit() mid-jump reverses smoothly.
 */
type HyperspaceState = 'idle' | 'entering' | 'tunnel' | 'exiting';

interface HyperspaceOptions {
  autoStart: boolean;
  autoStartDelay: number;
  startInTunnel: boolean;
  enterDuration: number;
  exitDuration: number;
  starDensity: number;
  cursorStrength: number;
  idleSpeed: number;
  warpSpeed: number;
  streakLength: number;
  trail: number;
  shake: number;
  tunnelBloom: number;
  flashIntensity: number;
  flashDecay: number;
  driftRotation: number;
  swirlSpeed: number;
  swirlOpacity: number;
  ringSpeed: number;
  ringOpacity: number;
  glow: number;
  background: string;
  starColor: string;
  starHueSpread: number;
  tunnelDeep: string;
  tunnelMid: string;
  tunnelLight: string;
  flashColor: string;
  onStateChange: ((state: HyperspaceState) => void) | null;
}

export const Hyperspace = (() => {
  'use strict';

  type Triple = [number, number, number];

  const TAU = Math.PI * 2;
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const smoothstep = (a: number, b: number, v: number) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const hexToRgb = (hex: string): Triple => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const mix = (a: Triple, b: Triple, t: number): Triple => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const rgba = (c: Triple, a: number) =>
    'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + a.toFixed(3) + ')';
  const rgbToHsl = ([r, g, b]: Triple): Triple => {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const l = (max + min) / 2;
    if (!d) return [0, 0, l * 100];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, s * 100, l * 100];
  };
  const approach = (v: number, target: number, step: number) =>
    v < target ? Math.min(target, v + step) : Math.max(target, v - step);

  const DEFAULTS: HyperspaceOptions = {
    autoStart: true,        // jump to hyperspace shortly after load
    autoStartDelay: 500,    // ms
    startInTunnel: false,   // boot already at lightspeed (arriving mid-jump); call exit() to drop out
    enterDuration: 2.6,     // s, idle -> lightspeed
    exitDuration: 1.8,      // s, lightspeed -> idle
    starDensity: 1,         // multiplier on the star count
    cursorStrength: 0.09,   // how far the vanishing point follows the cursor (fraction of min(w, h))
    idleSpeed: 0.035,       // star drift speed in open space
    warpSpeed: 2.4,         // star speed at lightspeed
    streakLength: 1.7,      // star tail length at lightspeed (fraction of depth)
    trail: 0.72,            // motion-blur persistence at lightspeed (0 = none, 1 = max)
    shake: 1.2,             // camera shake at lightspeed, px
    tunnelBloom: 1.6,       // s, tunnel fades in after the jump
    flashIntensity: 1,      // multiplier on the whiteout flash
    flashDecay: 1.4,        // flash fade-out rate (1/s)
    driftRotation: 0.2,     // star field roll speed in the tunnel, rad/s
    swirlSpeed: 0.45,       // spin speed of the swirl arms, rad/s
    swirlOpacity: 0.28,     // brightness of the swirl arms
    ringSpeed: 0.32,        // tunnel ring travel speed
    ringOpacity: 1,         // multiplier on ring brightness
    glow: 1,                // multiplier on the tunnel core glow
    background: '#02040c',  // space
    starColor: '#5a95f6',   // star tint at lightspeed (open-space stars stay near-white)
    starHueSpread: 45,      // degrees of hue variation between stars
    tunnelDeep: '#285ae6',  // outer glow, swirl edges, ring halo
    tunnelMid: '#82b9ff',   // glow body
    tunnelLight: '#aad2ff', // swirl arms, ring cores, hot center
    flashColor: '#bedcff',  // tint of the whiteout flash
    onStateChange: null,    // (state) => void
  };

  const DEPTH = 1;          // far plane; stars spawn here
  const NEAR = 0.025;       // recycle stars that get closer than this
  const MAX_STARS = 1800;
  const MIN_TAIL = 1.5;     // px, shortest star tail we'll draw
  const RINGS = 14;
  const ARMS = 9;
  const LAYER_SCALE = 4;    // swirl layer is rendered at 1/4 resolution (it's soft anyway)

  class Hyperspace {
    static DEFAULTS: HyperspaceOptions;

    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    opts: HyperspaceOptions;
    reducedMotion: boolean;
    wantWarp: boolean;
    warp: number;
    tunnel: number;
    flash: number;
    state: HyperspaceState;
    e: number;
    angle: number;
    spin: number;
    ringPhase: number;
    mouse: { x: number; y: number };
    off: { x: number; y: number };
    xs: Float32Array;
    ys: Float32Array;
    zs: Float32Array;
    hues: Float32Array;
    count: number;
    arms: { pos: number; a: number }[];
    layer: HTMLCanvasElement;
    layerCtx: CanvasRenderingContext2D;
    hasConic: boolean;

    // assigned by _applyColors() and _resize(), both called from the constructor
    col!: Record<'bg' | 'deep' | 'mid' | 'light' | 'core' | 'halo' | 'flash' | 'star', Triple>;
    W!: number;
    H!: number;
    dpr!: number;
    F!: number;
    maxR!: number;

    private _last: number;
    private _raf: number;
    private _startTimer?: number;

    constructor(canvas: HTMLCanvasElement, options?: Partial<HyperspaceOptions>) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d')!;
      this.opts = Object.assign({}, DEFAULTS, options);

      this._applyColors();

      this.reducedMotion =
        typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

      // animation state
      this.wantWarp = false;
      this.warp = 0;       // 0 = open space, 1 = full lightspeed (linear progress)
      this.tunnel = 0;     // 0..1 tunnel visuals, blooms in after the jump completes
      this.flash = 0;
      this.state = 'idle';
      this.e = 0;          // eased warp, recomputed every frame
      if (this.opts.startInTunnel) {
        this.wantWarp = true;
        this.warp = 1;
        this.tunnel = 1;
        this.e = 1;
        this.state = 'tunnel';
      }
      this.angle = 0;
      this.spin = 0;
      this.ringPhase = 0;
      this.mouse = { x: 0, y: 0 };  // target, -1..1 from screen center
      this.off = { x: 0, y: 0 };    // smoothed

      // star field (struct-of-arrays)
      this.xs = new Float32Array(MAX_STARS);
      this.ys = new Float32Array(MAX_STARS);
      this.zs = new Float32Array(MAX_STARS);
      this.hues = new Float32Array(MAX_STARS);
      this.count = 0;

      // irregular swirl arms so the tunnel doesn't look like a pinwheel
      this.arms = Array.from({ length: ARMS }, (_, k) => ({
        pos: (k + (Math.random() - 0.5) * 0.5) / ARMS,
        a: 0.35 + Math.random() * 0.65,
      })).sort((p, q) => p.pos - q.pos);

      this.layer = document.createElement('canvas');
      this.layerCtx = this.layer.getContext('2d')!;
      this.hasConic = typeof this.layerCtx.createConicGradient === 'function';

      this._frame = this._frame.bind(this);
      this._onMove = this._onMove.bind(this);
      this._onResize = this._onResize.bind(this);

      this._resize();
      for (let i = 0; i < MAX_STARS; i++) this._spawn(i, false);

      window.addEventListener('pointermove', this._onMove, { passive: true });
      window.addEventListener('resize', this._onResize);

      this._last = performance.now();
      this._raf = requestAnimationFrame(this._frame);

      if (this.opts.autoStart && !this.reducedMotion) {
        this._startTimer = setTimeout(() => this.enter(), this.opts.autoStartDelay);
      }
    }

    // ---- public API -------------------------------------------------------

    enter() {
      this.wantWarp = true;
      this._emit();
    }

    exit() {
      if (this.wantWarp && this.tunnel > 0.5) this.flash = Math.max(this.flash, 0.5);
      this.wantWarp = false;
      this._emit();
    }

    toggle() {
      this.wantWarp ? this.exit() : this.enter();
    }

    get inHyperspace() {
      return this.wantWarp;
    }

    // Change an option live. Options that feed cached values are re-applied.
    set<K extends keyof HyperspaceOptions>(key: K, value: HyperspaceOptions[K]) {
      if (!(key in DEFAULTS)) return;
      this.opts[key] = value;
      if (key === 'starDensity') this._resize();
      else if (typeof value === 'string') this._applyColors();
    }

    destroy() {
      clearTimeout(this._startTimer);
      cancelAnimationFrame(this._raf);
      window.removeEventListener('pointermove', this._onMove);
      window.removeEventListener('resize', this._onResize);
    }

    // ---- internals --------------------------------------------------------

    // parse the color options once, not per frame
    private _applyColors() {
      const o = this.opts;
      const white: Triple = [255, 255, 255];
      const deep = hexToRgb(o.tunnelDeep);
      const mid = hexToRgb(o.tunnelMid);
      const light = hexToRgb(o.tunnelLight);
      this.col = {
        bg: hexToRgb(o.background),
        deep,
        mid,
        light,
        core: mix(light, white, 0.62),
        halo: mix(deep, mid, 0.3),
        flash: hexToRgb(o.flashColor),
        star: rgbToHsl(hexToRgb(o.starColor)),
      };
    }

    private _emit() {
      const s: HyperspaceState = this.wantWarp
        ? this.warp >= 1 ? 'tunnel' : 'entering'
        : this.warp <= 0 ? 'idle' : 'exiting';
      if (s === this.state) return;
      this.state = s;
      if (typeof this.opts.onStateChange === 'function') this.opts.onStateChange(s);
    }

    private _onMove(e: PointerEvent) {
      this.mouse.x = clamp((e.clientX / this.W - 0.5) * 2, -1, 1);
      this.mouse.y = clamp((e.clientY / this.H - 0.5) * 2, -1, 1);
    }

    private _onResize() {
      this._resize();
    }

    private _resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = (this.W = window.innerWidth);
      const H = (this.H = window.innerHeight);
      this.canvas.width = Math.round(W * dpr);
      this.canvas.height = Math.round(H * dpr);
      this.dpr = dpr;
      this.F = Math.max(W, H) * 0.5;                       // focal length in px
      this.maxR = Math.hypot(W, H) * 0.5 * 1.2;            // recycle radius
      this.count = clamp(Math.round((W * H) / 2200 * this.opts.starDensity), 250, MAX_STARS);

      // swirl layer covers 1.4x the viewport so the cursor can shift it without exposing edges
      this.layer.width = Math.ceil((W * 1.4) / LAYER_SCALE);
      this.layer.height = Math.ceil((H * 1.4) / LAYER_SCALE);

      this.ctx.fillStyle = this.opts.background;
      this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    private _spawn(i: number, far: boolean) {
      const a = Math.random() * TAU;
      const r = 0.03 + Math.pow(Math.random(), 1.4) * 1.15;
      this.xs[i] = Math.cos(a) * r;
      this.ys[i] = Math.sin(a) * r;
      this.zs[i] = far ? DEPTH : NEAR + Math.random() * (DEPTH - NEAR);
      this.hues[i] = Math.random();   // 0..1 position within the hue spread
    }

    private _frame(now: number) {
      this._raf = requestAnimationFrame(this._frame);
      const dt = Math.min(0.05, (now - this._last) / 1000) || 0.016;
      this._last = now;
      this._update(dt);
      this._draw();
    }

    private _update(dt: number) {
      const o = this.opts;
      const prev = this.warp;

      if (this.wantWarp) {
        this.warp = approach(this.warp, 1, dt / o.enterDuration);
        if (prev < 1 && this.warp >= 1) this.flash = o.flashIntensity;
      } else {
        this.warp = approach(this.warp, 0, dt / o.exitDuration);
      }

      const tunnelOn = this.wantWarp && this.warp >= 1;
      this.tunnel = approach(this.tunnel, tunnelOn ? 1 : 0, dt / (tunnelOn ? o.tunnelBloom : 0.5));
      this.flash = Math.max(0, this.flash - dt * o.flashDecay);
      this._emit();

      // exponential-ish ramp: crawls at first, then slams to lightspeed
      this.e = Math.pow(this.warp, 2.5);

      const k = 1 - Math.exp(-dt * 3);
      this.off.x += (this.mouse.x - this.off.x) * k;
      this.off.y += (this.mouse.y - this.off.y) * k;

      this.angle += dt * (0.008 + o.driftRotation * this.tunnel);
      this.spin += dt * o.swirlSpeed * this.tunnel;
      this.ringPhase = (this.ringPhase + dt * o.ringSpeed * this.tunnel) % 1;

      const vz = lerp(o.idleSpeed, o.warpSpeed, this.e);
      const zs = this.zs;
      for (let i = 0; i < this.count; i++) zs[i] -= vz * dt;
    }

    private _draw() {
      const { ctx, W, H, F, e, tunnel: t } = this;
      const o = this.opts;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // vanishing point follows the cursor, with a little camera shake at speed
      const shift = Math.min(W, H) * o.cursorStrength;
      const shake = e * o.shake;
      const sx0 = this.off.x * shift;
      const sy0 = this.off.y * shift;
      const vx = W / 2 + sx0 + (Math.random() - 0.5) * shake;
      const vy = H / 2 + sy0 + (Math.random() - 0.5) * shake;

      // 1. background; partial clear at speed leaves motion-blur trails
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = rgba(this.col.bg, lerp(1, 1 - o.trail, e));
      ctx.fillRect(0, 0, W, H);

      ctx.globalCompositeOperation = 'lighter';

      // 2. tunnel: swirling light arms + core glow
      if (t > 0.002) {
        if (this.hasConic) this._drawSwirl(vx, vy, t);

        const R = Math.max(W, H) * 0.45;
        const g = ctx.createRadialGradient(vx, vy, 0, vx, vy, R);
        const col = this.col;
        g.addColorStop(0, rgba(col.core, clamp(0.85 * t * o.glow, 0, 1)));
        g.addColorStop(0.12, rgba(col.mid, clamp(0.45 * t * o.glow, 0, 1)));
        g.addColorStop(0.5, rgba(col.deep, clamp(0.14 * t * o.glow, 0, 1)));
        g.addColorStop(1, rgba(col.deep, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);

        this._drawRings(vx, vy, sx0, sy0, t * o.ringOpacity);
      }

      // 3. stars / streaks, rotated about the vanishing point
      this._drawStars(vx, vy);

      // 4. build-up whiteout before the jump completes, plus the flash itself
      const white = clamp(smoothstep(0.7, 1, this.warp) * (1 - t) * 0.55 + this.flash, 0, 1);
      if (white > 0.01) {
        const R = Math.hypot(W, H) * 0.6;
        const g = ctx.createRadialGradient(vx, vy, 0, vx, vy, R);
        g.addColorStop(0, 'rgba(255,255,255,' + white.toFixed(3) + ')');
        g.addColorStop(0.5, rgba(this.col.flash, white * 0.7));
        g.addColorStop(1, rgba(this.col.flash, white * 0.35));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }

      ctx.globalCompositeOperation = 'source-over';
    }

    private _drawStars(vx: number, vy: number) {
      const { ctx, F, e, tunnel: t } = this;
      const { xs, ys, zs, hues } = this;
      const maxR2 = this.maxR * this.maxR;
      const streak = this.opts.streakLength * e * (1 - 0.3 * t);           // tail length as a fraction of depth
      const blue = smoothstep(0.3, 1, e) * 0.7 + t * 0.3;
      const [h0, s1, l1] = this.col.star;
      const sat = Math.round(lerp(15, s1, blue));
      const light = Math.round(lerp(88, l1, blue));
      const hue0 = h0 - this.opts.starHueSpread / 2;

      ctx.save();
      ctx.translate(vx, vy);
      ctx.rotate(this.angle + this.off.x * 0.08);
      ctx.lineCap = 'round';

      for (let i = 0; i < this.count; i++) {
        const z = zs[i];
        const x = xs[i];
        const y = ys[i];
        const inv = F / z;
        const px = x * inv;
        const py = y * inv;
        if (z < NEAR || px * px + py * py > maxR2) {
          this._spawn(i, true);
          continue;
        }

        const tinv = F / (z * (1 + streak));
        const depth = 1 - z / DEPTH;
        const alpha = smoothstep(0, 0.25, depth) * (0.4 + 0.6 * depth);
        if (alpha < 0.02) continue;

        ctx.strokeStyle = 'hsla(' + (hue0 + hues[i] * this.opts.starHueSpread).toFixed(0) + ',' + sat + '%,' + light + '%,' + alpha.toFixed(2) + ')';
        ctx.lineWidth = (0.5 + 1.8 * depth) * (1 + 0.4 * e);
        ctx.beginPath();
        // Never draw a zero-length line: when streaks are off (open space) some browsers
        // skip degenerate strokes even with round caps, which hides the whole starfield.
        let tx = x * tinv;
        let ty = y * tinv;
        if (Math.abs(px - tx) + Math.abs(py - ty) < MIN_TAIL) {
          const r = Math.hypot(px, py) || 1;
          tx = px - (px / r) * MIN_TAIL;
          ty = py - (py / r) * MIN_TAIL;
        }
        ctx.moveTo(tx, ty);
        ctx.lineTo(px, py);
        ctx.stroke();
      }

      ctx.restore();
    }

    private _drawRings(vx: number, vy: number, sx0: number, sy0: number, t: number) {
      const { ctx, W, H } = this;
      const base = Math.max(W, H) * 0.035;

      for (let i = 0; i < RINGS; i++) {
        const p = (this.ringPhase + i / RINGS) % 1;       // 0 = far, 1 = near
        const R = base / (1 - p * 0.96);
        const fade = smoothstep(0, 0.12, p) * (1 - smoothstep(0.75, 1, p)) * t;
        if (fade < 0.01) continue;

        // far rings sit on the vanishing point, near rings drift back to screen center,
        // so moving the cursor bends the tunnel
        const cx = vx - sx0 * p * 0.9;
        const cy = vy - sy0 * p * 0.9;

        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, TAU);
        ctx.strokeStyle = rgba(this.col.halo, fade * 0.16);
        ctx.lineWidth = 3 + 14 * p;
        ctx.stroke();
        ctx.strokeStyle = rgba(this.col.light, fade * 0.28);
        ctx.lineWidth = 0.8 + 2.5 * p;
        ctx.stroke();
      }
    }

    private _drawSwirl(vx: number, vy: number, t: number) {
      const { ctx, W, H, layer, layerCtx: lc } = this;
      const lw = layer.width;
      const lh = layer.height;

      lc.globalCompositeOperation = 'source-over';
      lc.clearRect(0, 0, lw, lh);

      const g = lc.createConicGradient(this.spin, lw / 2, lh / 2);
      const dark = rgba(this.col.deep, 0);
      g.addColorStop(0, dark);
      for (const arm of this.arms) {
        const half = 0.5 / ARMS;
        g.addColorStop(clamp(arm.pos - half, 0.001, 0.998), dark);
        g.addColorStop(clamp(arm.pos, 0.002, 0.999), rgba(this.col.light, arm.a));
        g.addColorStop(clamp(arm.pos + half, 0.003, 0.999), dark);
      }
      g.addColorStop(1, dark);
      lc.fillStyle = g;
      lc.fillRect(0, 0, lw, lh);

      // mask: transparent at the singular center, bright mid-tunnel, fading out at the edges
      lc.globalCompositeOperation = 'destination-in';
      const m = lc.createRadialGradient(lw / 2, lh / 2, 0, lw / 2, lh / 2, lw / 2);
      m.addColorStop(0, 'rgba(0,0,0,0)');
      m.addColorStop(0.08, 'rgba(0,0,0,0.9)');
      m.addColorStop(0.35, 'rgba(0,0,0,0.55)');
      m.addColorStop(1, 'rgba(0,0,0,0)');
      lc.fillStyle = m;
      lc.fillRect(0, 0, lw, lh);

      ctx.globalAlpha = clamp(this.opts.swirlOpacity * t, 0, 1);
      ctx.drawImage(layer, vx - W * 0.7, vy - H * 0.7, W * 1.4, H * 1.4);
      ctx.globalAlpha = 1;
    }
  }

  Hyperspace.DEFAULTS = DEFAULTS;
  return Hyperspace;
})();

export type Hyperspace = InstanceType<typeof Hyperspace>;
