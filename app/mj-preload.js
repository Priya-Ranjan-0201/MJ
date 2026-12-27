const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pilot", {
  transcript: (fn) => ipcRenderer.on("MJ:transcript", (_, text) => fn(text)),
  send: (op, data) => ipcRenderer.invoke("MJ:action", op, data),
  voice: (op, data) => ipcRenderer.invoke("MJ:voice", op, data),
  agent: (op, data) => ipcRenderer.invoke("MJ:agent", op, data),
  cursor: (op, data) => ipcRenderer.invoke("MJ:cursor", op, data),
  cloud: (op, data) => ipcRenderer.invoke("MJ:cloud", op, data),
  connectors: (op, data) => ipcRenderer.invoke("MJ:connectors", op, data),
  security: (op, data) => ipcRenderer.invoke("MJ:security", op, data),
  watch: (fn) => ipcRenderer.on("MJ:event", (_, data) => fn(data)),
  winMinimize: () => ipcRenderer.invoke("MJ:winMinimize"),
  winMaximize: () => ipcRenderer.invoke("MJ:winMaximize"),
  winClose: () => ipcRenderer.invoke("MJ:winClose"),
  winIsMaximized: () => ipcRenderer.invoke("MJ:winIsMaximized"),
});
