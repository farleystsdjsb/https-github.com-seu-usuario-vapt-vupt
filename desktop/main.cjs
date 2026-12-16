// Entrada dos apps desktop Vapt-Vupt (Passageiro, Motorista, Painel ADM, Completo).
// Sobe o servidor embutido (desktop/server.cjs, banco local) e abre a janela.
// Modo híbrido: o app tenta o servidor hospedado (Render) primeiro; sem internet, usa o local.
const { app, BrowserWindow } = require("electron");
const path = require("path");

// Cada app usa uma porta própria para poderem rodar lado a lado.
// A chave vem do nome do executável (igual ao nome do app instalado).
const PORT_BY_NAME = {
  "Vapt-Vupt Passageiro": 3456,
  "Vapt-Vupt Motorista": 3457,
  "Vapt-Vupt Painel ADM": 3458,
  "Vapt-Vupt": 3459,
};
const APP_NAME = path.basename(process.execPath).replace(/\.exe$/i, "");
const PORT = PORT_BY_NAME[APP_NAME] ?? 3456;
// Pasta de dados por app (evita travamento único compartilhado entre os 4).
app.setPath("userData", path.join(app.getPath("appData"), APP_NAME));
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
    minWidth: 420,
    minHeight: 620,
    title: APP_NAME,
    icon: (() => {
      const base = path.join(process.resourcesPath, "app.asar", "assets");
      const themed = path.join(base, `icon-${(APP_NAME || "").includes("ADM") ? "admin" : "app"}.png`);
      return require("fs").existsSync(themed) ? themed : path.join(base, "icon.png");
    })(),
    backgroundColor: "#FFFFFF",
    autoHideMenuBar: true,
  });
  win.loadURL(`http://localhost:${PORT}`);
  win.on("closed", () => (win = null));
});

app.on("window-all-closed", () => app.quit());