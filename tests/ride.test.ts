import { test } from "node:test";
import assert from "node:assert/strict";
import { boot } from "./helpers.js";

interface RideDetail {
  ride: {
    id: number;
    status: string;
    code: string | null;
    fare: number;
    net: number;
    commission: number;
    driver_id: number | null;
  };
  driver: { id: number; name: string; rating: number } | null;
  vehicle: { model: string; color: string; plate: string } | null;
  payment: { id: number; status: string; amount: number } | null;
  events: { type: string }[];
  offers: { id: number; driver_id: number; status: string; payout: number }[];
  share: { token: string } | null;
}

test("corrida de ponta a ponta: pedido → aceite → código → viagem → recibo → extrato → painel", async () => {
  const { ana, bruno, carla } = await boot();

  // motorista fica online perto do embarque
  await bruno.call("POST", "/api/driver/online", { lat: -23.565, lng: -46.66 });

  // passageiro cotiza e pede
  const quote = await ana.call<{ id: number; fare: number }>("POST", "/api/quotes", {
    pickup: { label: "Av. Paulista, 1000", lat: -23.5615, lng: -46.6555 },
    dropoff: { label: "Parque Ibirapuera, portão 3", lat: -23.5874, lng: -46.6576 },
    category: "economico",
  });
  assert.equal(quote.status, 200);

  const created = await ana.call<RideDetail>("POST", "/api/rides", {
    quoteId: quote.data.id,
    paymentMethod: "pix",
    reference: "Portão amarelo",
  });
  assert.equal(created.status, 200);
  assert.equal(created.data.ride.status, "searching");
  const rideId = created.data.ride.id;

  // motorista vê oferta com prazo, distância e ganho
  const offers = await bruno.call<{ id: number; eta_min: number; payout: number; expires_at: string }[]>(
    "GET",
    "/api/driver/offers"
  );
  assert.equal(offers.status, 200);
  assert.ok(offers.data.length >= 1, "deve haver oferta para o motorista");
  const offer = offers.data[0];
  assert.ok(offer.eta_min > 0);
  assert.ok(offer.payout > 0);
  assert.ok(offer.expires_at, "oferta com prazo visível");

  // aceite
  const accepted = await bruno.call<RideDetail>("POST", `/api/driver/offers/${offer.id}/accept`);
  assert.equal(accepted.status, 200);
  assert.equal(accepted.data.ride.status, "accepted");
  assert.ok(accepted.data.ride.code, "código de embarque gerado");
  assert.ok(accepted.data.driver, "passageiro vê motorista");
  assert.ok(accepted.data.vehicle, "passageiro vê veículo");

  // chegada + código
  await bruno.call("POST", `/api/driver/rides/${rideId}/arrived`);
  const wrong = await ana.call("POST", `/api/rides/${rideId}/code`, { code: "0000" });
  assert.equal(wrong.status, 422, "código incorreto é recusado");
  const ok = await ana.call<RideDetail>("POST", `/api/rides/${rideId}/code`, {
    code: accepted.data.ride.code!,
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.ride.status, "code_validated");

  // início e conclusão
  await bruno.call("POST", `/api/driver/rides/${rideId}/start`);
  const done = await bruno.call<RideDetail>("POST", `/api/driver/rides/${rideId}/complete`);
  assert.equal(done.status, 200);
  assert.equal(done.data.ride.status, "completed");
  assert.equal(done.data.payment?.status, "pending", "pagamento fica pendente até confirmação");

  // confirmação do provedor (Pix), com evento duplicado
  const ev1 = await bruno.call<{ processed: boolean }>("POST", `/api/rides/${rideId}/payment-event`, {
    event: "paid",
    event_id: "evt-1",
  });
  assert.equal(ev1.data.processed, true);
  const ev2 = await bruno.call<{ processed: boolean }>("POST", `/api/rides/${rideId}/payment-event`, {
    event: "paid",
    event_id: "evt-1",
  });
  assert.equal(ev2.data.processed, false, "evento duplicado não processa duas vezes");

  // ganho entra no extrato diário
  const earn = await bruno.call<{ gross: number; commission: number; net: number; rides: number }>(
    "GET",
    "/api/driver/earnings?period=day"
  );
  assert.equal(earn.data.rides, 1);
  assert.equal(earn.data.gross, done.data.ride.fare);
  assert.equal(
    Math.round((earn.data.gross - earn.data.commission) * 100) / 100,
    earn.data.net
  );
  assert.ok(earn.data.net > 0);

  // painel reflete a mesma corrida
  const overview = await carla.call<{ ridesCompleted: number; revenueTotal: number }>("GET", "/api/admin/overview");
  assert.equal(overview.data.ridesCompleted, 1);
  assert.equal(overview.data.revenueTotal, done.data.ride.fare);
  const adminRides = await carla.call<{ id: number; status: string }[]>("GET", "/api/admin/rides");
  assert.ok(adminRides.data.some((r) => r.id === rideId && r.status === "completed"));

  // avaliação nos dois sentidos
  await ana.call("POST", `/api/rides/${rideId}/rate`, { stars: 5, comment: "Ótimo!" });
  await bruno.call("POST", `/api/rides/${rideId}/rate`, { stars: 5 });
  const meB = await bruno.call<{ user: { rating: number } }>("GET", "/api/me");
  assert.ok(meB.data.user.rating >= 4.9);

  // histórico para o passageiro
  const hist = await ana.call<{ id: number; status: string }[]>("GET", "/api/rides/history");
  assert.ok(hist.data.some((r) => r.id === rideId && r.status === "completed"));
});

test("aceites concorrentes: apenas um vence", async () => {
  const { ana, bruno, diego, carla } = await boot();
  // admin aprova documentos pendentes do Diego para liberá-lo
  const docs = await carla.call<{ id: number; status: string }[]>("GET", "/api/admin/documents");
  for (const d of docs.data.filter((x) => x.status === "pending")) {
    await carla.call("POST", `/api/admin/documents/${d.id}/review`, { status: "approved" });
  }
  await bruno.call("POST", "/api/driver/online", { lat: -23.565, lng: -46.66 });
  await diego.call("POST", "/api/driver/online", { lat: -23.57, lng: -46.65 });

  const quote = await ana.call<{ id: number }>("POST", "/api/quotes", {
    pickup: { label: "Av. Paulista, 1000", lat: -23.5615, lng: -46.6555 },
    dropoff: { label: "Praça da Sé, 1", lat: -23.5503, lng: -46.6339 },
  });
  const created = await ana.call<{ ride: { id: number } }>("POST", "/api/rides", {
    quoteId: quote.data.id,
    paymentMethod: "pix",
  });
  const rideId = created.data.ride.id;

  const [bOffers, dOffers] = await Promise.all([
    bruno.call<{ id: number }[]>("GET", "/api/driver/offers"),
    diego.call<{ id: number }[]>("GET", "/api/driver/offers"),
  ]);
  const bOffer = bOffers.data.find((o) => o.id);
  const dOffer = dOffers.data.find((o) => o.id);
  assert.ok(bOffer && dOffer, "os dois recebem oferta");

  const first = await bruno.call("POST", `/api/driver/offers/${bOffer.id}/accept`);
  assert.equal(first.status, 200);
  const second = await diego.call("POST", `/api/driver/offers/${dOffer.id}/accept`);
  assert.equal(second.status, 409, "segundo aceite é recusado");

  // corrida simultânea bloqueada para o mesmo motorista
  const quote2 = await ana.call<{ id: number }>("POST", "/api/quotes", {
    pickup: { label: "Av. Paulista, 1000", lat: -23.5615, lng: -46.6555 },
    dropoff: { label: "Mercado Municipal", lat: -23.5417, lng: -46.6299 },
  });
  const ride2 = await ana.call<{ ride: { id: number } }>("POST", "/api/rides", {
    quoteId: quote2.data.id,
    paymentMethod: "pix",
  });
  const offers2 = await bruno.call<{ id: number }[]>("GET", "/api/driver/offers");
  assert.ok(
    !offers2.data.some((o) => o.id),
    "motorista em corrida não recebe novas ofertas"
  );
  void ride2;
});

test("ausência de motorista: busca expira e nova tentativa amplia o raio", async () => {
  const { ana, bruno } = await boot();
  const quote = await ana.call<{ id: number }>("POST", "/api/quotes", {
    pickup: { label: "Av. Paulista, 1000", lat: -23.5615, lng: -46.6555 },
    dropoff: { label: "Aeroporto de Congonhas", lat: -23.6267, lng: -46.6574 },
  });
  const created = await ana.call<{ ride: { id: number; status: string } }>("POST", "/api/rides", {
    quoteId: quote.data.id,
    paymentMethod: "card",
  });
  assert.equal(created.data.ride.status, "search_expired", "ninguém online → expira na hora");

  // motorista chega e tenta de novo (perto o bastante para o raio ampliado)
  await bruno.call("POST", "/api/driver/online", { lat: -23.58, lng: -46.66 });
  const retry = await ana.call<{ ride: { id: number; status: string; search_radius_km: number } }>(
    "POST",
    `/api/rides/${created.data.ride.id}/retry`
  );
  assert.equal(retry.data.ride.status, "searching");
  assert.ok(retry.data.ride.search_radius_km > 3, "raio ampliado");
});

test("cancelamento com taxa antes e depois do aceite", async () => {
  const { ana, bruno } = await boot();
  const quote = await ana.call<{ id: number }>("POST", "/api/quotes", {
    pickup: { label: "Av. Paulista, 1000", lat: -23.5615, lng: -46.6555 },
    dropoff: { label: "Praça da Sé, 1", lat: -23.5503, lng: -46.6339 },
  });
  const created = await ana.call<{ ride: { id: number } }>("POST", "/api/rides", {
    quoteId: quote.data.id,
    paymentMethod: "pix",
  });
  const feeBefore = await ana.call<{ fee: number }>("GET", `/api/rides/${created.data.ride.id}/cancel-fee`);
  assert.equal(feeBefore.data.fee, 0, "cancelar durante a busca é grátis");
  const c1 = await ana.call<{ fee: number }>("POST", `/api/rides/${created.data.ride.id}/cancel`, {
    reason: "mudança de planos",
  });
  assert.equal(c1.data.fee, 0);

  // segunda corrida, cancela depois do aceite
  await bruno.call("POST", "/api/driver/online", { lat: -23.565, lng: -46.66 });
  const quote2 = await ana.call<{ id: number }>("POST", "/api/quotes", {
    pickup: { label: "Av. Paulista, 1000", lat: -23.5615, lng: -46.6555 },
    dropoff: { label: "Praça da Sé, 1", lat: -23.5503, lng: -46.6339 },
  });
  const created2 = await ana.call<{ ride: { id: number } }>("POST", "/api/rides", {
    quoteId: quote2.data.id,
    paymentMethod: "pix",
  });
  const offers = await bruno.call<{ id: number }[]>("GET", "/api/driver/offers");
  await bruno.call("POST", `/api/driver/offers/${offers.data[0].id}/accept`);
  const feeAfter = await ana.call<{ fee: number }>("GET", `/api/rides/${created2.data.ride.id}/cancel-fee`);
  assert.equal(feeAfter.data.fee, 5, "taxa exibida antes de confirmar");
  const c2 = await ana.call<{ ride: { status: string; cancel_fee: number } }>(
    "POST",
    `/api/rides/${created2.data.ride.id}/cancel`,
    { reason: "esperei demais" }
  );
  assert.equal(c2.data.ride.status, "cancelled");
  assert.equal(c2.data.ride.cancel_fee, 5);
});

test("código incorreto esgota tentativas; reenvio restaura", async () => {
  const { ana, bruno } = await boot();
  await bruno.call("POST", "/api/driver/online", { lat: -23.565, lng: -46.66 });
  const quote = await ana.call<{ id: number }>("POST", "/api/quotes", {
    pickup: { label: "Av. Paulista, 1000", lat: -23.5615, lng: -46.6555 },
    dropoff: { label: "Praça da Sé, 1", lat: -23.5503, lng: -46.6339 },
  });
  const created = await ana.call<{ ride: { id: number; code: string } }>("POST", "/api/rides", {
    quoteId: quote.data.id,
    paymentMethod: "pix",
  });
  const rideId = created.data.ride.id;
  const offers = await bruno.call<{ id: number }[]>("GET", "/api/driver/offers");
  const acc = await bruno.call<{ ride: { code: string } }>("POST", `/api/driver/offers/${offers.data[0].id}/accept`);
  await bruno.call("POST", `/api/driver/rides/${rideId}/arrived`);

  for (let i = 0; i < 3; i++) {
    const r = await ana.call("POST", `/api/rides/${rideId}/code`, { code: "12a3" });
    assert.equal(r.status, 422);
  }
  const fourth = await ana.call<{ reason: string }>("POST", `/api/rides/${rideId}/code`, { code: "12a3" });
  assert.match(fourth.data.reason!, /esgotadas/i);

  const resend = await bruno.call<{ ride: { code: string; code_attempts: number } }>(
    "POST",
    `/api/driver/rides/${rideId}/code-resend`
  );
  assert.equal(resend.data.ride.code_attempts, 0);
  const ok = await ana.call("POST", `/api/rides/${rideId}/code`, { code: resend.data.ride.code });
  assert.equal(ok.status, 200);
  void acc;
});

test("reconexão: estado da corrida é restaurado em nova sessão", async () => {
  const { ana, bruno, login, api } = await boot();
  await bruno.call("POST", "/api/driver/online", { lat: -23.565, lng: -46.66 });
  const quote = await ana.call<{ id: number }>("POST", "/api/quotes", {
    pickup: { label: "Av. Paulista, 1000", lat: -23.5615, lng: -46.6555 },
    dropoff: { label: "Praça da Sé, 1", lat: -23.5503, lng: -46.6339 },
  });
  const created = await ana.call<{ ride: { id: number } }>("POST", "/api/rides", {
    quoteId: quote.data.id,
    paymentMethod: "pix",
  });
  const offers = await bruno.call<{ id: number }[]>("GET", "/api/driver/offers");
  await bruno.call("POST", `/api/driver/offers/${offers.data[0].id}/accept`);

  // nova sessão (como se o app tivesse reiniciado)
  const ana2 = api(await login("(11) 91111-0001"));
  const active = await ana2.call<{ ride: { id: number; status: string } }>("GET", "/api/rides/active");
  assert.equal(active.data.ride.id, created.data.ride.id);
  assert.equal(active.data.ride.status, "accepted");
});

test("dinheiro: registro separado e repasse do motorista", async () => {
  const { ana, bruno, carla } = await boot();
  await bruno.call("POST", "/api/driver/online", { lat: -23.565, lng: -46.66 });
  const quote = await ana.call<{ id: number }>("POST", "/api/quotes", {
    pickup: { label: "Av. Paulista, 1000", lat: -23.5615, lng: -46.6555 },
    dropoff: { label: "Praça da Sé, 1", lat: -23.5503, lng: -46.6339 },
  });
  const created = await ana.call<{ ride: { id: number } }>("POST", "/api/rides", {
    quoteId: quote.data.id,
    paymentMethod: "cash",
  });
  const rideId = created.data.ride.id;
  const offers = await bruno.call<{ id: number }[]>("GET", "/api/driver/offers");
  await bruno.call("POST", `/api/driver/offers/${offers.data[0].id}/accept`);
  await bruno.call("POST", `/api/driver/rides/${rideId}/arrived`);
  const code = (await bruno.call<{ ride: { code: string } }>("GET", `/api/rides/${rideId}`)).data.ride.code!;
  await ana.call("POST", `/api/rides/${rideId}/code`, { code });
  await bruno.call("POST", `/api/driver/rides/${rideId}/start`);
  await bruno.call("POST", `/api/driver/rides/${rideId}/complete`);

  const cash = await bruno.call<{ payment: { status: string } }>("POST", `/api/driver/rides/${rideId}/cash`);
  assert.equal(cash.data.payment.status, "received_cash");

  const earn = await bruno.call<{ cash_received: number; net: number }>("GET", "/api/driver/earnings?period=day");
  assert.equal(earn.data.cash_received, earn.data.net);

  const meB = await bruno.call<{ user: { id: number } }>("GET", "/api/me");
  const payout = await carla.call<{ payout: { amount: number } }>("POST", "/api/admin/payouts", {
    driverId: meB.data.user.id, // id real do motorista (o seed pode ter ids deslocados)
  });
  assert.ok(payout.data.payout.amount > 0);
});

test("compartilhamento: link temporário revogável e encerrado ao cancelar", async () => {
  const { ana, bruno, base } = await boot();
  await bruno.call("POST", "/api/driver/online", { lat: -23.565, lng: -46.66 });
  const quote = await ana.call<{ id: number }>("POST", "/api/quotes", {
    pickup: { label: "Av. Paulista, 1000", lat: -23.5615, lng: -46.6555 },
    dropoff: { label: "Praça da Sé, 1", lat: -23.5503, lng: -46.6339 },
  });
  const created = await ana.call<{ ride: { id: number } }>("POST", "/api/rides", {
    quoteId: quote.data.id,
    paymentMethod: "pix",
  });
  const rideId = created.data.ride.id;
  const offers = await bruno.call<{ id: number }[]>("GET", "/api/driver/offers");
  await bruno.call("POST", `/api/driver/offers/${offers.data[0].id}/accept`);

  const share = await ana.call<{ token: string }>("POST", `/api/rides/${rideId}/share`);
  const pub = await fetch(`${base}/api/share/${share.data.token}`);
  assert.equal(pub.status, 200);

  await ana.call("DELETE", `/api/rides/${rideId}/share`);
  const pub2 = await fetch(`${base}/api/share/${share.data.token}`);
  assert.equal(pub2.status, 404, "link revogado deixa de funcionar");
});