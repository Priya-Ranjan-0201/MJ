const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pilot", {
  transcript: (fn) => ipcRenderer.on("MJ:transcript", (_, text) => fn(text)),
  send: (op, data) => ipcRenderer.invoke("MJ:action", op, data),
  watch: (fn) => ipcRenderer.on("MJ:event", (_, data) => fn(data)),
});
