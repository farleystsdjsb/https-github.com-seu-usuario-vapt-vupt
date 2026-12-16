// Componentes visuais do Vapt-Vupt: logo, ícones, mapa simulado, avatar, estrelas.
import React, { useMemo, useRef } from "react";

// ---------------------------------------------------------------- logo
// Símbolo original: dois Vs em movimento (trilha) + marcador de mapa.

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-label="Vapt-Vupt" role="img">
      {/* trilha de movimento: dois Vs com opacidade decrescente */}
      <path d="M4 14 L10 26 L16 14" fill="none" style={{ stroke: "var(--pink)" }} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" opacity="0.35" />
      <path d="M12 14 L18 26 L24 14" fill="none" style={{ stroke: "var(--pink)" }} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" opacity="0.65" />
      {/* marcador de mapa */}
      <path
        d="M34 6c-7.2 0-13 5.6-13 12.6C21 27.4 34 42 34 42s13-14.6 13-23.4C47 11.6 41.2 6 34 6z"
        style={{ fill: "var(--pink)" }}
      />
      {/* V interno no marcador */}
      <path d="M28.5 16.5 L34 25 L39.5 16.5" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Wordmark({ size = 30 }: { size?: number }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <Logo size={size} />
      <span style={{ fontWeight: 800, fontSize: size * 0.62, letterSpacing: -0.5 }}>
        Vapt<span style={{ color: "var(--pink)" }}>-</span>Vupt
      </span>
    </span>
  );
}

