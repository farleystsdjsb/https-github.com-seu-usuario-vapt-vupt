// App do motorista: disponibilidade (mapa + ofertas), navegação da corrida e perfil.
// As três telas ocupam o aparelho inteiro, na organização da referência.
import { useEffect, useState } from "react";
import {
  api, fmtBRL, fmtDate, fmtTime,
  type MeResponse, type RideDetail, type Offer, type Message, type EarningsRow,
} from "./api";
import type { Rating, DocumentKind } from "@shared/types";
import {
  MapView, Avatar, Stars,
  IconPower, IconNav, IconUser, IconTarget, IconMic, IconExternal,
  IconChat, IconDoc, IconWallet, IconShield, IconPhone, IconReceipt,
  IconCheck, IconSearch, IconCar,
} from "./ui";
import { useActiveRide } from "./useSession";

type Tab = "disponibilidade" | "navegacao" | "perfil";

// ---------------------------------------------------------------- helpers locais

/** "YYYY-MM-DD HH:MM:SS" (UTC) → timestamp. */
function utc(s: string): number {
  return new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z").getTime();
}

const HOME = { lat: -23.5615, lng: -46.6555 };

const DOC_LABEL: Record<DocumentKind, string> = {
  cnh: "CNH",
  crlv: "CRLV do veículo",
  selfie: "Selfie (verificação facial)",
  vehicle_doc: "Documento do veículo",
};

