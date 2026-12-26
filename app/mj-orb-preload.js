"use strict";

/**
 * Minimal Orb-Only Preload (`app/mj-orb-preload.js`, Section 2.6 [2.6-02]).
 * Exposes ONLY what `app/ui/orb.js` needs — zero fs, voice, ledger,
 * recovery, connectors, or agent IPC surface.
 */

const { contextBridge, ipcRenderer } = require("electron");

const ALLOWED_SEND = new Set(["send", "stop"]);
const ALLOWED_EVENTS = new Set(["state", "mic-level"]);

contextBridge.exposeInMainWorld("pilot", {
  send(action, value) {
    if (!ALLOWED_SEND.has(action)) return false;
    return ipcRenderer.send("MJ:orb-action", { action, value: action === "send" ? String(value || "").slice(0, 2000) : null });
  },
  on(eventName, handler) {
    if (!ALLOWED_EVENTS.has(eventName) || typeof handler !== "function") return () => {};
    const listener = (_e, payload) => handler(payload);
    ipcRenderer.on(`MJ:orb:${eventName}`, listener);
    return () => ipcRenderer.removeListener(`MJ:orb:${eventName}`, listener);
  },
});

contextBridge.exposeInMainWorld("orb", {
  setListening(enabled) {
    return ipcRenderer.send("MJ:orb-action", { action: "setListening", value: Boolean(enabled) });
  },
  setWaveform(peaks) {
    return Array.isArray(peaks) ? peaks.slice(0, 64) : [];
  },
  getState() {
    return ipcRenderer.invoke("MJ:orb-state");
  },
  onHotkey(handler) {
    if (typeof handler !== "function") return () => {};
    const listener = (_e, payload) => handler(payload);
    ipcRenderer.on("MJ:orb:hotkey", listener);
    return () => ipcRenderer.removeListener("MJ:orb:hotkey", listener);
  },
});
