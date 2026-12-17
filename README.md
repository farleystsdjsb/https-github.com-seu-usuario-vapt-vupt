# Vapt-Vupt 🚗💗

Aplicativo brasileiro de **transporte por demanda** — passageiro, motorista e painel administrativo conectados, com corrida completa de ponta a ponta.

> **Modo Demonstração:** nenhum dinheiro real é movimentado. Mapa, GPS, SMS e pagamentos são simulados (indicação visível na interface).

---

## Como executar

### Requisitos
- Node.js ≥ 20 (testado com v24.21.0)
- npm

### Desenvolvimento (hot reload)
```bash
cd vaptivupt
npm install
npm run dev
```
- App: http://localhost:5173
- API: http://localhost:3000 (proxy automático do Vite)

### Produção local (build + servidor único)
```bash
cd vaptivupt
npm install
npm run build
npm start
```
- App completo em http://localhost:3000

### No ar (Render — plano free)
- **App:** https://https-github-com-seu-usuario-vapt-vupt.onrender.com
- Deploy automático a cada `git push` na branch `main` (Dockerfile incluso)
- Plano free: dorme após 15 min sem uso (~50 s para acordar)
- Os 4 APKs já apontam para essa URL — funcionam em qualquer rede

### Persistência: SQLite local ou Supabase (Postgres)
O servidor escolhe o banco assim que sobe:
- **Sem `DATABASE_URL`** → SQLite local (`data/vaptvupt.db`) + arquivos em disco. Ótimo para testar hoje.
- **Com `DATABASE_URL`** → Postgres do **Supabase** (free: 500 MB) e, com `SUPABASE_URL` + `SUPABASE_SERVICE_KEY`, arquivos privados (documentos e fotos) no **Supabase Storage** (free: 1 GB) em vez do disco local.

Variáveis de ambiente:

