// Cliente HTTP do Vapt-Vupt (web). Token em localStorage; erros com .status/.data.
import type {
  User, Vehicle, DriverDocument, Quote, Ride, Offer, Payment, Message,
  TripEvent, Rating, Ticket, Payout, Tariff, AuditEntry, EarningsRow,
} from "@shared/types";

export interface Place { id: string; label: string; region: string; lat: number; lng: number }

export interface RideDetail {
  ride: Ride;
  passenger: { id: number; name: string; photo: string | null; rating: number } | null;
  driver: { id: number; name: string; photo: string | null; rating: number; rides_count: number } | null;
  vehicle: Vehicle | null;
  payment: Payment | null;
  events: TripEvent[];
  messages: Message[];
  offers: Offer[];
  ratings: Rating[];
  share: { token: string; url: string; expires_at: string } | null;
  driverPosition: { lat: number; lng: number; etaMin: number } | null;
}

export interface MeResponse {
  user: User & { blocked?: number };
  vehicle: Vehicle | null;
  documents: DriverDocument[];
  activeRide: Ride | null;
  offers: Offer[];
}

export interface Config {
  demoMode: boolean;
  offerTtlSec: number;
  cancelFee: number;
  codeMaxAttempts: number;
  demoCode: string;
  city: string;
}

const TOKEN_KEY = "vv_token";
const APP_KEY = "vv_app";

/** Qual app é este (passenger | driver | admin | ""): o servidor restringe o login por papel.
 *  No instalador vem do build (VITE_DEFAULT_ROLE); no site, o link `?app=admin|passageiro|motorista`
 *  escolhe e fica memorizado neste navegador. */
function initialAppId(): string {
  const fromBuild = ((import.meta.env.VITE_DEFAULT_ROLE as string | undefined) ?? "").toLowerCase();
  if (fromBuild) return fromBuild;
  const q = (new URLSearchParams(window.location.search).get("app") ?? "").trim().toLowerCase();
  if (q === "admin" || q === "painel") return "admin";
  if (q === "passageiro" || q === "passenger") return "passenger";
  if (q === "motorista" || q === "driver") return "driver";
  if (q === "app" || q === "completo") {
    localStorage.setItem(APP_KEY, "");
    return "";
  }
  const saved = (localStorage.getItem(APP_KEY) ?? "").toLowerCase();
  return saved === "passenger" || saved === "driver" || saved === "admin" ? saved : "";
}
export const APP_ID: string = initialAppId();
if (APP_ID) localStorage.setItem(APP_KEY, APP_ID);

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(t: string | null) {
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(message: string, status: number, data: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

// Modo híbrido: com servidor hospedado definido (APKs), usa sempre o Render —
// quando o plano free dorme, a primeira chamada demora ~50 s para acordar e o
// fetch espera a resposta (callOn ainda re-tenta 3x e avisa se estiver sem internet).
// Sem VITE_API_BASE (desktop/web local), usa o servidor embutido (BASE vazia).
const RENDER_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined) ?? "";
const BASE_KEY = "vv_api_base";
let BASE: string = localStorage.getItem(BASE_KEY) ?? RENDER_BASE;
let baseDecidida = false;

/** Decide a base da API: hospedada (se definida) ou local. */
export async function ensureBase(): Promise<string> {
  if (baseDecidida) return BASE;
  baseDecidida = true;
  BASE = RENDER_BASE || "";
  localStorage.setItem(BASE_KEY, BASE);
  return BASE;
}

/** BASE atual (para mensagens de erro). */
export function apiBase(): string {
  return BASE;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function callOn<T>(base: string, method: string, path: string, body?: unknown): Promise<T> {
  const token = getToken();
  let r: Response;
  // Re-tenta até 3x: o plano free do Render dorme e a primeira chamada demora a acordar o servidor.
  for (let attempt = 1; ; attempt++) {
    try {
      r = await fetch(`${base}${path}`, {
        method,
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(APP_ID ? { "x-vv-app": APP_ID } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      break;
    } catch (e) {
      if (attempt >= 3) {
        throw new ApiError(
          "Sem conexão com o servidor. Verifique a internet e tente de novo (o servidor pode estar acordando).",
          0,
          null
        );
      }
      await sleep(1500 * attempt);
    }
  }
  let data: unknown = null;
  try {
    data = await r.json();
  } catch {
    /* sem corpo */
  }
  if (!r.ok) {
    const msg = (data as { error?: string } | null)?.error ?? `Erro ${r.status}`;
    throw new ApiError(msg, r.status, data);
  }
  return data as T;
}

export async function call<T = unknown>(
  method: string,
  path: string,
  body?: unknown
): Promise<T> {
  const base = await ensureBase();
  try {
    return await callOn<T>(base, method, path, body);
  } catch (e) {
    // Se o hospedado falhou de vez e estávamos nele, tenta o local uma vez (modo híbrido).
    if (base === RENDER_BASE && RENDER_BASE !== "" && e instanceof ApiError && e.status === 0) {
      BASE = "";
      localStorage.setItem(BASE_KEY, BASE);
      return await callOn<T>(BASE, method, path, body);
    }
    throw e;
  }
}

export const api = {
  get: <T,>(p: string) => call<T>("GET", p),
  post: <T,>(p: string, b?: unknown) => call<T>("POST", p, b),
  put: <T,>(p: string, b?: unknown) => call<T>("PUT", p, b),
  del: <T,>(p: string) => call<T>("DELETE", p),
};

/** SSE: reconecta sozinho; chama onEvent para cada mensagem. */
export function openEvents(onEvent: (ev: unknown) => void): () => void {
  let es: EventSource | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function connect() {
    const token = getToken();
    if (!token) return;
    const base = await ensureBase();
    es = new EventSource(`${base}/api/events?token=${token}`);
    es.onmessage = (m) => {
      try {
        onEvent(JSON.parse(m.data));
      } catch {
        /* ignora */
      }
    };
    es.onerror = () => {
      es?.close();
      timer = setTimeout(connect, 2000);
    };
  }
  connect();
  return () => {
    clearTimeout(timer);
    es?.close();
  };
}

export function fmtBRL(n: number): string {
  return (n ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso.includes("T") ? iso : iso.replace(" ", "T") + (iso.includes("Z") ? "" : "Z"));
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso.includes("T") ? iso : iso.replace(" ", "T") + (iso.includes("Z") ? "" : "Z"));
  return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export const STATUS_LABEL: Record<string, string> = {
  searching: "Buscando motorista",
  search_expired: "Ninguém aceitou",
  accepted: "Motorista a caminho",
  driver_arrived: "Motorista chegou",
  code_validated: "Código validado",
  in_progress: "Em viagem",
  completed: "Concluída",
  cancelled: "Cancelada",
};

export const PAYMENT_LABEL: Record<string, string> = {
  pix: "Pix",
  card: "Cartão tokenizado",
  cash: "Dinheiro",
};

export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  pending: "Pendente",
  paid: "Pago",
  failed: "Falhou",
  refunded: "Estornado",
  received_cash: "Dinheiro recebido",
};

export type { User, Vehicle, DriverDocument, Quote, Ride, Offer, Payment, Message, Ticket, Payout, Tariff, AuditEntry, EarningsRow };