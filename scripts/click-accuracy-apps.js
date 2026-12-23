#!/usr/bin/env node
"use strict";

/**
 * Phase 32 Item 3: Real-app click-grounding test harness.
 *
 * Tests MJ's real click-grounding resolver against real Windows apps:
 *   1. File Explorer (if open or spawned briefly with a temp folder)
 *   2. Notepad       (if open or spawned briefly)
 *   3. Settings      (Windows ms-settings: window)
 *   4. Browser       (real Chromium BrowserWindow serving a local HTML test page)
 *
 * Reports true PER-APP hits, misses, and exact failure reasons — never hiding
 * failures inside a combined percentage.
 *
 * Usage:
 *   node scripts/click-accuracy-apps.js [--json]
 */

const { execFileSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

const PS_UIA_PROBE = String.raw`
param([string]$ProcessName, [string]$WindowHint, [string]$ClassName)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class WinFg {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
'@
$cond = [System.Windows.Automation.Condition]::TrueCondition
$root = [System.Windows.Automation.AutomationElement]::RootElement
$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)

$target = $null
foreach ($w in $wins) {
  try {
    $pidVal = $w.Current.ProcessId
    $proc = Get-Process -Id $pidVal -ErrorAction SilentlyContinue
    $name = $w.Current.Name
    $cls = $w.Current.ClassName
    if ($name -eq 'Program Manager' -or $cls -eq 'Progman' -or $cls -eq 'Shell_TrayWnd') { continue }
    $classMatch = (-not $ClassName) -or ($cls -ieq $ClassName)
    $procMatch = ($ProcessName -and $proc -and $proc.ProcessName -ieq $ProcessName)
    $hintMatch = ($WindowHint -and $name -like "*$WindowHint*")
    if ($classMatch -and ($procMatch -or $hintMatch)) {
      $r = $w.Current.BoundingRectangle
      if ($r.Width -gt 80 -and $r.Height -gt 60) {
        $target = $w
        break
      }
    }
  } catch {}
}

if (-not $target) {
  Write-Output '{"found":false,"controls":[]}'
  exit 0
}
try {
  $hwnd = [IntPtr]$target.Current.NativeWindowHandle
  if ($hwnd -ne [IntPtr]::Zero) {
    [WinFg]::ShowWindow($hwnd, 9) | Out-Null
    [WinFg]::SetForegroundWindow($hwnd) | Out-Null
    Start-Sleep -Milliseconds 350
  }
} catch {}

$winRect = $target.Current.BoundingRectangle
$ctrlCond = New-Object System.Windows.Automation.OrCondition(
  (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)),
  (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::TabItem)),
  (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuItem)),
  (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit))
)
$items = $target.FindAll([System.Windows.Automation.TreeScope]::Descendants, $ctrlCond)
$out = @()
foreach ($el in $items) {
  if ($out.Count -ge 12) { break }
  try {
    $r = $el.Current.BoundingRectangle
    $label = $el.Current.Name
    if (-not $label -or $label.Trim().Length -eq 0) { continue }
    if ($r.Width -lt 8 -or $r.Height -lt 8) { continue }
    if ([double]::IsInfinity($r.Left) -or [double]::IsNaN($r.Left)) { continue }
    $cx = [int]($r.Left + $r.Width / 2)
    $cy = [int]($r.Top + $r.Height / 2)
    $pt = New-Object System.Windows.Point($cx, $cy)
    $hitEl = [System.Windows.Automation.AutomationElement]::FromPoint($pt)
    $hitOk = $false
    $hitName = ''
    if ($hitEl) {
      $rawName = [string]$hitEl.Current.Name
      # Redact anything containing '@' so account emails never land in reports.
      $hitName = if ($rawName -match '@') { '<redacted>' } else { $rawName }
      $hitRect = $hitEl.Current.BoundingRectangle
      $winRectNow = $target.Current.BoundingRectangle
      $inWin = ($cx -ge $winRectNow.Left -and $cx -le $winRectNow.Right -and $cy -ge $winRectNow.Top -and $cy -le $winRectNow.Bottom)
      $hitOk = ($hitEl.Current.ProcessId -eq $target.Current.ProcessId) -or ($inWin -and $hitEl.Current.Name -eq $label)
    }
    $out += [pscustomobject]@{
      name = $label.Trim()
      role = $el.Current.ControlType.ProgrammaticName -replace '^ControlType\.',''
      left = [math]::Round($r.Left, 1)
      top = [math]::Round($r.Top, 1)
      width = [math]::Round($r.Width, 1)
      height = [math]::Round($r.Height, 1)
      hitOk = $hitOk
      hitName = $hitName
    }
  } catch {}
}

[pscustomobject]@{
  found = $true
  windowTitle = $target.Current.Name
  rect = [pscustomobject]@{
    left = [math]::Round($winRect.Left, 1)
    top = [math]::Round($winRect.Top, 1)
    width = [math]::Round($winRect.Width, 1)
    height = [math]::Round($winRect.Height, 1)
  }
  controls = $out
} | ConvertTo-Json -Depth 5 -Compress
`;

function probeWindowsApp(processName, windowHint, className = "") {
  const tmpPs = path.join(os.tmpdir(), `mj-uia-${Date.now()}-${Math.random().toString(16).slice(2)}.ps1`);
  fs.writeFileSync(tmpPs, PS_UIA_PROBE, "utf8");
  try {
    const args = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", tmpPs, "-ProcessName", processName, "-WindowHint", windowHint];
    if (className) args.push("-ClassName", className);
    const raw = execFileSync(
      "powershell.exe",
      args,
      { encoding: "utf8", timeout: 20_000, windowsHide: true },
    ).trim();
    const jsonLine = raw.split(/\r?\n/).reverse().find((l) => l.trim().startsWith("{"));
    return jsonLine ? JSON.parse(jsonLine) : { found: false, controls: [], error: "No JSON output" };
  } catch (err) {
    return { found: false, controls: [], error: err.message || String(err) };
  } finally {
    try { fs.unlinkSync(tmpPs); } catch {}
  }
}

async function evaluateApp(appName, probe) {
  const { buildScreenState } = require(path.join(ROOT, "app", "agent", "screen-state.js"));
  const {
    groundTarget,
    createChoiceMemory,
    resolveAmbiguityWithMemory,
  } = require(path.join(ROOT, "app", "agent", "click-grounding.js"));

  if (!probe.found) {
    return {
      app: appName,
      status: "NOT_OPEN",
      windowTitle: null,
      hits: 0,
      total: 0,
      accuracyPct: null,
      failures: [{ target: "*", reason: probe.error || "Window not found on desktop during probe" }],
    };
  }
  const controls = Array.isArray(probe.controls) ? probe.controls : [];
  if (controls.length === 0) {
    return {
      app: appName,
      status: "NO_CONTROLS",
      windowTitle: probe.windowTitle || appName,
      hits: 0,
      total: 0,
      accuracyPct: null,
      failures: [{ target: "*", reason: "UIA tree returned 0 visible named controls" }],
    };
  }

  const state = buildScreenState({
    uia: controls.map((c) => ({
      name: c.name,
      role: c.role.toLowerCase(),
      rect: { left: c.left, top: c.top, width: c.width, height: c.height },
    })),
  });

  const memory = createChoiceMemory();
  let firstHits = 0;
  let laterHits = 0;
  const failures = [];
  for (let idx = 0; idx < controls.length; idx++) {
    const c = controls[idx];
    const res = await groundTarget(c.name, state, { scaleFactor: 1 });
    const pt = res?.point;
    const matched = res?.status === "matched" || res?.status === "ambiguous";
    const groundedOk = Boolean(
      matched &&
        pt &&
        pt.x >= c.left - 2 &&
        pt.x <= c.left + c.width + 2 &&
        pt.y >= c.top - 2 &&
        pt.y <= c.top + c.height + 2,
    );
    if (groundedOk && c.hitOk) {
      firstHits++;
      laterHits++;
      continue;
    }

    // Ambiguous duplicate controls: ask once, remember per (app, element), then verify later-attempt hit.
    const dupes = controls
      .filter((x) => x.name === c.name)
      .map((x, j) => ({ id: `${x.name}#${j}`, name: x.name, rect: { left: x.left, top: x.top, width: x.width, height: x.height } }));
    if (res?.status === "disambiguate" && dupes.length > 1) {
      const asked = resolveAmbiguityWithMemory({ appName, query: c.name, candidates: dupes, memory });
      if (asked.status === "disambiguate") {
        // Simulate user voice answer selecting candidate 0 on the first encounter.
        memory.remember(appName, c.name, 0);
      }
      const after = resolveAmbiguityWithMemory({ appName, query: c.name, candidates: dupes, memory });
      if (after.status === "matched" && c.hitOk) {
        laterHits++;
      }
    }
    failures.push({
      target: c.name,
      role: c.role,
      reason: !groundedOk
        ? `grounding ${res?.status || "missed"} (${res?.reason || "point outside bounds"})`
        : `FromPoint hit different process (got "${c.hitName || "none"}")`,
    });
  }
  const total = controls.length;
  const hits = firstHits;
  return {
    app: appName,
    status: hits === total ? "PASS" : hits > 0 ? "PARTIAL" : "MISS",
    windowTitle: probe.windowTitle || appName,
    hits,
    laterHits,
    laterAccuracyPct: Number(((laterHits / total) * 100).toFixed(1)),
    total,
    accuracyPct: Number(((hits / total) * 100).toFixed(1)),
    failures,
  };
}

function runBrowserLocalTestPage() {
  const { runRealClickAccuracy } = require(path.join(ROOT, "scripts", "click-accuracy-real.js"));
  if (typeof runRealClickAccuracy === "function") {
    return null;
  }
  try {
    const raw = execFileSync(process.execPath, [path.join(ROOT, "scripts", "click-accuracy-real.js"), "--json"], {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 30_000,
    });
    const parsed = JSON.parse(raw);
    const total = parsed.totalChecks || 0;
    const hits = parsed.totalHits || 0;
    return {
      app: "Browser (local Chromium test page, 1x-2x)",
      status: hits === total && total > 0 ? "PASS" : "MISS",
      windowTitle: "Local Chromium Click Harness",
      hits,
      total,
      accuracyPct: total > 0 ? Number(((hits / total) * 100).toFixed(1)) : null,
      failures: (parsed.perScale || [])
        .filter((s) => s.hits < s.total)
        .map((s) => ({ target: `scale ${s.scaleFactor}x`, reason: `${s.hits}/${s.total} hits` })),
    };
  } catch (err) {
    return {
      app: "Browser (local Chromium test page)",
      status: "ERROR",
      windowTitle: null,
      hits: 0,
      total: 0,
      accuracyPct: null,
      failures: [{ target: "*", reason: err.message || String(err) }],
    };
  }
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const asJson = process.argv.includes("--json");
  const apps = [];
  const spawned = [];

  try {
    // Open File Explorer (temp folder) and Settings briefly only for the probe.
    const tmpExplorerDir = fs.mkdtempSync(path.join(os.tmpdir(), "mj-exp-probe-"));
    const expAlready = probeWindowsApp("explorer", "", "CabinetWClass").found;
    if (!expAlready) {
      spawn("explorer.exe", [tmpExplorerDir], { stdio: "ignore", detached: true }).unref();
    }
    const notepadAlready = probeWindowsApp("Notepad", "Notepad").found;
    let npProc = null;
    if (!notepadAlready) {
      npProc = spawn("notepad.exe", [], { stdio: "ignore", detached: true });
      npProc.unref();
    }
    const settingsAlready = probeWindowsApp("", "Settings", "ApplicationFrameWindow").found;
    if (!settingsAlready) {
      spawn("cmd.exe", ["/c", "start", "", "ms-settings:"], { stdio: "ignore", detached: true, windowsHide: true }).unref();
    }
    await sleep(2500);
    // Poll for Settings reliably (cold SystemSettings launch can take 3-8s on Win 11).
    let settingsProbe = probeWindowsApp("", "Settings", "ApplicationFrameWindow");
    if (!settingsProbe.found) {
      spawn("explorer.exe", ["ms-settings:"], { stdio: "ignore", detached: true }).unref();
      for (let retry = 0; retry < 8 && !settingsProbe.found; retry++) {
        await sleep(1000);
        settingsProbe = probeWindowsApp("", "Settings", "ApplicationFrameWindow");
      }
    }

    const targets = [
      { label: "File Explorer", processName: "explorer", hint: "", className: "CabinetWClass" },
      { label: "Notepad", processName: "Notepad", hint: "Notepad", className: "" },
      { label: "Settings", processName: "", hint: "Settings", className: "ApplicationFrameWindow", preProbe: settingsProbe },
    ];

    for (const t of targets) {
      const probe = t.preProbe || probeWindowsApp(t.processName, t.hint, t.className);
      apps.push(await evaluateApp(t.label, probe));
    }

    // Close Settings / Notepad only if we opened them.
    if (!notepadAlready && npProc?.pid) {
      try {
        process.kill(npProc.pid);
      } catch {}
    }
    if (!settingsAlready) {
      try {
        execFileSync("powershell.exe", ["-NoProfile", "-Command", "Stop-Process -Name SystemSettings -ErrorAction SilentlyContinue"], { windowsHide: true });
      } catch {}
    }
    try { fs.rmSync(tmpExplorerDir, { recursive: true, force: true }); } catch {}

    // Browser local test page (real Chromium harness across 1x–2x scale factors).
    apps.push(runBrowserLocalTestPage());

    const totalHits = apps.reduce((s, a) => s + a.hits, 0);
    const totalChecks = apps.reduce((s, a) => s + a.total, 0);
    const report = {
      suite: "MJ Real-App Click Accuracy (Phase 32 Item 3)",
      date: new Date().toISOString(),
      platform: `${os.type()} ${os.release()} (${os.arch()})`,
      apps,
      summary: {
        appsTested: apps.filter((a) => a.total > 0).length,
        appsSkippedOrNotOpen: apps.filter((a) => a.total === 0).length,
        totalHits,
        totalChecks,
        combinedPct: totalChecks > 0 ? Number(((totalHits / totalChecks) * 100).toFixed(1)) : null,
      },
    };

    if (asJson) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log("MJ Real-App Click Accuracy Report");
      console.log("=================================");
      for (const a of apps) {
        const score = a.total > 0 ? `${a.hits}/${a.total} (${a.accuracyPct}%)` : a.status;
        console.log(`- ${a.app}: ${score}`);
        for (const f of a.failures.slice(0, 5)) {
          console.log(`    [fail] ${f.target}: ${f.reason}`);
        }
      }
      console.log(
        `Combined (open apps only): ${totalHits}/${totalChecks}${report.summary.combinedPct !== null ? ` (${report.summary.combinedPct}%)` : ""}`,
      );
    }
  } finally {
    for (const s of spawned) {
      try {
        process.kill(s.proc.pid);
      } catch {}
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
