import express, { type Request, type Response, type NextFunction } from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getOne, getAll, runSql, migrate, seed, resetDatabase, STORAGE_DIR, setting, dbKind } from "./db.js";
import { ensureBucket, storageMode, storagePut, storageRead } from "./storage.js";
import { PLACES, round2 } from "./geo.js";
import { subscribe } from "./realtime.js";
import { advanceAll, driverPosition } from "./sim.js";
import * as D from "./domain.js";
import { sendRecovery } from "./notify.js";
import type { Ride, User, Vehicle, DriverDocument } from "../shared/types.js";

export const DEMO_CODE = "123456";

/** E-mail dono do Painel ADM (env opcional; padrão é o e-mail do Farley). */
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL ?? "farleyevolucao@gmail.com").trim().toLowerCase();
const ROLE_LABEL: Record<string, string> = { passenger: "Passageiro", driver: "Motorista", admin: "Administração" };
const ROLE_APP: Record<string, string> = { passenger: "Vapt-Vupt Passageiro", driver: "Vapt-Vupt Motorista", admin: "Vapt-Vupt Painel ADM" };

/** Cada app só aceita o seu papel; o Painel ADM só aceita o administrador (e-mail ou usuário farley). null = liberado. */
function appAccess(
  appId: string,
  user: { role: string; email: string | null; username?: string | null }
): string | null {
  if (appId === "admin") {
    // O usuário farley sempre entra — assim a troca de e-mail nunca tranca o painel.
    const ok =
      String(user.email ?? "").trim().toLowerCase() === ADMIN_EMAIL ||
      String(user.username ?? "").trim().toLowerCase() === "farley";
    return ok ? null : `Este painel só aceita o administrador (${ADMIN_EMAIL}).`;
  }
  if (appId === "passenger" || appId === "driver")
    return user.role !== appId
      ? `Esta conta é de ${ROLE_LABEL[user.role] ?? user.role}. Use o ${ROLE_APP[user.role] ?? "app certo"}.`
      : null;
  return null;
}

const app = express();
app.use(express.json());
// CORS: os APKs rodam em localhost dentro do WebView e chamam a API hospedada (outra origem).
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin ?? "*");
  res.setHeader("Access-Control-Allow-Headers", "content-type, authorization, x-vv-app");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
});

// Envolve handlers assíncronos: erros caem no middleware de erro do Express 4.
type Handler = (req: Request, res: Response) => unknown | Promise<unknown>;
function h(fn: Handler): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

// ---------------------------------------------------------------- auth

function tokenOf(req: Request): string | undefined {
  const hdr = req.headers.authorization;
  const t = hdr?.startsWith("Bearer ") ? hdr.slice(7) : undefined;
  return t ?? (req.query.token as string) ?? (req.body?.token as string) ?? undefined;
}

function auth(req: Request, res: Response, next: NextFunction) {
  void (async () => {
    const token = tokenOf(req);
    const row = token
      ? await getOne<User & { user_id: number }>(
          "SELECT s.user_id, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?",
          token
        )
      : undefined;
    if (!row) return res.status(401).json({ error: "Sessão inválida." });
    if (row.blocked) return res.status(403).json({ error: "Usuário bloqueado." });
    const accessErr = appAccess(String(req.headers["x-vv-app"] ?? "").toLowerCase(), row);
    if (accessErr) return res.status(401).json({ error: accessErr });
    (res as Response & { user?: User }).user = row;
    next();
  })().catch(next);
}

function adminOnly(req: Request, res: Response, next: NextFunction) {
  auth(req, res, () => {
    if (me(res).role !== "admin") return res.status(403).json({ error: "Acesso restrito ao painel." });
    next();
  });
}

function driverOnly(req: Request, res: Response, next: NextFunction) {
  auth(req, res, () => {
    if (me(res).role !== "driver") return res.status(403).json({ error: "Acesso restrito a motoristas." });
    next();
  });
}

const me = (res: Response) => (res as Response & { user: User }).user;

// Arquivos privados (documentos e fotos) — fora da raiz web; disco local ou Supabase Storage.
app.get(
  "/files/:name",
  h(async (req, res) => {
    const name = path.basename(String(req.params.name));
    const f = await storageRead(name);
    if (!f) return res.status(404).json({ error: "Arquivo não encontrado." });
    res.setHeader("Content-Type", f.contentType);
    res.setHeader("Cache-Control", "private, max-age=60");
    res.send(f.body);
  })
);

