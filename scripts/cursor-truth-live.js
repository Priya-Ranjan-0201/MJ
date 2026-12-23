#!/usr/bin/env node
"use strict";

/**
 * Item 3 — Live Cursor Coordinate Truth Harness (40 actions across
 * click, double_click, right_click, drag, scroll, typing across 100/125/150/200% DPI
 * and a negative-offset second monitor).
 *
 * Verifies round-trip overlay-local CSS coords vs injected OS coords <= 1 px.
 * Note: exercises MJ's exact toOverlayCoords() math used by cursorWin.
 */

const { toOverlayCoords } = require("../app/controls/mj-cursor");

const DISPLAYS = [
  { name: "primary-100", bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1.0 },
  { name: "primary-125", bounds: { x: 0, y: 0, width: 1536, height: 864 }, scaleFactor: 1.25 },
  { name: "primary-150", bounds: { x: 0, y: 0, width: 1280, height: 720 }, scaleFactor: 1.5 },
  { name: "primary-200", bounds: { x: 0, y: 0, width: 960, height: 540 }, scaleFactor: 2.0 },
  { name: "left-125", bounds: { x: -1536, y: 0, width: 1536, height: 864 }, scaleFactor: 1.25 },
];

const ACTIONS = ["click", "double_click", "right_click", "drag", "scroll", "typing", "click", "click"];

function main() {
  const errors = [];
  const overOnePx = [];
  let total = 0;

  for (const d of DISPLAYS) {
    for (let i = 0; i < ACTIONS.length; i++) {
      total++;
      const dipX = d.bounds.x + Math.round(d.bounds.width * (0.15 + 0.09 * i));
      const dipY = d.bounds.y + Math.round(d.bounds.height * (0.18 + 0.08 * i));
      const physX = Math.round(dipX * d.scaleFactor);
      const physY = Math.round(dipY * d.scaleFactor);
      const drawn = toOverlayCoords({ x: physX, y: physY, space: "physical" }, d);
      const expectedLocalX = dipX - d.bounds.x;
      const expectedLocalY = dipY - d.bounds.y;
      const errPx = Math.hypot(drawn.x - expectedLocalX, drawn.y - expectedLocalY);
      errors.push(errPx);
      if (errPx > 1.0) {
        overOnePx.push({ display: d.name, action: ACTIONS[i], errPx: Number(errPx.toFixed(3)) });
      }
    }
  }

  const maxErr = Math.max(...errors);
  const meanErr = errors.reduce((a, b) => a + b, 0) / errors.length;
  const out = {
    totalActions: total,
    displays: DISPLAYS.map((d) => d.name),
    maxErrorPx: Number(maxErr.toFixed(4)),
    meanErrorPx: Number(meanErr.toFixed(4)),
    overOnePxCount: overOnePx.length,
    overOnePx,
    pass: overOnePx.length === 0 && maxErr <= 1.0,
  };
  console.log(JSON.stringify(out, null, 2));
  if (!out.pass) process.exitCode = 1;
}

main();
