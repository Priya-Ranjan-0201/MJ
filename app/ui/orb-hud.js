/* MJ Canvas 2D Particle Orb HUD — zero external dependencies, strict offline CSP. */
(function (root) {
  "use strict";

  const PALETTE = Object.freeze({
    cocoaDeep: "#281A09",
    brown: "#713600",
    orange: "#C05800",
    gold: "#D4A03E",
    goldBright: "#E8C15A",
    cream: "#FDFBD4",
    emerald: "#5BD68E",
    emeraldSoft: "#A5B173",
    terracotta: "#CE7F60",
    terracottaDeep: "#B84A2F",
    amber: "#E8C15A",
  });

  const ORB_STATES = Object.freeze([
    "idle",
    "wake",
    "listening",
    "thinking",
    "tool",
    "speaking",
    "confirming",
    "done",
    "error",
  ]);

  const STATE_META = Object.freeze({
    idle: {
      label: "Idle",
      hint: "Calm warm aura waiting for your voice.",
      ring: PALETTE.gold,
      glow: PALETTE.orange,
      coreA: PALETTE.goldBright,
      coreB: PALETTE.orange,
      coreC: PALETTE.brown,
    },
    wake: {
      label: "Wake",
      hint: "Wake phrase detected — lighting up.",
      ring: PALETTE.cream,
      glow: PALETTE.goldBright,
      coreA: PALETTE.cream,
      coreB: PALETTE.goldBright,
      coreC: PALETTE.orange,
    },
    listening: {
      label: "Listening",
      hint: "Reacting live to your microphone level.",
      ring: PALETTE.emerald,
      glow: PALETTE.gold,
      coreA: PALETTE.goldBright,
      coreB: PALETTE.emerald,
      coreC: PALETTE.cocoaDeep,
    },
    thinking: {
      label: "Thinking",
      hint: "Tightening orbit as task complexity rises.",
      ring: PALETTE.goldBright,
      glow: PALETTE.orange,
      coreA: PALETTE.cream,
      coreB: PALETTE.gold,
      coreC: PALETTE.brown,
    },
    tool: {
      label: "Tool",
      hint: "Concentric telemetry rings executing an action.",
      ring: PALETTE.orange,
      glow: PALETTE.gold,
      coreA: PALETTE.goldBright,
      coreB: PALETTE.orange,
      coreC: PALETTE.cocoaDeep,
    },
    speaking: {
      label: "Speaking",
      hint: "Pulsing outward with spoken voice output.",
      ring: PALETTE.cream,
      glow: PALETTE.goldBright,
      coreA: PALETTE.cream,
      coreB: PALETTE.goldBright,
      coreC: PALETTE.orange,
    },
    confirming: {
      label: "Confirming",
      hint: "Amber beacon waiting for your approval.",
      ring: PALETTE.amber,
      glow: PALETTE.orange,
      coreA: PALETTE.cream,
      coreB: PALETTE.amber,
      coreC: PALETTE.brown,
    },
    done: {
      label: "Done",
      hint: "Task completed with an emerald checkmark burst.",
      ring: PALETTE.emerald,
      glow: PALETTE.emeraldSoft,
      coreA: PALETTE.cream,
      coreB: PALETTE.emerald,
      coreC: PALETTE.brown,
    },
    error: {
      label: "Error",
      hint: "Terracotta shake ring signaling an issue.",
      ring: PALETTE.terracotta,
      glow: PALETTE.terracottaDeep,
      coreA: PALETTE.cream,
      coreB: PALETTE.terracotta,
      coreC: PALETTE.terracottaDeep,
    },
  });

  function clamp01(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    if (n < 0) return 0;
    if (n > 1) return 1;
    return n;
  }

  function normalizeState(next) {
    if (next === "acting") return "tool";
    return ORB_STATES.includes(next) ? next : "idle";
  }

  function hexToRgba(hex, alpha) {
    const clean = String(hex || "").replace("#", "");
    if (clean.length !== 6) return `rgba(212, 160, 62, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
  }

  function createParticles(count) {
    const out = [];
    for (let i = 0; i < count; i++) {
      const ratio = i / count;
      const angle = ratio * Math.PI * 2;
      const seed = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
      const frac = seed - Math.floor(seed);
      out.push({
        angle,
        baseRadius: 0.56 + (frac * 0.34),
        speed: (i % 2 === 0 ? 1 : -1) * (0.28 + frac * 0.55),
        size: 1.0 + frac * 1.9,
        phase: frac * Math.PI * 2,
        tone: i % 5 === 0 ? PALETTE.cream : i % 3 === 0 ? PALETTE.goldBright : i % 2 === 0 ? PALETTE.gold : PALETTE.orange,
      });
    }
    return out;
  }

  const THEME_PALETTES = Object.freeze({
    dark: Object.freeze({
      bg: "#281A09",
      haloFade: "rgba(40, 26, 9, 0)",
      rim: "#FDFBD4",
      rimAlpha: 0.28,
      idleRing: "#D4A03E",
      idleRingAlpha: 0.28,
      coreA: "#E8C15A",
      coreB: "#C05800",
      coreC: "#713600",
      glow: "#C05800",
      thinkingRing: "#E8C15A",
      speakStroke: "#FDFBD4",
    }),
    light: Object.freeze({
      bg: "#FDFBD4",
      haloFade: "rgba(253, 251, 212, 0)",
      rim: "#713600",
      rimAlpha: 0.34,
      idleRing: "#C05800",
      idleRingAlpha: 0.42,
      coreA: "#E8C15A",
      coreB: "#C05800",
      coreC: "#713600",
      glow: "#C05800",
      thinkingRing: "#C05800",
      speakStroke: "#713600",
    }),
  });

  function normalizeTheme(next) {
    return next === "light" ? "light" : "dark";
  }

  function readStoredTheme(win) {
    try {
      const storage = win && win.localStorage;
      if (storage && typeof storage.getItem === "function") {
        const raw = storage.getItem("mj.theme");
        if (raw === "light" || raw === "dark") return raw;
      }
    } catch {
      // Ignore storage access errors in sandboxed contexts.
    }
    return "dark";
  }

  function createParticleOrb(canvas, options = {}) {
    if (!canvas || typeof canvas.getContext !== "function") {
      throw new TypeError("createParticleOrb requires a canvas element");
    }

    const ctx = canvas.getContext("2d");
    const win = options.window || (typeof window !== "undefined" ? window : null);
    const doc = options.document || (typeof document !== "undefined" ? document : null);
    const raf = options.requestAnimationFrame || (win && typeof win.requestAnimationFrame === "function" ? win.requestAnimationFrame.bind(win) : null);
    const caf = options.cancelAnimationFrame || (win && typeof win.cancelAnimationFrame === "function" ? win.cancelAnimationFrame.bind(win) : null);
    const nowFn = options.now || (() => (typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now()));

    const particleCount = Math.max(12, Math.min(96, Number(options.particleCount) || 34));
    const particles = createParticles(particleCount);

    let state = normalizeState(options.state || "idle");
    let theme = normalizeTheme(options.theme || readStoredTheme(win));
    let level = clamp01(options.level || 0);
    let ttsLevel = clamp01(options.ttsLevel || 0);
    let complexity = clamp01(options.complexity || 0.35);
    let paused = Boolean(options.paused);
    let destroyed = false;
    let rafId = null;
    let lastTs = nowFn();
    let elapsed = 0;
    let stateEnteredAt = 0;

    let displaySize = Math.max(32, Number(options.size) || canvas.width || 180);
    let dpr = 1;

    function detectReducedMotion() {
      if (typeof options.reducedMotion === "boolean") return options.reducedMotion;
      if (win && typeof win.matchMedia === "function") {
        try {
          return Boolean(win.matchMedia("(prefers-reduced-motion: reduce)").matches);
        } catch {
          return false;
        }
      }
      return false;
    }

    let reducedMotion = detectReducedMotion();
    const motionQuery =
      typeof options.reducedMotion === "boolean" || !win || typeof win.matchMedia !== "function"
        ? null
        : win.matchMedia("(prefers-reduced-motion: reduce)");

    function isHidden() {
      return Boolean(doc && doc.hidden === true);
    }

    function applySize(nextSize) {
      if (nextSize != null && Number.isFinite(Number(nextSize)) && Number(nextSize) >= 24) {
        displaySize = Number(nextSize);
      }
      dpr = Math.max(1, Math.min(2, Number(options.dpr) || (win && win.devicePixelRatio) || 1));
      const px = Math.round(displaySize * dpr);
      if (canvas.width !== px) canvas.width = px;
      if (canvas.height !== px) canvas.height = px;
      if (canvas.style) {
        canvas.style.width = `${displaySize}px`;
        canvas.style.height = `${displaySize}px`;
      }
    }

    function clearCanvas(size) {
      if (!ctx) return;
      ctx.clearRect(0, 0, size, size);
    }

    function drawCore(cx, cy, radius, meta, glowAlpha) {
      const tp = THEME_PALETTES[theme] || THEME_PALETTES.dark;
      const halo = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius * 1.9);
      halo.addColorStop(0, hexToRgba(meta.glow, theme === "light" ? glowAlpha * 0.85 : glowAlpha));
      halo.addColorStop(0.55, hexToRgba(meta.coreB, glowAlpha * (theme === "light" ? 0.3 : 0.36)));
      halo.addColorStop(1, tp.haloFade);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.9, 0, Math.PI * 2);
      ctx.fill();

      const grad = ctx.createRadialGradient(
        cx - radius * 0.28,
        cy - radius * 0.28,
        radius * 0.08,
        cx,
        cy,
        radius,
      );
      grad.addColorStop(0, meta.coreA);
      grad.addColorStop(0.52, meta.coreB);
      grad.addColorStop(1, meta.coreC);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = hexToRgba(tp.rim, tp.rimAlpha);
      ctx.lineWidth = Math.max(1, radius * 0.04);
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 0.96, 0, Math.PI * 2);
      ctx.stroke();
    }

    function drawCheckmark(cx, cy, size, progress) {
      const p = clamp01(progress);
      const x1 = cx - size * 0.32;
      const y1 = cy + size * 0.02;
      const x2 = cx - size * 0.06;
      const y2 = cy + size * 0.28;
      const x3 = cx + size * 0.36;
      const y3 = cy - size * 0.24;

      ctx.save();
      ctx.strokeStyle = PALETTE.cream;
      ctx.lineWidth = Math.max(2, size * 0.14);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      if (p <= 0.45) {
        const t = p / 0.45;
        ctx.lineTo(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
      } else {
        const t = (p - 0.45) / 0.55;
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2 + (x3 - x2) * t, y2 + (y3 - y2) * t);
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawStaticReduced(cx, cy, unit, meta) {
      // Static crisp state ring with zero particle drift for prefers-reduced-motion.
      drawCore(cx, cy, unit * 0.46, meta, 0.34);

      ctx.save();
      ctx.strokeStyle = meta.ring;
      ctx.lineWidth = Math.max(2, unit * 0.06);
      ctx.beginPath();
      ctx.arc(cx, cy, unit * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      if (state === "tool") {
        ctx.strokeStyle = hexToRgba(PALETTE.goldBright, 0.72);
        ctx.lineWidth = Math.max(1.5, unit * 0.035);
        ctx.beginPath();
        ctx.arc(cx, cy, unit * 0.59, 0, Math.PI * 2);
        ctx.stroke();
      } else if (state === "done") {
        drawCheckmark(cx, cy, unit * 0.46, 1);
      } else if (state === "error") {
        ctx.strokeStyle = PALETTE.cream;
        ctx.lineWidth = Math.max(2, unit * 0.055);
        ctx.beginPath();
        ctx.moveTo(cx - unit * 0.14, cy - unit * 0.14);
        ctx.lineTo(cx + unit * 0.14, cy + unit * 0.14);
        ctx.moveTo(cx + unit * 0.14, cy - unit * 0.14);
        ctx.lineTo(cx - unit * 0.14, cy + unit * 0.14);
        ctx.stroke();
      } else if (state === "listening") {
        const ringR = unit * (0.72 + level * 0.14);
        ctx.strokeStyle = hexToRgba(PALETTE.emerald, 0.65);
        ctx.lineWidth = Math.max(1.5, unit * 0.03);
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();
      } else if (state === "speaking") {
        const ringR = unit * (0.72 + ttsLevel * 0.14);
        ctx.strokeStyle = hexToRgba(PALETTE.cream, 0.6);
        ctx.lineWidth = Math.max(1.5, unit * 0.03);
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();
      } else if (state === "thinking") {
        const ringR = unit * (0.72 - complexity * 0.12);
        ctx.strokeStyle = hexToRgba(PALETTE.goldBright, 0.85);
        ctx.lineWidth = Math.max(1.5, unit * 0.035);
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, -Math.PI * 0.4, Math.PI * 0.9);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawFrame(t, stateAge) {
      if (!ctx) return;
      const meta = STATE_META[state] || STATE_META.idle;
      const w = canvas.width;
      const h = canvas.height;
      const unit = Math.min(w, h) * 0.48;
      const baseCx = w / 2;
      const baseCy = h / 2;

      clearCanvas(Math.max(w, h));

      if (reducedMotion) {
        drawStaticReduced(baseCx, baseCy, unit, meta);
        return;
      }

      let cx = baseCx;
      let cy = baseCy;
      if (state === "error") {
        const shake = Math.sin(t * 36) * unit * 0.055 * (0.7 + 0.3 * Math.cos(t * 11));
        cx += shake;
      }

      // State-specific core radius & glow
      let coreScale = 0.42;
      let glowAlpha = 0.38;
      if (state === "idle") {
        coreScale = 0.41 + Math.sin(t * 1.8) * 0.028;
        glowAlpha = 0.32 + Math.sin(t * 1.8) * 0.08;
      } else if (state === "wake") {
        const burst = Math.sin(Math.min(1, stateAge * 1.8) * Math.PI);
        coreScale = 0.43 + burst * 0.1 + Math.sin(t * 6) * 0.02;
        glowAlpha = 0.56 + burst * 0.28;
      } else if (state === "listening") {
        coreScale = 0.40 + level * 0.16 + Math.sin(t * 5) * 0.015;
        glowAlpha = 0.38 + level * 0.45;
      } else if (state === "thinking") {
        coreScale = 0.39 - complexity * 0.05 + Math.sin(t * (3.5 + complexity * 4)) * 0.018;
        glowAlpha = 0.42 + complexity * 0.28;
      } else if (state === "tool") {
        coreScale = 0.35 + Math.sin(t * 4.2) * 0.015;
        glowAlpha = 0.44;
      } else if (state === "speaking") {
        coreScale = 0.40 + ttsLevel * 0.18 + Math.sin(t * 9) * (0.02 + ttsLevel * 0.04);
        glowAlpha = 0.42 + ttsLevel * 0.46;
      } else if (state === "confirming") {
        coreScale = 0.41 + Math.sin(t * 4.4) * 0.032;
        glowAlpha = 0.48 + Math.sin(t * 4.4) * 0.18;
      } else if (state === "done") {
        const pop = 1 - Math.exp(-stateAge * 4.5);
        coreScale = 0.46 + (1 - pop) * 0.08;
        glowAlpha = 0.52;
      } else if (state === "error") {
        coreScale = 0.41 + Math.abs(Math.sin(t * 14)) * 0.03;
        glowAlpha = 0.54;
      }

      drawCore(cx, cy, unit * coreScale, meta, glowAlpha);

      // State-specific rings / geometry
      const tp = THEME_PALETTES[theme] || THEME_PALETTES.dark;
      ctx.save();
      if (state === "idle") {
        ctx.strokeStyle = hexToRgba(tp.idleRing, tp.idleRingAlpha);
        ctx.lineWidth = Math.max(1, unit * 0.022);
        ctx.beginPath();
        ctx.arc(cx, cy, unit * (0.68 + Math.sin(t * 1.4) * 0.03), 0, Math.PI * 2);
        ctx.stroke();
      } else if (state === "wake") {
        for (let k = 0; k < 2; k++) {
          const p = (t * 1.15 + k * 0.5) % 1;
          ctx.strokeStyle = hexToRgba(PALETTE.cream, (1 - p) * 0.85);
          ctx.lineWidth = Math.max(1.5, unit * 0.04 * (1 - p * 0.5));
          ctx.beginPath();
          ctx.arc(cx, cy, unit * (0.45 + p * 0.52), 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (state === "listening") {
        const reactiveR = unit * (0.60 + level * 0.28);
        ctx.strokeStyle = hexToRgba(PALETTE.emerald, 0.65 + level * 0.35);
        ctx.lineWidth = Math.max(1.5, unit * (0.03 + level * 0.035));
        ctx.beginPath();
        ctx.arc(cx, cy, reactiveR, 0, Math.PI * 2);
        ctx.stroke();

        // Waveform arcs reacting to mic level
        const arcCount = 4;
        for (let i = 0; i < arcCount; i++) {
          const start = t * 1.4 + (i * Math.PI * 2) / arcCount;
          const span = 0.55 + level * 0.55;
          ctx.strokeStyle = hexToRgba(PALETTE.goldBright, 0.45 + level * 0.4);
          ctx.lineWidth = Math.max(1, unit * 0.024);
          ctx.beginPath();
          ctx.arc(cx, cy, reactiveR + unit * 0.09, start, start + span);
          ctx.stroke();
        }
      } else if (state === "thinking") {
        // Orbit tightens cleanly as complexity rises from 0 to 1.
        const tightR = unit * (0.82 - complexity * 0.24);
        const speed = 1.6 + complexity * 3.8;
        ctx.strokeStyle = hexToRgba(tp.thinkingRing, 0.82);
        ctx.lineWidth = Math.max(1.5, unit * 0.038);
        ctx.beginPath();
        ctx.arc(cx, cy, tightR, t * speed, t * speed + Math.PI * 1.15);
        ctx.stroke();

        ctx.strokeStyle = hexToRgba(PALETTE.orange, 0.62);
        ctx.lineWidth = Math.max(1, unit * 0.026);
        ctx.beginPath();
        ctx.arc(cx, cy, tightR * 0.84, -t * speed * 0.7, -t * speed * 0.7 + Math.PI * 0.85);
        ctx.stroke();
      } else if (state === "tool") {
        // Concentric counter-rotating rings.
        const rings = [
          { r: 0.56, speed: 1.8, segs: 3, gap: 0.45, color: PALETTE.goldBright, lw: 0.036 },
          { r: 0.72, speed: -1.25, segs: 4, gap: 0.36, color: PALETTE.orange, lw: 0.032 },
          { r: 0.88, speed: 0.85, segs: 6, gap: 0.28, color: PALETTE.cream, lw: 0.022 },
        ];
        for (const ring of rings) {
          const step = (Math.PI * 2) / ring.segs;
          ctx.strokeStyle = hexToRgba(ring.color, 0.82);
          ctx.lineWidth = Math.max(1.2, unit * ring.lw);
          for (let s = 0; s < ring.segs; s++) {
            const start = t * ring.speed + s * step;
            ctx.beginPath();
            ctx.arc(cx, cy, unit * ring.r, start, start + step - ring.gap);
            ctx.stroke();
          }
        }
      } else if (state === "speaking") {
        // Radial voice pulse bars + expanding ripple rings driven by ttsLevel.
        const pulse = 0.5 + 0.5 * Math.sin(t * 10);
        const rippleR = unit * (0.58 + ttsLevel * 0.26 + pulse * 0.08);
        ctx.strokeStyle = hexToRgba(tp.speakStroke, 0.48 + ttsLevel * 0.42);
        ctx.lineWidth = Math.max(1.5, unit * 0.03);
        ctx.beginPath();
        ctx.arc(cx, cy, rippleR, 0, Math.PI * 2);
        ctx.stroke();

        const bars = 12;
        ctx.strokeStyle = hexToRgba(PALETTE.goldBright, 0.85);
        ctx.lineCap = "round";
        ctx.lineWidth = Math.max(1.5, unit * 0.034);
        for (let b = 0; b < bars; b++) {
          const a = (b / bars) * Math.PI * 2 + t * 0.5;
          const amp = (0.25 + 0.75 * Math.abs(Math.sin(t * 11 + b * 1.1))) * (0.08 + ttsLevel * 0.22);
          const r0 = unit * 0.52;
          const r1 = r0 + unit * amp;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
          ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
          ctx.stroke();
        }
      } else if (state === "confirming") {
        // Amber pulse rings inviting confirmation.
        for (let k = 0; k < 2; k++) {
          const p = (t * 0.85 + k * 0.5) % 1;
          ctx.strokeStyle = hexToRgba(PALETTE.amber, (1 - p) * 0.9);
          ctx.lineWidth = Math.max(2, unit * 0.048);
          ctx.beginPath();
          ctx.arc(cx, cy, unit * (0.52 + p * 0.42), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.strokeStyle = PALETTE.cream;
        ctx.lineWidth = Math.max(1.5, unit * 0.032);
        ctx.beginPath();
        ctx.arc(cx, cy, unit * 0.58, 0, Math.PI * 2);
        ctx.stroke();
      } else if (state === "done") {
        const burst = Math.min(1, stateAge * 1.4);
        ctx.strokeStyle = hexToRgba(PALETTE.emerald, 0.9 - burst * 0.35);
        ctx.lineWidth = Math.max(2, unit * 0.046);
        ctx.beginPath();
        ctx.arc(cx, cy, unit * (0.56 + burst * 0.34), 0, Math.PI * 2);
        ctx.stroke();
        drawCheckmark(cx, cy, unit * 0.48, Math.min(1, stateAge * 2.6 + 0.35));
      } else if (state === "error") {
        // Terracotta broken shake ring.
        const segs = 3;
        const step = (Math.PI * 2) / segs;
        ctx.strokeStyle = hexToRgba(PALETTE.terracotta, 0.92);
        ctx.lineWidth = Math.max(2, unit * 0.05);
        for (let s = 0; s < segs; s++) {
          const start = s * step + Math.sin(t * 28 + s) * 0.09;
          ctx.beginPath();
          ctx.arc(cx, cy, unit * 0.72, start, start + step - 0.38);
          ctx.stroke();
        }
      }
      ctx.restore();

      // Particle field
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        let speedMul = 1;
        let radiusMul = pt.baseRadius;
        let alpha = 0.62;
        let color = pt.tone;

        if (state === "idle") {
          speedMul = 0.42;
          radiusMul = pt.baseRadius + Math.sin(t * 1.2 + pt.phase) * 0.06;
          alpha = 0.38 + 0.25 * Math.sin(t * 1.6 + pt.phase);
        } else if (state === "wake") {
          const p = (stateAge * 1.2 + (i % 5) * 0.12) % 1;
          speedMul = 1.6;
          radiusMul = 0.48 + p * 0.5;
          alpha = (1 - p) * 0.92;
          color = i % 2 === 0 ? PALETTE.cream : PALETTE.goldBright;
        } else if (state === "listening") {
          speedMul = 0.9 + level * 1.8;
          radiusMul = pt.baseRadius * (0.86 + level * 0.24) + Math.sin(t * 5 + pt.phase) * (0.02 + level * 0.08);
          alpha = 0.45 + level * 0.48;
          color = i % 3 === 0 ? PALETTE.emerald : pt.tone;
        } else if (state === "thinking") {
          speedMul = 1.8 + complexity * 3.2;
          radiusMul = (0.48 + (pt.baseRadius - 0.48) * (1 - complexity * 0.55));
          alpha = 0.65 + complexity * 0.3;
          color = i % 2 === 0 ? PALETTE.goldBright : PALETTE.cream;
        } else if (state === "tool") {
          speedMul = 1.2;
          radiusMul = i % 3 === 0 ? 0.56 : i % 3 === 1 ? 0.72 : 0.88;
          alpha = 0.72;
          color = i % 3 === 0 ? PALETTE.cream : PALETTE.goldBright;
        } else if (state === "speaking") {
          speedMul = 1.1 + ttsLevel * 1.5;
          radiusMul = 0.55 + (pt.baseRadius - 0.45) * (0.7 + ttsLevel * 0.65) + Math.sin(t * 12 + pt.phase) * ttsLevel * 0.09;
          alpha = 0.5 + ttsLevel * 0.46;
          color = i % 2 === 0 ? PALETTE.cream : PALETTE.goldBright;
        } else if (state === "confirming") {
          speedMul = 0.65;
          radiusMul = 0.62 + 0.14 * Math.sin(t * 3.4 + pt.phase);
          alpha = 0.55 + 0.3 * Math.sin(t * 4 + pt.phase);
          color = PALETTE.amber;
        } else if (state === "done") {
          const burst = (stateAge * 0.9 + (i % 7) * 0.08) % 1;
          speedMul = 0.35;
          radiusMul = 0.48 + burst * 0.48;
          alpha = (1 - burst * 0.75) * 0.9;
          color = i % 2 === 0 ? PALETTE.emerald : PALETTE.cream;
        } else if (state === "error") {
          speedMul = 0.25;
          radiusMul = pt.baseRadius + Math.sin(t * 32 + pt.phase) * 0.07;
          alpha = 0.72;
          color = i % 2 === 0 ? PALETTE.terracotta : PALETTE.terracottaDeep;
        }

        const theta = pt.angle + t * pt.speed * speedMul;
        const px = cx + Math.cos(theta) * unit * radiusMul;
        const py = cy + Math.sin(theta) * unit * radiusMul;
        const r = Math.max(0.8, pt.size * (unit / 90));

        ctx.fillStyle = hexToRgba(color, alpha);
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function stopLoop() {
      if (rafId != null && caf) {
        caf(rafId);
      }
      rafId = null;
    }

    function shouldAnimate() {
      return !destroyed && !paused && !reducedMotion && !isHidden() && Boolean(raf) && state !== "idle";
    }

    function tick(ts) {
      rafId = null;
      if (!shouldAnimate()) return;
      const now = Number.isFinite(ts) ? ts : nowFn();
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      elapsed += dt;
      drawFrame(elapsed, Math.max(0, elapsed - stateEnteredAt));
      rafId = raf(tick);
    }

    function startLoop() {
      if (!shouldAnimate() || rafId != null) return;
      lastTs = nowFn();
      rafId = raf(tick);
    }

    function renderFrame(ts) {
      if (destroyed) return;
      if (Number.isFinite(ts)) {
        const nextSec = ts / 1000;
        if (nextSec >= elapsed) elapsed = nextSec;
      }
      drawFrame(elapsed, Math.max(0, elapsed - stateEnteredAt));
    }

    function onVisibilityChange() {
      if (isHidden()) {
        stopLoop();
      } else {
        startLoop();
      }
    }

    function onReducedMotionChange(ev) {
      reducedMotion = Boolean(ev && ev.matches);
      if (reducedMotion) {
        stopLoop();
        renderFrame();
      } else {
        startLoop();
      }
    }

    if (doc && typeof doc.addEventListener === "function") {
      doc.addEventListener("visibilitychange", onVisibilityChange);
    }
    if (motionQuery && typeof motionQuery.addEventListener === "function") {
      motionQuery.addEventListener("change", onReducedMotionChange);
    }

    applySize(displaySize);
    renderFrame();
    startLoop();

    return {
      setState(next) {
        const normalized = normalizeState(next);
        if (normalized !== state) {
          state = normalized;
          stateEnteredAt = elapsed;
        }
        renderFrame();
        if (state === "idle") stopLoop();
        else startLoop();
        return state;
      },
      getState() {
        return state;
      },
      setTheme(next) {
        theme = normalizeTheme(next);
        renderFrame();
        return theme;
      },
      getTheme() {
        return theme;
      },
      setLevel(next) {
        level = clamp01(next);
        if (reducedMotion || paused || !raf) renderFrame();
        return level;
      },
      setTtsLevel(next) {
        ttsLevel = clamp01(next);
        if (reducedMotion || paused || !raf) renderFrame();
        return ttsLevel;
      },
      setComplexity(next) {
        complexity = clamp01(next);
        if (reducedMotion || paused || !raf) renderFrame();
        return complexity;
      },
      pause() {
        paused = true;
        stopLoop();
      },
      resume() {
        paused = false;
        if (!isHidden() && !reducedMotion) {
          startLoop();
        } else {
          renderFrame();
        }
      },
      isPaused() {
        return paused || isHidden();
      },
      isReducedMotion() {
        return reducedMotion;
      },
      resize(nextSize) {
        applySize(nextSize);
        renderFrame();
      },
      renderFrame,
      destroy() {
        destroyed = true;
        stopLoop();
        if (doc && typeof doc.removeEventListener === "function") {
          doc.removeEventListener("visibilitychange", onVisibilityChange);
        }
        if (motionQuery && typeof motionQuery.removeEventListener === "function") {
          motionQuery.removeEventListener("change", onReducedMotionChange);
        }
      },
    };
  }

  function mountDemoIfPresent() {
    if (typeof document === "undefined") return;
    const canvas = document.getElementById("orbDemoCanvas");
    if (!canvas) return;

    const controller = createParticleOrb(canvas, { size: 280, state: "idle" });
    const buttonsHost = document.getElementById("orbDemoStates");
    const stateLabel = document.getElementById("orbDemoStateName");
    const stateHint = document.getElementById("orbDemoStateHint");
    const levelSlider = document.getElementById("orbLevelSlider");
    const ttsSlider = document.getElementById("orbTtsSlider");
    const complexitySlider = document.getElementById("orbComplexitySlider");
    const levelVal = document.getElementById("orbLevelVal");
    const ttsVal = document.getElementById("orbTtsVal");
    const complexityVal = document.getElementById("orbComplexityVal");
    const cycleBtn = document.getElementById("orbCycleBtn");
    const pauseBtn = document.getElementById("orbPauseBtn");

    let cycleTimer = null;
    const stateButtons = new Map();

    function applyState(next) {
      const active = controller.setState(next);
      const meta = STATE_META[active] || STATE_META.idle;
      if (stateLabel) stateLabel.textContent = meta.label;
      if (stateHint) stateHint.textContent = meta.hint;
      for (const [k, btn] of stateButtons.entries()) {
        const on = k === active;
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-pressed", String(on));
      }
    }

    if (buttonsHost) {
      for (const st of ORB_STATES) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "demo-pill";
        btn.textContent = STATE_META[st].label;
        btn.dataset.state = st;
        btn.setAttribute("aria-pressed", "false");
        btn.addEventListener("click", () => {
          stopCycle();
          applyState(st);
        });
        stateButtons.set(st, btn);
        buttonsHost.appendChild(btn);
      }
    }

    function stopCycle() {
      if (cycleTimer != null) {
        clearInterval(cycleTimer);
        cycleTimer = null;
      }
      if (cycleBtn) cycleBtn.textContent = "Auto Cycle";
    }

    if (cycleBtn) {
      cycleBtn.addEventListener("click", () => {
        if (cycleTimer != null) {
          stopCycle();
          return;
        }
        cycleBtn.textContent = "Stop Cycle";
        cycleTimer = setInterval(() => {
          const idx = ORB_STATES.indexOf(controller.getState());
          applyState(ORB_STATES[(idx + 1) % ORB_STATES.length]);
        }, 2200);
      });
    }

    if (pauseBtn) {
      pauseBtn.addEventListener("click", () => {
        if (controller.isPaused()) {
          controller.resume();
          pauseBtn.textContent = "Pause";
        } else {
          controller.pause();
          pauseBtn.textContent = "Resume";
        }
      });
    }

    if (levelSlider) {
      levelSlider.addEventListener("input", () => {
        const v = Number(levelSlider.value) / 100;
        controller.setLevel(v);
        if (levelVal) levelVal.textContent = `${levelSlider.value}%`;
      });
    }
    if (ttsSlider) {
      ttsSlider.addEventListener("input", () => {
        const v = Number(ttsSlider.value) / 100;
        controller.setTtsLevel(v);
        if (ttsVal) ttsVal.textContent = `${ttsSlider.value}%`;
      });
    }
    if (complexitySlider) {
      complexitySlider.addEventListener("input", () => {
        const v = Number(complexitySlider.value) / 100;
        controller.setComplexity(v);
        if (complexityVal) complexityVal.textContent = `${complexitySlider.value}%`;
      });
    }

    applyState("idle");
    if (root) {
      root.__mjOrbDemo = { controller, setState: applyState, ORB_STATES };
    }
  }

  const api = {
    createParticleOrb,
    ORB_STATES,
    STATE_META,
    PALETTE,
    THEME_PALETTES,
  };

  if (root) {
    root.MJOrbHUD = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", mountDemoIfPresent);
    } else {
      mountDemoIfPresent();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
