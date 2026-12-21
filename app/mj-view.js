const $ = (id) => document.getElementById(id),
  all = (q) => document.querySelectorAll(q);

const icons = {
  home: "M3 10 12 3 21 10V21H15V14H9V21H3Z",
  mic: "M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0ZM5 10a7 7 0 0 0 14 0M12 17v4",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  link: "M9 14l6-6M7 10l-2 2a5 5 0 0 0 7 7l2-2M10 7l2-2a5 5 0 0 1 7 7l-2 2",
  clock: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 7v5l4 2",
  float: "M2 5h20v14H2ZM11 11h8v5h-8Z",
  settings:
    "M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z",
  globe:
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
  lock: "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3",
  cpu: "M7 7h10v10H7zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4",
  arrow: "M12 20V4M5 11l7-7 7 7",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
  check: "M20 6 9 17l-5-5",
};

for (const i of all("[data-icon]")) {
  const path = icons[i.dataset.icon];
  if (path) {
    i.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
      path +
      '"/></svg>';
  }
}
for (let i = 0; i < 5; i++) $("wave").append(document.createElement("b"));

let modeChosen = false;
let current = {},
  heard = "",
  toastTimer,
  lab = false,
  dictating = false;

/* ── Local UI Preferences (persisted safely in localStorage) ────────────── */
function loadPref(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}
function savePref(key, val) {
  try {
    localStorage.setItem(key, val);
  } catch {}
}

let activeThemeOverride = loadPref("mj.themeOverride", "");
let textSize = loadPref("mj.textSize", "default");
let assistMode = loadPref("mj.assistMode", "act");
let speedMode = loadPref("mj.speedMode", "balanced");
let mouseSpeed = loadPref("mj.mouseSpeed", "normal");
let retention = loadPref("mj.retention", "7d");
let historyFilter = "all";
const historyItems = [];

function applyThemeAttr(theme) {
  if (theme === "high-contrast") {
    activeThemeOverride = "high-contrast";
    savePref("mj.themeOverride", "high-contrast");
    document.documentElement.dataset.theme = "high-contrast";
  } else {
    activeThemeOverride = "";
    savePref("mj.themeOverride", "");
    if (theme === "light" || theme === "dark") {
      document.documentElement.dataset.theme = theme;
    } else {
      delete document.documentElement.dataset.theme;
    }
  }
  const active =
    activeThemeOverride === "high-contrast"
      ? "high-contrast"
      : theme || current.theme || "system";
  for (const b of all("[data-theme]")) {
    b.classList.toggle("selected", b.dataset.theme === active);
  }
}

function applyTextSize(size) {
  textSize = size || "default";
  savePref("mj.textSize", textSize);
  document.documentElement.dataset.textSize = textSize;
  for (const b of all("#textSizeSeg [data-size]")) {
    b.classList.toggle("selected", b.dataset.size === textSize);
  }
}

function applyAssistMode(m) {
  assistMode = m || "act";
  savePref("mj.assistMode", assistMode);
  for (const b of all("#assistModeSeg [data-assist]")) {
    b.classList.toggle("selected", b.dataset.assist === assistMode);
  }
  const hints = {
    act: "Act mode: MJ carries out steps directly and pauses only for protected actions.",
    guide: "Guide mode: MJ highlights where to click with arrows and callouts while you stay in control.",
    ask: "Ask mode: MJ explains the planned steps first and waits before acting.",
  };
  $("assistModeHint").textContent = hints[assistMode] || hints.act;
}

function applySpeedMode(m) {
  speedMode = m || "balanced";
  savePref("mj.speedMode", speedMode);
  for (const b of all("#speedModeSeg [data-speed]")) {
    b.classList.toggle("selected", b.dataset.speed === speedMode);
  }
}

function applyMouseSpeed(m) {
  mouseSpeed = m || "normal";
  savePref("mj.mouseSpeed", mouseSpeed);
  for (const b of all("#mouseSpeedSeg [data-mouse]")) {
    b.classList.toggle("selected", b.dataset.mouse === mouseSpeed);
  }
}

function applyRetention(m) {
  retention = m || "7d";
  savePref("mj.retention", retention);
  for (const b of all("#retentionSeg [data-retention]")) {
    b.classList.toggle("selected", b.dataset.retention === retention);
  }
}

applyTextSize(textSize);
applyAssistMode(assistMode);
applySpeedMode(speedMode);
applyMouseSpeed(mouseSpeed);
applyRetention(retention);
if (activeThemeOverride === "high-contrast") applyThemeAttr("high-contrast");

/* ── Mic Check + Device Picker + No-Speech Diagnostic ───────────────────── */
const stopMicCheck = microphoneCheck(
  $("checkMic"),
  $("micLevel"),
  $("micResult"),
);

async function populateMicDevices() {
  const sel = $("micDevice");
  if (!navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const inputs = devices.filter((d) => d.kind === "audioinput");
    if (!inputs.length) {
      $("micDeviceHint").textContent =
        "No microphone detected. Connect an input device and refresh.";
      return;
    }
    const prev = sel.value;
    sel.replaceChildren();
    inputs.forEach((d, idx) => {
      const opt = document.createElement("option");
      opt.value = d.deviceId || "default";
      opt.textContent = d.label || `Microphone ${idx + 1}`;
      sel.append(opt);
    });
    if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
    $("micDeviceHint").textContent =
      `${inputs.length} input device${inputs.length === 1 ? "" : "s"} available.`;
  } catch {
    $("micDeviceHint").textContent = "Grant mic permission to list device names.";
  }
}

function updateMicDiagnostic(msg) {
  const box = $("micDiagBox");
  const lower = String(msg || "").toLowerCase();
  if (!lower) {
    box.hidden = true;
    return;
  }
  if (lower.includes("no clear signal")) {
    box.hidden = false;
    $("micDiagTitle").textContent = "No clear speech detected";
    $("micDiagFix").textContent =
      "Check your hardware mute switch, raise input volume in Windows Sound settings, or pick another device above.";
  } else if (lower.includes("allow microphone")) {
    box.hidden = false;
    $("micDiagTitle").textContent = "Microphone permission blocked";
    $("micDiagFix").textContent =
      "Open Windows Settings → Privacy & security → Microphone and allow desktop apps.";
  } else if (lower.includes("no microphone found") || lower.includes("disconnected")) {
    box.hidden = false;
    $("micDiagTitle").textContent = "Microphone disconnected";
    $("micDiagFix").textContent =
      "Plug in or reconnect your headset/microphone, then run Test microphone again.";
  } else if (lower.includes("picking up sound")) {
    box.hidden = true;
  }
}

const micObserver = new MutationObserver(() => {
  updateMicDiagnostic($("micResult").textContent);
});
micObserver.observe($("micResult"), {
  childList: true,
  characterData: true,
  subtree: true,
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopMicCheck();
});
window.addEventListener("pagehide", () => stopMicCheck());

