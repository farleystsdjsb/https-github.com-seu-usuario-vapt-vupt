import { getOne, getAll, runSql, withTransaction, setting } from "./db.js";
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

export async function getTariff(city: string, category: string): Promise<Tariff> {
  const t = await getOne<Tariff>("SELECT * FROM tariffs WHERE city = ? AND category = ?", city, category);
  if (!t) throw new Error(`Tarifa não configurada: ${city}/${category}`);
  return t;
}

export async function listTariffs(): Promise<Tariff[]> {
  return getAll<Tariff>("SELECT * FROM tariffs ORDER BY city, category");
}

/** max(mínimo, bandeirada + km*valor/km + min*valor/min) */
export function computeFare(t: Tariff, km: number, min: number): number {
  return round2(Math.max(t.minimum, t.flag + t.per_km * km + t.per_min * min));
}

// ---------------------------------------------------------------- cotações

export async function createQuote(opts: {
  passengerId: number;
  pickup: { label: string; lat: number; lng: number };
  dropoff: { label: string; lat: number; lng: number; region?: string };
  category: string;
}): Promise<Quote> {
  const t = await getTariff(await setting("city", "São Paulo"), opts.category);
  const km = round2(roadKm(opts.pickup.lat, opts.pickup.lng, opts.dropoff.lat, opts.dropoff.lng));
  const min = durationMin(km);
  const fare = computeFare(t, km, min);
  const res = await runSql(
    `INSERT INTO quotes (passenger_id, pickup_label, pickup_lat, pickup_lng, dropoff_label, dropoff_lat, dropoff_lng, category, distance_km, duration_min, fare)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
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
  return (await getOne<Quote>("SELECT * FROM quotes WHERE id = ?", res.lastInsertRowid))!;
}

// ---------------------------------------------------------------- consultas

export async function getRide(id: number): Promise<Ride | undefined> {
  return getOne<Ride>("SELECT * FROM rides WHERE id = ?", id);
}

export async function getUser(id: number): Promise<User | undefined> {
  return getOne<User>("SELECT * FROM users WHERE id = ?", id);
}

export async function userByPhone(phone: string): Promise<User | undefined> {
  return getOne<User>("SELECT * FROM users WHERE phone = ?", phone);
}

export async function rideEvents(rideId: number): Promise<TripEvent[]> {
  return getAll<TripEvent>("SELECT * FROM trip_events WHERE ride_id = ? ORDER BY id", rideId);
}

async function addEvent(rideId: number, type: string, actorId: number | null, data?: unknown) {
  await runSql(
    "INSERT INTO trip_events (ride_id, type, actor_id, data) VALUES (?,?,?,?)",
    rideId,
    type,
    actorId,
    data === undefined ? null : JSON.stringify(data)
  );
}

export function rideParticipants(ride: Ride): number[] {
  return ride.driver_id ? [ride.passenger_id, ride.driver_id] : [ride.passenger_id];
}

function notifyRide(ride: Ride, extra?: Parameters<typeof broadcast>[0]) {
  const ev =
    extra ?? ({ type: "ride_update", rideId: ride.id, userIds: rideParticipants(ride) } as const);
  broadcast(ev);
}

async function setStatus(ride: Ride, status: RideStatus, extra: Partial<Ride> = {}) {
  const fields = Object.keys(extra);
  const sets = fields.length ? ", " + fields.map((f) => `${f} = ?`).join(", ") : "";
  await runSql(
    `UPDATE rides SET status = ?${sets} WHERE id = ?`,
    status,
    ...fields.map((f) => (extra as Record<string, string | number | null>)[f]),
    ride.id
  );
}

export async function activeRideForUser(userId: number): Promise<Ride | undefined> {
  return getOne<Ride>(
    `SELECT * FROM rides
     WHERE (passenger_id = ? OR driver_id = ?)
       AND status IN ('searching','accepted','driver_arrived','code_validated','in_progress')
     ORDER BY id DESC LIMIT 1`,
    userId,
    userId
  );
}

// ---------------------------------------------------------------- motorista: disponibilidade e documentos

export async function driverDocsOk(userId: number): Promise<boolean> {
  const rows = await getAll<{ kind: string; status: string }>(
    "SELECT kind, status FROM documents WHERE user_id = ? AND kind IN ('cnh','crlv')",
    userId
  );
  const ok = new Map(rows.map((r) => [r.kind, r.status]));
  return ok.get("cnh") === "approved" && ok.get("crlv") === "approved";
}

export async function goOnline(userId: number, lat: number, lng: number): Promise<{ ok: boolean; reason?: string }> {
  const u = await getUser(userId);
  if (!u || u.role !== "driver") return { ok: false, reason: "Perfil não é de motorista." };
  if (!(await driverDocsOk(userId)))
    return { ok: false, reason: "Documentos (CNH e CRLV) precisam estar aprovados." };
  await runSql("UPDATE users SET online = 1, last_lat = ?, last_lng = ? WHERE id = ?", lat, lng, userId);
  await runSql("INSERT INTO positions (user_id, lat, lng) VALUES (?,?,?)", userId, lat, lng);
  await runSql("INSERT INTO audit (actor_id, action, data) VALUES (?, 'online', NULL)", userId);
  return { ok: true };
}

export async function goOffline(userId: number) {
  await runSql("UPDATE users SET online = 0 WHERE id = ?", userId);
}

// ---------------------------------------------------------------- corridas

export async function createRide(opts: {
  quoteId: number;
  passengerId: number;
  paymentMethod: PaymentMethod;
  reference?: string | null;
}): Promise<Ride> {
  const q = await getOne<Quote>("SELECT * FROM quotes WHERE id = ?", opts.quoteId);
  if (!q) throw new Error("Cotação não encontrada.");
  const t = await getTariff(await setting("city", "São Paulo"), q.category);
  const region =
    PLACES.find((p) => Math.abs(p.lat - q.dropoff_lat) < 0.02 && Math.abs(p.lng - q.dropoff_lng) < 0.02)
      ?.region ?? "Centro";
  const res = await runSql(
    `INSERT INTO rides (passenger_id, quote_id, category, pickup_label, dropoff_label, dropoff_region,
      pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, status, payment_method,
      fare, commission, net, distance_km, duration_min, reference)
     VALUES (?,?,?,?,?,?,?,?,?,?, 'searching', ?,?,?,?,?,?,?)`,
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
  const ride = (await getRide(res.lastInsertRowid))!;
  await addEvent(ride.id, "ride_requested", opts.passengerId, { fare: ride.fare });
  await generateOffers(ride, 3);
  notifyRide(ride);
  return (await getRide(ride.id))!;
}

/** Ofertas para motoristas aprovados, online e livres, dentro do raio. */
export async function generateOffers(ride: Ride, radiusKm: number): Promise<Offer[]> {
  await expireOffers();
  const drivers = await getAll<User>(
    `SELECT u.* FROM users u
     WHERE u.role = 'driver' AND u.online = 1 AND u.last_lat IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM rides r WHERE r.driver_id = u.id
           AND r.status IN ('searching','accepted','driver_arrived','code_validated','in_progress'))
       AND NOT EXISTS (
         SELECT 1 FROM offers o WHERE o.ride_id = ? AND o.driver_id = u.id AND o.status = 'pending')`,
    ride.id
  );

  const ttl = Number(await setting("offer_ttl_sec", "60"));
  const expires = new Date(Date.now() + ttl * 1000).toISOString();
  const created: Offer[] = [];
  for (const d of drivers) {
    const km = round2(roadKm(d.last_lat!, d.last_lng!, ride.pickup_lat, ride.pickup_lng));
    if (km > radiusKm) continue;
    const eta = Math.max(1, Math.round((km / 24) * 60));
    const payout = ride.net; // ganho estimado após comissão
    const res = await runSql(
      `INSERT INTO offers (ride_id, driver_id, distance_km, eta_min, destination_region, duration_min, payout, expires_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      ride.id,
      d.id,
      km,
      eta,
      ride.dropoff_region,
      ride.duration_min,
      payout,
      expires
    );
    const offer = (await getOne<Offer>("SELECT * FROM offers WHERE id = ?", res.lastInsertRowid))!;
    created.push(offer);
    broadcast({ type: "offer_new", driverId: d.id, offer });
  }
  if (created.length === 0) {
    await setStatus(ride, "search_expired");
    await addEvent(ride.id, "search_expired", null, { radius_km: radiusKm, message: "Nenhum motorista disponível" });
    notifyRide(ride);
  }
  return created;
}

