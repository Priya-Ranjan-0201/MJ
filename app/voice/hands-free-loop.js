"use strict";

const { EventEmitter } = require("node:events");
const { isKillPhrase } = require("./hinglish-norm");

const STATES = Object.freeze([
  "idle",
  "wake",
  "listening",
  "planning",
  "acting",
  "confirming",
  "speaking",
]);

const ALLOWED_TRANSITIONS = Object.freeze({
  idle: new Set(["wake", "listening", "idle"]),
  wake: new Set(["listening", "idle"]),
  listening: new Set(["planning", "speaking", "idle", "listening"]),
  planning: new Set(["acting", "confirming", "speaking", "listening", "idle"]),
  acting: new Set(["confirming", "speaking", "listening", "idle"]),
  confirming: new Set(["acting", "speaking", "listening", "idle"]),
  speaking: new Set(["idle", "listening", "wake"]),
});

/**
 * Hands-free voice loop state machine:
 *   idle -> wake -> listening -> planning -> acting -> confirming -> speaking -> idle
 * Supports barge-in from any active state and instant (< 200 ms) stop.
 */
class HandsFreeLoop extends EventEmitter {
  constructor({
    onStopTts = null,
    onCancelStt = null,
    onCancelAction = null,
    stopBudgetMs = 200,
    maxHistory = 50,
    nowFn = () => performance.now(),
  } = {}) {
    super();
    this.state = "idle";
    this.history = [];
    this.maxHistory = maxHistory;
    this.stopBudgetMs = stopBudgetMs;
    this.onStopTts = onStopTts;
    this.onCancelStt = onCancelStt;
    this.onCancelAction = onCancelAction;
    this.nowFn = nowFn;
    this.activeController = null;
    this.pendingConfirmation = null;
    this.lastStopReport = null;
  }

  getState() {
    return this.state;
  }

  getHistory() {
    return [...this.history];
  }

  getSignal() {
    if (!this.activeController) {
      this.activeController = new AbortController();
    }
    return this.activeController.signal;
  }

  transition(nextState, meta = {}) {
    if (!STATES.includes(nextState)) {
      throw new Error(`Unknown hands-free state: "${nextState}".`);
    }
    const allowed = ALLOWED_TRANSITIONS[this.state];
    if (!allowed || !allowed.has(nextState)) {
      throw new Error(
        `Invalid state transition: "${this.state}" -> "${nextState}".`,
      );
    }
    const prev = this.state;
    this.state = nextState;
    const entry = {
      from: prev,
      to: nextState,
      reason: meta.reason || null,
      at: this.nowFn(),
    };
    this.history.push(entry);
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }
    this.emit("state", entry);
    return entry;
  }

  wake(reason = "wake_word") {
    if (this.state !== "idle") {
      throw new Error(`Cannot wake from state "${this.state}".`);
    }
    this.activeController = new AbortController();
    return this.transition("wake", { reason });
  }

  startListening(reason = "ready") {
    if (this.state === "idle") {
      this.activeController = new AbortController();
    }
    return this.transition("listening", { reason });
  }

  startPlanning(reason = "transcript_ready") {
    return this.transition("planning", { reason });
  }

  startActing(reason = "plan_ready") {
    return this.transition("acting", { reason });
  }

  requestConfirmation(prompt, payload = null) {
    this.pendingConfirmation = { prompt, payload, requestedAt: this.nowFn() };
    const entry = this.transition("confirming", { reason: "await_confirm" });
    this.emit("confirm_requested", { prompt, payload });
    return entry;
  }

  resolveConfirmation(approved) {
    if (this.state !== "confirming") {
      throw new Error(
        `Cannot resolve confirmation in state "${this.state}".`,
      );
    }
    const pending = this.pendingConfirmation;
    this.pendingConfirmation = null;
    if (approved) {
      return {
        approved: true,
        payload: pending?.payload ?? null,
        transition: this.transition("acting", { reason: "confirmed" }),
      };
    }
    return {
      approved: false,
      payload: pending?.payload ?? null,
      transition: this.transition("speaking", { reason: "denied" }),
    };
  }

  startSpeaking(reason = "response") {
    return this.transition("speaking", { reason });
  }

  finishTurn(reason = "done") {
    this.activeController = null;
    this.pendingConfirmation = null;
    return this.transition("idle", { reason });
  }

  _abortAllHooks(reason) {
    if (this.activeController) {
      this.activeController.abort(reason);
      this.activeController = null;
    }
    this.pendingConfirmation = null;
    const hooks = [this.onStopTts, this.onCancelStt, this.onCancelAction];
    for (const fn of hooks) {
      if (typeof fn !== "function") continue;
      try {
        // Fire-and-forget so slow/hanging hooks cannot block instant stop.
        Promise.resolve(fn(reason)).catch(() => {});
      } catch {
        // Errors during teardown must never block cancellation.
      }
    }
  }

  /**
   * Barge-in from ANY active state straight into "listening".
   */
  bargeIn(meta = {}) {
    const prev = this.state;
    const started = this.nowFn();
    this._abortAllHooks("barge_in");
    this.activeController = new AbortController();
    const entry = this.transition("listening", {
      reason: meta.reason || "barge_in",
    });
    const elapsedMs = this.nowFn() - started;
    const report = {
      previousState: prev,
      state: this.state,
      elapsedMs,
      withinBudget: elapsedMs < this.stopBudgetMs,
      preRollAudio: meta.preRollAudio || null,
      entry,
    };
    this.emit("barge_in", report);
    return report;
  }

  /**
   * Instant stop (< 200 ms budget) from ANY state back to "idle".
   */
  stop(reason = "user_stop") {
    const prev = this.state;
    const started = this.nowFn();
    this._abortAllHooks(reason);
    const entry =
      prev === "idle"
        ? { from: "idle", to: "idle", reason, at: this.nowFn() }
        : this.transition("idle", { reason });
    const elapsedMs = this.nowFn() - started;
    const report = {
      stopped: true,
      previousState: prev,
      state: "idle",
      reason,
      elapsedMs,
      withinBudget: elapsedMs < this.stopBudgetMs,
      entry,
    };
    this.lastStopReport = report;
    this.emit("stopped", report);
    return report;
  }

  /**
   * Inspect transcript for instant kill phrases before any further planning.
   */
  handleTranscript(transcript) {
    const text =
      typeof transcript === "string"
        ? transcript
        : String(transcript?.text || "");
    if (isKillPhrase(text)) {
      return {
        killed: true,
        stopReport: this.stop("kill_phrase"),
      };
    }
    return {
      killed: false,
      text,
    };
  }
}

module.exports = {
  STATES,
  ALLOWED_TRANSITIONS,
  HandsFreeLoop,
};
