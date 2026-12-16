import fs from "node:fs";
import path from "node:path";
import { STORAGE_DIR } from "./db.js";

// Armazenamento de arquivos privados (documentos do motorista, fotos de perfil).
// Com SUPABASE_URL + chave de serviço usa o Supabase Storage; senão, disco local.

const SUPABASE_URL = (process.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BUCKET = process.env.SUPABASE_BUCKET || "documentos";

export const storageMode: "supabase" | "local" = SUPABASE_URL && SUPABASE_KEY ? "supabase" : "local";

let bucketReady = false;

export async function ensureBucket() {
  if (bucketReady || storageMode !== "supabase") return;
  bucketReady = true;
  try {
    const r = await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
    });
    if (!r.ok && r.status !== 409) {
      const text = await r.text().catch(() => "");
      console.warn(`[vv] bucket "${BUCKET}" não criado (${r.status}): ${text.slice(0, 120)}`);
    }
  } catch (e) {
    console.warn("[vv] ensureBucket falhou:", (e as Error).message);
  }
}

/** Grava um arquivo privado. Chaves planas, ex.: doc-2-cnh-1703...jpg */
export async function storagePut(key: string, body: string | Buffer, contentType: string): Promise<void> {
  if (storageMode === "local") {
    fs.mkdirSync(STORAGE_DIR, { recursive: true });
    fs.writeFileSync(path.join(STORAGE_DIR, key), body);
    return;
  }
  await ensureBucket();
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${encodeURIComponent(key)}`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      "content-type": contentType,
      "x-upsert": "true",
    },
    body: body as never,
  });
  if (!r.ok) {
    const text = await r.text().catch(() => "");
    throw new Error(`Storage: falha ao gravar ${key} (${r.status}): ${text.slice(0, 120)}`);
  }
}

export async function storageRead(key: string): Promise<{ body: Buffer; contentType: string } | null> {
  if (storageMode === "local") {
    const p = path.join(STORAGE_DIR, key);
    if (!fs.existsSync(p)) return null;
    return { body: fs.readFileSync(p), contentType: contentTypeOf(key) };
  }
  await ensureBucket();
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${encodeURIComponent(key)}`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
  });
  if (!r.ok) return null;
  return {
    body: Buffer.from(await r.arrayBuffer()),
    contentType: r.headers.get("content-type") ?? contentTypeOf(key),
  };
}

function contentTypeOf(key: string): string {
  if (key.endsWith(".svg")) return "image/svg+xml";
  if (key.endsWith(".png")) return "image/png";
  if (key.endsWith(".jpg") || key.endsWith(".jpeg")) return "image/jpeg";
  return "application/octet-stream";
}