/* ── Ollama Polling & Rendering ─────────────────────────────────────────── */
let ollamaTimer = null,
  ollamaModels = [],
  ollamaPulling = false;

function stopOllamaPoll() {
  clearInterval(ollamaTimer);
  ollamaTimer = null;
}
function startOllamaPoll() {
  stopOllamaPoll();
  refreshOllama(false);
  ollamaTimer = setInterval(() => {
    if (!$("models").hidden && !ollamaPulling) refreshOllama(false);
  }, 30000);
}

function paintPrivacyMode(mode) {
  const active = mode || "ask-before-cloud";
  for (const b of all("#privacySeg [data-privacy]"))
    b.classList.toggle("selected", b.dataset.privacy === active);
  $("privacyModeHint").textContent =
    active === "local-only"
      ? "Strict offline mode: nothing leaves this computer. No cloud model will be called."
      : active === "cloud-allowed"
        ? "Allowed cloud providers may be used when faster or better for a task."
        : "Ask before sending voice or screenshots to any cloud provider (default).";
}

function renderOllama(res) {
  if (!res) return;
  const labels = {
    not_installed: "Not installed",
    installed_not_running: "Not running",
    running_no_models: "No models",
    running_with_models:
      (res.models?.length || 0) +
      " model" +
      ((res.models?.length || 0) === 1 ? "" : "s"),
  };
  const badge = $("ollamaBadge");
  badge.textContent = labels[res.state] || "Offline";
  badge.classList.toggle("warn", res.state !== "running_with_models");
  $("ollamaNextStep").textContent =
    res.nextStep || res.error || "Check http://localhost:11434";
  $("ollamaInstallBtn").hidden = res.state !== "not_installed";
  $("ollamaWarning").hidden = !res.warning;
  $("ollamaWarning").textContent = res.warning || "";
  if (res.host && document.activeElement !== $("ollamaHost"))
    $("ollamaHost").value = res.host;

  ollamaModels = res.models || [];
  const listEl = $("ollamaInstalled");
  listEl.replaceChildren();
  for (const m of ollamaModels) {
    const row = document.createElement("div");
    row.className = "mj-ollama-item";
    const info = document.createElement("div");
    info.className = "mj-toggle-copy";
    const name = document.createElement("b");
    name.textContent = m.name;
    const meta = document.createElement("small");
    meta.textContent = `${m.sizeGB} GB · ${m.supportsVision ? "Vision" : "Text"} · ${m.family || "local"}`;
    info.append(name, meta);
    const pills = document.createElement("div");
    pills.className = "mj-btn-inline";
    if (m.loaded) {
      const lp = document.createElement("span");
      lp.className = "mj-pill";
      lp.textContent = "Loaded";
      pills.append(lp);
    }
    const tp = document.createElement("span");
    tp.className = "mj-pill" + (m.supportsVision ? "" : " muted");
    tp.textContent = m.supportsVision ? "Vision" : "Text";
    pills.append(tp);
    row.append(info, pills);
    listEl.append(row);
  }

  if (res.tier) {
    $("ollamaRecsSummary").textContent =
      `Recommended models (${res.tier.tier} tier · ${res.tier.ramGb} GB RAM)`;
  }
  const recsEl = $("ollamaRecs");
  recsEl.replaceChildren();
  const installedSet = new Set(ollamaModels.map((m) => m.name));
  for (const r of res.recommended || []) {
    const row = document.createElement("div");
    row.className = "mj-ollama-item";
    const info = document.createElement("div");
    info.className = "mj-toggle-copy";
    const title = document.createElement("b");
    title.textContent = `${r.name} (${r.sizeGB} GB · ${r.role})`;
    const desc = document.createElement("small");
    desc.textContent = `${r.goodAt} · Languages: ${(r.languages || []).join(", ")}`;
    info.append(title, desc);
    const btn = document.createElement("button");
    btn.type = "button";
    const has = installedSet.has(r.name);
    btn.textContent = has ? "Installed" : "Download";
    btn.disabled = has || ollamaPulling || !res.running;
    btn.onclick = () => startOllamaPull(r.name);
    row.append(info, btn);
    recsEl.append(row);
  }
  if (res.state === "running_no_models") $("ollamaRecsDetails").open = true;
}

async function refreshOllama(verifyLibrary = false) {
  try {
    const res = await pilot.send("ollamaStatus", {
      host: $("ollamaHost").value.trim(),
      verifyLibrary,
    });
    renderOllama(res);
    return res;
  } catch {
    $("ollamaBadge").textContent = "Offline";
    $("ollamaBadge").classList.add("warn");
    return null;
  }
}

async function startOllamaPull(model) {
  ollamaPulling = true;
  $("ollamaPullBox").hidden = false;
  $("ollamaPullLabel").textContent = `Downloading ${model}…`;
  $("ollamaPullBar").value = 0;
  try {
    const out = await pilot.send("ollamaPull", {
      model,
      host: $("ollamaHost").value.trim(),
    });
    if (out?.ok) {
      toast(`Downloaded ${model}`);
      await refreshOllama(false);
    } else if (out?.cancelled) {
      toast(`Cancelled ${model}`);
    } else {
      toast(out?.error || `Could not download ${model}`);
    }
  } finally {
    ollamaPulling = false;
    $("ollamaPullBox").hidden = true;
  }
}

