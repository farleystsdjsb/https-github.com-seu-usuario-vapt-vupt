// App do passageiro: início, busca, cotação, corrida, histórico, ajuda e perfil.
import { useEffect, useMemo, useState } from "react";
import {
  api, fmtBRL, fmtDate, fmtTime, STATUS_LABEL, PAYMENT_LABEL, PAYMENT_STATUS_LABEL,
  type MeResponse, type RideDetail, type Place, type Quote, type Ticket,
} from "./api";
import {
  MapView, Avatar, Stars, IconHome, IconWork, IconPin, IconCar, IconChat, IconShare,
  IconStar, IconX, IconCheck, IconClock, IconRoute, IconReceipt, IconLifebuoy,
  IconShield, IconTarget, IconSearch, IconRefresh, IconPhone, IconUser,
} from "./ui";

type Tab = "inicio" | "corrida" | "historico" | "ajuda" | "perfil";

const HOME_PLACE = { label: "Casa", lat: -23.5874, lng: -46.6576 };
const WORK_PLACE = { label: "Trabalho", lat: -23.5615, lng: -46.6555 };

interface Point { label: string; lat: number; lng: number }

function loadRecent(): Point[] {
  try {
    return JSON.parse(localStorage.getItem("vv_recent") ?? "[]");
  } catch {
    return [];
  }
}
function saveRecent(p: Point) {
  const list = [p, ...loadRecent().filter((r) => r.label !== p.label)].slice(0, 4);
  localStorage.setItem("vv_recent", JSON.stringify(list));
}

// ---------------------------------------------------------------- busca

