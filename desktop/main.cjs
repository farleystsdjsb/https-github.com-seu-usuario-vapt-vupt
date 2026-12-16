// Entrada do app desktop Vapt-Vupt (Painel ADM).
// Sobe o servidor embutido (desktop/server.cjs) e abre a janela no painel.
const { app, BrowserWindow } = require("electron");
const path = require("path");

const PORT = 3456;
process.env.PORT = String(PORT);
// Banco e documentos ficam na pasta do usuário (gravável), não dentro do app.
process.env.VV_DATA_DIR = path.join(app.getPath("userData"), "data");
// Pasta do painel (dist) dentro do app instalado.
process.env.VV_STATIC_DIR = path.join(process.resourcesPath, "app.asar", "dist");

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;

async function waitForServer() {
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(`http://localhost:${PORT}/api/config`);
      if (r.ok) return;
    } catch { /* servidor ainda subindo */ }
    await new Promise((r2) => setTimeout(r2, 200));
  }
}

app.whenReady().then(async () => {
  require("./server.cjs"); // liga a API na PORT e serve o painel
  await waitForServer();
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 940,
    minHeight: 620,
    title: "Vapt-Vupt — Painel ADM",
    icon: path.join(process.resourcesPath, "app.asar", "assets", "icon.png"),
    backgroundColor: "#FFFFFF",
    autoHideMenuBar: true,
  });
  win.loadURL(`http://localhost:${PORT}`);
  win.on("closed", () => (win = null));
});

app.on("window-all-closed", () => app.quit());