/* ── Navigation ─────────────────────────────────────────────────────────── */
function tab(id) {
  if (id !== "voice") stopMicCheck();
  if (id === "voice") populateMicDevices();
  if (id === "models") startOllamaPoll();
  else stopOllamaPoll();
  for (const s of all("section")) {
    const active = s.id === id;
    s.hidden = !active;
    if (active) {
      s.classList.remove("mj-enter");
      void s.offsetWidth;
      s.classList.add("mj-enter");
    }
  }
  for (const b of all("nav button, aside > [data-tab]")) {
    const selected = b.dataset.tab === id;
    b.classList.toggle("selected", selected);
    if (selected) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
}

/* ── Tasks Plan & Dry-run Preview ───────────────────────────────────────── */
function renderTaskPlan(plan) {
  const list = $("taskStepsList");
  const badge = $("tasksPlanBadge");
  $("taskStepsSkeleton").hidden = false;
  setTimeout(() => ($("taskStepsSkeleton").hidden = true), 120);
  if (!plan) {
    badge.textContent = "Idle";
    badge.className = "mj-pill muted";
    return;
  }
  badge.textContent = plan.stopped
    ? "Stopped"
    : plan.running
      ? `Step ${plan.index} / ${plan.total}`
      : "Complete";
  badge.className = plan.stopped
    ? "mj-pill warn"
    : plan.running
      ? "mj-pill"
      : "mj-pill";
  list.replaceChildren();
  const total = Math.max(1, plan.total || 1);
  const doneCount = plan.completed ?? Math.max(0, (plan.index || 1) - 1);
  for (let i = 1; i <= total; i++) {
    const li = document.createElement("li");
    const isDone = i <= doneCount || (!plan.running && !plan.stopped);
    const isActive = plan.running && i === plan.index;
    li.className = "mj-step-item" + (isDone ? " done" : isActive ? " active" : "");
    const mark = document.createElement("span");
    mark.className = "mj-step-check";
    mark.textContent = isDone ? "✓" : String(i);
    const text = document.createElement("span");
    text.textContent =
      i === plan.index && plan.title ? plan.title : `Step ${i}`;
    li.append(mark, text);
    list.append(li);
  }
}

function buildDryRunPreview(raw) {
  const text = String(raw || "").trim();
  const box = $("dryRunPreview");
  if (!text) {
    box.hidden = true;
    return;
  }
  const lower = text.toLowerCase();
  const risky = /\b(delete|remove|pay|buy|send|email|format|uninstall|shutdown|restart)\b/i.test(text);
  const steps = [];
  if (/youtube/.test(lower)) {
    steps.push("Parse YouTube query locally (no cloud needed).");
    steps.push("Open Chrome tab to YouTube search results.");
  } else if (/notepad|calculator|calc|chrome|paint/.test(lower)) {
    steps.push("Match application name against local Windows launchers.");
    steps.push("Launch or focus the target application window.");
  } else if (/number|label/.test(lower)) {
    steps.push("Capture accessibility/screen targets locally.");
    steps.push("Draw numbered overlay badges on clickable controls.");
  } else {
    steps.push("Classify command intent (local rule vs configured model).");
    steps.push(`Execute in ${assistMode.toUpperCase()} mode with safety check.`);
  }
  if (risky) {
    steps.push('Pause and ask for explicit "yes, confirm" before any irreversible step.');
  } else {
    steps.push("Verify the resulting window or UI state.");
  }
  box.replaceChildren();
  const head = document.createElement("b");
  head.textContent = `Preview (${assistMode.toUpperCase()} mode · nothing executed):`;
  box.append(head);
  steps.forEach((s, i) => {
    const row = document.createElement("div");
    row.textContent = `${i + 1}. ${s}`;
    box.append(row);
  });
  box.hidden = false;
}

/* ── History Filtering & Export ─────────────────────────────────────────── */
function renderHistory() {
  const q = ($("historySearch").value || "").trim().toLowerCase();
  const feed = $("feed");
  feed.replaceChildren();
  let errors = 0;
  for (const item of historyItems) {
    if (item.kind === "error") errors++;
    if (historyFilter === "error" && item.kind !== "error") continue;
    if (historyFilter === "done" && item.kind !== "done") continue;
    if (q && !item.text.toLowerCase().includes(q)) continue;
    const row = document.createElement("div");
    row.className = item.kind || "";
    const msg = document.createElement("span");
    msg.textContent = item.text;
    const time = document.createElement("time");
    time.textContent = item.time;
    row.append(msg, time);
    feed.append(row);
  }
  $("statEvents").textContent = String(historyItems.length);
  $("statErrors").textContent = String(errors);
}

/* ── Settings Painting ──────────────────────────────────────────────────── */
function paintSettingsPage(d) {
  const ver = d.version || "0.9.0-beta";
  $("settingsVersion").textContent = "v" + ver;
  const aiLine =
    ($("provider")?.textContent || "Local commands") +
    (d.model ? " · " + d.model : "");
  $("settingsAiLine").textContent = d.configured
    ? aiLine
    : "Local commands · No API key needed";
  $("settingsShortcut").textContent =
    d.shortcut || (d.shortcutFixed ? "Managed by desktop" : "Not set");
  $("changeShortcut").disabled = !!d.shortcutFixed;
  const places =
    d.platform === "darwin" ? ["Menu bar", "Dock"] : ["Tray", "Taskbar"];
  for (const btn of all("#showSeg [data-show]")) {
    if (btn.dataset.show === "bar") btn.textContent = places[0];
    if (btn.dataset.show === "dock") btn.textContent = places[1];
    btn.classList.toggle("selected", (d.show || "both") === btn.dataset.show);
    btn.disabled = !!d.active;
  }
  $("loginRow").hidden = d.startAtLoginAvailable === false;
  $("startAtLogin").checked = !!d.startAtLogin;
  $("startAtLogin").disabled = !!d.active;
  if (d.startAtLoginError) $("loginInfo").textContent = d.startAtLoginError;
  else $("loginInfo").textContent = "Start MJ automatically when you sign in.";

  const review = d.review || "matters";
  $("reviewSelect").value = review;
  $("reviewSelect").disabled = !!d.active;
  for (const b of all("#permModeSeg [data-perm]")) {
    b.classList.toggle("selected", b.dataset.perm === review);
    b.disabled = !!d.active;
  }
  $("settingsReviewInfo").textContent =
    review === "never"
      ? "Full Control is ON: routine actions run directly. Pay, delete, send, run, and agree always ask."
      : review === "all"
        ? "Careful mode: MJ asks before every click and keystroke."
        : "Smooth mode (default): critical actions (pay, delete, send, run, agree) always ask for your safety.";
  $("slowMode").checked = !!d.slow;
  $("slowMode").disabled = !!d.active;

  $("settingsMemoryCount").textContent =
    (d.canRemember ? "" : "Device encryption unavailable · ") +
    (d.memoryCount || 0) +
    " / 16 entries stored locally.";
  $("settingsForgetMemory").disabled = !!d.active;

  const langSel = $("langSelect");
  if (
    Array.isArray(d.languages) &&
    langSel.options.length !== d.languages.length
  ) {
    langSel.replaceChildren();
    for (const item of d.languages) {
      const opt = document.createElement("option");
      opt.value = item.id;
      opt.textContent = item.native
        ? item.native +
          (item.label && item.label !== item.native
            ? " (" + item.label + ")"
            : "")
        : item.label || item.id;
      langSel.append(opt);
    }
  }
  if (d.language) langSel.value = d.language;
  langSel.disabled = !!d.active;

  $("settingsDailyRow").hidden = !d.packaged;
  $("settingsDaily").checked = !!(d.daily && d.packaged);
  const up = d.update || {};
  $("settingsUpdateInfo").textContent =
    "MJ v" +
    (up.version || ver) +
    " · " +
    (up.phase === "available"
      ? "Update available"
      : up.phase === "current"
        ? "Up to date"
        : up.phase === "downloading"
          ? "Downloading " + (up.percent || 0) + "%"
          : "Private offline-first voice agent");

  const perms = d.permissions || {};
  const list = [];
  if (d.voiceEnabled !== false)
    list.push({
      id: "mic",
      title: "Microphone",
      detail: "To hear your voice commands",
      state: perms.mic || "granted",
    });
  if (d.platform !== "win32") {
    list.push({
      id: "input",
      title: "Click and type",
      detail: "Only when you ask for something",
      state: perms.input || "granted",
    });
    list.push({
      id: "screen",
      title: "See your screen",
      detail: "To find the right control",
      state: perms.screen || "granted",
    });
  }
  const anyOff = list.some((r) =>
    ["allow", "settings", "help", "restricted"].includes(r.state),
  );
  $("accessSummary").textContent = anyOff
    ? "Some permissions need attention."
    : "Everything is on and ready.";
  const box = $("accessRows");
  box.replaceChildren();
  for (const r of list) {
    const off = ["allow", "settings", "help", "restricted"].includes(r.state);
    const row = document.createElement("div");
    row.className = "mj-access-item";
    const dot = document.createElement("span");
    dot.className = "mj-dot" + (off ? " off" : "");
    const copy = document.createElement("div");
    copy.className = "mj-toggle-copy";
    const b = document.createElement("b");
    b.textContent = r.title;
    const sm = document.createElement("small");
    sm.textContent = r.detail;
    copy.append(b, sm);
    row.append(dot, copy);
    if (off && r.state !== "restricted") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Turn on";
      btn.onclick = () => action("accessFix", r.id);
      row.append(btn);
    } else {
      const pill = document.createElement("span");
      pill.className = "mj-pill" + (off ? " warn" : "");
      pill.textContent = off ? "Restricted" : "On";
      row.append(pill);
    }
    box.append(row);
  }
}

