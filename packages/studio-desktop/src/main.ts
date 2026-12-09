import { randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  session,
  WebContentsView,
} from "electron";
import { identifyFolder, inspectFolder } from "./repository.js";
import { launchWorker } from "./session.js";
import { studioRoute } from "./route.js";
import { readAppState, writeAppState } from "./state.js";
import type { AppState, Repository } from "./state.js";
import type { ShellState } from "./protocol.js";

const shellFile = new URL("../assets/index.html", import.meta.url);
const toolbarHeight = 71;
let window: BrowserWindow;
let view: WebContentsView | undefined;
let worker: ReturnType<typeof launchWorker> | undefined;
let identityTimer: ReturnType<typeof setTimeout> | undefined;
let closing = false;
let mayQuit = false;
let dialogOpen = false;
let generation = 0;
let selection = 0;
let leaveConfirmation: Promise<boolean> | undefined;
let appData: AppState;
let stateFile: string;
let writes = Promise.resolve();
let stopping = Promise.resolve();
const diagnostics = new Map<string, string>();
let feedback: Pick<ShellState, "message" | "loading" | "error"> = {
  message: "Choose a prepared Designkit workspace.",
  loading: false,
};

function shellState(): ShellState {
  return {
    repositories: appData.repositories.map(({ id, root }) => ({
      id,
      root,
      name: basename(root) || root,
      error: diagnostics.get(id),
    })),
    activeId: appData.activeId,
    ...feedback,
  };
}

function show(next: typeof feedback) {
  feedback = next;
  if (!window.isDestroyed())
    window.webContents.send("studio:state", shellState());
}

