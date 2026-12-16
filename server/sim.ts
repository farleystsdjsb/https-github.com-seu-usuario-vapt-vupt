import { getOne, getAll, runSql } from "./db.js";
import { broadcast } from "./realtime.js";
import { getRide } from "./domain.js";
import { roadKm, round2 } from "./geo.js";
import type { Ride } from "../shared/types.js";

// Simulação de GPS: aproxima o motorista do embarque enquanto a corrida
// está em "accepted"/"driver_arrived". Em produção viria do GPS em segundo
// plano do aparelho (no APK via Capacitor; no web, limitação documentada).

const SPEED_KMH = 24;

export async function advanceRide(rideId: number, seconds: number): Promise<void> {
  const ride = await getRide(rideId);
  if (!ride || !ride.driver_id) return;
  if (ride.status !== "accepted" && ride.status !== "driver_arrived") return;

  const driver = await getOne<{ last_lat: number | null; last_lng: number | null }>(
    "SELECT last_lat, last_lng FROM users WHERE id = ?",
    ride.driver_id
  );
  if (!driver || driver.last_lat == null || driver.last_lng == null) return;

  const totalKm = roadKm(driver.last_lat, driver.last_lng, ride.pickup_lat, ride.pickup_lng);
  if (totalKm < 0.05) return;

  const stepKm = (SPEED_KMH * seconds) / 3600;
  const frac = Math.min(1, stepKm / totalKm);
  const lat = driver.last_lat + (ride.pickup_lat - driver.last_lat) * frac;
  const lng = driver.last_lng + (ride.pickup_lng - driver.last_lng) * frac;
  await runSql("UPDATE users SET last_lat = ?, last_lng = ? WHERE id = ?", lat, lng, ride.driver_id);
  await runSql("INSERT INTO positions (user_id, lat, lng) VALUES (?,?,?)", ride.driver_id, lat, lng);

  const remainKm = roadKm(lat, lng, ride.pickup_lat, ride.pickup_lng);
  const etaMin = Math.max(0, Math.round((remainKm / SPEED_KMH) * 60));
  broadcast({
    type: "driver_position",
    rideId,
    userIds: [ride.passenger_id, ride.driver_id],
    lat: round2(lat * 10000) / 10000,
    lng: round2(lng * 10000) / 10000,
    etaMin,
  });
}

export async function advanceAll(seconds: number): Promise<void> {
  const rides = await getAll<{ id: number }>(
    `SELECT id FROM rides WHERE status IN ('accepted','driver_arrived') AND driver_id IS NOT NULL`
  );
  for (const r of rides) await advanceRide(r.id, seconds);
}

/** Posição atual do motorista de uma corrida (para telas). */
export async function driverPosition(
  ride: Ride
): Promise<{ lat: number; lng: number; etaMin: number } | null> {
  if (!ride.driver_id) return null;
  const d = await getOne<{ last_lat: number | null; last_lng: number | null }>(
    "SELECT last_lat, last_lng FROM users WHERE id = ?",
    ride.driver_id
  );
  if (!d || d.last_lat == null || d.last_lng == null) return null;
  const km = roadKm(d.last_lat, d.last_lng, ride.pickup_lat, ride.pickup_lng);
  return { lat: d.last_lat, lng: d.last_lng, etaMin: Math.max(0, Math.round((km / SPEED_KMH) * 60)) };
}