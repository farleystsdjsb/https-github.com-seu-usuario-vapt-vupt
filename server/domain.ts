import { db, setting } from "./db.js";
import { roadKm, durationMin, round2, PLACES } from "./geo.js";
import { broadcast } from "./realtime.js";
import type {
  Offer,
  Payment,
  PaymentMethod,
  Quote,
  Ride,
  RideStatus,
  Tariff,
  TripEvent,
  User,
  EarningsRow,
} from "../shared/types.js";

// ---------------------------------------------------------------- tarifas

export function getTariff(city: string, category: string): Tariff {
  const t = db
    .prepare("SELECT * FROM tariffs WHERE city = ? AND category = ?")
    .get(city, category) as unknown as Tariff | undefined;
  if (!t) throw new Error(`Tarifa não configurada: ${city}/${category}`);
  return t;
}

export function listTariffs(): Tariff[] {
  return db.prepare("SELECT * FROM tariffs ORDER BY city, category").all() as unknown as Tariff[];
}

/** max(mínimo, bandeirada + km*valor/km + min*valor/min) */
export function computeFare(t: Tariff, km: number, min: number): number {
  return round2(Math.max(t.minimum, t.flag + t.per_km * km + t.per_min * min));
}

// ---------------------------------------------------------------- cotações

export function createQuote(opts: {
  passengerId: number;
  pickup: { label: string; lat: number; lng: number };
  dropoff: { label: string; lat: number; lng: number; region?: string };
  category: string;
}): Quote {
  const t = getTariff(setting("city", "São Paulo"), opts.category);
  const km = round2(roadKm(opts.pickup.lat, opts.pickup.lng, opts.dropoff.lat, opts.dropoff.lng));
  const min = durationMin(km);
  const fare = computeFare(t, km, min);
  const res = db
    .prepare(
      `INSERT INTO quotes (passenger_id, pickup_label, pickup_lat, pickup_lng, dropoff_label, dropoff_lat, dropoff_lng, category, distance_km, duration_min, fare)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`
    )
    .run(
      opts.passengerId,
      opts.pickup.label,
      opts.pickup.lat,
      opts.pickup.lng,
      opts.dropoff.label,
      opts.dropoff.lat,
      opts.dropoff.lng,
      opts.category,
      km,
      min,
      fare
    );
  return db.prepare("SELECT * FROM quotes WHERE id = ?").get(Number(res.lastInsertRowid)) as unknown as Quote;
}

// ---------------------------------------------------------------- consultas

export function getRide(id: number): Ride | undefined {
  return db.prepare("SELECT * FROM rides WHERE id = ?").get(id) as unknown as Ride | undefined;
}

export function getUser(id: number): User | undefined {
  return db.prepare("SELECT * FROM users WHERE id = ?").get(id) as unknown as User | undefined;
}

export function userByPhone(phone: string): User | undefined {
  return db.prepare("SELECT * FROM users WHERE phone = ?").get(phone) as unknown as User | undefined;
}

export function rideEvents(rideId: number): TripEvent[] {
  return db
    .prepare("SELECT * FROM trip_events WHERE ride_id = ? ORDER BY id")
    .all(rideId) as unknown as TripEvent[];
}

function addEvent(rideId: number, type: string, actorId: number | null, data?: unknown) {
  db.prepare(
    "INSERT INTO trip_events (ride_id, type, actor_id, data) VALUES (?,?,?,?)"
  ).run(rideId, type, actorId, data === undefined ? null : JSON.stringify(data));
}

export function rideParticipants(ride: Ride): number[] {
  return ride.driver_id ? [ride.passenger_id, ride.driver_id] : [ride.passenger_id];
}

function notifyRide(ride: Ride, extra?: Parameters<typeof broadcast>[0]) {
  const ev =
    extra ?? ({ type: "ride_update", rideId: ride.id, userIds: rideParticipants(ride) } as const);
  broadcast(ev);
}

function setStatus(ride: Ride, status: RideStatus, extra: Partial<Ride> = {}) {
  const fields = Object.keys(extra);
  const sets = fields.length ? ", " + fields.map((f) => `${f} = ?`).join(", ") : "";
  db.prepare(`UPDATE rides SET status = ?${sets} WHERE id = ?`).run(
    status,
    ...fields.map((f) => (extra as Record<string, string | number | null>)[f]),
    ride.id
  );
}