export async function offersForRide(rideId: number): Promise<Offer[]> {
  return getAll<Offer>("SELECT * FROM offers WHERE ride_id = ? ORDER BY id", rideId);
}

export async function pendingOffersForDriver(driverId: number): Promise<Offer[]> {
  await expireOffers();
  return getAll<Offer>(
    `SELECT o.* FROM offers o JOIN rides r ON r.id = o.ride_id
     WHERE o.driver_id = ? AND o.status = 'pending' AND r.status = 'searching'
     ORDER BY o.expires_at`,
    driverId
  );
}

/** Expira ofertas velhas; se a corrida estava buscando e todas expiraram, marca search_expired. */
export async function expireOffers(): Promise<number> {
  const res = await runSql(
    "UPDATE offers SET status = 'expired' WHERE status = 'pending' AND datetime(expires_at) < datetime('now')"
  );
  const stuck = await getAll<Ride>(
    `SELECT r.* FROM rides r WHERE r.status = 'searching'
       AND EXISTS (SELECT 1 FROM offers o WHERE o.ride_id = r.id)
       AND NOT EXISTS (SELECT 1 FROM offers o WHERE o.ride_id = r.id AND o.status = 'pending')`
  );
  for (const r of stuck) {
    await setStatus(r, "search_expired");
    await addEvent(r.id, "search_expired", null, { message: "Ofertas expiraram" });
    notifyRide(r);
  }
  return res.changes;
}

