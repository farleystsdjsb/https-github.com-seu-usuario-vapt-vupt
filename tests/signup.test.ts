// Cadastro com função: passageiro, motorista (com veículo e documentos) e admin.
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot } from "./helpers.js";

test("cadastro cria passageiro, motorista com docs aprovados na demo e admin", async (t) => {
  const h = await boot();
  t.after(h.close);

  async function signup(body: Record<string, unknown>) {
    const r = await fetch(`${h.base}/api/auth/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: r.status, data: (await r.json()) as { token?: string; user?: { role: string } } };
  }

  // passageiro (padrão quando role não vem)
  const p = await signup({ user: "novo.passeiro", password: "123", name: "Novo Passageiro" });
  assert.equal(p.status, 200);
  assert.equal(p.data.user?.role, "passenger");

  // motorista com veículo: docs aprovados na demo → pode ficar online na hora
  const d = await signup({
    user: "novo.motorista", password: "123", name: "Novo Motorista",
    role: "driver",
    vehicle: { model: "Fiat Pulse", color: "Preto", plate: "vvp-1d23" },
  });
  assert.equal(d.status, 200);
  assert.equal(d.data.user?.role, "driver");
  const mot = h.api(d.data.token!);
  const meD = await mot.call<{ vehicle: { plate: string } | null; documents: { kind: string; status: string }[] }>(
    "GET", "/api/me"
  );
  assert.equal(meD.data.vehicle?.plate, "VVP-1D23");
  assert.equal(meD.data.documents.length, 4);
  assert.ok(meD.data.documents.every((x) => x.status === "approved"));
  const on = await mot.call<{ ok: boolean; reason?: string }>("POST", "/api/driver/online", {
    lat: -23.565, lng: -46.66,
  });
  assert.equal(on.status, 200);

  // admin
  const a = await signup({ user: "novo.admin", password: "123", name: "Nova Administração", role: "admin" });
  assert.equal(a.status, 200);
  assert.equal(a.data.user?.role, "admin");

  // usuário repetido
  const dup = await signup({ user: "novo.admin", password: "123", name: "Outro" });
  assert.equal(dup.status, 409);
});