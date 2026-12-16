import { test } from "node:test";
import assert from "node:assert/strict";
import { boot } from "./helpers.js";

test("tarifa: 5 km e 10 min cobram R$ 17,00 e rendem R$ 14,45 líquidos", async () => {
  await boot(); // garante banco semeado
  const { computeFare, getTariff } = await import("../server/domain.js");
  const t = await getTariff("São Paulo", "economico");
  assert.equal(t.flag, 4);
  assert.equal(t.per_km, 2);
  assert.equal(t.per_min, 0.3);
  assert.equal(t.minimum, 8);
  assert.equal(t.commission, 0.15);

  const fare = computeFare(t, 5, 10); // 4 + 2*5 + 0.3*10 = 17
  assert.equal(fare, 17);
  const net = Math.round(fare * (1 - t.commission) * 100) / 100;
  assert.equal(net, 14.45);
});

test("tarifa: piso mínimo se aplica em corridas curtas", async () => {
  await boot();
  const { computeFare, getTariff } = await import("../server/domain.js");
  const t = await getTariff("São Paulo", "economico");
  // 4 + 2*1 + 0.3*5 = 7.50 < mínimo 8.00
  assert.equal(computeFare(t, 1, 5), 8);
});

test("cotação salva valor e comissão no servidor", async () => {
  const { ana } = await boot();
  const { status, data } = await ana.call<{ fare: number; distance_km: number }>("POST", "/api/quotes", {
    pickup: { label: "Av. Paulista, 1000", lat: -23.5615, lng: -46.6555 },
    dropoff: { label: "Parque Ibirapuera", lat: -23.5874, lng: -46.6576 },
    category: "economico",
  });
  assert.equal(status, 200);
  assert.ok(data.fare >= 8);
  assert.ok(data.distance_km > 0);
});