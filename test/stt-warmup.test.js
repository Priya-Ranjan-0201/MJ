"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const {
  findCuda12Runtime,
  GPU_SUPPORT_PACKAGES,
  getGpuSpeechSupportInfo,
  installGpuSpeechSupport,
  createSttWarmupManager,
} = require("../app/voice/stt-engine");

function mockFs(existingFiles) {
  const norm = new Set(existingFiles.map((p) => path.normalize(p).toLowerCase()));
  return {
    existsSync: (p) => norm.has(path.normalize(String(p)).toLowerCase()),
  };
}

describe("CUDA 12 discovery order (all 4 paths + no-GPU)", () => {
  it("1. prefers mj_bundled first", () => {
    const mjDir = "C:\\Users\\test\\AppData\\Local\\mj-voice-agent\\cuda12";
    const cudaPath = "C:\\CUDA\\v12.4\\bin";
    const ollama = "D:\\Ollama\\lib\\ollama\\cuda_v12";
    const res = findCuda12Runtime({
      env: {
        LOCALAPPDATA: "C:\\Users\\test\\AppData\\Local",
        CUDA_PATH: "C:\\CUDA\\v12.4",
        PATH: "C:\\SomePath",
      },
      fs: mockFs([
        path.join(mjDir, "cublas64_12.dll"),
        path.join(cudaPath, "cublas64_12.dll"),
        path.join(ollama, "cublas64_12.dll"),
      ]),
    });
    assert.equal(res.found, true);
    assert.equal(res.source, "mj_bundled");
  });

  it("2. falls back to cuda_path when mj_bundled absent", () => {
    const cudaPath = "C:\\CUDA\\v12.4\\bin";
    const res = findCuda12Runtime({
      env: {
        LOCALAPPDATA: "C:\\Users\\test\\AppData\\Local",
        CUDA_PATH: "C:\\CUDA\\v12.4",
        PATH: "C:\\SomePath",
      },
      fs: mockFs([path.join(cudaPath, "cublas64_12.dll")]),
    });
    assert.equal(res.found, true);
    assert.equal(res.source, "cuda_path");
  });

  it("3. falls back to system_path when CUDA_PATH absent", () => {
    const sysDir = "C:\\SysCuda\\bin";
    const res = findCuda12Runtime({
      env: { LOCALAPPDATA: "C:\\empty", PATH: sysDir },
      fs: mockFs([path.join(sysDir, "cublas64_12.dll")]),
    });
    assert.equal(res.found, true);
    assert.equal(res.source, "system_path");
  });

  it("4. uses ollama_convenience as last resort before CPU", () => {
    const ollama = "D:\\Ollama\\lib\\ollama\\cuda_v12";
    const res = findCuda12Runtime({
      env: { LOCALAPPDATA: "C:\\empty", PATH: "C:\\empty" },
      fs: mockFs([path.join(ollama, "cublas64_12.dll")]),
    });
    assert.equal(res.found, true);
    assert.equal(res.source, "ollama_convenience");
  });

  it("5. returns cpu_fallback when no GPU runtime exists or simulated off", () => {
    const none = findCuda12Runtime({
      env: { LOCALAPPDATA: "C:\\empty", PATH: "C:\\empty" },
      fs: mockFs([]),
    });
    assert.equal(none.found, false);
    assert.equal(none.source, "cpu_fallback");

    const sim = findCuda12Runtime({
      simulateNoCuda: true,
      fs: mockFs(["D:\\Ollama\\lib\\ollama\\cuda_v12\\cublas64_12.dll"]),
    });
    assert.equal(sim.found, false);
    assert.equal(sim.source, "cpu_fallback");
  });
});

describe("GPU speech support helper", () => {
  it("exposes packages, sizes, licenses, and discovery order", () => {
    const info = getGpuSpeechSupportInfo({
      simulateNoCuda: true,
      stt: { found: true, engine: "faster-whisper", binary: "python" },
    });
    assert.equal(info.cudaFound, false);
    assert.equal(info.cudaSource, "cpu_fallback");
    assert.deepEqual(info.discoveryOrder, [
      "mj_bundled",
      "cuda_path",
      "system_path",
      "ollama_convenience",
      "cpu_fallback",
    ]);
    assert.equal(info.packages.length, GPU_SUPPORT_PACKAGES.length);
    assert.ok(info.totalApproxSizeMb > 500);
  });

  it("refuses pip install without explicit user confirmation", () => {
    const res = installGpuSpeechSupport({ confirmed: false });
    assert.equal(res.ok, false);
    assert.equal(res.error, "confirmation_required");
  });
});

describe("createSttWarmupManager", () => {
  it("warms up in background, shows warming up, queues commands without dropping, and tracks latencies", async () => {
    const events = [];
    const order = [];
    let releaseWarmup;
    const mgr = createSttWarmupManager({
      emit: (s) => events.push(s.label),
      warmupFn: () =>
        new Promise((resolve) => {
          releaseWarmup = () => resolve({ ok: true, model: "small", device: "cuda", cudaSource: "ollama_convenience" });
        }),
    });

    assert.equal(mgr.getStatus().status, "cold");
    const pWarm = mgr.start();
    assert.equal(mgr.getStatus().label, "warming up");

    const p1 = mgr.enqueueCommand(async () => {
      order.push("cmd1");
      return "open notepad";
    }, "cmd1");
    const p2 = mgr.enqueueCommand(async () => {
      order.push("cmd2");
      return "show time";
    }, "cmd2");

    assert.equal(mgr.getStatus().queuedCount, 2);
    await Promise.resolve();
    releaseWarmup();
    await pWarm;
    const [r1, r2] = await Promise.all([p1, p2]);

    assert.deepEqual(order, ["cmd1", "cmd2"]);
    assert.equal(r1.result, "open notepad");
    assert.equal(r2.result, "show time");
    assert.equal(mgr.getStatus().status, "ready");
    assert.ok(events.includes("warming up"));
    assert.ok(events.includes("ready"));
    assert.equal(typeof mgr.getStatus().firstCommandMs, "number");
    assert.equal(typeof mgr.getStatus().secondCommandMs, "number");
  });
});