app.post(
  "/api/auth/login",
  h(async (req, res) => {
    const { user: ident, password, phone, code, name } = req.body as {
      user?: string; password?: string; phone?: string; code?: string; name?: string;
    };
    let user: (User & { password?: string }) | undefined;
    if (ident) {
      // login normal: usuário ou e-mail + senha
      if (!password) return res.status(400).json({ error: "Informe a senha." });
      const who = String(ident).trim().toLowerCase();
      user = await getOne<User & { password?: string }>(
        "SELECT * FROM users WHERE lower(username) = ? OR lower(email) = ?",
        who,
        who
      );
      if (!user) return res.status(401).json({ error: "Usuário não encontrado." });
      if (user.password !== password) return res.status(401).json({ error: "Senha incorreta." });
    } else if (phone) {
      // compatibilidade: telefone + código (legado / demonstração)
      if (code !== DEMO_CODE)
        return res.status(401).json({ error: "Código incorreto. (Demonstração: use 123456.)" });
      user = await D.userByPhone(phone);
      if (!user) {
        const r = await runSql("INSERT INTO users (phone, name, role) VALUES (?, ?, 'passenger')", phone, name?.trim() || "Passageiro Vapt-Vupt");
        user = (await D.getUser(Number(r.lastInsertRowid)))!;
      }
    } else {
      return res.status(400).json({ error: "Informe o usuário ou o telefone." });
    }
    if (user.blocked) return res.status(403).json({ error: "Usuário bloqueado." });
    // Cada app só aceita o seu papel; o Painel ADM só aceita o e-mail do administrador.
    const accessErr2 = appAccess(String(req.headers["x-vv-app"] ?? "").toLowerCase(), user);
    if (accessErr2) return res.status(403).json({ error: accessErr2 });
    const token = crypto.randomUUID();
    await runSql("INSERT INTO sessions (token, user_id) VALUES (?, ?)", token, user.id);
    const { password: _pw, ...safe } = user as User & { password?: string };
    res.json({ token, user: safe });
  })
);

// ------------------------------------------------- recuperação de senha
// Código de 6 dígitos, validade de 15 minutos, enviado de verdade:
// e-mail pelo Resend e WhatsApp pelo CallMeBot (server/notify.ts).
// A tela também mostra o código como reserva, sem depender de canal algum.
const RESET_TTL_MS = 15 * 60 * 1000;

app.post(
  "/api/auth/forgot",
  h(async (req, res) => {
    const { user: ident } = req.body as { user?: string };
    const who = String(ident ?? "").trim().toLowerCase();
    if (!who) return res.status(400).json({ error: "Informe o usuário ou e-mail." });
    const user = await getOne<User & { password?: string }>(
      "SELECT * FROM users WHERE lower(username) = ? OR lower(email) = ?",
      who,
      who
    );
    if (!user) return res.status(404).json({ error: "Não achei essa conta. Confira o usuário ou e-mail." });
    const code = String(Math.floor(100000 + Math.random() * 900000));
    await runSql(
      "UPDATE users SET reset_code = ?, reset_code_at = datetime('now') WHERE id = ?",
      code,
      user.id
    );
    const channels = await sendRecovery(
      { name: user.name, email: user.email ?? null, phone: user.phone ?? null },
      code
    );
    res.json({ sent: true, email: user.email ?? user.username, phone: user.phone ?? null, username: user.username, code, channels });
  })
);

app.post(
  "/api/auth/reset",
  h(async (req, res) => {
    const { user: ident, code, password } = req.body as { user?: string; code?: string; password?: string };
    const who = String(ident ?? "").trim().toLowerCase();
    if (!who) return res.status(400).json({ error: "Informe o usuário ou e-mail." });
    const user = await getOne<User & { password?: string; reset_code?: string | null; reset_code_at?: string | null }>(
      "SELECT * FROM users WHERE lower(username) = ? OR lower(email) = ?",
      who,
      who
    );
    if (!user?.reset_code || user.reset_code !== String(code ?? "").trim())
      return res.status(422).json({ error: "Código incorreto. Confira e tente de novo." });
    const raw = String(user.reset_code_at ?? "");
    // datetime('now') guarda UTC como "AAAA-MM-DD HH:MM:SS"; aceita também ISO completo.
    const at = raw ? new Date(raw.includes("T") ? raw : raw.replace(" ", "T") + "Z").getTime() : 0;
    if (!at || Number.isNaN(at) || Date.now() - at > RESET_TTL_MS)
      return res.status(422).json({ error: "Código expirou (15 min). Peça outro." });
    if (!password || password.length < 6)
      return res.status(422).json({ error: "A senha nova precisa de pelo menos 6 caracteres." });
    await runSql("UPDATE users SET password = ?, reset_code = NULL, reset_code_at = NULL WHERE id = ?", password, user.id);
    await runSql("INSERT INTO audit (actor_id, action, data) VALUES (?, 'senha_redefinida', ?)", user.id, JSON.stringify({ via: "codigo" }));
    res.json({ ok: true });
  })
);

