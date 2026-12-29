"use strict";

/**
 * Background Mode & Tray Lifecycle Manager (Step 3).
 *
 * Pure state machine with injectable window, mic, and worker hooks so it can be
 * tested headlessly and wired cleanly into Electron's main process without any
 * admin/elevation requirement.
 */

const DEFAULT_BACKGROUND_SETTINGS = Object.freeze({
  startAtLogin: false,
  keepInTrayOnClose: true,
  hiddenStartDelayMs: 25000,
  idleDestroyWindowMs: 300000,
});

const LOGIN_ITEM_ARGS = Object.freeze(["--hidden", "--delayed"]);
const MAX_CRASH_BACKOFF_MS = 60000;
const BASE_CRASH_BACKOFF_MS = 1000;

function normalizeSettings(raw = {}) {
  const hiddenDelay = Number(raw.hiddenStartDelayMs);
  const idleDestroy = Number(raw.idleDestroyWindowMs);
  return {
    startAtLogin: typeof raw.startAtLogin === "boolean" ? raw.startAtLogin : DEFAULT_BACKGROUND_SETTINGS.startAtLogin,
    keepInTrayOnClose: typeof raw.keepInTrayOnClose === "boolean" ? raw.keepInTrayOnClose : DEFAULT_BACKGROUND_SETTINGS.keepInTrayOnClose,
    hiddenStartDelayMs: Number.isFinite(hiddenDelay) && hiddenDelay >= 0 ? hiddenDelay : DEFAULT_BACKGROUND_SETTINGS.hiddenStartDelayMs,
    idleDestroyWindowMs: Number.isFinite(idleDestroy) && idleDestroy >= 0 ? idleDestroy : DEFAULT_BACKGROUND_SETTINGS.idleDestroyWindowMs,
  };
}

function getLoginItemOptions(settings) {
  const s = normalizeSettings(settings);
  return {
    openAtLogin: s.startAtLogin,
    args: s.startAtLogin ? [...LOGIN_ITEM_ARGS] : [],
    requiresElevation: false,
  };
}

