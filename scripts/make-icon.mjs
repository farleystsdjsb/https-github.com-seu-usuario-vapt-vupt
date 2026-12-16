// Gera assets/icon.png (1024) e assets/splash.png (2732x2732) do Vapt-Vupt.
// Dois Vs em movimento + marcador de mapa, rosa-choque dominante.
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const svg = (size, withText) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
  <rect width="1024" height="1024" fill="#FF0080"/>
  <!-- V fantasma (movimento) -->
  <path d="M 205 300 L 305 300 L 405 560 L 505 300 L 605 300 L 445 720 L 365 720 Z" fill="#101014" opacity="0.35" transform="translate(-70,0)"/>
  <!-- V principal -->
  <path d="M 275 300 L 375 300 L 475 560 L 575 300 L 675 300 L 515 720 L 435 720 Z" fill="#101014"/>
  <!-- Marcador de mapa -->
  <g transform="translate(660,250)">
    <path d="M 60 0 C 93 0 120 27 120 60 C 120 105 60 170 60 170 C 60 170 0 105 0 60 C 0 27 27 0 60 0 Z" fill="#FFFFFF"/>
    <circle cx="60" cy="60" r="26" fill="#FF0080"/>
  </g>
  ${withText ? `<text x="512" y="880" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="88" fill="#101014" text-anchor="middle">Vapt-Vupt</text>` : ""}
</svg>`;

mkdirSync("assets", { recursive: true });
await sharp(Buffer.from(svg(1024, false))).resize(1024, 1024).png().toFile("assets/icon.png");
await sharp(Buffer.from(svg(1024, true))).resize(2048, 2048).extend({
  top: 342, bottom: 342, left: 0, right: 0, background: "#FF0080",
}).png().toFile("assets/splash.png");
console.log("icon.png + splash.png gerados");