async function runHealthCheck() {
  const out = $("healthCheckResult");
  out.replaceChildren();
  const addRow = (label, status, ok) => {
    const row = document.createElement("div");
    row.className = "mj-health-row";
    const k = document.createElement("span");
    k.textContent = label;
    const v = document.createElement("span");
    v.className = "mj-pill" + (ok ? "" : " warn");
    v.textContent = status;
    row.append(k, v);
    out.append(row);
  };
  addRow("UI & IPC bridge", typeof pilot?.send === "function" ? "OK" : "Unavailable", typeof pilot?.send === "function");
  addRow("Theme contrast", activeThemeOverride === "high-contrast" ? "High Contrast" : "WCAG AA", true);
  addRow("Media API", navigator.mediaDevices ? "Available" : "Missing", !!navigator.mediaDevices);
  const ol = await refreshOllama(false);
  addRow(
    "Local Ollama",
    ol?.state === "running_with_models"
      ? `${ol.models.length} model(s)`
      : ol?.state || "Offline",
    ol?.state === "running_with_models",
  );
  addRow("Memory encryption", current.canRemember ? "Enabled" : "Session only", !!current.canRemember);
  if (typeof pilot?.voice === "function") {
    try {
      const vs = await pilot.voice("getState", {});
      const isLegacy = vs?.voicePath === "legacy-powershell" || vs?.legacyPsVoice === true;
      addRow(
        "Voice path",
        isLegacy ? "Legacy PowerShell" : "New pipeline (voiceBridge)",
        !isLegacy,
      );
    } catch {
      addRow("Voice path", "Unavailable", false);
    }
    try {
      const stt = await pilot.voice("detectStt", { refresh: false });
      const row = document.createElement("div");
      row.className = "mj-health-row";
      const k = document.createElement("span");
      k.textContent = "Local STT";
      const right = document.createElement("span");
      right.style.display = "inline-flex";
      right.style.alignItems = "center";
      right.style.gap = "8px";
      const v = document.createElement("span");
      v.className = "mj-pill" + (stt?.found ? "" : " warn");
      v.textContent = stt?.found
        ? `${stt.engine} (${stt.source})`
        : stt?.installCommand
          ? "Not installed"
          : "Unavailable";
      right.append(v);
      if (!stt?.found) {
        const fixCmd = stt?.installCommand || "pip install faster-whisper";
        const fixBtn = document.createElement("button");
        fixBtn.type = "button";
        fixBtn.className = "mj-btn";
        fixBtn.id = "fixSttBtn";
        fixBtn.textContent = "Fix STT";
        fixBtn.title = fixCmd;
        fixBtn.addEventListener("click", async () => {
          try {
            await navigator.clipboard?.writeText(fixCmd);
            toast(`Copied install command: ${fixCmd}`);
          } catch {
            toast(`Run in terminal: ${fixCmd}`);
          }
        });
        const recheckBtn = document.createElement("button");
        recheckBtn.type = "button";
        recheckBtn.className = "mj-btn";
        recheckBtn.id = "recheckSttBtn";
        recheckBtn.textContent = "Re-check";
        recheckBtn.addEventListener("click", async () => {
          await pilot.voice("detectStt", { refresh: true });
          await runHealthCheck();
        });
        right.append(fixBtn, recheckBtn);
      }
      row.append(k, right);
      out.append(row);
    } catch {
      addRow("Local STT", "Check failed", false);
    }
  }
  if (typeof pilot?.agent === "function") {
    try {
      const ah = await pilot.agent("getHealth", {});
      addRow("Safety monitor", ah?.safetyMode ? `Active (${ah.safetyMode})` : "Active", true);
    } catch {
      addRow("Safety monitor", "Unavailable", false);
    }
  }
}

/* ── Toast & Helpers ────────────────────────────────────────────────────── */
function toast(msg) {
  $("toast").hidden = false;
  $("toast").textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 4200);
}

function mode() {
  const live = $("mode").value === "live";
  $("modeInfo").textContent = live
    ? "Say “Hey MJ” to start AI voice and screen sharing. Charges may apply with cloud providers."
    : "Only listed local commands run. No cloud audio leaves your device.";
}

