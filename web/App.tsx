// Casca do app: login, banner de demonstração, tema, troca de perfil e rotas por função.
import { useEffect, useState, type ReactElement } from "react";
import { api, apiBase, getToken, setToken, APP_ID, type Config } from "./api";
import { useSession, useTheme } from "./useSession";
import { Logo, Wordmark, IconMoon, IconSun, IconRefresh, IconX, IconUser, IconCar, IconShield } from "./ui";
import { PassengerApp } from "./passenger";
import { DriverApp } from "./driver";
import { AdminApp } from "./admin";

/** APKs por perfil: define o nome do app e a função já marcada no cadastro. No site, ?app=... escolhe. */
const DEFAULT_ROLE = APP_ID;
/** Nome real de cada aplicativo (mostrado em discreto na tela de login). */
const APP_FULL_NAME =
  DEFAULT_ROLE === "passenger" ? "Vapt-Vupt Passageiro"
  : DEFAULT_ROLE === "driver" ? "Vapt-Vupt Motorista"
  : DEFAULT_ROLE === "admin" ? "Vapt-Vupt Painel ADM"
  : "Vapt-Vupt";

type SignupRole = "passenger" | "driver" | "admin";
const SIGNUP_ROLES: { role: SignupRole; label: string; Icon: (p: { size?: number }) => ReactElement }[] = [
  { role: "passenger", label: "Passageiro", Icon: IconUser },
  { role: "driver", label: "Motorista", Icon: IconCar },
  { role: "admin", label: "Administração", Icon: IconShield },
];
const DEFAULT_SIGNUP_ROLE: SignupRole =
  DEFAULT_ROLE === "driver" ? "driver" : DEFAULT_ROLE === "admin" ? "admin" : "passenger";

/** Painel ADM: só o e-mail do administrador entra (o servidor confirma e bloqueia os outros). */
const IS_ADMIN_APP = DEFAULT_ROLE === "admin";
/** Recuperação de senha por código: painel ADM e app do passageiro. */
const CAN_RECOVER = IS_ADMIN_APP || DEFAULT_ROLE === "passenger";
const ADMIN_EMAIL = "farleyevolucao@gmail.com";