function Chevron({ flip = false }: { flip?: boolean }) {
  return (
    <svg
      width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden
      style={flip ? { transform: "rotate(180deg)" } : undefined}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

// ---------------------------------------------------------------- disponibilidade

function Availability({
  me, refresh, onOpenRide,
}: {
  me: MeResponse;
  refresh: () => void;
  onOpenRide: (id: number) => void;
}) {
  const [online, setOnline] = useState(!!me.user.online);
  const [offers, setOffers] = useState<Offer[]>(me.offers);
  const [regions, setRegions] = useState<{ region: string; count: number }[]>([]);
  const [showRegions, setShowRegions] = useState(false);
  const [earnings, setEarnings] = useState<EarningsRow | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => setOnline(!!me.user.online), [me.user.online]);
  useEffect(() => setOffers(me.offers), [me.offers]);

  useEffect(() => {
    api.get<{ region: string; count: number }[]>("/api/driver/regions").then(setRegions).catch(() => {});
    api.get<EarningsRow>("/api/driver/earnings?period=day").then(setEarnings).catch(() => {});
  }, []);

  // relógio de 1 s: atualiza contadores das ofertas e busca novas quando alguma expira
  useEffect(() => {
    const t = setInterval(() => {
      setTick((n) => n + 1);
      const now = Date.now();
      if (offers.some((o) => o.status === "pending" && utc(o.expires_at) < now)) {
        api.get<Offer[]>("/api/driver/offers").then(setOffers).catch(() => {});
      }
    }, 1000);
    return () => clearInterval(t);
  }, [offers]);

  async function toggleOnline() {
    setNotice(null);
    try {
      if (online) {
        await api.post("/api/driver/offline");
        setOnline(false);
      } else {
        await api.post("/api/driver/online", {
          lat: me.user.last_lat ?? HOME.lat,
          lng: me.user.last_lng ?? HOME.lng,
        });
        setOnline(true);
      }
      refresh();
    } catch (e) {
      const err = e as { data?: { reason?: string } };
      setNotice(err.data?.reason ?? "Não foi possível ficar online.");
    }
  }

  async function accept(o: Offer) {
    setNotice(null);
    try {
      const d = await api.post<RideDetail>(`/api/driver/offers/${o.id}/accept`);
      setOffers((list) => list.filter((x) => x.id !== o.id));
      refresh();
      onOpenRide(d.ride.id);
    } catch (e) {
      const err = e as { data?: { reason?: string } };
      setNotice(err.data?.reason ?? "Oferta indisponível.");
      api.get<Offer[]>("/api/driver/offers").then(setOffers).catch(() => {});
    }
  }

  async function decline(o: Offer) {
    await api.post(`/api/driver/offers/${o.id}/decline`);
    setOffers((list) => list.filter((x) => x.id !== o.id));
  }

  const now = Date.now();
  const docsOk =
    me.documents.filter((d) => d.kind === "cnh").sort((a, b) => b.id - a.id)[0]?.status === "approved" &&
    me.documents.filter((d) => d.kind === "crlv").sort((a, b) => b.id - a.id)[0]?.status === "approved";

  return (
    <div className="screen">
      <MapView
        demand
        regions={regions}
        driver={online && me.user.last_lat != null ? { lat: me.user.last_lat, lng: me.user.last_lng! } : null}
        label="Mapa de disponibilidade"
      />

      {/* busca de pedidos à esquerda */}
      <button className="search-fab" onClick={() => setShowRegions((s) => !s)} aria-expanded={showRegions}>
        <IconSearch size={18} /> Pedidos
      </button>
      {showRegions && (
        <div className="requests-panel card">
          <b className="small">Pedidos recentes por região</b>
          {regions.length === 0 && <span className="small muted">Sem pedidos nas últimas 24 h.</span>}
          {regions.map((r) => (
            <div key={r.region} className="row">
              <span className="small">{r.region}</span>
              <span className="spacer" />
              <b className="small">{r.count}</b>
            </div>
          ))}
          <span className="small muted">Áreas sem dados suficientes ficam ocultas.</span>
        </div>
      )}

      {/* ganhos do dia em cápsula preta central */}
      <div className="earnings-capsule" role="status">
        <IconCar size={16} /> Ganhos de hoje <b>{fmtBRL(earnings?.net ?? 0)}</b>
      </div>

      {/* foto à direita (abre a gaveta) */}
      <button
        className="driver-photo-btn"
        onClick={() => setDrawerOpen(true)}
        aria-label="Abrir painel do motorista"
      >
        <Avatar name={me.user.name} photo={me.user.photo} size={40} />
        {offers.length > 0 && <span className="avatar-badge">{offers.length}</span>}
      </button>

      {/* ofertas pendentes */}
      {offers.length > 0 && (
        <div className="offer-sheet" aria-label="Ofertas de corrida">
          {offers.map((o) => {
            const secs = Math.max(0, Math.round((utc(o.expires_at) - now) / 1000));
            return (
              <div key={o.id} className="card offer-card col" style={{ gap: 6 }}>
                <div className="row">
                  <b className="small">
                    {o.distance_km.toFixed(1)} km · ~{o.eta_min} min até o embarque
                  </b>
                  <span className="spacer" />
                  <span className="offer-timer">{secs}s</span>
                </div>
                <span className="small muted">
                  Destino: {o.destination_region} · viagem de ~{o.duration_min} min
                </span>
                <div className="row">
                  <span className="small">Você recebe</span>
                  <b className="value">{fmtBRL(o.payout)}</b>
                  <span className="small muted">(após comissão)</span>
                </div>
                <div className="row">
                  <button className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={() => decline(o)}>
                    Recusar
                  </button>
                  <button className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={() => accept(o)}>
                    Aceitar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* rodapé: aviso, corrida ativa, botão online e gaveta */}
      <div className="avail-footer">
        {notice && (
          <p className="small" style={{ color: "#c0234a", fontWeight: 600 }} role="alert">
            {notice}
          </p>
        )}
        {me.activeRide && (
          <button className="btn btn-ghost btn-block" onClick={() => onOpenRide(me.activeRide!.id)}>
            <span className="pulse-dot" /> Corrida em andamento — abrir navegação
          </button>
        )}

        <button className={`online-fab ${online ? "on" : ""}`} onClick={toggleOnline} aria-pressed={online}>
          {online ? (
            <>
              <span>PROCURANDO</span>
              <span>CORRIDAS</span>
            </>
          ) : (
            <>
              <IconPower size={22} />
              <span>FICAR ONLINE</span>
            </>
          )}
        </button>

        <div className="sheet" style={{ borderRadius: 16, boxShadow: "var(--shadow)" }}>
          <button className="drawer-row" onClick={() => setDrawerOpen((d) => !d)} aria-expanded={drawerOpen}>
            <Chevron flip={!drawerOpen} />
            <span>{online ? "Você está online" : "Você está offline"}</span>
            <span className="drawer-toggle">
              <ListIcon />
            </span>
          </button>

          {drawerOpen && (
            <div className="col" style={{ gap: 8 }}>
              <div className="row">
                <IconDoc size={18} />
                <span className="small">Documentos</span>
                <span className="spacer" />
                {docsOk ? (
                  <span className="badge badge-approved">Aprovados</span>
                ) : (
                  <span className="badge badge-pending">Em análise</span>
                )}
              </div>
              <p className="small muted">
                A disponibilidade só libera com aprovação válida (CNH + CRLV) e localização ativa.
              </p>
              <div className="row">
                <IconTarget size={18} />
                <span className="small">
                  Localização: {me.user.last_lat?.toFixed(4) ?? "—"},{" "}
                  {me.user.last_lng?.toFixed(4) ?? "—"} <span className="muted">(simulada)</span>
                </span>
              </div>
              {online && (
                <button className="btn btn-outline btn-block" onClick={toggleOnline}>
                  Ficar offline
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- chat do motorista

function DriverChat({ rideId, meId, messages }: { rideId: number; meId: number; messages: Message[] }) {
  const [body, setBody] = useState("");
  async function send() {
    if (!body.trim()) return;
    await api.post(`/api/rides/${rideId}/messages`, { body: body.trim() });
    setBody("");
  }
  return (
    <div className="col">
      <div className="chat" aria-label="Chat da corrida">
        {messages.length === 0 && <p className="small muted center">Diga um olá para o passageiro 🙂</p>}
        {messages.map((m) => (
          <div key={m.id} className={`chat-msg ${m.sender_id === meId ? "mine" : ""}`}>
            {m.body}
            <div className="small muted">{fmtTime(m.at)}</div>
          </div>
        ))}
      </div>
      <div className="row">
        <input
          className="input"
          placeholder="Mensagem…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          aria-label="Mensagem"
        />
        <button className="btn btn-solid btn-sm" onClick={send} aria-label="Enviar">
          <IconChat size={18} />
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- navegação

function Navigation({
  me, detail, reload, refresh, onOpenAvailability,
}: {
  me: MeResponse;
  detail: RideDetail | null;
  reload: () => void;
  refresh: () => void;
  onOpenAvailability: () => void;
}) {
  const [showActions, setShowActions] = useState(false);
  const [voice, setVoice] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!detail) {
    return (
      <div className="screen">
        <MapView label="Mapa" />
        <div className="nav-top">
          <div className="nav-card col" style={{ alignItems: "flex-start", gap: 8 }}>
            <b>Nenhuma corrida em andamento</b>
            <span className="small">Fique online para receber ofertas.</span>
            <button className="btn btn-primary btn-sm" onClick={onOpenAvailability}>
              Ir para a disponibilidade
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { ride } = detail;
  const firstName = detail.passenger?.name.split(" ")[0] ?? "passageiro";

  // posição e ETA: GPS simulado avança a cada 3 s enquanto o motorista se aproxima
  const driverPos = detail.driverPosition
    ? { lat: detail.driverPosition.lat, lng: detail.driverPosition.lng }
    : me.user.last_lat != null
      ? { lat: me.user.last_lat, lng: me.user.last_lng! }
      : null;

  const etaMin =
    detail.driverPosition?.etaMin ??
    (ride.status === "in_progress" ? ride.duration_min : null);
  const remainKm = etaMin != null ? etaMin * 0.4 : ride.distance_km; // ~24 km/h (simulado)
  const distLabel =
    remainKm < 1 ? `${Math.round(remainKm * 1000)} m` : `${remainKm.toFixed(1)} km`;

  const atPickup = ride.status === "accepted" || ride.status === "driver_arrived";
  const maneuver = ride.status === "accepted" ? "↱" : "⌖";
  const street = atPickup ? ride.pickup_label : ride.dropoff_label;

  const stepLabel =
    ride.status === "accepted"
      ? `Pegando ${firstName}`
      : ride.status === "driver_arrived"
        ? "Aguardando código"
        : ride.status === "code_validated"
          ? "Código validado — inicie a viagem"
          : ride.status === "in_progress"
            ? `Indo para ${ride.dropoff_label}`
            : ride.status === "completed"
              ? "Corrida concluída"
              : ride.status === "cancelled"
                ? "Corrida cancelada"
                : ride.pickup_label;

  async function act(path: string) {
    setShowActions(false);
    await api.post(`/api/driver/rides/${ride.id}/${path}`);
    reload();
    refresh();
  }

  function openExternal() {
    const o = driverPos ?? { lat: ride.pickup_lat, lng: ride.pickup_lng };
    window.open(
      `https://www.google.com/maps/dir/?api=1&origin=${o.lat},${o.lng}&destination=${ride.dropoff_lat},${ride.dropoff_lng}`,
      "_blank"
    );
    setMsg("Navegação integrada pendente — abrindo navegador externo.");
  }

  return (
    <div className="screen">
      <MapView
        pickup={{ lat: ride.pickup_lat, lng: ride.pickup_lng }}
        dropoff={{ lat: ride.dropoff_lat, lng: ride.dropoff_lng }}
        driver={driverPos}
        route
        label="Mapa da navegação"
      />

      {/* cartão preto de manobra + submanobra */}
      <div className="nav-top">
        <div className="nav-card">
          <span className="maneuver" aria-hidden>{maneuver}</span>
          <div className="col" style={{ gap: 0 }}>
            <span className="street">{street}</span>
            <span className="small" style={{ opacity: 0.75 }}>
              {ride.status === "accepted"
                ? `Embarque · ${firstName}`
                : ride.status === "in_progress"
                  ? "Em viagem"
                  : "Destino"}
            </span>
          </div>
          <span className="dist">{distLabel}</span>
        </div>
        <span className="nav-sub">Em seguida, siga reto (simulado)</span>
        {msg && <span className="nav-sub" role="status">{msg}</span>}
      </div>

      {/* ações da etapa */}
      {showActions && ride.status !== "completed" && ride.status !== "cancelled" && (
        <div className="offer-sheet" style={{ bottom: 150 }}>
          <div className="card col" style={{ gap: 8 }}>
            {ride.status === "accepted" && (
              <button className="btn btn-primary btn-block" onClick={() => act("arrived")}>
                Cheguei ao embarque
              </button>
            )}
            {ride.status === "driver_arrived" && (
              <>
                <div className="center col" style={{ gap: 2 }}>
                  <span className="small muted">Código de embarque do passageiro</span>
                  <span className="value-lg">{ride.code}</span>
                </div>
                <button
                  className="btn btn-outline btn-block"
                  onClick={async () => {
                    await api.post(`/api/driver/rides/${ride.id}/code-resend`);
                    reload();
                    setMsg("Código reenviado (SMS simulado).");
                  }}
                >
                  Reenviar código
                </button>
              </>
            )}
            {ride.status === "code_validated" && (
              <button className="btn btn-primary btn-block" onClick={() => act("start")}>
                Iniciar viagem
              </button>
            )}
            {ride.status === "in_progress" && (
              <button className="btn btn-primary btn-block" onClick={() => act("complete")}>
                Concluir viagem
              </button>
            )}
            <DriverChat rideId={ride.id} meId={me.user.id} messages={detail.messages} />
          </div>
        </div>
      )}

      {/* recibo após concluir */}
      {ride.status === "completed" && (
        <div className="sheet" style={{ borderRadius: 16, boxShadow: "var(--shadow)" }}>
          <div className="row">
            <IconReceipt />
            <b>Recibo da corrida #{ride.id}</b>
          </div>
          <div className="receipt-row"><span className="muted">Tarifa</span><b>{fmtBRL(ride.fare)}</b></div>
          <div className="receipt-row"><span className="muted">Comissão</span><span>{fmtBRL(ride.commission)}</span></div>
          <div className="receipt-row"><span className="muted">Seu líquido</span><b>{fmtBRL(ride.net)}</b></div>
          <div className="receipt-row">
            <span className="muted">Pagamento</span>
            <span>
              {ride.payment_method === "cash" ? "Dinheiro" : ride.payment_method === "pix" ? "Pix" : "Cartão"} ·{" "}
              <b>{detail.payment?.status === "received_cash" ? "Dinheiro recebido" : detail.payment?.status === "paid" ? "Pago" : "Pendente"}</b>
            </span>
          </div>
          {ride.payment_method === "cash" && detail.payment?.status !== "received_cash" && (
            <button
              className="btn btn-primary btn-block"
              onClick={async () => {
                await api.post(`/api/driver/rides/${ride.id}/cash`);
                reload();
                refresh();
              }}
            >
              Registrar dinheiro recebido
            </button>
          )}
          <button className="btn btn-ghost btn-block" onClick={onOpenAvailability}>
            Voltar à disponibilidade
          </button>
        </div>
      )}

      {/* ferramentas do mapa (à esquerda da barra flutuante de tema) */}
      <div className="map-fabs" style={{ bottom: 84, right: 72 }}>
        <button
          className="btn-icon"
          aria-label="Recentralizar"
          title="Recentralizar"
          onClick={() => {
            reload();
            setMsg("Recentralizado (GPS simulado).");
          }}
        >
          <IconTarget />
        </button>
        <button
          className="btn-icon"
          aria-label="Instruções por voz"
          title="Instruções por voz"
          aria-pressed={voice}
          style={voice ? { borderColor: "var(--pink)", color: "var(--pink)" } : undefined}
          onClick={() => {
            setVoice((v) => !v);
            setMsg("Instruções por voz: simuladas.");
          }}
        >
          <IconMic />
        </button>
        <button className="btn-icon" aria-label="Abrir navegador externo" title="Navegador externo" onClick={openExternal}>
          <IconExternal />
        </button>
      </div>

      {/* rodapé: minutos, km restantes e etapa atual */}
      <div className="nav-footer">
        <div className="stat">
          <b>{etaMin != null ? `${etaMin} min` : "—"}</b>
          <span>restantes</span>
        </div>
        <div className="stat">
          <b>{distLabel}</b>
          <span>restantes</span>
        </div>
        <div className="col" style={{ gap: 0, flex: 1, minWidth: 0 }}>
          <b className="small" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {stepLabel}
          </b>
          <span className="small muted">
            {ride.pickup_label} → {ride.dropoff_label}
          </span>
        </div>
        <button
          className="btn-icon"
          aria-label={showActions ? "Fechar ações" : "Ações da etapa"}
          aria-expanded={showActions}
          onClick={() => setShowActions((s) => !s)}
        >
          <Chevron flip={showActions} />
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- perfil

function ProfileDriver({ me, refresh }: { me: MeResponse; refresh: () => void }) {
  const u = me.user;
  const firstName = u.name.split(" ")[0];
  const years = ((Date.now() - utc(u.platform_since)) / 3.156e10).toFixed(1);

  const [ratings, setRatings] = useState<(Rating & { from_name: string | null })[]>([]);
  const [showAllRatings, setShowAllRatings] = useState(false);
  const [period, setPeriod] = useState<"day" | "week">("day");
  const [earnings, setEarnings] = useState<EarningsRow | null>(null);
  const [trusted, setTrusted] = useState(() => localStorage.getItem("vv_trusted") ?? "");
  const [incidentSubject, setIncidentSubject] = useState("");
  const [incidentBody, setIncidentBody] = useState("");
  const [ticketSent, setTicketSent] = useState(false);

  useEffect(() => {
    api.get<EarningsRow>(`/api/driver/earnings?period=${period}`).then(setEarnings).catch(() => {});
  }, [period]);

  const latestDoc = (kind: DocumentKind) =>
    me.documents.filter((d) => d.kind === kind).sort((a, b) => b.id - a.id)[0] ?? null;

  async function upload(kind: DocumentKind) {
    await api.post("/api/driver/documents", { kind });
    refresh();
  }

  return (
    <div className="content">
      {/* capa urbana + retrato circular */}
      <div className="profile-cover">
        <div className="profile-avatar">
          <Avatar name={u.name} photo={u.photo} size={84} />
        </div>
      </div>

      <div className="col" style={{ padding: "44px 16px 24px", gap: 12 }}>
        <div className="row">
          <div className="col" style={{ gap: 2 }}>
            <h2 style={{ fontSize: 22 }}>{firstName}</h2>
            <span className="status-pill">
              <Stars value={u.rating} size={14} /> {u.rating.toFixed(2)}
            </span>
          </div>
          <span className="spacer" />
          <button
            className="btn btn-outline btn-sm"
            onClick={async () => {
              await api.post("/api/me/photo");
              refresh();
            }}
          >
            Trocar foto
          </button>
        </div>

        <div className="profile-stats">
          <div><b>{u.rides_count}</b><span>viagens</span></div>
          <div><b>{years}</b><span>anos na plataforma</span></div>
          <div><b>{u.praise_count}</b><span>elogios</span></div>
        </div>

        <div className="card col" style={{ gap: 6 }}>
          <div className="bio-row">
            <span className="muted">Conhecido como:</span> <b>{firstName}</b>
          </div>
          <div className="bio-row">
            <span className="muted">De:</span> <b>São Paulo, SP</b>
          </div>
          {me.vehicle && (
            <div className="bio-row">
              <IconCar size={18} />
              <span>
                <b>{me.vehicle.model}</b> · {me.vehicle.color} · <b>{me.vehicle.plate}</b>
              </span>
            </div>
          )}
        </div>

        {/* elogios (perfil público) */}
        <div className="row">
          <span className="section-title" style={{ marginTop: 0 }}>
            Elogios ({u.praise_count})
          </span>
          <span className="spacer" />
          <button
            className="view-all"
            onClick={async () => {
              if (!showAllRatings) {
                setRatings(await api.get<(Rating & { from_name: string | null })[]>("/api/driver/ratings"));
              }
              setShowAllRatings((s) => !s);
            }}
          >
            {showAllRatings ? "Fechar" : "Ver todos"}
          </button>
        </div>
        {showAllRatings &&
          (ratings.length === 0 ? (
            <p className="small muted">Nenhum elogio ainda.</p>
          ) : (
            ratings.map((r) => (
              <div key={r.id} className="compliment-card">
                <div className="row">
                  <Stars value={r.stars} size={14} />
                  <b className="small">{r.from_name ?? "Passageiro"}</b>
                </div>
                {r.comment && <span className="small">{r.comment}</span>}
              </div>
            ))
          ))}

        {/* documentos (privados) */}
        <span className="section-title">
          <IconDoc size={14} /> Documentos
        </span>
        {(Object.keys(DOC_LABEL) as DocumentKind[]).map((kind) => {
          const doc = latestDoc(kind);
          return (
            <div key={kind} className="doc-row">
              <div className="col" style={{ gap: 0, flex: 1 }}>
                <b className="small">{DOC_LABEL[kind]}</b>
                {doc?.status === "rejected" && (
                  <span className="small" style={{ color: "#b02525" }}>
                    Recusado: {doc.reason} — reenvie.
                  </span>
                )}
                {!doc && <span className="small muted">Não enviado</span>}
              </div>
              {doc ? (
                <span className={`badge ${doc.status === "approved" ? "badge-approved" : doc.status === "rejected" ? "badge-rejected" : "badge-pending"}`}>
                  {doc.status === "approved" ? "Aprovado" : doc.status === "rejected" ? "Recusado" : "Em análise"}
                </span>
              ) : (
                <button className="btn btn-outline btn-sm" onClick={() => upload(kind)}>
                  Enviar
                </button>
              )}
            </div>
          );
        })}
        <p className="small muted">
          Arquivos em armazenamento privado. A disponibilidade só libera com CNH + CRLV aprovados.
        </p>

        {/* finanças (separadas do perfil público) */}
        <span className="section-title">
          <IconWallet size={14} /> Finanças
        </span>
        <div className="row">
          <button className={`chip ${period === "day" ? "chip-active" : ""}`} onClick={() => setPeriod("day")}>
            Hoje
          </button>
          <button className={`chip ${period === "week" ? "chip-active" : ""}`} onClick={() => setPeriod("week")}>
            Semana
          </button>
        </div>
        <div className="card">
          <div className="receipt-row"><span className="muted">Valor bruto</span><b>{fmtBRL(earnings?.gross ?? 0)}</b></div>
          <div className="receipt-row"><span className="muted">Comissão</span><span>{fmtBRL(earnings?.commission ?? 0)}</span></div>
          <div className="receipt-row"><span className="muted">Líquido</span><b>{fmtBRL(earnings?.net ?? 0)}</b></div>
          <div className="receipt-row"><span className="muted">Dinheiro recebido</span><span>{fmtBRL(earnings?.cash_received ?? 0)}</span></div>
          <div className="receipt-row"><span className="muted">Repasses pendentes</span><span>{fmtBRL(earnings?.pending_payout ?? 0)}</span></div>
          <div className="receipt-row"><span className="muted">Viagens</span><span>{earnings?.rides ?? 0}</span></div>
        </div>
        <p className="small muted">Demonstração — nunca movimenta dinheiro real.</p>

        {/* segurança */}
        <span className="section-title">
          <IconShield size={14} /> Segurança
        </span>
        <div className="doc-row">
          <IconPhone size={18} />
          <span className="small">{u.phone}</span>
          <span className="spacer" />
          <span className="badge badge-approved">verificado</span>
        </div>
        <div className="input-group">
          <label>Contato de confiança</label>
          <div className="row">
            <input
              className="input"
              placeholder="Nome e telefone"
              value={trusted}
              onChange={(e) => setTrusted(e.target.value)}
            />
            <button className="btn btn-solid btn-sm" onClick={() => localStorage.setItem("vv_trusted", trusted)}>
              Salvar
            </button>
          </div>
        </div>
        <div className="card col">
          <b className="small">Relatar incidente</b>
          <input
            className="input"
            placeholder="Assunto"
            value={incidentSubject}
            onChange={(e) => setIncidentSubject(e.target.value)}
          />
          <textarea
            className="input"
            rows={2}
            placeholder="O que aconteceu?"
            value={incidentBody}
            onChange={(e) => setIncidentBody(e.target.value)}
          />
          <button
            className="btn btn-primary btn-block"
            disabled={!incidentSubject.trim()}
            onClick={async () => {
              await api.post("/api/tickets", { kind: "incident", subject: incidentSubject, body: incidentBody });
              setIncidentSubject("");
              setIncidentBody("");
              setTicketSent(true);
              setTimeout(() => setTicketSent(false), 2000);
            }}
          >
            {ticketSent ? "Enviado!" : "Enviar relato"}
          </button>
          <p className="small muted">
            Canais disponíveis: chat da corrida, telefone e chamado. O acionamento de emergência e o atendimento
            humano não são simulados — pendente de integração.
          </p>
        </div>

        <p className="small muted center">
          Conta criada em {fmtDate(u.platform_since)} · {u.rides_count} viagens concluídas
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- app

export function DriverApp({ me, refresh }: { me: MeResponse; refresh: () => void }) {
  const [tab, setTab] = useState<Tab>(me.activeRide ? "navegacao" : "disponibilidade");
  // mantém o id da última corrida para o recibo continuar visível após concluir
  const [rideId, setRideId] = useState<number | null>(me.activeRide?.id ?? null);

  useEffect(() => {
    if (me.activeRide) setRideId(me.activeRide.id);
  }, [me.activeRide?.id]);

  const { detail, reload } = useActiveRide(rideId);

  const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: "disponibilidade", label: "Disponibilidade", icon: <IconPower size={20} /> },
    { id: "navegacao", label: "Navegação", icon: <IconNav size={20} /> },
    { id: "perfil", label: "Perfil", icon: <IconUser size={20} /> },
  ];

  return (
    <>
      {tab === "disponibilidade" && (
        <Availability
          me={me}
          refresh={refresh}
          onOpenRide={(id) => {
            setRideId(id);
            setTab("navegacao");
          }}
        />
      )}
      {tab === "navegacao" && (
        <Navigation
          me={me}
          detail={detail}
          reload={reload}
          refresh={refresh}
          onOpenAvailability={() => setTab("disponibilidade")}
        />
      )}
      {tab === "perfil" && <ProfileDriver me={me} refresh={refresh} />}

      <nav className="bottom-nav" aria-label="Navegação do motorista">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? "active" : ""}
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id}
          >
            {t.icon}
            {t.label}
            {t.id === "navegacao" && me.activeRide && (
              <span className="pulse-dot" style={{ width: 7, height: 7 }} />
            )}
          </button>
        ))}
      </nav>
    </>
  );
}