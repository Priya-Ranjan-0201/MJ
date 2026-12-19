const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pilot", {
  transcript: (fn) => ipcRenderer.on("DOOM DOOM:transcript", (_, text) => fn(text)),
  send: (op, data) => ipcRenderer.invoke("DOOM DOOM:action", op, data),
  watch: (fn) => ipcRenderer.on("DOOM DOOM:event", (_, data) => fn(data)),
});
