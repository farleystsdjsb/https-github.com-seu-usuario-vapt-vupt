// Painel administrativo do Vapt-Vupt: visão geral, corridas, documentos,
// usuários, tarifas, pagamentos, repasses, chamados e auditoria.
import { useEffect, useState } from "react";
import {
  api, fmtBRL, fmtDate,
  STATUS_LABEL, PAYMENT_LABEL, PAYMENT_STATUS_LABEL,
  type MeResponse, type RideDetail,
} from "./api";
import type {
  Ride, DriverDocument, User, Tariff, Payment, Payout, Ticket, AuditEntry, DocumentKind,
} from "@shared/types";
import { Wordmark, Avatar, IconRefresh, IconCheck, IconX } from "./ui";

type Tab =
  | "visao" | "corridas" | "documentos" | "usuarios" | "tarifas"
  | "pagamentos" | "repasses" | "chamados" | "auditoria" | "conta";

const TABS: { id: Tab; label: string }[] = [
  { id: "visao", label: "Visão" },
  { id: "corridas", label: "Corridas" },
  { id: "documentos", label: "Documentos" },
  { id: "usuarios", label: "Usuários" },
  { id: "tarifas", label: "Tarifas" },
  { id: "pagamentos", label: "Pagamentos" },
  { id: "repasses", label: "Repasses" },
  { id: "chamados", label: "Chamados" },
  { id: "auditoria", label: "Auditoria" },
  { id: "conta", label: "Conta" },
];

const DOC_LABEL: Record<DocumentKind, string> = {
  cnh: "CNH",
  crlv: "CRLV do veículo",
  selfie: "Selfie (verificação facial)",
  vehicle_doc: "Documento do veículo",
};

const ROLE_LABEL: Record<string, string> = {
  passenger: "Passageiro",
  driver: "Motorista",
  admin: "Admin",
};

const TICKET_LABEL: Record<string, string> = {
  help: "Ajuda",
  lost_item: "Objeto perdido",
  dispute: "Contestação",
  incident: "Incidente",
};

// ---------------------------------------------------------------- shell

export function AdminApp({ me, refresh }: { me: MeResponse; refresh: () => void }) {
  const [tab, setTab] = useState<Tab>("visao");
  const [nonce, setNonce] = useState(0);
  const reload = () => {
    refresh();
    setNonce((n) => n + 1);
  };

  return (
    <>
      <div className="topbar">
        <Wordmark />
        <div className="spacer" />
        <button className="btn-icon" title="Atualizar" onClick={reload}>
          <IconRefresh />
        </button>
      </div>
      <div className="tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={"tab" + (tab === t.id ? " tab-active" : "")}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="content" key={tab + ":" + nonce}>
        {tab === "visao" && <Overview />}
        {tab === "corridas" && <RidesTab />}
        {tab === "documentos" && <DocumentsTab />}
        {tab === "usuarios" && <UsersTab />}
        {tab === "tarifas" && <TariffsTab />}
        {tab === "pagamentos" && <PaymentsTab />}
        {tab === "repasses" && <PayoutsTab />}
        {tab === "chamados" && <TicketsTab />}
        {tab === "auditoria" && <AuditTab />}
        {tab === "conta" && <AccountTab me={me} refresh={refresh} />}
      </div>
      <div className="foot-note">
        Administrador: {me.user.name} · Demonstração — nenhum dinheiro real é movimentado.
      </div>
    </>
  );
}

/** Bloco de conteúdo com carregamento/erro padronizados. */
function Section<T>({ load, children }: { load: () => Promise<T>; children: (data: T) => React.ReactNode }) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    load()
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e?.message ?? String(e)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (error) return <div className="notice notice-error">{error}</div>;
  if (data === null) return <div className="notice">Carregando…</div>;
  return <>{children(data)}</>;
}

// ---------------------------------------------------------------- visão geral

interface Overview {
  users: number;
  drivers: number;
  driversOnline: number;
  ridesActive: number;
  ridesCompleted: number;
  ridesCancelled: number;
  revenueDay: number;
  revenueTotal: number;
  netTotal: number;
  docsPending: number;
  ticketsOpen: number;
  paymentsPending: number;
  payoutsTotal: number;
}