function paintUpdate(d) {
  const { phase, version, percent } = d.update || {};
  const button = $("upgrade");
  const labels = {
    checking: "Checking…",
    available: "Install & restart",
    downloading: "Downloading " + percent + "%",
    installing: "Restarting…",
    waiting: "Restart to update",
    manual: "View release ↗",
    retry: "Retry install",
    offline: "Retry check",
  };
  const label = labels[phase] || "Check for updates";
  const downloading = phase === "downloading";
  const box = $("updates");
  box.dataset.phase = phase || "idle";
  button.setAttribute("aria-label", label);
  button.disabled = ["checking", "downloading", "installing"].includes(phase);
  button.classList.toggle("new", !!version && !button.disabled);
  const titles = {
    current: "Up to date",
    offline: "Could not connect",
    retry: "Update failed",
    waiting: "Ready to restart",
    available: "Update available",
    manual: "Manual update",
    checking: "Checking for updates…",
    installing: "Restarting MJ…",
    downloading: "Downloading update",
  };
  const hints = {
    available: "Click to install and restart MJ.",
    current: "Click to check again.",
    waiting: "End your session, then click to restart.",
    downloading:
      "MJ will restart after the download unless a session is active.",
    offline: "Check your connection and click to retry.",
    retry: "Click to retry the installation.",
    manual: "Click to open the release page.",
  };
  $("release").textContent = titles[phase] || label;
  $("updatePercent").textContent = downloading ? percent + "%" : "";
  $("updateBar").hidden = !downloading;
  $("updateBar").value = percent || 0;
  $("updateHint").textContent =
    "MJ " +
    (version || d.version || "0.9.0-beta") +
    (hints[phase] ? " · " + hints[phase] : "");
  $("daily").checked = d.daily && d.packaged;
  $("daily").parentElement.hidden = !d.packaged;
}

/* ── Main Paint Loop ────────────────────────────────────────────────────── */
function paint(d) {
  if (d.kind === "ollamaProgress" && d.ollamaProgress) {
    const p = d.ollamaProgress;
    $("ollamaPullBox").hidden = false;
    $("ollamaPullLabel").textContent =
      `Downloading ${p.model}: ${p.status || ""}${p.percent != null ? " (" + p.percent + "%)" : ""}`;
    if (p.percent != null) $("ollamaPullBar").value = p.percent;
    return;
  }
  if (d.privacyMode) paintPrivacyMode(d.privacyMode);
  if (d.ollamaHost && !$("ollamaHost").value) $("ollamaHost").value = d.ollamaHost;
  paintUpdate(d);

  const plan = d.planProgress;
  $("taskPlan").hidden = !plan;
  if (plan) {
    $("planIndex").textContent =
      (plan.stopped ? "Stopped · " : plan.running ? "Step " : "Done · ") +
      plan.index +
      " / " +
      plan.total;
    $("planAction").textContent = plan.title;
    $("planBar").max = plan.total;
    $("planBar").value = plan.completed ?? plan.index - 1;
    $("taskPlan").dataset.phase = plan.stopped
      ? "stopped"
      : plan.running
        ? "working"
        : "complete";
  }
  renderTaskPlan(plan);

  $("routine").checked = d.review === "never";
  $("routine").disabled = !!d.active;
  $("spaceCard").hidden = !d.spaceSupported;
  $("macBarHint").hidden = d.macBarShortcut === undefined;
  if (d.macBarShortcut !== undefined)
    $("macBarHint").textContent = d.macBarShortcut
      ? "Control + Space shows or hides the floating bar. Double Space works separately."
      : "Control + Space is busy. Check Keyboard Shortcuts → Input Sources in macOS.";
  $("desktopCard").hidden = d.provider === "minicpm";
  $("pointerCard").hidden = d.smartMouse === undefined;
  for (const id of [
    "spaceShortcuts",
    "shareDesktop",
    "smartMouse",
    "rememberChats",
  ]) {
    $(id).disabled = !!d.active;
    $(id).checked = !!d[id];
  }
  $("rememberChats").disabled = !!d.active || !d.canRemember;
  $("forgetMemory").disabled = !!d.active;
  $("memoryInfo").textContent =
    (d.canRemember ? "" : "Device encryption unavailable. Session only. ") +
    (d.memoryCount || 0) +
    " / 16 entries · Encrypted locally on this device.";
  $("chooseFile").disabled = !!d.active;
  $("forgetFile").disabled = !!d.active;
  $("showFile").disabled = !!d.active;
  $("showFile").hidden = $("forgetFile").hidden = !d.taskFile;
  $("taskFile").textContent =
    d.taskFile ||
    "Saved screenshots and chosen files appear here until you clear them or quit.";
  $("routineInfo").textContent =
    d.review === "never"
      ? "Full Control is ON: routine actions run directly. Critical actions (send, delete, pay, install, security) always ask. Press Esc to stop."
      : "Smooth mode is ON (safe default): routine actions run directly; sensitive actions ask first. Press Esc to stop.";
  $("analyticsCard").hidden = !d.analyticsSupported;
  $("analytics").checked = !!d.analyticsEnabled;

  current = d;
  const names = {
    gemini: "Gemini Live",
    api: "OpenAI Realtime",
    openai: "OpenAI",
    chatgpt: "ChatGPT via Codex",
    google: "Google Gemini",
    routerlive: "Gemini via OpenRouter",
    custom: "Custom endpoint",
    local: "Local commands",
  };
  $("model").textContent = $("provider").textContent =
    names[d.provider] || d.provider;
  $("detail").textContent = d.configured
    ? (d.model || "Default model") +
      " · " +
      (d.direct
        ? "Direct voice available"
        : "Text and screenshots · Local dictation")
    : "No API key required for built-in commands.";
  $("hotkey").textContent = d.shortcut || "Sidebar toggle";
  for (const button of all('[data-op="bar"]')) {
    button.setAttribute("aria-pressed", String(!!d.barVisible));
    button.title = d.barVisible ? "Hide floating bar" : "Show floating bar";
  }
  $("review").textContent =
    "Approvals: " +
    ({
      all: "Careful",
      clicks: "Clicks",
      never: "Full Control",
      matters: "Smooth",
    }[d.review] || "Settings");
  $("hands").hidden = d.review !== "never";
  for (const el of all("[data-windows]")) el.hidden = d.windows === false;
  $("demo").hidden = !d.lab;
  if (typeof d.sound === "boolean") $("sound").checked = d.sound;
  if (typeof d.legacyPsVoice === "boolean" && $("legacyPsVoice")) {
    $("legacyPsVoice").checked = d.legacyPsVoice;
  }
  if (
    !modeChosen &&
    d.direct &&
    $("mode").value !== "live" &&
    d.wake === "off"
  ) {
    $("mode").value = "live";
    mode();
  }
  if (activeThemeOverride === "high-contrast") {
    applyThemeAttr("high-contrast");
  } else {
    applyThemeAttr(d.theme);
  }
  paintSettingsPage(d);

  if (d.kind === "lab") lab = true;
  if (d.kind === "dictating") dictating = true;
  if (["stop", "error", "done", "dictated"].includes(d.kind)) {
    lab = false;
    dictating = false;
  }
  const wake = d.wake !== "off",
    listening = d.voice || dictating || d.wake === "awake";
  $("handsFreeToggle").checked = wake;
  const occupied = !!(d.active || wake || listening || d.startingMic);
  if (occupied) stopMicCheck();
  $("checkMic").disabled = occupied;
  $("chatAudioOption").hidden = d.provider !== "chatgpt";
  $("chatAudio").disabled = occupied;
  $("chatAudio").checked = !!d.chatAudio;
  $("chatAudioHint").textContent =
    d.voiceEnabled === false
      ? "Enable Voice in Settings first."
      : d.chatAudio
        ? "Voice requests send audio and screen images to ChatGPT."
        : "Direct audio is off." +
          (d.packagedSpeech
            ? ""
            : " This build has no bundled Whisper. You can still type.");
  $("privacy").textContent = d.startingMic
    ? "Mic starting"
    : d.muted
      ? "Mic muted"
      : listening
        ? "Listening"
        : wake
          ? "Hey MJ ready"
          : "Mic off";
  $("privacy").classList.toggle("on", wake || listening);
  $("state").textContent = d.startingMic
    ? "Starting voice…"
    : d.muted
      ? "Muted"
      : lab
        ? "Running offline test"
        : listening
          ? "Listening…"
          : d.active
            ? "Working…"
            : wake
              ? "Say “Hey MJ”"
              : "What can I do for you?";

  if (
    !d.voice ||
    d.muted ||
    [
      "reply",
      "done",
      "missed",
      "paused",
      "stop",
      "error",
      "ended",
      "notice",
    ].includes(d.kind)
  )
    heard = "";
  else if (d.kind === "heard") {
    heard = d.text;
    updateWhatIHeard(d.text, d.confidence ?? null, d.language ?? null);
  }

  $("hint").textContent = d.startingMic
    ? "Wait for Listening before speaking."
    : d.muted
      ? "Tap Space once to unmute."
      : lab
        ? "Scripted offline session"
        : d.voice
          ? "Voice and screen sharing active"
          : dictating
            ? "Speak one command."
            : d.wake === "awake"
              ? "Try “open calculator” or “scroll down”."
              : wake
                ? "Follow up within 30 seconds without repeating Hey MJ."
                : "Type a command or use the microphone. English, Hindi, and Hinglish supported.";
  $("wave").classList.toggle("active", !!(listening || d.active || lab));
  const micModel =
    d.provider === "chatgpt" &&
    d.direct &&
    (d.chatAudioModels?.includes(d.model) ? d.model : d.chatAudioModels?.[0]);
  $("mic").title = micModel
    ? "Start voice and share screen with " + micModel
    : d.direct
      ? "Start AI voice and share screen"
      : "Dictate one command";
  if (micModel && micModel !== d.model)
    $("detail").textContent = "Text: " + d.model + " · Voice: " + micModel;
  for (const b of all("[data-start]"))
    b.textContent = wake ? "Turn off Hey MJ" : "Enable “Hey MJ”";
  $("mode").disabled = wake;
  $("liveReplies").checked = d.liveReplies !== false;
  if (heard) $("hint").textContent = "Heard · " + heard;
  if (d.kind === "heard") return;
  if (d.kind === "dictating" && d.text.startsWith("Say your"))
    $("hint").textContent = d.text;
  if (d.text) {
    historyItems.unshift({
      text: d.text,
      kind: d.kind || "info",
      time: new Date().toLocaleTimeString("en-GB"),
    });
    if (historyItems.length > 100) historyItems.pop();
    renderHistory();
    $("latest").textContent = d.text + " ›";
    if (d.kind === "error" || d.text.startsWith("Try open")) toast(d.text);
  }
}