export function activeRideForUser(userId: number): Ride | undefined {
  return db
    .prepare(
      `SELECT * FROM rides
       WHERE (passenger_id = ? OR driver_id = ?)
         AND status IN ('searching','accepted','driver_arrived','code_validated','in_progress')
       ORDER BY id DESC LIMIT 1`
    )
    .get(userId, userId) as unknown as Ride | undefined;
}

// ---------------------------------------------------------------- motorista: disponibilidade e documentos

export function driverDocsOk(userId: number): boolean {
  const rows = db
    .prepare("SELECT kind, status FROM documents WHERE user_id = ? AND kind IN ('cnh','crlv')")
    .all(userId) as { kind: string; status: string }[];
  const ok = new Map(rows.map((r) => [r.kind, r.status]));
  return ok.get("cnh") === "approved" && ok.get("crlv") === "approved";
}

export function goOnline(userId: number, lat: number, lng: number): { ok: boolean; reason?: string } {
  const u = getUser(userId);
  if (!u || u.role !== "driver") return { ok: false, reason: "Perfil não é de motorista." };
  if (!driverDocsOk(userId))
    return { ok: false, reason: "Documentos (CNH e CRLV) precisam estar aprovados." };
  db.prepare("UPDATE users SET online = 1, last_lat = ?, last_lng = ? WHERE id = ?").run(lat, lng, userId);
  db.prepare("INSERT INTO positions (user_id, lat, lng) VALUES (?,?,?)").run(userId, lat, lng);
  addEventOnline(userId);
  return { ok: true };
}

function addEventOnline(userId: number) {
  db.prepare("INSERT INTO audit (actor_id, action, data) VALUES (?, 'online', NULL)").run(userId);
}

export function goOffline(userId: number) {
  db.prepare("UPDATE users SET online = 0 WHERE id = ?").run(userId);
}

// ---------------------------------------------------------------- corridas

export function createRide(opts: {
  quoteId: number;
  passengerId: number;
  paymentMethod: PaymentMethod;
  reference?: string | null;
}): Ride {
  const q = db.prepare("SELECT * FROM quotes WHERE id = ?").get(opts.quoteId) as unknown as Quote;
  if (!q) throw new Error("Cotação não encontrada.");
  const t = getTariff(setting("city", "São Paulo"), q.category);
  const region =
    PLACES.find((p) => Math.abs(p.lat - q.dropoff_lat) < 0.02 && Math.abs(p.lng - q.dropoff_lng) < 0.02)
      ?.region ?? "Centro";
  const res = db
    .prepare(
      `INSERT INTO rides (passenger_id, quote_id, category, pickup_label, dropoff_label, dropoff_region,
        pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, status, payment_method,
        fare, commission, net, distance_km, duration_min, reference)
       VALUES (?,?,?,?,?,?,?,?,?,?, 'searching', ?,?,?,?,?,?,?)`
    )
    .run(
      opts.passengerId,
      q.id,
      q.category,
      q.pickup_label,
      q.dropoff_label,
      region,
      q.pickup_lat,
      q.pickup_lng,
      q.dropoff_lat,
      q.dropoff_lng,
      opts.paymentMethod,
      q.fare,
      round2(q.fare * t.commission),
      round2(q.fare * (1 - t.commission)),
      q.distance_km,
      q.duration_min,
      opts.reference ?? null
    );
  const ride = getRide(Number(res.lastInsertRowid))!;
  addEvent(ride.id, "ride_requested", opts.passengerId, { fare: ride.fare });
  generateOffers(ride, 3);
  notifyRide(ride);
  return getRide(ride.id)!;
}