function persist(next: AppState) {
  appData = next;
  const write = writes.then(() => writeAppState(stateFile, next));
  writes = write.catch(() => {});
  return write;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function sizeView() {
  const [width, height] = window.getContentSize();
  view?.setBounds({
    x: 0,
    y: toolbarHeight,
    width,
    height: Math.max(0, height - toolbarHeight),
  });
}

function stop() {
  clearTimeout(identityTimer);
  const active = worker;
  worker = undefined;
  if (!active) return stopping;
  const previous = view;
  if (previous && !previous.webContents.isDestroyed()) {
    void previous.webContents
      .executeJavaScript(
        "document.getElementById('app')?.setAttribute('inert', '')",
      )
      .catch(() => {});
  }
  stopping = (async () => {
    await active.drain((message) => show({ message, loading: true }));
    if (previous && !window.isDestroyed()) {
      window.contentView.removeChildView(previous);
      if (!previous.webContents.isDestroyed()) previous.webContents.close();
      if (view === previous) view = undefined;
    }
    await active.stop();
  })();
  return stopping;
}

function confirmLeaving() {
  if (!worker || !view || view.webContents.isDestroyed())
    return Promise.resolve(true);
  if (leaveConfirmation) return leaveConfirmation;
  const contents = view.webContents;
  leaveConfirmation = (async () => {
    const dirty = await contents
      .executeJavaScript(
        `
      Boolean(document.querySelector("[data-unsaved-pin]")) ||
      Array.from(document.querySelectorAll("textarea[data-studio-draft]")).some(
        field => field.value !== (field.dataset.savedText ?? "")
      )
    `,
      )
      .catch(() => false);
    if (!dirty) return true;
    const { response } = await dialog.showMessageBox(window, {
      type: "warning",
      title: "Discard Unsaved Feedback?",
      message: "The current Studio has unsaved feedback.",
      detail: "Leaving this view will discard the draft.",
      buttons: ["Keep Editing", "Discard Draft"],
      defaultId: 0,
      cancelId: 0,
    });
    return response === 1;
  })().finally(() => {
    leaveConfirmation = undefined;
  });
  return leaveConfirmation;
}

async function trust(folder: Awaited<ReturnType<typeof inspectFolder>>) {
  const { response } = await dialog.showMessageBox(window, {
    type: "warning",
    title: "Trust This Folder?",
    message:
      "Designkit runs code from this folder with your local permissions.",
    detail: folder.root,
    buttons: ["Cancel", "Trust and Open"],
    defaultId: 0,
    cancelId: 0,
  });
  if (response !== 1 || closing) return false;
  const current = await identifyFolder(folder.root);
  if (current.identity !== folder.identity) {
    throw new Error("The folder changed. Select it again.");
  }
  return true;
}

async function revoke(repository: Repository) {
  if (repository.identity === undefined) return;
  await persist({
    ...appData,
    repositories: appData.repositories.map((entry) =>
      entry.id === repository.id ? { ...entry, identity: undefined } : entry,
    ),
  });
}

async function openRepository(
  repository: Repository,
  prompt: boolean,
  confirmed = false,
) {
  const intended = ++selection;
  if (
    (!confirmed && !(await confirmLeaving())) ||
    intended !== selection ||
    closing
  ) {
    show(feedback);
    return;
  }
  const request = ++generation;
  const latest = () => request === generation && !closing;
  diagnostics.delete(repository.id);
  try {
    const closed = stop();
    const saved = persist({ ...appData, activeId: repository.id });
    show({ message: `Opening ${repository.root}…`, loading: true });
    await saved;
    if (!latest()) return;
    await closed;
    if (!latest()) return;
    let folder: Awaited<ReturnType<typeof identifyFolder>>;
    try {
      folder = await identifyFolder(repository.root);
    } catch (error) {
      if (latest()) await revoke(repository);
      throw new Error(
        `Folder unavailable. Use Locate Folder or Retry. ${errorMessage(error)}`,
      );
    }
    if (!latest()) return;
    if (folder.identity !== repository.identity) {
      await revoke(repository);
      if (!latest()) return;
      if (!prompt)
        throw new Error("Trust this folder again to reopen it. Choose Retry.");
      const validated = await inspectFolder(repository.root);
      if (!(await trust(validated)) || !latest())
        throw new Error("Trust this folder to open it.");
      folder = validated;
      repository = { ...repository, ...folder };
      await persist({
        ...appData,
        repositories: appData.repositories.map((entry) =>
          entry.id === repository.id ? repository : entry,
        ),
      });
    }
    if (!latest()) return;
    const validated = await inspectFolder(folder.root);
    if (!latest()) return;
    if (validated.identity !== folder.identity) {
      await revoke(repository);
      throw new Error("The folder changed. Choose Retry to trust it again.");
    }
    const fail = (message: string) => {
      if (!latest()) return;
      void stop();
      diagnostics.set(repository.id, message);
      show({ message: repository.root, loading: false, error: message });
    };
    const active = launchWorker(folder.root, () =>
      fail("The Studio worker exited. Choose Retry to reopen it."),
    );
    worker = active;

    function verifyIdentity() {
      identityTimer = setTimeout(async () => {
        if (!latest() || worker !== active) return;
        const current = await identifyFolder(folder.root).catch(
          () => undefined,
        );
        if (!latest() || worker !== active) return;
        if (current?.identity === validated.identity) {
          verifyIdentity();
        } else {
          fail(
            "The folder is missing or has changed. Locate it or choose Retry.",
          );
          try {
            await revoke(repository);
          } catch (error) {
            show({ ...feedback, error: errorMessage(error) });
          }
        }
      }, 1_000);
    }
    verifyIdentity();
    const origin = await active.ready;
    if (!latest() || worker !== active) return;
    const isolated = session.fromPartition(`studio-${randomUUID()}`);
    const nextView = new WebContentsView({
      webPreferences: {
        session: isolated,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    const clipboardAllowed = (
      contents: Electron.WebContents | null,
      permission: string,
      source: string,
      main: boolean,
    ) =>
      contents === nextView.webContents &&
      permission === "clipboard-sanitized-write" &&
      main &&
      URL.canParse(source) &&
      new URL(source).origin === origin;
    isolated.setPermissionRequestHandler(
      (contents, permission, callback, details) =>
        callback(
          clipboardAllowed(
            contents,
            permission,
            details.requestingUrl,
            details.isMainFrame,
          ),
        ),
    );
    isolated.setPermissionCheckHandler(
      (contents, permission, requestingOrigin, details) =>
        clipboardAllowed(
          contents,
          permission,
          requestingOrigin,
          details.isMainFrame,
        ),
    );
    nextView.webContents.on(
      "did-navigate-in-page",
      (_event, url, mainFrame) => {
        if (!mainFrame || !latest() || worker !== active) return;
        const location = new URL(url);
        if (
          location.origin !== origin ||
          location.pathname !== "/" ||
          location.hash
        )
          return;
        const route = studioRoute(location.search);
        const entry = appData.repositories.find(
          ({ id }) => id === repository.id,
        );
        if (!route || !entry || entry.route === route) return;
        void persist({
          ...appData,
          repositories: appData.repositories.map((item) =>
            item.id === entry.id ? { ...item, route } : item,
          ),
        }).catch((error) => show({ ...feedback, error: errorMessage(error) }));
      },
    );
    nextView.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    nextView.webContents.on("will-navigate", (event) => {
      if (new URL(event.url).origin !== origin) event.preventDefault();
    });
    nextView.webContents.on("will-redirect", (event) => {
      if (event.isMainFrame && new URL(event.url).origin !== origin)
        event.preventDefault();
    });
    nextView.webContents.on("render-process-gone", () =>
      fail("Studio closed unexpectedly. Choose Retry to reopen it."),
    );
    view = nextView;
    window.contentView.addChildView(nextView);
    sizeView();
    await nextView.webContents.loadURL(origin + (repository.route || "/"));
    if (latest() && view === nextView)
      show({ message: repository.root, loading: false });
  } catch (error) {
    if (!latest()) return;
    await stop();
    if (!latest()) return;
    const message = errorMessage(error);
    diagnostics.set(repository.id, message);
    show({ message: repository.root, error: message, loading: false });
  }
}

async function chooseFolder(relocate?: Repository) {
  if (dialogOpen) return;
  dialogOpen = true;
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      properties: ["openDirectory"],
      defaultPath: relocate?.root,
    });
    if (canceled || closing) return;
    const folder = await inspectFolder(filePaths[0]);
    const byIdentity = appData.repositories.find(
      (entry) => entry.identity === folder.identity,
    );
    const duplicate =
      appData.repositories.find((entry) => entry.root === folder.root) ??
      (byIdentity &&
      (await identifyFolder(byIdentity.root).catch(() => undefined))
        ?.identity === folder.identity
        ? byIdentity
        : undefined);
    if (
      (relocate || duplicate?.identity !== folder.identity) &&
      !(await trust(folder))
    )
      return;
    if (closing || !(await confirmLeaving())) return;
    const repository = {
      id: duplicate?.id ?? relocate?.id ?? randomUUID(),
      ...folder,
      route: duplicate?.route ?? relocate?.route,
    };
    const entries = appData.repositories.filter(
      (entry) => entry.id !== repository.id && entry.id !== relocate?.id,
    );
    await persist({
      ...appData,
      repositories: [...entries, repository],
      activeId: repository.id,
    });
    await openRepository(repository, false, true);
  } catch (error) {
    if (!closing) show({ ...feedback, error: errorMessage(error) });
  } finally {
    dialogOpen = false;
  }
}

async function shellAction(action: unknown, id: unknown) {
  if (closing) return;
  if (action === "add") return chooseFolder();
  const repository = appData.repositories.find((entry) => entry.id === id);
  if (!repository) throw new Error("Choose a saved repository.");
  if (action === "open" && appData.activeId === repository.id && worker) return;
  if (action === "open" || action === "retry" || action === "restart")
    return openRepository(repository, true);
  if (action === "locate") return chooseFolder(repository);
  if (action !== "remove") throw new Error("Unknown folder action.");
  const active = appData.activeId === repository.id;
  if (active && !(await confirmLeaving())) return;
  if (active) {
    ++selection;
    ++generation;
  }
  const closed = active ? stop() : Promise.resolve();
  diagnostics.delete(repository.id);
  await persist({
    ...appData,
    activeId: active ? undefined : appData.activeId,
    repositories: appData.repositories.filter(
      (entry) => entry.id !== repository.id,
    ),
  });
  await closed;
  if (!appData.activeId)
    show({ message: "Choose a prepared Designkit workspace.", loading: false });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on("before-quit", (event) => {
    if (mayQuit || !window) return;
    event.preventDefault();
    if (closing) return;
    void confirmLeaving().then(async (confirmed) => {
      if (!confirmed || closing) return;
      closing = true;
      try {
        await Promise.all([stop(), writes]);
      } finally {
        mayQuit = true;
        app.quit();
      }
    });
  });
  void app.whenReady().then(async () => {
    stateFile = join(app.getPath("userData"), "repositories.json");
    const saved = await readAppState(stateFile);
    appData = saved.data;
    feedback.error = saved.error;
    window = new BrowserWindow({
      width: 1280,
      height: 900,
      minWidth: 480,
      minHeight: 420,
      webPreferences: {
        preload: fileURLToPath(new URL("preload.cjs", import.meta.url)),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    window.on("resize", sizeView);
    window.on("close", (event) => {
      if (mayQuit) return;
      event.preventDefault();
      app.quit();
    });
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    const verifySender = (event: Electron.IpcMainInvokeEvent) => {
      if (
        event.sender !== window.webContents ||
        event.senderFrame !== window.webContents.mainFrame ||
        event.senderFrame?.url !== shellFile.href
      ) {
        throw new Error("Invalid Studio shell sender.");
      }
    };
    ipcMain.handle("studio:state", (event) => {
      verifySender(event);
      return shellState();
    });
    ipcMain.handle("studio:act", (event, action: unknown, id: unknown) => {
      verifySender(event);
      return shellAction(action, id);
    });
    await window.loadFile(fileURLToPath(shellFile));
    const active = appData.repositories.find(
      (entry) => entry.id === appData.activeId,
    );
    if (active) void openRepository(active, false);
  });
}
