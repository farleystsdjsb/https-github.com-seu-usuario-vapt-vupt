// Login por app: o Painel ADM só aceita o e-mail do administrador e
// cada app (Passageiro/Motorista) só aceita contas do seu papel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot } from "./helpers.js";

async function loginWith(base: string, body: Record<string, unknown>, appId: string) {
  const r = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(appId ? { "x-vv-app": appId } : {}) },
    body: JSON.stringify(body),
  });
  return { status: r.status, data: (await r.json()) as { token?: string; user?: { role: string } } };
}

test("painel ADM só reconhece o e-mail do administrador", async (t) => {
  const h = await boot();
  t.after(h.close);

  // farley (e-mail e usuário) entra no Painel ADM
  const byEmail = await loginWith(h.base, { user: "farleyevolucao@gmail.com", password: "D214408FBs@!#" }, "admin");
  assert.equal(byEmail.status, 200);
  assert.equal(byEmail.data.user?.role, "admin");
  const byUser = await loginWith(h.base, { user: "farley", password: "D214408FBs@!#" }, "admin");
  assert.equal(byUser.status, 200);

  // senha errada não entra
  const wrong = await loginWith(h.base, { user: "farleyevolucao@gmail.com", password: "errada" }, "admin");
  assert.equal(wrong.status, 401);

  // outros usuários (inclusive outra admin) ficam fora
  const carla = await loginWith(h.base, { user: "carla", password: "123456" }, "admin");
  assert.equal(carla.status, 403);
  const bruno = await loginWith(h.base, { user: "bruno", password: "123456" }, "admin");
  assert.equal(bruno.status, 403);
  const ana = await loginWith(h.base, { user: "ana", password: "123456" }, "admin");
  assert.equal(ana.status, 403);
});

test("cada app só aceita contas do seu papel", async (t) => {
  const h = await boot();
  t.after(h.close);

  // app do motorista: só motorista
  assert.equal((await loginWith(h.base, { user: "bruno", password: "123456" }, "driver")).status, 200);
  assert.equal((await loginWith(h.base, { user: "ana", password: "123456" }, "driver")).status, 403);
  assert.equal((await loginWith(h.base, { user: "carla", password: "123456" }, "driver")).status, 403);

  // app do passageiro: só passageiro
  assert.equal((await loginWith(h.base, { user: "ana", password: "123456" }, "passenger")).status, 200);
  assert.equal((await loginWith(h.base, { user: "bruno", password: "123456" }, "passenger")).status, 403);

  // navegador/web (sem cabeçalho): sem restrição — continua funcionando igual
  assert.equal((await loginWith(h.base, { user: "bruno", password: "123456" }, "")).status, 200);
});

test("sessão antiga de papel errado é recusada no /api/me", async (t) => {
  const h = await boot();
  t.after(h.close);

  // bruno loga sem restrição (token vale em qualquer app no servidor web)
  const tok = (await loginWith(h.base, { user: "bruno", password: "123456" }, "")).data.token!;
  const ok = await fetch(`${h.base}/api/me`, { headers: { authorization: `Bearer ${tok}` } });
  assert.equal(ok.status, 200);
  const noDriver = await fetch(`${h.base}/api/me`, { headers: { authorization: `Bearer ${tok}`, "x-vv-app": "driver" } });
  assert.equal(noDriver.status, 200);
  const noAdmin = await fetch(`${h.base}/api/me`, { headers: { authorization: `Bearer ${tok}`, "x-vv-app": "admin" } });
  assert.equal(noAdmin.status, 401); // painel ADM recusa a sessão do motorista
});