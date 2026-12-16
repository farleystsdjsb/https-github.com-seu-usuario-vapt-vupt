# Manual — Como rodar o Vapt-Vupt 🚗💗

Guia passo a passo para quem vai rodar o app hoje. Tudo em Windows (cmd ou PowerShell).

---

## 1. Instalar o Node.js (uma única vez)

1. Baixe em **https://nodejs.org** (versão LTS, a mais nova).
2. Instale com as opções padrão (Next, Next, Install).
3. Abra o **cmd** e confira:

```
node --version
npm --version
```

Os dois devem mostrar números (ex.: `v24.21.0`). Se apareceram, está instalado. ✅

---

## 2. Abrir o projeto

```
cd C:\Users\DSK21\Drael\2026-12-15 15.32.52\vaptivupt
```

> Ajuste o caminho se o projeto estiver em outra pasta.

---

## 3. Instalar as dependências (uma única vez)

```
npm install
```

Aguarde terminar (sem erros vermelhos no final). ✅

---

## 4. Rodar — escolha UM dos modos

### Modo A — Desenvolvimento (recomendado para mexer no código)

```
npm run dev
```

- Abre em **http://localhost:5173**
- Alterou algum arquivo? A tela atualiza sozinha (hot reload).
- Para parar: `Ctrl+C` no cmd.

### Modo B — Produção local (versão final, tudo em uma porta)

```
npm run build
npm start
```

- Abre em **http://localhost:3000**
- Para parar: `Ctrl+C` no cmd.

> 💡 Se o navegador não abrir sozinho, digite o endereço na barra do navegador.

---

## 5. Entrar no app

Na tela de login:

1. Escolha o **perfil** (Passageiro, Motorista ou Admin).
2. Digite o **telefone** da tabela.
3. Digite o código **`123456`** (SMS simulado — serve para todos).

| Perfil | Telefone | Para que serve |
|---|---|---|
| Passageiro | `(11) 91111-0001` | Pedir corridas (Ana Souza) |
| Motorista | `(11) 92222-0002` | Aceitar corridas (Bruno Lima, aprovado) |
| Motorista | `(11) 92222-0003` | Testar documentos pendentes (Diego Rocha) |
| Admin | `(11) 93333-0003` | Painel administrativo (Carla Prudente) |

---

## 6. Fazer uma corrida completa (teste de aceitação)

Dica: abra **duas janelas do navegador** — uma logada como Ana, outra como Bruno. Ou use o botão **"Trocar perfil"** (círculo no canto inferior direito).

1. **Ana (passageiro):** tela inicial → toque no mapa para escolher embarque e destino → confira preço e categoria → **Confirmar pedido**.
2. **Bruno (motorista):** aba **Disponibilidade** → botão rosa **"Ficar online"** → aparece uma oferta com prazo → **Aceitar**.
3. **Ambos:** a tela do Bruno mostra a seta se aproximando do embarque (GPS simulado — anda sozinho a cada 3 segundos).
4. **Bruno:** ao chegar, toca **"Cheguei"**.
5. **Ana:** vê o **código de 4 dígitos** na tela (ex.: 4821) — é o "SMS".
6. **Bruno:** digita o código → viagem **inicia** automaticamente.
7. **Bruno:** toca **"Concluir"** quando terminar.
8. **Resultado:** recibo para os dois + ganho líquido no **extrato** do Bruno (aba Navegação → rodapé, ou Perfil → Finanças).
9. **Carla (admin):** aba **Corridas** mostra a mesma corrida; **Visão** mostra a receita.

---

## 7. Comandos úteis

| Comando | O que faz |
|---|---|
| `npm run dev` | Roda em desenvolvimento (porta 5173) |
| `npm run build` | Gera a versão final (pasta `dist/`) |
| `npm start` | Roda a versão final (porta 3000) |
| `npm test` | Roda os 11 testes (deve mostrar `pass 11`) |
| `npm run reset` | **Zera o cenário**: apaga corridas e repovoa os usuários demo |

> 💡 Use `npm run reset` quando quiser começar uma demonstração do zero.

---

## 8. Problemas comuns

| Problema | Solução |
|---|---|
| `node não é reconhecido` | Instalou o Node? Feche e abra o cmd de novo. |
| Porta 3000 ocupada | Feche outro `npm start` aberto, ou mude a porta em `server/index.ts`. |
| Tela em branco | Confira o endereço (5173 no dev, 3000 no start) e dê F5. |
| Banco "corrompido" ou dados estranhos | `npm run reset` |
| Esqueceu a senha/código | Não tem senha — o código é sempre `123456`. |

---

## 9. O que é simulado (modo Demonstração)

Tudo funciona **sem internet e sem chaves externas**:

- 🗺️ **Mapa** — desenho SVG estilizado (em produção: Mapbox/Google)
- 📍 **GPS** — o motorista anda ~24 km/h sozinho a cada 3 s (em produção: GPS do celular)
- 💬 **SMS** — código fixo `123456`, exibido na tela
- 💳 **Pagamentos** — Pix/cartão simulados por eventos; dinheiro registrado à parte
- 🧭 **Navegação** — abre o Google Maps no navegador externo

Nenhum dinheiro real é movimentado. A faixa **"Demonstração"** no topo do app mostra isso e tem o botão de reiniciar o cenário.

---

Pronto! Qualquer dúvida, o `README.md` tem a documentação técnica completa.

---

# Anexo — Documentação técnica (README)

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

O código de verificação (SMS simulado) é sempre **`123456`**.

| Perfil | Nome | Telefone | Observações |
|---|---|---|---|
| **Passageiro** | Ana Souza | `(11) 91111-0001` | Histórico e endereços salvos |
| **Motorista aprovado** | Bruno Lima | `(11) 92222-0002` | Fiat Argo Prata · VUP-1A23 · nota 4,9 |
| **Motorista pendente** | Diego Rocha | `(11) 92222-0003` | Documentos em análise — útil para testar o gate de aprovação |
| **Administrador** | Carla Prudente | `(11) 93333-0003` | Painel completo |

Na tela de login, escolha o perfil e digite o telefone. O botão **"Trocar perfil"** (flutuante, canto inferior direito) permite alternar sem perder a corrida em andamento — os dois perfis acompanham a mesma viagem em tempo real.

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

## Testes realizados (11/11 ✔)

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

`tsc --noEmit` sem erros · `vite build` OK (~224 kB JS / 14 kB CSS).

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
| Verificação de telefone | Código fixo `123456` | SMS do provedor |
| Navegação integrada | Abre navegador externo (Google Maps) | SDK de navegação |
| Documentos | Upload para `data/storage/` (privado) | Supabase Storage |

**Pendências antes da operação comercial:** chaves externas (mapa, pagamentos, SMS), homologação do provedor de pagamento em sandbox, validação em aparelho real (GPS em segundo plano e notificações push), revisão de privacidade/segurança e requisitos locais.

---

## Identidade visual

- **Vapt-Vupt** — dois Vs em movimento + marcador de mapa, rosa-choque dominante.
- Paleta: rosa-choque `#FF0080` · rosa intenso `#C00060` · rosa suave `#FFE5F2` · preto `#101014` · cinza `#F5F5F7` / `#484852`.
- Inter · cantos 16 px · espaçamento 8 px · áreas de toque ≥ 48 px · modo noturno · pt-BR, reais, km, hora local.