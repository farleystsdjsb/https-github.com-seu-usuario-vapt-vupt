import express, { type Request, type Response, type NextFunction } from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { db, migrate, seed, resetDatabase, STORAGE_DIR, setting } from "./db.js";
import { PLACES, round2 } from "./geo.js";
import { subscribe } from "./realtime.js";
import { advanceAll, driverPosition } from "./sim.js";
import * as D from "./domain.js";
import type { Ride, User, Vehicle, DriverDocument } from "../shared/types.js";

export const DEMO_CODE = "123456";

const app = express();
app.use(express.json());
// CORS: os APKs rodam em localhost dentro do WebView e chamam a API hospedada (outra origem).
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin ?? "*");
  res.setHeader("Access-Control-Allow-Headers", "content-type, authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
});
// arquivos privados (documentos e fotos) — fora da raiz web
app.use("/files", express.static(STORAGE_DIR));

// ---------------------------------------------------------------- auth

function tokenOf(req: Request): string | undefined {
  const h = req.headers.authorization;
  if (h?.startsWith("Bearer ")) return h.slice(7);
  return (req.query.token as string) ?? (req.body?.token as string) ?? undefined;
}

function auth(req: Request, res: Response, next: NextFunction) {
  const token = tokenOf(req);
  const row = token
    ? (db.prepare("SELECT s.user_id, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?").get(token) as
        | (User & { user_id: number })
        | undefined)
    : undefined;
  if (!row) return res.status(401).json({ error: "Sessão inválida." });
  if (row.blocked) return res.status(403).json({ error: "Usuário bloqueado." });
  (res as Response & { user?: User }).user = row;
  next();
}

function adminOnly(req: Request, res: Response, next: NextFunction) {
  auth(req, res, () => {
    if ((res as Response & { user: User }).user.role !== "admin")
      return res.status(403).json({ error: "Acesso restrito ao painel." });
    next();
  });
}

function driverOnly(req: Request, res: Response, next: NextFunction) {
  auth(req, res, () => {
    if ((res as Response & { user: User }).user.role !== "driver")
      return res.status(403).json({ error: "Acesso restrito a motoristas." });
    next();
  });
}

const me = (res: Response) => (res as Response & { user: User }).user;

app.post("/api/auth/login", (req, res) => {
  const { user: ident, password, phone, code, name } = req.body as {
    user?: string; password?: string; phone?: string; code?: string; name?: string;
  };
  let user: (User & { password?: string }) | undefined;
  if (ident) {
    // login normal: usuário ou e-mail + senha
    if (!password) return res.status(400).json({ error: "Informe a senha." });
    const who = String(ident).trim().toLowerCase();
    user = db.prepare("SELECT * FROM users WHERE lower(username) = ? OR lower(email) = ?").get(who, who) as (User & { password?: string }) | undefined;
    if (!user) return res.status(401).json({ error: "Usuário não encontrado." });
    if (user.password !== password) return res.status(401).json({ error: "Senha incorreta." });
  } else if (phone) {
    // compatibilidade: telefone + código (legado)
    if (code !== DEMO_CODE)
      return res.status(401).json({ error: "Código incorreto. (Demonstração: use 123456.)" });
    user = D.userByPhone(phone);
    if (!user) {
      const r = db
        .prepare("INSERT INTO users (phone, name, role) VALUES (?, ?, 'passenger')")
        .run(phone, name?.trim() || "Passageiro Vapt-Vupt");
      user = D.getUser(Number(r.lastInsertRowid))!;
    }
  } else {
    return res.status(400).json({ error: "Informe o usuário ou o telefone." });
  }
  if (user.blocked) return res.status(403).json({ error: "Usuário bloqueado." });
  const token = crypto.randomUUID();
  db.prepare("INSERT INTO sessions (token, user_id) VALUES (?, ?)").run(token, user.id);
  const { password: _pw, ...safe } = user as User & { password?: string };
  res.json({ token, user: safe });
});