/** Aceite em transação: apenas um aceite vence por oferta/corrida. */
export async function acceptOffer(
  offerId: number,
  driverId: number
): Promise<{ ok: boolean; reason?: string; ride?: Ride }> {
  const result = await withTransaction(() => tryAccept(offerId, driverId));
  if (result.ok && result.ride) notifyRide(result.ride);
  return result;
}

async function tryAccept(offerId: number, driverId: number): Promise<{ ok: boolean; reason?: string; ride?: Ride }> {
  const offer = await getOne<Offer>("SELECT * FROM offers WHERE id = ?", offerId);
  if (!offer || offer.driver_id !== driverId) throw new Error("Oferta não encontrada.");
  if (offer.status !== "pending") return { ok: false, reason: "Oferta já disputada ou expirada." };
  if (offer.expires_at < new Date().toISOString()) {
    await runSql("UPDATE offers SET status = 'expired' WHERE id = ?", offerId);
    return { ok: false, reason: "Oferta expirada." };
  }
  const busy = await getOne(
    `SELECT 1 AS x FROM rides WHERE driver_id = ? AND status IN ('accepted','driver_arrived','code_validated','in_progress')`,
    driverId
  );
  if (busy) return { ok: false, reason: "Motorista já está em uma corrida." };
  const ride0 = (await getRide(offer.ride_id))!;
  if (ride0.status !== "searching")
    return { ok: false, reason: "Corrida já aceita por outro motorista." };

  const upd = await runSql(
    "UPDATE offers SET status = 'accepted' WHERE id = ? AND status = 'pending'",
    offerId
  );
  if (upd.changes === 0) return { ok: false, reason: "Oferta já aceita por outro toque." };

  await runSql(
    "UPDATE offers SET status = 'expired' WHERE ride_id = ? AND id != ? AND status = 'pending'",
    offer.ride_id,
    offerId
  );
  const code = String(Math.floor(1000 + Math.random() * 9000));
  await setStatus(ride0, "accepted", {
    driver_id: driverId,
    code,
    code_attempts: 0,
    accepted_at: new Date().toISOString(),
  });
  await addEvent(offer.ride_id, "accepted", driverId, { offer_id: offerId });
  return { ok: true, ride: (await getRide(offer.ride_id))! };
}

