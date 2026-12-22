/* GPU-friendly renderer for MJ Cursor Overlay — zero rAF when idle, strict offline CSP. */
(function () {
  "use strict";

  const root = document.getElementById("mjCursorRoot");
  const labelEl = document.getElementById("mjCursorLabel");
  const ringEl = document.getElementById("mjTargetRing");
  const trailCanvas = document.getElementById("mjCursorTrail");
  const ctx = trailCanvas && typeof trailCanvas.getContext === "function" ? trailCanvas.getContext("2d") : null;

  const trailPoints = [];
  let rafId = null;
  let lastState = "idle";
  let trailEnabled = true;

  function isReducedMotion() {
    try {
      return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch {
      return false;
    }
  }

  function resizeTrail() {
    if (!trailCanvas) return;
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    trailCanvas.width = Math.round(window.innerWidth * dpr);
    trailCanvas.height = Math.round(window.innerHeight * dpr);
    if (ctx && typeof ctx.setTransform === "function") {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function stopTrailLoop() {
    if (rafId != null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function drawTrail() {
    rafId = null;
    if (!ctx || !trailCanvas) return;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    if (!trailEnabled || isReducedMotion() || trailPoints.length < 2) {
      trailPoints.length = 0;
      return;
    }

    const now = performance.now();
    while (trailPoints.length && now - trailPoints[0].t > 280) {
      trailPoints.shift();
    }

    for (let i = 1; i < trailPoints.length; i++) {
      const p0 = trailPoints[i - 1];
      const p1 = trailPoints[i];
      const age = 1 - (now - p1.t) / 280;
      if (age <= 0) continue;
      ctx.strokeStyle = `rgba(232, 193, 90, ${(age * 0.55).toFixed(3)})`;
      ctx.lineWidth = Math.max(1, age * 4.5);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }

    if (trailPoints.length >= 2 && lastState !== "idle") {
      rafId = requestAnimationFrame(drawTrail);
    } else {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  function applyPayload(payload = {}) {
    if (!root) return;
    lastState = payload.state || "idle";
    trailEnabled = payload.trail !== false;

    root.dataset.state = lastState;
    root.dataset.size = payload.size || "md";
    root.dataset.theme = payload.theme === "light" ? "light" : "dark";
    root.dataset.hc = payload.highContrast ? "true" : "false";
    root.classList.toggle("is-visible", Boolean(payload.visible));

    const x = Number.isFinite(Number(payload.x)) ? Number(payload.x) : -120;
    const y = Number.isFinite(Number(payload.y)) ? Number(payload.y) : -120;
    const instant = isReducedMotion() || Number(payload.durationMs) === 0;
    root.style.transition = instant ? "none" : "opacity 140ms ease";
    root.style.transform = `translate3d(${x}px, ${y}px, 0)`;

    if (labelEl) {
      const showLabel = payload.label !== false && Boolean(payload.text);
      labelEl.hidden = !showLabel;
      if (showLabel) labelEl.textContent = String(payload.text);
    }

    if (ringEl) {
      const rect = payload.targetRect;
      if (rect && payload.visible && Number(rect.width) > 0 && Number(rect.height) > 0) {
        ringEl.style.display = "block";
        ringEl.style.left = `${rect.x}px`;
        ringEl.style.top = `${rect.y}px`;
        ringEl.style.width = `${rect.width}px`;
        ringEl.style.height = `${rect.height}px`;
      } else {
        ringEl.style.display = "none";
      }
    }

    if (!payload.visible || lastState === "idle" || isReducedMotion() || !trailEnabled) {
      trailPoints.length = 0;
      stopTrailLoop();
      if (ctx) ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      return;
    }

    trailPoints.push({ x, y, t: performance.now() });
    if (trailPoints.length > 24) trailPoints.shift();
    if (rafId == null && typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(drawTrail);
    }
  }

  window.addEventListener("resize", resizeTrail);
  resizeTrail();

  if (window.pilot && typeof window.pilot.on === "function") {
    window.pilot.on("cursor", applyPayload);
  }
  window.__mjCursorOverlay = { applyPayload, stopTrailLoop };
})();
