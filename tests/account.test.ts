// Conta do administrador: recuperação de senha por código (e-mail + WhatsApp reais; sem chaves o código volta na resposta),
// troca de senha logado e troca de e-mail (a recuperação passa a usar o novo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot } from "./helpers.js";

const FARLEY_PASS = "D214408FBs@!#";

async function j(base: string, p: string, body?: unknown, token?: string, appId?: string) {
  const r = await fetch(`${base}${p}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(appId ? { "x-vv-app": appId } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await r.json()) as Record<string, unknown>;
  } catch {
    /* sem corpo */
  }
  return { status: r.status, data };
}

async function farleyToken(base: string): Promise<string> {
  const r = await j(base, "/api/auth/login", { user: "farley", password: FARLEY_PASS });
  assert.equal(r.status, 200);
  return r.data.token as string;
}

test("recuperação de senha: código, código errado e senha nova", async (t) => {
  const h = await boot();
  t.after(h.close);

  // pede o código — sai para o e-mail da conta (sem chaves no teste, volta na resposta)
  const f = await j(h.base, "/api/auth/forgot", { user: "farley" });
  assert.equal(f.status, 200);
  const code = String(f.data.code);
  assert.equal(f.data.email, "farleyevolucao@gmail.com");
  assert.match(code, /^\d{6}$/);

  // usuário inexistente
  assert.equal((await j(h.base, "/api/auth/forgot", { user: "ninguem" })).status, 404);

  // código errado não troca a senha
  const wrongCode = code === "999999" ? "999998" : "999999";
  assert.equal((await j(h.base, "/api/auth/reset", { user: "farley", code: wrongCode, password: "nova123" })).status, 422);

  // senha nova vazia não vale (qualquer tamanho de 1 em diante vale)
  assert.equal((await j(h.base, "/api/auth/reset", { user: "farley", code, password: "" })).status, 422);

  // código certo: troca a senha (por e-mail, para provar que acha pelos dois)
  const ok = await j(h.base, "/api/auth/reset", { user: "farleyevolucao@gmail.com", code, password: "novaSenha1" });
  assert.equal(ok.status, 200);

  // código usado uma vez só
  assert.equal((await j(h.base, "/api/auth/reset", { user: "farley", code, password: "outra" })).status, 422);

  // senha nova vale no login por usuário e por e-mail; a antiga já não
  assert.equal((await j(h.base, "/api/auth/login", { user: "farley", password: "novaSenha1" })).status, 200);
  assert.equal((await j(h.base, "/api/auth/login", { user: "farleyevolucao@gmail.com", password: "novaSenha1" })).status, 200);
  assert.equal((await j(h.base, "/api/auth/login", { user: "farley", password: FARLEY_PASS })).status, 401);
});

test("trocar senha logado: senha atual obrigatória", async (t) => {
  const h = await boot();
  t.after(h.close);
  const tok = await farleyToken(h.base);

  // atual errada
  assert.equal((await j(h.base, "/api/me/password", { current: "errada", next: "novaSenha1" }, tok)).status, 422);
  // senha nova vazia
  assert.equal((await j(h.base, "/api/me/password", { current: FARLEY_PASS, next: "" }, tok)).status, 422);

  // ok: senha trocada e valendo no login
  assert.equal((await j(h.base, "/api/me/password", { current: FARLEY_PASS, next: "troca123" }, tok)).status, 200);
  assert.equal((await j(h.base, "/api/auth/login", { user: "farley", password: "troca123" })).status, 200);

  // registrou na auditoria
  const aud = await j(h.base, "/api/admin/audit", undefined, tok);
  if (aud.status === 200) {
    const rows = aud.data as unknown as { action: string }[];
    assert.ok(rows.some((a) => a.action === "senha_trocada"));
  }
});

test("trocar e-mail: validação, unicidade e recuperação no novo e-mail", async (t) => {
  const h = await boot();
  t.after(h.close);
  const tok = await farleyToken(h.base);

  // inválido e já em uso
  assert.equal((await j(h.base, "/api/me/email", { email: "sem-arroba" }, tok)).status, 422);
  assert.equal((await j(h.base, "/api/me/email", { email: "ana@vaptvupt.com.br" }, tok)).status, 409);

  // ok (normaliza para minúsculas)
  const ok = await j(h.base, "/api/me/email", { email: "FarleyNovo@Gmail.com" }, tok);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.email, "farleynovo@gmail.com");

  // /api/me reflete o novo e-mail
  const meR = await j(h.base, "/api/me", undefined, tok);
  assert.equal((meR.data.user as { email: string | null }).email, "farleynovo@gmail.com");

  // recuperação agora manda o código para o novo e-mail
  const f = await j(h.base, "/api/auth/forgot", { user: "farley" });
  assert.equal(f.data.email, "farleynovo@gmail.com");

  // e o painel ADM continua aceitando o farley mesmo com e-mail trocado
  const adm = await j(h.base, "/api/auth/login", { user: "farley", password: FARLEY_PASS }, undefined, "admin");
  assert.equal(adm.status, 200);
});

test("trocar telefone: validação, unicidade e recuperação no novo telefone", async (t) => {
  const h = await boot();
  t.after(h.close);
  const tok = await farleyToken(h.base);

  // poucos dígitos
  assert.equal((await j(h.base, "/api/me/phone", { phone: "123" }, tok)).status, 422);
  // já em uso (telefone da ana)
  assert.equal((await j(h.base, "/api/me/phone", { phone: "(11) 91111-0001" }, tok)).status, 409);

  // ok
  const ok = await j(h.base, "/api/me/phone", { phone: "(21) 98888-7777" }, tok);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.phone, "(21) 98888-7777");

  // /api/me reflete o novo telefone
  const meR = await j(h.base, "/api/me", undefined, tok);
  assert.equal((meR.data.user as { phone: string }).phone, "(21) 98888-7777");

  // recuperação informa o novo telefone (canal do WhatsApp)
  const f = await j(h.base, "/api/auth/forgot", { user: "farley" });
  assert.equal(f.data.phone, "(21) 98888-7777");
});

test("reset de demonstração devolve o mundo limpo, sem usuários fictícios", async (t) => {
  const h = await boot();
  t.after(h.close);
  const tok = await farleyToken(h.base);

  // mundo antes do reset: fictícios presentes
  const usersBefore = (await j(h.base, "/api/admin/users", undefined, tok)).data as unknown as { username: string | null }[];
  assert.ok(usersBefore.some((u) => u.username === "ana"));

  const reset = await j(h.base, "/api/demo/reset", {});
  assert.equal(reset.status, 200);
  assert.equal(reset.data.ok, true);

  // o reset limpa sessões: loga de novo
  const tok2 = await farleyToken(h.base);

  // fictícios foram embora
  assert.equal((await j(h.base, "/api/auth/login", { user: "ana", password: "123456" })).status, 401);
  assert.equal((await j(h.base, "/api/auth/login", { user: "bruno", password: "123456" })).status, 401);

  // a conta nova continua valendo; só o farley e o que ele criar ficam
  const cria = await j(h.base, "/api/auth/signup", { user: "novopass", password: "senha123", name: "Novo Passageiro", phone: "(11) 98888-7777", role: "passenger" });
  assert.equal(cria.status, 200);
  assert.ok(cria.data.token);

  const usersAfter = (await j(h.base, "/api/admin/users", undefined, tok2)).data as unknown as { username: string | null }[];
  const nomes = usersAfter.map((u) => u.username);
  for (const x of ["ana", "bruno", "diego", "carla"]) assert.ok(!nomes.includes(x), `${x} deveria ter saído`);
  assert.deepEqual(nomes, ["farley", "novopass"]);

  // histórico vazio: nada de corrida de exemplo
  const hist = await j(h.base, "/api/rides/history", undefined, cria.data.token as string);
  assert.deepEqual(hist.data, []);
});