app.post("/api/auth/signup", (req, res) => {
  const { user: ident, password, name, phone, role, vehicle } = req.body as {
    user?: string; password?: string; name?: string; phone?: string;
    role?: string; vehicle?: { model?: string; color?: string; plate?: string };
  };
  const who = (ident ?? "").trim().toLowerCase();
  if (!who || !password || !name?.trim())
    return res.status(400).json({ error: "Preencha usuário, senha e nome." });
  if (db.prepare("SELECT id FROM users WHERE lower(username) = ? OR lower(email) = ?").get(who, who))
    return res.status(409).json({ error: "Esse usuário já existe. Tente outro." });
  const newRole = role === "driver" || role === "admin" ? role : "passenger";
  const ph = phone?.trim() || `+55 ${Math.floor(100000000 + Math.random() * 899999999)}`;
  const r = db
    .prepare("INSERT INTO users (phone, name, role, username, email, password) VALUES (?, ?, ?, ?, ?, ?)")
    .run(ph, name.trim(), newRole, who, `${who}@vaptvupt.com.br`, password);
  const uid = Number(r.lastInsertRowid);
  if (newRole === "driver") {
    const v = vehicle ?? {};
    if (v.model?.trim() && v.color?.trim() && v.plate?.trim())
      db
        .prepare("INSERT INTO vehicles (user_id, model, color, plate) VALUES (?, ?, ?, ?)")
        .run(uid, v.model.trim(), v.color.trim(), v.plate.trim().toUpperCase());
    // modo demonstração aprova CNH/CRLV na hora; produção deixa pendente para o painel
    const st = setting("demo_mode", "1") === "1" ? "approved" : "pending";
    const insDoc = db.prepare(
      "INSERT INTO documents (user_id, kind, file_path, status, reviewed_at) VALUES (?, ?, ?, ?, ?)"
    );
    const when = new Date().toISOString();
    for (const kind of ["cnh", "crlv", "selfie", "vehicle_doc"])
      insDoc.run(uid, kind, `storage/doc-${uid}-${kind}.jpg`, st, st === "approved" ? when : null);
  }
  const user = D.getUser(uid)!;
  const token = crypto.randomUUID();
  db.prepare("INSERT INTO sessions (token, user_id) VALUES (?, ?)").run(token, user.id);
  const { password: _pw2, ...safeUser } = user as User & { password?: string };
  res.json({ token, user: safeUser });
});

app.post("/api/auth/logout", auth, (req, res) => {
  db.prepare("DELETE FROM sessions WHERE token = ?").run(tokenOf(req) ?? "");
  res.json({ ok: true });
});

app.get("/api/me", auth, (req, res) => {
  const u = me(res);
  const vehicle =
    db.prepare("SELECT * FROM vehicles WHERE user_id = ?").get(u.id) as unknown as Vehicle | undefined;
  const documents = db
    .prepare("SELECT * FROM documents WHERE user_id = ? ORDER BY id")
    .all(u.id) as unknown as DriverDocument[];
  const active = D.activeRideForUser(u.id) ?? null;
  const offers = u.role === "driver" ? D.pendingOffersForDriver(u.id) : [];
  res.json({ user: u, vehicle: vehicle ?? null, documents, activeRide: active, offers });
});

app.get("/api/places", (_req, res) => res.json(PLACES));

// categorias e tarifas públicas (para o passageiro escolher antes de confirmar)
app.get("/api/categories", (_req, res) =>
  res.json(
    D.listTariffs()
      .filter((t) => t.city === setting("city", "São Paulo"))
      .map((t) => ({ category: t.category, flag: t.flag, per_km: t.per_km, per_min: t.per_min, minimum: t.minimum }))
  )
);

// tempo real
app.get("/api/events", (req, res) => {
  const token = tokenOf(req);
  const row = token
    ? (db.prepare("SELECT user_id FROM sessions WHERE token = ?").get(token) as { user_id: number } | undefined)
    : undefined;
  if (!row) return res.status(401).json({ error: "Sessão inválida." });
  subscribe(row.user_id, res);
});