// ---------------------------------------------------------------- ícones
function I({ children, size = 22, fill = "none" }: { children: React.ReactNode; size?: number; fill?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}
export const IconHome = (p: { size?: number }) => <I {...p}><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /></I>;
export const IconWork = (p: { size?: number }) => <I {...p}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M3 12h18" /></I>;
export const IconPin = (p: { size?: number }) => <I {...p}><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" /><circle cx="12" cy="10" r="2.6" /></I>;
export const IconCar = (p: { size?: number }) => <I {...p}><path d="M5 11 6.5 6.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11" /><rect x="3" y="11" width="18" height="7" rx="2" /><circle cx="7.5" cy="18" r="1.6" /><circle cx="16.5" cy="18" r="1.6" /></I>;
export const IconStar = ({ size = 18, filled = true }: { size?: number; filled?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
    <path d="m12 2.7 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z" />
  </svg>
);
export const IconChat = (p: { size?: number }) => <I {...p}><path d="M21 12a8 8 0 0 1-8 8H4l2-3.2A8 8 0 1 1 21 12z" /></I>;
export const IconShare = (p: { size?: number }) => <I {...p}><circle cx="6" cy="12" r="2.6" /><circle cx="18" cy="6" r="2.6" /><circle cx="18" cy="18" r="2.6" /><path d="m8.4 10.8 7.2-3.6M8.4 13.2l7.2 3.6" /></I>;
export const IconNav = (p: { size?: number }) => <I {...p}><path d="M12 2 19 21l-7-4.5L5 21z" /></I>;
export const IconMic = (p: { size?: number }) => <I {...p}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></I>;
export const IconExternal = (p: { size?: number }) => <I {...p}><path d="M14 4h6v6" /><path d="M20 4 11 13" /><path d="M19 14v5a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 19V7a1.5 1.5 0 0 1 1.5-1.5H10" /></I>;
export const IconMoon = (p: { size?: number }) => <I {...p}><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" /></I>;
export const IconSun = (p: { size?: number }) => <I {...p}><circle cx="12" cy="12" r="4.2" /><path d="M12 2v2.2M12 19.8V22M2 12h2.2M19.8 12H22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M19.1 4.9l-1.6 1.6M6.5 17.5l-1.6 1.6" /></I>;
export const IconWallet = (p: { size?: number }) => <I {...p}><rect x="3" y="6" width="18" height="14" rx="2.5" /><path d="M3 10h18" /><path d="M16.5 15h.8" /></I>;
export const IconDoc = (p: { size?: number }) => <I {...p}><path d="M6 2.8h8L19 8v13.2H6z" /><path d="M13.5 3v5.5H19" /><path d="M9 13h7M9 16.5h7" /></I>;
export const IconUser = (p: { size?: number }) => <I {...p}><circle cx="12" cy="8" r="4" /><path d="M4.5 21a7.5 7.5 0 0 1 15 0" /></I>;
export const IconClock = (p: { size?: number }) => <I {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.2 2" /></I>;
export const IconRoute = (p: { size?: number }) => <I {...p}><circle cx="6" cy="19" r="2.4" /><circle cx="18" cy="5" r="2.4" /><path d="M8.4 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.6" /></I>;
export const IconX = (p: { size?: number }) => <I {...p}><path d="m6 6 12 12M18 6 6 18" /></I>;
export const IconCheck = (p: { size?: number }) => <I {...p}><path d="m4.5 12.5 5 5 10-11" /></I>;
export const IconPhone = (p: { size?: number }) => <I {...p}><path d="M5 3h4l2 5-2.5 1.5a12 12 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2.2 2A17 17 0 0 1 3 5.2 2 2 0 0 1 5 3z" /></I>;
export const IconShield = (p: { size?: number }) => <I {...p}><path d="M12 2.8 20 6v6c0 5-3.4 8.2-8 9.2C7.4 20.2 4 17 4 12V6z" /><path d="m8.8 12 2.2 2.2 4.2-4.4" /></I>;
export const IconRefresh = (p: { size?: number }) => <I {...p}><path d="M20 11A8 8 0 0 0 6.3 6.3L4 8.5" /><path d="M4 4v4.5h4.5" /><path d="M4 13a8 8 0 0 0 13.7 4.7L20 15.5" /><path d="M20 20v-4.5h-4.5" /></I>;
export const IconPower = (p: { size?: number }) => <I {...p}><path d="M12 3v9" /><path d="M6.3 6.5a8 8 0 1 0 11.4 0" /></I>;
export const IconSearch = (p: { size?: number }) => <I {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></I>;
export const IconTarget = (p: { size?: number }) => <I {...p}><circle cx="12" cy="12" r="7.5" /><circle cx="12" cy="12" r="2.4" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22" /></I>;
export const IconReceipt = (p: { size?: number }) => <I {...p}><path d="M5 3h14v18l-2.3-1.6-2.4 1.6-2.3-1.6L9.7 21l-2.4-1.6L5 21z" /><path d="M9 8h6M9 12h6" /></I>;
export const IconLifebuoy = (p: { size?: number }) => <I {...p}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><path d="m5.6 5.6 3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6" /></I>;

// ---------------------------------------------------------------- avatar
export function Avatar({ name, photo, size = 44 }: { name: string; photo?: string | null; size?: number }) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]!.toUpperCase())
    .join("");
  if (photo) {
    return <img src={photo} alt={name} width={size} height={size} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover" }} />;
  }
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      aria-label={name}
    >
      {initials}
    </span>
  );
}

export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <span className="stars" aria-label={`${value.toFixed(1)} estrelas`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} style={{ color: i <= Math.round(value) ? "var(--pink)" : "var(--muted)" }}>
          <IconStar size={size} filled={i <= Math.round(value)} />
        </span>
      ))}
    </span>
  );
}

// ---------------------------------------------------------------- mapa simulado
// Sem chave externa: SVG com ruas, demanda em degradê, rota e pinos.

const LAT_TOP = -23.5;
const LAT_BOTTOM = -23.66;
const LNG_LEFT = -46.72;
const LNG_RIGHT = -46.58;
const W = 400;
const H = 400;

export function project(lat: number, lng: number): { x: number; y: number } {
  return {
    x: ((lng - LNG_LEFT) / (LNG_RIGHT - LNG_LEFT)) * W,
    y: ((LAT_TOP - lat) / (LAT_TOP - LAT_BOTTOM)) * H,
  };
}
export function unproject(x: number, y: number): { lat: number; lng: number } {
  return {
    lng: LNG_LEFT + (x / W) * (LNG_RIGHT - LNG_LEFT),
    lat: LAT_TOP - (y / H) * (LAT_TOP - LAT_BOTTOM),
  };
}

