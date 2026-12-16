// Gera os ícones Android (mipmaps) conforme a paleta do aplicativo.
// Uso: node scripts/make-icons.mjs [passageiro|motorista|admin|app]
// - admin      -> ícone preto + azul
// - passageiro -> ícone rosa claro
// - demais     -> ícone rosa-choque (padrão da marca)
import sharp from "sharp";

const theme = process.argv[2] || "app";
const TEMAS = {
  passageiro: { bg: "#FFE5F2", v: "#FF0080", pin: "#FF0080", adaptBg: "#FFE5F2" },
  admin:      { bg: "#101014", v: "#2563EB", pin: "#2563EB", adaptBg: "#101014" },
  padrao:     { bg: "#FF0080", v: "#101014", pin: "#FF0080", adaptBg: "#FFFFFF" },
};
const T = TEMAS[theme] || TEMAS.padrao;
const BG = T.bg;                 // fundo do ícone
const V_COLOR = T.v;             // Vs em movimento
const PIN_CIRCLE = T.pin;        // círculo dentro do marcador
const ADAPT_BG = T.adaptBg;      // camada de fundo do ícone adaptativo

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <rect width="1024" height="1024" fill="${BG}"/>
  <!-- V fantasma (movimento) -->
  <path d="M 205 300 L 305 300 L 405 560 L 505 300 L 605 300 L 445 720 L 365 720 Z" fill="${V_COLOR}" opacity="0.35" transform="translate(-70,0)"/>
  <!-- V principal -->
  <path d="M 275 300 L 375 300 L 475 560 L 575 300 L 675 300 L 515 720 L 435 720 Z" fill="${V_COLOR}"/>
  <!-- Marcador de mapa -->
  <g transform="translate(660,250)">
    <path d="M 60 0 C 93 0 120 27 120 60 C 120 105 60 170 60 170 C 60 170 0 105 0 60 C 0 27 27 0 60 0 Z" fill="#FFFFFF"/>
    <circle cx="60" cy="60" r="26" fill="${PIN_CIRCLE}"/>
  </g>
</svg>`;

// Tamanhos padrão do Capacitor/Android.
const LEGACY = { ldpi: 36, mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
const FOREGROUND = { ldpi: 81, mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };

for (const d of Object.keys(LEGACY)) {
  const dir = `android/app/src/main/res/mipmap-${d}`;
  const art = Buffer.from(svg);
  await sharp(art).resize(LEGACY[d], LEGACY[d]).png().toFile(`${dir}/ic_launcher.png`);
  await sharp(art).resize(LEGACY[d], LEGACY[d]).png().toFile(`${dir}/ic_launcher_round.png`);
  await sharp(art).resize(FOREGROUND[d], FOREGROUND[d]).png().toFile(`${dir}/ic_launcher_foreground.png`);
  await sharp({ create: { width: FOREGROUND[d], height: FOREGROUND[d], channels: 4, background: ADAPT_BG } })
    .png().toFile(`${dir}/ic_launcher_background.png`);
}

// Ícone 1024 por tema (usado no instalador desktop do app).
await sharp(Buffer.from(svg)).resize(1024, 1024).png().toFile(`assets/icon-${theme}.png`);
console.log(`ícones gerados para o tema "${theme}"`);