async function action(op, data) {
  if (op !== "state") stopMicCheck();
  try {
    const d = await pilot.send(op, data);
    if (typeof d === "string") {
      toast(d);
      return false;
    }
    if (d) paint(d);
    return true;
  } catch {
    toast("Could not complete that action. Check Settings.");
    return false;
  }
}

/* ── Ctrl+K Command Palette ─────────────────────────────────────────────── */
const paletteCommands = [
  { label: "Go to Home", group: "Navigation", run: () => tab("home") },
  { label: "Go to Voice", group: "Navigation", run: () => tab("voice") },
  { label: "Go to Tasks & Plans", group: "Navigation", run: () => tab("tasks") },
  { label: "Go to Connections", group: "Navigation", run: () => tab("models") },
  { label: "Go to History", group: "Navigation", run: () => tab("history") },
  { label: "Go to Settings", group: "Navigation", run: () => tab("settings") },
  { label: "Toggle floating assistant bar", group: "Action", run: () => action("bar") },
  { label: "Start dictation", group: "Action", run: () => action("dictate") },
  { label: "Stop current session", group: "Action", run: () => action("stop") },
  { label: "Run health check", group: "Diagnostics", run: () => { tab("settings"); runHealthCheck(); } },
  { label: "Check for updates", group: "Action", run: () => action("scan") },
  { label: "Test microphone", group: "Voice", run: () => { tab("voice"); $("checkMic").click(); } },
  { label: "Theme: Light", group: "Appearance", run: () => { applyThemeAttr("light"); action("theme", "light"); } },
  { label: "Theme: Dark", group: "Appearance", run: () => { applyThemeAttr("dark"); action("theme", "dark"); } },
  { label: "Theme: Auto", group: "Appearance", run: () => { applyThemeAttr("system"); action("theme", "system"); } },
  { label: "Theme: High Contrast", group: "Appearance", run: () => applyThemeAttr("high-contrast") },
  { label: "Text size: Large", group: "Appearance", run: () => applyTextSize("large") },
  { label: "Text size: Default", group: "Appearance", run: () => applyTextSize("default") },
  { label: "Mode: Act", group: "Tasks", run: () => { tab("tasks"); applyAssistMode("act"); } },
  { label: "Mode: Guide", group: "Tasks", run: () => { tab("tasks"); applyAssistMode("guide"); } },
  { label: "Mode: Ask", group: "Tasks", run: () => { tab("tasks"); applyAssistMode("ask"); } },
  { label: "Routine: Open Notepad (Notepad kholo)", group: "Routine", run: () => { tab("home"); $("prompt").value = "Notepad kholo"; $("prompt").focus(); } },
  { label: "Routine: Show numbered controls", group: "Routine", run: () => { tab("home"); $("prompt").value = "show numbers"; $("prompt").focus(); } },
  { label: "Routine: Search YouTube", group: "Routine", run: () => { tab("home"); $("prompt").value = "YouTube par AI tutorials search karo"; $("prompt").focus(); } },
];

let paletteOpen = false,
  paletteIdx = 0,
  paletteFiltered = [],
  lastFocus = null;

