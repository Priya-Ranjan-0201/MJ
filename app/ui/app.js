/* MJ UI v2 — Interactive Web-Components-style Renderer (all 7 screens, i18n EN/HI, Palette, 5-step Onboarding) */
(function () {
  "use strict";
  const U = window.MJUI;
  const { el, Button, Toggle, Segmented, Card, SidebarItem, Toast, Dialog, Waveform, Orb, Stepper, Kbd, Badge, Sheet } = U;
  const { icon } = window.MJIcons;

  const pilot = window.pilot || {
    send: async () => ({}),
    voice: async () => ({ ok: false }),
    agent: async () => ({ ok: false }),
    cursor: async () => ({ ok: false }),
    cloud: async () => ({ ok: false }),
    connectors: async () => ({ ok: false }),
    watch: () => {},
    transcript: () => {},
    winMinimize: () => {},
    winMaximize: () => {},
    winClose: () => {},
  };

  const state = {
    tab: "home",
    theme: localStorage.getItem("mj.theme") || "dark",
    textSize: localStorage.getItem("mj.textSize") || "default",
    glassMode: localStorage.getItem("mj.glassMode") || "full",
    listenMode: localStorage.getItem("mj.listenMode") || "wake",
    wakeSensitivity: localStorage.getItem("mj.wakeSensitivity") || "normal",
    startAtLogin: localStorage.getItem("mj.startAtLogin") === "true",
    keepInTray: localStorage.getItem("mj.keepInTray") !== "false",
    barLocked: localStorage.getItem("mj.barLocked") === "true",
    wakePaused: false,
    orbState: "idle",
    actMode: localStorage.getItem("mj.actMode") || "act",
    speedMode: localStorage.getItem("mj.speedMode") || "balanced",
    mouseSpeed: localStorage.getItem("mj.mouseSpeed") || "normal",
    pausedAfterStop: false,
    usage: null,
    privacyMode: "ask-before-cloud",
    reviewMode: "matters",
    language: "hinglish",
    voiceMode: "wake",
    legacyPsFallback: false,
    provider: "local",
    modelName: "Local commands",
    micStatus: "Mic off",
    lastHeard: "Open Notepad and type hello world",
    lastConfidence: 0.94,
    micLevel: 0,
    devices: [{ deviceId: "default", label: "System default microphone" }],
    selectedMic: "default",
    health: null,
    ollama: null,
    plan: [
      { title: "Understand command intent", detail: "Matched local launcher rule", status: "done" },
      { title: "Open target application", detail: "Launch Notepad safely", status: "active" },
      { title: "Verify window focus", detail: "Wait for active handle", status: "pending" },
    ],
    history: [
      { id: "h1", text: "Local voice engine ready (EN / HI / Hinglish)", kind: "ok", time: "Just now" },
      { id: "h2", text: "Safety monitor armed (Smooth mode)", kind: "ok", time: "Just now" },
    ],
    voiceDebug: [
      { time: new Date().toLocaleTimeString("en-GB"), stage: "init", msg: "Local voice pipeline initialized", meta: "EN / HI / Hinglish" },
      { time: new Date().toLocaleTimeString("en-GB"), stage: "safety", msg: "Safety monitor armed (outside model)", meta: "Smooth" },
    ],
    paletteOpen: false,
    paletteIdx: 0,
    onboardingOpen: false,
    onboardingStep: 0,
    voiceId: {
      enabled: false,
      experimental: true,
      enrolled: false,
      guestMode: false,
      threshold: 0.78,
      needsReenroll: false,
      backend: "acoustic-proxy-fallback",
      modelPresent: false,
      modelStatus: "fallback_no_model",
      modelLicense: "MIT (pure-JS acoustic-proxy-fallback — no ONNX model downloaded)",
      modelDownloading: false,
      modelProgress: "",
      prompts: null,
    },
    voiceIdPromptsOpen: false,
    cursor: {
      enabled: true,
      speed: "normal",
      size: "md",
      theme: "dark",
      trail: true,
      label: true,
      highContrast: false,
      demoMode: false,
      captureMode: "content_protection",
      paused: false,
    },
    cloud: {
      selectedProvider: "openrouter",
      configured: {},
      sentLogCount: 0,
      requestsToday: 0,
      dailyRequestCap: 100,
      costTodayUsd: 0,
      dailyCostCapUsd: 1.0,
      lastSentText: "",
    },
    connectors: {
      telegram: { enabled: false, paired: false, hasCredential: false, ignoredCount: 0 },
      gmail: { enabled: false, readOnlyDraft: true, hasCredential: false },
      calendar: { enabled: false, readOnly: true, hasCredential: false },
    },
    backend: {},
  };

  function t(key) {
    const dict = window.MJI18N || {};
    const lang = state.language === "hi" ? "hi" : "en";
    return dict[lang]?.[key] ?? dict.en?.[key] ?? key;
  }

  function pushDebug(stage, msg, meta = "") {
    state.voiceDebug.unshift({
      time: new Date().toLocaleTimeString("en-GB"),
      stage,
      msg: String(msg || "").slice(0, 120),
      meta: String(meta || ""),
    });
    if (state.voiceDebug.length > 60) state.voiceDebug.pop();
  }

  function applyTheme(t) {
    state.theme = t || "dark";
    localStorage.setItem("mj.theme", state.theme);
    if (state.theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = state.theme;
  }
  function applyTextSize(s) {
    state.textSize = s || "default";
    localStorage.setItem("mj.textSize", state.textSize);
    document.documentElement.dataset.textSize = state.textSize;
  }
  function applyGlassMode(m) {
    const allowed = m === "reduced" || m === "full" ? m : "off";
    state.glassMode = allowed;
    localStorage.setItem("mj.glassMode", allowed);
    document.documentElement.dataset.glass = allowed;
    if (pilot && typeof pilot.security === "function") {
      Promise.resolve(pilot.security("setGlassMaterial", { mode: allowed })).catch(() => {});
    }
  }
  applyTheme(state.theme);
  applyTextSize(state.textSize);
  applyGlassMode(state.glassMode);

  const root = document.getElementById("app");
  let paletteEl = null;
  let onboardingEl = null;

  function logEvent(text, kind = "info") {
    state.history.unshift({
      id: "h" + Date.now() + Math.random().toString(16).slice(2, 5),
      text,
      kind,
      time: new Date().toLocaleTimeString("en-GB"),
    });
    if (state.history.length > 100) state.history.pop();
  }

  async function runAction(op, data) {
    try {
      const res = await pilot.send(op, data);
      if (typeof res === "string") { Toast(res, "warn"); return null; }
      if (res && typeof res === "object") mergeBackend(res);
      return res;
    } catch {
      Toast("Action failed — check Settings.", "err");
      return null;
    }
  }

  function mergeBackend(d) {
    if (!d) return;
    state.backend = { ...state.backend, ...d };
    if (d.privacyMode) state.privacyMode = d.privacyMode;
    if (typeof d.legacyPsVoice === "boolean") state.legacyPsFallback = d.legacyPsVoice;
    if (d.review) state.reviewMode = d.review;
    if (d.provider) state.provider = d.provider;
    if (d.model) state.modelName = d.model;
    if (d.voice || d.wake === "awake") { state.orbState = "listening"; state.micStatus = "Listening"; pushDebug("mic", "Listening session active", d.wake || "voice"); }
    else if (d.active) { state.orbState = "acting"; state.micStatus = "Working"; pushDebug("tool", d.text || "Executing action", state.actMode.toUpperCase()); }
    else { state.orbState = d.kind === "error" ? "error" : "idle"; state.micStatus = d.wake !== "off" ? "Hey MJ ready" : "Mic off"; }
    if (d.kind === "heard" && d.text) {
      state.lastHeard = d.text;
      if (typeof d.confidence === "number") state.lastConfidence = d.confidence;
      pushDebug("STT", d.text, `${state.language.toUpperCase()} · ${Math.round(state.lastConfidence * 100)}%`);
    }
    if (d.kind === "voiceEvent" && d.voiceEvent === "voice:debug" && d.payload) {
      pushDebug(d.payload.stage, d.payload.msg, Object.entries(d.payload.meta || {}).map(([k, v]) => `${k}:${v}`).join(" "));
    }
    if (d.kind === "voiceEvent" && d.voiceEvent === "voice:ignored") {
      pushDebug(
        "voice_id",
        "ignored: not owner",
        d.payload?.score != null ? `score:${Number(d.payload.score).toFixed(2)}` : "",
      );
    }
    if (d.kind === "cloudSent" && d.payload) {
      state.cloud.sentLogCount += 1;
      state.cloud.lastSentText = `${d.payload.provider} (${d.payload.redactionCount || 0} redacted)`;
      pushDebug("cloud", `sent to ${d.payload.provider}/${d.payload.model}`, `redacted:${d.payload.redactionCount || 0}`);
    }
    if (d.kind === "voiceEvent" && d.voiceEvent === "voice:model-progress" && d.payload) {
      const p = d.payload;
      state.voiceId.modelDownloading = !p.done && !p.cancelled && !p.error;
      state.voiceId.modelProgress = p.error
        ? `Error: ${p.error}`
        : p.cancelled
          ? "Download cancelled."
          : p.done
            ? `Model saved (${Math.round((p.bytes || 0) / 1024)} KB).`
            : p.total
              ? `Downloading… ${Math.round(((p.bytes || 0) / p.total) * 100)}%`
              : `Downloading… ${Math.round((p.bytes || 0) / 1024)} KB`;
      if (p.done) refreshVoiceId();
    }
    if (d.kind === "voiceEvent" && d.voiceEvent === "voice:outcome" && d.payload?.spokenReply) {
      Toast(d.payload.spokenReply, "warn");
    }
    if (d.kind === "error" && d.text) pushDebug("error", d.text, "halted");
    if (d.text && d.kind !== "heard") logEvent(d.text, d.kind === "error" ? "err" : "ok");
    if (d.planProgress) {
      const total = Math.max(1, d.planProgress.total || 1);
      const done = d.planProgress.completed ?? Math.max(0, (d.planProgress.index || 1) - 1);
      pushDebug("result", d.planProgress.title || `Step ${d.planProgress.index || 1}/${total}`, d.planProgress.running ? "running" : "done");
      state.plan = Array.from({ length: total }, (_, i) => ({
        title: i + 1 === d.planProgress.index && d.planProgress.title ? d.planProgress.title : `Step ${i + 1}`,
        detail: i + 1 <= done ? "Completed" : i + 1 === d.planProgress.index && d.planProgress.running ? "Running…" : "Queued",
        status: i + 1 <= done ? "done" : i + 1 === d.planProgress.index && d.planProgress.running ? "active" : "pending",
      }));
    }
    render();
  }

  async function refreshHealth() {
    const out = { ui: true, stt: null, safety: true, ollama: null, voice: true };
    try {
      const stt = await pilot.voice("detectStt");
      if (stt) out.stt = stt;
    } catch {}
    try {
      const ol = await pilot.send("ollamaStatus", { verifyLibrary: false });
      if (ol) { out.ollama = ol; state.ollama = ol; }
    } catch {}
    try {
      const ag = await pilot.agent("getHealth");
      if (ag) out.safety = !!ag.safetyMonitor || ag.ok !== false;
    } catch {}
    state.health = out;
    render();
    return out;
  }

  async function refreshVoiceId() {
    try {
      const st = await pilot.voice("voiceIdStatus");
      if (st && typeof st === "object") {
        state.voiceId = {
          ...state.voiceId,
          enabled: Boolean(st.enabled),
          experimental: st.experimental !== false,
          enrolled: Boolean(st.enrolled),
          guestMode: Boolean(st.guestMode),
          threshold: typeof st.threshold === "number" ? st.threshold : state.voiceId.threshold,
          needsReenroll: Boolean(st.needsReenroll),
          backend: typeof st.backend === "string" ? st.backend : state.voiceId.backend,
          modelPresent: Boolean(st.modelPresent),
          modelStatus: typeof st.modelStatus === "string" ? st.modelStatus : state.voiceId.modelStatus,
          modelLicense: typeof st.modelLicense === "string" ? st.modelLicense : state.voiceId.modelLicense,
        };
        render();
      }
    } catch {}
  }

  /* ── Screens ───────────────────────────────────────────────────────────── */
  function viewHome() {
    const promptInput = el("input", {
      id: "homePrompt",
      dir: "auto",
      placeholder: t("homeComposerPh"),
      "aria-label": "Command input",
    });
    const send = async () => {
      const v = promptInput.value.trim();
      if (!v) return;
      state.orbState = "thinking";
      pushDebug("router", v, state.language.toUpperCase());
      render();
      await runAction("send", v);
      promptInput.value = "";
    };
    const cycleLang = () => {
      const order = ["en", "hi", "hinglish"];
      const next = order[(order.indexOf(state.language) + 1) % order.length];
      state.language = next;
      runAction("language", next);
      render();
    };
    const quick = [
      { icon: "app", title: "Open app", sub: "Notepad kholo", cmd: "Notepad kholo" },
      { icon: "search", title: "Search web", sub: "YouTube AI tutorials", cmd: "YouTube par AI tutorials search karo" },
      { icon: "mail", title: "Write email", sub: "Draft & review first", cmd: "Draft an email saying I will join at 5pm" },
      { icon: "folder", title: "Find file", sub: "Search local folder", cmd: "Find my latest PDF in Downloads" },
      { icon: "sliders", title: "System control", sub: "Volume & screen", cmd: "show numbers" },
    ];
    return el("div", { class: "mj-page" }, [
      el("div", { class: "mj-hero" }, [
        Orb({
          id: "homeOrb",
          state: state.orbState,
          size: "lg",
          onClick: () => runAction(state.orbState === "listening" ? "stop" : "voice"),
        }),
        el("h1", { class: "mj-hero-greet", text: t("homeGreeting") }),
        el("p", { class: "mj-hero-sub", text: t("homeSub") }),
        el("div", { class: "mj-composer" }, [
          promptInput,
          el("button", {
            type: "button",
            class: "mj-lang-pill",
            "aria-label": "Toggle UI language",
            text: state.language === "hi" ? "हिं · EN" : "EN · HI",
            onClick: cycleLang,
          }),
          Button({
            variant: state.orbState === "listening" ? "danger" : "ghost",
            iconName: state.orbState === "listening" ? "stop" : "mic",
            ariaLabel: state.orbState === "listening" ? "Stop listening" : "Voice command",
            onClick: () => runAction(state.orbState === "listening" ? "stop" : "voice"),
          }),
          Button({ label: t("homeRun"), variant: "primary", iconName: "send", ariaLabel: "Send command", onClick: send }),
        ]),
      ]),
      window.MJLiquidWidgets
        ? window.MJLiquidWidgets.buildClockAndNowRow({ state, runAction, setTab, Toast })
        : null,
      el("div", { class: "mj-grid-5", style: "margin-bottom:14px" }, quick.map((q) =>
        el("button", {
          type: "button",
          class: "mj-quick-card",
          onClick: () => { promptInput.value = q.cmd; promptInput.focus(); Toast(`Loaded: ${q.title}`); },
        }, [
          el("div", { class: "mj-card-ic", html: icon(q.icon, 16) }),
          el("b", { text: q.title }),
          el("small", { text: q.sub }),
        ]),
      )),
      el("div", { class: "mj-grid-2" }, [
        Card({
          title: t("recentTasks"),
          iconName: "history",
          actions: Button({ label: t("viewAll"), variant: "ghost", onClick: () => setTab("history") }),
          body: el("div", { class: "mj-stack" }, state.history.slice(0, 3).map((h) =>
            el("div", { class: "mj-between" }, [
              el("span", { text: h.text, style: "font-size:var(--fs-sm)" }),
              el("small", { class: "mj-muted", text: h.time }),
            ]),
          )),
        }),
        Card({
          title: t("systemHealth"),
          iconName: "shield",
          badge: Badge({ text: state.health?.stt?.found ? "Local STT Ready" : "Ready", tone: "ok", dot: true }),
          actions: Button({ label: t("check"), variant: "secondary", onClick: refreshHealth }),
          body: el("p", {
            class: "mj-muted",
            text: state.health?.stt?.found
              ? `Voice: ${state.health.stt.engine} detected locally · Safety monitor armed.`
              : "Offline-first voice agent · Safety monitor protects pay, delete & send.",
          }),
        }),
      ]),
    ]);
  }

  function viewVoice() {
    const micSelect = el("select", {
      class: "mj-select",
      style: "max-width:280px",
      "aria-label": "Select microphone",
      onChange: (e) => { state.selectedMic = e.target.value; },
    }, state.devices.map((d) =>
      el("option", { value: d.deviceId, text: d.label || "Microphone", selected: d.deviceId === state.selectedMic }),
    ));
    const meterFill = el("i", { style: `width:${state.micLevel}%` });
    const runMicTest = async () => {
      try {
        const res = await pilot.voice("testMic", state.selectedMic);
        state.micLevel = Math.min(100, Math.round((res?.rms ?? 0.35) * 180));
        meterFill.style.width = state.micLevel + "%";
        Toast(res?.ok === false ? (res.error || "No clear audio detected") : "Microphone is picking up audio", res?.ok === false ? "warn" : "ok");
      } catch {
        Toast("Mic test unavailable", "warn");
      }
    };
    const vocabInput = el("input", { class: "mj-input", style: "flex:1;min-width:0", placeholder: "Add correct word / contact / app name…", "aria-label": "Correction word" });
    return el("div", { class: "mj-page" }, [
      el("div", { class: "mj-page-head" }, [
        el("div", {}, [
          el("h1", { class: "mj-page-title", text: t("voiceTitle") }),
          el("p", { class: "mj-page-sub", text: t("voiceSub") }),
        ]),
        el("div", { class: "mj-row" }, [
          Button({ label: t("navDebug"), variant: "ghost", iconName: "activity", onClick: () => setTab("debug") }),
          Badge({ text: state.language.toUpperCase(), tone: "accent" }),
        ]),
      ]),
      Card({
        title: "Live listening",
        subtitle: "Speech is processed locally when Whisper is installed.",
        iconName: "mic",
        actions: Button({
          label: state.orbState === "listening" ? "Stop" : "Start listening",
          variant: state.orbState === "listening" ? "danger" : "primary",
          onClick: () => runAction(state.orbState === "listening" ? "stop" : "voice"),
        }),
        body: el("div", { class: "mj-stack" }, [
          Waveform({ active: state.orbState === "listening", bars: 9 }),
          el("div", { class: "mj-between" }, [
            el("b", { text: t("whatIHeard") }),
            Badge({ text: `${Math.round(state.lastConfidence * 100)}% confidence`, tone: state.lastConfidence >= 0.8 ? "ok" : "warn" }),
          ]),
          el("div", { class: "mj-card", style: "padding:12px 14px;background:var(--bg-well)" }, [
            el("span", { dir: "auto", text: state.lastHeard }),
          ]),
          el("div", { style: "display:flex;gap:10px;align-items:center;flex-wrap:nowrap" }, [
            vocabInput,
            Button({
              label: t("thatWasWrong"),
              variant: "secondary",
              iconName: "alert",
              onClick: async () => {
                const word = vocabInput.value.trim();
                if (!word) return Toast("Type the word you meant first.", "warn");
                try {
                  await pilot.voice("addCustomVocab", {
                    heard: state.lastHeard,
                    expected: word,
                    language: state.language,
                  });
                } catch {}
                vocabInput.value = "";
                Toast(`Saved "${word}" to custom vocabulary.`, "ok");
              },
            }),
          ]),
        ]),
      }),
      Card({
        title: "Microphone & language",
        iconName: "sliders",
        body: el("div", { class: "mj-stack" }, [
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [
              el("b", { text: "Input device" }),
              el("small", { text: "Auto-picks your active headset or mic." }),
            ]),
            micSelect,
          ]),
          el("div", { class: "mj-meter" }, [meterFill]),
          el("div", { class: "mj-between" }, [
            Button({ label: "Test mic", iconName: "play", onClick: runMicTest }),
            Segmented({
              ariaLabel: "Voice language",
              value: state.language,
              options: [
                { label: "EN", value: "en" },
                { label: "HI", value: "hi" },
                { label: "Hinglish", value: "hinglish" },
              ],
              onChange: (v) => { state.language = v; runAction("language", v); render(); },
            }),
          ]),
          el("hr", { class: "mj-sep" }),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [
              el("b", { text: "Listening mode" }),
              el("small", { text: "Continuous keeps the mic open 8 s after each reply." }),
            ]),
            Segmented({
              ariaLabel: "Listening mode",
              value: state.voiceMode,
              options: [
                { label: "Wake", value: "wake" },
                { label: "PTT", value: "push_to_talk" },
                { label: "Always", value: "always_listening" },
                { label: "8 s Cont.", value: "continuous" },
              ],
              onChange: (v) => {
                state.voiceMode = v;
                pilot.voice("setMode", { mode: v }).catch(() => {});
                Toast(`Voice mode: ${v.replace("_", " ")}`);
                render();
              },
            }),
          ]),
          el("hr", { class: "mj-sep" }),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [
              el("b", { text: "Legacy PowerShell fallback" }),
              el("small", { text: "Off by default. Enable only if local Whisper is unavailable." }),
            ]),
            Toggle({
              checked: state.legacyPsFallback,
              label: "Legacy PowerShell fallback",
              onChange: async (on) => {
                state.legacyPsFallback = on;
                await runAction("legacyPsVoice", on);
                Toast(on ? "Legacy PowerShell voice fallback enabled." : "New voice pipeline active.");
              },
            }),
          ]),
        ]),
      }),
    ]);
  }

  async function refreshUsage() {
    try {
      const u = await pilot.agent("getUsageSummary");
      if (u && typeof u === "object") {
        state.usage = u;
        render();
      }
    } catch {}
  }

  function viewTasks() {
    const dryInput = el("input", { class: "mj-input", style: "flex:1;min-width:0", placeholder: "Preview what MJ would do (nothing runs)…", "aria-label": "Dry-run goal" });
    const dryOut = el("div", { class: "mj-muted", style: "margin-top:8px" });
    const haltBanner = state.pausedAfterStop
      ? Card({
        title: "Paused — continue, undo, or cancel?",
        subtitle: "Execution stopped immediately. Choose your next step.",
        iconName: "alert",
        badge: Badge({ text: "Halted", tone: "warn", dot: true }),
        actions: el("div", { class: "mj-row" }, [
          Button({ label: "Continue", variant: "primary", onClick: () => { state.pausedAfterStop = false; Toast("Resumed task state."); render(); } }),
          Button({ label: "Undo", iconName: "undo", onClick: async () => { await pilot.agent("undoLast").catch(() => {}); state.pausedAfterStop = false; Toast("Undo requested."); render(); } }),
          Button({ label: "Cancel", variant: "danger", onClick: () => { state.pausedAfterStop = false; state.plan = state.plan.map((s) => ({ ...s, status: s.status === "active" ? "pending" : s.status })); Toast("Task cancelled."); render(); } }),
        ]),
      })
      : null;
    const u = state.usage;
    const usageCard = Card({
      title: "Session usage",
      subtitle: `Active model: ${state.modelName} · Speed: ${state.speedMode} · Mouse: ${state.mouseSpeed}`,
      iconName: "activity",
      actions: Button({ label: "Refresh", variant: "ghost", iconName: "refresh", onClick: refreshUsage }),
      body: el("div", { class: "mj-between" }, [
        el("span", { class: "mj-muted", text: `Steps recorded: ${u?.eventCount ?? 0}` }),
        el("span", { class: "mj-muted", text: `Today: $${Number(u?.dailyUsd ?? 0).toFixed(4)} / $${Number(u?.dailyLimitUsd ?? 1).toFixed(2)}` }),
        el("span", { class: "mj-muted", text: `Week: $${Number(u?.weeklyUsd ?? 0).toFixed(4)} / $${Number(u?.weeklyLimitUsd ?? 5).toFixed(2)}` }),
      ]),
    });
    return el("div", { class: "mj-page" }, [
      el("div", { class: "mj-page-head" }, [
        el("div", {}, [
          el("h1", { class: "mj-page-title", text: t("tasksTitle") }),
          el("p", { class: "mj-page-sub", text: t("tasksSub") }),
        ]),
        Segmented({
          ariaLabel: "Execution mode",
          value: state.actMode,
          options: [
            { label: "Act", value: "act" },
            { label: "Guide", value: "guide" },
            { label: "Ask", value: "ask" },
          ],
          onChange: (v) => { state.actMode = v; localStorage.setItem("mj.actMode", v); pilot.agent("setActMode", v).catch(() => {}); render(); },
        }),
      ]),
      haltBanner,
      Card({
        title: "Running plan",
        subtitle: state.plan.find((s) => s.status === "active")?.title || "Waiting for next command",
        iconName: "tasks",
        actions: el("div", { class: "mj-row" }, [
          Button({ label: "Undo", iconName: "undo", onClick: async () => { await pilot.agent("undoLast").catch(() => {}); Toast("Undo requested."); } }),
          Button({ label: "Stop", variant: "danger", iconName: "stop", onClick: () => { state.pausedAfterStop = true; runAction("stop"); render(); } }),
        ]),
        body: Stepper({ steps: state.plan }),
      }),
      usageCard,
      Card({
        title: "Dry-run preview",
        subtitle: "Inspect planned steps before anything touches your screen.",
        iconName: "shield",
        body: el("div", {}, [
          el("div", { style: "display:flex;gap:10px;align-items:center;flex-wrap:nowrap" }, [
            dryInput,
            Button({
              label: "Preview",
              variant: "primary",
              onClick: async () => {
                const goal = dryInput.value.trim();
                if (!goal) return;
                const res = await pilot.agent("dryRun", goal).catch(() => null);
                dryOut.textContent = res?.explanation || `Preview (${state.actMode.toUpperCase()}): classify "${goal}" → safety check → run or ask "yes, confirm".`;
              },
            }),
          ]),
          dryOut,
        ]),
      }),
    ]);
  }

  function viewConnections() {
    const providers = [
      { id: "ollama", name: "Ollama (Local)", desc: "Private offline models running on this PC", badge: state.ollama?.state === "running_with_models" ? "Connected" : "Check", tone: state.ollama?.state === "running_with_models" ? "ok" : "warn" },
      { id: "gemini", name: "Google Gemini", desc: "Direct Live voice + multimodal reasoning", badge: state.provider === "gemini" ? "Active" : "Optional", tone: state.provider === "gemini" ? "ok" : "neutral" },
      { id: "openai", name: "OpenAI", desc: "Realtime voice & tool calling", badge: state.provider === "openai" ? "Active" : "Optional", tone: state.provider === "openai" ? "ok" : "neutral" },
      { id: "routerlive", name: "OpenRouter", desc: "Unified cloud routing gateway", badge: state.provider === "routerlive" ? "Active" : "Optional", tone: state.provider === "routerlive" ? "ok" : "neutral" },
    ];
    return el("div", { class: "mj-page" }, [
      el("div", { class: "mj-page-head" }, [
        el("div", {}, [
          el("h1", { class: "mj-page-title", text: t("connectionsTitle") }),
          el("p", { class: "mj-page-sub", text: t("connectionsSub") }),
        ]),
        Segmented({
          ariaLabel: "Privacy mode",
          value: state.privacyMode,
          options: [
            { label: "Local-only", value: "local-only" },
            { label: "Ask first", value: "ask-before-cloud" },
            { label: "Cloud OK", value: "cloud-allowed" },
          ],
          onChange: (v) => { state.privacyMode = v; runAction("privacyMode", v); render(); },
        }),
      ]),
      el("div", { class: "mj-grid-2" }, providers.map((p) =>
        Card({
          title: p.name,
          subtitle: p.desc,
          iconName: p.id === "ollama" ? "cpu" : "globe",
          badge: Badge({ text: p.badge, tone: p.tone, dot: true }),
          body: el("div", { class: "mj-row" }, [
            Button({ label: "Test", variant: "secondary", onClick: async () => { if (p.id === "ollama") await refreshHealth(); Toast(`Checked ${p.name}`); } }),
            Button({ label: p.id === "ollama" ? "Models" : "API Key", variant: "ghost", onClick: () => runAction(p.id === "ollama" ? "ai" : "key") }),
          ]),
        }),
      )),
    ]);
  }

  function viewHistory() {
    const qInput = el("input", { class: "mj-input", placeholder: "Search actions…", "aria-label": "Search history" });
    const listWrap = el("div", { class: "mj-timeline" });
    const drawList = () => {
      const q = qInput.value.trim().toLowerCase();
      listWrap.replaceChildren(...state.history.filter((h) => !q || h.text.toLowerCase().includes(q)).map((h) =>
        el("div", { class: "mj-tl-item" }, [
          Badge({ text: h.kind === "err" ? "Error" : "Done", tone: h.kind === "err" ? "err" : "ok" }),
          el("div", { class: "mj-tl-meta" }, [
            el("b", { text: h.text }),
            el("small", { text: h.time }),
          ]),
          Button({ variant: "ghost", iconName: "play", ariaLabel: "Replay", onClick: () => Toast(`Replay queued: ${h.text.slice(0, 32)}`) }),
        ]),
      ));
    };
    qInput.addEventListener("input", drawList);
    drawList();
    return el("div", { class: "mj-page" }, [
      el("div", { class: "mj-page-head" }, [
        el("div", {}, [
          el("h1", { class: "mj-page-title", text: t("historyTitle") }),
          el("p", { class: "mj-page-sub", text: t("historySub") }),
        ]),
        el("div", { class: "mj-row" }, [
          Button({ label: "Export JSON", iconName: "download", onClick: () => { navigator.clipboard?.writeText(JSON.stringify(state.history, null, 2)).catch(() => {}); Toast(`Copied ${state.history.length} event(s) as JSON.`, "ok"); } }),
          Button({ label: "Delete", variant: "danger", iconName: "trash", onClick: () => { state.history = []; drawList(); Toast("History cleared."); } }),
        ]),
      ]),
      el("div", { style: "margin-bottom:12px" }, [qInput]),
      listWrap,
    ]);
  }

  function viewSettings() {
    const stt = state.health?.stt;
    return el("div", { class: "mj-page" }, [
      el("div", { class: "mj-page-head" }, [
        el("div", {}, [
          el("h1", { class: "mj-page-title", text: t("settingsTitle") }),
          el("p", { class: "mj-page-sub", text: t("settingsSub") }),
        ]),
        Badge({ text: "v0.9.7-beta", tone: "accent" }),
      ]),
      el("details", { class: "mj-glass", style: "padding:12px 16px;margin-bottom:14px;border-radius:18px" }, [
        el("summary", { style: "cursor:pointer;font-weight:700;font-size:13.5px", text: "Advanced (Voice, Tasks, Connections, Debug & Storage)" }),
        el("div", { class: "mj-row", style: "gap:8px;flex-wrap:wrap;margin-top:10px" }, [
          Button({ label: t("navVoice"), variant: "secondary", iconName: "mic", onClick: () => setTab("voice") }),
          Button({ label: t("navTasks"), variant: "secondary", iconName: "tasks", onClick: () => setTab("tasks") }),
          Button({ label: t("navConnections"), variant: "secondary", iconName: "plug", onClick: () => setTab("connections") }),
          Button({ label: t("navDebug"), variant: "secondary", iconName: "activity", onClick: () => setTab("debug") }),
        ]),
      ]),
      window.MJLiquidWidgets
        ? window.MJLiquidWidgets.buildControlCenter({ state, applyGlassMode, applyTheme, runAction, refreshHealth, render })
        : null,
      Card({
        title: "General & Background",
        iconName: "settings",
        body: el("div", { class: "mj-stack" }, [
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Start MJ when I sign in to Windows" }), el("small", { text: "Per-user login item, starts hidden after 25 s (no admin)." })]),
            Toggle({
              checked: state.startAtLogin,
              ariaLabel: "Start MJ when I sign in to Windows",
              onChange: (on) => {
                state.startAtLogin = Boolean(on);
                localStorage.setItem("mj.startAtLogin", String(state.startAtLogin));
                pilot.security?.("bgSetSettings", { startAtLogin: state.startAtLogin }).catch?.(() => {});
                Toast(state.startAtLogin ? "Start with Windows enabled" : "Start with Windows disabled");
                render();
              },
            }),
          ]),
          el("hr", { class: "mj-sep" }),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Keep MJ in the tray when I close the window" }), el("small", { text: "Destroys renderer when hidden to save RAM." })]),
            Toggle({
              checked: state.keepInTray,
              ariaLabel: "Keep MJ in the tray when I close the window",
              onChange: (on) => {
                state.keepInTray = Boolean(on);
                localStorage.setItem("mj.keepInTray", String(state.keepInTray));
                pilot.security?.("bgSetSettings", { keepInTrayOnClose: state.keepInTray }).catch?.(() => {});
                render();
              },
            }),
          ]),
        ]),
      }),
      Card({
        title: "Listening & Wake Word",
        iconName: "mic",
        body: el("div", { class: "mj-stack" }, [
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Mode" }), el("small", { text: "Only 'Hey MJ' or 'Mishu' triggers hands-free." })]),
            Segmented({
              ariaLabel: "Listening mode",
              value: state.listenMode,
              options: [
                { label: "Wake word", value: "wake" },
                { label: "Push-to-talk", value: "ptt" },
                { label: "Off", value: "off" },
              ],
              onChange: (v) => { state.listenMode = v; localStorage.setItem("mj.listenMode", v); Toast(`Listening mode: ${v}`); render(); },
            }),
          ]),
          el("hr", { class: "mj-sep" }),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Sensitivity" }), el("small", { text: "Wake-word trigger threshold." })]),
            Segmented({
              ariaLabel: "Wake sensitivity",
              value: state.wakeSensitivity,
              options: [
                { label: "Low", value: "low" },
                { label: "Normal", value: "normal" },
                { label: "High", value: "high" },
              ],
              onChange: (v) => {
                state.wakeSensitivity = v;
                localStorage.setItem("mj.wakeSensitivity", v);
                pilot.security?.("wakeSetSensitivity", { sensitivity: v }).catch?.(() => {});
                Toast(`Wake sensitivity: ${v}`);
                render();
              },
            }),
          ]),
          el("hr", { class: "mj-sep" }),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Pause listening" }), el("small", { text: state.wakePaused ? "Currently paused." : "Active — clears pre-wake ring when paused." })]),
            el("div", { class: "mj-row", style: "gap:6px" }, [
              Button({ label: "15 min", variant: "secondary", onClick: () => { state.wakePaused = true; pilot.security?.("wakePause", { durationMs: 15 * 60 * 1000 }).catch?.(() => {}); Toast("Paused 15 min"); render(); } }),
              Button({ label: "1 h", variant: "secondary", onClick: () => { state.wakePaused = true; pilot.security?.("wakePause", { durationMs: 60 * 60 * 1000 }).catch?.(() => {}); Toast("Paused 1 hour"); render(); } }),
              Button({ label: "Resume", variant: "primary", onClick: () => { state.wakePaused = false; pilot.security?.("wakeResume", {}).catch?.(() => {}); Toast("Listening resumed"); render(); } }),
            ]),
          ]),
        ]),
      }),
      Card({
        title: "Floating Bar Position",
        iconName: "float",
        body: el("div", { class: "mj-stack" }, [
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Lock position" }), el("small", { text: "Default OFF until placed. Right-click the floating bar anytime for Unlock / Lock here / Reset / Settings." })]),
            Toggle({
              checked: state.barLocked,
              ariaLabel: "Lock floating bar position",
              onChange: (on) => {
                state.barLocked = Boolean(on);
                localStorage.setItem("mj.barLocked", String(state.barLocked));
                pilot.security?.("barSetLocked", { locked: state.barLocked }).catch?.(() => {});
                render();
              },
            }),
          ]),
          el("hr", { class: "mj-sep" }),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Reset" }), el("small", { text: "Restore default bottom-right anchor and settings." })]),
            el("div", { class: "mj-row", style: "gap:6px" }, [
              Button({ label: "Reset position", variant: "secondary", onClick: () => { pilot.security?.("barResetPosition", {}).catch?.(() => {}); Toast("Bar position reset"); } }),
              Button({
                label: "Reset to defaults",
                variant: "danger",
                onClick: () => {
                  ["mj.listenMode", "mj.wakeSensitivity", "mj.startAtLogin", "mj.keepInTray", "mj.barLocked", "mj.glassMode"].forEach((k) => localStorage.removeItem(k));
                  state.listenMode = "wake"; state.wakeSensitivity = "normal"; state.startAtLogin = false; state.keepInTray = true; state.barLocked = true; state.wakePaused = false;
                  applyGlassMode("full"); Toast("Settings reset to defaults"); render();
                },
              }),
            ]),
          ]),
        ]),
      }),
      Card({
        title: "Appearance",
        iconName: "sparkle",
        body: el("div", { class: "mj-stack" }, [
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Theme" }), el("small", { text: "Light, Dark, Auto, or High-Contrast." })]),
            el("div", { class: "mj-stack", style: "gap:8px;align-items:flex-end" }, [
              Segmented({
                ariaLabel: "Theme",
                value: state.theme,
                options: [
                  { label: "Light", value: "light" },
                  { label: "Dark", value: "dark" },
                  { label: "Auto", value: "system" },
                  { label: "Contrast", value: "high-contrast" },
                ],
                onChange: (v) => { applyTheme(v); if (v !== "high-contrast") runAction("theme", v); render(); },
              }),
              el("div", { class: "mj-row", style: "gap:6px", role: "group", "aria-label": "Theme preview swatches" }, [
                { id: "light", label: "Light", bg: "#FDF8F0", fg: "#2E1C10", ac: "#C05800" },
                { id: "dark", label: "Dark", bg: "#1B120C", fg: "#F5ECE0", ac: "#D4AF37" },
                { id: "high-contrast", label: "High Contrast", bg: "#000000", fg: "#FFFFFF", ac: "#FFD60A" },
              ].map((sw) => el("button", {
                type: "button",
                title: `Preview ${sw.label} theme`,
                "aria-label": `Switch to ${sw.label} theme`,
                style: `display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;border:1px solid ${state.theme === sw.id ? sw.ac : "var(--border)"};background:${sw.bg};color:${sw.fg};font-size:11px;cursor:pointer`,
                onClick: () => { applyTheme(sw.id); if (sw.id !== "high-contrast") runAction("theme", sw.id); render(); },
              }, [
                el("span", { style: `width:8px;height:8px;border-radius:50%;background:${sw.ac};display:inline-block` }),
                document.createTextNode(sw.label),
              ]))),
            ]),
          ]),
          el("hr", { class: "mj-sep" }),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Text size" }), el("small", { text: "Scales UI and Devanagari type cleanly." })]),
            Segmented({
              ariaLabel: "Text size",
              value: state.textSize,
              options: [
                { label: "S", value: "small" },
                { label: "Default", value: "default" },
                { label: "L", value: "large" },
                { label: "XL", value: "xlarge" },
              ],
              onChange: (v) => { applyTextSize(v); render(); },
            }),
          ]),
          el("hr", { class: "mj-sep" }),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Glass effects" }), el("small", { text: "Frosted translucent panels (auto-disabled in High Contrast)." })]),
            Segmented({
              ariaLabel: "Glass effects",
              value: state.glassMode,
              options: [
                { label: "Off", value: "off" },
                { label: "Reduced", value: "reduced" },
                { label: "Full", value: "full" },
              ],
              onChange: (v) => { applyGlassMode(v); render(); },
            }),
          ]),
        ]),
      }),
      Card({
        title: "Permissions & Privacy",
        iconName: "shield",
        body: el("div", { class: "mj-stack" }, [
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Approval mode" }), el("small", { text: "Pay, delete, send & shutdown always ask \"yes, confirm\"." })]),
            Segmented({
              ariaLabel: "Approval mode",
              value: state.reviewMode,
              options: [
                { label: "Careful", value: "all" },
                { label: "Smooth", value: "matters" },
                { label: "Full", value: "never" },
              ],
              onChange: (v) => { state.reviewMode = v; runAction("reviewMode", v); render(); },
            }),
          ]),
          el("hr", { class: "mj-sep" }),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Speed mode" }), el("small", { text: "Balance response speed vs extra verification." })]),
            Segmented({
              ariaLabel: "Speed mode",
              value: state.speedMode,
              options: [
                { label: "Fast", value: "fast" },
                { label: "Balanced", value: "balanced" },
                { label: "Accurate", value: "accurate" },
              ],
              onChange: (v) => { state.speedMode = v; localStorage.setItem("mj.speedMode", v); Toast(`Speed mode: ${v}`); render(); },
            }),
          ]),
          el("hr", { class: "mj-sep" }),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Mouse speed" }), el("small", { text: "Controls cursor glide speed during visible actions." })]),
            Segmented({
              ariaLabel: "Mouse speed",
              value: state.mouseSpeed,
              options: [
                { label: "Slow", value: "slow" },
                { label: "Normal", value: "normal" },
                { label: "Fast", value: "fast" },
                { label: "Instant", value: "instant" },
              ],
              onChange: (v) => { state.mouseSpeed = v; localStorage.setItem("mj.mouseSpeed", v); Toast(`Mouse speed: ${v}`); render(); },
            }),
          ]),
        ]),
      }),
      el("div", { id: "voiceCalibrateCard" }, [
        Card({
          title: "Calibrate (~10 min guided setup)",
          subtitle: "Runs the same 4-stage flow as `npm run calibrate`. Real-speech WER stays PENDING until your recordings exist.",
          iconName: "mic",
          badge: Badge({ text: "PENDING", tone: "warn", dot: true }),
          body: el("div", { class: "mj-stack" }, [
            el("div", { class: "mj-set-row" }, [
              el("div", { class: "mj-set-copy" }, [
                el("b", { text: "1. 30 Voice Clips (10 EN / 10 HI / 10 Hinglish)" }),
                el("small", { text: "Measures real WER for tiny/base/small/medium on CPU and CUDA." }),
              ]),
              Badge({ text: "0/30 clips", tone: "neutral" }),
            ]),
            el("div", { class: "mj-set-row" }, [
              el("div", { class: "mj-set-copy" }, [
                el("b", { text: "2. Voice ID enrollment & impostor test" }),
                el("small", { text: "Quiet/normal/loud test for real FAR/FRR and threshold." }),
              ]),
              Badge({ text: "PENDING", tone: "neutral" }),
            ]),
            el("div", { class: "mj-set-row" }, [
              el("div", { class: "mj-set-copy" }, [
                el("b", { text: "3. Owner command set (40 commands + 10 questions)" }),
                el("small", { text: "Saved to benchmarks/owner_commands.txt (SHA-256 hashed; never tuned on)." }),
              ]),
              Button({
                label: "Check Status",
                variant: "secondary",
                onClick: async () => {
                  const res = await pilot.voice("calibrationStatus").catch(() => null);
                  if (res && res.ok) {
                    Toast(`Calibration: ${res.clipsFound}/${res.clipsTarget} clips · status: ${res.realSpeechStatus}`);
                  } else {
                    Toast("Run `npm run calibrate` in the repo terminal to start.");
                  }
                },
              }),
            ]),
          ]),
        }),
      ]),
      el("div", { id: "voiceIdCard" }, [
        Card({
          title: "Voice ID (Owner filter)",
          subtitle: `Filters out other voices locally. activeBackend: ${state.voiceId.backend} · status: ${state.voiceId.modelStatus}.`,
          iconName: "mic",
        badge: el("div", { class: "mj-row" }, [
          state.voiceId.experimental ? Badge({ text: "Experimental", tone: "warn" }) : null,
          Badge({
            text: !state.voiceId.enabled
              ? "Off"
              : state.voiceId.guestMode
                ? "Guest mode"
                : state.voiceId.needsReenroll
                  ? "Re-enroll needed"
                  : state.voiceId.enrolled
                    ? "Enrolled"
                    : "Not enrolled",
            tone: !state.voiceId.enabled
              ? "neutral"
              : state.voiceId.guestMode || state.voiceId.needsReenroll
                ? "warn"
                : state.voiceId.enrolled
                  ? "ok"
                  : "neutral",
            dot: true,
          }),
        ]),
        body: el("div", { class: "mj-stack" }, [
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [
              el("b", { text: "Enable Voice ID" }),
              el("small", { text: "Off by default until benchmarked on real owner recordings." }),
            ]),
            Toggle({
              checked: state.voiceId.enabled,
              label: "Enable Voice ID",
              onChange: async (on) => {
                state.voiceId.enabled = on;
                await pilot.voice("voiceIdSetEnabled", { enabled: on }).catch(() => {});
                Toast(on ? "Voice ID enabled (Experimental)." : "Voice ID turned off.");
                render();
              },
            }),
          ]),
          el("hr", { class: "mj-sep" }),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [
              el("b", { text: "Match threshold" }),
              el("small", { text: "Higher is stricter; 0.78 is balanced." }),
            ]),
            Segmented({
              ariaLabel: "Voice ID threshold",
              value: String(
                [0.7, 0.78, 0.85].reduce((best, n) =>
                  Math.abs(n - state.voiceId.threshold) < Math.abs(best - state.voiceId.threshold) ? n : best,
                0.78).toFixed(2),
              ),
              options: [
                { label: "0.70", value: "0.70" },
                { label: "0.78", value: "0.78" },
                { label: "0.85", value: "0.85" },
              ],
              onChange: async (v) => {
                const threshold = Number(v);
                state.voiceId.threshold = threshold;
                await pilot.voice("voiceIdSetThreshold", { threshold }).catch(() => {});
                Toast(`Voice ID threshold set to ${v}`);
                render();
              },
            }),
          ]),
          el("hr", { class: "mj-sep" }),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [
              el("b", { text: "Guest mode (this session)" }),
              el("small", { text: "Allows any voice until MJ closes. Never saved." }),
            ]),
            Toggle({
              checked: state.voiceId.guestMode,
              label: "Guest mode",
              onChange: async (on) => {
                state.voiceId.guestMode = on;
                await pilot.voice("voiceIdSetGuestMode", { enabled: on }).catch(() => {});
                Toast(on ? "Guest mode on for this session." : "Owner filter active.");
                render();
              },
            }),
          ]),
          el("div", { class: "mj-row" }, [
            Button({
              label: "Learn my voice",
              variant: "primary",
              iconName: "mic",
              onClick: async () => {
                state.voiceIdPromptsOpen = !state.voiceIdPromptsOpen;
                if (state.voiceIdPromptsOpen && !state.voiceId.prompts) {
                  try {
                    const res = await pilot.voice("voiceIdPrompts");
                    if (res?.prompts) state.voiceId.prompts = res.prompts;
                  } catch {}
                }
                render();
              },
            }),
            Button({
              label: "Forget my voice",
              variant: "danger",
              iconName: "trash",
              onClick: async () => {
                await pilot.voice("voiceIdForget").catch(() => {});
                state.voiceId.enrolled = false;
                state.voiceId.needsReenroll = false;
                Toast("Voiceprint deleted.", "ok");
                render();
              },
            }),
          ]),
          state.voiceIdPromptsOpen
            ? (() => {
              const prompts = state.voiceId.prompts || window.MJ_VOICE_ID_PROMPTS || { en: [], hi: [] };
              return el("div", { class: "mj-card", style: "padding:10px 12px;background:var(--bg-well)" }, [
                el("small", {
                  class: "mj-muted",
                  text: "Read 3 short sentences locally (EN or HI) to enroll your voice:",
                }),
                el("small", {
                  style: "display:block;margin-top:4px",
                  text: `EN: ${(prompts.en || []).join(" / ")}`,
                }),
                el("small", {
                  style: "display:block;margin-top:4px",
                  dir: "auto",
                  text: `HI: ${(prompts.hi || []).join(" / ")}`,
                }),
              ]);
            })()
            : null,
          el("p", {
            class: "mj-muted",
            style: "font-size:var(--fs-xs);margin-top:2px",
            text: `Model license: ${state.voiceId.modelLicense}`,
          }),
          el("div", { class: "mj-row", style: "margin-top:4px;flex-wrap:wrap" }, [
            Button({
              label: state.voiceId.modelDownloading
                ? "Downloading…"
                : state.voiceId.modelPresent
                  ? "Re-verify ONNX model"
                  : "Download ONNX model",
              variant: "secondary",
              iconName: "download",
              onClick: async () => {
                if (state.voiceId.modelDownloading) return;
                state.voiceId.modelDownloading = true;
                state.voiceId.modelProgress = "Starting user-initiated ONNX download…";
                render();
                try {
                  const res = await pilot.voice("voiceIdDownloadModel", {});
                  if (res?.ok) {
                    state.voiceId.modelDownloading = false;
                    state.voiceId.modelProgress = `Saved (${Math.round((res.bytes || 0) / 1024)} KB). Voice ID stays OFF until enabled.`;
                    await refreshVoiceId();
                    Toast("ONNX model ready (Voice ID remains Experimental/Off).", "ok");
                  } else {
                    state.voiceId.modelDownloading = false;
                    state.voiceId.modelProgress = res?.message || res?.error || "No verified model URL configured yet.";
                    Toast(state.voiceId.modelProgress, "warn");
                  }
                } catch {
                  state.voiceId.modelDownloading = false;
                  state.voiceId.modelProgress = "Download unavailable.";
                }
                render();
              },
            }),
            state.voiceId.modelDownloading
              ? Button({
                label: "Cancel",
                variant: "danger",
                onClick: async () => {
                  await pilot.voice("voiceIdCancelDownload").catch(() => {});
                  state.voiceId.modelDownloading = false;
                  state.voiceId.modelProgress = "Download cancelled.";
                  render();
                },
              })
              : null,
            state.voiceId.modelProgress
              ? el("small", { class: "mj-muted", text: state.voiceId.modelProgress })
              : null,
          ]),
          el("p", {
            class: "mj-muted",
            style: "font-size:var(--fs-xs);margin-top:2px",
            text: "Optional model: WeSpeaker ResNet34-LM ONNX (code: Apache-2.0; VoxCeleb pretrained weights: CC BY 4.0 — attribution required; downloaded only on click — never automatic; SHA-256 checked when provided).",
          }),
          el("p", {
            class: "mj-muted",
            style: "font-size:var(--fs-xs);margin-top:4px",
            text: "Convenience filter, not authentication. Irreversible actions still require spoken 'yes, confirm', and 'stop'/'ruko' always works from any voice.",
          }),
        ]),
      }),
      ]),
      el("div", { id: "cursorCard" }, [Card({
        title: "MJ Cursor",
        subtitle: `Ghost pointer overlay · Capture exclusion: ${state.cursor.captureMode}`,
        iconName: "sparkle",
        badge: Badge({ text: state.cursor.enabled ? "On" : "Off", tone: state.cursor.enabled ? "ok" : "neutral", dot: true }),
        actions: Button({
          label: "Test cursor",
          variant: "secondary",
          onClick: async () => {
            const res = await pilot.cursor("test");
            Toast(res?.ok ? "MJ Cursor test move sent." : "Enable cursor first.", res?.ok ? "ok" : "warn");
          },
        }),
        body: el("div", { class: "mj-stack" }, [
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Enable MJ Cursor" }), el("small", { text: "Shows exact screen coordinates before clicking; click-through & excluded from capture." })]),
            Toggle({
              checked: state.cursor.enabled,
              label: "Enable MJ Cursor",
              onChange: async (on) => {
                state.cursor.enabled = on;
                await pilot.cursor("setEnabled", { enabled: on });
                render();
              },
            }),
          ]),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Cursor size" }), el("small", { text: "S / M / L pointer scale." })]),
            Segmented({
              ariaLabel: "Cursor size",
              value: state.cursor.size,
              options: [{ label: "S", value: "sm" }, { label: "M", value: "md" }, { label: "L", value: "lg" }],
              onChange: async (v) => { state.cursor.size = v; await pilot.cursor("configure", { size: v }); render(); },
            }),
          ]),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Cursor speed" }), el("small", { text: "Glide duration for Bezier moves." })]),
            Segmented({
              ariaLabel: "Cursor speed",
              value: state.cursor.speed,
              options: [{ label: "Slow", value: "slow" }, { label: "Normal", value: "normal" }, { label: "Fast", value: "fast" }, { label: "Instant", value: "instant" }],
              onChange: async (v) => { state.cursor.speed = v; await pilot.cursor("configure", { speed: v }); render(); },
            }),
          ]),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Trail, label & high contrast" }), el("small", { text: "Fade comet trail and EN/HI action chip." })]),
            el("div", { class: "mj-row" }, [
              Toggle({ checked: state.cursor.trail, label: "Trail", onChange: async (on) => { state.cursor.trail = on; await pilot.cursor("configure", { trail: on }); render(); } }),
              Toggle({ checked: state.cursor.label, label: "Label", onChange: async (on) => { state.cursor.label = on; await pilot.cursor("configure", { label: on }); render(); } }),
              Toggle({ checked: state.cursor.highContrast, label: "High contrast", onChange: async (on) => { state.cursor.highContrast = on; await pilot.cursor("configure", { highContrast: on }); render(); } }),
            ]),
          ]),
          el("div", { class: "mj-set-row" }, [
            el("div", { class: "mj-set-copy" }, [
              el("b", { text: "Demo / recording mode" }),
              el("small", {
                text: state.cursor.demoMode
                  ? "Warning: Capture exclusion is OFF so screen recorders can see the cursor. MJ hides it briefly (hide_fallback) during its own screenshots."
                  : "Default OFF (capture exclusion ON). Enable only when recording a demo.",
              }),
            ]),
            Toggle({
              checked: Boolean(state.cursor.demoMode),
              label: "Demo / recording mode",
              onChange: async (on) => {
                state.cursor.demoMode = on;
                const res = await pilot.cursor("configure", { demoMode: on });
                if (res?.captureMode) state.cursor.captureMode = res.captureMode;
                Toast(
                  on
                    ? "Demo mode ON: cursor visible to recorders (uses hide_fallback for MJ screenshots)."
                    : "Demo mode OFF: capture exclusion restored.",
                  on ? "warn" : "ok",
                );
                render();
              },
            }),
          ]),
        ]),
      })]),
      (() => {
        const keyInput = el("input", { class: "mj-input", type: "password", placeholder: "Paste API key (stored encrypted in safeStorage)…", "aria-label": "Cloud API key", style: "flex:1;min-width:0" });
        const prov = state.cloud.selectedProvider;
        const isSet = Boolean(state.cloud.configured[prov]);
        return el("div", { id: "cloudCard" }, [Card({
          title: "Cloud Brain (Optional)",
          subtitle: `Secrets redacted before send · Today: ${state.cloud.requestsToday}/${state.cloud.dailyRequestCap} req · $${Number(state.cloud.costTodayUsd).toFixed(4)}/$${Number(state.cloud.dailyCostCapUsd).toFixed(2)}`,
          iconName: "globe",
          badge: Badge({ text: state.cloud.sentLogCount ? `Sent: ${state.cloud.sentLogCount}` : "No cloud calls", tone: state.cloud.sentLogCount ? "warn" : "ok", dot: true }),
          body: el("div", { class: "mj-stack" }, [
            el("div", { class: "mj-set-row" }, [
              el("div", { class: "mj-set-copy" }, [el("b", { text: "Provider" }), el("small", { text: isSet ? "Key saved in OS safeStorage." : "No key saved — falls back to Ollama / rules." })]),
              Segmented({
                ariaLabel: "Cloud provider",
                value: prov,
                options: [
                  { label: "NVIDIA", value: "nvidia" },
                  { label: "OpenRouter", value: "openrouter" },
                  { label: "Gemini", value: "gemini" },
                  { label: "OpenAI", value: "openai" },
                ],
                onChange: (v) => { state.cloud.selectedProvider = v; render(); },
              }),
            ]),
            el("div", { style: "display:flex;gap:8px;align-items:center" }, [
              keyInput,
              Button({
                label: "Save key",
                variant: "primary",
                onClick: async () => {
                  const k = keyInput.value.trim();
                  if (!k) return Toast("Enter an API key first.", "warn");
                  const res = await pilot.cloud("setKey", { provider: prov, key: k });
                  if (res?.ok) { state.cloud.configured[prov] = true; keyInput.value = ""; Toast(`Saved ${prov} key securely.`, "ok"); render(); }
                  else Toast(res?.error || "Could not save key.", "err");
                },
              }),
              isSet ? Button({
                label: "Delete",
                variant: "danger",
                onClick: async () => {
                  await pilot.cloud("deleteKey", { provider: prov });
                  state.cloud.configured[prov] = false;
                  Toast(`Deleted ${prov} key.`, "ok");
                  render();
                },
              }) : null,
            ]),
            el("div", { class: "mj-set-row" }, [
              el("div", { class: "mj-set-copy" }, [el("b", { text: "Privacy mode" }), el("small", { text: "Local-only blocks all outbound HTTP calls." })]),
              Segmented({
                ariaLabel: "Cloud privacy mode",
                value: state.privacyMode,
                options: [
                  { label: "Local-only", value: "local-only" },
                  { label: "Ask first", value: "ask-before-cloud" },
                  { label: "Cloud OK", value: "cloud-allowed" },
                ],
                onChange: async (v) => { state.privacyMode = v; await pilot.cloud("setPrivacyMode", { mode: v }); runAction("privacyMode", v); render(); },
              }),
            ]),
          ]),
        })]);
      })(),
      el("div", { id: "connectorsCard" }, [Card({
        title: "Optional Connectors",
        subtitle: "ALL OFF by default. Third-party text is always treated as untrusted DATA.",
        iconName: "plug",
        body: el("div", { class: "mj-stack" }, [
          el("div", { class: "mj-between" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Telegram" }), el("small", { text: "Paired to one chat ID via one-time code; wrong chats ignored & logged." })]),
            el("div", { class: "mj-row" }, [
              Badge({ text: state.connectors.telegram.enabled ? "On" : "Off", tone: state.connectors.telegram.enabled ? "ok" : "neutral", dot: true }),
              state.connectors.telegram.enabled ? Button({ label: "Disconnect", variant: "danger", onClick: async () => { await pilot.connectors("disconnect", { name: "telegram" }); state.connectors.telegram.enabled = false; render(); } }) : null,
            ]),
          ]),
          el("div", { class: "mj-between" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Gmail (read & draft only)" }), el("small", { text: "Sending always shows the draft and requires spoken confirmation." })]),
            el("div", { class: "mj-row" }, [
              Badge({ text: state.connectors.gmail.enabled ? "On" : "Off", tone: state.connectors.gmail.enabled ? "ok" : "neutral", dot: true }),
              state.connectors.gmail.enabled ? Button({ label: "Disconnect", variant: "danger", onClick: async () => { await pilot.connectors("disconnect", { name: "gmail" }); state.connectors.gmail.enabled = false; render(); } }) : null,
            ]),
          ]),
          el("div", { class: "mj-between" }, [
            el("div", { class: "mj-set-copy" }, [el("b", { text: "Calendar (read-only HTTPS iCal)" }), el("small", { text: "Morning brief & reminders; event text never triggers tools." })]),
            el("div", { class: "mj-row" }, [
              Badge({ text: state.connectors.calendar.enabled ? "On" : "Off", tone: state.connectors.calendar.enabled ? "ok" : "neutral", dot: true }),
              state.connectors.calendar.enabled ? Button({ label: "Disconnect", variant: "danger", onClick: async () => { await pilot.connectors("disconnect", { name: "calendar" }); state.connectors.calendar.enabled = false; render(); } }) : null,
            ]),
          ]),
        ]),
      })]),
      Card({
        title: "Health check",
        subtitle: "Voice path, Local STT, and Safety monitor diagnostics.",
        iconName: "refresh",
        actions: el("div", { class: "mj-row" }, [
          Button({ label: t("navDebug"), variant: "ghost", iconName: "activity", onClick: () => setTab("debug") }),
          Button({ label: "Re-check", iconName: "refresh", onClick: refreshHealth }),
        ]),
        body: el("div", { class: "mj-stack" }, [
          el("div", { class: "mj-between" }, [el("span", { text: "Voice path" }), Badge({ text: "Ready", tone: "ok" })]),
          el("div", { class: "mj-between" }, [
            el("span", { text: "Local STT" }),
            el("div", { class: "mj-row" }, [
              Badge({
                text: stt?.found ? stt.engine : state.health ? "Missing" : "Checking…",
                tone: stt?.found ? "ok" : state.health ? "warn" : "neutral",
              }),
              state.health && !stt?.found ? Button({ label: "Fix STT", onClick: () => { navigator.clipboard?.writeText(stt?.installCommand || "pip install faster-whisper").catch(() => {}); Toast("Copied STT install command.", "ok"); } }) : null,
            ]),
          ]),
          el("div", { class: "mj-between" }, [el("span", { text: "Safety monitor" }), Badge({ text: "Armed", tone: "ok" })]),
        ]),
      }),
      el("div", { class: "mj-grid-2" }, [
        Card({
          title: "General & Voice",
          iconName: "settings",
          body: el("div", { class: "mj-stack" }, [
            el("div", { class: "mj-set-row" }, [
              el("div", { class: "mj-set-copy" }, [el("b", { text: "Spoken & reply language" }), el("small", { text: "Works offline across EN, HI & Hinglish." })]),
              el("select", {
                class: "mj-select",
                style: "max-width:190px",
                "aria-label": "Spoken and reply language",
                onChange: (e) => { state.language = e.target.value; runAction("language", e.target.value); render(); },
              }, [
                { value: "auto", label: "Auto (EN / HI / Hinglish)" },
                { value: "en", label: "English" },
                { value: "hi", label: "हिन्दी (Hindi)" },
                { value: "hinglish", label: "Hinglish" },
              ].map((o) => el("option", { value: o.value, text: o.label, selected: state.language === o.value }))),
            ]),
            el("div", { class: "mj-row" }, [
              Button({ label: "Replay onboarding", onClick: () => showOnboarding(0) }),
              Button({ label: "Floating orb", iconName: "float", onClick: () => runAction("bar") }),
            ]),
          ]),
        }),
        Card({
          title: "Memory, Plugins & Updates",
          iconName: "lock",
          body: el("div", { class: "mj-row" }, [
            Button({
              label: "Erase memory",
              variant: "danger",
              onClick: () => document.body.append(Dialog({
                title: "Erase encrypted memory?",
                message: "This clears all locally saved aliases, contacts, and preferences.",
                confirmLabel: "Erase",
                tone: "danger",
                onConfirm: () => { runAction("forgetMemory"); Toast("Memory erased.", "ok"); },
              })),
            }),
            Button({ label: "Check updates", onClick: () => runAction("scan") }),
          ]),
        }),
      ]),
      Card({
        title: "About MJ",
        subtitle: "MJ v0.9.7-beta · The free, private voice agent for Windows. Works offline. Speaks English, Hindi and Hinglish.",
        iconName: "sparkle",
        body: el("p", {
          class: "mj-muted",
          style: "font-size:var(--fs-xs)",
          text: "Credits: Optional speaker-embedding runtime via onnxruntime-node (MIT) and WeSpeaker ResNet34-LM ONNX (wenet-e2e/wespeaker — code: Apache-2.0; VoxCeleb pretrained weights: CC BY 4.0, attribution required; downloaded only on explicit first use). See THIRD_PARTY_NOTICES.md for full license notices.",
        }),
      }),
    ]);
  }

  function viewDebug() {
    const stt = state.health?.stt;
    const ol = state.ollama || state.health?.ollama;
    const ollamaReady = ol?.state === "running_with_models";
    const rows = [
      {
        title: "Microphone",
        fix: state.devices.length ? `${state.devices.length} device(s) detected · active: ${state.devices.find((d) => d.deviceId === state.selectedMic)?.label || "Default"}` : "No microphone found — plug in or enable Mic permission.",
        badge: state.devices.length ? "Ready" : "Missing",
        tone: state.devices.length ? "ok" : "warn",
        action: Button({ label: "Test mic", variant: "ghost", onClick: () => setTab("voice") }),
      },
      {
        title: "Permissions",
        fix: "Safety monitor armed outside the model. Pay, delete, send & shutdown ask \"yes, confirm\".",
        badge: state.health?.safety === false ? "Check" : "Armed",
        tone: state.health?.safety === false ? "warn" : "ok",
      },
      {
        title: "Ollama (Local)",
        fix: ollamaReady ? "Local server running with installed models." : "Not detected — start ollama serve or configure host in Connections.",
        badge: ollamaReady ? "Connected" : ol ? "Offline" : "Unchecked",
        tone: ollamaReady ? "ok" : ol ? "warn" : "neutral",
        action: Button({ label: "Connections", variant: "ghost", onClick: () => setTab("connections") }),
      },
      {
        title: "Models",
        fix: `Active provider: ${state.provider} · model: ${state.modelName}`,
        badge: state.provider === "local" ? "Offline" : "Cloud",
        tone: "accent",
      },
      {
        title: "GPU / Compute",
        fix: "Uses CUDA if cuBLAS/cuDNN are installed; falls back cleanly to CPU int8.",
        badge: "Auto",
        tone: "neutral",
      },
      {
        title: "Local STT (faster-whisper)",
        fix: stt?.found ? `Engine detected locally (${stt.engine}).` : (stt?.installCommand ? `Missing — run: ${stt.installCommand}` : "Click Re-check to scan local Python / Whisper engine."),
        badge: stt?.found ? "Ready" : state.health ? "Missing" : "Unchecked",
        tone: stt?.found ? "ok" : state.health ? "warn" : "neutral",
        action: state.health && !stt?.found ? Button({ label: "Fix STT", onClick: () => { navigator.clipboard?.writeText(stt?.installCommand || "pip install faster-whisper").catch(() => {}); Toast("Copied STT install command.", "ok"); } }) : null,
      },
      {
        title: "TTS (Spoken replies)",
        fix: "Local Windows SAPI voice output ready for English & Hindi.",
        badge: "Ready",
        tone: "ok",
      },
      {
        title: "Network & Privacy",
        fix: `Privacy mode: ${state.privacyMode}. Nothing leaves your PC in Local-only mode.`,
        badge: state.privacyMode === "local-only" ? "Offline" : "Guarded",
        tone: state.privacyMode === "local-only" ? "ok" : "accent",
      },
      {
        title: "Disk & Local Logs",
        fix: "Transcripts & action logs stay local in app data with secrets redacted.",
        badge: "Local",
        tone: "ok",
      },
    ];

    const lastOf = (stages) => state.voiceDebug.find((e) => stages.includes(e.stage));
    const liveSummary = [
      `VAD:${lastOf(["vad_start", "vad_end"])?.stage === "vad_start" ? "active" : "idle"}`,
      `STT:${lastOf(["stt", "STT"])?.msg?.slice(0, 18) || "—"}`,
      `lang:${state.language}`,
      `conf:${Math.round((state.lastConfidence || 0) * 100)}%`,
      `VoiceID:${!state.voiceId.enabled ? "off" : state.voiceId.guestMode ? "guest" : state.voiceId.enrolled ? "on" : "unset"}`,
      `route:${lastOf(["fast_path", "safety_gate", "planner"])?.stage || "—"}`,
      `ms:${(() => {
        const m = String(lastOf(["fast_path", "safety_gate", "planner"])?.meta || "").match(/ms:([0-9.]+)/);
        return m ? m[1] : "—";
      })()}`,
      `tool:${lastOf(["tool"])?.msg?.slice(0, 16) || "—"}`,
      `res:${lastOf(["result", "outcome", "error"])?.stage || "—"}`,
    ].join(" · ");

    return el("div", { class: "mj-page" }, [
      el("div", { class: "mj-page-head" }, [
        el("div", {}, [
          el("h1", { class: "mj-page-title", text: t("debugTitle") }),
          el("p", { class: "mj-page-sub", text: t("debugSub") }),
        ]),
        el("div", { class: "mj-row" }, [
          Button({ label: "Clear log", variant: "ghost", iconName: "trash", onClick: () => { state.voiceDebug = []; render(); } }),
          Button({ label: "Re-check", variant: "primary", iconName: "refresh", onClick: refreshHealth }),
        ]),
      ]),
      el("div", { class: "mj-card", style: "padding:10px 14px;margin-bottom:12px;font-family:var(--font-mono,monospace);font-size:var(--fs-xs);white-space:nowrap;overflow:hidden;text-overflow:ellipsis" }, [
        el("span", { text: liveSummary }),
      ]),
      Card({
        title: "Voice pipeline timeline",
        subtitle: "Timestamped events across mic → VAD → STT → router → tool → result.",
        iconName: "history",
        body: state.voiceDebug.length
          ? el("div", { class: "mj-dbg-list" }, state.voiceDebug.map((e) =>
            el("div", { class: "mj-dbg-row" }, [
              el("span", { class: "mj-dbg-time", text: e.time }),
              el("span", { class: "mj-dbg-stage", text: e.stage }),
              el("span", { class: "mj-dbg-msg", text: e.msg }),
              el("span", { class: "mj-dbg-meta", text: e.meta }),
            ]),
          ))
          : el("p", { class: "mj-muted", text: "No voice events recorded yet. Say \"Hey MJ\" or send a command." }),
      }),
      Card({
        title: "System diagnostics",
        subtitle: "Plain-language health checks across audio, safety, models, and local storage.",
        iconName: "activity",
        body: el("div", {}, rows.map((r) =>
          el("div", { class: "mj-diag-row" }, [
            el("div", { class: "mj-diag-copy" }, [
              el("b", { text: r.title }),
              el("small", { text: r.fix }),
            ]),
            el("div", { class: "mj-row" }, [
              r.action || null,
              Badge({ text: r.badge, tone: r.tone, dot: true }),
            ]),
          ]),
        )),
      }),
    ]);
  }

  /* ── Command Palette (Ctrl+K) ───────────────────────────────────────────── */
  const paletteActions = [
    { label: "Go to Home", group: "Navigation", run: () => setTab("home") },
    { label: "Go to Voice", group: "Navigation", run: () => setTab("voice") },
    { label: "Go to Tasks", group: "Navigation", run: () => setTab("tasks") },
    { label: "Go to Connections", group: "Navigation", run: () => setTab("connections") },
    { label: "Go to History", group: "Navigation", run: () => setTab("history") },
    { label: "Open Voice Debug", group: "Diagnostics", run: () => setTab("debug") },
    { label: "Go to Settings", group: "Navigation", run: () => setTab("settings") },
    { label: "Theme: Light", group: "Appearance", run: () => { applyTheme("light"); render(); } },
    { label: "Theme: Dark", group: "Appearance", run: () => { applyTheme("dark"); render(); } },
    { label: "Theme: High Contrast", group: "Appearance", run: () => { applyTheme("high-contrast"); render(); } },
    { label: "Glass effects: Off", group: "Appearance", run: () => { applyGlassMode("off"); render(); } },
    { label: "Glass effects: Reduced", group: "Appearance", run: () => { applyGlassMode("reduced"); render(); } },
    { label: "Glass effects: Full", group: "Appearance", run: () => { applyGlassMode("full"); render(); } },
    { label: "Run Health Check", group: "Diagnostics", run: () => { setTab("settings"); refreshHealth(); } },
    { label: "Start Onboarding Wizard", group: "Help", run: () => showOnboarding(0) },
    { label: "Toggle Floating Orb", group: "Action", run: () => runAction("bar") },
    { label: "Open Notepad (Notepad kholo)", group: "Quick Command", run: () => { setTab("home"); runAction("send", "Notepad kholo"); } },
    { label: "Stop Session", group: "Safety", run: () => runAction("stop") },
  ];

  function openPalette() {
    closePalette();
    state.paletteOpen = true;
    state.paletteIdx = 0;
    const input = el("input", { class: "mj-input", placeholder: "Search commands, settings, apps, files…", "aria-label": "Command palette search" });
    const list = el("div", { class: "mj-palette-list", role: "listbox" });
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      const hits = paletteActions.filter((a) => !q || a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q));
      if (state.paletteIdx >= hits.length) state.paletteIdx = 0;
      list.replaceChildren(...hits.map((a, i) =>
        el("button", {
          type: "button",
          class: `mj-palette-item${i === state.paletteIdx ? " is-sel" : ""}`,
          role: "option",
          "aria-selected": String(i === state.paletteIdx),
          onClick: () => { closePalette(); a.run(); },
        }, [el("span", { text: a.label }), el("small", { text: a.group })]),
      ));
      input.onkeydown = (e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); state.paletteIdx = (state.paletteIdx + 1) % Math.max(1, hits.length); draw(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); state.paletteIdx = (state.paletteIdx - 1 + Math.max(1, hits.length)) % Math.max(1, hits.length); draw(); }
        else if (e.key === "Enter" && hits[state.paletteIdx]) { e.preventDefault(); closePalette(); hits[state.paletteIdx].run(); }
        else if (e.key === "Escape") { e.preventDefault(); closePalette(); }
      };
    };
    input.addEventListener("input", () => { state.paletteIdx = 0; draw(); });
    draw();
    paletteEl = Sheet({ title: "Command palette", body: el("div", {}, [input, list]), onClose: closePalette });
    paletteEl.classList.add("is-top");
    document.body.append(paletteEl);
    input.focus();
  }
  function closePalette() {
    state.paletteOpen = false;
    if (paletteEl) { paletteEl.remove(); paletteEl = null; }
  }

  /* ── 5-Step Onboarding Wizard ───────────────────────────────────────────── */
  const onboardingSteps = [
    { title: "Welcome to MJ", text: "Your private, offline-first voice agent for Windows. Speaks English, Hindi, and Hinglish.", icon: "sparkle" },
    { title: "Check your microphone", text: "Pick your preferred mic and verify audio levels locally — no audio is uploaded. Optionally enable Voice ID (Owner filter) in Settings to ignore other voices.", icon: "mic" },
    { title: "Safety & permissions", text: "Smooth mode asks \"yes, confirm\" before paying, deleting, sending, or shutting down.", icon: "shield" },
    { title: "Choose your AI model", text: "Run completely offline with Ollama, or connect Gemini / OpenAI / OpenRouter later.", icon: "cpu" },
    { title: "Try your first command", text: "Say \"Hey MJ, Notepad kholo\" or press Ctrl+K anytime to jump anywhere.", icon: "play" },
  ];

  function showOnboarding(step = 0) {
    state.onboardingOpen = true;
    state.onboardingStep = Math.max(0, Math.min(onboardingSteps.length - 1, step));
    const s = onboardingSteps[state.onboardingStep];
    if (onboardingEl) onboardingEl.remove();
    onboardingEl = Sheet({
      id: "onboardingWizard",
      title: s.title,
      subtitle: `Step ${state.onboardingStep + 1} of ${onboardingSteps.length}`,
      onClose: closeOnboarding,
      body: el("div", { class: "mj-stack", style: "align-items:center;text-align:center;padding:8px 0" }, [
        el("div", { class: "mj-card-ic", style: "width:54px;height:54px;border-radius:16px", html: icon(s.icon, 24) }),
        el("p", { class: "mj-muted", style: "max-width:400px;font-size:var(--fs-md)", text: s.text }),
        el("div", { class: "mj-wiz-dots" }, onboardingSteps.map((_, i) =>
          el("span", { class: `mj-wiz-dot${i === state.onboardingStep ? " is-active" : i < state.onboardingStep ? " is-done" : ""}` }),
        )),
        el("div", { class: "mj-between", style: "width:100%;margin-top:8px" }, [
          Button({ label: "Skip", variant: "ghost", onClick: closeOnboarding }),
          el("div", { class: "mj-row" }, [
            state.onboardingStep > 0 ? Button({ label: "Back", onClick: () => showOnboarding(state.onboardingStep - 1) }) : null,
            Button({
              label: state.onboardingStep === onboardingSteps.length - 1 ? "Get started" : "Next",
              variant: "primary",
              onClick: () => state.onboardingStep === onboardingSteps.length - 1 ? closeOnboarding() : showOnboarding(state.onboardingStep + 1),
            }),
          ]),
        ]),
      ]),
    });
    document.body.append(onboardingEl);
  }
  function closeOnboarding() {
    state.onboardingOpen = false;
    localStorage.setItem("mj.onboarded", "1");
    if (onboardingEl) { onboardingEl.remove(); onboardingEl = null; }
  }

  /* ── Layout & Render ────────────────────────────────────────────────────── */
  function setTab(id) {
    state.tab = id;
    render();
    if ((id === "settings" || id === "debug") && !state.health) refreshHealth();
    if (id === "settings") refreshVoiceId();
    if (id === "tasks") refreshUsage();
  }

  function render() {
    const view =
      state.tab === "voice" ? viewVoice()
      : state.tab === "tasks" ? viewTasks()
      : state.tab === "connections" ? viewConnections()
      : state.tab === "history" ? viewHistory()
      : state.tab === "debug" ? viewDebug()
      : state.tab === "settings" ? viewSettings()
      : viewHome();

    root.replaceChildren(
      el("header", { class: "mj-titlebar" }, [
        el("div", { class: "mj-tb-brand" }, [
          el("img", { class: "mj-tb-logo mj-logo-dark", src: "../mj-dark.png", alt: "MJ" }),
          el("img", { class: "mj-tb-logo mj-logo-light", src: "../mj-light.png", alt: "MJ" }),
          el("span", { text: "MJ" }),
          el("span", { class: "mj-tb-ver", text: "v0.9.7-beta" }),
        ]),
        el("div", { class: "mj-tb-spacer" }),
        el("button", { type: "button", class: "mj-tb-center", onClick: openPalette, "aria-label": "Open command palette" }, [
          el("span", { html: icon("search", 13) }),
          el("span", { text: t("searchPlaceholder") }),
          Kbd({ text: "Ctrl+K" }),
        ]),
        el("div", { class: "mj-tb-spacer" }),
        el("div", { class: "mj-win-controls" }, [
          el("button", { type: "button", class: "mj-win-btn", "aria-label": "Minimize", html: icon("minus", 14), onClick: () => pilot.winMinimize?.() }),
          el("button", { type: "button", class: "mj-win-btn", "aria-label": "Maximize", html: icon("max", 13), onClick: () => pilot.winMaximize?.() }),
          el("button", { type: "button", class: "mj-win-btn is-close", "aria-label": "Close", html: icon("close", 14), onClick: () => pilot.winClose?.() }),
        ]),
      ]),
      el("aside", { class: "mj-sidebar", "aria-label": "Primary navigation" }, [
        SidebarItem({ id: "home", label: t("navHome"), iconName: "home", active: state.tab === "home", onClick: () => setTab("home") }),
        SidebarItem({ id: "history", label: t("navHistory"), iconName: "history", active: state.tab === "history", onClick: () => setTab("history") }),
        el("div", { class: "mj-side-push" }),
        SidebarItem({ id: "settings", label: t("navSettings"), iconName: "settings", active: ["settings", "voice", "tasks", "connections", "debug"].includes(state.tab), onClick: () => setTab("settings") }),
      ]),
      el("main", { class: "mj-main" }, [view]),
      el("footer", { class: "mj-statusbar" }, [
        el("span", { class: "mj-stat-item" }, [el("i", { class: `mj-stat-dot${state.orbState === "listening" ? " is-ok" : ""}` }), el("span", { text: state.micStatus })]),
        el("span", { class: "mj-stat-item", text: state.modelName }),
        el("span", { class: "mj-stat-push" }),
        el("span", { class: "mj-stat-item", text: state.cloud.sentLogCount ? `Cloud sent: ${state.cloud.sentLogCount}` : "Cloud: 0 sent" }),
        el("span", { class: "mj-stat-item", text: `Privacy: ${state.privacyMode}` }),
        el("span", { class: "mj-stat-item", text: `Mode: ${state.actMode.toUpperCase()}` }),
      ]),
    );
  }

  let shortcutsEl = null;
  const VERIFIED_SHORTCUTS = [
    { keys: "Ctrl + Space", desc: "Toggle floating MJ orb / bar" },
    { keys: "Ctrl + K", desc: "Open / close command palette" },
    { keys: "?", desc: "Open this keyboard shortcut cheat-sheet" },
    { keys: "Esc (×2)", desc: "Emergency stop active session" },
    { keys: "Esc", desc: "Close open dialog or palette" },
    { keys: "↑ / ↓ / Enter", desc: "Navigate and run palette item" },
  ];

  function openShortcuts() {
    closeShortcuts();
    const rows = VERIFIED_SHORTCUTS.map((s) =>
      el("div", { class: "mj-between", style: "padding:6px 0;border-bottom:1px solid var(--border)" }, [
        el("span", { text: s.desc }),
        el("kbd", { style: "padding:2px 8px;border-radius:6px;border:1px solid var(--border);font-family:var(--font-mono);font-size:12px", text: s.keys }),
      ]),
    );
    shortcutsEl = Sheet({
      id: "shortcutsModal",
      title: "Keyboard shortcuts",
      subtitle: "Press Esc to close",
      body: el("div", { role: "dialog", "aria-modal": "true", "aria-label": "Keyboard shortcuts", class: "mj-stack" }, rows),
      onClose: closeShortcuts,
    });
    shortcutsEl.classList.add("is-top");
    document.body.append(shortcutsEl);
  }
  function closeShortcuts() {
    if (shortcutsEl) { shortcutsEl.remove(); shortcutsEl = null; }
  }

  /* ── Events & Deterministic Test/Capture Hook ───────────────────────────── */
  document.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
    const typing = tag === "input" || tag === "textarea" || tag === "select" || Boolean(e.target && e.target.isContentEditable);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (state.paletteOpen) closePalette(); else openPalette();
    } else if (e.key === "?" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (shortcutsEl) closeShortcuts(); else openShortcuts();
    } else if (e.key === "Escape") {
      if (shortcutsEl) closeShortcuts();
      else if (state.paletteOpen) closePalette();
      else if (state.onboardingOpen) closeOnboarding();
      else { state.pausedAfterStop = true; runAction("stop"); render(); }
    }
  });

  pilot.watch(mergeBackend);
  pilot.transcript((t) => { state.lastHeard = t; setTab("home"); });

  window.__mjUI = {
    setTab,
    setTheme: (t) => { applyTheme(t); render(); },
    setLanguage: (l) => { state.language = l || "hinglish"; render(); },
    openPalette,
    closePalette,
    showOnboarding: (step = 0) => showOnboarding(step),
    setOnboardingStep: (step) => showOnboarding(step),
    setOrbState: (s) => { state.orbState = s; render(); },
    showVoiceId: () => {
      setTab("settings");
      setTimeout(() => {
        document.getElementById("voiceIdCard")?.scrollIntoView({ behavior: "instant", block: "center" });
      }, 30);
    },
    showCursor: () => {
      setTab("settings");
      setTimeout(() => {
        document.getElementById("cursorCard")?.scrollIntoView({ behavior: "instant", block: "center" });
      }, 30);
    },
    showCloud: () => {
      setTab("settings");
      setTimeout(() => {
        document.getElementById("cloudCard")?.scrollIntoView({ behavior: "instant", block: "center" });
      }, 30);
    },
    showConnectors: () => {
      setTab("settings");
      setTimeout(() => {
        document.getElementById("connectorsCard")?.scrollIntoView({ behavior: "instant", block: "center" });
      }, 30);
    },
  };

  render();
  runAction("state");
  refreshHealth();
  if (new URLSearchParams(location.search).get("onboarding") === "1") showOnboarding(0);
})();