/** Ofertas para motoristas aprovados, online e livres, dentro do raio. */
export function generateOffers(ride: Ride, radiusKm: number): Offer[] {
  expireOffers();
  const drivers = db
    .prepare(
      `SELECT u.* FROM users u
       WHERE u.role = 'driver' AND u.online = 1 AND u.last_lat IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM rides r WHERE r.driver_id = u.id
             AND r.status IN ('searching','accepted','driver_arrived','code_validated','in_progress'))
         AND NOT EXISTS (
           SELECT 1 FROM offers o WHERE o.ride_id = ? AND o.driver_id = u.id AND o.status = 'pending')`
    )
    .all(ride.id) as unknown as User[];

  const ttl = Number(setting("offer_ttl_sec", "60"));
  const expires = new Date(Date.now() + ttl * 1000).toISOString();
  const created: Offer[] = [];
  for (const d of drivers) {
    const km = round2(roadKm(d.last_lat!, d.last_lng!, ride.pickup_lat, ride.pickup_lng));
    if (km > radiusKm) continue;
    const eta = Math.max(1, Math.round((km / 24) * 60));
    const payout = ride.net; // ganho estimado após comissão
    const res = db
      .prepare(
        `INSERT INTO offers (ride_id, driver_id, distance_km, eta_min, destination_region, duration_min, payout, expires_at)
         VALUES (?,?,?,?,?,?,?,?)`
      )
      .run(ride.id, d.id, km, eta, ride.dropoff_region, ride.duration_min, payout, expires);
    const offer = db.prepare("SELECT * FROM offers WHERE id = ?").get(Number(res.lastInsertRowid)) as unknown as Offer;
    created.push(offer);
    broadcast({ type: "offer_new", driverId: d.id, offer });
  }
  if (created.length === 0) {
    setStatus(ride, "search_expired");
    addEvent(ride.id, "search_expired", null, { radius_km: radiusKm, message: "Nenhum motorista disponível" });
    notifyRide(ride);
  }
  return created;
}

export function offersForRide(rideId: number): Offer[] {
  return db
    .prepare("SELECT * FROM offers WHERE ride_id = ? ORDER BY id")
    .all(rideId) as unknown as Offer[];
}

export function pendingOffersForDriver(driverId: number): Offer[] {
  expireOffers();
  return db
    .prepare(
      `SELECT o.* FROM offers o JOIN rides r ON r.id = o.ride_id
       WHERE o.driver_id = ? AND o.status = 'pending' AND r.status = 'searching'
       ORDER BY o.expires_at`
    )
    .all(driverId) as unknown as Offer[];
}

/** Expira ofertas velhas; se a corrida estava buscando e todas expiraram, marca search_expired. */
export function expireOffers(): number {
  const res = db
    .prepare("UPDATE offers SET status = 'expired' WHERE status = 'pending' AND datetime(expires_at) < datetime('now')")
    .run();
  const stuck = db
    .prepare(
      `SELECT r.* FROM rides r WHERE r.status = 'searching'
         AND EXISTS (SELECT 1 FROM offers o WHERE o.ride_id = r.id)
         AND NOT EXISTS (SELECT 1 FROM offers o WHERE o.ride_id = r.id AND o.status = 'pending')`
    )
    .all() as unknown as Ride[];
  for (const r of stuck) {
    setStatus(r, "search_expired");
    addEvent(r.id, "search_expired", null, { message: "Ofertas expiraram" });
    notifyRide(r);
  }
  return Number(res.changes);
}

/** Aceite em transação: apenas um aceite vence por oferta/corrida. */
export function acceptOffer(offerId: number, driverId: number): { ok: boolean; reason?: string; ride?: Ride } {
  db.exec("BEGIN IMMEDIATE");
  let result: { ok: boolean; reason?: string; ride?: Ride };
  try {
    result = tryAccept(offerId, driverId);
    db.exec("COMMIT");
  } catch (e) {
    try {
      db.exec("ROLLBACK");
    } catch {
      /* já revertida */
    }
    throw e;
  }
  if (result.ok && result.ride) notifyRide(result.ride);
  return result;
}

function tryAccept(offerId: number, driverId: number): { ok: boolean; reason?: string; ride?: Ride } {
  const offer = db.prepare("SELECT * FROM offers WHERE id = ?").get(offerId) as unknown as Offer | undefined;
  if (!offer || offer.driver_id !== driverId) throw new Error("Oferta não encontrada.");
  if (offer.status !== "pending") return { ok: false, reason: "Oferta já disputada ou expirada." };
  if (offer.expires_at < new Date().toISOString()) {
    db.prepare("UPDATE offers SET status = 'expired' WHERE id = ?").run(offerId);
    return { ok: false, reason: "Oferta expirada." };
  }
  const busy = db
    .prepare(
      `SELECT 1 FROM rides WHERE driver_id = ? AND status IN ('accepted','driver_arrived','code_validated','in_progress')`
    )
    .get(driverId);
  if (busy) return { ok: false, reason: "Motorista já está em uma corrida." };
  const ride0 = getRide(offer.ride_id)!;
  if (ride0.status !== "searching")
    return { ok: false, reason: "Corrida já aceita por outro motorista." };

  const upd = db
    .prepare("UPDATE offers SET status = 'accepted' WHERE id = ? AND status = 'pending'")
    .run(offerId);
  if (Number(upd.changes) === 0) return { ok: false, reason: "Oferta já aceita por outro toque." };

  db.prepare("UPDATE offers SET status = 'expired' WHERE ride_id = ? AND id != ? AND status = 'pending'").run(
    offer.ride_id,
    offerId
  );
  const code = String(Math.floor(1000 + Math.random() * 9000));
  const ride = getRide(offer.ride_id)!;
  setStatus(ride, "accepted", {
    driver_id: driverId,
    code,
    code_attempts: 0,
    accepted_at: new Date().toISOString(),
  });
  addEvent(offer.ride_id, "accepted", driverId, { offer_id: offerId });
  return { ok: true, ride: getRide(offer.ride_id)! };
}