function renderPalette() {
  const q = ($("paletteInput").value || "").trim().toLowerCase();
  paletteFiltered = paletteCommands.filter(
    (c) =>
      !q ||
      c.label.toLowerCase().includes(q) ||
      c.group.toLowerCase().includes(q),
  );
  if (paletteIdx >= paletteFiltered.length) paletteIdx = 0;
  const list = $("paletteList");
  list.replaceChildren();
  if (!paletteFiltered.length) {
    const empty = document.createElement("div");
    empty.className = "mj-palette-empty";
    empty.textContent = "No matching commands.";
    list.append(empty);
    return;
  }
  paletteFiltered.forEach((cmd, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mj-palette-item";
    btn.setAttribute("role", "option");
    btn.setAttribute("aria-selected", String(idx === paletteIdx));
    const title = document.createElement("span");
    title.textContent = cmd.label;
    const grp = document.createElement("small");
    grp.textContent = cmd.group;
    btn.append(title, grp);
    btn.onmouseenter = () => {
      paletteIdx = idx;
      for (const [j, el] of [...list.children].entries()) {
        el.setAttribute("aria-selected", String(j === idx));
      }
    };
    btn.onclick = () => {
      closePalette();
      cmd.run();
    };
    list.append(btn);
  });
}

function openPalette() {
  lastFocus = document.activeElement;
  paletteOpen = true;
  paletteIdx = 0;
  $("cmdPalette").hidden = false;
  $("paletteInput").value = "";
  renderPalette();
  $("paletteInput").focus();
}

function closePalette() {
  if (!paletteOpen) return;
  paletteOpen = false;
  $("cmdPalette").hidden = true;
  if (lastFocus?.focus) lastFocus.focus();
}

$("openPalette").onclick = openPalette;
$("cmdPalette").onclick = (e) => {
  if (e.target === $("cmdPalette")) closePalette();
};
$("paletteInput").oninput = () => {
  paletteIdx = 0;
  renderPalette();
};
$("paletteInput").onkeydown = (e) => {
  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (paletteFiltered.length) {
      paletteIdx = (paletteIdx + 1) % paletteFiltered.length;
      renderPalette();
    }
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (paletteFiltered.length) {
      paletteIdx =
        (paletteIdx - 1 + paletteFiltered.length) % paletteFiltered.length;
      renderPalette();
    }
  } else if (e.key === "Enter") {
    e.preventDefault();
    const chosen = paletteFiltered[paletteIdx];
    if (chosen) {
      closePalette();
      chosen.run();
    }
  } else if (e.key === "Escape") {
    e.preventDefault();
    closePalette();
  }
};

/* ── Event Bindings ─────────────────────────────────────────────────────── */
pilot.watch(paint);
pilot.transcript((s) => {
  updateWhatIHeard(s);
  tab("home");
  $("prompt").value = s;
  $("prompt").focus();
});

for (const b of all("[data-tab]")) b.onclick = () => tab(b.dataset.tab);
for (const b of all("[data-op]")) b.onclick = () => action(b.dataset.op);
for (const b of all("[data-theme]")) {
  b.onclick = () => {
    const t = b.dataset.theme;
    applyThemeAttr(t);
    if (t !== "high-contrast") action("theme", t);
  };
}
for (const b of all("[data-text]")) {
  b.onclick = () => {
    tab("home");
    $("prompt").value = b.dataset.text;
    $("prompt").focus();
  };
}
for (const b of all("#textSizeSeg [data-size]"))
  b.onclick = () => applyTextSize(b.dataset.size);
for (const b of all("#assistModeSeg [data-assist]"))
  b.onclick = () => applyAssistMode(b.dataset.assist);
for (const b of all("#speedModeSeg [data-speed]"))
  b.onclick = () => applySpeedMode(b.dataset.speed);
for (const b of all("#mouseSpeedSeg [data-mouse]"))
  b.onclick = () => applyMouseSpeed(b.dataset.mouse);
for (const b of all("#retentionSeg [data-retention]"))
  b.onclick = () => applyRetention(b.dataset.retention);
for (const b of all("#permModeSeg [data-perm]")) {
  b.onclick = () => action("reviewMode", b.dataset.perm);
}

$("dryRunBtn").onclick = () => buildDryRunPreview($("dryRunInput").value);
$("dryRunInput").onkeydown = (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    buildDryRunPreview($("dryRunInput").value);
  }
};

$("historySearch").oninput = renderHistory;
for (const b of all("#historyFilterSeg [data-filter]")) {
  b.onclick = () => {
    historyFilter = b.dataset.filter;
    for (const x of all("#historyFilterSeg [data-filter]"))
      x.classList.toggle("selected", x === b);
    renderHistory();
  };
}
$("exportHistory").onclick = async () => {
  const payload = JSON.stringify(historyItems, null, 2);
  try {
    await navigator.clipboard.writeText(payload);
    toast(`Copied ${historyItems.length} event(s) as JSON.`);
  } catch {
    toast(`Ready to export ${historyItems.length} event(s).`);
  }
};
$("clear").onclick = () => {
  historyItems.length = 0;
  renderHistory();
  $("latest").textContent = "View history";
};

$("upgrade").onclick = () => {
  const version = current?.update?.version;
  return version ? action("install", version) : action("scan");
};
$("daily").onchange = () => action("daily", $("daily").checked);
$("chatAudio").onchange = async () => {
  if (!(await action("chatAudio", $("chatAudio").checked)))
    await action("state");
};
$("routine").onchange = async () => {
  await action("routine", $("routine").checked);
  await action("state");
};
for (const id of ["chooseFile", "showFile", "forgetFile"])
  $(id).onclick = () => action(id);
$("analytics").onchange = async () => {
  const box = $("analytics");
  box.disabled = true;
  try {
    if (!(await action("analytics", box.checked))) await action("state");
  } finally {
    box.checked = !!current.analyticsEnabled;
    box.disabled = false;
  }
};

const dialog = document.querySelector("dialog");
for (const b of all("[data-start]")) {
  b.onclick = () => {
    if (current.wake !== "off") return action("stop");
    if ($("mode").value === "live" && !current.direct) {
      toast("Select a direct voice model first.");
      tab("models");
      return;
    }
    $("consent").textContent =
      $("mode").value === "live"
        ? "Windows listens locally. Hey MJ followed by a listed shortcut runs it automatically. Hey MJ alone starts sharing microphone audio and primary display with your AI provider."
        : "Your mic stays on locally until Stop. After “Hey MJ”, recognized app and navigation commands run automatically. Say “go to sleep” for standby.";
    dialog.showModal();
  };
}
$("handsFreeToggle").onchange = () => {
  const wantOn = $("handsFreeToggle").checked;
  if (!wantOn && current.wake !== "off") {
    action("stop");
  } else if (wantOn && current.wake === "off") {
    $("handsFreeToggle").checked = false;
    document.querySelector("[data-start]")?.click();
  }
};
$("cancel").onclick = () => dialog.close();
$("allow").onclick = () => {
  dialog.close();
  tab("home");
  action("wake", $("mode").value);
};
$("mode").onchange = () => {
  modeChosen = true;
  mode();
};
$("sound").onchange = () => action("sound", $("sound").checked);
if ($("legacyPsVoice")) {
  $("legacyPsVoice").onchange = () => {
    action("legacyPsVoice", $("legacyPsVoice").checked);
    toast(
      $("legacyPsVoice").checked
        ? "Voice path switched to Legacy PowerShell fallback."
        : "Voice path switched to New pipeline (voiceBridge).",
    );
  };
}

