import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.VV_DATA_DIR = mkdtempSync(path.join(os.tmpdir(), "vv-test-"));

const { startServer, stopServer } = await import("../server/api.js");
const { resetDatabase } = await import("../server/db.js");

export interface Api {
  token: string;
  call<T = unknown>(method: string, p: string, body?: unknown): Promise<{ status: number; data: T }>;
}

export async function boot() {
  stopServer(); // timer do boot anterior: nada de consultar tabelas já derrubadas
  await resetDatabase(); // banco limpo por teste
  const server = await startServer(0);
  server.unref(); // não segura o event loop em testes
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  async function login(phone: string) {
    const r = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone, code: "123456" }),
    });
    const data = (await r.json()) as { token: string };
    return data.token;
  }

  function api(token: string): Api {
    return {
      token,
      async call(method, p, body) {
        const r = await fetch(`${base}${p}`, {
          method,
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${token}`,
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        let data: unknown = null;
        try {
          data = await r.json();
        } catch {
          /* sem corpo */
        }
        return { status: r.status, data: data as never };
      },
    };
  }

  const ana = await api(await login("(11) 91111-0001"));
  const bruno = await api(await login("(11) 92222-0002"));
  const diego = await api(await login("(11) 92222-0003"));
  const carla = await api(await login("(11) 93333-0003"));

  return { base, api, login, ana, bruno, diego, carla, close: () => server.close() };
}

export type Boot = Awaited<ReturnType<typeof boot>>;