export function declineOffer(offerId: number, driverId: number) {
  db.prepare("UPDATE offers SET status = 'declined' WHERE id = ? AND driver_id = ? AND status = 'pending'").run(
    offerId,
    driverId
  );
  const offer = db.prepare("SELECT * FROM offers WHERE id = ?").get(offerId) as unknown as Offer;
  const ride = getRide(offer.ride_id);
  if (ride) notifyRide(ride);
}

export function retrySearch(rideId: number): Ride {
  const ride = getRide(rideId)!;
  if (ride.status !== "search_expired") throw new Error("Corrida não está expirada.");
  const radius = round2(ride.search_radius_km * 1.6);
  setStatus(ride, "searching", { search_radius_km: radius });
  addEvent(ride.id, "retry_search", ride.passenger_id, { radius_km: radius });
  generateOffers(ride, radius);
  return getRide(rideId)!;
}

export function markArrived(rideId: number, actorId: number): Ride {
  const ride = getRide(rideId)!;
  if (ride.status !== "accepted") throw new Error("Corrida não está em deslocamento.");
  setStatus(ride, "driver_arrived", { arrived_at: new Date().toISOString() });
  addEvent(rideId, "driver_arrived", actorId);
  notifyRide(getRide(rideId)!);
  return getRide(rideId)!;
}

export function validateCode(rideId: number, passengerId: number, code: string): { ok: boolean; reason?: string } {
  const ride = getRide(rideId)!;
  if (ride.driver_id !== passengerId && ride.passenger_id !== passengerId)
    return { ok: false, reason: "Sem acesso a esta corrida." };
  if (ride.status !== "accepted" && ride.status !== "driver_arrived")
    return { ok: false, reason: "Código só vale com motorista a caminho/chegado." };
  const max = Number(setting("code_max_attempts", "3"));
  if (ride.code_attempts >= max)
    return { ok: false, reason: "Tentativas esgotadas — peça um novo código ao motorista." };
  if (code !== ride.code) {
    db.prepare("UPDATE rides SET code_attempts = code_attempts + 1 WHERE id = ?").run(rideId);
    addEvent(rideId, "code_wrong", passengerId, { attempts: ride.code_attempts + 1 });
    return { ok: false, reason: `Código incorreto (tentativa ${ride.code_attempts + 1} de ${max}).` };
  }
  setStatus(ride, "code_validated");
  addEvent(rideId, "code_validated", passengerId);
  notifyRide(getRide(rideId)!);
  return { ok: true };
}

export function resendCode(rideId: number, actorId: number): Ride {
  const ride = getRide(rideId)!;
  const code = String(Math.floor(1000 + Math.random() * 9000));
  setStatus(ride, ride.status, { code, code_attempts: 0 });
  addEvent(rideId, "code_resent", actorId);
  notifyRide(getRide(rideId)!);
  return getRide(rideId)!;
}

export function startRide(rideId: number, actorId: number): Ride {
  const ride = getRide(rideId)!;
  if (ride.status !== "code_validated") throw new Error("Código ainda não validado.");
  setStatus(ride, "in_progress", { started_at: new Date().toISOString() });
  addEvent(rideId, "started", actorId);
  notifyRide(getRide(rideId)!);
  return getRide(rideId)!;
}

export function completeRide(rideId: number, actorId: number): Ride {
  const ride = getRide(rideId)!;
  if (ride.status !== "in_progress") throw new Error("Corrida não está em andamento.");
  setStatus(ride, "completed", { completed_at: new Date().toISOString() });
  addEvent(rideId, "completed", actorId);
  // pagamento fica em estado separado, pendente até confirmação
  const exists = db.prepare("SELECT 1 FROM payments WHERE ride_id = ?").get(rideId);
  if (!exists) {
    db.prepare("INSERT INTO payments (ride_id, method, amount, status) VALUES (?,?,?,'pending')").run(
      rideId,
      ride.payment_method,
      ride.fare
    );
  }
  if (ride.driver_id) {
    db.prepare("UPDATE users SET rides_count = rides_count + 1 WHERE id = ?").run(ride.driver_id);
  }
  revokeShare(rideId);
  const payment = getPayment(rideId);
  notifyRide(getRide(rideId)!, payment ? { type: "payment", rideId, userIds: rideParticipants(ride), payment } : undefined);
  return getRide(rideId)!;
}