let lastHeardText = "";
let lastHeardLang = "auto";
function updateWhatIHeard(text, confidence = null, language = null) {
  const clean = String(text || "").trim();
  if (!clean) return;
  lastHeardText = clean;
  if ($("wihTranscript")) $("wihTranscript").textContent = clean;
  if ($("wihConfidence")) {
    const pct =
      typeof confidence === "number" && Number.isFinite(confidence)
        ? `${Math.round(confidence <= 1 ? confidence * 100 : confidence)}%`
        : "—";
    $("wihConfidence").textContent = `Confidence: ${pct}`;
  }
  if (language) {
    lastHeardLang = String(language);
    if ($("wihLanguage")) $("wihLanguage").textContent = `Language: ${lastHeardLang}`;
  } else if (typeof pilot?.voice === "function") {
    pilot
      .voice("normalize", { text: clean })
      .then((res) => {
        if (res?.language && $("wihLanguage")) {
          lastHeardLang = res.language;
          $("wihLanguage").textContent = `Language: ${lastHeardLang}`;
        }
      })
      .catch(() => {});
  }
}
async function refreshVocabCount() {
  if (typeof pilot?.voice !== "function" || !$("wihVocabCount")) return;
  try {
    const res = await pilot.voice("getCustomVocab", {});
    const n = Array.isArray(res?.entries) ? res.entries.length : 0;
    $("wihVocabCount").textContent = `Custom vocab: ${n}`;
  } catch {}
}
if ($("wihWrongBtn")) {
  $("wihWrongBtn").onclick = () => {
    const box = $("wihFixBox");
    if (!box) return;
    box.hidden = !box.hidden;
    if (!box.hidden && $("wihCorrectInput")) {
      $("wihCorrectInput").value = lastHeardText;
      $("wihCorrectInput").focus();
    }
  };
}
if ($("wihSaveBtn")) {
  $("wihSaveBtn").onclick = async () => {
    const expected = $("wihCorrectInput")?.value.trim() || "";
    const heardVal = lastHeardText || expected;
    if (!expected) {
      toast("Type the phrase you actually said first.");
      return;
    }
    if (typeof pilot?.voice === "function") {
      try {
        const res = await pilot.voice("addCustomVocab", {
          heard: heardVal,
          expected,
          language: lastHeardLang,
        });
        if ($("wihVocabCount")) {
          $("wihVocabCount").textContent = `Custom vocab: ${res?.count ?? 0}`;
        }
        if ($("wihTranscript")) $("wihTranscript").textContent = expected;
        if ($("wihFixBox")) $("wihFixBox").hidden = true;
        toast(`Saved correction to custom vocabulary (${res?.count ?? 0}).`);
      } catch {
        toast("Could not save custom vocabulary correction.");
      }
    }
  };
}
refreshVocabCount();
mode();
$("speak").onchange = () => action("speak", $("speak").checked);
$("forgetMemory").onclick = async () => {
  if (await action("forgetMemory")) toast("Local conversation memory cleared.");
};
$("settingsForgetMemory").onclick = async () => {
  if (await action("forgetMemory")) toast("Encrypted local memory erased.");
};
for (const id of [
  "spaceShortcuts",
  "shareDesktop",
  "smartMouse",
  "rememberChats",
]) {
  $(id).onchange = async () => {
    if (!(await action(id, $(id).checked))) $(id).checked = !!current[id];
  };
}
$("liveReplies").onchange = () =>
  action("liveReplies", $("liveReplies").checked);
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText("http://localhost:11434/v1");
    toast("Copied http://localhost:11434/v1");
  } catch {
    toast("http://localhost:11434/v1");
  }
};
for (const btn of all("#showSeg [data-show]"))
  btn.onclick = () => action("show", btn.dataset.show);
$("startAtLogin").onchange = () =>
  action("startAtLogin", $("startAtLogin").checked);
$("reviewSelect").onchange = () =>
  action("reviewMode", $("reviewSelect").value);
$("slowMode").onchange = () => action("slow", $("slowMode").checked);
$("langSelect").onchange = () => action("language", $("langSelect").value);
$("changeShortcut").onclick = () => action("shortcutPanel");
$("checkUpdatesBtn").onclick = () => {
  const version = current?.update?.version;
  return version ? action("install", version) : action("scan");
};
$("settingsDaily").onchange = () => action("daily", $("settingsDaily").checked);
$("healthCheckBtn").onclick = runHealthCheck;

for (const b of all("#privacySeg [data-privacy]")) {
  b.onclick = async () => {
    const res = await pilot.send("privacyMode", b.dataset.privacy);
    paintPrivacyMode(res?.privacyMode || b.dataset.privacy);
    toast(`Privacy mode: ${b.textContent}`);
  };
}
$("ollamaRefreshBtn").onclick = () => refreshOllama(true);
$("ollamaInstallBtn").onclick = () => pilot.send("ollamaOpenInstall");
$("ollamaCancelPullBtn").onclick = () => pilot.send("ollamaCancelPull");
$("ollamaTestBtn").onclick = async () => {
  const host = $("ollamaHost").value.trim() || "http://localhost:11434";
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(host);
  await pilot.send("ollamaSaveHost", { host, allowRemote: !isLocal });
  $("ollamaTestResult").textContent = "Testing connection…";
  const firstModel = ollamaModels[0]?.name || "";
  const res = await pilot.send("ollamaTest", { host, model: firstModel });
  if (res?.ok) {
    $("ollamaTestResult").textContent =
      `Connected (Ollama v${res.version || "?"}) · TTFT ${res.ttftMs} ms` +
      (res.model
        ? ` · ${res.model} replied "${res.reply}"`
        : ` · ${res.modelCount} model(s)`);
    $("ollamaWarning").hidden = !res.warning;
    $("ollamaWarning").textContent = res.warning || "";
    refreshOllama(false);
  } else {
    $("ollamaTestResult").textContent =
      `${res?.error || "Connection failed."} ${res?.fix || ""}`.trim();
  }
};

document.querySelector("form").onsubmit = async (e) => {
  e.preventDefault();
  const v = $("prompt").value;
  if (v.trim() && (await action("send", v)) && $("prompt").value === v)
    $("prompt").value = "";
};

document.onkeydown = (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (paletteOpen) closePalette();
    else openPalette();
    return;
  }
  if (e.key === "Escape") {
    if (paletteOpen) closePalette();
    else if (!dialog.open) action("stop");
  }
};

action("state");
