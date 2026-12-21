// Electron entry for the Pixel Glitch desktop app.
//
// Serves the Vite production build (dist/) through a private app:// scheme so
// absolute asset paths, browser-history routing and per-origin storage
// (localStorage, IndexedDB) behave the same as on http://localhost.

const { app, BrowserWindow, net, protocol, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const SCHEME = "app";
const HOST = "pixel-glitch";
const APP_ORIGIN = `${SCHEME}://${HOST}`;
const DIST_DIR = path.join(__dirname, "..", "dist");

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

function resolveDistFile(requestUrl) {
  const { pathname } = new URL(requestUrl);
  const decoded = decodeURIComponent(pathname);
  const candidate = path.normalize(path.join(DIST_DIR, decoded));

  // Never serve anything outside dist/.
  if (candidate !== DIST_DIR && !candidate.startsWith(DIST_DIR + path.sep)) {
    return null;
  }

  try {
    if (fs.statSync(candidate).isFile()) {
      return candidate;
    }
  } catch {
    // Missing file: fall through to the SPA fallback below.
  }

  // Requests without a file extension are app routes: serve index.html.
  if (path.extname(decoded) === "") {
    return path.join(DIST_DIR, "index.html");
  }

  return null;
}

function registerAppProtocol() {
  protocol.handle(SCHEME, (request) => {
    const filePath = resolveDistFile(request.url);

    if (!filePath) {
      return new Response("Not found", { status: 404 });
    }

    return net.fetch(pathToFileURL(filePath).toString());
  });
}

function isAppUrl(url) {
  return url.startsWith(`${APP_ORIGIN}/`) || url === APP_ORIGIN;
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    title: "Pixel Glitch",
    backgroundColor: "#0b0b10",
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Keep the product name instead of the HTML <title>.
  window.on("page-title-updated", (event) => event.preventDefault());
  window.once("ready-to-show", () => window.show());

  // Links that leave the app open in the default browser.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (!isAppUrl(url) && /^https?:/i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (!isAppUrl(url)) {
      event.preventDefault();
      if (/^https?:/i.test(url)) {
        void shell.openExternal(url);
      }
    }
  });

  void window.loadURL(`${APP_ORIGIN}/`);
  return window;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });

  app.whenReady().then(() => {
    registerAppProtocol();
    createWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
