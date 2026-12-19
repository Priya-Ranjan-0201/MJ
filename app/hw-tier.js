/**
 * DOOM DOOM 2.0 hardware tier recommender (Phase 4.3 — offline/free mode).
 * Picks safe default local STT & vision model sizes from host RAM and CPU cores.
 */

"use strict";

const os = require("node:os");

function detectHardwareTier({
  totalMemBytes = os.totalmem(),
  cpus = os.cpus().length,
  hasNvidiaGpu = false,
} = {}) {
  const ramGb = Math.round((totalMemBytes / 1024 ** 3) * 10) / 10;
  if (hasNvidiaGpu && ramGb >= 15) {
    return {
      tier: "high",
      ramGb,
      cpus,
      recommendedStt: "whisper-base-q5_1 (GPU/CPU)",
      recommendedModel: "ollama:qwen2.5vl:7b",
      offlineCapable: true,
      note: "Full offline speech + local 7B vision model supported.",
    };
  }
  if (ramGb >= 12 && cpus >= 6) {
    return {
      tier: "medium",
      ramGb,
      cpus,
      recommendedStt: "whisper-base-q5_1 (CPU)",
      recommendedModel: "ollama:qwen2.5vl:3b",
      offlineCapable: true,
      note: "Offline local commands + Whisper base work well; 3B VLM is slower on CPU (~5–15s/step).",
    };
  }
  return {
    tier: "low",
    ramGb,
    cpus,
    recommendedStt: "whisper-tiny (CPU) or Windows Speech",
    recommendedModel: "gemini-live (own API key) or local rules only",
    offlineCapable: true,
    note: "Common EN/HI/Hinglish commands run offline (< 10 ms). Local VLMs may swap on < 12 GB RAM.",
  };
}

module.exports = { detectHardwareTier };