app.post(
  "/api/auth/signup",
  h(async (req, res) => {
    const { user: ident, password, name, phone, role, vehicle } = req.body as {
      user?: string; password?: string; name?: string; phone?: string;
      role?: string; vehicle?: { model?: string; color?: string; plate?: string };
    };
    const who = (ident ?? "").trim().toLowerCase();
    if (!who || !password || !name?.trim())
      return res.status(400).json({ error: "Preencha usuário, senha e nome." });
    if (await getOne("SELECT id FROM users WHERE lower(username) = ? OR lower(email) = ?", who, who))
      return res.status(409).json({ error: "Esse usuário já existe. Tente outro." });
    const newRole = role === "driver" || role === "admin" ? role : "passenger";
    const ph = phone?.trim() || `+55 ${Math.floor(100000000 + Math.random() * 899999999)}`;
    const r = await runSql(
      "INSERT INTO users (phone, name, role, username, email, password) VALUES (?, ?, ?, ?, ?, ?)",
      ph, name.trim(), newRole, who, `${who}@vaptvupt.com.br`, password
    );
    const uid = Number(r.lastInsertRowid);
    if (newRole === "driver") {
      const v = vehicle ?? {};
      if (v.model?.trim() && v.color?.trim() && v.plate?.trim())
        await runSql(
          "INSERT INTO vehicles (user_id, model, color, plate) VALUES (?, ?, ?, ?)",
          uid, v.model.trim(), v.color.trim(), v.plate.trim().toUpperCase()
        );
      // modo demonstração aprova CNH/CRLV na hora; produção deixa pendente para o painel
      const st = (await setting("demo_mode", "1")) === "1" ? "approved" : "pending";
      const when = new Date().toISOString();
      for (const kind of ["cnh", "crlv", "selfie", "vehicle_doc"])
        await runSql(
          "INSERT INTO documents (user_id, kind, file_path, status, reviewed_at) VALUES (?, ?, ?, ?, ?)",
          uid, kind, `storage/doc-${uid}-${kind}.jpg`, st, st === "approved" ? when : null
        );
    }
    const user = (await D.getUser(uid))!;
    const token = crypto.randomUUID();
    await runSql("INSERT INTO sessions (token, user_id) VALUES (?, ?)", token, user.id);
    const { password: _pw2, ...safeUser } = user as User & { password?: string };
    res.json({ token, user: safeUser });
  })
);

app.post(
  "/api/auth/logout",
  auth,
  h(async (req, res) => {
    await runSql("DELETE FROM sessions WHERE token = ?", tokenOf(req) ?? "");
    res.json({ ok: true });
  })
);

app.get(
  "/api/me",
  auth,
  h(async (req, res) => {
    const u = me(res);
    const vehicle = await getOne<Vehicle>("SELECT * FROM vehicles WHERE user_id = ?", u.id);
    const documents = (await getAll<DriverDocument>(
      "SELECT * FROM documents WHERE user_id = ? ORDER BY id", u.id
    )) as DriverDocument[];
    const active = (await D.activeRideForUser(u.id)) ?? null;
    const offers = u.role === "driver" ? await D.pendingOffersForDriver(u.id) : [];
    res.json({ user: u, vehicle: vehicle ?? null, documents, activeRide: active, offers });
  })
);

// ------------------------------------------------ conta do próprio usuário

// Trocar a própria senha (logado, informando a atual).
app.post(
  "/api/me/password",
  auth,
  h(async (req, res) => {
    const { current, next } = req.body as { current?: string; next?: string };
    const u = me(res);
    if (!next || next.length < 6)
      return res.status(422).json({ error: "A senha nova precisa de pelo menos 6 caracteres." });
    const row = await getOne<{ password: string | null }>("SELECT password FROM users WHERE id = ?", u.id);
    if ((row?.password ?? "") !== (current ?? ""))
      return res.status(422).json({ error: "Senha atual incorreta." });
    await runSql("UPDATE users SET password = ? WHERE id = ?", next, u.id);
    await runSql("INSERT INTO audit (actor_id, action, data) VALUES (?, 'senha_trocada', ?)", u.id, JSON.stringify({}));
    res.json({ ok: true });
  })
);

// Trocar o próprio e-mail — a recuperação de senha usa este e-mail.
app.post(
  "/api/me/email",
  auth,
  h(async (req, res) => {
    const { email } = req.body as { email?: string };
    const em = String(email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em))
      return res.status(422).json({ error: "E-mail inválido." });
    const u = me(res);
    const dup = await getOne<{ id: number }>("SELECT id FROM users WHERE lower(email) = ? AND id != ?", em, u.id);
    if (dup) return res.status(409).json({ error: "Esse e-mail já está em uso." });
    await runSql("UPDATE users SET email = ? WHERE id = ?", em, u.id);
    await runSql("INSERT INTO audit (actor_id, action, data) VALUES (?, 'email_trocado', ?)", u.id, JSON.stringify({ de: u.email, para: em }));
    res.json({ ok: true, email: em });
  })
);