export async function declineOffer(offerId: number, driverId: number) {
  await runSql(
    "UPDATE offers SET status = 'declined' WHERE id = ? AND driver_id = ? AND status = 'pending'",
    offerId,
    driverId
  );
  const ride = await getRide((await getOne<Offer>("SELECT ride_id FROM offers WHERE id = ?", offerId))?.ride_id ?? -1);
  if (ride) notifyRide(ride);
}

export async function retrySearch(rideId: number): Promise<Ride> {
  const ride = (await getRide(rideId))!;
  if (ride.status !== "search_expired") throw new Error("Corrida não está expirada.");
  const radius = round2(ride.search_radius_km * 1.6);
  await setStatus(ride, "searching", { search_radius_km: radius });
  await addEvent(ride.id, "retry_search", ride.passenger_id, { radius_km: radius });
  await generateOffers(ride, radius);
  return (await getRide(rideId))!;
}

export async function markArrived(rideId: number, actorId: number): Promise<Ride> {
  const ride = (await getRide(rideId))!;
  if (ride.status !== "accepted") throw new Error("Corrida não está em deslocamento.");
  await setStatus(ride, "driver_arrived", { arrived_at: new Date().toISOString() });
  await addEvent(rideId, "driver_arrived", actorId);
  notifyRide((await getRide(rideId))!);
  return (await getRide(rideId))!;
}

export async function validateCode(
  rideId: number,
  passengerId: number,
  code: string
): Promise<{ ok: boolean; reason?: string }> {
  const ride = (await getRide(rideId))!;
  if (ride.driver_id !== passengerId && ride.passenger_id !== passengerId)
    return { ok: false, reason: "Sem acesso a esta corrida." };
  if (ride.status !== "accepted" && ride.status !== "driver_arrived")
    return { ok: false, reason: "Código só vale com motorista a caminho/chegado." };
  const max = Number(await setting("code_max_attempts", "3"));
  if (ride.code_attempts >= max)
    return { ok: false, reason: "Tentativas esgotadas — peça um novo código ao motorista." };
  if (code !== ride.code) {
    await runSql("UPDATE rides SET code_attempts = code_attempts + 1 WHERE id = ?", rideId);
    await addEvent(rideId, "code_wrong", passengerId, { attempts: ride.code_attempts + 1 });
    return { ok: false, reason: `Código incorreto (tentativa ${ride.code_attempts + 1} de ${max}).` };
  }
  await setStatus(ride, "code_validated");
  await addEvent(rideId, "code_validated", passengerId);
  notifyRide((await getRide(rideId))!);
  return { ok: true };
}

export async function resendCode(rideId: number, actorId: number): Promise<Ride> {
  const ride = (await getRide(rideId))!;
  const code = String(Math.floor(1000 + Math.random() * 9000));
  await setStatus(ride, ride.status, { code, code_attempts: 0 });
  await addEvent(rideId, "code_resent", actorId);
  notifyRide((await getRide(rideId))!);
  return (await getRide(rideId))!;
}

export async function startRide(rideId: number, actorId: number): Promise<Ride> {
  const ride = (await getRide(rideId))!;
  if (ride.status !== "code_validated") throw new Error("Código ainda não validado.");
  await setStatus(ride, "in_progress", { started_at: new Date().toISOString() });
  await addEvent(rideId, "started", actorId);
  notifyRide((await getRide(rideId))!);
  return (await getRide(rideId))!;
}

export async function completeRide(rideId: number, actorId: number): Promise<Ride> {
  const ride = (await getRide(rideId))!;
  if (ride.status !== "in_progress") throw new Error("Corrida não está em andamento.");
  await setStatus(ride, "completed", { completed_at: new Date().toISOString() });
  await addEvent(rideId, "completed", actorId);
  // pagamento fica em estado separado, pendente até confirmação
  const exists = await getOne("SELECT 1 AS x FROM payments WHERE ride_id = ?", rideId);
  if (!exists) {
    await runSql(
      "INSERT INTO payments (ride_id, method, amount, status) VALUES (?,?,?,'pending')",
      rideId,
      ride.payment_method,
      ride.fare
    );
  }
  if (ride.driver_id) {
    await runSql("UPDATE users SET rides_count = rides_count + 1 WHERE id = ?", ride.driver_id);
  }
  await revokeShare(rideId);
  const payment = await getPayment(rideId);
  notifyRide(
    (await getRide(rideId))!,
    payment ? { type: "payment", rideId, userIds: rideParticipants(ride), payment } : undefined
  );
  return (await getRide(rideId))!;
}

