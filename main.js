// notely — Electron reader. Renders a markdown doc with real (proportional)
// fonts, KaTeX math, CSS themes, find-in-page, and PDF export. The `notely`
// CLI + markdown store are unchanged; this is just the reader window.
const { app, BrowserWindow, ipcMain, shell } = require("electron");
const fs = require("fs");
const path = require("path");
const os = require("os");

app.setName("notely");

function arg(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
}

let win;
function createWindow() {
  const docName = arg("--doc");
  win = new BrowserWindow({
    width: 1060,
    height: 960,
    backgroundColor: "#101012",
    title: docName ? `notely: ${docName}` : "notely",
    autoHideMenuBar: true,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, "index.html"), { query: docName ? { doc: docName } : {} });
}

async function exportPDF() {
  if (!win) return;
  const name = (arg("--doc") || "notely").replace(/[^\w.-]+/g, "_");
  try {
    const data = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: "Letter",
      margins: { marginType: "custom", top: 0.5, bottom: 0.5, left: 0.6, right: 0.6 },
    });
    const out = path.join(os.homedir(), "Desktop", `${name}.pdf`);
    fs.writeFileSync(out, data);
    toast("PDF → " + out);
  } catch (err) { toast("PDF failed: " + err.message); }
}
function toast(msg) { win && win.webContents.executeJavaScript(`window.__toast && window.__toast(${JSON.stringify(msg)})`); }

ipcMain.on("export-pdf", exportPDF);
ipcMain.on("find", (e, q) => { if (!win) return; q ? win.webContents.findInPage(q) : win.webContents.stopFindInPage("clearSelection"); });
ipcMain.on("find-next", (e, q) => win && q && win.webContents.findInPage(q, { findNext: true, forward: true }));
ipcMain.on("find-prev", (e, q) => win && q && win.webContents.findInPage(q, { findNext: true, forward: false }));
ipcMain.on("find-stop", () => win && win.webContents.stopFindInPage("clearSelection"));
ipcMain.on("open-external", (e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });

app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