function SearchView({
  places, onQuote, onCancel,
}: {
  places: Place[];
  onQuote: (pickup: Point, dropoff: Point, reference: string, category: string) => void;
  onCancel: () => void;
}) {
  const [pickup, setPickup] = useState<Point | null>(null);
  const [dropoff, setDropoff] = useState<Point | null>(null);
  const [reference, setReference] = useState("");
  const [category, setCategory] = useState("economico");
  const [categories, setCategories] = useState<{ category: string; flag: number; minimum: number }[]>([]);
  const [gpsState, setGpsState] = useState<"idle" | "ok" | "denied">("idle");
  const [manualAddress, setManualAddress] = useState("");
  const [destText, setDestText] = useState("");

  useEffect(() => {
    api.get<{ category: string; flag: number; minimum: number }[]>("/api/categories").then(setCategories).catch(() => {});
  }, []);

  // GPS: usa posição real; se negada, deixa digitar o endereço.
  useEffect(() => {
    if (!navigator.geolocation) {
      setGpsState("denied");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPickup({ label: "Minha localização", lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsState("ok");
      },
      () => setGpsState("denied"),
      { timeout: 4000 }
    );
  }, []);

  const CATEGORY_LABEL: Record<string, string> = { economico: "Econômico", confort: "Confort", xl: "XL" };

  // destino digitável: casa com lugares conhecidos ou usa um ponto do texto
  function chooseDropoff(p: Point, text?: string) {
    setDropoff({ label: p.label, lat: p.lat, lng: p.lng });
    setDestText(text ?? p.label);
  }
  function pointFromText(t: string): Point {
    let h = 0;
    for (const ch of t) h = (h * 31 + (ch.codePointAt(0) ?? 0)) % 997;
    return { label: t, lat: -23.5615 + (((h % 7) - 3) * 0.005), lng: -46.6555 + (((h % 11) - 5) * 0.005) };
  }
  function commitDestText(t: string) {
    const clean = t.trim();
    if (!clean) return;
    const m = places.find((p) => p.label.toLowerCase() === clean.toLowerCase());
    chooseDropoff(m ?? pointFromText(clean));
  }

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
      <div style={{ position: "relative", height: 210, flexShrink: 0 }}>
        <MapView
          pickup={pickup}
          dropoff={dropoff}
          route
          label="Mapa — partida e destino (toque no mapa para marcar o destino)"
          onMapClick={(lat, lng) => chooseDropoff({ label: "Pino no mapa", lat, lng })}
        />
      </div>
      <div style={{ flex: 1, overflowY: "auto" }}>
      <div className="sheet" style={{ borderRadius: 0, boxShadow: "none" }}>
        <div className="row">
          <h2 style={{ fontSize: 18 }}>Para onde vamos?</h2>
          <span className="spacer" />
          <button className="btn-icon" onClick={onCancel} aria-label="Voltar">
            <IconX />
          </button>
        </div>

        <div className="input-group">
          <label>Ponto de partida</label>
          {gpsState === "denied" || !pickup ? (
            <>
              <p className="small muted">
                Localização negada — digite o endereço ou escolha um lugar.
              </p>
              <input
                className="input"
                placeholder="Digite o endereço"
                value={manualAddress}
                onChange={(e) => {
                  setManualAddress(e.target.value);
                  if (e.target.value.trim()) setPickup({ label: e.target.value.trim(), lat: -23.5615, lng: -46.6555 });
                }}
              />
            </>
          ) : (
            <div className="row">
              <IconTarget />
              <b>{pickup ? pickup.label : "Obtendo GPS…"}</b>
              {pickup && (
                <button className="chip" onClick={() => setPickup(null)} style={{ marginLeft: "auto" }}>
                  trocar
                </button>
              )}
            </div>
          )}
        </div>

        <div className="input-group">
          <label>Destino</label>
          <input
            className="input"
            placeholder="Digite o destino ou toque no mapa"
            value={destText}
            onChange={(e) => {
              const t = e.target.value;
              setDestText(t);
              const m = places.find((p) => p.label.toLowerCase() === t.trim().toLowerCase());
              if (m) setDropoff({ label: m.label, lat: m.lat, lng: m.lng });
            }}
            onKeyDown={(e) => e.key === "Enter" && commitDestText(destText)}
            onBlur={() => { if (!dropoff || dropoff.label !== destText.trim()) commitDestText(destText); }}
          />
          <span className="small muted">Digite para buscar — Enter confirma o endereço. O pino rosa marca o destino no mapa.</span>
        </div>

        <div className="row" style={{ flexWrap: "wrap" }}>
          <button className="chip" onClick={() => chooseDropoff(HOME_PLACE)}>
            <IconHome size={14} /> Casa
          </button>
          <button className="chip" onClick={() => chooseDropoff(WORK_PLACE)}>
            <IconWork size={14} /> Trabalho
          </button>
          {loadRecent().map((r) => (
            <button key={r.label} className="chip" onClick={() => chooseDropoff(r)}>
              <IconClock size={14} /> {r.label}
            </button>
          ))}
        </div>

        {places.length > 0 && (
          <div className="col" style={{ gap: 6 }}>
            <span className="small muted">Lugares próximos</span>
            {places.slice(0, 6).map((p) => (
              <button key={p.id} className="list-item" onClick={() => chooseDropoff({ label: p.label, lat: p.lat, lng: p.lng })}>
                <IconPin size={18} />
                <span>
                  <b>{p.label}</b>
                  <br />
                  <span className="small muted">{p.region}</span>
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="input-group">
          <label>Referência (opcional)</label>
          <input className="input" placeholder="Ex.: em frente ao mercado" value={reference} onChange={(e) => setReference(e.target.value)} />
        </div>

        <div className="input-group">
          <label>Categoria</label>
          <div className="row" style={{ flexWrap: "wrap" }}>
            {(categories.length ? categories : [{ category: "economico" }]).map((c) => (
              <button
                key={c.category}
                className={`chip ${category === c.category ? "chip-active" : ""}`}
                onClick={() => setCategory(c.category)}
              >
                {CATEGORY_LABEL[c.category] ?? c.category}
                {"flag" in c ? ` · mín. ${fmtBRL(c.minimum)}` : ""}
              </button>
            ))}
          </div>
        </div>

        <button
          className="btn btn-primary btn-block"
          disabled={!pickup || !dropoff}
          onClick={() => pickup && dropoff && onQuote(pickup, dropoff, reference, category)}
        >
          Ver preço da corrida
        </button>
      </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- cotação

function QuoteView({
  quote, onConfirm, onBack,
}: {
  quote: Quote;
  onConfirm: (method: "pix" | "card" | "cash") => void;
  onBack: () => void;
}) {
  const [method, setMethod] = useState<"pix" | "card" | "cash">("pix");
  const eta = new Date(Date.now() + quote.duration_min * 60000);
  return (
    <div className="content">
      <div className="sheet" style={{ borderRadius: 0, boxShadow: "none" }}>
        <div className="row">
          <h2 style={{ fontSize: 18 }}>Sua corrida</h2>
          <span className="spacer" />
          <button className="btn-icon" onClick={onBack} aria-label="Voltar">
            <IconX />
          </button>
        </div>

        <div className="card col">
          <div className="row">
            <IconRoute />
            <div>
              <b>{quote.pickup_label}</b>
              <br />
              <span className="muted small">→ {quote.dropoff_label}</span>
            </div>
          </div>
          <div className="row" style={{ justifyContent: "space-around", textAlign: "center" }}>
            <div>
              <div className="value">{quote.distance_km.toFixed(1)} km</div>
              <div className="small muted">distância</div>
            </div>
            <div>
              <div className="value">{quote.duration_min} min</div>
              <div className="small muted">duração</div>
            </div>
            <div>
              <div className="value">{fmtTime(eta.toISOString())}</div>
              <div className="small muted">chegada prevista</div>
            </div>
          </div>
        </div>

        <div className="card row" style={{ justifyContent: "space-between" }}>
          <div>
            <div className="small muted">Vapt-Vupt {quote.category === "economico" ? "Econômico" : quote.category}</div>
            <div className="value-lg">{fmtBRL(quote.fare)}</div>
            <div className="small muted">cotação salva — preço fixo se o destino não mudar</div>
          </div>
          <IconCar size={34} />
        </div>

        <div className="input-group">
          <label>Pagamento</label>
          {(["pix", "card", "cash"] as const).map((m) => (
            <button key={m} className={`list-item ${method === m ? "chip-active" : ""}`} onClick={() => setMethod(m)}>
              {m === "pix" ? <IconShare size={18} /> : m === "card" ? <IconReceipt size={18} /> : <IconPhone size={18} />}
              <b>{PAYMENT_LABEL[m]}</b>
              {method === m && <span className="spacer" />}
              {method === m && <IconCheck size={18} />}
            </button>
          ))}
          <p className="small muted">
            Pix e cartão usam o ambiente de testes do provedor (simulado). Cartão tokenizado: nunca guardamos número completo ou CVV.
          </p>
        </div>

        <button className="btn btn-primary btn-block" onClick={() => onConfirm(method)}>
          Confirmar — {fmtBRL(quote.fare)}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- corrida

function ChatBox({ detail, meId }: { detail: RideDetail; meId: number }) {
  const [body, setBody] = useState("");
  async function send() {
    if (!body.trim()) return;
    await api.post(`/api/rides/${detail.ride.id}/messages`, { body: body.trim() });
    setBody("");
  }
  return (
    <div className="col">
      <div className="chat" aria-label="Chat da corrida">
        {detail.messages.length === 0 && <p className="small muted center">Diga um olá para o outro 🙂</p>}
        {detail.messages.map((m) => (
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

function ShareBox({ detail }: { detail: RideDetail }) {
  const [share, setShare] = useState(detail.share);
  const [copied, setCopied] = useState(false);
  useEffect(() => setShare(detail.share), [detail.share]);
  if (!share)
    return (
      <button
        className="btn btn-outline btn-block"
        onClick={async () => setShare(await api.post<{ token: string; url: string; expires_at: string }>(`/api/rides/${detail.ride.id}/share`))}
      >
        <IconShare size={18} /> Compartilhar com link temporário
      </button>
    );
  return (
    <div className="card col">
      <div className="row">
        <IconShare />
        <b className="small">Link ativo até concluir/cancelar</b>
      </div>
      <code className="small" style={{ wordBreak: "break-all" }}>{window.location.origin}{share.url}</code>
      <div className="row">
        <button
          className="btn btn-outline btn-sm"
          onClick={() => {
            navigator.clipboard?.writeText(window.location.origin + share.url).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copiado!" : "Copiar"}
        </button>
        <button
          className="btn btn-danger btn-sm"
          onClick={async () => {
            await api.del(`/api/rides/${detail.ride.id}/share`);
            setShare(null);
          }}
        >
          Revogar
        </button>
      </div>
    </div>
  );
}

function RideView({ detail, me, refresh }: { detail: RideDetail; me: MeResponse; refresh: () => void }) {
  const { ride } = detail;
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [fee, setFee] = useState<number | null>(null);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [rated, setRated] = useState(false);
  const [payMsg, setPayMsg] = useState<string | null>(null);

  const myRating = detail.ratings.find((r) => r.from_user === me.user.id);
  const ratedByMe = !!myRating || rated;

  useEffect(() => {
    if (ride.status === "accepted" || ride.status === "searching") {
      api.get<{ fee: number }>(`/api/rides/${ride.id}/cancel-fee`).then((r) => setFee(r.fee)).catch(() => {});
    }
  }, [ride.id, ride.status]);

  async function submitCode() {
    setCodeError(null);
    try {
      await api.post(`/api/rides/${ride.id}/code`, { code });
      setCode("");
      refresh();
    } catch (e) {
      const err = e as { message: string; data?: { reason?: string } };
      setCodeError(err.data?.reason ?? err.message);
    }
  }

  async function cancel() {
    await api.post(`/api/rides/${ride.id}/cancel`, {});
    refresh();
  }

  async function payEvent(event: "paid" | "failed" | "refunded") {
    const r = await api.post<{ payment: { status: string }; duplicate?: boolean }>(`/api/rides/${ride.id}/payment-event`, {
      event,
      event_id: crypto.randomUUID(),
    });
    setPayMsg(r.duplicate ? "Evento já processado (idempotente)." : `Pagamento: ${PAYMENT_STATUS_LABEL[r.payment.status]}`);
    refresh();
  }

  const mapDriver = detail.driverPosition ? { lat: detail.driverPosition.lat, lng: detail.driverPosition.lng } : null;

  return (
    <div className="content" style={{ display: "flex", flexDirection: "column" }}>
      {/* mapa com rota e motorista */}
      <MapView
        style-height="240px"
        pickup={{ lat: ride.pickup_lat, lng: ride.pickup_lng }}
        dropoff={{ lat: ride.dropoff_lat, lng: ride.dropoff_lng }}
        driver={mapDriver}
        route
        className="ride-map"
        label="Mapa da corrida"
      >
        {detail.driverPosition && ride.status === "accepted" && (
          <div className="earnings-capsule">
            <IconCar size={16} /> Chega em <b>{detail.driverPosition.etaMin} min</b>
          </div>
        )}
      </MapView>

      <div className="sheet" style={{ borderRadius: "20px 20px 0 0" }}>
        {/* status */}
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className="status-pill">
            {["searching"].includes(ride.status) && <span className="pulse-dot" />}
            {STATUS_LABEL[ride.status]}
          </span>
          <span className="small muted">{fmtDate(ride.created_at)}</span>
        </div>
        <p className="muted small">
          {ride.pickup_label} → {ride.dropoff_label}
          {ride.reference ? ` · ref.: ${ride.reference}` : ""}
        </p>

        {/* buscando */}
        {ride.status === "searching" && (
          <>
            <p className="small muted">
              Enviando ofertas para motoristas aprovados num raio de {ride.search_radius_km.toFixed(1)} km — o raio amplia
              sozinho se ninguém aceitar.
            </p>
            <button className="btn btn-danger btn-block" onClick={cancel}>
              Cancelar{fee !== null && fee > 0 ? ` (taxa ${fmtBRL(fee)})` : ""}
            </button>
          </>
        )}

        {/* busca expirada */}
        {ride.status === "search_expired" && (
          <>
            <p>Ninguém aceitou a corrida desta vez.</p>
            <button
              className="btn btn-primary btn-block"
              onClick={async () => {
                await api.post(`/api/rides/${ride.id}/retry`);
                refresh();
              }}
            >
              <IconRefresh size={18} /> Tentar novamente
            </button>
            <button className="btn btn-danger btn-block" onClick={cancel}>
              Cancelar corrida
            </button>
          </>
        )}

        {/* motorista a caminho */}
        {ride.status === "accepted" && detail.driver && (
          <>
            <div className="card row">
              <Avatar name={detail.driver.name} photo={detail.driver.photo} size={52} />
              <div className="col" style={{ gap: 2 }}>
                <b>{detail.driver.name.split(" ")[0]}</b>
                <span className="row small">
                  <Stars value={detail.driver.rating} size={13} /> {detail.driver.rating.toFixed(1)} · {detail.driver.rides_count} viagens
                </span>
                {detail.vehicle && (
                  <span className="small muted">
                    {detail.vehicle.model} · {detail.vehicle.color} · <b>{detail.vehicle.plate}</b>
                  </span>
                )}
              </div>
            </div>
            <ChatBox detail={detail} meId={me.user.id} />
            <ShareBox detail={detail} />
            <button className="btn btn-danger btn-block" onClick={cancel}>
              Cancelar{fee !== null && fee > 0 ? ` (taxa ${fmtBRL(fee)})` : ""}
            </button>
          </>
        )}

        {/* motorista chegou: código */}
        {ride.status === "driver_arrived" && (
          <>
            <p>
              <b>O motorista chegou.</b> Informe o código de embarque para validar.
            </p>
            <p className="small muted">
              (Simulação — o código chega por SMS em produção: <b>{ride.code}</b>)
            </p>
            <input
              className="input code-input"
              inputMode="numeric"
              maxLength={6}
              placeholder="····"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              aria-label="Código de embarque"
            />
            {codeError && <p className="small" style={{ color: "#c0234a", fontWeight: 600 }}>{codeError}</p>}
            <button className="btn btn-primary btn-block" onClick={submitCode} disabled={code.length < 4}>
              Validar código
            </button>
          </>
        )}

        {ride.status === "code_validated" && (
          <p className="muted">
            <IconCheck size={16} /> Código validado. Aguardando o motorista iniciar a viagem.
          </p>
        )}

        {ride.status === "in_progress" && (
          <p className="muted">
            Viagem em direção a <b>{ride.dropoff_label}</b> — {ride.distance_km.toFixed(1)} km, ~{ride.duration_min} min.
          </p>
        )}

        {/* concluída: recibo + avaliação + pagamento */}
        {ride.status === "completed" && (
          <>
            <div className="card">
              <div className="row" style={{ marginBottom: 8 }}>
                <IconReceipt />
                <b>Recibo da corrida #{ride.id}</b>
              </div>
              <div className="receipt-row"><span className="muted">Tarifa</span><b>{fmtBRL(ride.fare)}</b></div>
              <div className="receipt-row"><span className="muted">Comissão da plataforma</span><span>{fmtBRL(ride.commission)}</span></div>
              <div className="receipt-row"><span className="muted">Líquido do motorista</span><span>{fmtBRL(ride.net)}</span></div>
              <div className="receipt-row"><span className="muted">Distância</span><span>{ride.distance_km.toFixed(1)} km</span></div>
              <div className="receipt-row"><span className="muted">Duração</span><span>{ride.duration_min} min</span></div>
              <div className="receipt-row">
                <span className="muted">Pagamento</span>
                <span>
                  {PAYMENT_LABEL[ride.payment_method]} ·{" "}
                  <b>{detail.payment ? PAYMENT_STATUS_LABEL[detail.payment.status] : "—"}</b>
                </span>
              </div>
              <div className="receipt-row"><span className="muted">Encerrada</span><span>{fmtDate(ride.completed_at)}</span></div>
            </div>

            {/* pagamento simulado (pix/cartão) */}
            {ride.payment_method !== "cash" && detail.payment?.status !== "paid" && (
              <div className="card col">
                <b className="small">Provedor de pagamento (ambiente de testes — simulado)</b>
                <div className="row" style={{ flexWrap: "wrap" }}>
                  <button className="btn btn-primary btn-sm" onClick={() => payEvent("paid")}>Simular pagamento aprovado</button>
                  <button className="btn btn-outline btn-sm" onClick={() => payEvent("failed")}>Simular falha</button>
                  <button className="btn btn-danger btn-sm" onClick={() => payEvent("refunded")}>Estornar</button>
                </div>
                {payMsg && <span className="small muted">{payMsg}</span>}
              </div>
            )}
            {payMsg && ride.payment_method !== "cash" && detail.payment?.status === "paid" && (
              <p className="small muted">{payMsg}</p>
            )}

            {/* avaliação (nos dois sentidos: motorista também avalia) */}
            <div className="card col">
              <b className="small">Como foi a viagem?</b>
              {ratedByMe ? (
                <p className="small muted">
                  {myRating ? <>Você avaliou com <b>{myRating.stars}★</b>.</> : "Avaliação enviada."}
                </p>
              ) : (
                <>
                  <div className="star-picker" role="radiogroup" aria-label="Estrelas">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} className={n <= stars ? "on" : ""} onClick={() => setStars(n)} aria-label={`${n} estrelas`}>
                        <IconStar size={26} filled={n <= stars} />
                      </button>
                    ))}
                  </div>
                  <input
                    className="input"
                    placeholder="Comentário (opcional)"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                  />
                  <button
                    className="btn btn-primary btn-block"
                    disabled={stars === 0}
                    onClick={async () => {
                      await api.post(`/api/rides/${ride.id}/rate`, { stars, comment: comment || undefined });
                      setRated(true);
                      refresh();
                    }}
                  >
                    Enviar avaliação
                  </button>
                </>
              )}
            </div>
            <ShareBox detail={detail} />
          </>
        )}

        {/* cancelada */}
        {ride.status === "cancelled" && (
          <p className="muted">
            Corrida cancelada{ride.cancel_fee > 0 ? ` — taxa de ${fmtBRL(ride.cancel_fee)} cobrada` : " — sem taxa"}.
            {ride.cancel_reason ? ` Motivo: ${ride.cancel_reason}.` : ""}
          </p>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- histórico

function HistoryView() {
  const [rows, setRows] = useState<(import("./api").Ride & { detail: RideDetail })[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    api.get<(import("./api").Ride & { detail: RideDetail })[]>("/api/rides/history").then(setRows).catch(() => {});
  }, []);
  if (rows.length === 0) return <div className="content" style={{ padding: 16 }}><p className="muted center">Nenhuma corrida ainda.</p></div>;
  return (
    <div className="content" style={{ padding: 16 }}>
      <div className="col">
        {rows.map((r) => (
          <div key={r.id} className="card col" style={{ gap: 8 }}>
            <button className="row" style={{ background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left" }} onClick={() => setOpen(open === r.id ? null : r.id)}>
              <IconCar />
              <div className="col" style={{ gap: 0 }}>
                <b className="small">{r.pickup_label} → {r.dropoff_label}</b>
                <span className="small muted">{fmtDate(r.created_at)} · {STATUS_LABEL[r.status]}</span>
              </div>
              <span className="spacer" />
              <b>{fmtBRL(r.fare)}</b>
            </button>
            {open === r.id && (
              <div className="col small">
                <div className="receipt-row"><span className="muted">Pagamento</span><span>{PAYMENT_LABEL[r.payment_method]}{r.detail.payment ? ` · ${PAYMENT_STATUS_LABEL[r.detail.payment.status]}` : ""}</span></div>
                <div className="receipt-row"><span className="muted">Distância</span><span>{r.distance_km.toFixed(1)} km · {r.duration_min} min</span></div>
                {r.detail.driver && <div className="receipt-row"><span className="muted">Motorista</span><span>{r.detail.driver.name}</span></div>}
                {r.detail.ratings.filter((x) => x.from_user === r.passenger_id).map((x) => (
                  <div key={x.id} className="receipt-row"><span className="muted">Sua avaliação</span><span>{x.stars}★ {x.comment ?? ""}</span></div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- ajuda

function HelpView({ me }: { me: MeResponse }) {
  const [kind, setKind] = useState<Ticket["kind"]>("help");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    api.get<Ticket[]>("/api/tickets").then(setTickets).catch(() => {});
  }, []);

  const KIND_LABEL: Record<Ticket["kind"], string> = {
    help: "Ajuda geral",
    lost_item: "Objeto perdido",
    dispute: "Contestação",
    incident: "Relato de incidente",
  };

  return (
    <div className="content" style={{ padding: 16 }}>
      <div className="card col">
        <div className="row">
          <IconLifebuoy />
          <b>Central de ajuda</b>
        </div>
        <div className="row" style={{ flexWrap: "wrap" }}>
          {(Object.keys(KIND_LABEL) as Ticket["kind"][]).map((k) => (
            <button key={k} className={`chip ${kind === k ? "chip-active" : ""}`} onClick={() => setKind(k)}>
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <div className="input-group">
          <label>Assunto</label>
          <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div className="input-group">
          <label>Descrição</label>
          <textarea className="input" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <button
          className="btn btn-primary btn-block"
          disabled={!subject.trim()}
          onClick={async () => {
            await api.post("/api/tickets", { kind, subject, body });
            setSubject("");
            setBody("");
            setSent(true);
            setTickets(await api.get<Ticket[]>("/api/tickets"));
            setTimeout(() => setSent(false), 2000);
          }}
        >
          {sent ? "Enviado!" : "Abrir chamado"}
        </button>
      </div>

      {tickets.length > 0 && (
        <div className="col" style={{ marginTop: 16 }}>
          <b className="small muted">Meus chamados</b>
          {tickets.map((t) => (
            <div key={t.id} className="doc-row">
              <div className="col" style={{ gap: 0 }}>
                <b className="small">{t.subject}</b>
                <span className="small muted">{KIND_LABEL[t.kind]} · {fmtDate(t.created_at)}</span>
              </div>
              <span className="spacer" />
              <span className={`badge ${t.status === "open" ? "badge-pending" : "badge-approved"}`}>
                {t.status === "open" ? "Aberto" : "Fechado"}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- perfil

function ProfileView({ me, refresh }: { me: MeResponse; refresh: () => void }) {
  const [contact, setContact] = useState(() => localStorage.getItem("vv_contact") ?? "");
  const u = me.user;
  return (
    <div className="content" style={{ padding: 16 }}>
      <div className="card col" style={{ alignItems: "center", textAlign: "center" }}>
        <Avatar name={u.name} photo={u.photo} size={72} />
        <b style={{ fontSize: 18 }}>{u.name}</b>
        <span className="small muted">{u.phone}</span>
        <span className="row small">
          <Stars value={u.rating} size={13} /> {u.rating.toFixed(1)} · {u.rides_count} viagens
        </span>
      </div>

      <div className="card col" style={{ marginTop: 16 }}>
        <div className="row">
          <IconShield />
          <b>Central de segurança</b>
        </div>
        <p className="small muted">
          Comunicação criptografada, documentos privados e retenção limitada. Previsão de revisão de privacidade e
          requisitos locais antes da operação comercial.
        </p>
        <div className="input-group">
          <label>Contato de confiança</label>
          <div className="row">
            <input className="input" placeholder="Nome e telefone" value={contact} onChange={(e) => setContact(e.target.value)} />
            <button
              className="btn btn-solid btn-sm"
              onClick={() => localStorage.setItem("vv_contact", contact)}
            >
              Salvar
            </button>
          </div>
        </div>
        <p className="small muted">
          Canais de emergência: em produção, botão que liga para o atendimento humano. Aqui, apenas relato de incidente
          (aba Ajuda) — o acionamento não é simulado.
        </p>
      </div>

      <div className="card col" style={{ marginTop: 16 }}>
        <b>Meus dados</b>
        <p className="small muted">
          Solicitar acesso e exclusão dos dados: registre um chamado “Ajuda geral”. Exclusão apaga perfil, histórico e
          documentos; pagamentos ficam pela retenção financeira.
        </p>
        <button
          className="btn btn-outline btn-block"
          onClick={async () => {
            await api.post("/api/auth/logout");
            refresh();
          }}
        >
          Sair da conta
        </button>
        <p className="small muted center">Use o botão ✕ flutuante para trocar de perfil sem perder a corrida.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- app

export function PassengerApp({ me, refresh }: { me: MeResponse; refresh: () => void }) {
  const [tab, setTab] = useState<Tab>(me.activeRide ? "corrida" : "inicio");
  const [view, setView] = useState<"home" | "search" | "quote">("home");
  const [places, setPlaces] = useState<Place[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteArgs, setQuoteArgs] = useState<{ pickup: Point; dropoff: Point; reference: string; category: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { detail } = useActiveRideSafe(me.activeRide?.id);

  useEffect(() => {
    api.get<Place[]>("/api/places").then(setPlaces).catch(() => {});
  }, []);

  // corrida ativa aparece sozinha na aba Corrida
  useEffect(() => {
    if (me.activeRide && tab === "inicio" && view === "home") {
      // apenas sinaliza; usuário toca no banner
    }
  }, [me.activeRide, tab, view]);

  async function makeQuote(pickup: Point, dropoff: Point, reference: string, category: string) {
    setError(null);
    try {
      const q = await api.post<Quote>("/api/quotes", { pickup, dropoff, category });
      setQuote(q);
      setQuoteArgs({ pickup, dropoff, reference, category });
      setView("quote");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function confirmRide(method: "pix" | "card" | "cash") {
    if (!quote || !quoteArgs) return;
    setError(null);
    try {
      saveRecent(quoteArgs.dropoff);
      await api.post("/api/rides", {
        quoteId: quote.id,
        paymentMethod: method,
        reference: quoteArgs.reference || undefined,
      });
      setView("home");
      setQuote(null);
      setTab("corrida");
      refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const homeContent = useMemo(() => {
    if (view === "search")
      return <SearchView places={places} onQuote={makeQuote} onCancel={() => setView("home")} />;
    if (view === "quote" && quote)
      return <QuoteView quote={quote} onConfirm={confirmRide} onBack={() => setView("search")} />;
    return (
      <div style={{ position: "relative", flex: 1, display: "flex", flexDirection: "column" }}>
        <MapView demand regions={[]} label="Mapa — São Paulo" />
        <div className="sheet">
          <button
            className="btn btn-primary btn-block"
            style={{ justifyContent: "flex-start", fontSize: 16 }}
            onClick={() => setView("search")}
          >
            <IconSearch size={20} /> Pra onde vamos?
          </button>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <button className="chip" onClick={() => setView("search")}>
              <IconHome size={14} /> Casa
            </button>
            <button className="chip" onClick={() => setView("search")}>
              <IconWork size={14} /> Trabalho
            </button>
            {loadRecent().map((r) => (
              <button key={r.label} className="chip" onClick={() => setView("search")}>
                <IconClock size={14} /> {r.label}
              </button>
            ))}
          </div>
          {me.activeRide && (
            <button className="btn btn-ghost btn-block" onClick={() => setTab("corrida")}>
              <span className="pulse-dot" /> Corrida em andamento — ver detalhes
            </button>
          )}
          {error && <p className="small" style={{ color: "#c0234a", fontWeight: 600 }}>{error}</p>}
        </div>
      </div>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, quote, places, me.activeRide, error]);

  const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: "inicio", label: "Início", icon: <IconHome size={20} /> },
    { id: "corrida", label: "Corrida", icon: <IconCar size={20} /> },
    { id: "historico", label: "Histórico", icon: <IconClock size={20} /> },
    { id: "ajuda", label: "Ajuda", icon: <IconLifebuoy size={20} /> },
    { id: "perfil", label: "Perfil", icon: <IconUser size={20} /> },
  ];

  return (
    <>
      <div className="content" style={{ display: tab === "inicio" ? "flex" : "none", flexDirection: "column", flex: 1 }}>
        {homeContent}
      </div>
      {tab === "corrida" && (
        <div className="content" style={{ display: "flex", flexDirection: "column" }}>
          {detail ? (
            <RideView detail={detail} me={me} refresh={refresh} />
          ) : (
            <div style={{ padding: 24 }} className="center col">
              <IconCar size={40} />
              <p className="muted">Nenhuma corrida ativa. Peça uma no Início.</p>
              <button className="btn btn-primary" onClick={() => setTab("inicio")}>Pedir corrida</button>
            </div>
          )}
        </div>
      )}
      {tab === "historico" && <HistoryView />}
      {tab === "ajuda" && <HelpView me={me} />}
      {tab === "perfil" && <ProfileView me={me} refresh={refresh} />}

      <nav className="bottom-nav" aria-label="Navegação principal">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)} aria-current={tab === t.id}>
            {t.icon}
            {t.label}
            {t.id === "corrida" && me.activeRide && <span className="pulse-dot" style={{ width: 7, height: 7 }} />}
          </button>
        ))}
      </nav>
    </>
  );
}

// wrapper local para não importar useActiveRide duplicado
import { useActiveRide } from "./useSession";
function useActiveRideSafe(id: number | null | undefined) {
  return useActiveRide(id);
}