export async function cancelRide(
  rideId: number,
  actorId: number,
  reason: string | null
): Promise<{ ride: Ride; fee: number }> {
  const ride = (await getRide(rideId))!;
  if (!["searching", "search_expired", "accepted", "driver_arrived"].includes(ride.status))
    throw new Error("Corrida não pode mais ser cancelada.");
  const fee = ["accepted", "driver_arrived"].includes(ride.status)
    ? Number(await setting("cancel_fee", "5"))
    : 0;
  await setStatus(ride, "cancelled", {
    cancelled_at: new Date().toISOString(),
    cancel_reason: reason,
    cancel_fee: fee,
  });
  await runSql("UPDATE offers SET status = 'expired' WHERE ride_id = ? AND status = 'pending'", rideId);
  await addEvent(rideId, "cancelled", actorId, { reason, fee });
  await revokeShare(rideId);
  const updated = (await getRide(rideId))!;
  notifyRide(updated);
  return { ride: updated, fee };
}

/** Taxa de cancelamento que seria cobrada agora (para exibir antes de confirmar). */
export async function cancelFeeNow(rideId: number): Promise<number> {
  const ride = (await getRide(rideId))!;
  return ["accepted", "driver_arrived"].includes(ride.status)
    ? Number(await setting("cancel_fee", "5"))
    : 0;
}

// ---------------------------------------------------------------- pagamento

export async function getPayment(rideId: number): Promise<Payment | undefined> {
  return getOne<Payment>("SELECT * FROM payments WHERE ride_id = ?", rideId);
}

/** Evento do provedor (Pix/cartão). Idempotente por provider_event_id. */
export async function recordPaymentEvent(
  rideId: number,
  eventId: string,
  event: "paid" | "failed" | "refunded"
): Promise<{ payment: Payment; processed: boolean }> {
  const payment = await getPayment(rideId);
  if (!payment) throw new Error("Sem pagamento para esta corrida.");
  const dup = await getOne("SELECT 1 AS x FROM payments WHERE provider_event_id = ?", eventId);
  if (dup) return { payment, processed: false };
  const status = event === "paid" ? "paid" : event === "failed" ? "failed" : "refunded";
  await runSql(
    "UPDATE payments SET status = ?, provider_event_id = ?, paid_at = ? WHERE id = ?",
    status,
    eventId,
    event === "paid" ? new Date().toISOString() : payment.paid_at,
    payment.id
  );
  const ride = (await getRide(rideId))!;
  await addEvent(rideId, `payment_${event}`, null, { event_id: eventId });
  const updated = (await getPayment(rideId))!;
  broadcast({ type: "payment", rideId, userIds: rideParticipants(ride), payment: updated });
  return { payment: updated, processed: true };
}

export async function markCashReceived(rideId: number, actorId: number): Promise<Payment> {
  const payment = await getPayment(rideId);
  if (!payment) throw new Error("Sem pagamento para esta corrida.");
  await runSql(
    "UPDATE payments SET status = 'received_cash', paid_at = ? WHERE id = ?",
    new Date().toISOString(),
    payment.id
  );
  await addEvent(rideId, "cash_received", actorId);
  const ride = (await getRide(rideId))!;
  const updated = (await getPayment(rideId))!;
  broadcast({ type: "payment", rideId, userIds: rideParticipants(ride), payment: updated });
  return updated;
}

// ---------------------------------------------------------------- extrato do motorista

export async function earnings(driverId: number, sinceIso: string): Promise<EarningsRow> {
  const rows = await getAll<{
    fare: number;
    commission: number;
    net: number;
    payment_method: string;
    pstatus: string | null;
  }>(
    `SELECT r.fare, r.commission, r.net, r.payment_method, p.status AS pstatus
     FROM rides r LEFT JOIN payments p ON p.ride_id = r.id
     WHERE r.driver_id = ? AND r.status = 'completed' AND r.completed_at >= ?`,
    driverId,
    sinceIso
  );
  const paidOut = await getOne<{ s: number | null }>(
    "SELECT COALESCE(SUM(amount),0) AS s FROM payouts WHERE driver_id = ? AND created_at >= ?",
    driverId,
    sinceIso
  );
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
    pending_payout: round2(Math.max(0, net - Number(paidOut?.s ?? 0))),
    rides: rows.length,
  };
}