function Overview() {
  return (
    <Section load={() => api.get<Overview>("/api/admin/overview")}>
      {(o) => (
        <>
          <div className="stat-grid">
            <div className="stat-card"><b>{o.users}</b><span>Passageiros</span></div>
            <div className="stat-card"><b>{o.drivers}</b><span>Motoristas</span></div>
            <div className="stat-card"><b>{o.driversOnline}</b><span>Motoristas online</span></div>
            <div className="stat-card"><b>{o.ridesActive}</b><span>Corridas ativas</span></div>
            <div className="stat-card"><b>{o.ridesCompleted}</b><span>Concluídas</span></div>
            <div className="stat-card"><b>{o.ridesCancelled}</b><span>Canceladas</span></div>
            <div className="stat-card"><b>{fmtBRL(o.revenueDay)}</b><span>Receita hoje (bruta)</span></div>
            <div className="stat-card"><b>{fmtBRL(o.revenueTotal)}</b><span>Receita total (bruta)</span></div>
            <div className="stat-card"><b>{fmtBRL(o.netTotal)}</b><span>Líquido da plataforma</span></div>
            <div className="stat-card"><b>{o.docsPending}</b><span>Documentos pendentes</span></div>
            <div className="stat-card"><b>{o.ticketsOpen}</b><span>Chamados abertos</span></div>
            <div className="stat-card"><b>{o.paymentsPending}</b><span>Pagamentos pendentes</span></div>
            <div className="stat-card"><b>{fmtBRL(o.payoutsTotal)}</b><span>Total repassado</span></div>
          </div>
          <p className="muted-note">
            Corridas, cancelamentos e receita por período refletem a mesma base do app —
            a corrida de demonstração aparece aqui em tempo real.
          </p>
        </>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------- corridas

type AdminRide = Ride & { detail: RideDetail };

function RidesTab() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <Section load={() => api.get<AdminRide[]>("/api/admin/rides")}>
      {(rows) =>
        rows.length === 0 ? (
          <div className="notice">Nenhuma corrida registrada ainda.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Trajeto</th>
                <th>Status</th>
                <th>Passageiro</th>
                <th>Motorista</th>
                <th>Tarifa</th>
                <th>Criada</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <RideRow
                  key={r.id}
                  r={r}
                  open={open === r.id}
                  onToggle={() => setOpen(open === r.id ? null : r.id)}
                />
              ))}
            </tbody>
          </table>
        )
      }
    </Section>
  );
}

