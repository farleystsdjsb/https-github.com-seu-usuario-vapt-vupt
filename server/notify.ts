// ---------------------------------------------------------------------------
// Notificações de recuperação de senha — canais REAIS, sem dependências novas.
//
//   E-mail     → Resend (POST https://api.resend.com/emails)
//                RESEND_API_KEY obrigatória; sem ela o canal volta "no-key".
//                RESEND_FROM opcional (padrão "Vapt-Vupt <onboarding@resend.dev>",
//                que funciona sem domínio, mas só entrega ao e-mail da conta).
//   WhatsApp   → CallMeBot (GET https://api.callmebot.com/whatsapp.php)
//                SMS_API_KEY obrigatória; SMS_PHONE opcional (senão usa o
//                telefone cadastrado do usuário, com código do Brasil 55).
//
// As chaves são lidas no MOMENTO da chamada (process.env), assim os testes
// podem ligá-las e desligá-las sem reiniciar o servidor.
// ---------------------------------------------------------------------------

const RESEND_API = "https://api.resend.com/emails";
const CALLMEBOT_API = "https://api.callmebot.com/whatsapp.php";

/** "sent" = chegou; "no-key" = falta chave/telefone; "error" = falhou. */
export type ChannelStatus = "sent" | "no-key" | "error";

export interface NotifyResult {
  email: ChannelStatus;
  whatsapp: ChannelStatus;
}

const digits = (s: string) => s.replace(/\D/g, "");

/** Telefone do usuário → formato WhatsApp (com DDI 55 quando faltar). */
function waPhone(phone: string | null | undefined): string | null {
  const override = (process.env.SMS_PHONE ?? "").trim();
  if (override) return digits(override) || null;
  const d = digits(phone ?? "");
  if (!d) return null;
  return d.length <= 11 ? `55${d}` : d;
}

export async function sendRecoveryEmail(to: string | null, name: string, code: string): Promise<ChannelStatus> {
  const key = (process.env.RESEND_API_KEY ?? "").trim();
  if (!key || !to) return "no-key";
  const from = (process.env.RESEND_FROM ?? "").trim() || "Vapt-Vupt <onboarding@resend.dev>";
  try {
    const res = await fetch(RESEND_API, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from,
        to: [to],
        subject: "Vapt-Vupt — seu código de recuperação",
        html:
          `<p>Oi, <strong>${name}</strong>!</p>` +
          `<p>Seu código para trocar a senha do Vapt-Vupt é <strong style="font-size:22px;letter-spacing:4px">${code}</strong>.</p>` +
          `<p>Ele vale por <strong>15 minutos</strong>. Se não foi você, é só ignorar.</p>` +
          `<p>— Equipe Vapt-Vupt 💗</p>`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? "sent" : "error";
  } catch {
    return "error";
  }
}

export async function sendRecoveryWhatsapp(phone: string | null, name: string, code: string): Promise<ChannelStatus> {
  const key = (process.env.SMS_API_KEY ?? "").trim();
  const to = waPhone(phone);
  if (!key || !to) return "no-key";
  const text = `Vapt-Vupt: Oi, ${name}! Seu código para trocar a senha é ${code}. Vale por 15 minutos.`;
  try {
    const res = await fetch(`${CALLMEBOT_API}?phone=${to}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(key)}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return "error";
    const body = (await res.text()).trim();
    // CallMeBot responde texto; "Incorrect APIKEY", "limit" etc. indicam problema.
    return /incorrect|limit|error|activ/i.test(body) ? "error" : "sent";
  } catch {
    return "error";
  }
}

/** Dispara os dois canais em paralelo e conta o que aconteceu em cada um. */
export async function sendRecovery(user: { name: string; email: string | null; phone: string | null }, code: string): Promise<NotifyResult> {
  const [email, whatsapp] = await Promise.all([
    sendRecoveryEmail(user.email, user.name, code),
    sendRecoveryWhatsapp(user.phone, user.name, code),
  ]);
  return { email, whatsapp };
}