export async function createPayout(driverId: number): Promise<{ payout: { id: number; amount: number } }> {
  const e = await earnings(driverId, "1970-01-01");
  const amount = e.net;
  const res = await runSql(
    "INSERT INTO payouts (driver_id, amount, period_start, period_end) VALUES (?,?, '1970-01-01', datetime('now'))",
    driverId,
    amount
  );
  return { payout: { id: res.lastInsertRowid, amount } };
}

// ---------------------------------------------------------------- avaliações, mensagens, compartilhamento

export async function addRating(rideId: number, fromId: number, toId: number, stars: number, comment: string | null) {
  await runSql(
    "INSERT INTO ratings (ride_id, from_user, to_user, stars, comment) VALUES (?,?,?,?,?)",
    rideId,
    fromId,
    toId,
    stars,
    comment
  );
  const agg = await getOne<{ avg: number | null; n: number }>(
    "SELECT AVG(stars) AS avg, COUNT(*) AS n FROM ratings WHERE to_user = ?",
    toId
  );
  await runSql(
    "UPDATE users SET rating = ?, rating_count = ? WHERE id = ?",
    round2(Number(agg?.avg ?? 0)),
    Number(agg?.n ?? 0),
    toId
  );
  if (fromId !== toId) {
    const ride = await getRide(rideId);
    if (ride?.driver_id === fromId)
      await runSql("UPDATE users SET praise_count = praise_count + 1 WHERE id = ?", toId);
  }
  await addEvent(rideId, "rated", fromId, { to: toId, stars });
}

export async function rideRatings(rideId: number) {
  return getAll<{ id: number; from_user: number; to_user: number; stars: number; comment: string | null }>(
    "SELECT * FROM ratings WHERE ride_id = ?",
    rideId
  );
}

export async function addMessage(rideId: number, senderId: number, body: string) {
  const res = await runSql("INSERT INTO messages (ride_id, sender_id, body) VALUES (?,?,?)", rideId, senderId, body);
  const message = await getOne("SELECT * FROM messages WHERE id = ?", res.lastInsertRowid);
  const ride = (await getRide(rideId))!;
  broadcast({ type: "message", rideId, userIds: rideParticipants(ride), message: message as never });
  return message;
}

export async function rideMessages(rideId: number) {
  return getAll("SELECT * FROM messages WHERE ride_id = ? ORDER BY id", rideId);
}

export async function createShare(rideId: number): Promise<{ token: string; url: string; expires_at: string }> {
  const token = Math.random().toString(36).slice(2, 10);
  const expires = new Date(Date.now() + 2 * 3600e3).toISOString();
  await runSql("INSERT INTO shares (ride_id, token, expires_at) VALUES (?,?,?)", rideId, token, expires);
  return { token, url: `/c/${token}`, expires_at: expires };
}

export async function shareByToken(token: string) {
  const s = await getOne<{ ride_id: number }>(
    "SELECT * FROM shares WHERE token = ? AND revoked = 0 AND expires_at > datetime('now')",
    token
  );
  if (!s) return undefined;
  return getRide(s.ride_id);
}

export async function revokeShare(rideId: number) {
  await runSql("UPDATE shares SET revoked = 1 WHERE ride_id = ?", rideId);
}

export async function activeShare(rideId: number): Promise<{ token: string; url: string; expires_at: string } | undefined> {
  const s = await getOne<{ token: string; expires_at: string }>(
    "SELECT * FROM shares WHERE ride_id = ? AND revoked = 0 AND expires_at > datetime('now') ORDER BY id DESC LIMIT 1",
    rideId
  );
  if (!s) return undefined;
  return { token: s.token, url: `/c/${s.token}`, expires_at: s.expires_at };
}