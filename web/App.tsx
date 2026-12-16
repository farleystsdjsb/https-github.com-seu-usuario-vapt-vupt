// Casca do app: login, banner de demonstração, tema, troca de perfil e rotas por função.
import { useEffect, useState } from "react";
import { api, apiBase, getToken, setToken, type Config } from "./api";
import { useSession, useTheme } from "./useSession";
import { Logo, Wordmark, IconMoon, IconSun, IconRefresh, IconX } from "./ui";
import { PassengerApp } from "./passenger";
import { DriverApp } from "./driver";
import { AdminApp } from "./admin";

const DEMO_USERS = [
  { label: "Ana (passageira)", user: "ana", password: "123456" },
  { label: "Bruno (motorista)", user: "bruno", password: "123456" },
  { label: "Diego (motorista, docs pendentes)", user: "diego", password: "123456" },
  { label: "Carla (admin) — carla@vaptvupt.com.br", user: "carla", password: "123456" },
];

/** APKs por perfil: VITE_DEFAULT_ROLE entra direto como o usuário demo do papel. */
const DEFAULT_ROLE = (import.meta.env.VITE_DEFAULT_ROLE as string | undefined) ?? "";
/** Nome real de cada aplicativo (mostrado em discreto na tela de login). */
const IS_ELECTRON = typeof navigator !== "undefined" && /electron/i.test(navigator.userAgent);
const APP_FULL_NAME =
  DEFAULT_ROLE === "passenger" ? "Vapt-Vupt Passageiro"
  : DEFAULT_ROLE === "driver" ? "Vapt-Vupt Motorista"
  : DEFAULT_ROLE === "admin" ? (IS_ELECTRON ? "Vapt-Vupt Painel ADM" : "Vapt-Vupt Admin")
  : "Vapt-Vupt";
const ROLE_DEMO_USER: Record<string, string> = {
  passenger: "ana",
  driver: "bruno",
  admin: "carla",
};

export function LoginScreen({ onLogged }: { onLogged: () => void }) {
  const [ident, setIdent] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"login" | "signup">("login");

  async function login(user: string, pass: string) {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ token: string }>("/api/auth/login", { user, password: pass });
      setToken(r.token);
      onLogged();
    } catch (e) {
      const msg = (e as Error).message;
      setError(
        /fetch/i.test(msg)
          ? `Não consegui falar com o servidor (${apiBase() || "local"}).
O plano gratuito demora uns 50 segundos para acordar —
veja a internet e tente de novo em instantes.`
          : msg,
      );
    } finally {
      setBusy(false);
    }
  }

  async function signup() {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ token: string }>("/api/auth/signup", {
        user: ident.trim(), password, name: name.trim(), phone: phone.trim() || undefined,
      });
      setToken(r.token);
      onLogged();
    } catch (e) {
      setError((e as Error).message);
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
        <p className="muted">Transporte particular</p>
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
          if (mode === "login") {
            if (ident && password) login(ident.trim(), password);
          } else if (ident && password && name.trim()) signup();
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
          <label htmlFor="vv-user">Usuário{mode === "login" ? " ou e-mail" : ""}</label>
          <input
            id="vv-user"
            className="input"
            placeholder={mode === "login" ? "Ex.: ana ou carla@vaptvupt.com.br" : "Ex.: maria.silva"}
            value={ident}
            onChange={(e) => setIdent(e.target.value)}
            autoComplete="username"
          />
        </div>
        <div className="input-group">
          <label htmlFor="vv-pass">Senha</label>
          <input
            id="vv-pass"
            className="input"
            type="password"
            placeholder="Sua senha"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
        </div>
        {mode === "signup" && (
          <div className="input-group">
            <label htmlFor="vv-phone">Telefone (opcional)</label>
            <input
              id="vv-phone"
              className="input"
              inputMode="tel"
              placeholder="(11) 9xxxx-xxxx"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
        )}
        {error && <p className="small" style={{ color: "#c0234a", fontWeight: 600 }}>{error}</p>}
        <button
          className="btn btn-primary btn-block"
          disabled={busy || !ident || !password || (mode === "signup" && !name.trim())}
        >
          {mode === "signup" ? "Criar conta e entrar" : "Entrar"}
        </button>
        <p className="small muted center">
          {mode === "signup"
            ? "Conta de passageiro criada na hora, com usuário e senha."
            : "Administração entra pelo e-mail (carla@vaptvupt.com.br) com a mesma senha."}
        </p>
      </form>

      {mode === "login" && (
        <div className="col" style={{ alignItems: "center", gap: 8, width: "100%", maxWidth: 380 }}>
          <p className="small muted center">Acessos de demonstração — senha 123456</p>
          <div className="demo-logins">
            {DEMO_USERS.map((u) => (
              <button
                key={u.user}
                className="chip"
                onClick={() => {
                  setIdent(u.user);
                  setPassword(u.password);
                  login(u.user, u.password);
                }}
                disabled={busy}
              >
                {u.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="small muted center" style={{ marginTop: 8, opacity: 0.7 }}>
        {APP_FULL_NAME}
      </p>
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
    const user = ROLE_DEMO_USER[DEFAULT_ROLE];
    if (user && !getToken()) {
      api
        .post<{ token: string }>("/api/auth/login", { user, password: "123456" })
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