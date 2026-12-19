/**
 * DOOM DOOM 2.0 per-stage latency tracker (Phase 6).
 * Tracks wake, endpoint, stt, route, modelFirstToken, action, and firstSound
 * for the debug overlay and benchmark reports.
 */

"use strict";

const STAGES = [
  "wake",
  "endpoint",
  "stt",
  "route",
  "modelFirstToken",
  "action",
  "firstSound",
];

class StageTimer {
  constructor(now = () => performance.now()) {
    this.now = now;
    this.reset();
  }
  reset() {
    this.t0 = this.now();
    this.marks = {};
  }
  mark(stage, durationMs = null) {
    if (!STAGES.includes(stage)) return null;
    const ms = durationMs !== null ? Number(durationMs) : this.now() - this.t0;
    this.marks[stage] = Math.round(ms * 100) / 100;
    return this.marks[stage];
  }
  async measure(stage, fn) {
    const start = this.now();
    try {
      return await fn();
    } finally {
      this.mark(stage, this.now() - start);
    }
  }
  summary() {
    return {
      totalMs: Math.round((this.now() - this.t0) * 100) / 100,
      stages: { ...this.marks },
    };
  }
}

module.exports = { StageTimer, STAGES };
