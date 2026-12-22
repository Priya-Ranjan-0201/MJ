"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { findCuda12Runtime } = require("../app/voice/stt-engine");

test("A1: CUDA discovery prefers MJ bundled -> system CUDA_PATH/PATH -> Ollama convenience -> CPU fallback", () => {
  const mockFs = (validDirs) => ({
    existsSync: (p) => validDirs.some((d) => p === path.join(d, "cublas64_12.dll")),
  });

  // 1. MJ bundled wins over everything
  const mjWin = findCuda12Runtime({
    mjCudaDir: "C:\\mj\\cuda12",
    env: { CUDA_PATH: "C:\\cuda", PATH: "C:\\sys" },
    fs: mockFs(["C:\\mj\\cuda12", "C:\\cuda\\bin", "D:\\Ollama\\lib\\ollama\\cuda_v12"]),
  });
  assert.equal(mjWin.found, true);
  assert.equal(mjWin.source, "mj_bundled");

  // 2. CUDA_PATH wins over Ollama convenience
  const sysWin = findCuda12Runtime({
    env: { CUDA_PATH: "C:\\cuda", PATH: "" },
    fs: mockFs(["C:\\cuda\\bin", "D:\\Ollama\\lib\\ollama\\cuda_v12"]),
  });
  assert.equal(sysWin.found, true);
  assert.equal(sysWin.source, "cuda_path");

  // 3. No CUDA anywhere -> clean CPU fallback
  const none = findCuda12Runtime({
    env: { CUDA_PATH: "", PATH: "" },
    fs: mockFs([]),
  });
  assert.equal(none.found, false);
  assert.equal(none.source, "cpu_fallback");

  // 4. simulateNoCuda flag always falls back to CPU
  const sim = findCuda12Runtime({ simulateNoCuda: true });
  assert.equal(sim.found, false);
  assert.equal(sim.source, "cpu_fallback");
});