// Ruas simuladas (algumas ligam pontos reais, outras são grade).
const ROADS: [number, number][][] = [
  [[-23.5615, -46.6555], [-23.5765, -46.6845]], // paulista → faria lima
  [[-23.5615, -46.6555], [-23.5503, -46.6339]], // paulista → sé
  [[-23.5503, -46.6339], [-23.5417, -46.6299]], // sé → mercado
  [[-23.5615, -46.6555], [-23.5874, -46.6576]], // paulista → ibirapuera
  [[-23.5874, -46.6576], [-23.6267, -46.6574]], // ibirapuera → congonhas
  [[-23.5645, -46.6887], [-23.5765, -46.6845]], // pinheiros → faria lima
  [[-23.5453, -46.6379], [-23.5503, -46.6339]], // liberdade → sé
  // grade
  [[-23.52, -46.71], [-23.52, -46.59]],
  [[-23.55, -46.71], [-23.55, -46.59]],
  [[-23.58, -46.71], [-23.58, -46.59]],
  [[-23.61, -46.71], [-23.61, -46.59]],
  [[-23.64, -46.71], [-23.64, -46.59]],
  [[-23.5, -46.7], [-23.66, -46.7]],
  [[-23.5, -46.67], [-23.66, -46.67]],
  [[-23.5, -46.64], [-23.66, -46.64]],
  [[-23.5, -46.61], [-23.66, -46.61]],
];

const HOTSPOTS = [
  { lat: -23.5615, lng: -46.6555, r: 90 }, // Paulista
  { lat: -23.5503, lng: -46.6339, r: 70 }, // Sé
  { lat: -23.5765, lng: -46.6845, r: 60 }, // Faria Lima
];

function pinPath(x: number, y: number, s = 1): string {
  // gota de pino com a ponta em (x, y)
  const w = 11 * s;
  const h = 15 * s;
  return `M ${x} ${y} C ${x - w} ${y - h * 0.9} ${x - w} ${y - h * 1.9} ${x} ${y - h * 1.9} C ${x + w} ${y - h * 1.9} ${x + w} ${y - h * 0.9} ${x} ${y} Z`;
}

export interface MapViewProps {
  pickup?: { lat: number; lng: number } | null;
  dropoff?: { lat: number; lng: number } | null;
  driver?: { lat: number; lng: number; heading?: number } | null;
  me?: { lat: number; lng: number } | null;
  route?: boolean;
  demand?: boolean;
  regions?: { region: string; count: number }[];
  onMapClick?: (lat: number, lng: number) => void;
  className?: string;
  children?: React.ReactNode;
  label?: string;
}