// Trocar o próprio telefone — é o número que recebe o código pelo WhatsApp.
app.post(
  "/api/me/phone",
  auth,
  h(async (req, res) => {
    const { phone } = req.body as { phone?: string };
    const ph = String(phone ?? "").trim();
    const digits = ph.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 13)
      return res.status(422).json({ error: "Telefone inválido. Use DDD + número, ex: (11) 94444-0004." });
    const u = me(res);
    const dup = await getOne<{ id: number }>("SELECT id FROM users WHERE phone = ? AND id != ?", ph, u.id);
    if (dup) return res.status(409).json({ error: "Esse telefone já está em uso." });
    await runSql("UPDATE users SET phone = ? WHERE id = ?", ph, u.id);
    await runSql("INSERT INTO audit (actor_id, action, data) VALUES (?, 'telefone_trocado', ?)", u.id, JSON.stringify({ de: u.phone, para: ph }));
    res.json({ ok: true, phone: ph });
  })
);

app.get("/api/places", h(async (_req, res) => res.json(PLACES)));

// categorias e tarifas públicas (para o passageiro escolher antes de confirmar)
app.get(
  "/api/categories",
  h(async (_req, res) => {
    const city = await setting("city", "São Paulo");
    const cats = (await D.listTariffs())
      .filter((t) => t.city === city)
      .map((t) => ({ category: t.category, flag: t.flag, per_km: t.per_km, per_min: t.per_min, minimum: t.minimum }));
    res.json(cats);
  })
);

// tempo real
app.get("/api/events", h(async (req, res) => {
  const token = tokenOf(req);
  const row = token ? await getOne<{ user_id: number }>("SELECT user_id FROM sessions WHERE token = ?", token) : undefined;
  if (!row) return res.status(401).json({ error: "Sessão inválida." });
  subscribe(row.user_id, res);
}));

// ---------------------------------------------------------------- corrida: detalhe

async function rideDetail(ride: Ride) {
  const passenger = await D.getUser(ride.passenger_id);
  const driver = ride.driver_id ? await D.getUser(ride.driver_id) : null;
  const vehicle = driver
    ? ((await getOne<Vehicle>("SELECT * FROM vehicles WHERE user_id = ?", driver.id)) ?? null)
    : null;
  return {
    ride,
    passenger: passenger && { id: passenger.id, name: passenger.name, photo: passenger.photo, rating: passenger.rating },
    driver: driver && { id: driver.id, name: driver.name, photo: driver.photo, rating: driver.rating, rides_count: driver.rides_count },
    vehicle,
    payment: (await D.getPayment(ride.id)) ?? null,
    events: await D.rideEvents(ride.id),
    messages: await D.rideMessages(ride.id),
    offers: await D.offersForRide(ride.id),
    ratings: await D.rideRatings(ride.id),
    share: (await D.activeShare(ride.id)) ?? null,
    driverPosition: await driverPosition(ride),
  };
}

app.get(
  "/api/rides/history",
  auth,
  h(async (req, res) => {
    const u = me(res);
    const rows = await getAll<Ride>(
      `SELECT * FROM rides WHERE (passenger_id = ? OR driver_id = ?)
         AND status IN ('completed','cancelled') ORDER BY id DESC LIMIT 50`,
      u.id,
      u.id
    );
    res.json(
      await Promise.all(
        rows.map(async (r) => ({ ...r, detail: await rideDetail(r) }))
      )
    );
  })
);

app.get(
  "/api/rides/active",
  auth,
  h(async (req, res) => {
    const u = me(res);
    const ride = await D.activeRideForUser(u.id);
    res.json(ride ? await rideDetail(ride) : null);
  })
);

app.get(
  "/api/rides/:id",
  auth,
  h(async (req, res) => {
    const ride = await D.getRide(Number(req.params.id));
    if (!ride) return res.status(404).json({ error: "Corrida não encontrada." });
    res.json(await rideDetail(ride));
  })
);

// ---------------------------------------------------------------- cotação e criação

