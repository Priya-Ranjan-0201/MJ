const $ = (id) => document.getElementById(id),
  all = (q) => document.querySelectorAll(q);
const icons = {
  home: "M3 10 12 3 21 10V21H15V14H9V21H3Z",
  mic: "M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0ZM5 10a7 7 0 0 0 14 0M12 17v4",
  link: "M9 14l6-6M7 10l-2 2a5 5 0 0 0 7 7l2-2M10 7l2-2a5 5 0 0 1 7 7l-2 2",
  clock: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 7v5l4 2",
  float: "M2 5h20v14H2ZM11 11h8v5h-8Z",
  settings:
    "M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
  lock: "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3",
  cpu: "M7 7h10v10H7zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4",
  arrow: "M12 20V4M5 11l7-7 7 7",
};
for (const i of all("[data-icon]"))
  i.innerHTML =
    '<svg viewBox="0 0 24 24"><path d="' + icons[i.dataset.icon] + '"/></svg>';
for (let i = 0; i < 5; i++) $("wave").append(document.createElement("b"));
let modeChosen = false;
let current = {},
  heard = "",
  toastTimer,
  lab = false,
  dictating = false;
const stopMicCheck = microphoneCheck(
  $("checkMic"),
  $("micLevel"),
  $("micResult"),
);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopMicCheck();
});
window.addEventListener("pagehide", () => stopMicCheck());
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
    running_with_models: (res.models?.length || 0) + " model" + ((res.models?.length || 0) === 1 ? "" : "s"),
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
  } catch {
    $("ollamaBadge").textContent = "Offline";
    $("ollamaBadge").classList.add("warn");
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
function tab(id) {
  if (id !== "voice") stopMicCheck();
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
  for (const b of all("nav button, aside > [data-tab]"))
    b.classList.toggle("selected", b.dataset.tab === id);
}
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
  const places = d.platform === "darwin" ? ["Menu bar", "Dock"] : ["Tray", "Taskbar"];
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

  $("reviewSelect").value = d.review || "matters";
  $("reviewSelect").disabled = !!d.active;
  $("settingsReviewInfo").textContent =
    d.review === "never"
      ? "Full Permission is ON: routine actions & closing tabs run directly. Pay, delete, send, run, and agree always ask."
      : "Critical actions (pay, delete, send, run, agree) always ask for your safety.";
  $("slowMode").checked = !!d.slow;
  $("slowMode").disabled = !!d.active;

  const langSel = $("langSelect");
  if (Array.isArray(d.languages) && langSel.options.length !== d.languages.length) {
    langSel.replaceChildren();
    for (const item of d.languages) {
      const opt = document.createElement("option");
      opt.value = item.id;
      opt.textContent = item.native
        ? item.native + (item.label && item.label !== item.native ? " (" + item.label + ")" : "")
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
    "MJ " +
    (up.version || ver) +
    " · " +
    (up.phase === "available"
      ? "Update available!"
      : up.phase === "current"
        ? "Up to date"
        : up.phase === "downloading"
          ? "Downloading " + (up.percent || 0) + "%"
          : "Chocolate truffle Edition");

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
function toast(msg) {
  $("toast").hidden = false;
  $("toast").textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 4500);
}
function mode() {
  const live = $("mode").value === "live";
  $("modeInfo").textContent = live
    ? "Say “Hey MJ, open Chrome” for a shortcut. For AI, say “Hey MJ” and wait for Listening. Your provider can receive audio and primary screen images. Charges may apply."
    : "Only the listed commands run. No cloud audio. After 30 seconds of silence, say Hey MJ again.";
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
    (version || d.version) +
    (hints[phase] ? " · " + hints[phase] : "");
  $("daily").checked = d.daily && d.packaged;
  $("daily").parentElement.hidden = !d.packaged;
}
$("upgrade").onclick = () => {
  const version = current?.update?.version;
  return version ? action("install", version) : action("scan");
};
$("daily").onchange = () => action("daily", $("daily").checked);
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
  $("routine").checked = d.review === "never";
  $("routine").disabled = !!d.active;
  $("spaceCard").hidden = !d.spaceSupported;
  $("macBarHint").hidden = d.macBarShortcut === undefined;
  if (d.macBarShortcut !== undefined)
    $("macBarHint").textContent = d.macBarShortcut
      ? "Control + Space (⌃ Space) shows or hides the floating bar. Double Space works separately."
      : "Control + Space is busy. Check Keyboard Shortcuts → Input Sources in macOS, then restart MJ. " +
        (d.shortcut
          ? "Current shortcut · " + d.shortcut
          : "Use Floating bar in the sidebar.");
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
    " / 16 entries · Try “What did I ask last?”";
  $("chooseFile").disabled = !!d.active;
  $("forgetFile").disabled = !!d.active;
  $("showFile").disabled = !!d.active;
  $("showFile").hidden = $("forgetFile").hidden = !d.taskFile;
  $("taskFile").textContent =
    d.taskFile ||
    "Saved screenshots and chosen files appear here until you clear them or quit.";
  $("routineInfo").textContent =
    d.review === "never"
      ? "Full Permission is ON: routine actions and closing tabs/windows run in 1 click without prompts. Critical actions (send, delete, pay, install, security) still ask for safety. Press Esc to stop."
      : "Half Permission is ON (safe default): routine actions run directly; closing tabs/windows, send, delete, pay, install, and security ask first. Press Esc to stop.";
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
  $("hotkey").textContent = d.shortcut || "Use the sidebar";
  for (const button of all('[data-op="bar"]')) {
    button.setAttribute("aria-pressed", String(!!d.barVisible));
    button.title = d.barVisible ? "Hide floating bar" : "Show floating bar";
  }
  $("review").textContent =
    "Approvals: " +
    ({
      all: "Clicks & keys",
      clicks: "Clicks",
      never: "Never (hands-free)",
      matters: "Sensitive actions",
    }[d.review] || "Settings");
  $("hands").hidden = d.review !== "never";
  // Hey MJ and local dictation use Windows speech; the offline lab test needs
  // the developer's Python environment.
  for (const el of all("[data-windows]")) el.hidden = d.windows === false;
  $("demo").hidden = !d.lab;
  if (typeof d.sound === "boolean") $("sound").checked = d.sound;
  // With a live voice model, Hey MJ should start the AI by default.
  if (
    !modeChosen &&
    d.direct &&
    $("mode").value !== "live" &&
    d.wake === "off"
  ) {
    $("mode").value = "live";
    mode();
  }
  for (const b of all("[data-theme]"))
    b.classList.toggle("selected", d.theme === b.dataset.theme);
  paintSettingsPage(d);
  if (d.kind === "lab") lab = true;
  if (d.kind === "dictating") dictating = true;
  if (["stop", "error", "done", "dictated"].includes(d.kind)) {
    lab = false;
    dictating = false;
  }
  const wake = d.wake !== "off",
    listening = d.voice || dictating || d.wake === "awake";
  const occupied = !!(d.active || wake || listening || d.startingMic);
  if (occupied) stopMicCheck();
  $("checkMic").disabled = occupied;
  $("checkMic").title = occupied
    ? "Stop listening and finish the current task first."
    : "";
  $("chatAudioOption").hidden = d.provider !== "chatgpt";
  $("chatAudio").disabled = occupied;
  $("chatAudio").checked = !!d.chatAudio;
  $("chatAudioHint").textContent =
    d.voiceEnabled === false
      ? "Enable Voice in Settings first."
      : d.chatAudio
        ? "Voice requests send audio and screen images to ChatGPT. MJ selects an audio-capable model for the mic."
        : "Direct audio is off. Turning it on sends microphone audio to ChatGPT during voice requests." +
          (d.packagedSpeech
            ? ""
            : " This build has no bundled Whisper. You can still type.");
  $("privacy").textContent = d.startingMic
    ? "Mic starting"
    : d.muted
      ? "Mic muted · Tap Space to unmute"
      : listening
        ? "Mic on · Listening"
        : wake
          ? "Mic on · Hey MJ"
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
  // Parking the bar to capture a frame triggers a visibility sync. Keep the
  // live transcript through that repaint, and clear it with the turn.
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
  else if (d.kind === "heard") heard = d.text;
  $("hint").textContent = d.startingMic
    ? "Wait for Listening before speaking."
    : d.muted
      ? "Nothing you say reaches the AI. Tap Space once to unmute."
      : lab
        ? "Scripted offline session"
        : d.voice
          ? "Voice and screen sharing active"
          : dictating
            ? "Speak one English command."
            : d.wake === "awake"
              ? "Try “open calculator” or “scroll down”."
              : wake
                ? d.wake === "armed"
                  ? "Wake to start AI voice and screen sharing."
                  : "Follow up within 30 seconds without repeating Hey MJ."
                : "Type a command or use the microphone.";
  $("wave").classList.toggle("active", !!(listening || d.active || lab));
  const micModel =
    d.provider === "chatgpt" &&
    d.direct &&
    (d.chatAudioModels?.includes(d.model) ? d.model : d.chatAudioModels?.[0]);
  $("mic").title = micModel
    ? "Start voice and share screen with " + micModel
    : d.direct
      ? "Start AI voice and share screen"
      : "Dictate one English command";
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
    const row = document.createElement("div"),
      time = document.createElement("time");
    row.textContent = d.text;
    row.className = d.kind;
    time.textContent = new Date().toLocaleTimeString("en-GB");
    row.append(time);
    $("feed").prepend(row);
    if ($("feed").children.length > 60) $("feed").lastChild.remove();
    $("latest").textContent = d.text + "  ›";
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
pilot.watch(paint);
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
pilot.transcript((s) => {
  tab("home");
  $("prompt").value = s;
  $("prompt").focus();
});
for (const b of all("[data-tab]")) b.onclick = () => tab(b.dataset.tab);
for (const b of all("[data-op]")) b.onclick = () => action(b.dataset.op);
for (const b of all("[data-theme]"))
  b.onclick = () => action("theme", b.dataset.theme);
for (const b of all("[data-text]"))
  b.onclick = () => {
    $("prompt").value = b.dataset.text;
    $("prompt").focus();
  };
const dialog = document.querySelector("dialog");
for (const b of all("[data-start]"))
  b.onclick = () => {
    if (current.wake !== "off") return action("stop");
    if ($("mode").value === "live" && !current.direct) {
      toast("Select a direct voice model first.");
      tab("models");
      return;
    }
    $("consent").textContent =
      $("mode").value === "live"
        ? "Windows listens locally. Hey MJ followed by a listed shortcut runs it automatically. Nearby voices can trigger actions. Hey MJ alone starts sharing microphone audio and the primary display with your AI provider. Usage may cost money."
        : "Your mic stays on locally until Stop. After “Hey MJ”, recognized app and navigation commands run automatically. Nearby voices can trigger actions. Say “go to sleep” for standby.";
    dialog.showModal();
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
mode();
$("speak").onchange = () => action("speak", $("speak").checked);
$("forgetMemory").onclick = async () => {
  if (await action("forgetMemory")) toast("Local conversation memory cleared.");
};
for (const id of [
  "spaceShortcuts",
  "shareDesktop",
  "smartMouse",
  "rememberChats",
])
  $(id).onchange = async () => {
    if (!(await action(id, $(id).checked))) $(id).checked = !!current[id];
  };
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
for (const b of all("#privacySeg [data-privacy]"))
  b.onclick = async () => {
    const res = await pilot.send("privacyMode", b.dataset.privacy);
    paintPrivacyMode(res?.privacyMode || b.dataset.privacy);
    toast(`Privacy mode: ${b.textContent}`);
  };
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
      (res.model ? ` · ${res.model} replied "${res.reply}"` : ` · ${res.modelCount} model(s)`);
    $("ollamaWarning").hidden = !res.warning;
    $("ollamaWarning").textContent = res.warning || "";
    refreshOllama(false);
  } else {
    $("ollamaTestResult").textContent = `${res?.error || "Connection failed."} ${res?.fix || ""}`.trim();
  }
};
$("clear").onclick = () => {
  $("feed").replaceChildren();
  $("latest").textContent = "View activity";
};
document.querySelector("form").onsubmit = async (e) => {
  e.preventDefault();
  const v = $("prompt").value;
  if (v.trim() && (await action("send", v)) && $("prompt").value === v)
    $("prompt").value = "";
};
document.onkeydown = (e) => {
  if (e.key === "Escape" && !dialog.open) action("stop");
};
action("state");
