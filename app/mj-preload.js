const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pilot", {
  transcript: (fn) => ipcRenderer.on("MJ:transcript", (_, text) => fn(text)),
  send: (op, data) => ipcRenderer.invoke("MJ:action", op, data),
  voice: (op, data) => ipcRenderer.invoke("MJ:voice", op, data),
  agent: (op, data) => ipcRenderer.invoke("MJ:agent", op, data),
  watch: (fn) => ipcRenderer.on("MJ:event", (_, data) => fn(data)),
});
