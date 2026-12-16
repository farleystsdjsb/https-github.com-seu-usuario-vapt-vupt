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