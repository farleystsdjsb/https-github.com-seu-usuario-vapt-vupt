// Notificações de recuperação: e-mail real (Resend) e WhatsApp real (CallMeBot).
// O fetch é simulado só para inspecionar os payloads; as chaves são lidas no
// momento da chamada, então dá para ligar/desligar por teste sem reiniciar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot } from "./helpers.js";

interface Captured {
  url: string;
  body?: string;
}

/** Intercepta as chamadas de Resend/CallMeBot e responde com corpo de verdade. */
function withMockedNotify(run: (captured: Captured[]) => Promise<void>): Promise<void> {
  const captured: Captured[] = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("api.resend.com") || url.includes("api.callmebot.com")) {
      captured.push({ url, body: init?.body === undefined ? undefined : String(init.body) });
      return new Response(url.includes("resend") ? JSON.stringify({ id: "mock" }) : "Message sent successfully", {
        status: 200,
        headers: { "content-type": "text/plain" },
      });
    }
    return origFetch(url, init);
  }) as typeof fetch;
  return run(captured).finally(() => {
    globalThis.fetch = origFetch;
  });
}

async function forgot(base: string, user = "farley") {
  const r = await fetch(`${base}/api/auth/forgot`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ user }),
  });
  return { status: r.status, data: (await r.json()) as Record<string, unknown> };
}

test("recuperação com chaves: envia e-mail (Resend) e WhatsApp (CallMeBot)", async (t) => {
  const h = await boot();
  t.after(h.close);
  process.env.RESEND_API_KEY = "re-teste";
  process.env.SMS_API_KEY = "cmc-teste";
  process.env.SMS_PHONE = "5521999998888"; // override do telefone cadastrado
  t.after(() => {
    delete process.env.RESEND_API_KEY;
    delete process.env.SMS_API_KEY;
    delete process.env.SMS_PHONE;
  });

  await withMockedNotify(async (captured) => {
    const f = await forgot(h.base);
    assert.equal(f.status, 200);
    const code = String(f.data.code);
    assert.match(code, /^\d{6}$/);
    assert.deepEqual(f.data.channels, { email: "sent", whatsapp: "sent" });

    // Resend: para o e-mail cadastrado, com o código no corpo
    const mail = captured.find((c) => c.url.includes("api.resend.com"));
    assert.ok(mail, "chamou o Resend");
    assert.ok(mail.body!.includes("farleyevolucao@gmail.com"), "destinatário é o e-mail do farley");
    assert.ok(mail.body!.includes(code), "código vai no e-mail");

    // CallMeBot: para o telefone do override, com a chave e o código no texto
    const wa = captured.find((c) => c.url.includes("api.callmebot.com"));
    assert.ok(wa, "chamou o CallMeBot");
    assert.ok(wa.url.includes("phone=5521999998888"), "usa o SMS_PHONE quando definido");
    assert.ok(wa.url.includes("apikey=cmc-teste"), "usa a chave do CallMeBot");
    assert.ok(decodeURIComponent(wa.url).includes(code), "código vai no WhatsApp");
  });
});

test("recuperação sem chaves: código continua voltando, canais 'no-key'", async (t) => {
  const h = await boot();
  t.after(h.close);
  delete process.env.RESEND_API_KEY;
  delete process.env.SMS_API_KEY;
  delete process.env.SMS_PHONE;

  await withMockedNotify(async (captured) => {
    const f = await forgot(h.base);
    assert.equal(f.status, 200);
    assert.match(String(f.data.code), /^\d{6}$/);
    assert.deepEqual(f.data.channels, { email: "no-key", whatsapp: "no-key" });
    assert.equal(captured.length, 0, "sem chaves não chama ninguém");
  });
});