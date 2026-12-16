// Casca do app: login, banner de demonstração, tema, troca de perfil e rotas por função.
import { useEffect, useState } from "react";
import { api, API_BASE, getToken, setToken, type Config } from "./api";
import { useSession, useTheme } from "./useSession";
import { Logo, Wordmark, IconMoon, IconSun, IconRefresh, IconX } from "./ui";
import { PassengerApp } from "./passenger";
import { DriverApp } from "./driver";
import { AdminApp } from "./admin";

const DEMO_USERS = [
  { label: "Ana (passageira)", phone: "(11) 91111-0001" },
  { label: "Bruno (motorista)", phone: "(11) 92222-0002" },
  { label: "Diego (motorista, docs pendentes)", phone: "(11) 92222-0003" },
  { label: "Carla (admin)", phone: "(11) 93333-0003" },
];

/** APKs por perfil: VITE_DEFAULT_ROLE entra direto como o usuário demo do papel. */
const DEFAULT_ROLE = (import.meta.env.VITE_DEFAULT_ROLE as string | undefined) ?? "";
const ROLE_DEMO_PHONE: Record<string, string> = {
  passenger: "(11) 91111-0001",
  driver: "(11) 92222-0002",
  admin: "(11) 93333-0003",
};

export function LoginScreen({ onLogged }: { onLogged: () => void }) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"login" | "signup">("login");

  async function login(p: string, c = "123456", n?: string) {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ token: string }>("/api/auth/login", { phone: p, code: c, name: n });
      setToken(r.token);
      onLogged();
    } catch (e) {
      const msg = (e as Error).message;
      setError(
        /fetch/i.test(msg)
          ? `Não consegui falar com o servidor (${API_BASE}).
O servidor está rodando (npm start)?
Este aparelho está na mesma rede Wi-Fi do computador?`
          : msg,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="col center" style={{ alignItems: "center", gap: 6 }}>
        <Logo size={64} />
        <h1 style={{ fontSize: 30, fontWeight: 800, letterSpacing: -1 }}>
          Vapt<span style={{ color: "var(--pink)" }}>-</span>Vupt
        </h1>
        <p className="muted">Transporte por demanda — demonstração</p>
      </div>

      <div className="tabs" style={{ maxWidth: 380, width: "100%", margin: "8px auto 0" }}>
        <button
          className={mode === "login" ? "tab tab-active" : "tab"}
          onClick={() => setMode("login")}
          type="button"
        >
          Entrar
        </button>
        <button
          className={mode === "signup" ? "tab tab-active" : "tab"}
          onClick={() => setMode("signup")}
          type="button"
        >
          Criar conta
        </button>
      </div>

      <form
        className="card login-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (phone && (mode === "login" || name.trim())) login(phone, code || "123456", name.trim() || undefined);
        }}
      >
        {mode === "signup" && (
          <div className="input-group">
            <label htmlFor="vv-name">Seu nome</label>
            <input
              id="vv-name"
              className="input"
              placeholder="Ex.: Maria Silva"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        )}
        <div className="input-group">
          <label htmlFor="vv-phone">Telefone</label>
          <input
            id="vv-phone"
            className="input"
            inputMode="tel"
            placeholder="(11) 91111-0001"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        {mode === "login" && (
          <div className="input-group">
            <label htmlFor="vv-code">Código do SMS {<span className="muted small">(demo: 123456)</span>}</label>
            <input
              id="vv-code"
              className="input"
              inputMode="numeric"
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
        )}
        {mode === "login" && (
          <div className="input-group">
            <label htmlFor="vv-name">Nome (só para novos usuários)</label>
            <input id="vv-name" className="input" placeholder="Opcional" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        )}
        {error && <p className="small" style={{ color: "#c0234a", fontWeight: 600 }}>{error}</p>}
        <button className="btn btn-primary btn-block" disabled={busy || !phone || (mode === "signup" && !name.trim())}>
          {mode === "signup" ? "Criar conta e entrar" : "Entrar"}
        </button>
        <p className="small muted center">
          {mode === "signup"
            ? "Telefone novo? Sua conta de passageiro é criada na hora — em produção, com verificação por SMS."
            : "Recuperação de acesso: em produção, código por SMS. Aqui, o código da demonstração é 123456."}
        </p>
      </form>

      {mode === "login" && (
        <div className="col" style={{ alignItems: "center", gap: 8, width: "100%", maxWidth: 380 }}>
          <p className="small muted center">Acessos de demonstração</p>
          <div className="demo-logins">
            {DEMO_USERS.map((u) => (
              <button key={u.phone} className="chip" onClick={() => login(u.phone)} disabled={busy}>
                {u.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Página pública do link de compartilhamento (/c/:token). */
export function SharePage({ token }: { token: string }) {
  const [data, setData] = useState<{ ride: { pickup_label: string; dropoff_label: string; status: string; passenger?: string } } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api
      .get<{ ride: { pickup_label: string; dropoff_label: string; status: string; passenger?: string } }>(`/share/${token}`)
      .then(setData)
      .catch((e) => setError((e as Error).message));
  }, [token]);
  return (
    <div className="app">
      <div className="topbar">
        <Wordmark size={24} />
        <span className="spacer" />
        <span className="small muted">link temporário</span>
      </div>
      <div className="content" style={{ padding: 16 }}>
        {error && <div className="card center">{error}</div>}
        {data && (
          <div className="card col">
            <h2>Corrida de {data.ride.passenger ?? "—"}</h2>
            <p className="muted">{data.ride.pickup_label} → {data.ride.dropoff_label}</p>
            <p>
              Situação: <b>{data.ride.status}</b>
            </p>
            <p className="small muted">O link expira ou é revogado quando a corrida é concluída ou cancelada.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export function App() {
  const { me, loading, refresh } = useSession();
  const [theme, toggleTheme] = useTheme();
  const [config, setConfig] = useState<Config | null>(null);
  const [resetting, setResetting] = useState(false);

  // APK por perfil: loga automaticamente como o usuário demo do papel.
  useEffect(() => {
    const phone = ROLE_DEMO_PHONE[DEFAULT_ROLE];
    if (phone && !getToken()) {
      api
        .post<{ token: string }>("/api/auth/login", { phone, code: "123456" })
        .then((r) => {
          setToken(r.token);
          refresh();
        })
        .catch(() => {});
    }
  }, [refresh]);

  useEffect(() => {
    api.get<Config>("/api/config").then(setConfig).catch(() => {});
  }, []);

  // página pública de compartilhamento
  const shareMatch = typeof window !== "undefined" && window.location.pathname.match(/^\/c\/(.+)$/);
  if (shareMatch) return <SharePage token={shareMatch[1]} />;

  if (loading && !me) {
    return (
      <div className="app center" style={{ justifyContent: "center", display: "flex", alignItems: "center" }}>
        <Wordmark size={40} />
      </div>
    );
  }

  if (!me) return <LoginScreen onLogged={refresh} />;

  async function demoReset() {
    setResetting(true);
    await api.post("/api/demo/reset");
    setToken(null);
    setResetting(false);
    refresh();
  }

  const role = me!.user.role;

  return (
    <div className={role === "admin" ? "app app-wide" : "app"}>
      {config?.demoMode && (
        <div className="demo-banner" role="note">
          Modo demonstração — mapa, GPS, SMS e pagamentos simulados; dinheiro real não é movido.{" "}
          <button onClick={demoReset} disabled={resetting}>
            <IconRefresh size={13} /> reiniciar cenário
          </button>
        </div>
      )}

      {role === "driver" && <DriverApp me={me!} refresh={refresh} />}
      {role === "admin" && <AdminApp me={me!} refresh={refresh} />}
      {role === "passenger" && <PassengerApp me={me!} refresh={refresh} />}

      {/* barra flutuante: tema + trocar perfil + sair */}
      <div className="map-fabs" style={{ position: "fixed", right: 12, bottom: 76, zIndex: 40 }}>
        <button className="btn-icon" title={theme === "light" ? "Modo noturno" : "Modo claro"} onClick={toggleTheme} aria-label="Alternar tema">
          {theme === "light" ? <IconMoon /> : <IconSun />}
        </button>
        <button
          className="btn-icon"
          title="Trocar de perfil (a corrida não se perde)"
          aria-label="Trocar de perfil"
          onClick={() => {
            setToken(null);
            refresh();
          }}
        >
          <IconX />
        </button>
      </div>
    </div>
  );
}