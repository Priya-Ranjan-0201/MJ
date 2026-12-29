"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const {
  DEFAULT_BACKGROUND_SETTINGS,
  LOGIN_ITEM_ARGS,
  getLoginItemOptions,
  createBackgroundManager,
} = require(path.join(__dirname, "..", "app", "background", "manager.js"));

test("defaults and per-user login item options require zero elevation", () => {
  assert.deepEqual(DEFAULT_BACKGROUND_SETTINGS, {
    startAtLogin: false,
    keepInTrayOnClose: true,
    hiddenStartDelayMs: 25000,
    idleDestroyWindowMs: 300000,
  });

  const off = getLoginItemOptions({ startAtLogin: false });
  assert.equal(off.openAtLogin, false);
  assert.deepEqual(off.args, []);
  assert.equal(off.requiresElevation, false);

  const on = getLoginItemOptions({ startAtLogin: true });
  assert.equal(on.openAtLogin, true);
  assert.deepEqual(on.args, [...LOGIN_ITEM_ARGS]);
  assert.equal(on.requiresElevation, false);
});

test("window close destroys renderer when keepInTrayOnClose is true so 0 renderers stay resident", () => {
  let created = 0;
  let destroyed = 0;
  let barDestroyed = 0;
  const mgr = createBackgroundManager({
    createWindow: () => { created++; },
    destroyWindow: () => { destroyed++; },
    destroyBar: () => { barDestroyed++; },
  });

  assert.equal(mgr.getState().renderersResident, 0);
  assert.equal(mgr.createOnDemand().created, true);
  assert.equal(created, 1);
  assert.equal(mgr.createOnDemand().created, false);
  mgr.openBarOnDemand();
  assert.equal(mgr.getState().renderersResident, 2);

  const closed = mgr.onWindowClose();
  assert.equal(closed.action, "destroyed_to_tray");
  assert.equal(closed.renderersResident, 0);
  assert.equal(destroyed, 1);
  assert.equal(barDestroyed, 1);
  assert.equal(mgr.getState().quitting, false);
});

test("onIdleTick destroys idle windows after configurable timeout", () => {
  let now = 1000;
  let destroyed = 0;
  const mgr = createBackgroundManager({
    now: () => now,
    settings: { idleDestroyWindowMs: 60000 },
    destroyWindow: () => { destroyed++; },
    destroyBar: () => { destroyed++; },
  });

  mgr.createOnDemand();
  mgr.openBarOnDemand();
  now += 59999;
  assert.equal(mgr.onIdleTick().destroyed, false);
  assert.equal(mgr.getState().renderersResident, 2);

  now += 1;
  const tick = mgr.onIdleTick();
  assert.equal(tick.destroyed, true);
  assert.equal(tick.renderersResident, 0);
  assert.equal(destroyed, 2);
});

test("tray menu descriptors match contract and quit releases mic and destroys helpers", () => {
  let micReleased = 0;
  let helpersDestroyed = 0;
  let appliedLogin = null;
  const mgr = createBackgroundManager({
    releaseMic: () => { micReleased++; },
    destroyHelpers: () => { helpersDestroyed++; },
    applyLoginItem: (opts) => { appliedLogin = opts; },
  });

  mgr.createOnDemand();
  const menu = mgr.getTrayMenu();
  assert.deepEqual(
    menu.map((item) => item.label),
    ["Open MJ", "Pause listening", "Mute microphone", "Start with Windows", "Quit"],
  );

  menu.find((i) => i.id === "login").action();
  assert.equal(appliedLogin.openAtLogin, true);
  assert.deepEqual(appliedLogin.args, ["--hidden", "--delayed"]);

  menu.find((i) => i.id === "quit").action();
  assert.equal(mgr.getState().quitting, true);
  assert.equal(mgr.getState().renderersResident, 0);
  assert.ok(micReleased >= 1);
  assert.equal(helpersDestroyed, 1);
});

test("sleep/resume schedules mic reopen and crash watchdog enforces bounded exponential backoff", () => {
  let released = 0;
  let reopened = 0;
  const restarts = [];
  const mgr = createBackgroundManager({
    releaseMic: () => { released++; },
    reopenMic: () => { reopened++; },
    restartWorker: (info) => restarts.push(info),
    maxCrashRestarts: 3,
  });

  assert.equal(mgr.onSuspend().micReleased, true);
  assert.equal(released, 1);
  const res = mgr.onResume();
  assert.equal(res.micReopenScheduled, true);
  assert.equal(reopened, 1);

  assert.equal(mgr.onWorkerCrash("stt").backoffMs, 1000);
  assert.equal(mgr.onWorkerCrash("stt").backoffMs, 2000);
  assert.equal(mgr.onWorkerCrash("stt").backoffMs, 4000);
  const capped = mgr.onWorkerCrash("stt");
  assert.equal(capped.restarted, false);
  assert.equal(capped.reason, "backoff_limit_reached");
  assert.equal(restarts.length, 3);

  mgr.resetCrashCount();
  assert.equal(mgr.onWorkerCrash("stt").restarted, true);
});