// ---------------------------------------------------------------- corrida: detalhe

function rideDetail(ride: Ride) {
  const passenger = D.getUser(ride.passenger_id);
  const driver = ride.driver_id ? D.getUser(ride.driver_id) : null;
  const vehicle = driver
    ? ((db.prepare("SELECT * FROM vehicles WHERE user_id = ?").get(driver.id) as unknown as Vehicle | undefined) ?? null)
    : null;
  return {
    ride,
    passenger: passenger && { id: passenger.id, name: passenger.name, photo: passenger.photo, rating: passenger.rating },
    driver: driver && { id: driver.id, name: driver.name, photo: driver.photo, rating: driver.rating, rides_count: driver.rides_count },
    vehicle,
    payment: D.getPayment(ride.id) ?? null,
    events: D.rideEvents(ride.id),
    messages: D.rideMessages(ride.id),
    offers: D.offersForRide(ride.id),
    ratings: D.rideRatings(ride.id),
    share: D.activeShare(ride.id) ?? null,
    driverPosition: driverPosition(ride),
  };
}

app.get("/api/rides/history", auth, (req, res) => {
  const u = me(res);
  const rows = db
    .prepare(
      `SELECT * FROM rides WHERE (passenger_id = ? OR driver_id = ?)
         AND status IN ('completed','cancelled') ORDER BY id DESC LIMIT 50`
    )
    .all(u.id, u.id) as unknown as Ride[];
  res.json(rows.map((r) => ({ ...r, detail: rideDetail(r) })));
});

app.get("/api/rides/active", auth, (req, res) => {
  const u = me(res);
  const ride = D.activeRideForUser(u.id);
  res.json(ride ? rideDetail(ride) : null);
});

app.get("/api/rides/:id", auth, (req, res) => {
  const ride = D.getRide(Number(req.params.id));
  if (!ride) return res.status(404).json({ error: "Corrida não encontrada." });
  res.json(rideDetail(ride));
});

// ---------------------------------------------------------------- cotação e criação