function createBackgroundManager(options = {}) {
  const nowFn = typeof options.now === "function" ? options.now : () => Date.now();
  const createWindowFn = typeof options.createWindow === "function" ? options.createWindow : () => ({ destroyed: false });
  const destroyWindowFn = typeof options.destroyWindow === "function" ? options.destroyWindow : () => {};
  const destroyBarFn = typeof options.destroyBar === "function" ? options.destroyBar : () => {};
  const releaseMicFn = typeof options.releaseMic === "function" ? options.releaseMic : () => {};
  const reopenMicFn = typeof options.reopenMic === "function" ? options.reopenMic : () => {};
  const destroyHelpersFn = typeof options.destroyHelpers === "function" ? options.destroyHelpers : () => {};
  const restartWorkerFn = typeof options.restartWorker === "function" ? options.restartWorker : () => {};
  const applyLoginItemFn = typeof options.applyLoginItem === "function" ? options.applyLoginItem : () => {};
  const maxCrashRestarts = Math.max(0, Number.isFinite(Number(options.maxCrashRestarts)) ? Number(options.maxCrashRestarts) : 4);

  let settings = normalizeSettings(options.settings);
  let mainWindowOpen = false;
  let barWindowOpen = false;
  let lastActivityAt = nowFn();
  let listeningPaused = false;
  let micMuted = false;
  let suspended = false;
  let quitting = false;
  let crashCount = 0;
  let micReopenScheduled = false;
  let micReopenDelayMs = 0;
  let lastBackoffMs = 0;

  function markActivity() {
    lastActivityAt = nowFn();
  }

  function createOnDemand(opts = {}) {
    if (quitting) return { created: false, reason: "quitting", mainWindowOpen };
    markActivity();
    if (!mainWindowOpen) {
      createWindowFn(opts);
      mainWindowOpen = true;
      return { created: true, mainWindowOpen: true };
    }
    return { created: false, reason: "already_open", mainWindowOpen: true };
  }

  function openBarOnDemand() {
    if (quitting) return { opened: false, barWindowOpen };
    markActivity();
    barWindowOpen = true;
    return { opened: true, barWindowOpen: true };
  }

  function onWindowClose() {
    if (settings.keepInTrayOnClose && !quitting) {
      if (mainWindowOpen) {
        destroyWindowFn();
        mainWindowOpen = false;
      }
      if (barWindowOpen) {
        destroyBarFn();
        barWindowOpen = false;
      }
      return {
        action: "destroyed_to_tray",
        renderersResident: (mainWindowOpen ? 1 : 0) + (barWindowOpen ? 1 : 0),
        mainWindowOpen,
        barWindowOpen,
      };
    }
    return quit();
  }

  function onIdleTick(currentTime) {
    const now = Number.isFinite(Number(currentTime)) ? Number(currentTime) : nowFn();
    const idleMs = Math.max(0, now - lastActivityAt);
    if (idleMs < settings.idleDestroyWindowMs) {
      return {
        destroyed: false,
        idleMs,
        remainingMs: settings.idleDestroyWindowMs - idleMs,
        renderersResident: (mainWindowOpen ? 1 : 0) + (barWindowOpen ? 1 : 0),
      };
    }

    let didDestroy = false;
    if (mainWindowOpen) {
      destroyWindowFn();
      mainWindowOpen = false;
      didDestroy = true;
    }
    if (barWindowOpen) {
      destroyBarFn();
      barWindowOpen = false;
      didDestroy = true;
    }
    return {
      destroyed: didDestroy,
      idleMs,
      remainingMs: 0,
      renderersResident: 0,
    };
  }

  function onSuspend() {
    suspended = true;
    micReopenScheduled = false;
    releaseMicFn();
    return { suspended: true, micReleased: true };
  }

  function onResume() {
    suspended = false;
    if (!quitting && !micMuted && !listeningPaused) {
      micReopenScheduled = true;
      micReopenDelayMs = 1500;
      reopenMicFn({ delayMs: micReopenDelayMs });
      return { suspended: false, micReopenScheduled: true, delayMs: micReopenDelayMs };
    }
    return { suspended: false, micReopenScheduled: false, delayMs: 0 };
  }

  function onWorkerCrash(workerName = "stt") {
    if (quitting) return { restarted: false, reason: "quitting", crashCount };
    crashCount += 1;
    if (crashCount > maxCrashRestarts) {
      return {
        restarted: false,
        reason: "backoff_limit_reached",
        worker: workerName,
        crashCount,
        backoffMs: lastBackoffMs,
      };
    }
    lastBackoffMs = Math.min(MAX_CRASH_BACKOFF_MS, BASE_CRASH_BACKOFF_MS * Math.pow(2, crashCount - 1));
    restartWorkerFn({ worker: workerName, attempt: crashCount, backoffMs: lastBackoffMs });
    return {
      restarted: true,
      worker: workerName,
      crashCount,
      backoffMs: lastBackoffMs,
    };
  }

  function resetCrashCount() {
    crashCount = 0;
    lastBackoffMs = 0;
  }

  function updateSettings(patch = {}) {
    const next = normalizeSettings({ ...settings, ...patch });
    const loginChanged = next.startAtLogin !== settings.startAtLogin;
    settings = next;
    if (loginChanged) {
      applyLoginItemFn(getLoginItemOptions(settings));
    }
    return { ...settings };
  }

  function togglePauseListening(force) {
    listeningPaused = typeof force === "boolean" ? force : !listeningPaused;
    if (listeningPaused) releaseMicFn();
    return listeningPaused;
  }

  function toggleMuteMic(force) {
    micMuted = typeof force === "boolean" ? force : !micMuted;
    if (micMuted) releaseMicFn();
    return micMuted;
  }

  function quit() {
    quitting = true;
    micReopenScheduled = false;
    releaseMicFn();
    if (mainWindowOpen) {
      destroyWindowFn();
      mainWindowOpen = false;
    }
    if (barWindowOpen) {
      destroyBarFn();
      barWindowOpen = false;
    }
    destroyHelpersFn();
    return {
      action: "quit",
      quitting: true,
      micReleased: true,
      helpersDestroyed: true,
      renderersResident: 0,
    };
  }

  function getTrayMenu() {
    return [
      { id: "open", label: "Open MJ", type: "normal", action: () => createOnDemand() },
      { id: "pause", label: listeningPaused ? "Resume listening" : "Pause listening", type: "checkbox", checked: listeningPaused, action: () => togglePauseListening() },
      { id: "mute", label: micMuted ? "Unmute microphone" : "Mute microphone", type: "checkbox", checked: micMuted, action: () => toggleMuteMic() },
      { id: "login", label: "Start with Windows", type: "checkbox", checked: settings.startAtLogin, action: () => updateSettings({ startAtLogin: !settings.startAtLogin }) },
      { id: "quit", label: "Quit", type: "normal", action: () => quit() },
    ];
  }

  function getState() {
    return {
      settings: { ...settings },
      loginItem: getLoginItemOptions(settings),
      mainWindowOpen,
      barWindowOpen,
      renderersResident: (mainWindowOpen ? 1 : 0) + (barWindowOpen ? 1 : 0),
      listeningPaused,
      micMuted,
      suspended,
      quitting,
      crashCount,
      lastBackoffMs,
      micReopenScheduled,
      micReopenDelayMs,
      lastActivityAt,
    };
  }

  return {
    createOnDemand,
    openBarOnDemand,
    onWindowClose,
    onIdleTick,
    onSuspend,
    onResume,
    onWorkerCrash,
    resetCrashCount,
    updateSettings,
    togglePauseListening,
    toggleMuteMic,
    markActivity,
    getTrayMenu,
    getLoginItemOptions: () => getLoginItemOptions(settings),
    getState,
    quit,
  };
}

module.exports = {
  DEFAULT_BACKGROUND_SETTINGS,
  LOGIN_ITEM_ARGS,
  getLoginItemOptions,
  createBackgroundManager,
};
