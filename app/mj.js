const { BrowserWindow, ipcMain, app, shell, safeStorage, Menu } = require("electron");
const path = require("node:path"),
  fs = require("node:fs"),
  { promisify } = require("node:util"),
  { spawn, execFile } = require("node:child_process");

const {
  translateCommand,
  search,
  splitCommand,
  followUp,
} = require("./mj-commands");
const { createPythonSecurityBridge } = require("./agent/python-security-bridge");
const { createAudioWakeStage } = require("./voice/wake-audio-stage");
const { createBarPositionManager } = require("./bar-position");
const { createBackgroundManager } = require("./background/manager");
function chrome() {
  for (const key of ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"]) {
    const root = process.env[key];
    if (!root) continue;
    const exe = path.join(
      root,
      "Google",
      "Chrome",
      "Application",
      "chrome.exe",
    );
    if (fs.existsSync(exe)) return exe;
  }
  throw Error("Chrome installation not found.");
}
// Open a page in Chrome and say where it opened. chrome() only knows the
// Windows install folders. macOS finds Chrome by name, and without Chrome the
// page opens in the default browser, as it does on Linux.
async function openPage(url, platform = process.platform) {
  if (platform === "win32") {
    await new Promise((resolve, reject) => {
      const child = spawn(chrome(), ["--new-tab", url], {
        stdio: "ignore",
        detached: true,
      });
      child.once("error", reject);
      child.once("spawn", () => {
        child.unref();
        resolve();
      });
    });
    return "Chrome";
  }
  if (platform === "darwin")
    try {
      await promisify(execFile)("/usr/bin/open", ["-a", "Google Chrome", url]);
      return "Chrome";
    } catch {
      // Chrome isn't installed. The default browser will do.
    }
  await shell.openExternal(url);
  return "your browser";
}
// PowerShell can't read scripts inside the app archive. They ship unpacked.
const script = (name) =>
  path
    .join(__dirname, name)
    .replace("app.asar" + path.sep, "app.asar.unpacked" + path.sep);