export function cancelRide(rideId: number, actorId: number, reason: string | null): { ride: Ride; fee: number } {
  const ride = getRide(rideId)!;
  if (!["searching", "search_expired", "accepted", "driver_arrived"].includes(ride.status))
    throw new Error("Corrida não pode mais ser cancelada.");
  const fee = ["accepted", "driver_arrived"].includes(ride.status)
    ? Number(setting("cancel_fee", "5"))
    : 0;
  setStatus(ride, "cancelled", {
    cancelled_at: new Date().toISOString(),
    cancel_reason: reason,
    cancel_fee: fee,
  });
  db.prepare("UPDATE offers SET status = 'expired' WHERE ride_id = ? AND status = 'pending'").run(rideId);
  addEvent(rideId, "cancelled", actorId, { reason, fee });
  revokeShare(rideId);
  const updated = getRide(rideId)!;
  notifyRide(updated);
  return { ride: updated, fee };
}

/** Taxa de cancelamento que seria cobrada agora (para exibir antes de confirmar). */
export function cancelFeeNow(rideId: number): number {
  const ride = getRide(rideId)!;
  return ["accepted", "driver_arrived"].includes(ride.status)
    ? Number(setting("cancel_fee", "5"))
    : 0;
}

// ---------------------------------------------------------------- pagamento

export function getPayment(rideId: number): Payment | undefined {
  return db.prepare("SELECT * FROM payments WHERE ride_id = ?").get(rideId) as unknown as Payment | undefined;
}

/** Evento do provedor (Pix/cartão). Idempotente por provider_event_id. */
export function recordPaymentEvent(
  rideId: number,
  eventId: string,
  event: "paid" | "failed" | "refunded"
): { payment: Payment; processed: boolean } {
  const payment = getPayment(rideId);
  if (!payment) throw new Error("Sem pagamento para esta corrida.");
  const dup = db
    .prepare("SELECT 1 FROM payments WHERE provider_event_id = ?")
    .get(eventId);
  if (dup) return { payment, processed: false };
  const status = event === "paid" ? "paid" : event === "failed" ? "failed" : "refunded";
  db.prepare("UPDATE payments SET status = ?, provider_event_id = ?, paid_at = ? WHERE id = ?").run(
    status,
    eventId,
    event === "paid" ? new Date().toISOString() : payment.paid_at,
    payment.id
  );
  const ride = getRide(rideId)!;
  addEvent(rideId, `payment_${event}`, null, { event_id: eventId });
  const updated = getPayment(rideId)!;
  broadcast({ type: "payment", rideId, userIds: rideParticipants(ride), payment: updated });
  return { payment: updated, processed: true };
}

export function markCashReceived(rideId: number, actorId: number): Payment {
  const payment = getPayment(rideId);
  if (!payment) throw new Error("Sem pagamento para esta corrida.");
  db.prepare("UPDATE payments SET status = 'received_cash', paid_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    payment.id
  );
  addEvent(rideId, "cash_received", actorId);
  const ride = getRide(rideId)!;
  const updated = getPayment(rideId)!;
  broadcast({ type: "payment", rideId, userIds: rideParticipants(ride), payment: updated });
  return updated;
}

// ---------------------------------------------------------------- extrato do motorista

export function earnings(driverId: number, sinceIso: string): EarningsRow {
  const rows = db
    .prepare(
      `SELECT r.fare, r.commission, r.net, r.payment_method, p.status AS pstatus
       FROM rides r LEFT JOIN payments p ON p.ride_id = r.id
       WHERE r.driver_id = ? AND r.status = 'completed' AND r.completed_at >= ?`
    )
    .all(driverId, sinceIso) as {
    fare: number;
    commission: number;
    net: number;
    payment_method: string;
    pstatus: string | null;
  }[];
  const paidOut = db
    .prepare("SELECT COALESCE(SUM(amount),0) AS s FROM payouts WHERE driver_id = ? AND created_at >= ?")
    .get(driverId, sinceIso) as { s: number };
  const gross = rows.reduce((a, r) => a + r.fare, 0);
  const commission = rows.reduce((a, r) => a + r.commission, 0);
  const net = rows.reduce((a, r) => a + r.net, 0);
  const cashReceived = rows
    .filter((r) => r.payment_method === "cash" && r.pstatus === "received_cash")
    .reduce((a, r) => a + r.net, 0);
  const pending = rows
    .filter((r) => r.pstatus !== "received_cash" && r.pstatus !== "paid")
    .reduce((a, r) => a + r.net, 0);
  return {
    gross: round2(gross),
    commission: round2(commission),
    net: round2(net),
    cash_received: round2(cashReceived),
    pending_payout: round2(Math.max(0, net - Number(paidOut.s))),
    rides: rows.length,
  };
}

