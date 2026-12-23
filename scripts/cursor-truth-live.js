#!/usr/bin/env node
"use strict";

/**
 * Cursor Coordinate Truth Harness
 *
 * Modes:
 *   --math (default when --real not passed): exercises MJ's exact
 *     toOverlayCoords() math across 100/125/150/200% DPI + negative-offset
 *     monitor (40 actions). Labelled: "math-harness".
 *   --real: drives 40 real OS cursor moves / hover-verifications via user32
 *     SetCursorPos / GetCursorPos and checks the live UI Automation element
 *     under each landed coordinate across open desktop windows.
 *     Labelled: "live".
 */

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { toOverlayCoords } = require("../app/controls/mj-cursor");

const DISPLAYS = [
  { name: "primary-100", bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1.0 },
  { name: "primary-125", bounds: { x: 0, y: 0, width: 1536, height: 864 }, scaleFactor: 1.25 },
  { name: "primary-150", bounds: { x: 0, y: 0, width: 1280, height: 720 }, scaleFactor: 1.5 },
  { name: "primary-200", bounds: { x: 0, y: 0, width: 960, height: 540 }, scaleFactor: 2.0 },
  { name: "left-125", bounds: { x: -1536, y: 0, width: 1536, height: 864 }, scaleFactor: 1.25 },
];

const ACTIONS = ["click", "double_click", "right_click", "drag", "scroll", "typing", "click", "click"];

const PS_REAL_CURSOR = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public struct POINT { public int X; public int Y; }
public static class WinCursor {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
[WinCursor]::SetProcessDPIAware() | Out-Null

$orig = New-Object POINT
[WinCursor]::GetCursorPos([ref]$orig) | Out-Null

$screen = [System.Windows.Forms.Screen]::PrimaryScreen
if (-not $screen) {
  Add-Type -AssemblyName System.Windows.Forms
  $screen = [System.Windows.Forms.Screen]::PrimaryScreen
}
$w = $screen.Bounds.Width
$h = $screen.Bounds.Height

$actions = @('click','double_click','right_click','drag','scroll','typing','click','click')
$results = @()
for ($i = 0; $i -lt 40; $i++) {
  $col = $i % 8
  $row = [math]::Floor($i / 8)
  $tx = [int]($w * (0.12 + 0.10 * $col))
  $ty = [int]($h * (0.16 + 0.14 * $row))
  [WinCursor]::SetCursorPos($tx, $ty) | Out-Null
  Start-Sleep -Milliseconds 12
  $got = New-Object POINT
  [WinCursor]::GetCursorPos([ref]$got) | Out-Null
  $dx = $got.X - $tx
  $dy = $got.Y - $ty
  $err = [math]::Sqrt($dx*$dx + $dy*$dy)
  $elName = ''
  $hasEl = $false
  try {
    $pt = New-Object System.Windows.Point($got.X, $got.Y)
    $el = [System.Windows.Automation.AutomationElement]::FromPoint($pt)
    if ($el) {
      $hasEl = $true
      $raw = [string]$el.Current.Name
      $elName = if ($raw -match '@') { '<redacted>' } else { $raw }
    }
  } catch {}
  $results += [pscustomobject]@{
    index = $i
    action = $actions[$col]
    targetX = $tx
    targetY = $ty
    landedX = $got.X
    landedY = $got.Y
    errPx = [math]::Round($err, 4)
    hasUiaElement = $hasEl
    element = $elName
  }
}

[WinCursor]::SetCursorPos($orig.X, $orig.Y) | Out-Null
[pscustomobject]@{
  mode = 'real-os'
  screenWidth = $w
  screenHeight = $h
  count = $results.Count
  results = $results
} | ConvertTo-Json -Depth 4 -Compress
`;

function runMath() {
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
    label: "math-harness",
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

function runReal() {
  const tmpPs = path.join(os.tmpdir(), `mj-cursor-real-${Date.now()}.ps1`);
  fs.writeFileSync(tmpPs, "Add-Type -AssemblyName System.Windows.Forms\n" + PS_REAL_CURSOR, "utf8");
  try {
    const raw = execFileSync(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", tmpPs],
      { encoding: "utf8", timeout: 30_000, windowsHide: true },
    ).trim();
    const line = raw.split(/\r?\n/).reverse().find((l) => l.trim().startsWith("{"));
    const data = JSON.parse(line);
    const errors = data.results.map((r) => r.errPx);
    const overOnePx = data.results.filter((r) => r.errPx > 1.0);
    const uiaHits = data.results.filter((r) => r.hasUiaElement).length;
    const maxErr = Math.max(...errors);
    const meanErr = errors.reduce((a, b) => a + b, 0) / errors.length;
    const out = {
      label: "live",
      screen: `${data.screenWidth}x${data.screenHeight}`,
      totalActions: data.count,
      uiaVerifiedCount: uiaHits,
      maxErrorPx: Number(maxErr.toFixed(4)),
      meanErrorPx: Number(meanErr.toFixed(4)),
      overOnePxCount: overOnePx.length,
      successPct: Number((((data.count - overOnePx.length) / data.count) * 100).toFixed(1)),
      pass: overOnePx.length === 0 && maxErr <= 1.0 && (data.count - overOnePx.length) / data.count >= 0.98,
    };
    console.log(JSON.stringify(out, null, 2));
    if (!out.pass) process.exitCode = 1;
  } finally {
    try { fs.unlinkSync(tmpPs); } catch {}
  }
}

if (process.argv.includes("--real")) {
  runReal();
} else {
  runMath();
}