| Variável | Valor | Efeito |
|---|---|---|
| `DATABASE_URL` | connection string do Supabase (porta 6543) | usa Postgres; senão, cai para SQLite com aviso |
| `SUPABASE_URL` | URL do projeto Supabase | Storage de arquivos privados |
| `SUPABASE_SERVICE_KEY` | chave `service_role` | acesso ao bucket privado `documentos` |
| `SUPABASE_BUCKET` | `documentos` (padrão) | nome do bucket |
| `VV_DB` | `postgres` \| `sqlite` | força o modo (opcional) |
| `RESEND_API_KEY` | chave do [Resend](https://resend.com) | código de recuperação por e-mail de verdade |
| `RESEND_FROM` | remetente, ex. `Vapt-Vupt <contato@seudominio.com>` | opcional; padrão `onboarding@resend.dev` |
| `SMS_API_KEY` | chave do [CallMeBot](https://callmebot.com) | código de recuperação por WhatsApp |
| `SMS_PHONE` | número WhatsApp, ex. `5511944440004` | opcional; senão usa o telefone cadastrado do usuário |

No Render, adicione `DATABASE_URL`, `SUPABASE_URL` e `SUPABASE_SERVICE_KEY` no serviço (o `render.yaml` já reserva os campos). Sem elas, tudo continua funcionando em SQLite local.

Recuperação de senha: com `RESEND_API_KEY` o código sai por e-mail (Resend) e com `SMS_API_KEY` sai por WhatsApp (CallMeBot — cadastre o bot `+34 644 64 42 86` e mande “I allow callmebot to send me messages”). Sem as chaves, a tela continua mostrando o código como reserva.

No navegador, `GET /api/config` informa o modo ativo: `{ "db": "postgres|sqlite", "storage": "supabase|local" }`.

### Testes
```bash
npm test
```

### Reiniciar cenário de demonstração
```bash
npm run reset
```
Zera o banco e repovoa com os usuários demo, tarifas e configurações.

---

## Acessos de demonstração

Login normal: **usuário + senha**. A senha de todos os perfis de demonstração é **`123456`**.
O administrador também entra pelo **e-mail** (`carla@vaptvupt.com.br`).

| Perfil | Nome | Usuário | E-mail | Observações |
|---|---|---|---|---|
| **Passageiro** | Ana Souza | `ana` | `ana@vaptvupt.com.br` | Histórico e endereços salvos |
| **Motorista aprovado** | Bruno Lima | `bruno` | `bruno@vaptvupt.com.br` | Fiat Argo Prata · VUP-1A23 · nota 4,9 |
| **Motorista pendente** | Diego Rocha | `diego` | `diego@vaptvupt.com.br` | Documentos em análise — útil para testar o gate de aprovação |
| **Administrador** | Carla Prudente | `carla` | `carla@vaptvupt.com.br` | Painel completo |

Na tela de login, escolha o perfil pelos atalhos (preenchem usuário e senha) ou digite à mão. Em **Criar conta**, a conta de passageiro é criada na hora com usuário e senha. O botão **"Trocar perfil"** (flutuante, canto inferior direito) permite alternar sem perder a corrida em andamento — os dois perfis acompanham a mesma viagem em tempo real.

---

## Fluxo de aceitação (corrida completa)

1. **Passageiro** (Ana): pede corrida → escolhe embarque/destino no mapa → vê rota, preço e categoria → confirma.
2. **Motorista** (Bruno): fica online → recebe oferta com prazo visível → **Aceita**.
3. Ambos acompanham a **aproximação** (posição do motorista avança no mapa — GPS simulado a ~24 km/h).
4. Motorista toca **"Cheguei"** → passageiro vê o **código de 4 dígitos** (simula SMS).
5. Motorista digita o código → **validado no servidor** (máx. 3 tentativas).
6. Viagem **inicia** → rota em andamento → motorista **conclui**.
7. **Recibo detalhado** aparece para os dois lados; ganho líquido entra no **extrato** do motorista.
8. **Painel admin** reflete a mesma corrida (corridas, receita, pagamentos, auditoria).

---

## Testes realizados (12/12 ✔)

| Teste | Resultado |
|---|---|
| Tarifa: 5 km e 10 min cobram R$ 17,00 e rendem R$ 14,45 líquidos | ✔ |
| Tarifa: piso mínimo se aplica em corridas curtas | ✔ |
| Cotação salva valor e comissão no servidor | ✔ |
| Corrida de ponta a ponta: pedido → aceite → código → viagem → recibo → extrato → painel | ✔ |
| Aceites concorrentes: apenas um vence (transação) | ✔ |
| Ausência de motorista: busca expira e nova tentativa amplia o raio | ✔ |
| Cancelamento com taxa antes e depois do aceite | ✔ |
| Código incorreto esgota tentativas; reenvio restaura | ✔ |
| Reconexão: estado da corrida é restaurado em nova sessão | ✔ |
| Dinheiro: registro separado e repasse do motorista | ✔ |
| Compartilhamento: link temporário revogável e encerrado ao cancelar | ✔ |
| Cadastro cria passageiro, motorista com docs aprovados na demo e admin | ✔ |

`tsc --noEmit` sem erros · `vite build` OK (~224 kB JS / 14 kB CSS).

---

## APK Android

Três APKs prontos na pasta `vaptivupt/` (ícone e splash da marca):

| Arquivo | Abre direto como |
|---|---|
| `Vapt-Vupt-Passageiro.apk` | Ana Souza (passageira) |
| `Vapt-Vupt-Motorista.apk` | Bruno Lima (motorista aprovado) |
| `Vapt-Vupt-Admin.apk` | Carla Prudente (painel administrativo) |
| `Vapt-Vupt-Completo.apk` | Tela de login com todos os perfis |

**Requisitos:** o servidor precisa estar rodando no PC (`npm start`) e o celular na **mesma rede Wi-Fi**. O APK aponta para `http://192.168.0.111:3000` (IP da máquina). Se o IP mudar, recompile:

```
set VITE_API_BASE=http://SEU_IP:3000
set VITE_DEFAULT_ROLE=passenger   (ou driver / admin / vazio)
npm run build
npx cap sync android
cd android && gradlew.bat assembleDebug
```

> Emulador Android Studio: use `VITE_API_BASE=http://10.0.2.0:3000`.
> Instale no celular: copie o APK, abra e permita "fontes desconhecidas".
> Para regerar os 4 APKs de uma vez: `scripts\build-apks.bat`.

**Criar conta:** na tela de login há as abas **Entrar** e **Criar conta** — preencha nome, usuário, senha e telefone (opcional); a conta de passageiro é criada na hora.

---

## Estrutura

```
vaptivupt/
├── server/
│   ├── index.ts        # Express + SSE + serve dist/
│   ├── api.ts          # Rotas REST (auth, rides, driver, admin, tickets…)
│   ├── domain.ts       # Regras: tarifa, ofertas, estados, pagamentos
│   └── db.ts           # node:sqlite (DatabaseSync) + migrações + seed
├── web/
│   ├── main.tsx        # Entry React
│   ├── App.tsx         # Shell: login, troca de perfil, tema, demo-banner
│   ├── passenger.tsx   # Telas do passageiro
│   ├── driver.tsx      # 3 telas do motorista (disponibilidade, navegação, perfil)
│   ├── admin.tsx       # Painel administrativo (9 abas)
│   ├── api.ts          # Cliente HTTP + tipos
│   ├── ui.tsx          # Logo, ícones, mapa SVG, componentes
│   ├── useSession.ts   # Sessão + SSE + rideBus (sincronização)
│   └── styles.css      # Design system (rosa-choque #FF0080, modo noturno)
├── shared/types.ts     # Tipos compartilhados
├── tests/              # node:test — 11 testes de domínio
└── data/               # Banco SQLite + storage privado (documentos)
```

**Stack:** Vite + React 18 + TypeScript (SPA responsiva instalável) · Express · `node:sqlite` · SSE para tempo real · tsx · node:test.

**Banco:** 18 tabelas com migrações versionadas — users, sessions, vehicles, documents, positions, tariffs, settings, quotes, rides, offers, trip_events, messages, payments (evento único), payouts, ratings, tickets, audit, shares.

---

## Recursos simulados (modo Demonstração)

| Recurso | Simulação | Em produção |
|---|---|---|
| Mapa | SVG estilizado com regiões de demanda | Mapbox/Google Maps |
| GPS do motorista | Avança ~24 km/h a cada 3 s no servidor | Geolocalização do aparelho |
| Código de embarque | Exibido na tela ("o código chega por SMS") | SMS/WhatsApp |
| Pagamentos | Eventos de pagamento via API | Pix, cartão tokenizado, dinheiro |
| Verificação de acesso | Login usuário + senha (demo: senha `123456`) | SMS do provedor + senha real |
| Navegação integrada | Abre navegador externo (Google Maps) | SDK de navegação |
| Documentos | Upload para `data/storage/` (privado) | Supabase Storage |

**Pendências antes da operação comercial:** chaves externas (mapa, pagamentos, SMS), homologação do provedor de pagamento em sandbox, validação em aparelho real (GPS em segundo plano e notificações push), revisão de privacidade/segurança e requisitos locais.

---

## Identidade visual

- **Vapt-Vupt** — dois Vs em movimento + marcador de mapa, rosa-choque dominante.
- Paleta: rosa-choque `#FF0080` · rosa intenso `#C00060` · rosa suave `#FFE5F2` · preto `#101014` · cinza `#F5F5F7` / `#484852`.
- Inter · cantos 16 px · espaçamento 8 px · áreas de toque ≥ 48 px · modo noturno · pt-BR, reais, km, hora local.