export function LoginScreen({ onLogged }: { onLogged: () => void }) {
  const [ident, setIdent] = useState(IS_ADMIN_APP ? ADMIN_EMAIL : "");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<SignupRole>(DEFAULT_SIGNUP_ROLE);
  const [carModel, setCarModel] = useState("");
  const [carColor, setCarColor] = useState("");
  const [carPlate, setCarPlate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"login" | "signup">("login");
  // Recuperação de senha (painel ADM e app do passageiro): código por e-mail + WhatsApp.
  const [recOpen, setRecOpen] = useState(false);
  const [recSent, setRecSent] = useState<{
    email: string;
    phone: string | null;
    code: string;
    channels: { email: string; whatsapp: string };
  } | null>(null);
  const [recCode, setRecCode] = useState("");
  const [recPass, setRecPass] = useState("");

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
        role,
        vehicle: role === "driver"
          ? { model: carModel.trim(), color: carColor.trim(), plate: carPlate.trim() }
          : undefined,
      });
      setToken(r.token);
      onLogged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function recClose() {
    setRecOpen(false);
    setRecSent(null);
    setRecCode("");
    setRecPass("");
    setError(null);
  }

  async function recSendCode() {
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{
        email: string;
        phone: string | null;
        code: string;
        channels: { email: string; whatsapp: string };
      }>("/api/auth/forgot", {
        user: ident.trim() || (IS_ADMIN_APP ? ADMIN_EMAIL : ""),
      });
      setRecSent({ email: r.email, phone: r.phone, code: r.code, channels: r.channels });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function recReset() {
    setBusy(true);
    setError(null);
    try {
      await api.post<{ ok: boolean }>("/api/auth/reset", {
        user: ident.trim() || (IS_ADMIN_APP ? ADMIN_EMAIL : ""),
        code: recCode.trim(),
        password: recPass,
      });
      // Senha já vale: deixa pronta no formulário de login.
      setPassword(recPass);
      recClose();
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

      {!IS_ADMIN_APP && (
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
      )}

      {CAN_RECOVER && recOpen ? (
        <form
          className="card login-card"
          onSubmit={(e) => {
            e.preventDefault();
            if (recSent) recReset();
            else recSendCode();
          }}
        >
          <strong style={{ fontSize: 18 }}>Recuperar senha</strong>
          {!recSent ? (
            <>
              <p className="small muted" style={{ margin: 0 }}>
                Enviaremos um código de 6 dígitos para <strong>{ident.trim() || (IS_ADMIN_APP ? ADMIN_EMAIL : "seu usuário ou e-mail")}</strong> — por e-mail e WhatsApp.
              </p>
              <button className="btn btn-primary btn-block" disabled={busy || (!ident.trim() && !IS_ADMIN_APP)}>
                {busy ? "Enviando…" : "Enviar código"}
              </button>
            </>
          ) : (
            <>
              {(() => {
                const canais: string[] = [];
                if (recSent.channels.email === "sent") canais.push(`✉️ e-mail ${recSent.email}`);
                if (recSent.channels.whatsapp === "sent") canais.push(`📱 WhatsApp ${recSent.phone ?? ""}`);
                return canais.length > 0 ? (
                  <p className="small" style={{ margin: 0 }}>
                    Código enviado para <strong>{canais.join(" e ")}</strong>.
                    <br />
                    Abra o e-mail (ou o WhatsApp), copie o código de 6 dígitos e digite abaixo.
                  </p>
                ) : (
                  <p className="small muted" style={{ margin: 0 }}>
                    Os canais ainda não estão ligados no servidor (faltam as chaves).
                    Por enquanto o código fica aqui:{" "}
                    <strong style={{ fontFamily: "monospace", fontSize: 16, letterSpacing: 2 }}>{recSent.code}</strong>
                  </p>
                );
              })()}
              <div className="input-group">
                <label htmlFor="vv-rec-code">Código recebido</label>
                <input
                  id="vv-rec-code"
                  className="input"
                  inputMode="numeric"
                  placeholder="6 dígitos do e-mail/WhatsApp"
                  value={recCode}
                  onChange={(e) => setRecCode(e.target.value)}
                />
              </div>
              <div className="input-group">
                <label htmlFor="vv-rec-pass">Senha nova</label>
                <input
                  id="vv-rec-pass"
                  className="input"
                  type="password"
                  placeholder="1 caractere ou mais, sem limite"
                  value={recPass}
                  onChange={(e) => setRecPass(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
              <button className="btn btn-primary btn-block" disabled={busy || !recCode || !recPass}>
                {busy ? "Trocando…" : "Trocar senha"}
              </button>
              <button type="button" className="btn btn-ghost btn-block" onClick={recSendCode} disabled={busy}>
                {busy ? "Enviando…" : "Reenviar código"}
              </button>
            </>
          )}
          {error && <p className="small" style={{ color: "#c0234a", fontWeight: 600 }}>{error}</p>}
          <button type="button" className="btn btn-ghost btn-block" onClick={recClose}>
            Voltar para o login
          </button>
        </form>
      ) : (
      <form
        className="card login-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (mode === "login") {
            if (ident && password) login(ident.trim(), password);
          } else if (ident && password && name.trim()) signup();
        }}
      >
        {mode === "signup" && DEFAULT_ROLE === "passenger" && (
          <div className="input-group">
            <label>Você entra como</label>
            <p className="small" style={{ margin: 0 }}>
              <strong>Passageiro</strong> — neste aplicativo o cadastro é só de passageiro.
            </p>
          </div>
        )}
        {mode === "signup" && DEFAULT_ROLE === "driver" && (
          <div className="input-group">
            <label>Você entra como</label>
            <p className="small" style={{ margin: 0 }}>
              <strong>Motorista</strong> — neste aplicativo o cadastro é só de motorista.
            </p>
          </div>
        )}
        {mode === "signup" && DEFAULT_ROLE !== "passenger" && DEFAULT_ROLE !== "driver" && (
          <div className="input-group">
            <label>Você entra como</label>
            <div className="role-picker">
              {SIGNUP_ROLES.map(({ role: r, label, Icon }) => (
                <button
                  key={r}
                  type="button"
                  className={role === r ? "role-btn role-btn-on" : "role-btn"}
                  aria-pressed={role === r}
                  onClick={() => setRole(r)}
                >
                  <Icon size={20} />
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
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
          <label htmlFor="vv-user">{IS_ADMIN_APP ? "E-mail" : `Usuário${mode === "login" ? " ou e-mail" : ""}`}</label>
          <input
            id="vv-user"
            className="input"
            placeholder={IS_ADMIN_APP ? "farleyevolucao@gmail.com" : mode === "login" ? "Seu usuário ou e-mail" : "Ex.: maria.silva"}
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
        {mode === "signup" && role === "driver" && (
          <div className="input-group">
            <label htmlFor="vv-car">Seu carro (modelo, cor e placa — opcional)</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                id="vv-car"
                className="input"
                style={{ flex: 2 }}
                placeholder="Ex.: Fiat Argo"
                value={carModel}
                onChange={(e) => setCarModel(e.target.value)}
              />
              <input
                className="input"
                style={{ flex: 1 }}
                placeholder="Cor"
                value={carColor}
                onChange={(e) => setCarColor(e.target.value)}
              />
              <input
                className="input"
                style={{ flex: 1 }}
                placeholder="Placa"
                value={carPlate}
                onChange={(e) => setCarPlate(e.target.value)}
              />
            </div>
          </div>
        )}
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
        {CAN_RECOVER && mode === "login" && (
          <p className="small muted" style={{ margin: 0 }}>
            {IS_ADMIN_APP && <>Entrada exclusiva do administrador. </>}
            <button
              type="button"
              onClick={() => { setRecOpen(true); setError(null); }}
              style={{
                background: "none", border: "none", padding: "4px 2px",
                color: "var(--pink)", fontWeight: 700, fontSize: 12,
                textDecoration: "underline", cursor: "pointer",
              }}
            >
              Esqueci a senha?
            </button>
          </p>
        )}
        {error && <p className="small" style={{ color: "#c0234a", fontWeight: 600 }}>{error}</p>}
        <button
          className="btn btn-primary btn-block"
          disabled={busy || !ident || !password || (mode === "signup" && !name.trim())}
        >
          {mode === "signup" ? "Criar conta e entrar" : "Entrar"}
        </button>
      </form>
      )}

      <p className="small muted center" style={{ marginTop: 16, opacity: 0.7 }}>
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
  // Cada aplicativo mostra SÓ a sua tela: o APP_ID (fixo no build ou escolhido no link ?app=)
  // manda. Sem app fixo (site aberto direto / APK completo), segue o papel da conta.
  const view =
    APP_ID === "passenger" || APP_ID === "driver" || APP_ID === "admin" ? APP_ID : role;

  return (
    <div className={view === "admin" ? "app app-wide" : "app"}>
      {config?.demoMode && (
        <div className="demo-banner" role="note">
          Modo demonstração — mapa, GPS, SMS e pagamentos simulados; dinheiro real não é movido.{" "}
          <button onClick={demoReset} disabled={resetting}>
            <IconRefresh size={13} /> reiniciar cenário
          </button>
        </div>
      )}

      {view === "driver" && <DriverApp me={me!} refresh={refresh} />}
      {view === "admin" && <AdminApp me={me!} refresh={refresh} />}
      {view === "passenger" && <PassengerApp me={me!} refresh={refresh} />}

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