function RideRow({ r, open, onToggle }: { r: AdminRide; open: boolean; onToggle: () => void }) {
  return (
    <>
      <tr onClick={onToggle} style={{ cursor: "pointer" }}>
        <td>{r.id}</td>
        <td>
          {r.pickup_label} → {r.dropoff_label}
          <div className="muted-note">{r.distance_km.toFixed(1)} km · ~{r.duration_min} min · {r.category}</div>
        </td>
        <td>{STATUS_LABEL[r.status] ?? r.status}</td>
        <td>{r.detail.passenger?.name ?? "—"}</td>
        <td>{r.detail.driver?.name ?? "—"}</td>
        <td>{fmtBRL(r.fare)}</td>
        <td>{fmtDate(r.created_at)}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7} style={{ background: "var(--bg-soft, #fafafa)" }}>
            <div className="row" style={{ flexWrap: "wrap", gap: 16 }}>
              <span><b>Pagamento:</b> {PAYMENT_LABEL[r.payment_method]} —{" "}
                {r.detail.payment ? PAYMENT_STATUS_LABEL[r.detail.payment.status] : "sem registro"}</span>
              <span><b>Comissão:</b> {fmtBRL(r.commission)} · <b>Líquido motorista:</b> {fmtBRL(r.net)}</span>
              {r.code && <span><b>Código:</b> {r.code} ({r.code_attempts} tentativas)</span>}
              {r.cancel_reason && <span><b>Motivo cancelamento:</b> {r.cancel_reason}</span>}
              <span><b>Eventos:</b> {r.detail.events.length} · <b>Mensagens:</b> {r.detail.messages.length}</span>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// ---------------------------------------------------------------- documentos

function DocumentsTab() {
  const [nonce, setNonce] = useState(0);
  const bump = () => setNonce((n) => n + 1);
  return (
    <Section key={nonce} load={() => api.get<(DriverDocument & { user_name: string })[]>("/api/admin/documents")}>
      {(docs) =>
        docs.length === 0 ? (
          <div className="notice">Nenhum documento enviado.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Motorista</th>
                <th>Tipo</th>
                <th>Status</th>
                <th>Motivo</th>
                <th>Enviado</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id}>
                  <td>{d.id}</td>
                  <td>{d.user_name}</td>
                  <td>{DOC_LABEL[d.kind]}</td>
                  <td>
                    <span className={"badge badge-" + d.status}>
                      {d.status === "pending" ? "Pendente" : d.status === "approved" ? "Aprovado" : "Recusado"}
                    </span>
                  </td>
                  <td>{d.reason ?? "—"}</td>
                  <td>{fmtDate(d.created_at)}</td>
                  <td>
                    <div className="row">
                      <button
                        className="btn btn-ghost"
                        onClick={async () => {
                          await api.post(`/api/admin/documents/${d.id}/review`, { status: "approved" });
                          bump();
                        }}
                      >
                        <IconCheck size={16} /> Aprovar
                      </button>
                      <button
                        className="btn btn-ghost"
                        onClick={async () => {
                          const reason = window.prompt("Motivo da recusa:") ?? "";
                          await api.post(`/api/admin/documents/${d.id}/review`, { status: "rejected", reason });
                          bump();
                        }}
                      >
                        <IconX size={16} /> Recusar
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      }
    </Section>
  );
}

// ---------------------------------------------------------------- usuários

function UsersTab() {
  const [nonce, setNonce] = useState(0);
  const bump = () => setNonce((n) => n + 1);
  return (
    <Section key={nonce} load={() => api.get<(User & { blocked?: number })[]>("/api/admin/users")}>
      {(users) => (
        <table className="table">
          <thead>
            <tr>
              <th>#</th>
              <th>Nome</th>
              <th>Telefone</th>
              <th>Função</th>
              <th>Nota</th>
              <th>Viagens</th>
              <th>Online</th>
              <th>Bloqueado</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.id}</td>
                <td>
                  <div className="row">
                    <Avatar name={u.name} photo={u.photo} size={28} /> {u.name}
                  </div>
                </td>
                <td>{u.phone}</td>
                <td>{ROLE_LABEL[u.role] ?? u.role}</td>
                <td>{u.rating.toFixed(2)} ({u.rating_count})</td>
                <td>{u.rides_count}</td>
                <td>{u.role === "driver" ? (u.online ? "Sim" : "Não") : "—"}</td>
                <td>{u.blocked ? "Sim" : "Não"}</td>
                <td>
                  <button
                    className="btn btn-ghost"
                    onClick={async () => {
                      await api.post(`/api/admin/users/${u.id}/block`);
                      bump();
                    }}
                  >
                    {u.blocked ? "Desbloquear" : "Bloquear"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------- tarifas

function TariffsTab() {
  const [nonce, setNonce] = useState(0);
  return (
    <Section key={nonce} load={() => api.get<Tariff[]>("/api/admin/tariffs")}>
      {(rows) => (
        <>
          <p className="muted-note">
            Preço = máx(mínimo; bandeirada + km × R$/km + min × R$/min). Comissão em fração (0,15 = 15%).
          </p>
          {rows.map((t) => (
            <TariffRow key={t.id} t={t} onSaved={() => setNonce((n) => n + 1)} />
          ))}
        </>
      )}
    </Section>
  );
}

function TariffRow({ t, onSaved }: { t: Tariff; onSaved: () => void }) {
  const [draft, setDraft] = useState({
    flag: String(t.flag),
    per_km: String(t.per_km),
    per_min: String(t.per_min),
    minimum: String(t.minimum),
    commission: String(t.commission),
  });
  const [saved, setSaved] = useState(false);
  const set = (k: keyof typeof draft) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setDraft((d) => ({ ...d, [k]: e.target.value }));
    setSaved(false);
  };
  const fields: { k: keyof typeof draft; label: string }[] = [
    { k: "flag", label: "Bandeirada (R$)" },
    { k: "per_km", label: "R$/km" },
    { k: "per_min", label: "R$/min" },
    { k: "minimum", label: "Mínimo (R$)" },
    { k: "commission", label: "Comissão (fração)" },
  ];
  return (
    <div className="card" style={{ marginBottom: 8 }}>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
        <b>{t.city} · {t.category}</b>
        <button
          className="btn btn-primary"
          onClick={async () => {
            await api.put(`/api/admin/tariffs/${t.id}`, {
              flag: Number(draft.flag),
              per_km: Number(draft.per_km),
              per_min: Number(draft.per_min),
              minimum: Number(draft.minimum),
              commission: Number(draft.commission),
            });
            setSaved(true);
            onSaved();
          }}
        >
          Salvar
        </button>
      </div>
      <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
        {fields.map((f) => (
          <div className="input-group" key={f.k} style={{ width: 130 }}>
            <label>{f.label}</label>
            <input className="input" inputMode="decimal" value={draft[f.k]} onChange={set(f.k)} />
          </div>
        ))}
      </div>
      {saved && <div className="muted-note" style={{ marginTop: 8 }}>Tarifa salva (registrada na auditoria).</div>}
    </div>
  );
}

// ---------------------------------------------------------------- pagamentos

function PaymentsTab() {
  return (
    <Section load={() => api.get<(Payment & { pickup_label: string; dropoff_label: string; passenger: string })[]>("/api/admin/payments")}>
      {(rows) =>
        rows.length === 0 ? (
          <div className="notice">Nenhum pagamento registrado.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Corrida</th>
                <th>Passageiro</th>
                <th>Trajeto</th>
                <th>Método</th>
                <th>Valor</th>
                <th>Status</th>
                <th>Evento</th>
                <th>Pago em</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td>{p.id}</td>
                  <td>{p.ride_id}</td>
                  <td>{p.passenger}</td>
                  <td>{p.pickup_label} → {p.dropoff_label}</td>
                  <td>{PAYMENT_LABEL[p.method]}</td>
                  <td>{fmtBRL(p.amount)}</td>
                  <td>
                    <span className={"badge badge-" + (p.status === "paid" || p.status === "received_cash" ? "approved" : p.status === "failed" || p.status === "refunded" ? "rejected" : "pending")}>
                      {PAYMENT_STATUS_LABEL[p.status]}
                    </span>
                  </td>
                  <td>{p.provider_event_id ?? "—"}</td>
                  <td>{p.paid_at ? fmtDate(p.paid_at) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      }
    </Section>
  );
}

// ---------------------------------------------------------------- repasses

function PayoutsTab() {
  const [nonce, setNonce] = useState(0);
  const bump = () => setNonce((n) => n + 1);
  return (
    <Section key={nonce} load={() => api.get<Payout[]>("/api/admin/payouts")}>
      {(payouts) => (
        <>
          <NewPayout onDone={bump} />
          {payouts.length === 0 ? (
            <div className="notice">Nenhum repasse registrado.</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Motorista</th>
                  <th>Valor</th>
                  <th>Período</th>
                  <th>Criado</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((p) => (
                  <PayoutRow key={p.id} p={p as Payout & { driver: string }} />
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </Section>
  );
}

function PayoutRow({ p }: { p: Payout & { driver: string } }) {
  return (
    <tr>
      <td>{p.id}</td>
      <td>{p.driver}</td>
      <td>{fmtBRL(p.amount)}</td>
      <td>{fmtDate(p.period_start)} — {fmtDate(p.period_end)}</td>
      <td>{fmtDate(p.created_at)}</td>
    </tr>
  );
}

function NewPayout({ onDone }: { onDone: () => void }) {
  const [drivers, setDrivers] = useState<(User & { blocked?: number })[]>([]);
  const [driverId, setDriverId] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    api.get<(User & { blocked?: number })[]>("/api/admin/users")
      .then((users) => setDrivers(users.filter((u) => u.role === "driver")))
      .catch(() => undefined);
  }, []);
  return (
    <div className="card" style={{ marginBottom: 8 }}>
      <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
        <div className="input-group" style={{ minWidth: 220 }}>
          <label>Novo repasse para</label>
          <select className="input" value={driverId} onChange={(e) => setDriverId(e.target.value)}>
            <option value="">Selecione o motorista…</option>
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
        <button
          className="btn btn-primary"
          disabled={!driverId}
          onClick={async () => {
            try {
              const r = await api.post<{ payout: Payout }>("/api/admin/payouts", { driverId: Number(driverId) });
              setMsg(`Repasse #${r.payout.id} criado: ${fmtBRL(r.payout.amount)}.`);
              onDone();
            } catch (e) {
              setMsg((e as { message?: string }).message ?? "Erro ao criar repasse.");
            }
          }}
        >
          Gerar repasse
        </button>
      </div>
      {msg && <div className="muted-note" style={{ marginTop: 8 }}>{msg}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- chamados

function TicketsTab() {
  return (
    <Section load={() => api.get<Ticket[]>("/api/tickets")}>
      {(rows) =>
        rows.length === 0 ? (
          <div className="notice">Nenhum chamado aberto.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Tipo</th>
                <th>Assunto</th>
                <th>Descrição</th>
                <th>Usuário</th>
                <th>Status</th>
                <th>Criado</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td>{t.id}</td>
                  <td>{TICKET_LABEL[t.kind] ?? t.kind}</td>
                  <td>{t.subject}</td>
                  <td style={{ maxWidth: 260 }}>{t.body}</td>
                  <td>#{t.user_id}</td>
                  <td>
                    <span className={"badge badge-" + (t.status === "open" ? "pending" : "approved")}>
                      {t.status === "open" ? "Aberto" : "Fechado"}
                    </span>
                  </td>
                  <td>{fmtDate(t.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      }
    </Section>
  );
}

// ---------------------------------------------------------------- auditoria

function AuditTab() {
  return (
    <Section load={() => api.get<(AuditEntry & { actor?: string | null })[]>("/api/admin/audit")}>
      {(rows) =>
        rows.length === 0 ? (
          <div className="notice">Nenhum evento de auditoria.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Quando</th>
                <th>Autor</th>
                <th>Ação</th>
                <th>Detalhes</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td>{a.id}</td>
                  <td>{fmtDate(a.at)}</td>
                  <td>{a.actor ?? "sistema"}</td>
                  <td>{a.action}</td>
                  <td style={{ maxWidth: 320, wordBreak: "break-word" }}>{a.data ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      }
    </Section>
  );
}

// ---------------------------------------------------------------- conta

/** Conta do administrador: trocar a própria senha, o e-mail e o telefone de recuperação. */
function AccountTab({ me, refresh }: { me: MeResponse; refresh: () => void }) {
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [conf, setConf] = useState("");
  const [passMsg, setPassMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyPass, setBusyPass] = useState(false);

  const [email, setEmail] = useState(me.user.email ?? "");
  const [emailMsg, setEmailMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyEmail, setBusyEmail] = useState(false);

  const [phone, setPhone] = useState(me.user.phone ?? "");
  const [phoneMsg, setPhoneMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyPhone, setBusyPhone] = useState(false);

  async function savePass(e: React.FormEvent) {
    e.preventDefault();
    if (next !== conf) {
      setPassMsg({ ok: false, text: "As senhas novas não coincidem." });
      return;
    }
    setBusyPass(true);
    setPassMsg(null);
    try {
      await api.post("/api/me/password", { current: cur, next });
      setPassMsg({ ok: true, text: "Senha trocada com sucesso." });
      setCur("");
      setNext("");
      setConf("");
    } catch (err) {
      setPassMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusyPass(false);
    }
  }

  async function saveEmail(e: React.FormEvent) {
    e.preventDefault();
    setBusyEmail(true);
    setEmailMsg(null);
    try {
      const r = await api.post<{ email: string }>("/api/me/email", { email });
      setEmailMsg({ ok: true, text: `E-mail alterado para ${r.email}.` });
      refresh();
    } catch (err) {
      setEmailMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusyEmail(false);
    }
  }

  async function savePhone(e: React.FormEvent) {
    e.preventDefault();
    setBusyPhone(true);
    setPhoneMsg(null);
    try {
      const r = await api.post<{ phone: string }>("/api/me/phone", { phone });
      setPhoneMsg({ ok: true, text: `Telefone alterado para ${r.phone}.` });
      refresh();
    } catch (err) {
      setPhoneMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusyPhone(false);
    }
  }

  return (
    <>
      <div className="card" style={{ marginBottom: 8 }}>
        <div className="muted-note" style={{ margin: 0 }}>
          {me.user.name} · usuário <strong>{me.user.username ?? "—"}</strong> · e-mail atual{" "}
          <strong>{me.user.email ?? "—"}</strong>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 8 }}>
        <form onSubmit={savePass}>
          <strong>Trocar senha</strong>
          <div className="input-group" style={{ marginTop: 8 }}>
            <label htmlFor="ad-cur">Senha atual</label>
            <input
              id="ad-cur"
              className="input"
              type="password"
              value={cur}
              onChange={(e) => setCur(e.target.value)}
              autoComplete="current-password"
            />
          </div>
          <div className="input-group">
            <label htmlFor="ad-next">Senha nova</label>
            <input
              id="ad-next"
              className="input"
              type="password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              autoComplete="new-password"
            />
          </div>
          <div className="input-group">
            <label htmlFor="ad-conf">Confirmar senha nova</label>
            <input
              id="ad-conf"
              className="input"
              type="password"
              value={conf}
              onChange={(e) => setConf(e.target.value)}
              autoComplete="new-password"
            />
          </div>
          {passMsg && (
            <div className="muted-note" style={{ color: passMsg.ok ? "#0a7d43" : "#c0234a", fontWeight: 600 }}>
              {passMsg.text}
            </div>
          )}
          <button className="btn btn-primary" disabled={busyPass || !cur || !next || !conf}>
            {busyPass ? "Salvando…" : "Salvar senha"}
          </button>
        </form>
        <div className="muted-note" style={{ marginTop: 8 }}>
          Esqueceu a senha? Na tela de login use “Esqueci a senha?” — o código de
          recuperação chega no seu e-mail e no seu WhatsApp.
        </div>
      </div>

      <div className="card">
        <form onSubmit={saveEmail}>
          <strong>Trocar e-mail</strong>
          <div className="muted-note" style={{ marginTop: 4 }}>
            A recuperação de senha envia o código para este e-mail e para o WhatsApp cadastrado.
          </div>
          <div className="input-group" style={{ marginTop: 8 }}>
            <label htmlFor="ad-email">E-mail</label>
            <input
              id="ad-email"
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          {emailMsg && (
            <div className="muted-note" style={{ color: emailMsg.ok ? "#0a7d43" : "#c0234a", fontWeight: 600 }}>
              {emailMsg.text}
            </div>
          )}
          <button
            className="btn btn-primary"
            disabled={busyEmail || !email.trim() || email.trim() === (me.user.email ?? "")}
          >
            {busyEmail ? "Salvando…" : "Salvar e-mail"}
          </button>
        </form>
      </div>

      <div className="card" style={{ marginTop: 8 }}>
        <form onSubmit={savePhone}>
          <strong>Trocar telefone</strong>
          <div className="muted-note" style={{ marginTop: 4 }}>
            É este telefone que fica armazenado e recebe o código de recuperação pelo WhatsApp.
          </div>
          <div className="input-group" style={{ marginTop: 8 }}>
            <label htmlFor="ad-phone">Telefone (com DDD)</label>
            <input
              id="ad-phone"
              className="input"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(11) 94444-0004"
            />
          </div>
          {phoneMsg && (
            <div className="muted-note" style={{ color: phoneMsg.ok ? "#0a7d43" : "#c0234a", fontWeight: 600 }}>
              {phoneMsg.text}
            </div>
          )}
          <button
            className="btn btn-primary"
            disabled={busyPhone || !phone.trim() || phone.trim() === (me.user.phone ?? "")}
          >
            {busyPhone ? "Salvando…" : "Salvar telefone"}
          </button>
        </form>
      </div>
    </>
  );
}