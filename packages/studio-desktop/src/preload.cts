// Sandboxed Electron preloads use Electron’s CommonJS loader.
// eslint-disable-next-line @typescript-eslint/no-require-imports
import electron = require("electron");
import type { ShellAction, ShellState } from "./protocol.js";

const { contextBridge, ipcRenderer } = electron;
contextBridge.exposeInMainWorld("desktop", {
  act: (action: ShellAction, id?: string) =>
    ipcRenderer.invoke("studio:act", action, id),
  subscribe: (show: (state: ShellState) => void) => {
    ipcRenderer.on("studio:state", (_event, state: ShellState) => show(state));
    void ipcRenderer.invoke("studio:state").then(show);
  },
});