export function MapView({ pickup, dropoff, driver, me, route, demand, regions, onMapClick, className, children, label }: MapViewProps) {
  const svgRef = useRef<SVGSVGElement>(null);

  const routePath = useMemo(() => {
    if (!pickup || !dropoff || !route) return null;
    const a = project(pickup.lat, pickup.lng);
    const b = project(dropoff.lat, dropoff.lng);
    const mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.18;
    const my = (a.y + b.y) / 2 - (b.x - a.x) * 0.18;
    return `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`;
  }, [pickup, dropoff, route]);

  function handleClick(e: React.MouseEvent) {
    if (!onMapClick || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    // approx: o viewBox é quadrado e "slice"; usa a menor dimensão centralizada
    const scale = Math.max(rect.width, rect.height) / W;
    const ox = (rect.width - W * scale) / 2;
    const oy = (rect.height - H * scale) / 2;
    const x = (e.clientX - rect.left - ox) / scale;
    const y = (e.clientY - rect.top - oy) / scale;
    const { lat, lng } = unproject(x, y);
    onMapClick(lat, lng);
  }

  const visibleRegions = (regions ?? []).filter((r) => r.count >= 2);

  return (
    <div className={`map-wrap ${className ?? ""}`}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid slice"
        onClick={handleClick}
        role="img"
        aria-label={label ?? "Mapa simulado de São Paulo"}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", cursor: onMapClick ? "crosshair" : "default" }}
      >
        <defs>
          <radialGradient id="vv-demand" cx="50%" cy="50%" r="50%">
            <stop offset="0%" style={{ stopColor: "var(--pink)" }} stopOpacity="0.5" />
            <stop offset="55%" style={{ stopColor: "var(--pink)" }} stopOpacity="0.28" />
            <stop offset="100%" style={{ stopColor: "var(--pink)" }} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* fundo */}
        <rect x="0" y="0" width={W} height={H} fill="var(--map-bg)" />

        {/* parque (Ibirapuera) */}
        <ellipse cx={project(-23.6, -46.6575).x} cy={project(-23.6, -46.6575).y} rx="34" ry="26" fill="var(--map-park)" />

        {/* ruas */}
        {ROADS.map((road, i) => {
          const pts = road.map(([la, ln]) => project(la, ln));
          return (
            <polyline
              key={i}
              points={pts.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke="var(--map-road)"
              strokeWidth={i < 7 ? 5 : 2.5}
              strokeLinecap="round"
            />
          );
        })}

        {/* demanda em degradê */}
        {demand &&
          HOTSPOTS.map((h, i) => {
            const p = project(h.lat, h.lng);
            return <circle key={i} cx={p.x} cy={p.y} r={h.r} fill="url(#vv-demand)" />;
          })}

        {/* rota */}
        {routePath && (
          <>
            <path d={routePath} fill="none" stroke="var(--card)" strokeWidth="9" strokeLinecap="round" opacity="0.9" />
            <path d={routePath} fill="none" stroke="var(--pink)" strokeWidth="5" strokeLinecap="round" />
          </>
        )}

        {/* pino de embarque */}
        {pickup && (
          <g>
            <path d={pinPath(project(pickup.lat, pickup.lng).x, project(pickup.lat, pickup.lng).y)} fill="var(--ink)" />
            <circle cx={project(pickup.lat, pickup.lng).x} cy={project(pickup.lat, pickup.lng).y - 13} r="4" fill="var(--card)" />
          </g>
        )}
        {/* pino de destino */}
        {dropoff && (
          <g>
            <path d={pinPath(project(dropoff.lat, dropoff.lng).x, project(dropoff.lat, dropoff.lng).y)} fill="var(--pink)" />
            <circle cx={project(dropoff.lat, dropoff.lng).x} cy={project(dropoff.lat, dropoff.lng).y - 13} r="4" fill="var(--card)" />
          </g>
        )}

        {/* posição do motorista */}
        {driver && (
          <g transform={`translate(${project(driver.lat, driver.lng).x} ${project(driver.lat, driver.lng).y})`}>
            <circle r="14" fill="var(--pink)" opacity="0.25" />
            <circle r="9" fill="var(--ink)" />
            <g transform={`rotate(${driver.heading ?? 0})`}>
              <path d="M 0 -5.5 L 4 4 L 0 1.8 L -4 4 Z" fill="var(--pink)" />
            </g>
          </g>
        )}

        {/* minha posição */}
        {me && (
          <g transform={`translate(${project(me.lat, me.lng).x} ${project(me.lat, me.lng).y})`}>
            <circle r="12" fill="var(--pink)" opacity="0.3">
              <animate attributeName="r" values="9;14;9" dur="2.4s" repeatCount="indefinite" />
            </circle>
            <circle r="6" fill="var(--pink)" stroke="var(--card)" strokeWidth="2.5" />
          </g>
        )}
      </svg>

      {/* legenda de demanda */}
      {demand && (
        <div className="map-legend" aria-hidden>
          <span>menor</span>
          <span className="map-legend-bar" />
          <span>maior demanda</span>
        </div>
      )}

      {/* agregação por região (oculta áreas sem dados suficientes) */}
      {visibleRegions.length > 0 && (
        <div className="map-regions">
          {visibleRegions.map((r) => (
            <span key={r.region} className="chip chip-region">
              {r.region} · {r.count}
            </span>
          ))}
        </div>
      )}

      {children}
    </div>
  );
}