export function createPayout(driverId: number): { payout: { id: number; amount: number } } {
  const e = earnings(driverId, "1970-01-01");
  const amount = e.net;
  const res = db
    .prepare("INSERT INTO payouts (driver_id, amount, period_start, period_end) VALUES (?,?, '1970-01-01', datetime('now'))")
    .run(driverId, amount);
  return { payout: { id: Number(res.lastInsertRowid), amount } };
}

// ---------------------------------------------------------------- avaliações, mensagens, compartilhamento

export function addRating(rideId: number, fromId: number, toId: number, stars: number, comment: string | null) {
  db.prepare(
    "INSERT INTO ratings (ride_id, from_user, to_user, stars, comment) VALUES (?,?,?,?,?)"
  ).run(rideId, fromId, toId, stars, comment);
  const agg = db
    .prepare("SELECT AVG(stars) AS avg, COUNT(*) AS n FROM ratings WHERE to_user = ?")
    .get(toId) as { avg: number; n: number };
  db.prepare("UPDATE users SET rating = ?, rating_count = ? WHERE id = ?").run(
    round2(agg.avg),
    agg.n,
    toId
  );
  if (fromId !== toId) {
    const ride = getRide(rideId)!;
    if (ride.driver_id === fromId) db.prepare("UPDATE users SET praise_count = praise_count + 1 WHERE id = ?").run(toId);
  }
  addEvent(rideId, "rated", fromId, { to: toId, stars });
}

export function rideRatings(rideId: number) {
  return db
    .prepare("SELECT * FROM ratings WHERE ride_id = ?")
    .all(rideId) as { id: number; from_user: number; to_user: number; stars: number; comment: string | null }[];
}

export function addMessage(rideId: number, senderId: number, body: string) {
  const res = db
    .prepare("INSERT INTO messages (ride_id, sender_id, body) VALUES (?,?,?)")
    .run(rideId, senderId, body);
  const message = db.prepare("SELECT * FROM messages WHERE id = ?").get(Number(res.lastInsertRowid))!;
  const ride = getRide(rideId)!;
  broadcast({ type: "message", rideId, userIds: rideParticipants(ride), message: message as never });
  return message;
}

export function rideMessages(rideId: number) {
  return db.prepare("SELECT * FROM messages WHERE ride_id = ? ORDER BY id").all(rideId);
}

export function createShare(rideId: number): { token: string; url: string; expires_at: string } {
  const token = Math.random().toString(36).slice(2, 10);
  const expires = new Date(Date.now() + 2 * 3600e3).toISOString().replace("T", " ").slice(0, 19);
  db.prepare(
    "INSERT INTO shares (ride_id, token, expires_at) VALUES (?,?,?)"
  ).run(rideId, token, expires);
  return { token, url: `/c/${token}`, expires_at: expires };
}

export function shareByToken(token: string) {
  const s = db
    .prepare("SELECT * FROM shares WHERE token = ? AND revoked = 0 AND expires_at > datetime('now')")
    .get(token) as { ride_id: number } | undefined;
  if (!s) return undefined;
  return getRide(s.ride_id);
}

export function revokeShare(rideId: number) {
  db.prepare("UPDATE shares SET revoked = 1 WHERE ride_id = ?").run(rideId);
}

export function activeShare(rideId: number): { token: string; url: string; expires_at: string } | undefined {
  const s = db
    .prepare("SELECT * FROM shares WHERE ride_id = ? AND revoked = 0 AND expires_at > datetime('now') ORDER BY id DESC LIMIT 1")
    .get(rideId) as { token: string; expires_at: string } | undefined;
  if (!s) return undefined;
  return { token: s.token, url: `/c/${s.token}`, expires_at: s.expires_at };
}