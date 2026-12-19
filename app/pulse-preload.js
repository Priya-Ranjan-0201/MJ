const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("readPulse", (fn) =>
  ipcRenderer.on("MJ:pulse", (_, event) => fn(event)),
);
contextBridge.exposeInMainWorld("readChime", (fn) =>
  ipcRenderer.on("MJ:chime", (_, kind) => fn(kind)),
);