const windows = process.platform === "win32";
// The offline lab test needs the developer's Python environment.
const labPython = path.resolve(__dirname, "../../.mj-env/Scripts/python.exe");
function start(adapter) {
  const { nativeTheme } = require("electron");
  const themePath = path.join(app.getPath("userData"), "mj-theme.txt");
  const themes = ["system", "dark", "light"];
  try {
    const t = fs.readFileSync(themePath, "utf8");
    if (themes.includes(t)) nativeTheme.themeSource = t;
  } catch {}
  // A soft chime tells the person MJ heard them, like a smart speaker.
  const soundPath = path.join(app.getPath("userData"), "mj-sound.txt");
  let sound = true;
  try {
    sound = fs.readFileSync(soundPath, "utf8") !== "off";
  } catch {}
  // New modular voice pipeline is the default. Legacy PowerShell voice scripts
  // (wake.ps1 / speak.ps1 / dictate.ps1) stay off unless explicitly opted in.
  const voiceEnginePath = path.join(app.getPath("userData"), "mj-voice-engine.txt");
  let legacyPsVoice = false;
  try {
    legacyPsVoice = fs.readFileSync(voiceEnginePath, "utf8").trim() === "legacy-powershell";
  } catch {}
  const activeVoicePath = () => (legacyPsVoice ? "legacy-powershell" : "new-pipeline");
  console.log(`[MJ voice] active path: ${activeVoicePath()}`);
  let listener,
    wakeState = "off",
    // "live" or "local" while the person wants Hey MJ. An AI voice session
    // pauses the listener; it comes back when that session ends.
    wakeMode = null,
    idle,
    pending = false;
  const state = () => ({
    ...adapter.state(),
    theme: nativeTheme.themeSource,
    wake: wakeState,
    sound,
    legacyPsVoice,
    voicePath: activeVoicePath(),
    // Hey MJ, dictation and spoken replies use Windows speech.
    windows,
    lab: windows && fs.existsSync(labPython),
  });
  let chimed = 0;
  function chime(kind = "on") {
    if (!sound) return;
    const now = Date.now();
    // Hey MJ followed by the voice session starting is one moment, one sound.
    if (kind === "on" && now - chimed < 1500) return;
    chimed = now;
    const p = ensurePulse();
    if (!p || p.isDestroyed()) return;
    p.webContents.send("MJ:chime", kind);
    schedulePulseDispose();
  }
  let stoppingWake = false;
  function disableWake() {
    if (stoppingWake) return;
    stoppingWake = true;
    try {
      clearTimeout(idle);
      wakeState = "off";
      if (listener) {
        listener.kill();
        listener = null;
      }
      if (voiceBridge && !stoppingFromHalt) {
        const st = voiceBridge.getState?.();
        if (st?.running || (st?.state && st.state !== "idle")) {
          voiceBridge.stopLoop("wake_disabled");
        }
      }
    } finally {
      stoppingWake = false;
    }
  }
  function enableWake(cloud) {
    wakeMode = cloud ? "live" : "local";
    if (!legacyPsVoice) {
      const vb = getVoiceBridge();
      vb.startLoop();
      wakeState = cloud ? "armed" : "standby";
      console.log("[MJ voice] wake listening via new-pipeline (voiceBridge)");
      notify(
        "wake",
        cloud
          ? "New voice pipeline ready (Hey MJ)"
          : "New voice pipeline listening",
      );
      return;
    }
    console.log("[MJ voice] wake listening via legacy-powershell (wake.ps1)");
    const { Listener } = require("./wake");
    const session = new Listener();
    const { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH } =
      process.env;
    const child = (listener = spawn(
      path.join(SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe"),
      ["-NoProfile", "-NonInteractive", "-File", script("wake.ps1")],
      {
        env: { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH },
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
      },
    ));
    wakeState = "starting";
    notify("wake", "Starting local speech recognition");
    const failed = () => {
      if (listener === child) {
        disableWake();
        notify(
          "error",
          "Check microphone permission and Windows English (US) speech.",
        );
      }
    };
    child.on("error", failed);
    child.on("exit", failed);
    require("node:readline")
      .createInterface({ input: child.stdout })
      .on("line", async (line) => {
        if (listener !== child) return;
        const standby = () => {
          wakeState = cloud ? "armed" : "standby";
          notify(
            "wake",
            cloud ? "Say Hey MJ to start AI voice" : "Say Hey MJ to wake",
          );
        };
        if (line === "READY") {
          standby();
          return;
        }
        // Heard without enough confidence: never run it. Stop still stops.
        if (line.startsWith("UNSURE ")) {
          const doubt = session.doubt(line.slice(7));
          if (doubt === "stop") {
            chime("off");
            halt();
          } else if (doubt)
            notify("wake", "Did you say “" + doubt + "”? Say it again.");
          return;
        }
        if (!line.startsWith("HEARD ")) return;
        const cmd = session.hear(line.slice(6), Date.now(), cloud);
        if (!cmd) return;
        if (cmd === "stop") {
          chime("off");
          halt();
          return;
        }
        const startLive = cloud && cmd === "wake";
        clearTimeout(idle);
        if (cmd === "sleep") {
          chime("off");
          generation++;
          standby();
          return;
        }
        chime("on");
        wakeState = cloud ? "armed" : "awake";
        idle = setTimeout(standby, 30000);
        if (cmd === "help") {
          notify(
            "wake",
            "Try open Notepad, open Chrome, open calculator, scroll down or show numbers.",
          );
          return;
        }
        if (cmd === "wake" && !cloud) {
          notify("wake", "Listening for commands for 30 seconds");
          return;
        }
        if (pending || openingPage || adapter.state().active) {
          notify("wake", "Busy. Repeat when ready.");
          return;
        }
        const token = ++generation;
        pending = true;
        if (startLive) {
          disableWake();
          notify(
            "wake",
            "Starting AI voice. Wait for Listening before speaking.",
          );
        } else notify("wake", "Heard · " + cmd);
        try {
          if (cmd === "youtube search") {
            disableWake();
            show();
            await new Promise((r) => setTimeout(r, 300));
            if (token === generation && !w.isDestroyed())
              dictate("YouTube par ");
            return;
          }
          if (cmd === "open youtube") {
            await web(cmd);
            return;
          }
          if (w.isFocused()) w.minimize();
          await new Promise((r) => setTimeout(r, 400));
          if (
            token !== generation ||
            w.isDestroyed() ||
            adapter.state().active ||
            (!startLive && listener !== child) ||
            (startLive && !adapter.state().direct)
          )
            return;
          await adapter.dispatch(
            startLive ? "voice" : "send",
            startLive ? "" : cmd,
          );
        } catch {
          notify("error", "Command interrupted");
        } finally {
          pending = false;
        }
      });
  }
  // Fit the dashboard on small or scaled screens, centered in the work area.
  const area = require("electron").screen.getPrimaryDisplay().workArea;
  const width = Math.min(1060, area.width - 48),
    height = Math.min(738, area.height - 48);
  const w = new BrowserWindow({
    width,
    height,
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    minWidth: Math.min(920, width),
    minHeight: Math.min(600, height),
    show: false,
    skipTaskbar: !!adapter.trayOnly,
    frame: false,
    titleBarStyle: "hidden",
    roundedCorners: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#281A09" : "#FDFBD4",
    ...(windows ? { backgroundMaterial: "mica" } : {}),
    autoHideMenuBar: true,
    title: "MJ",
    icon: path.join(__dirname, "../assets/mj-dark.png"),
    webPreferences: {
      preload: path.join(__dirname, "mj-preload.js"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  w.removeMenu();
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  w.webContents.on("will-navigate", (e) => e.preventDefault());
  // Lazy-load voice & agent bridges to trim idle startup RAM.
  let voiceBridge = null;
  let pythonSecurityBridge = null;
  let wakeStage = null;
  let barPosManager = null;
  let bgManager = null;
  const getWakeStage = () => {
    if (!wakeStage) wakeStage = createAudioWakeStage({ sensitivity: "normal" });
    return wakeStage;
  };
  const getBarPos = () => {
    if (!barPosManager) {
      barPosManager = createBarPositionManager({
        filePath: path.join(app.getPath("userData"), "bar-position.json"),
      });
    }
    return barPosManager;
  };
  const settingsFilePath = () => path.join(app.getPath("userData"), "mj-settings.json");
  const DEFAULT_MAIN_SETTINGS = {
    listenMode: "wake",
    wakeSensitivity: "normal",
    startAtLogin: false,
    keepInTray: true,
    barLocked: false,
    glassMode: "full",
  };
  let mainSettingsCache = null;
  const loadMainSettings = () => {
    if (mainSettingsCache) return mainSettingsCache;
    try {
      const raw = fs.readFileSync(settingsFilePath(), "utf8");
      const parsed = JSON.parse(raw);
      mainSettingsCache = { ...DEFAULT_MAIN_SETTINGS, ...(parsed && typeof parsed === "object" ? parsed : {}) };
    } catch {
      mainSettingsCache = { ...DEFAULT_MAIN_SETTINGS };
    }
    return mainSettingsCache;
  };
  const saveMainSettings = (patch = {}) => {
    const cur = loadMainSettings();
    const next = { ...cur, ...patch };
    mainSettingsCache = next;
    try {
      fs.mkdirSync(path.dirname(settingsFilePath()), { recursive: true });
      const tmp = `${settingsFilePath()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n", "utf8");
      fs.renameSync(tmp, settingsFilePath());
    } catch {
      // keep in-memory cache if disk write fails
    }
    return next;
  };
  const LOGIN_ARGS = ["--hidden", "--start-delay=25"];
  const applyLoginItem = (openAtLogin) => {
    if (typeof app.setLoginItemSettings !== "function") return { ok: false, reason: "unsupported" };
    try {
      app.setLoginItemSettings({
        openAtLogin: Boolean(openAtLogin),
        path: process.execPath,
        name: "MJ",
        args: openAtLogin ? LOGIN_ARGS : [],
      });
      return { ok: true, openAtLogin: Boolean(openAtLogin), path: process.execPath, args: openAtLogin ? LOGIN_ARGS : [] };
    } catch (err) {
      return { ok: false, error: String(err.message || err) };
    }
  };
  const checkStartupDisabledByWindows = () =>
    new Promise((resolve) => {
      if (process.platform !== "win32") return resolve(false);
      execFile(
        "reg.exe",
        ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run", "/v", "MJ"],
        { windowsHide: true },
        (err, stdout) => {
          if (err || !stdout) return resolve(false);
          resolve(/REG_BINARY\s+03/i.test(String(stdout)));
        },
      );
    });
  const getBgManager = () => {
    if (!bgManager) {
      bgManager = createBackgroundManager({
        setLoginItem: (opts) => applyLoginItem(opts.openAtLogin),
        releaseMic: () => {
          if (voiceBridge) voiceBridge.stopLoop("quit");
        },
      });
    }
    return bgManager;
  };
  // Self-heal Windows login item on every launch from persisted main-process config.
  if (app.isPackaged && process.platform === "win32") {
    applyLoginItem(loadMainSettings().startAtLogin);
  }
  let agentBridge = null;
  let agentValidChannels = null;
  let cursorCtrl = null;
  let cursorWin = null;
  let cursorEnabled = true;
  let cursorContentProtectionOk = true;
  let cloudBrain = null;
  const cloudSentLog = [];
  let connectorsHost = null;
  let stoppingFromHalt = false;

  const VALID_CLOUD_PROVIDERS = new Set(["nvidia", "openrouter", "gemini", "openai"]);
  const VALID_PRIVACY_MODES = new Set(["local-only", "ask-before-cloud", "cloud-allowed"]);
  const VALID_CURSOR_SPEEDS = new Set(["slow", "normal", "fast", "instant"]);
  const VALID_CURSOR_SIZES = new Set(["sm", "md", "lg"]);
  const VALID_CONNECTOR_NAMES = new Set(["telegram", "gmail", "calendar"]);

  function ensureCursorWin() {
    if (cursorWin && !cursorWin.isDestroyed()) return cursorWin;
    const { screen } = require("electron");
    const primary = screen.getPrimaryDisplay();
    const b = primary.bounds || { x: 0, y: 0, width: 1280, height: 720 };
    cursorWin = new BrowserWindow({
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      focusable: false,
      resizable: false,
      movable: false,
      hasShadow: false,
      show: false,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    cursorWin.removeMenu();
    cursorWin.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    cursorWin.webContents.on("will-navigate", (ev) => ev.preventDefault());
    cursorWin.setIgnoreMouseEvents(true, { forward: true });
    cursorWin.setAlwaysOnTop(true, "screen-saver");
    try {
      if (typeof cursorWin.setContentProtection === "function") {
        const protect = getCursorCtrl().getCapturePolicy().setContentProtection;
        cursorWin.setContentProtection(protect);
        cursorContentProtectionOk = protect;
      } else {
        cursorContentProtectionOk = false;
      }
    } catch {
      cursorContentProtectionOk = false;
    }
    cursorWin.loadFile(path.join(__dirname, "ui", "cursor-overlay.html"));
    cursorWin.on("closed", () => { cursorWin = null; });
    return cursorWin;
  }

  function pushCursorPayload(payload) {
    if (!cursorWin || cursorWin.isDestroyed()) return;
    if (payload.type === "config" && typeof cursorWin.setContentProtection === "function") {
      try {
        cursorWin.setContentProtection(payload.captureMode === "content_protection");
      } catch {
        cursorContentProtectionOk = false;
      }
    }
    if (payload.type === "capture_hide" && cursorWin.isVisible()) {
      cursorWin.hide();
    } else if (payload.type === "capture_restore" && payload.visible && !cursorWin.isVisible()) {
      cursorWin.showInactive();
    } else if (payload.visible && !cursorWin.isVisible()) {
      cursorWin.showInactive();
    } else if (!payload.visible && cursorWin.isVisible() && payload.type === "destroy") {
      cursorWin.hide();
    }
    cursorWin.webContents.executeJavaScript(
      `window.__mjCursorOverlay && window.__mjCursorOverlay.applyPayload(${JSON.stringify(payload)}); 0`,
      true,
    ).catch(() => {});
  }

  function getCursorCtrl() {
    if (!cursorCtrl) {
      const { createCursorController } = require("./controls/mj-cursor");
      cursorCtrl = createCursorController({
        send: pushCursorPayload,
        speed: "normal",
        size: "md",
        theme: "dark",
        trail: true,
        label: true,
        highContrast: false,
        followRealPointer: false,
        contentProtectionSupported: cursorContentProtectionOk,
      });
    }
    return cursorCtrl;
  }

  function cloudKeysPath() {
    return path.join(app.getPath("userData"), "cloud-keys.enc");
  }
  function loadCloudKeysMap() {
    try {
      const p = cloudKeysPath();
      if (!fs.existsSync(p)) return {};
      if (!safeStorage?.isEncryptionAvailable?.()) return {};
      const raw = safeStorage.decryptString(fs.readFileSync(p));
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  function saveCloudKeysMap(map) {
    if (!safeStorage?.isEncryptionAvailable?.()) {
      throw new Error("OS safeStorage encryption is unavailable; refusing to store API key in plain text.");
    }
    const enc = safeStorage.encryptString(JSON.stringify(map));
    const p = cloudKeysPath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, enc, { mode: 0o600 });
  }

  function getCloudBrain() {
    if (!cloudBrain) {
      const { createCloudBrain } = require("./router/cloud-brain");
      const { redact } = require("./agent/redaction");
      cloudBrain = createCloudBrain({
        getApiKey: async (providerId) => loadCloudKeysMap()[providerId] || null,
        redactFn: (txt) => redact(txt, { redactEmail: false, redactPhone: false }),
        privacyMode: "ask-before-cloud",
      });
    }
    return cloudBrain;
  }

  function connectorsStorePath() {
    return path.join(app.getPath("userData"), "connectors-creds.json");
  }
  function createPersistentCredStore() {
    const file = connectorsStorePath();
    const readAll = () => {
      try {
        if (!fs.existsSync(file)) return {};
        const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
        return parsed && typeof parsed === "object" ? parsed : {};
      } catch {
        return {};
      }
    };
    const writeAll = (obj) => {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(obj, null, 2), { mode: 0o600 });
    };
    return {
      get: (k) => { const d = readAll(); return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null; },
      set: (k, v) => { const d = readAll(); d[k] = String(v); writeAll(d); },
      delete: (k) => { const d = readAll(); delete d[k]; writeAll(d); },
      has: (k) => Object.prototype.hasOwnProperty.call(readAll(), k),
    };
  }

  function getConnectors() {
    if (!connectorsHost) {
      const { createConnectors } = require("./agent/connectors");
      connectorsHost = createConnectors({
        safeStorage: safeStorage?.isEncryptionAvailable?.() ? safeStorage : null,
        store: createPersistentCredStore(),
        onLog: (entry) => {
          if (!w.isDestroyed()) {
            w.webContents.send("MJ:event", { ...state(), kind: "connectorEvent", payload: entry });
          }
        },
      });
    }
    return connectorsHost;
  }
  let voiceIdDownloadAbort = null;
  let orbWin = null;
  const ORB_VALID_STATES = new Set([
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
  function relayOrbState(nextState, extra = {}) {
    if (!orbWin || orbWin.isDestroyed()) return;
    const mapped = nextState === "acting" ? "tool" : String(nextState || "");
    const safeState = ORB_VALID_STATES.has(mapped) ? mapped : null;
    const level =
      typeof extra.level === "number" && Number.isFinite(extra.level)
        ? Math.max(0, Math.min(1, extra.level))
        : null;
    const ttsLevel =
      typeof extra.ttsLevel === "number" && Number.isFinite(extra.ttsLevel)
        ? Math.max(0, Math.min(1, extra.ttsLevel))
        : null;
    const parts = [];
    if (safeState) parts.push(`window.__mjOrb?.setState(${JSON.stringify(safeState)})`);
    if (level !== null) parts.push(`window.__mjOrb?.setLevel(${level})`);
    if (ttsLevel !== null) parts.push(`window.__mjOrb?.setTtsLevel(${ttsLevel})`);
    if (parts.length > 0) {
      orbWin.webContents.executeJavaScript(parts.join(";"), true).catch(() => {});
    }
  }
  let orbMoveTimer = null;
  let applyingOrbBounds = false;
  const getMappedDisplays = () => {
    const { screen } = require("electron");
    const primaryId = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map((d) => ({
      id: String(d.id),
      workArea: d.workArea,
      scaleFactor: d.scaleFactor || 1,
      primary: d.id === primaryId,
    }));
  };
  const resolveOrbBounds = (width = 600, height = 150) => {
    const { screen } = require("electron");
    const mapped = getMappedDisplays();
    const bp = getBarPos();
    if (typeof bp.resolveBounds === "function" && mapped.length > 0) {
      try {
        const res = bp.resolveBounds(mapped);
        if (res && Number.isFinite(res.x) && Number.isFinite(res.y)) {
          const area = screen.getPrimaryDisplay().workArea;
          const clampedX = Math.max(area.x, Math.min(Math.round(res.x), area.x + area.width - width));
          const clampedY = Math.max(area.y, Math.min(Math.round(res.y), area.y + area.height - height));
          return { x: clampedX, y: clampedY, width, height };
        }
      } catch {}
    }
    const area = screen.getPrimaryDisplay().workArea;
    return { x: Math.round(area.x + (area.width - width) / 2), y: area.y + 18, width, height };
  };
  const persistOrbPositionNow = (win, width = 600, height = 150) => {
    if (!win || win.isDestroyed() || applyingOrbBounds) return;
    const [mx, my] = win.getPosition();
    const mapped = getMappedDisplays();
    const bp = getBarPos();
    if (typeof bp.setUserPosition === "function") {
      bp.setUserPosition({ x: mx, y: my, width, height }, mapped, { force: true });
    }
  };
  function ensureOrbWin() {
    if (orbWin && !orbWin.isDestroyed()) return orbWin;
    const width = 600;
    const height = 150;
    const { x, y } = resolveOrbBounds(width, height);
    orbWin = new BrowserWindow({
      width,
      height,
      x,
      y,
      show: false,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      resizable: false,
      movable: !loadMainSettings().barLocked,
      skipTaskbar: true,
      hasShadow: false,
      backgroundColor: "#00000000",
      webPreferences: {
        preload: path.join(__dirname, "mj-preload.js"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    orbWin.removeMenu();
    orbWin.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    orbWin.webContents.on("will-navigate", (ev) => ev.preventDefault());
    orbWin.webContents.on("context-menu", () => {
      if (!orbWin || orbWin.isDestroyed()) return;
      const locked = Boolean(loadMainSettings().barLocked);
      const menu = Menu.buildFromTemplate([
        {
          label: locked ? "Unlock to move" : "Lock here",
          click: () => {
            const nextLocked = !locked;
            saveMainSettings({ barLocked: nextLocked });
            getBarPos().setLocked(nextLocked);
            if (orbWin && !orbWin.isDestroyed() && typeof orbWin.setMovable === "function") {
              orbWin.setMovable(!nextLocked);
            }
            if (nextLocked && orbWin && !orbWin.isDestroyed()) {
              persistOrbPositionNow(orbWin, width, height);
            }
          },
        },
        {
          label: "Reset position",
          click: () => {
            getBarPos().resetPosition(getMappedDisplays());
            if (orbWin && !orbWin.isDestroyed()) {
              const b = resolveOrbBounds(width, height);
              applyingOrbBounds = true;
              orbWin.setBounds(b);
              setTimeout(() => { applyingOrbBounds = false; }, 120);
            }
          },
        },
        { type: "separator" },
        {
          label: "Settings",
          click: () => {
            show();
            notify("open_settings", "settings");
          },
        },
      ]);
      menu.popup({ window: orbWin });
    });
    orbWin.on("moved", () => {
      if (applyingOrbBounds || !orbWin || orbWin.isDestroyed()) return;
      if (orbMoveTimer) clearTimeout(orbMoveTimer);
      orbMoveTimer = setTimeout(() => {
        orbMoveTimer = null;
        persistOrbPositionNow(orbWin, width, height);
      }, 120);
    });
    orbWin.on("hide", () => {
      if (orbMoveTimer) {
        clearTimeout(orbMoveTimer);
        orbMoveTimer = null;
        persistOrbPositionNow(orbWin, width, height);
      }
    });
    orbWin.once("closed", () => {
      if (orbMoveTimer) {
        clearTimeout(orbMoveTimer);
        orbMoveTimer = null;
      }
      orbWin = null;
    });
    orbWin.loadFile(path.join(__dirname, "ui", "orb.html"));
    return orbWin;
  }
  function toggleOrbWin() {
    if (orbWin && !orbWin.isDestroyed() && orbWin.isVisible()) {
      orbWin.hide();
      return false;
    }
    const win = ensureOrbWin();
    const b = resolveOrbBounds(600, 150);
    applyingOrbBounds = true;
    win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
    setTimeout(() => { applyingOrbBounds = false; }, 120);
    win.showInactive();
    return true;
  }
  function getVoiceBridge() {
    if (!voiceBridge) {
      const { createVoiceBridge } = require("./voice/bridge");
      const { createVoiceId, DEFAULT_VOICE_ID_THRESHOLD } = require("./voice/voice-id");
      const { isKillPhrase } = require("./voice/hinglish-norm");
      let voiceId = null;
      try {
        voiceId = createVoiceId({
          safeStorage,
          storagePath: path.join(app.getPath("userData"), "voiceprint.enc"),
          threshold: DEFAULT_VOICE_ID_THRESHOLD,
          isKillPhraseFn: isKillPhrase,
        });
      } catch {
        voiceId = null;
      }
      voiceBridge = createVoiceBridge({
        voiceId,
        emit: (evt, payload) => {
          const eventName = typeof evt === "string" ? evt : evt?.type || "update";
          if (!w.isDestroyed()) {
            w.webContents.send("MJ:event", {
              ...state(),
              kind: "voiceEvent",
              voiceEvent: eventName,
              payload: payload ?? null,
            });
          }
          if (eventName === "voice:state" && payload?.state) {
            relayOrbState(payload.state);
          } else if (eventName === "voice:level" && typeof payload?.rms === "number") {
            relayOrbState(null, { level: payload.rms });
          } else if (eventName === "voice:error") {
            relayOrbState("error");
          }
        },
        onStop: (reason) => {
          if (stoppingFromHalt) return;
          if (reason === "wake_disabled" || reason === "window_closed") return;
          halt();
        },
      });
    }
    return voiceBridge;
  }
  function getAgentBridge() {
    if (!agentBridge) {
      const { createAgentBridge, VALID_CHANNELS } = require("./agent/bridge");
      agentValidChannels = VALID_CHANNELS;
      agentBridge = createAgentBridge({
        userDataDir: app.getPath("userData"),
        privacyMode: "ask-before-cloud",
        safetyMode: "smooth",
        emit: (evt) => {
          if (!w.isDestroyed())
            w.webContents.send("MJ:event", {
              ...state(),
              kind: "agentEvent",
              agentEvent: evt,
            });
        },
      });
    }
    return agentBridge;
  }
  const isTrustedSender = (e) =>
    !w.isDestroyed() &&
    e.sender === w.webContents &&
    e.senderFrame === w.webContents.mainFrame;
  ipcMain.handle("MJ:voice", async (e, op, data) => {
    if (!isTrustedSender(e) || typeof op !== "string") return { ok: false, error: "forbidden" };
    const vb = getVoiceBridge();
    if (op === "listDevices") return vb.listDevices();
    if (op === "diagnose") return vb.diagnose(data?.deviceId ?? null);
    if (op === "testMic") return vb.testMic(data?.deviceId ?? null);
    if (op === "detectStt") return vb.detectStt({ refresh: data?.refresh === true });
    if (op === "sttWarmupStatus") {
      if (!global.__mjSttWarmup) {
        const { createSttWarmupManager, findCuda12Runtime, findLocalStt } = require("./voice/stt-engine");
        global.__mjSttWarmup = createSttWarmupManager({
          emit: (snap) => {
            if (!w.isDestroyed()) {
              w.webContents.send("MJ:event", {
                ...state(),
                kind: "voiceEvent",
                voiceEvent: "voice:stt-warmup",
                payload: snap,
              });
            }
          },
          warmupFn: async () => {
            const stt = findLocalStt();
            const cuda = findCuda12Runtime();
            const device = cuda.found ? "cuda" : "cpu";
            const model = cuda.found ? "small" : "tiny";
            return { ok: Boolean(stt?.found), model, device, cudaSource: cuda.source };
          },
        });
      }
      return { ok: true, ...global.__mjSttWarmup.getStatus() };
    }
    if (op === "sttWarmupStart") {
      if (!global.__mjSttWarmup) {
        const { createSttWarmupManager, findCuda12Runtime, findLocalStt } = require("./voice/stt-engine");
        global.__mjSttWarmup = createSttWarmupManager({
          emit: (snap) => {
            if (!w.isDestroyed()) {
              w.webContents.send("MJ:event", {
                ...state(),
                kind: "voiceEvent",
                voiceEvent: "voice:stt-warmup",
                payload: snap,
              });
            }
          },
          warmupFn: async () => {
            const stt = findLocalStt();
            const cuda = findCuda12Runtime();
            const device = cuda.found ? "cuda" : "cpu";
            const model = cuda.found ? "small" : "tiny";
            return { ok: Boolean(stt?.found), model, device, cudaSource: cuda.source };
          },
        });
      }
      setImmediate(() => {
        global.__mjSttWarmup.start().catch(() => {});
      });
      return { ok: true, ...global.__mjSttWarmup.getStatus() };
    }
    if (op === "gpuSpeechSupportInfo") {
      const { getGpuSpeechSupportInfo } = require("./voice/stt-engine");
      return { ok: true, ...getGpuSpeechSupportInfo() };
    }
    if (op === "installGpuSpeechSupport") {
      const { installGpuSpeechSupport } = require("./voice/stt-engine");
      return installGpuSpeechSupport({ confirmed: data?.confirmed === true });
    }
    if (op === "sttWorkerStatus") {
      return {
        ok: true,
        ...(global.__mjSttWorker
          ? global.__mjSttWorker.getStatus()
          : { ready: false, model: null, device: null, loadMs: null, restarts: 0, stderrTail: [], allowedLanguages: ["en", "hi"] }),
      };
    }
    if (op === "sttWorkerPing") {
      if (!global.__mjSttWorker) return { ok: false, error: "worker_not_started" };
      return global.__mjSttWorker.ping();
    }
    if (op === "speechSetupInfo") {
      const { findLocalStt, findCuda12Runtime } = require("./voice/stt-engine");
      const { getSpeechSetupInfo } = require("./voice/self-test");
      return {
        ok: true,
        ...getSpeechSetupInfo({ sttResult: findLocalStt(), cudaResult: findCuda12Runtime() }),
      };
    }
    if (op === "micSelfTestInfo") {
      const { diagnoseSilentMic } = require("./voice/self-test");
      return {
        ok: true,
        ...diagnoseSilentMic({
          rms: Number(data?.rms) || 0,
          peak: Number(data?.peak) || 0,
          deviceName: typeof data?.deviceName === "string" ? data.deviceName.slice(0, 120) : "unknown",
          permissionAllowed: data?.permissionAllowed !== false,
          elapsedSec: Number(data?.elapsedSec) || 10,
        }),
      };
    }
    if (op === "localBrainHealth") {
      const { buildLocalBrainHealth, DEFAULT_KEEP_ALIVE } = require("./agent/local-brain");
      let running = false;
      let psData = null;
      try {
        const resp = await fetch("http://127.0.0.1:11434/api/ps", {
          signal: AbortSignal.timeout(1500),
        });
        if (resp.ok) {
          running = true;
          psData = await resp.json();
        }
      } catch {
        running = false;
      }
      return {
        ok: true,
        ...buildLocalBrainHealth({
          running,
          psData,
          keepAlive: DEFAULT_KEEP_ALIVE,
          vramBudgetGb: Number(data?.vramBudgetGb) || 6,
        }),
      };
    }
    if (op === "calibrationStatus") {
      const repoRoot = path.resolve(__dirname, "..");
      const werDir = path.join(repoRoot, "benchmarks", "wer-clips");
      const ownerCmds = path.join(repoRoot, "benchmarks", "owner_commands.txt");
      let clipsFound = 0;
      try {
        if (fs.existsSync(werDir)) {
          clipsFound = fs.readdirSync(werDir).filter((f) => /\.wav$/i.test(f)).length;
        }
      } catch {
        clipsFound = 0;
      }
      const hasOwnerCmds = fs.existsSync(ownerCmds);
      return {
        ok: true,
        command: "npm run calibrate",
        clipsFound,
        clipsTarget: 30,
        ownerCommandsExists: hasOwnerCmds,
        realSpeechStatus: clipsFound >= 30 && hasOwnerCmds ? "READY_TO_SCORE" : "PENDING",
        note: "Real-speech WER and Voice ID FAR/FRR remain PENDING until owner recordings exist.",
      };
    }
    if (op === "startLoop") return vb.startLoop();
    if (op === "stopLoop") return vb.stopLoop(typeof data?.reason === "string" ? data.reason : "user_stop");
    if (op === "stopSpeaking") return vb.stopSpeaking("user_stop");
    if (op === "getDebugTrace") return { ok: true, entries: vb.getDebugTrace() };
    if (op === "clearDebugTrace") return { ok: true, ...vb.clearDebugTrace() };
    if (op === "setMode" && typeof data?.mode === "string") return vb.setMode(data.mode);
    if (op === "getMode") return { ok: true, ...vb.getMode() };
    if (op === "normalize" && typeof data?.text === "string" && data.text.length <= 5000)
      return vb.normalize(data.text);
    if (op === "addCustomVocab" && typeof data?.heard === "string" && typeof data?.expected === "string") {
      const vocabPath = path.join(app.getPath("userData"), "mj-custom-vocab.json");
      let list = [];
      try { list = JSON.parse(fs.readFileSync(vocabPath, "utf8")); } catch {}
      if (!Array.isArray(list)) list = [];
      const entry = {
        heard: data.heard.trim().slice(0, 120),
        expected: data.expected.trim().slice(0, 120),
        language: typeof data.language === "string" ? data.language.slice(0, 16) : "auto",
        addedAt: new Date().toISOString(),
      };
      if (entry.heard && entry.expected) {
        list.push(entry);
        if (list.length > 200) list = list.slice(-200);
        fs.writeFileSync(vocabPath, JSON.stringify(list, null, 2), "utf8");
      }
      return { ok: true, count: list.length, entry };
    }
    if (op === "getCustomVocab") {
      const vocabPath = path.join(app.getPath("userData"), "mj-custom-vocab.json");
      try {
        const list = JSON.parse(fs.readFileSync(vocabPath, "utf8"));
        return { ok: true, entries: Array.isArray(list) ? list : [] };
      } catch {
        return { ok: true, entries: [] };
      }
    }
    if (op === "voiceIdStatus") {
      const st = vb.getVoiceIdStatus();
      const { embedding: _e, vector: _v, ...safe } = st && typeof st === "object" ? st : {};
      return { ok: true, ...safe };
    }
    if (op === "voiceIdSetEnabled") {
      if (typeof data?.enabled !== "boolean") {
        return { ok: false, error: "invalid_enabled" };
      }
      return vb.setVoiceIdEnabled(data.enabled);
    }
    if (op === "voiceIdSetThreshold") {
      const v = data?.threshold;
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0.5 || v > 0.95) {
        return { ok: false, error: "invalid_threshold" };
      }
      return vb.setVoiceIdThreshold(v);
    }
    if (op === "voiceIdSetGuestMode") {
      if (typeof data?.enabled !== "boolean") {
        return { ok: false, error: "invalid_guest_mode" };
      }
      return vb.setVoiceIdGuestMode(data.enabled);
    }
    if (op === "voiceIdForget") {
      return vb.forgetVoiceId();
    }
    if (op === "voiceIdCancelDownload") {
      if (voiceIdDownloadAbort) {
        voiceIdDownloadAbort.abort();
        voiceIdDownloadAbort = null;
        return { ok: true, cancelled: true };
      }
      return { ok: true, cancelled: false };
    }
    if (op === "voiceIdDownloadModel") {
      const modelUrl = typeof data?.url === "string" ? data.url.trim() : "";
      const expectedSha256 =
        typeof data?.expectedSha256 === "string" ? data.expectedSha256.trim().toLowerCase() : "";
      if (expectedSha256 && !/^[0-9a-f]{64}$/.test(expectedSha256)) {
        return { ok: false, error: "invalid_sha256" };
      }
      if (!modelUrl) {
        return {
          ok: false,
          error: "model_url_required",
          message: "No verified ONNX model URL configured. Provide an HTTPS WeSpeaker ResNet34-LM ONNX URL (Apache-2.0) to download; Voice ID remains on acoustic-proxy-fallback (Off/Experimental).",
        };
      }
      let parsed;
      try {
        parsed = new URL(modelUrl);
      } catch {
        return { ok: false, error: "invalid_model_url" };
      }
      if (parsed.protocol !== "https:") {
        return { ok: false, error: "https_required" };
      }
      const targetPath = path.join(app.getPath("userData"), "models", "voice-id-wespeaker.onnx");
      const sendProgress = (payload) => {
        if (!w.isDestroyed()) {
          w.webContents.send("MJ:event", {
            ...state(),
            kind: "voiceEvent",
            voiceEvent: "voice:model-progress",
            payload,
          });
        }
      };
      if (voiceIdDownloadAbort) voiceIdDownloadAbort.abort();
      const ac = new AbortController();
      voiceIdDownloadAbort = ac;
      try {
        const { ensureVoiceIdModel } = require("./voice/voice-id");
        const crypto = require("node:crypto");
        sendProgress({ bytes: 0, total: 0, done: false });
        const dlRes = await ensureVoiceIdModel({
          targetPath,
          url: parsed.toString(),
          fetchFn: async (u) => {
            const resp = await fetch(u, { signal: ac.signal });
            return resp;
          },
        });
        if (expectedSha256 && dlRes?.modelPath && fs.existsSync(dlRes.modelPath)) {
          const actual = crypto.createHash("sha256").update(fs.readFileSync(dlRes.modelPath)).digest("hex");
          if (actual !== expectedSha256) {
            try { fs.unlinkSync(dlRes.modelPath); } catch {}
            sendProgress({ error: "sha256_mismatch", done: false });
            return { ok: false, error: "sha256_mismatch" };
          }
        }
        sendProgress({ bytes: dlRes.bytes || 0, total: dlRes.bytes || 0, done: true });
        return {
          ok: true,
          bytes: dlRes.bytes || 0,
          downloaded: Boolean(dlRes.downloaded),
          sha256Verified: Boolean(expectedSha256),
          license: "Apache-2.0 (WeSpeaker ResNet34-LM ONNX)",
        };
      } catch (err) {
        const cancelled = err?.name === "AbortError";
        sendProgress({ cancelled, error: cancelled ? null : String(err?.message || "download_failed") });
        return { ok: false, cancelled, error: cancelled ? "cancelled" : "download_failed" };
      } finally {
        if (voiceIdDownloadAbort === ac) voiceIdDownloadAbort = null;
      }
    }
    if (op === "voiceIdPrompts") {
      const { ENROLLMENT_PROMPTS } = require("./voice/voice-id");
      return { ok: true, prompts: ENROLLMENT_PROMPTS };
    }
    if (op === "voiceIdEnroll") {
      const samples = data?.samples;
      if (!Array.isArray(samples) || samples.length < 3 || samples.length > 10) {
        return { ok: false, error: "invalid_enrollment_samples" };
      }
      const MAX_SAMPLE_BYTES = 2 * 1024 * 1024;
      const MAX_SAMPLE_LEN = 16000 * 15;
      const normalizedSamples = [];
      for (const s of samples) {
        if (s instanceof Float32Array || s instanceof Int16Array || Buffer.isBuffer(s)) {
          if (s.byteLength === 0 || s.byteLength > MAX_SAMPLE_BYTES) {
            return { ok: false, error: "invalid_sample_size" };
          }
          normalizedSamples.push(s);
        } else if (Array.isArray(s) && s.length > 0 && s.length <= MAX_SAMPLE_LEN) {
          normalizedSamples.push(Float32Array.from(s));
        } else {
          return { ok: false, error: "invalid_sample_format" };
        }
      }
      const language = typeof data?.language === "string" ? data.language.slice(0, 16) : "en";
      const micDeviceId = typeof data?.micDeviceId === "string" ? data.micDeviceId.slice(0, 128) : null;
      const res = await vb.enrollVoiceId(normalizedSamples, { language, micDeviceId });
      const { embedding: _e, vector: _v, ...safe } = res && typeof res === "object" ? res : {};
      return safe;
    }
    if (op === "getState") return { ...vb.getState(), voicePath: activeVoicePath(), legacyPsVoice };
    return { ok: false, error: "unknown_voice_op" };
  });
  ipcMain.handle("MJ:agent", async (e, op, data) => {
    if (!isTrustedSender(e) || typeof op !== "string")
      return { ok: false, error: "forbidden_or_unknown_channel" };
    const ab = getAgentBridge();
    if (!agentValidChannels.has(op))
      return { ok: false, error: "forbidden_or_unknown_channel" };
    const check = ab.validateIpcPayload(op, data ?? {});
    if (!check.valid) return { ok: false, error: check.reason };
    const payload = data ?? {};
    const toActionObj = (p) => {
      if (p.action && typeof p.action === "object" && !Array.isArray(p.action)) {
        return p.action;
      }
      const { ctx: _ctx, ...rest } = p;
      return { ...rest, tool: p.tool || p.action };
    };
    if (op === "reviewAndRun") return ab.reviewAndRun(toActionObj(payload), payload.ctx);
    if (op === "runTool") return ab.runTool(payload.tool, payload.args, payload.ctx);
    if (op === "runPlan") return ab.runPlan(payload.steps, payload.ctx);
    if (op === "runPluginTool")
      return ab.runPluginTool(payload.plugin, payload.action, payload.args, payload.meta);
    if (op === "executeAction") return ab.executeAction(toActionObj(payload), payload.ctx);
    if (op === "buildScreenState") return ab.buildScreenState(payload);
    if (op === "findTarget") return ab.findTarget(payload.query, payload.state, payload.opts);
    if (op === "searchLocal") return ab.searchLocal(payload.query, payload.opts);
    if (op === "searchWeb") return ab.searchWeb(payload.query, payload.opts);
    if (op === "writerAction") return ab.writerAction(payload.op, payload.payload);
    if (op === "memoryOp") return ab.memoryOp(payload.op, payload.payload);
    if (op === "getUsageSummary") return ab.getUsageSummary();
    if (op === "getActionLog") return ab.getActionLog(payload.limit);
    if (op === "confirmAction") return ab.confirmAction(payload.token, payload.phrase);
    if (op === "cancelAction") return ab.cancelAction(payload.token);
    if (op === "dryRun") return ab.dryRun(payload.goal);
    if (op === "undoLast") return ab.undoLast();
    if (op === "setMode") return ab.setMode(payload.mode, "user");
    if (op === "setActMode") return ab.setActMode(payload.actMode);
    if (op === "getHealth") return ab.getHealth();
    if (op === "listTools") return ab.listTools();
    return { ok: false, error: "unsupported_channel" };
  });
  ipcMain.handle("MJ:cursor", async (e, op, data) => {
    if (!isTrustedSender(e) || typeof op !== "string") return { ok: false, error: "forbidden" };
    const ctrl = getCursorCtrl();
    if (op === "getStatus") {
      return { ok: true, enabled: cursorEnabled, ...ctrl.getSnapshot(), capturePolicy: ctrl.getCapturePolicy() };
    }
    if (op === "setEnabled") {
      if (typeof data?.enabled !== "boolean") return { ok: false, error: "invalid_enabled" };
      cursorEnabled = data.enabled;
      if (!cursorEnabled) ctrl.setState("idle", { visible: false });
      return { ok: true, enabled: cursorEnabled, ...ctrl.getSnapshot() };
    }
    if (op === "configure") {
      const patch = {};
      if (data?.speed !== undefined) {
        if (!VALID_CURSOR_SPEEDS.has(data.speed)) return { ok: false, error: "invalid_speed" };
        patch.speed = data.speed;
      }
      if (data?.size !== undefined) {
        if (!VALID_CURSOR_SIZES.has(data.size)) return { ok: false, error: "invalid_size" };
        patch.size = data.size;
      }
      if (data?.theme !== undefined) {
        if (data.theme !== "dark" && data.theme !== "light") return { ok: false, error: "invalid_theme" };
        patch.theme = data.theme;
      }
      if (data?.trail !== undefined) {
        if (typeof data.trail !== "boolean") return { ok: false, error: "invalid_trail" };
        patch.trail = data.trail;
      }
      if (data?.label !== undefined) {
        if (typeof data.label !== "boolean") return { ok: false, error: "invalid_label" };
        patch.label = data.label;
      }
      if (data?.highContrast !== undefined) {
        if (typeof data.highContrast !== "boolean") return { ok: false, error: "invalid_high_contrast" };
        patch.highContrast = data.highContrast;
      }
      if (data?.demoMode !== undefined) {
        if (typeof data.demoMode !== "boolean") return { ok: false, error: "invalid_demo_mode" };
        patch.demoMode = data.demoMode;
      }
      return { ok: true, ...ctrl.configure(patch) };
    }
    if (op === "setState") {
      const { CURSOR_STATES } = require("./controls/mj-cursor");
      if (!CURSOR_STATES.includes(data?.state)) return { ok: false, error: "invalid_cursor_state" };
      const text = typeof data?.text === "string" ? data.text.slice(0, 80) : undefined;
      return { ok: true, ...ctrl.setState(data.state, { text, visible: data?.visible }) };
    }
    if (op === "moveTo") {
      if (!Number.isFinite(Number(data?.x)) || !Number.isFinite(Number(data?.y))) {
        return { ok: false, error: "invalid_coords" };
      }
      if (cursorEnabled) ensureCursorWin();
      const { screen } = require("electron");
      const display = screen.getPrimaryDisplay();
      return {
        ok: true,
        ...ctrl.moveTo(
          { x: Number(data.x), y: Number(data.y), space: data.space === "physical" ? "physical" : "dip" },
          display,
          { text: typeof data.text === "string" ? data.text.slice(0, 80) : undefined, state: data.state },
        ),
      };
    }
    if (op === "test") {
      if (!cursorEnabled) return { ok: false, error: "cursor_disabled" };
      ensureCursorWin();
      const { screen } = require("electron");
      const d = screen.getPrimaryDisplay();
      const cx = d.bounds.x + Math.round(d.bounds.width * 0.5);
      const cy = d.bounds.y + Math.round(d.bounds.height * 0.45);
      const mv = ctrl.moveTo({ x: cx, y: cy }, d, { state: "clicking", text: "Test click" });
      return { ok: true, ...mv };
    }
    if (op === "handleHumanInput") {
      return { ok: true, ...ctrl.handleHumanInput(data || {}) };
    }
    if (op === "resume") return { ok: true, ...ctrl.resume() };
    if (op === "prepareForCapture") return { ok: true, ...ctrl.prepareForCapture() };
    if (op === "restoreAfterCapture") return { ok: true, ...ctrl.restoreAfterCapture() };
    return { ok: false, error: "unknown_cursor_op" };
  });
  ipcMain.handle("MJ:cloud", async (e, op, data) => {
    if (!isTrustedSender(e) || typeof op !== "string") return { ok: false, error: "forbidden" };
    const cb = getCloudBrain();
    if (op === "getStatus") {
      const keys = loadCloudKeysMap();
      const providers = cb.getProviders();
      const configured = {};
      for (const id of Object.keys(providers)) configured[id] = Boolean(keys[id]);
      return {
        ok: true,
        usage: cb.getUsage(),
        providers,
        configured,
        sentLogCount: cloudSentLog.length,
        recentSent: cloudSentLog.slice(0, 10),
      };
    }
    if (op === "setPrivacyMode") {
      if (!VALID_PRIVACY_MODES.has(data?.mode)) return { ok: false, error: "invalid_privacy_mode" };
      return { ok: true, privacyMode: cb.setPrivacyMode(data.mode) };
    }
    if (op === "setModels") {
      if (!VALID_CLOUD_PROVIDERS.has(data?.provider) || !Array.isArray(data?.models)) {
        return { ok: false, error: "invalid_models" };
      }
      const clean = data.models.filter((m) => typeof m === "string" && m.trim()).slice(0, 10);
      return { ok: cb.setModels(data.provider, clean), models: clean };
    }
    if (op === "setKey") {
      if (!VALID_CLOUD_PROVIDERS.has(data?.provider) || typeof data?.key !== "string" || !data.key.trim() || data.key.length > 500) {
        return { ok: false, error: "invalid_key" };
      }
      try {
        const map = loadCloudKeysMap();
        map[data.provider] = data.key.trim();
        saveCloudKeysMap(map);
        return { ok: true, provider: data.provider, configured: true };
      } catch (err) {
        return { ok: false, error: err?.message || "safestorage_unavailable" };
      }
    }
    if (op === "deleteKey") {
      if (!VALID_CLOUD_PROVIDERS.has(data?.provider)) return { ok: false, error: "invalid_provider" };
      try {
        const map = loadCloudKeysMap();
        delete map[data.provider];
        saveCloudKeysMap(map);
        return { ok: true, provider: data.provider, configured: false };
      } catch (err) {
        return { ok: false, error: err?.message || "delete_failed" };
      }
    }
    if (op === "advise") {
      const os = require("node:os");
      return { ok: true, ...cb.adviseLocalVsCloud({ ramGb: Math.round(os.totalmem() / 1024 ** 3), vramGb: Number(data?.vramGb || 6), task: String(data?.task || "general").slice(0, 40) }) };
    }
    if (op === "resetUsage") {
      cb.resetDailyUsage();
      return { ok: true, usage: cb.getUsage() };
    }
    if (op === "getSentLog") {
      return { ok: true, entries: cloudSentLog.slice(0, 50) };
    }
    if (op === "complete") {
      if (typeof data?.prompt !== "string" || !data.prompt.trim() || data.prompt.length > 8000) {
        return { ok: false, error: "invalid_prompt" };
      }
      const res = await cb.complete({
        prompt: data.prompt,
        system: typeof data.system === "string" ? data.system.slice(0, 2000) : "",
        allowCloudVision: data.allowCloudVision === true,
        hasScreenshot: data.hasScreenshot === true,
        hasAudio: data.hasAudio === true,
        approvedForCloud: data.approvedForCloud === true,
      });
      if (res && res.ok && res.provider !== "ollama" && res.provider !== "rules") {
        cloudSentLog.unshift({
          at: new Date().toISOString(),
          provider: res.provider,
          model: res.model,
          redactionCount: res.redactionCount || 0,
        });
        if (cloudSentLog.length > 100) cloudSentLog.pop();
        if (!w.isDestroyed()) {
          w.webContents.send("MJ:event", {
            ...state(),
            kind: "cloudSent",
            payload: { provider: res.provider, model: res.model, redactionCount: res.redactionCount || 0 },
          });
        }
      }
      return res;
    }
    return { ok: false, error: "unknown_cloud_op" };
  });
  ipcMain.handle("MJ:connectors", async (e, op, data) => {
    if (!isTrustedSender(e) || typeof op !== "string") return { ok: false, error: "forbidden" };
    const ch = getConnectors();
    if (op === "getStatus") return { ok: true, ...ch.getStatus() };
    if (op === "enableTelegram") {
      if (typeof data?.token !== "string" || !data.token.trim() || typeof data?.pairingCode !== "string" || !data.pairingCode.trim()) {
        return { ok: false, error: "invalid_telegram_config" };
      }
      return ch.enableTelegram({ token: data.token.trim(), pairingCode: data.pairingCode.trim() });
    }
    if (op === "enableGmail") {
      if (typeof data?.credential !== "string" || !data.credential.trim()) {
        return { ok: false, error: "invalid_gmail_config" };
      }
      return ch.enableGmail({ credential: data.credential.trim() });
    }
    if (op === "enableCalendar") {
      if (typeof data?.icalUrl !== "string" || !data.icalUrl.trim()) {
        return { ok: false, error: "invalid_calendar_url" };
      }
      try {
        return ch.enableCalendar({ icalUrl: data.icalUrl.trim() });
      } catch (err) {
        return { ok: false, error: err?.message || "https_required" };
      }
    }
    if (op === "disconnect") {
      if (!VALID_CONNECTOR_NAMES.has(data?.name)) return { ok: false, error: "invalid_connector" };
      return ch.disconnect(data.name);
    }
    if (op === "morningBrief") {
      const events = Array.isArray(data?.events) ? data.events.slice(0, 50) : [];
      return ch.morningBrief(events);
    }
    if (op === "draftOrSendGmail") {
      return ch.draftOrSendGmail({
        to: String(data?.to || "").slice(0, 200),
        subject: String(data?.subject || "").slice(0, 200),
        body: String(data?.body || "").slice(0, 5000),
      });
    }
    return { ok: false, error: "unknown_connector_op" };
  });
  let generation = 0,
    lab,
    openingPage = false,
    dictation,
    fade,
    speaker,
    speak = false;
  function speakReply(text) {
    if (!speak || listener || dictation || adapter.state().voice || !text)
      return;
    if (!legacyPsVoice) {
      Promise.resolve(getVoiceBridge().speak(String(text).slice(0, 450))).catch(() =>
        notify("error", "Speech unavailable"),
      );
      return;
    }
    if (speaker) speaker.kill();
    const { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH } =
      process.env;
    const p = (speaker = spawn(
      path.join(SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe"),
      ["-NoProfile", "-NonInteractive", "-File", script("speak.ps1")],
      {
        env: { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH },
        windowsHide: true,
        stdio: ["pipe", "ignore", "ignore"],
      },
    ));
    p.on("error", () => notify("error", "Speech unavailable"));
    p.on("exit", (code) => {
      if (speaker === p) {
        speaker = null;
        if (code) notify("error", "Windows speech could not play");
      }
    });
    p.stdin.on("error", () => {});
    p.stdin.end(String(text).slice(0, 450));
  }
  // Lazy-create pulse window on first chime/notification to save ~82 MB idle RAM.
  let pulse = null;
  let pulseIdleTimer = null;
  function schedulePulseDispose() {
    clearTimeout(pulseIdleTimer);
    pulseIdleTimer = setTimeout(() => {
      if (pulse && !pulse.isDestroyed() && !pulse.isVisible()) {
        pulse.destroy();
        pulse = null;
      }
    }, 30_000);
  }
  function ensurePulse() {
    clearTimeout(pulseIdleTimer);
    if (pulse && !pulse.isDestroyed()) return pulse;
    pulse = new BrowserWindow({
      width: 340,
      height: 84,
      show: false,
      frame: false,
      transparent: true,
      focusable: false,
      alwaysOnTop: true,
      resizable: false,
      movable: !loadMainSettings().barLocked,
      skipTaskbar: true,
      hasShadow: false,
      webPreferences: {
        preload: path.join(__dirname, "pulse-preload.js"),
        // The chime plays without a click, even while the card is hidden.
        autoplayPolicy: "no-user-gesture-required",
        backgroundThrottling: false,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    pulse.setIgnoreMouseEvents(true);
    pulse.setContentProtection(true);
    pulse.loadFile(path.join(__dirname, "pulse.html"));
    return pulse;
  }
  w.on("restore", () => {
    if (pulse && !pulse.isDestroyed()) pulse.hide();
  });
  let lastAutoWakeAt = 0;
  const notify = (kind, text = "") => {
    if (kind === "voice" || kind === "stop") disableWake();
    if (kind === "stop") wakeMode = null;
    if (kind === "voice") chime("on");
    if (kind === "mute" || kind === "unmute") chime(kind);
    if (kind === "ended") {
      chime("off");
      const now = Date.now();
      // Hands-free: only re-arm wake listening after a real session (never in a tight restart loop).
      if (wakeMode && !listener && !w.isDestroyed() && now - lastAutoWakeAt > 4000) {
        lastAutoWakeAt = now;
        const modeToRestore = wakeMode;
        setTimeout(() => {
          if (
            wakeMode === modeToRestore &&
            !listener &&
            !w.isDestroyed() &&
            !adapter.state().voice &&
            !adapter.state().active
          )
            enableWake(modeToRestore === "live");
        }, 1200);
      }
    }
    if (!w.isDestroyed())
      w.webContents.send("MJ:event", { kind, text, ...state() });
    if (kind === "voice") relayOrbState("listening");
    else if (kind === "wake") relayOrbState("wake");
    else if (kind === "review") relayOrbState("confirming");
    else if (kind === "done") relayOrbState("done");
    else if (kind === "error") relayOrbState("error");
    else if (kind === "stop" || kind === "ended") relayOrbState("idle");
    else if (kind === "step" || kind === "busy") relayOrbState("tool");
    if (w.isDestroyed()) return;
    if (kind === "stop") {
      if (pulse && !pulse.isDestroyed()) pulse.hide();
      return;
    }
    // On a Mac with a notch the island already shows this.
    if (
      !w.isFocused() &&
      !adapter.island?.() &&
      [
        "voice",
        "heard",
        "missed",
        "wake",
        "step",
        "busy",
        "done",
        "review",
        "notice",
        "reply",
        "paused",
      ].includes(kind)
    ) {
      const p = ensurePulse();
      if (!p || p.isDestroyed()) return;
      const a = require("electron").screen.getPrimaryDisplay().workArea;
      const [width, height] = p.getSize();
      p.setPosition(a.x + a.width - width - 8, a.y + a.height - height - 8);
      p.webContents.send("MJ:pulse", { kind, text });
      p.showInactive();
      clearTimeout(fade);
      // A question or a pause stays until the next event; news fades.
      const keep = ["review", "paused", "notice"].includes(kind);
      fade = setTimeout(
        () => {
          if (!pulse || pulse.isDestroyed()) return;
          pulse.webContents.send("MJ:pulse", null);
          fade = setTimeout(() => {
            if (pulse && !pulse.isDestroyed()) pulse.hide();
            schedulePulseDispose();
          }, 260);
        },
        keep ? 9000 : kind === "voice" || kind === "wake" ? 4200 : 3200,
      );
    }
  };
  function halt() {
    stoppingFromHalt = true;
    try {
      wakeMode = null;
      expires = 0;
      disableWake();
      generation++;
      if (speaker) {
        speaker.kill();
        speaker = null;
      }
      if (dictation) {
        dictation.kill();
        dictation = null;
      }
      if (lab) {
        lab.kill();
        lab = null;
      }
      adapter.stop();
      notify("stop", "Session stopped");
    } finally {
      stoppingFromHalt = false;
    }
  }
  function dictate(prefix = "") {
    const { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH } =
      process.env;
    const p = (dictation = spawn(
      path.join(SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe"),
      ["-NoProfile", "-NonInteractive", "-File", script("dictate.ps1")],
      {
        env: { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH },
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
      },
    ));
    adapter.dictating?.();
    notify("dictating", "Starting Windows speech • English US");
    const resumeToken = generation;
    async function end(text) {
      if (dictation !== p) return;
      dictation = null;
      p.kill();
      if (prefix) {
        if (text?.trim()) await web(prefix + text.trim().slice(0, 300));
        else notify("error", "I missed the search. Say YouTube search again.");
        if (
          !w.isDestroyed() &&
          !listener &&
          !adapter.state().active &&
          resumeToken === generation
        )
          enableWake(wakeMode === "live");
        return;
      }
      if (text) w.webContents.send("MJ:transcript", text.slice(0, 5000));
      notify(
        text ? "dictated" : "error",
        text
          ? "Voice draft ready • review and send"
          : "No speech detected. Check your Windows microphone.",
      );
    }
    require("node:readline")
      .createInterface({ input: p.stdout })
      .on("line", (s) => {
        if (dictation !== p) return;
        if (s === "READY" && prefix)
          notify("dictating", "What should I search for on YouTube?");
        else if (s === "READY")
          notify("dictating", "Listening locally • one English command");
        if (s.startsWith("TEXT ")) end(s.slice(5));
      });
    p.on("exit", () => end());
    p.on("error", () => end());
    setTimeout(() => end(), 20000).unref();
  }
  let dashboardLoaded = false;
  function ensureDashboardLoaded() {
    if (!dashboardLoaded && !w.isDestroyed()) {
      dashboardLoaded = true;
      w.loadFile(path.join(__dirname, "ui", "index.html"));
    }
  }
  function show() {
    if (!w.isDestroyed()) {
      ensureDashboardLoaded();
      w.restore();
      w.show();
      w.focus();
    }
  }
  function demo() {
    const env = {
      SystemRoot: process.env.SystemRoot,
      LOCALAPPDATA: process.env.LOCALAPPDATA,
      APPDATA: process.env.APPDATA,
      USERPROFILE: process.env.USERPROFILE,
      PATH: process.env.PATH,
      TEMP: process.env.TEMP,
    };
    const child = (lab = spawn(
      labPython,
      ["-B", path.join(__dirname, "lab.py")],
      { env, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] },
    ));
    notify("lab", "Offline lab • starting offline test");
    require("node:readline")
      .createInterface({ input: child.stdout })
      .on("line", (s) => {
        if (lab === child && s.length < 120) notify("lab", s);
      });
    child.on("error", () => {
      if (lab === child) {
        lab = null;
        notify("error", "Offline test environment unavailable");
      }
    });
    child.on("exit", (code) => {
      if (lab === child) {
        lab = null;
        notify(
          code ? "error" : "done",
          code ? "Offline test failed" : "Offline test completed",
        );
      }
    });
  }
  let lastSite,
    expires = 0;
  async function web(text, chained = false) {
    if (
      require("./task-plan").planRequest(text) ||
      require("./desktop-voice").desktopRequest(text)
    )
      return false;
    const dest = search(text, Date.now() < expires ? lastSite : undefined);
    if (!dest) return false;
    if (openingPage || adapter.state().active) {
      notify("error", "Finish the current task first.");
      return "blocked";
    }
    if (!chained) adapter.dropChain?.();
    if (dest === "query") {
      show();
      w.webContents.send(
        "MJ:transcript",
        /google/i.test(text) ? "Google par " : "YouTube par ",
      );
      notify(
        "error",
        "Enter your search after the site name, then press Send.",
      );
      return "blocked";
    }
    const id = generation;
    openingPage = true;
    adapter.webCommand?.();
    try {
      // The site is open already: use that tab instead of a new one.
      const reused = await adapter.reusePage?.(dest);
      if (id !== generation) return "blocked";
      const where = reused ? "the tab that was open" : await openPage(dest);
      if (id === generation) {
        adapter.opened?.(dest, where);
        lastSite = dest.startsWith("https://www.youtube.com/")
          ? "youtube"
          : "google";
        expires = Date.now() + 120000;
        notify("done", "Opened " + lastSite + " in " + where);
        return "opened";
      }
    } catch {
      if (id === generation)
        notify("error", "Browser action interrupted. Check the active window.");
    } finally {
      openingPage = false;
    }
    return "blocked";
  }
  ipcMain.handle("MJ:action", async (e, op, data) => {
    if (
      w.isDestroyed() ||
      e.sender !== w.webContents ||
      e.senderFrame !== w.webContents.mainFrame
    )
      return;
    if (op === "state") return state();
    if (
      [
        "chooseFile",
        "showFile",
        "forgetFile",
        "routine",
        "spaceShortcuts",
        "smartMouse",
        "rememberChats",
        "forgetMemory",
        "shareDesktop",
        "chatAudio",
        "show",
        "startAtLogin",
        "reviewMode",
        "language",
        "pointerMode",
        "slow",
      ].includes(op)
    ) {
      if (!w.isFocused() || adapter.state().active || occupied())
        return "Stop the current task first.";
      await adapter.taskSetting(op, data, w);
      return state();
    }
    if (["shortcutPanel", "accessFix"].includes(op)) {
      if (!w.isFocused()) return;
      await adapter.taskSetting(op, data, w);
      return state();
    }
    if (
      [
        "ollamaStatus",
        "ollamaTest",
        "ollamaSaveHost",
        "ollamaPull",
        "ollamaCancelPull",
        "privacyMode",
        "ollamaOpenInstall",
      ].includes(op)
    ) {
      if (adapter.ollama) return await adapter.ollama(op, data, (evt) => {
        if (!w.isDestroyed()) w.webContents.send("MJ:event", { ...state(), kind: "ollamaProgress", ollamaProgress: evt });
      });
      return null;
    }
    if (op === "analytics" && typeof data === "boolean" && w.isFocused()) {
      await adapter.setAnalytics(data);
      return state();
    }
    if (op === "scan" || op === "install" || op === "daily") {
      if (op === "daily" && typeof data === "boolean") adapter.daily(data);
      if (op === "scan") await adapter.scan();
      if (op === "install" && typeof data === "string")
        await adapter.install(data);
      return state();
    }
    if (op === "theme" && themes.includes(data)) {
      nativeTheme.themeSource = data;
      fs.writeFileSync(themePath, data);
      return state();
    }
    if (op === "legacyPsVoice") {
      legacyPsVoice = data === true;
      fs.writeFileSync(voiceEnginePath, activeVoicePath(), "utf8");
      console.log(`[MJ voice] switched active path: ${activeVoicePath()}`);
      return state();
    }
    if (op === "sound") {
      sound = data === true;
      fs.writeFileSync(soundPath, sound ? "on" : "off");
      if (sound) {
        chimed = 0;
        chime("on");
      }
      return state();
    }
    if (op === "liveReplies" && typeof data === "boolean" && w.isFocused()) {
      adapter.liveReplies(data);
      return state();
    }
    if (op === "speak") {
      speak = data === true;
      if (!speak && speaker) {
        speaker.kill();
        speaker = null;
      }
      notify(
        "note",
        speak ? "Spoken replies enabled for text tasks" : "Replies muted",
      );
      return;
    }
    if (
      op === "stop" ||
      (op === "send" &&
        typeof data === "string" &&
        /^(stop|ruko|रुको)$/i.test(data.trim()))
    )
      return halt();
    if (op === "quit") return app.quit();
    if (
      op === "send" &&
      typeof data === "string" &&
      data.length <= 5000 &&
      adapter.queueFollowUp(data)
    )
      return;
    if (openingPage || lab || dictation || pending || adapter.state().active)
      return "Stop the current task first.";
    if (op === "bar") {
      toggleOrbWin();
      return state();
    }
    if (op === "wake") {
      if (listener) {
        halt();
        return;
      }
      const cloud = data === "live";
      if (cloud && !adapter.state().direct)
        return "Connect a direct voice provider first.";
      if (speaker) {
        speaker.kill();
        speaker = null;
      }
      enableWake(cloud);
      return;
    }
    if (listener) {
      disableWake();
      notify("sync", "Wake listening paused");
    }
    if (op === "voice-settings") {
      await adapter.panel("voice");
      return;
    }
    if (op === "dictate" || op === "voice") {
      if (speaker) {
        speaker.kill();
        speaker = null;
      }
      if (op === "dictate" || !adapter.state().direct) {
        dictate();
        return;
      }
    }
    if (op === "demo") {
      demo();
      return;
    }
    if (!["voice", "ai", "main", "ask", "send", "key", "server"].includes(op))
      return;
    const id = ++generation;
    const text = op === "send" && typeof data === "string" ? data.trim() : "";
    if (op === "send" && (!text || text.length > 5000))
      return "Use a command up to 5,000 characters.";
    if (op === "send" && (await web(text))) return;
    if (op === "send") {
      const fpRoute = getVoiceBridge().routeWithFastPath(text);
      if (fpRoute.route === "safety_gate") {
        const actionLabel = fpRoute.fastPath?.action || "sensitive action";
        notify("review", `Blocked irreversible action (${actionLabel}) — confirmation required.`);
        return { ok: false, route: "safety_gate", requiresConfirm: true, action: actionLabel, ms: fpRoute.ms };
      }
    }
    if (["main", "ai", "ask", "key", "server"].includes(op)) {
      await adapter.panel(op);
      return;
    }
    notify("route", op === "voice" ? "Voice requested" : "Command submitted");
    // Keep foreground permission until Windows has activated the chosen app.
    // Minimizing first can hand the keyboard to an unrelated window.
    if (op === "send" && adapter.directOpen(text)) {
      await adapter.dispatch(op, text);
      return;
    }
    if (op === "voice") {
      // Do not minimize the dashboard when starting live voice — keep UI & mic visible.
      if (id === generation && !w.isDestroyed()) await adapter.dispatch(op, text);
      return;
    }
    w.minimize();
    await new Promise((r) => setTimeout(r, 360));
    if (id === generation && !w.isDestroyed()) await adapter.dispatch(op, text);
  });
  ipcMain.handle("MJ:security", async (e, op, data) => {
    if (!isTrustedSender(e) || typeof op !== "string")
      return { ok: false, error: "forbidden_or_unknown_channel" };
    if (!pythonSecurityBridge) {
      pythonSecurityBridge = createPythonSecurityBridge();
    }
    const payload = data && typeof data === "object" ? data : {};
    if (op === "validateLoopback") {
      return pythonSecurityBridge.validateLoopbackUrl(payload.url);
    }
    if (op === "setGlassMaterial") {
      const mode = payload.mode === "full" || payload.mode === "reduced" ? payload.mode : "off";
      let material = "none";
      if (!w.isDestroyed() && typeof w.setBackgroundMaterial === "function" && process.platform === "win32") {
        try {
          material = mode === "full" ? "acrylic" : "none";
          w.setBackgroundMaterial(material);
        } catch {
          material = "fallback-css";
        }
      } else if (mode !== "off") {
        material = "fallback-css";
      }
      return { ok: true, mode, material };
    }
    if (op === "checkAction") {
      const res = await pythonSecurityBridge.evaluatePermissionGate(payload);
      if (res.state === "AWAITING_CONFIRMATION") {
        notify("confirmation", JSON.stringify({
          token: res.token,
          accent: res.accent,
          title: res.title,
          summary: res.summary,
          tool: res.tool,
          tier: res.tier,
        }));
      }
      return res;
    }
    if (op === "confirmAction") {
      const res = pythonSecurityBridge.confirmPendingAction(payload.token, payload.confirmed);
      if (!res.ok) notify("confirmation_cancelled", res.error || "cancelled");
      return res;
    }
    if (op === "cancelAction") {
      return pythonSecurityBridge.cancelPendingAction(payload.token);
    }
    if (op === "killSwitch") {
      const res = pythonSecurityBridge.triggerKillSwitch();
      if (voiceBridge) voiceBridge.stopLoop("kill_switch");
      notify("kill_switch", "All pending actions and subprocesses aborted.");
      return res;
    }
    if (op === "wakeStatus") {
      return { ok: true, ...getWakeStage().getMetrics(), paused: getWakeStage().isPaused() };
    }
    if (op === "wakePause") {
      const ms = Number.isFinite(payload.durationMs) ? payload.durationMs : 15 * 60 * 1000;
      getWakeStage().pause(ms);
      return { ok: true, paused: true, durationMs: ms };
    }
    if (op === "wakeResume") {
      getWakeStage().resume();
      return { ok: true, paused: false };
    }
    if (op === "wakeSetSensitivity") {
      getWakeStage().setSensitivity(payload.sensitivity || "normal");
      return { ok: true, sensitivity: payload.sensitivity || "normal" };
    }
    if (op === "wakeCheckText") {
      return { ok: true, result: getWakeStage().checkTranscript(String(payload.text || ""), payload.context || {}) };
    }
    if (op === "barGetPosition") {
      return { ok: true, position: getBarPos().getSavedState() };
    }
    if (op === "barSetPosition") {
      const mapped = getMappedDisplays();
      const bounds = {
        x: Number(payload.x),
        y: Number(payload.y),
        width: Number(payload.size?.width) || 600,
        height: Number(payload.size?.height) || 150,
      };
      const res = getBarPos().setUserPosition(bounds, mapped, { force: Boolean(payload.force) });
      if (res && res.updated && orbWin && !orbWin.isDestroyed()) {
        const b = resolveOrbBounds(bounds.width, bounds.height);
        applyingOrbBounds = true;
        orbWin.setBounds(b);
        setTimeout(() => { applyingOrbBounds = false; }, 120);
      }
      return res;
    }
    if (op === "barSetLocked") {
      const locked = Boolean(payload.locked);
      saveMainSettings({ barLocked: locked });
      if (orbWin && !orbWin.isDestroyed() && typeof orbWin.setMovable === "function") {
        orbWin.setMovable(!locked);
      }
      return { ok: true, locked: getBarPos().setLocked(locked) };
    }
    if (op === "barResetPosition") {
      const mapped = getMappedDisplays();
      const pos = getBarPos().resetPosition(mapped);
      if (orbWin && !orbWin.isDestroyed()) {
        const b = resolveOrbBounds(600, 150);
        applyingOrbBounds = true;
        orbWin.setBounds(b);
        setTimeout(() => { applyingOrbBounds = false; }, 120);
      }
      return { ok: true, position: pos };
    }
    if (op === "bgGetState") {
      return { ok: true, settings: getBgManager().getSettings(), trayMenu: getBgManager().buildTrayMenu() };
    }
    if (op === "bgSetSettings") {
      const saved = saveMainSettings(payload);
      if (typeof payload.startAtLogin === "boolean") {
        applyLoginItem(payload.startAtLogin);
      }
      return { ok: true, settings: getBgManager().updateSettings(saved) };
    }
    if (op === "startupGetStatus") {
      const disabledByWindows = await checkStartupDisabledByWindows();
      const loginItem =
        typeof app.getLoginItemSettings === "function"
          ? app.getLoginItemSettings({ path: process.execPath, args: LOGIN_ARGS })
          : { openAtLogin: false };
      return { ok: true, enabled: Boolean(loadMainSettings().startAtLogin), disabledByWindows, loginItem };
    }
    if (op === "settingsGet") {
      return { ok: true, settings: loadMainSettings() };
    }
    if (op === "settingsSet") {
      return { ok: true, settings: saveMainSettings(payload) };
    }
    if (op === "settingsReset") {
      return { ok: true, settings: saveMainSettings(DEFAULT_MAIN_SETTINGS) };
    }
    return { ok: false, error: "unknown_security_op" };
  });
  ipcMain.handle("MJ:winMinimize", (e) => {
    if (w.isDestroyed() || e.sender !== w.webContents || e.senderFrame !== w.webContents.mainFrame) return false;
    w.minimize();
    return true;
  });
  ipcMain.handle("MJ:winMaximize", (e) => {
    if (w.isDestroyed() || e.sender !== w.webContents || e.senderFrame !== w.webContents.mainFrame) return false;
    if (w.isMaximized()) w.unmaximize();
    else w.maximize();
    return w.isMaximized();
  });
  ipcMain.handle("MJ:winClose", (e) => {
    if (w.isDestroyed() || e.sender !== w.webContents || e.senderFrame !== w.webContents.mainFrame) return false;
    w.close();
    return true;
  });
  ipcMain.handle("MJ:winIsMaximized", (e) => {
    if (w.isDestroyed() || e.sender !== w.webContents || e.senderFrame !== w.webContents.mainFrame) return false;
    return w.isMaximized();
  });
  w.once("closed", () => {
    disableWake();
    clearTimeout(pulseIdleTimer);
    if (pulse && !pulse.isDestroyed()) pulse.destroy();
    if (orbWin && !orbWin.isDestroyed()) orbWin.destroy();
    if (cursorWin && !cursorWin.isDestroyed()) cursorWin.destroy();
    if (voiceBridge) voiceBridge.stopLoop("window_closed");
    ipcMain.removeHandler("MJ:voice");
    ipcMain.removeHandler("MJ:agent");
    ipcMain.removeHandler("MJ:cursor");
    ipcMain.removeHandler("MJ:cloud");
    ipcMain.removeHandler("MJ:connectors");
    ipcMain.removeHandler("MJ:security");
    ipcMain.removeHandler("MJ:winMinimize");
    ipcMain.removeHandler("MJ:winMaximize");
    ipcMain.removeHandler("MJ:winClose");
    ipcMain.removeHandler("MJ:winIsMaximized");
    if (speaker) speaker.kill();
    if (dictation) dictation.kill();
    if (lab) lab.kill();
    clearTimeout(fade);
    app.quit();
  });
  const isHiddenLaunch = process.argv.includes("--hidden") || Boolean(adapter.hidden);
  function showFloatingBarOnHidden() {
    // On Windows sign-in / --hidden launch, keep the full dashboard unloaded (no dashboard
    // renderer process) and show ONLY the floating orb/bar at the user's saved position.
    if (!w.isDestroyed()) w.hide();
    try {
      const floating = ensureOrbWin();
      const b = resolveOrbBounds(600, 150);
      applyingOrbBounds = true;
      floating.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
      setTimeout(() => { applyingOrbBounds = false; }, 120);
      floating.showInactive();
    } catch {}
  }
  if (!isHiddenLaunch) {
    w.once("ready-to-show", () => {
      show();
      if (loadMainSettings().listenMode === "wake") {
        setTimeout(() => {
          if (!w.isDestroyed() && wakeState === "off") {
            try { enableWake(false); } catch {}
          }
        }, 1200);
      }
      notify("ready", "Windows controller ready");
    });
    ensureDashboardLoaded();
  } else {
    showFloatingBarOnHidden();
    if (loadMainSettings().listenMode === "wake") {
      setTimeout(() => {
        if (!w.isDestroyed() && wakeState === "off") {
          try { enableWake(false); } catch {}
        }
      }, 1200);
    }
  }
  const occupied = () =>
    !!(openingPage || lab || dictation || pending || speaker);
  return {
    notify,
    show,
    speakReply,
    web,
    window: w,
    occupied,
    acknowledge: () => chime("complete"),
  };
}
module.exports = {
  start,
  translateCommand,
  search,
  splitCommand,
  followUp,
  chrome,
};