app.post("/api/quotes", auth, (req, res) => {
  const { pickup, dropoff, category } = req.body as {
    pickup: { label: string; lat: number; lng: number };
    dropoff: { label: string; lat: number; lng: number };
    category?: string;
  };
  try {
    const quote = D.createQuote({
      passengerId: me(res).id,
      pickup,
      dropoff,
      category: category ?? "economico",
    });
    res.json(quote);
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

app.post("/api/rides", auth, (req, res) => {
  const { quoteId, paymentMethod, reference } = req.body as {
    quoteId: number;
    paymentMethod: "pix" | "card" | "cash";
    reference?: string;
  };
  try {
    const ride = D.createRide({ quoteId, passengerId: me(res).id, paymentMethod, reference });
    res.json(rideDetail(ride));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

app.post("/api/rides/:id/retry", auth, (req, res) => {
  const ride = D.getRide(Number(req.params.id));
  if (!ride || ride.passenger_id !== me(res).id) return res.status(404).json({ error: "Corrida não encontrada." });
  try {
    D.retrySearch(ride.id);
    res.json(rideDetail(D.getRide(ride.id)!));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

app.post("/api/rides/:id/cancel", auth, (req, res) => {
  const ride = D.getRide(Number(req.params.id));
  if (!ride) return res.status(404).json({ error: "Corrida não encontrada." });
  const u = me(res);
  if (ride.passenger_id !== u.id && ride.driver_id !== u.id)
    return res.status(403).json({ error: "Sem acesso." });
  try {
    const { ride: updated, fee } = D.cancelRide(ride.id, u.id, (req.body?.reason as string) ?? null);
    res.json({ ride: updated, fee, detail: rideDetail(updated) });
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

app.get("/api/rides/:id/cancel-fee", auth, (req, res) => {
  res.json({ fee: D.cancelFeeNow(Number(req.params.id)) });
});

app.post("/api/rides/:id/code", auth, (req, res) => {
  const r = D.validateCode(Number(req.params.id), me(res).id, String(req.body?.code ?? ""));
  if (!r.ok) return res.status(422).json(r);
  res.json(rideDetail(D.getRide(Number(req.params.id))!));
});

app.post("/api/rides/:id/messages", auth, (req, res) => {
  const ride = D.getRide(Number(req.params.id));
  if (!ride) return res.status(404).json({ error: "Corrida não encontrada." });
  const msg = D.addMessage(ride.id, me(res).id, String(req.body?.body ?? "").slice(0, 500));
  res.json(msg);
});

app.post("/api/rides/:id/rate", auth, (req, res) => {
  const ride = D.getRide(Number(req.params.id));
  if (!ride || ride.status !== "completed") return res.status(400).json({ error: "Corrida não concluída." });
  const u = me(res);
  const toId = ride.passenger_id === u.id ? ride.driver_id! : ride.passenger_id;
  const stars = Number(req.body?.stars);
  if (!stars || stars < 1 || stars > 5) return res.status(400).json({ error: "Notas de 1 a 5." });
  D.addRating(ride.id, u.id, toId, stars, (req.body?.comment as string) ?? null);
  res.json(rideDetail(ride));
});

app.post("/api/rides/:id/share", auth, (req, res) => {
  const ride = D.getRide(Number(req.params.id));
  if (!ride) return res.status(404).json({ error: "Corrida não encontrada." });
  const existing = D.activeShare(ride.id);
  if (existing) return res.json({ token: existing.token, url: `/c/${existing.token}` });
  res.json(D.createShare(ride.id));
});

app.delete("/api/rides/:id/share", auth, (req, res) => {
  D.revokeShare(Number(req.params.id));
  res.json({ ok: true });
});

app.get("/api/share/:token", (req, res) => {
  const ride = D.shareByToken(req.params.token);
  if (!ride) return res.status(404).json({ error: "Link expirado ou revogado." });
  res.json({
    ride: {
      pickup_label: ride.pickup_label,
      dropoff_label: ride.dropoff_label,
      status: ride.status,
      passenger: D.getUser(ride.passenger_id)?.name,
    },
  });
});

// ---------------------------------------------------------------- motorista

app.post("/api/driver/online", driverOnly, (req, res) => {
  const { lat, lng } = req.body as { lat?: number; lng?: number };
  const u = me(res);
  const r = D.goOnline(u.id, lat ?? u.last_lat ?? -23.5615, lng ?? u.last_lng ?? -46.6555);
  if (!r.ok) return res.status(422).json(r);
  res.json({ ok: true });
});

app.post("/api/driver/offline", driverOnly, (req, res) => {
  D.goOffline(me(res).id);
  res.json({ ok: true });
});

app.get("/api/driver/offers", driverOnly, (_req, res) => {
  res.json(D.pendingOffersForDriver(me(res).id));
});

app.post("/api/driver/offers/:id/accept", driverOnly, (req, res) => {
  const r = D.acceptOffer(Number(req.params.id), me(res).id);
  if (!r.ok) return res.status(409).json(r);
  res.json(rideDetail(r.ride!));
});

app.post("/api/driver/offers/:id/decline", driverOnly, (req, res) => {
  D.declineOffer(Number(req.params.id), me(res).id);
  res.json({ ok: true });
});

app.post("/api/driver/rides/:id/arrived", driverOnly, (req, res) => {
  try {
    res.json(rideDetail(D.markArrived(Number(req.params.id), me(res).id)));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

app.post("/api/driver/rides/:id/start", driverOnly, (req, res) => {
  try {
    res.json(rideDetail(D.startRide(Number(req.params.id), me(res).id)));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

app.post("/api/driver/rides/:id/complete", driverOnly, (req, res) => {
  try {
    res.json(rideDetail(D.completeRide(Number(req.params.id), me(res).id)));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

app.post("/api/driver/rides/:id/code-resend", driverOnly, (req, res) => {
  res.json(rideDetail(D.resendCode(Number(req.params.id), me(res).id)));
});

app.post("/api/driver/rides/:id/cash", driverOnly, (req, res) => {
  try {
    res.json({ payment: D.markCashReceived(Number(req.params.id), me(res).id) });
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

app.get("/api/driver/earnings", driverOnly, (req, res) => {
  const period = req.query.period === "week" ? "week" : "day";
  const since =
    period === "week"
      ? new Date(Date.now() - 7 * 86400e3).toISOString()
      : new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  res.json({ period, ...D.earnings(me(res).id, since) });
});

app.post("/api/driver/documents", driverOnly, (req, res) => {
  const kind = req.body?.kind as unknown as DriverDocument["kind"];
  if (!["cnh", "crlv", "selfie", "vehicle_doc"].includes(kind))
    return res.status(400).json({ error: "Tipo de documento inválido." });
  const u = me(res);
  // "upload" privado: grava um arquivo em storage/ (fora do público)
  const filePath = path.join(STORAGE_DIR, `doc-${u.id}-${kind}-${Date.now()}.jpg`);
  fs.writeFileSync(filePath, `documento ${kind} simulado de ${u.name}`);
  db.prepare(
    "INSERT INTO documents (user_id, kind, file_path, status) VALUES (?,?,?,'pending')"
  ).run(u.id, kind, path.relative(process.cwd(), filePath));
  const docs = db.prepare("SELECT * FROM documents WHERE user_id = ? ORDER BY id").all(u.id);
  res.json(docs);
});

// ---------------------------------------------------------------- pagamentos (provedor simulado)

app.post("/api/rides/:id/payment-event", auth, (req, res) => {
  const ride = D.getRide(Number(req.params.id));
  if (!ride) return res.status(404).json({ error: "Corrida não encontrada." });
  const event = req.body?.event as "paid" | "failed" | "refunded";
  const eventId = (req.body?.event_id as string) ?? crypto.randomUUID();
  try {
    const r = D.recordPaymentEvent(ride.id, eventId, event);
    res.json(r);
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

// ---------------------------------------------------------------- chamados

app.post("/api/tickets", auth, (req, res) => {
  const { kind, subject, body, rideId } = req.body as {
    kind: "help" | "lost_item" | "dispute" | "incident";
    subject: string;
    body: string;
    rideId?: number;
  };
  const r = db
    .prepare("INSERT INTO tickets (user_id, ride_id, kind, subject, body) VALUES (?,?,?,?,?)")
    .run(me(res).id, rideId ?? null, kind, subject, body);
  res.json({ id: Number(r.lastInsertRowid) });
});

app.get("/api/tickets", auth, (req, res) => {
  const u = me(res);
  const rows =
    u.role === "admin"
      ? db.prepare("SELECT * FROM tickets ORDER BY id DESC").all()
      : db.prepare("SELECT * FROM tickets WHERE user_id = ? ORDER BY id DESC").all(u.id);
  res.json(rows);
});

// ---------------------------------------------------------------- admin

app.get("/api/admin/overview", adminOnly, (_req, res) => {
  const count = (sql: string) => Number((db.prepare(sql).get() as { n: number }).n);
  const sum = (sql: string) => Number((db.prepare(sql).get() as { s: number | null }).s ?? 0);
  const dayStart = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  res.json({
    users: count("SELECT COUNT(*) n FROM users WHERE role='passenger'"),
    drivers: count("SELECT COUNT(*) n FROM users WHERE role='driver'"),
    driversOnline: count("SELECT COUNT(*) n FROM users WHERE role='driver' AND online=1"),
    ridesActive: count("SELECT COUNT(*) n FROM rides WHERE status IN ('searching','accepted','driver_arrived','code_validated','in_progress')"),
    ridesCompleted: count("SELECT COUNT(*) n FROM rides WHERE status='completed'"),
    ridesCancelled: count("SELECT COUNT(*) n FROM rides WHERE status='cancelled'"),
    revenueDay: round2(sum(`SELECT SUM(fare) s FROM rides WHERE status='completed' AND completed_at >= '${dayStart}'`)),
    revenueTotal: round2(sum("SELECT SUM(fare) s FROM rides WHERE status='completed'")),
    netTotal: round2(sum("SELECT SUM(net) s FROM rides WHERE status='completed'")),
    docsPending: count("SELECT COUNT(*) n FROM documents WHERE status='pending'"),
    ticketsOpen: count("SELECT COUNT(*) n FROM tickets WHERE status='open'"),
    paymentsPending: count("SELECT COUNT(*) n FROM payments WHERE status='pending'"),
    payoutsTotal: round2(sum("SELECT SUM(amount) s FROM payouts")),
  });
});

app.get("/api/admin/rides", adminOnly, (_req, res) => {
  const rows = db.prepare("SELECT * FROM rides ORDER BY id DESC LIMIT 100").all() as unknown as Ride[];
  res.json(rows.map((r) => ({ ...r, detail: rideDetail(r) })));
});

app.get("/api/admin/documents", adminOnly, (_req, res) => {
  res.json(
    db
      .prepare("SELECT d.*, u.name AS user_name FROM documents d JOIN users u ON u.id = d.user_id ORDER BY d.status='pending' DESC, d.id DESC")
      .all()
  );
});

app.post("/api/admin/documents/:id/review", adminOnly, (req, res) => {
  const { status, reason } = req.body as { status: "approved" | "rejected"; reason?: string };
  const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(Number(req.params.id)) as unknown as DriverDocument | undefined;
  if (!doc) return res.status(404).json({ error: "Documento não encontrado." });
  db.prepare("UPDATE documents SET status = ?, reason = ?, reviewed_at = datetime('now') WHERE id = ?").run(
    status,
    status === "rejected" ? (reason ?? "Sem motivo informado.") : null,
    doc.id
  );
  db.prepare("INSERT INTO audit (actor_id, action, data) VALUES (?, ?, ?)").run(
    me(res).id,
    `document_${status}`,
    JSON.stringify({ doc: doc.id, kind: doc.kind, reason })
  );
  res.json({ ok: true });
});

app.get("/api/admin/users", adminOnly, (_req, res) => {
  res.json(db.prepare("SELECT * FROM users ORDER BY id").all());
});

app.post("/api/admin/users/:id/block", adminOnly, (req, res) => {
  const u = db.prepare("SELECT * FROM users WHERE id = ?").get(Number(req.params.id)) as unknown as User;
  if (!u) return res.status(404).json({ error: "Usuário não encontrado." });
  const blocked = u.blocked ? 0 : 1;
  db.prepare("UPDATE users SET blocked = ? WHERE id = ?").run(blocked, u.id);
  db.prepare("INSERT INTO audit (actor_id, action, data) VALUES (?, ?, ?)").run(
    me(res).id,
    blocked ? "user_blocked" : "user_unblocked",
    String(u.id)
  );
  res.json({ blocked: !!blocked });
});

app.get("/api/admin/tariffs", adminOnly, (_req, res) => res.json(D.listTariffs()));

app.put("/api/admin/tariffs/:id", adminOnly, (req, res) => {
  const t = req.body as Record<string, number>;
  db.prepare(
    "UPDATE tariffs SET flag=?, per_km=?, per_min=?, minimum=?, commission=? WHERE id=?"
  ).run(t.flag, t.per_km, t.per_min, t.minimum, t.commission, Number(req.params.id));
  db.prepare("INSERT INTO audit (actor_id, action, data) VALUES (?, 'tariff_update', ?)").run(
    me(res).id,
    req.params.id
  );
  res.json(D.listTariffs());
});

app.get("/api/admin/payments", adminOnly, (_req, res) => {
  res.json(
    db
      .prepare(
        `SELECT p.*, r.pickup_label, r.dropoff_label, u.name AS passenger
         FROM payments p JOIN rides r ON r.id = p.ride_id JOIN users u ON u.id = r.passenger_id
         ORDER BY p.id DESC LIMIT 100`
      )
      .all()
  );
});

app.get("/api/admin/payouts", adminOnly, (_req, res) => {
  res.json(
    db
      .prepare("SELECT po.*, u.name AS driver FROM payouts po JOIN users u ON u.id = po.driver_id ORDER BY po.id DESC")
      .all()
  );
});

app.post("/api/admin/payouts", adminOnly, (req, res) => {
  const driverId = Number(req.body?.driverId);
  const r = D.createPayout(driverId);
  db.prepare("INSERT INTO audit (actor_id, action, data) VALUES (?, 'payout', ?)").run(
    me(res).id,
    JSON.stringify(r)
  );
  res.json(r);
});

app.get("/api/admin/audit", adminOnly, (_req, res) => {
  res.json(
    db
      .prepare("SELECT a.*, u.name AS actor FROM audit a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 100")
      .all()
  );
});

// ---------------------------------------------------------------- motorista: apoios

// Demanda recente por região de destino (últimas 24 h).
app.get("/api/driver/regions", driverOnly, (_req, res) => {
  res.json(
    db
      .prepare(
        `SELECT dropoff_region AS region, COUNT(*) AS count
         FROM rides
         WHERE created_at >= datetime('now', '-1 day')
         GROUP BY dropoff_region
         ORDER BY count DESC`
      )
      .all()
  );
});

// Elogios/avaliações recebidas pelo motorista (perfil público).
app.get("/api/driver/ratings", driverOnly, (_req, res) => {
  res.json(
    db
      .prepare(
        `SELECT r.*, u.name AS from_name
         FROM ratings r LEFT JOIN users u ON u.id = r.from_user
         WHERE r.to_user = ?
         ORDER BY r.id DESC LIMIT 20`
      )
      .all(me(res).id)
  );
});

// Foto de perfil: grava arquivo privado e atualiza o usuário.
app.post("/api/me/photo", auth, (req, res) => {
  const u = me(res);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF0080"/><stop offset="1" stop-color="#C00060"/></linearGradient></defs><rect width="160" height="160" fill="url(#g)"/><circle cx="80" cy="60" r="26" fill="#fff" opacity="0.92"/><path d="M26 152c8-36 30-50 54-50s46 14 54 50z" fill="#fff" opacity="0.92"/></svg>`;
  fs.writeFileSync(path.join(STORAGE_DIR, `photo-${u.id}.svg`), svg);
  const photo = `/files/photo-${u.id}.svg`;
  db.prepare("UPDATE users SET photo = ? WHERE id = ?").run(photo, u.id);
  res.json({ ok: true, photo });
});

// ---------------------------------------------------------------- demonstração

app.post("/api/demo/reset", (_req, res) => {
  resetDatabase();
  res.json({ ok: true });
});

app.get("/api/config", (_req, res) => {
  res.json({
    demoMode: setting("demo_mode", "1") === "1",
    offerTtlSec: Number(setting("offer_ttl_sec", "60")),
    cancelFee: Number(setting("cancel_fee", "5")),
    codeMaxAttempts: Number(setting("code_max_attempts", "3")),
    demoCode: DEMO_CODE,
    city: setting("city", "São Paulo"),
  });
});

// ---------------------------------------------------------------- boot

export function startServer(port = Number(process.env.PORT ?? 3000)) {
  migrate();
  const hasUsers = (db.prepare("SELECT COUNT(*) n FROM users").get() as { n: number }).n > 0;
  if (!hasUsers) seed();

  const timer = setInterval(() => {
    D.expireOffers();
    advanceAll(3);
  }, 3000);
  (timer as unknown as { unref?: () => void }).unref?.();

  const dist = process.env.VV_STATIC_DIR ?? path.join(process.cwd(), "dist");
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
  }

  return new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const server = app.listen(port, () => resolve(server));
  });
}

export default app;