app.post(
  "/api/quotes",
  auth,
  h(async (req, res) => {
    const { pickup, dropoff, category } = req.body as {
      pickup: { label: string; lat: number; lng: number };
      dropoff: { label: string; lat: number; lng: number };
      category?: string;
    };
    try {
      const quote = await D.createQuote({
        passengerId: me(res).id,
        pickup,
        dropoff,
        category: category ?? "economico",
      });
      res.json(quote);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  })
);

app.post(
  "/api/rides",
  auth,
  h(async (req, res) => {
    const { quoteId, paymentMethod, reference } = req.body as {
      quoteId: number;
      paymentMethod: "pix" | "card" | "cash";
      reference?: string;
    };
    try {
      const ride = await D.createRide({ quoteId, passengerId: me(res).id, paymentMethod, reference });
      res.json(await rideDetail(ride));
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  })
);

app.post(
  "/api/rides/:id/retry",
  auth,
  h(async (req, res) => {
    const ride = await D.getRide(Number(req.params.id));
    if (!ride || ride.passenger_id !== me(res).id) return res.status(404).json({ error: "Corrida não encontrada." });
    try {
      await D.retrySearch(ride.id);
      res.json(await rideDetail((await D.getRide(ride.id))!));
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  })
);

app.post(
  "/api/rides/:id/cancel",
  auth,
  h(async (req, res) => {
    const ride = await D.getRide(Number(req.params.id));
    if (!ride) return res.status(404).json({ error: "Corrida não encontrada." });
    const u = me(res);
    if (ride.passenger_id !== u.id && ride.driver_id !== u.id)
      return res.status(403).json({ error: "Sem acesso." });
    try {
      const { ride: updated, fee } = await D.cancelRide(ride.id, u.id, (req.body?.reason as string) ?? null);
      res.json({ ride: updated, fee, detail: await rideDetail(updated) });
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  })
);

app.get(
  "/api/rides/:id/cancel-fee",
  auth,
  h(async (req, res) => {
    res.json({ fee: await D.cancelFeeNow(Number(req.params.id)) });
  })
);

app.post(
  "/api/rides/:id/code",
  auth,
  h(async (req, res) => {
    const r = await D.validateCode(Number(req.params.id), me(res).id, String(req.body?.code ?? ""));
    if (!r.ok) return res.status(422).json(r);
    res.json(await rideDetail((await D.getRide(Number(req.params.id)))!));
  })
);

app.post(
  "/api/rides/:id/messages",
  auth,
  h(async (req, res) => {
    const ride = await D.getRide(Number(req.params.id));
    if (!ride) return res.status(404).json({ error: "Corrida não encontrada." });
    const msg = await D.addMessage(ride.id, me(res).id, String(req.body?.body ?? "").slice(0, 500));
    res.json(msg);
  })
);

app.post(
  "/api/rides/:id/rate",
  auth,
  h(async (req, res) => {
    const ride = await D.getRide(Number(req.params.id));
    if (!ride || ride.status !== "completed") return res.status(400).json({ error: "Corrida não concluída." });
    const u = me(res);
    const toId = ride.passenger_id === u.id ? ride.driver_id! : ride.passenger_id;
    const stars = Number(req.body?.stars);
    if (!stars || stars < 1 || stars > 5) return res.status(400).json({ error: "Notas de 1 a 5." });
    await D.addRating(ride.id, u.id, toId, stars, (req.body?.comment as string) ?? null);
    res.json(await rideDetail(ride));
  })
);

app.post(
  "/api/rides/:id/share",
  auth,
  h(async (req, res) => {
    const ride = await D.getRide(Number(req.params.id));
    if (!ride) return res.status(404).json({ error: "Corrida não encontrada." });
    const existing = await D.activeShare(ride.id);
    if (existing) return res.json({ token: existing.token, url: `/c/${existing.token}` });
    res.json(await D.createShare(ride.id));
  })
);

app.delete(
  "/api/rides/:id/share",
  auth,
  h(async (req, res) => {
    await D.revokeShare(Number(req.params.id));
    res.json({ ok: true });
  })
);

app.get(
  "/api/share/:token",
  h(async (req, res) => {
    const ride = await D.shareByToken(req.params.token);
    if (!ride) return res.status(404).json({ error: "Link expirado ou revogado." });
    res.json({
      ride: {
        pickup_label: ride.pickup_label,
        dropoff_label: ride.dropoff_label,
        status: ride.status,
        passenger: (await D.getUser(ride.passenger_id))?.name,
      },
    });
  })
);

// ---------------------------------------------------------------- motorista

app.post(
  "/api/driver/online",
  driverOnly,
  h(async (req, res) => {
    const { lat, lng } = req.body as { lat?: number; lng?: number };
    const u = me(res);
    const r = await D.goOnline(u.id, lat ?? u.last_lat ?? -23.5615, lng ?? u.last_lng ?? -46.6555);
    if (!r.ok) return res.status(422).json(r);
    res.json({ ok: true });
  })
);

app.post(
  "/api/driver/offline",
  driverOnly,
  h(async (req, res) => {
    await D.goOffline(me(res).id);
    res.json({ ok: true });
  })
);

app.get(
  "/api/driver/offers",
  driverOnly,
  h(async (req, res) => {
    res.json(await D.pendingOffersForDriver(me(res).id));
  })
);

app.post(
  "/api/driver/offers/:id/accept",
  driverOnly,
  h(async (req, res) => {
    const r = await D.acceptOffer(Number(req.params.id), me(res).id);
    if (!r.ok) return res.status(409).json(r);
    res.json(await rideDetail(r.ride!));
  })
);

app.post(
  "/api/driver/offers/:id/decline",
  driverOnly,
  h(async (req, res) => {
    await D.declineOffer(Number(req.params.id), me(res).id);
    res.json({ ok: true });
  })
);

app.post(
  "/api/driver/rides/:id/arrived",
  driverOnly,
  h(async (req, res) => {
    try {
      res.json(await rideDetail(await D.markArrived(Number(req.params.id), me(res).id)));
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  })
);

app.post(
  "/api/driver/rides/:id/start",
  driverOnly,
  h(async (req, res) => {
    try {
      res.json(await rideDetail(await D.startRide(Number(req.params.id), me(res).id)));
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  })
);

app.post(
  "/api/driver/rides/:id/complete",
  driverOnly,
  h(async (req, res) => {
    try {
      res.json(await rideDetail(await D.completeRide(Number(req.params.id), me(res).id)));
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  })
);

app.post(
  "/api/driver/rides/:id/code-resend",
  driverOnly,
  h(async (req, res) => {
    res.json(await rideDetail(await D.resendCode(Number(req.params.id), me(res).id)));
  })
);

app.post(
  "/api/driver/rides/:id/cash",
  driverOnly,
  h(async (req, res) => {
    try {
      res.json({ payment: await D.markCashReceived(Number(req.params.id), me(res).id) });
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  })
);

app.get(
  "/api/driver/earnings",
  driverOnly,
  h(async (req, res) => {
    const period = req.query.period === "week" ? "week" : "day";
    const since =
      period === "week"
        ? new Date(Date.now() - 7 * 86400e3).toISOString()
        : new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
    res.json({ period, ...(await D.earnings(me(res).id, since)) });
  })
);

app.post(
  "/api/driver/documents",
  driverOnly,
  h(async (req, res) => {
    const kind = req.body?.kind as unknown as DriverDocument["kind"];
    if (!["cnh", "crlv", "selfie", "vehicle_doc"].includes(kind))
      return res.status(400).json({ error: "Tipo de documento inválido." });
    const u = me(res);
    // "upload" privado: grava no armazenamento (disco local ou Supabase Storage)
    const key = `doc-${u.id}-${kind}-${Date.now()}.jpg`;
    await storagePut(key, `documento ${kind} simulado de ${u.name}`, "image/jpeg");
    await runSql(
      "INSERT INTO documents (user_id, kind, file_path, status) VALUES (?,?,?,'pending')",
      u.id, kind, `storage/${key}`
    );
    const docs = await getAll<DriverDocument>("SELECT * FROM documents WHERE user_id = ? ORDER BY id", u.id);
    res.json(docs);
  })
);

// ---------------------------------------------------------------- pagamentos (provedor simulado)

app.post(
  "/api/rides/:id/payment-event",
  auth,
  h(async (req, res) => {
    const ride = await D.getRide(Number(req.params.id));
    if (!ride) return res.status(404).json({ error: "Corrida não encontrada." });
    const event = req.body?.event as "paid" | "failed" | "refunded";
    const eventId = (req.body?.event_id as string) ?? crypto.randomUUID();
    try {
      const r = await D.recordPaymentEvent(ride.id, eventId, event);
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  })
);

// ---------------------------------------------------------------- chamados

app.post(
  "/api/tickets",
  auth,
  h(async (req, res) => {
    const { kind, subject, body, rideId } = req.body as {
      kind: "help" | "lost_item" | "dispute" | "incident";
      subject: string;
      body: string;
      rideId?: number;
    };
    const r = await runSql(
      "INSERT INTO tickets (user_id, ride_id, kind, subject, body) VALUES (?,?,?,?,?)",
      me(res).id, rideId ?? null, kind, subject, body
    );
    res.json({ id: Number(r.lastInsertRowid) });
  })
);

app.get(
  "/api/tickets",
  auth,
  h(async (req, res) => {
    const u = me(res);
    const rows =
      u.role === "admin"
        ? await getAll("SELECT * FROM tickets ORDER BY id DESC")
        : await getAll("SELECT * FROM tickets WHERE user_id = ? ORDER BY id DESC", u.id);
    res.json(rows);
  })
);

// ---------------------------------------------------------------- admin

app.get(
  "/api/admin/overview",
  adminOnly,
  h(async (_req, res) => {
    const count = async (sql: string) => Number((await getOne<{ n: number | string }>(sql))?.n ?? 0);
    const sum = async (sql: string) => Number((await getOne<{ s: number | string | null }>(sql))?.s ?? 0);
    const dayStart = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
    res.json({
      users: await count("SELECT COUNT(*) n FROM users WHERE role='passenger'"),
      drivers: await count("SELECT COUNT(*) n FROM users WHERE role='driver'"),
      driversOnline: await count("SELECT COUNT(*) n FROM users WHERE role='driver' AND online=1"),
      ridesActive: await count("SELECT COUNT(*) n FROM rides WHERE status IN ('searching','accepted','driver_arrived','code_validated','in_progress')"),
      ridesCompleted: await count("SELECT COUNT(*) n FROM rides WHERE status='completed'"),
      ridesCancelled: await count("SELECT COUNT(*) n FROM rides WHERE status='cancelled'"),
      revenueDay: round2(await sum(`SELECT SUM(fare) s FROM rides WHERE status='completed' AND completed_at >= '${dayStart}'`)),
      revenueTotal: round2(await sum("SELECT SUM(fare) s FROM rides WHERE status='completed'")),
      netTotal: round2(await sum("SELECT SUM(net) s FROM rides WHERE status='completed'")),
      docsPending: await count("SELECT COUNT(*) n FROM documents WHERE status='pending'"),
      ticketsOpen: await count("SELECT COUNT(*) n FROM tickets WHERE status='open'"),
      paymentsPending: await count("SELECT COUNT(*) n FROM payments WHERE status='pending'"),
      payoutsTotal: round2(await sum("SELECT SUM(amount) s FROM payouts")),
    });
  })
);

app.get(
  "/api/admin/rides",
  adminOnly,
  h(async (_req, res) => {
    const rows = await getAll<Ride>("SELECT * FROM rides ORDER BY id DESC LIMIT 100");
    res.json(
      await Promise.all(
        rows.map(async (r) => ({ ...r, detail: await rideDetail(r) }))
      )
    );
  })
);

app.get(
  "/api/admin/documents",
  adminOnly,
  h(async (_req, res) => {
    res.json(
      await getAll(
        "SELECT d.*, u.name AS user_name FROM documents d JOIN users u ON u.id = d.user_id ORDER BY d.status='pending' DESC, d.id DESC"
      )
    );
  })
);

app.post(
  "/api/admin/documents/:id/review",
  adminOnly,
  h(async (req, res) => {
    const { status, reason } = req.body as { status: "approved" | "rejected"; reason?: string };
    const doc = await getOne<DriverDocument>("SELECT * FROM documents WHERE id = ?", Number(req.params.id));
    if (!doc) return res.status(404).json({ error: "Documento não encontrado." });
    await runSql(
      "UPDATE documents SET status = ?, reason = ?, reviewed_at = datetime('now') WHERE id = ?",
      status,
      status === "rejected" ? (reason ?? "Sem motivo informado.") : null,
      doc.id
    );
    await runSql(
      "INSERT INTO audit (actor_id, action, data) VALUES (?, ?, ?)",
      me(res).id,
      `document_${status}`,
      JSON.stringify({ doc: doc.id, kind: doc.kind, reason })
    );
    res.json({ ok: true });
  })
);

app.get(
  "/api/admin/users",
  adminOnly,
  h(async (_req, res) => {
    res.json(await getAll("SELECT * FROM users ORDER BY id"));
  })
);

app.post(
  "/api/admin/users/:id/block",
  adminOnly,
  h(async (req, res) => {
    const u = await getOne<User>("SELECT * FROM users WHERE id = ?", Number(req.params.id));
    if (!u) return res.status(404).json({ error: "Usuário não encontrado." });
    const blocked = u.blocked ? 0 : 1;
    await runSql("UPDATE users SET blocked = ? WHERE id = ?", blocked, u.id);
    await runSql(
      "INSERT INTO audit (actor_id, action, data) VALUES (?, ?, ?)",
      me(res).id,
      blocked ? "user_blocked" : "user_unblocked",
      String(u.id)
    );
    res.json({ blocked: !!blocked });
  })
);

app.get(
  "/api/admin/tariffs",
  adminOnly,
  h(async (_req, res) => res.json(await D.listTariffs()))
);

app.put(
  "/api/admin/tariffs/:id",
  adminOnly,
  h(async (req, res) => {
    const t = req.body as Record<string, number>;
    await runSql(
      "UPDATE tariffs SET flag=?, per_km=?, per_min=?, minimum=?, commission=? WHERE id=?",
      t.flag, t.per_km, t.per_min, t.minimum, t.commission, Number(req.params.id)
    );
    await runSql("INSERT INTO audit (actor_id, action, data) VALUES (?, 'tariff_update', ?)", me(res).id, req.params.id);
    res.json(await D.listTariffs());
  })
);

app.get(
  "/api/admin/payments",
  adminOnly,
  h(async (_req, res) => {
    res.json(
      await getAll(
        `SELECT p.*, r.pickup_label, r.dropoff_label, u.name AS passenger
         FROM payments p JOIN rides r ON r.id = p.ride_id JOIN users u ON u.id = r.passenger_id
         ORDER BY p.id DESC LIMIT 100`
      )
    );
  })
);

app.get(
  "/api/admin/payouts",
  adminOnly,
  h(async (_req, res) => {
    res.json(
      await getAll("SELECT po.*, u.name AS driver FROM payouts po JOIN users u ON u.id = po.driver_id ORDER BY po.id DESC")
    );
  })
);

app.post(
  "/api/admin/payouts",
  adminOnly,
  h(async (req, res) => {
    const driverId = Number(req.body?.driverId);
    const r = await D.createPayout(driverId);
    await runSql("INSERT INTO audit (actor_id, action, data) VALUES (?, 'payout', ?)", me(res).id, JSON.stringify(r));
    res.json(r);
  })
);

app.get(
  "/api/admin/audit",
  adminOnly,
  h(async (_req, res) => {
    res.json(
      await getAll(
        "SELECT a.*, u.name AS actor FROM audit a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 100"
      )
    );
  })
);

// ---------------------------------------------------------------- motorista: apoios

// Demanda recente por região de destino (últimas 24 h).
app.get(
  "/api/driver/regions",
  driverOnly,
  h(async (_req, res) => {
    res.json(
      await getAll(
        `SELECT dropoff_region AS region, COUNT(*) AS count
         FROM rides
         WHERE created_at >= datetime('now', '-1 day')
         GROUP BY dropoff_region
         ORDER BY count DESC`
      )
    );
  })
);

// Elogios/avaliações recebidas pelo motorista (perfil público).
app.get(
  "/api/driver/ratings",
  driverOnly,
  h(async (req, res) => {
    res.json(
      await getAll(
        `SELECT r.*, u.name AS from_name
         FROM ratings r LEFT JOIN users u ON u.id = r.from_user
         WHERE r.to_user = ?
         ORDER BY r.id DESC LIMIT 20`,
        me(res).id
      )
    );
  })
);

// Foto de perfil: grava arquivo privado (storage) e atualiza o usuário.
app.post(
  "/api/me/photo",
  auth,
  h(async (req, res) => {
    const u = me(res);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF0080"/><stop offset="1" stop-color="#C00060"/></linearGradient></defs><rect width="160" height="160" fill="url(#g)"/><circle cx="80" cy="60" r="26" fill="#fff" opacity="0.92"/><path d="M26 152c8-36 30-50 54-50s46 14 54 50z" fill="#fff" opacity="0.92"/></svg>`;
    const key = `photo-${u.id}.svg`;
    await storagePut(key, svg, "image/svg+xml");
    const photo = `/files/${key}`;
    await runSql("UPDATE users SET photo = ? WHERE id = ?", photo, u.id);
    res.json({ ok: true, photo });
  })
);

// ---------------------------------------------------------------- demonstração

app.post(
  "/api/demo/reset",
  h(async (_req, res) => {
    // Mundo limpo: tira também os usuários fictícios (o cenário de demonstração
    // dos testes usa seed() direto, não este endpoint).
    await resetDatabase(false);
    res.json({ ok: true });
  })
);

app.get(
  "/api/config",
  h(async (_req, res) => {
    res.json({
      demoMode: (await setting("demo_mode", "1")) === "1",
      offerTtlSec: Number(await setting("offer_ttl_sec", "60")),
      cancelFee: Number(await setting("cancel_fee", "5")),
      codeMaxAttempts: Number(await setting("code_max_attempts", "3")),
      demoCode: DEMO_CODE,
      city: await setting("city", "São Paulo"),
      db: dbKind(),
      storage: storageMode,
    });
  })
);

// ---------------------------------------------------------------- boot

// Timer de simulação do servidor ativo (um por processo; testes reiniciam o servidor).
let simTimer: ReturnType<typeof setInterval> | null = null;

/** Para o timer de simulação (testes chamam antes do reset do banco). */
export function stopServer(): void {
  if (simTimer) clearInterval(simTimer);
  simTimer = null;
}

export async function startServer(port = Number(process.env.PORT ?? 3000)) {
  await migrate();
  const hasUsers = (await getOne<{ n: number | string }>("SELECT COUNT(*) n FROM users"))?.n;
  if (!hasUsers || Number(hasUsers) === 0) await seed();
  void ensureBucket();

  if (simTimer) clearInterval(simTimer); // boot anterior no mesmo processo (testes)
  simTimer = setInterval(() => {
    void (async () => {
      try {
        await D.expireOffers();
        await advanceAll(3);
      } catch (e) {
        console.error("[vv] timer:", (e as Error).message);
      }
    })();
  }, 3000);
  (simTimer as unknown as { unref?: () => void }).unref?.();

  const dist = process.env.VV_STATIC_DIR ?? path.join(process.cwd(), "dist");
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
  }
  // middleware de erro (sempre por último)
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error("[vv]", err.message);
    if (!res.headersSent) res.status(500).json({ error: "Erro interno.", detail: err.message });
  });

  return new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const server = app.listen(port, () => resolve(server));
  });
}

export default app;