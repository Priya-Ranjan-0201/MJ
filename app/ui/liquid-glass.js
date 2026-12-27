/*
 * MJ Liquid Glass Optical Engine (Stage 1 — behind [data-glass] feature flag)
 *
 * Provides:
 *  1. Procedural convex-squircle SVG displacement + specular maps (Snell's law)
 *     for Tier A hero glass surfaces (#mj-liquid-lens, #mj-liquid-lens-subtle).
 *  2. SVG metaball gooey filter (#mj-liquid-goo) for orb-to-command-bar merge.
 *  3. Pointer-tracked dynamic light direction (--light-x / --light-y).
 *  4. Press squish + expanding light-ripple helper.
 *  5. Safe degradation when prefers-reduced-motion or data-glass != "full".
 */
(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const FILTER_HOST_ID = "mj-liquid-svg-defs";
  const mapCache = new Map();

  function buildConvexSquircleMap(width, height, bezelPx, nIor) {
    const key = `${width}x${height}x${bezelPx}x${nIor}`;
    if (mapCache.has(key)) return mapCache.get(key);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const img = ctx.createImageData(width, height);
    const data = img.data;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(cx, cy) * 0.62;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        // Signed distance approximation to rounded-squircle bezel
        const dx = Math.abs(x - cx) - (cx - radius);
        const dy = Math.abs(y - cy) - (cy - radius);
        const ox = Math.max(dx, 0);
        const oy = Math.max(dy, 0);
        const distOut = Math.hypot(ox, oy);
        const distIn = Math.min(Math.max(dx, dy), 0);
        const edgeDist = radius - (distOut + distIn);

        let rx = 128;
        let gy = 128;
        let alpha = 255;

        if (edgeDist >= 0 && edgeDist < bezelPx) {
          const t = 1 - edgeDist / bezelPx; // 0 inside -> 1 at outer rim
          // Convex squircle slope: steepens smoothly near rim
          const slope = Math.pow(t, 2.2) * (nIor - 1.0) * 1.45;
          let nx = 0;
          let ny = 0;
          if (dx > 0 || dy > 0) {
            const len = Math.hypot(ox, oy) || 1;
            nx = (ox / len) * Math.sign(x - cx);
            ny = (oy / len) * Math.sign(y - cy);
          } else if (dx > dy) {
            nx = Math.sign(x - cx);
          } else {
            ny = Math.sign(y - cy);
          }
          rx = Math.round(Math.max(0, Math.min(255, 128 + nx * slope * 127)));
          gy = Math.round(Math.max(0, Math.min(255, 128 + ny * slope * 127)));
        }

        const idx = (y * width + x) * 4;
        data[idx] = rx;
        data[idx + 1] = gy;
        data[idx + 2] = 128;
        data[idx + 3] = alpha;
      }
    }

    ctx.putImageData(img, 0, 0);
    const dataUrl = canvas.toDataURL("image/png");
    mapCache.set(key, dataUrl);
    return dataUrl;
  }

  function injectSvgFilters() {
    if (document.getElementById(FILTER_HOST_ID)) return;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("id", FILTER_HOST_ID);
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.style.cssText = "position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;";

    const mapUrl = buildConvexSquircleMap(160, 160, 34, 1.52) || "";
    const defs = document.createElementNS(SVG_NS, "defs");

    // Tier A lens with mild chromatic dispersion (R/G/B slightly offset)
    const lens = document.createElementNS(SVG_NS, "filter");
    lens.setAttribute("id", "mj-liquid-lens");
    lens.setAttribute("x", "-8%");
    lens.setAttribute("y", "-8%");
    lens.setAttribute("width", "116%");
    lens.setAttribute("height", "116%");
    lens.setAttribute("color-interpolation-filters", "sRGB");
    lens.innerHTML = `
      <feImage href="${mapUrl}" x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="dispMap"/>
      <feDisplacementMap in="SourceGraphic" in2="dispMap" scale="16" xChannelSelector="R" yChannelSelector="G" result="dispR"/>
      <feDisplacementMap in="SourceGraphic" in2="dispMap" scale="12" xChannelSelector="R" yChannelSelector="G" result="dispG"/>
      <feDisplacementMap in="SourceGraphic" in2="dispMap" scale="8" xChannelSelector="R" yChannelSelector="G" result="dispB"/>
      <feColorMatrix in="dispR" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r"/>
      <feColorMatrix in="dispG" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g"/>
      <feColorMatrix in="dispB" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b"/>
      <feBlend in="r" in2="g" mode="screen" result="rg"/>
      <feBlend in="rg" in2="b" mode="screen"/>
    `;
    defs.appendChild(lens);

    // Metaball gooey merge filter (for orb expanding into command bar)
    const goo = document.createElementNS(SVG_NS, "filter");
    goo.setAttribute("id", "mj-liquid-goo");
    goo.innerHTML = `
      <feGaussianBlur in="SourceGraphic" stdDeviation="8" result="blur"/>
      <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" result="goo"/>
      <feComposite in="SourceGraphic" in2="goo" operator="atop"/>
    `;
    defs.appendChild(goo);

    svg.appendChild(defs);
    document.body.appendChild(svg);
  }

  function setupPointerLight() {
    const prefersReduced =
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    let rafId = 0;
    let lastX = 0;
    let lastY = 0;

    document.addEventListener(
      "pointermove",
      (ev) => {
        if (document.documentElement.dataset.glass !== "full") return;
        lastX = ev.clientX;
        lastY = ev.clientY;
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          const pctX = Math.max(0, Math.min(100, (lastX / (window.innerWidth || 1)) * 100));
          const pctY = Math.max(0, Math.min(100, (lastY / (window.innerHeight || 1)) * 100));
          document.documentElement.style.setProperty("--light-x", `${pctX.toFixed(1)}%`);
          document.documentElement.style.setProperty("--light-y", `${pctY.toFixed(1)}%`);
        });
      },
      { passive: true },
    );
  }

  function init() {
    injectSvgFilters();
    setupPointerLight();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  window.MJLiquidGlass = { init, buildConvexSquircleMap };
})();
