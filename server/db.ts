import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export const DATA_DIR = process.env.VV_DATA_DIR ?? path.join(process.cwd(), "data");
export const DB_PATH = path.join(DATA_DIR, "vaptivupt.db");
export const STORAGE_DIR = path.join(DATA_DIR, "storage"); // documentos privados

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(STORAGE_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

const MIGRATIONS: { id: string; sql: string }[] = [
  {
    id: "001_core",
    sql: `
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phone TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      photo TEXT,
      role TEXT NOT NULL CHECK (role IN ('passenger','driver','admin')),
      rating REAL NOT NULL DEFAULT 5,
      rating_count INTEGER NOT NULL DEFAULT 0,
      rides_count INTEGER NOT NULL DEFAULT 0,
      praise_count INTEGER NOT NULL DEFAULT 0,
      platform_since TEXT NOT NULL DEFAULT (datetime('now')),
      online INTEGER NOT NULL DEFAULT 0,
      last_lat REAL, last_lng REAL,
      blocked INTEGER NOT NULL DEFAULT 0,
      emergency_contact TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      model TEXT NOT NULL, color TEXT NOT NULL, plate TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      kind TEXT NOT NULL CHECK (kind IN ('cnh','crlv','selfie','vehicle_doc')),
      file_path TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
      reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS positions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      lat REAL NOT NULL, lng REAL NOT NULL,
      at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS tariffs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      city TEXT NOT NULL, category TEXT NOT NULL,
      flag REAL NOT NULL, per_km REAL NOT NULL, per_min REAL NOT NULL,
      minimum REAL NOT NULL, commission REAL NOT NULL,
      UNIQUE (city, category)
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY, value TEXT NOT NULL
    );
  `,
  },
  {
    id: "002_rides",
    sql: `
    CREATE TABLE IF NOT EXISTS quotes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      passenger_id INTEGER NOT NULL REFERENCES users(id),
      pickup_label TEXT NOT NULL, pickup_lat REAL NOT NULL, pickup_lng REAL NOT NULL,
      dropoff_label TEXT NOT NULL, dropoff_lat REAL NOT NULL, dropoff_lng REAL NOT NULL,
      category TEXT NOT NULL,
      distance_km REAL NOT NULL, duration_min REAL NOT NULL, fare REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS rides (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      passenger_id INTEGER NOT NULL REFERENCES users(id),
      driver_id INTEGER REFERENCES users(id),
      quote_id INTEGER NOT NULL REFERENCES quotes(id),
      category TEXT NOT NULL,
      pickup_label TEXT NOT NULL, dropoff_label TEXT NOT NULL, dropoff_region TEXT NOT NULL,
      pickup_lat REAL NOT NULL, pickup_lng REAL NOT NULL,
      dropoff_lat REAL NOT NULL, dropoff_lng REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'searching',
      payment_method TEXT NOT NULL CHECK (payment_method IN ('pix','card','cash')),
      fare REAL NOT NULL, commission REAL NOT NULL, net REAL NOT NULL,
      distance_km REAL NOT NULL, duration_min REAL NOT NULL,
      code TEXT, code_attempts INTEGER NOT NULL DEFAULT 0,
      search_radius_km REAL NOT NULL DEFAULT 3,
      cancel_fee REAL NOT NULL DEFAULT 0,
      cancel_reason TEXT, reference TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      accepted_at TEXT, arrived_at TEXT, started_at TEXT,
      completed_at TEXT, cancelled_at TEXT
    );
    CREATE TABLE IF NOT EXISTS offers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ride_id INTEGER NOT NULL REFERENCES rides(id),
      driver_id INTEGER NOT NULL REFERENCES users(id),
      distance_km REAL NOT NULL, eta_min REAL NOT NULL,
      destination_region TEXT NOT NULL, duration_min REAL NOT NULL,
      payout REAL NOT NULL,
      expires_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','expired'))
    );
    CREATE TABLE IF NOT EXISTS trip_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ride_id INTEGER NOT NULL REFERENCES rides(id),
      type TEXT NOT NULL,
      actor_id INTEGER REFERENCES users(id),
      at TEXT NOT NULL DEFAULT (datetime('now')),
      data TEXT
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ride_id INTEGER NOT NULL REFERENCES rides(id),
      sender_id INTEGER NOT NULL REFERENCES users(id),
      body TEXT NOT NULL,
      at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_offers_driver ON offers (driver_id, status);
    CREATE INDEX IF NOT EXISTS idx_rides_status ON rides (status);
    CREATE INDEX IF NOT EXISTS idx_rides_driver ON rides (driver_id, status);
  `,
  },
  {
    id: "003_money_support",
    sql: `
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ride_id INTEGER NOT NULL REFERENCES rides(id),
      method TEXT NOT NULL CHECK (method IN ('pix','card','cash')),
      amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','refunded','received_cash')),
      provider_event_id TEXT,
      paid_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_event ON payments (provider_event_id)
      WHERE provider_event_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS payouts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      driver_id INTEGER NOT NULL REFERENCES users(id),
      amount REAL NOT NULL,
      period_start TEXT NOT NULL, period_end TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS ratings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ride_id INTEGER NOT NULL REFERENCES rides(id),
      from_user INTEGER NOT NULL REFERENCES users(id),
      to_user INTEGER NOT NULL REFERENCES users(id),
      stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
      comment TEXT,
      at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      ride_id INTEGER REFERENCES rides(id),
      kind TEXT NOT NULL CHECK (kind IN ('help','lost_item','dispute','incident')),
      subject TEXT NOT NULL, body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL, data TEXT,
      at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS shares (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ride_id INTEGER NOT NULL REFERENCES rides(id),
      token TEXT NOT NULL UNIQUE,
      revoked INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_positions_user ON positions (user_id, at);
  `,
  },
  {
    id: "003_login_user_senha",
    sql: `
    ALTER TABLE users ADD COLUMN username TEXT;
    ALTER TABLE users ADD COLUMN password TEXT;
    ALTER TABLE users ADD COLUMN email TEXT;
    UPDATE users SET username = 'ana', email = 'ana@vaptvupt.com.br', password = '123456' WHERE phone = '(11) 91111-0001';
    UPDATE users SET username = 'bruno', email = 'bruno@vaptvupt.com.br', password = '123456' WHERE phone = '(11) 92222-0002';
    UPDATE users SET username = 'diego', email = 'diego@vaptvupt.com.br', password = '123456' WHERE phone = '(11) 92222-0003';
    UPDATE users SET username = 'carla', email = 'carla@vaptvupt.com.br', password = '123456' WHERE phone = '(11) 93333-0003';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users (username);
  `,
  },
];

export function migrate() {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, at TEXT NOT NULL DEFAULT (datetime('now')))`);
  const done = new Set(
    (db.prepare("SELECT id FROM schema_migrations").all() as { id: string }[]).map((r) => r.id)
  );
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    db.exec("BEGIN");
    try {
      db.exec(m.sql);
      db.prepare("INSERT INTO schema_migrations (id) VALUES (?)").run(m.id);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
}

export function setting(key: string, fallback: string): string {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string) {
  db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value"
  ).run(key, value);
}

export function resetDatabase() {
  const tables = (
    db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as {
      name: string;
    }[]
  ).map((r) => r.name);
  db.exec("PRAGMA foreign_keys = OFF");
  for (const t of tables) db.exec(`DROP TABLE IF EXISTS ${t}`);
  db.exec("PRAGMA foreign_keys = ON");
  migrate();
  seed();
}

// ---------------------------------------------------------------- seed

export function seed() {
  const now = new Date().toISOString();

  const insUser = db.prepare(
    `INSERT INTO users (phone, name, role, rating, rating_count, rides_count, praise_count, platform_since, online, last_lat, last_lng)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const ana = Number(
    (insUser.run("(11) 91111-0001", "Ana Souza", "passenger", 4.9, 3, 12, 2, "2025-03-10", 0, -23.5615, -46.6555).lastInsertRowid)
  );
  const bruno = Number(
    (insUser.run("(11) 92222-0002", "Bruno Lima", "driver", 4.9, 287, 312, 41, "2024-02-01", 0, -23.565, -46.66).lastInsertRowid)
  );
  const diego = Number(
    (insUser.run("(11) 92222-0003", "Diego Rocha", "driver", 4.7, 96, 120, 9, "2025-06-15", 0, -23.575, -46.645).lastInsertRowid)
  );
  const carla = Number(
    (insUser.run("(11) 93333-0003", "Carla Prudente", "admin", 5, 0, 0, 0, "2024-01-01", 0, null, null).lastInsertRowid)
  );

  // login normal (usuário + senha); admin também entra pelo e-mail
  const insLogin = db.prepare("UPDATE users SET username = ?, email = ?, password = ? WHERE id = ?");
  insLogin.run("ana", "ana@vaptvupt.com.br", "123456", ana);
  insLogin.run("bruno", "bruno@vaptvupt.com.br", "123456", bruno);
  insLogin.run("diego", "diego@vaptvupt.com.br", "123456", diego);
  insLogin.run("carla", "carla@vaptvupt.com.br", "123456", carla);

  db.prepare(
    "INSERT INTO vehicles (user_id, model, color, plate) VALUES (?, 'Fiat Argo', 'Prata', 'VUP-1A23')"
  ).run(bruno);
  db.prepare(
    "INSERT INTO vehicles (user_id, model, color, plate) VALUES (?, 'Chevrolet Onix', 'Branco', 'VUP-2B45')"
  ).run(diego);

  // documentos do Bruno já aprovados; Diego pendente (para o painel)
  const insDoc = db.prepare(
    "INSERT INTO documents (user_id, kind, file_path, status, reviewed_at) VALUES (?, ?, ?, ?, ?)"
  );
  for (const kind of ["cnh", "crlv", "selfie", "vehicle_doc"]) {
    insDoc.run(bruno, kind, `storage/doc-${bruno}-${kind}.jpg`, "approved", now);
  }
  insDoc.run(diego, "cnh", `storage/doc-${diego}-cnh.jpg`, "pending", null);
  insDoc.run(diego, "crlv", `storage/doc-${diego}-crlv.jpg`, "pending", null);

  // tarifas de exemplo (briefing): bandeirada 4, 2/km, 0.30/min, mínimo 8, comissão 15%
  const insTariff = db.prepare(
    "INSERT INTO tariffs (city, category, flag, per_km, per_min, minimum, commission) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  insTariff.run("São Paulo", "economico", 4, 2, 0.3, 8, 0.15);
  insTariff.run("São Paulo", "confort", 6, 2.6, 0.45, 12, 0.18);
  insTariff.run("São Paulo", "xl", 8, 3.4, 0.6, 16, 0.2);

  setSetting("city", "São Paulo");
  setSetting("offer_ttl_sec", "60");
  setSetting("cancel_fee", "5");
  setSetting("code_max_attempts", "3");
  setSetting("demo_mode", "1");

  db.prepare("INSERT INTO audit (actor_id, action, data) VALUES (?, 'seed', 'cenário de demonstração criado')").run(
    carla
  );
  void ana;
}