"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  ALLOWED_LANGUAGES,
  getUserDataVenvPython,
  chooseRestrictedLanguage,
  buildWorkerPythonScript,
  PersistentSttWorker,
} = require("../app/voice/stt-worker");

describe("persistent STT worker helpers", () => {
  it("computes self-contained userData speech-venv python path", () => {
    const win = getUserDataVenvPython("C:\\Users\\Alice\\AppData\\Roaming\\MJ", "win32");
    assert.ok(win.endsWith("speech-venv\\Scripts\\python.exe"));
    const lin = getUserDataVenvPython("/home/alice/.config/MJ", "linux");
    assert.ok(lin.endsWith("speech-venv/bin/python"));
  });

  it("restricts detected language to EN/HI and eliminates pt-style misdetections", () => {
    assert.deepEqual(ALLOWED_LANGUAGES, ["en", "hi"]);
    const pt = chooseRestrictedLanguage({ detected: "pt", prob: 0.48, fallback: "en" });
    assert.equal(pt.language, "en");
    assert.equal(pt.overridden, true);

    const hi = chooseRestrictedLanguage({ detected: "hi", prob: 0.91, fallback: "en" });
    assert.equal(hi.language, "hi");
    assert.equal(hi.overridden, false);

    const lowEn = chooseRestrictedLanguage({ detected: "en", prob: 0.2, fallback: "en" });
    assert.equal(lowEn.language, "en");
    assert.equal(lowEn.overridden, true);
  });

  it("builds PyAV-free NDJSON worker script with ping/transcribe/quit commands", () => {
    const script = buildWorkerPythonScript();
    assert.ok(script.includes("WhisperModel"));
    assert.ok(script.includes("wave.open"));
    assert.ok(script.includes("'ping'"));
    assert.ok(script.includes("'transcribe'"));
    assert.ok(script.includes("'quit'"));
  });

  it("tracks status and stderr ring buffer safely before start", () => {
    const w = new PersistentSttWorker({ pythonPath: "python", model: "small", device: "cuda" });
    const st = w.getStatus();
    assert.equal(st.ready, false);
    assert.equal(st.model, "small");
    assert.equal(st.device, "cuda");
    w._recordStderr("err1\nerr2");
    assert.deepEqual(w.getStderrTail(), ["err1", "err2"]);
  });
});
