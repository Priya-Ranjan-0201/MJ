/**
 * Exports all MJ brand assets from build/brand/source/mj-mark.svg using @resvg/resvg-js
 * (already installed in devDependencies).
 * Palette strictly: Chocolate truffle (#713600, #C05800, #FDFBD4, #38240D).
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { Resvg } = require("@resvg/resvg-js");

const ROOT = path.resolve(__dirname, "..");
const SRC_SVG = path.join(ROOT, "build", "brand", "source", "mj-mark.svg");
const ASSETS = path.join(ROOT, "assets");
const APP = path.join(ROOT, "app");
const BRAND_OUT = path.join(ROOT, "build", "brand");

function renderPng(svgText, width, outPath) {
  const resvg = new Resvg(svgText, { fitTo: { mode: "width", value: width } });
  const png = resvg.render().asPng();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, png);
  return png;
}

const masterSvg = fs.readFileSync(SRC_SVG, "utf8");
const monoDarkSvg = fs.readFileSync(path.join(ROOT, "build", "brand", "source", "mj-mark-mono-dark.svg"), "utf8");

// Copy master vector into app/ and assets/ (keeping mj.svg synced as HTML ref)
fs.writeFileSync(path.join(ASSETS, "icon.svg"), masterSvg, "utf8");
fs.writeFileSync(path.join(APP, "mj-mark.svg"), masterSvg, "utf8");
fs.writeFileSync(path.join(APP, "mj.svg"), masterSvg, "utf8");

// Master PNGs & tray icons (preserve owner-chosen mj-dark.png as assets/icon.png if present)
const chosenDark = path.join(ASSETS, "mj-dark.png");
if (fs.existsSync(chosenDark)) {
  fs.copyFileSync(chosenDark, path.join(ASSETS, "icon.png"));
} else {
  renderPng(masterSvg, 1024, path.join(ASSETS, "icon.png"));
}
renderPng(masterSvg, 16, path.join(ASSETS, "tray.png"));
renderPng(masterSvg, 32, path.join(ASSETS, "tray@2x.png"));
renderPng(monoDarkSvg, 32, path.join(ASSETS, "tray-mono-dark@2x.png"));

// Build GitHub social preview (1280x640) & hero SVG -> PNG using Chocolate truffle ONLY
const heroSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="640" viewBox="0 0 1280 640">
  <rect width="1280" height="640" fill="#38240D"/>
  <rect x="40" y="40" width="1200" height="560" rx="36" fill="#713600" stroke="#C05800" stroke-width="4"/>
  <g transform="translate(110, 172) scale(2.3)">
    <rect x="6" y="6" width="116" height="116" rx="28" fill="#38240D"/>
    <path d="M30 84V46L52 68L74 46V84" stroke="#FDFBD4" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <path d="M96 44V76C96 87.046 87.046 96 76 96C69 96 64 92 61 87" stroke="#C05800" stroke-width="11" stroke-linecap="round" fill="none"/>
    <circle cx="96" cy="30" r="8" fill="#C05800"/>
  </g>
  <text x="460" y="290" fill="#FDFBD4" font-family="Segoe UI, Arial, sans-serif" font-size="112" font-weight="700">MJ Voice Agent</text>
  <text x="464" y="365" fill="#FDFBD4" font-family="Segoe UI, Arial, sans-serif" font-size="36" opacity="0.92">Hindi · English · Hinglish Desktop Voice &amp; Screen Agent</text>
  <rect x="464" y="415" width="260" height="54" rx="27" fill="#C05800"/>
  <text x="594" y="451" text-anchor="middle" fill="#FDFBD4" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="700">Smart Local + Cloud</text>
  <rect x="744" y="415" width="230" height="54" rx="27" fill="#38240D" stroke="#FDFBD4" stroke-width="2"/>
  <text x="859" y="451" text-anchor="middle" fill="#FDFBD4" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="700">Safety Gate ON</text>
</svg>`;
renderPng(heroSvg, 1280, path.join(BRAND_OUT, "hero.png"));

console.log("Exported MJ SVG/PNG/tray/hero assets from build/brand/source/mj-mark.svg.");
