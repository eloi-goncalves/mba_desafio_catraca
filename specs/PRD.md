# PRD — Catraca

## Visão

A Catraca vende ingressos para eventos pequenos (shows em bar, workshops, meetups). O MVP permite que organizadores criem, publiquem, operem e cancelem os próprios eventos; que participantes comprem ingressos na vitrine; e que parceiros vendam pela API. O pagamento passa por um gateway simulado e assíncrono. As regras R01–R13 do brief precisam valer **quando as features se encontram**: por isso cada dependência entre features tem um critério cross-feature (XF) verificável.

## Papéis

| Papel | Quem é | O que faz |
| --- | --- | --- |
| Visitante | qualquer pessoa sem login | vê a vitrine de eventos publicados |
| Participante | pessoa que cria a própria conta (nome, e-mail e senha) | entra, sai, compra ingressos na vitrine e vê os próprios ingressos em "Meus ingressos" |
| Organizador | conta criada pela seed (não há cadastro de organizador no produto) | cria, edita, publica, cancela e opera os próprios eventos na área de organizador |
| Parceiro | sistema externo autenticado pelo cabeçalho `X-Api-Key` | lista eventos à venda, compra ingressos e consulta ingressos pela API de parceiros |

## Glossário de status

### Ingresso

| Rótulo (interface) | Valor (API) | Quando se aplica |
| --- | --- | --- |
| pendente | `pending` | compra criada, aguardando a resposta do gateway |
| confirmado | `confirmed` | o gateway aprovou |
| recusado | `declined` | o gateway recusou |
| cancelado | `cancelled` | estava pendente quando o evento foi cancelado |
| estornado | `refunded` | estava confirmado quando o evento foi cancelado |

Ter passado pelo check-in **não é um status**: é uma informação à parte, guardada na coluna `checked_in` e exposta na API como o campo booleano `checkedIn`.

### Evento

| Rótulo | Valor interno | Significado |
| --- | --- | --- |
| rascunho | `draft` | estado inicial; fora da vitrine e da API; não vende |
| publicado | `published` | aparece na vitrine e na API; vende enquanto houver vaga |
| cancelado | `cancelled` | irreversível; fora da vitrine e da API; não vende, não edita, não republica |

### Termos

- **Vagas ocupadas:** ingressos `pending` + `confirmed` do evento (R05).
- **Vagas disponíveis:** lotação − vagas ocupadas; em evento cancelado, 0 (R05).
- **Página de gestão:** `/organizador/eventos/:id`, a página própria de cada evento na área de organizador (R04).
- **Modo padrão:** o produto subido por `./scripts/up.sh` sem variáveis extras; o gateway simulado segue a lista de finais de cartão e de tempos.

## Features

| ID | Nome | Pasta | Wave | Regras principais |
| --- | --- | --- | --- | --- |
| F01 | Fundação e contas | `specs/features/F01-contas` | W0 | R13 (área de organizador), papéis |
| F02 | Eventos | `specs/features/F02-eventos` | W1 | R01, R02, R04, R13 |
| F03 | Gateway simulado | `specs/features/F03-gateway` | W1 | R08 (lado do gateway), cartão de 16 dígitos |
| F04 | Compra e vitrine | `specs/features/F04-compra` | W2 | R03, R05, R06, R07, R08, R09 |
| F05 | API de parceiros | `specs/features/F05-api-parceiros` | W3 | R02, R05, R06, R07, contrato fixo |
| F06 | Check-in | `specs/features/F06-checkin` | W4 | R10, R04 |
| F07 | Painel | `specs/features/F07-painel` | W4 | R12, R05, R03 |
| F08 | Cancelamento | `specs/features/F08-cancelamento` | W5 | R11 (+ R02, R05, R10, R12 integrados) |

Os nomes de tabelas, rotas e funções abaixo são a interface combinada entre as features; a spec de cada feature pode detalhá-los, mas não removê-los sem atualizar este PRD.

## F01 — Fundação e contas

**Objetivo:** dar ao projeto o harness (subir, derrubar, gates, seed) e as contas: cadastro, entrada e saída de participante, sessão e guardas de papel que protegem a área de organizador.

**Regras atendidas:** R13 (participante e visitante fora da área de organizador); papéis do brief; harness (um comando sobe, outro derruba, outro roda os gates; seed com dois organizadores e um participante; sem chave real).

**Provê:**
- Comandos `./scripts/up.sh`, `./scripts/down.sh` e `./scripts/gates.sh` (POSIX `sh`); `compose.yaml` com projeto `catraca`, porta `${CATRACA_PORT:-8080}` e banco sem porta publicada; projeto de gates separado.
- Servidor HTTP único em `http://localhost:${CATRACA_PORT:-8080}` (produto e API no mesmo endereço) e layout base das páginas.
- Mecanismo de migrações versionadas (rodam na subida) e a tabela `users` (`id`, `name`, `email` único, `password_hash`, `role` = `organizer` | `participant`).
- Seed idempotente: organizador A, organizador B e um participante, com credenciais de desenvolvimento documentadas no `README.md`.
- Rotas `GET/POST /cadastro`, `GET/POST /entrar`, `POST /sair`; sessão por cookie; `usuarioDaSessao(req)`.
- Guardas `exigeOrganizador` (área `/organizador/**`) e `exigeParticipante` (compra e "Meus ingressos").

**Consome:** nada (raiz do grafo).

**Critérios de aceite:**
- **CA-F01-01** — Em um clone limpo, `./scripts/up.sh` deixa o produto respondendo em `http://localhost:8080` com a seed carregada, sem nenhum outro passo (sem `.env`, sem instalar dependências no host) (harness).
- **CA-F01-02** — `./scripts/down.sh` encerra tudo o que a subida iniciou: a porta do produto não responde e `docker ps` não lista container do projeto; subir de novo funciona sem erro, inclusive na seed (harness).
- **CA-F01-03** — `./scripts/gates.sh` roda lint, checagem de tipos e testes automatizados e termina com código 0 (harness).
- **CA-F01-04** — A seed cria organizador A, organizador B e um participante; rodada de novo não falha nem duplica contas; as credenciais do `README.md` funcionam em `/entrar` (harness, papéis).
- **CA-F01-05** — Um visitante cria conta de participante com nome, e-mail e senha, entra e sai; e-mail já cadastrado e campos vazios são rejeitados; a senha é guardada só como hash; não existe cadastro de organizador pela interface (papéis).
- **CA-F01-06** — Em qualquer rota `/organizador/**`, visitante é levado a `/entrar` e participante recebe acesso negado, ambos sem nenhum dado de evento; organizador da seed acessa (R13).

## F02 — Eventos

**Objetivo:** permitir que o organizador crie, edite e publique os próprios eventos, cada um com a sua página de gestão, e mostrar na vitrine os eventos publicados.

**Regras atendidas:** R01, R02, R04, R13.

**Provê:**
- Tabela `events` (`id` string, `organizer_id`, `name`, `starts_at`, `venue`, `capacity` inteiro ≥ 1, `price_cents` > 0, `status` = `draft` | `published` | `cancelled`, `created_at`).
- Área de organizador: `GET /organizador/eventos` (lista só os eventos do organizador da sessão), `GET/POST /organizador/eventos/novo`, página de gestão `GET /organizador/eventos/:id` com edição (`POST /organizador/eventos/:id/editar`) e publicação (`POST /organizador/eventos/:id/publicar`).
- Parciais da página de gestão, inicialmente vazios: `_checkin` (preenchido pela F06) e `_painel` (preenchido pela F07), e o espaço da ação de cancelar (F08).
- Consulta por dono `eventoDoOrganizador(eventId, organizerId)` (devolve nada para evento de outro organizador) e `eventosPublicados()` (publicados e não cancelados).
- Edição em transação que trava a linha do evento (`SELECT … FOR UPDATE`), com ponto de validação em que a F04 acrescenta a checagem de lotação.
- Vitrine pública: `GET /` (lista de publicados) e `GET /eventos/:id` (detalhe de publicado; rascunho e cancelado respondem 404).

**Consome:** F01 — sessão, `exigeOrganizador`, tabela `users` (organizadores da seed), migrações e layout.

**Critérios de aceite:**
- **CA-F02-01** — O organizador cria um evento com nome, data e hora de início, local, lotação inteira ≥ 1 e preço em reais > 0; lotação 0, lotação não inteira, preço 0 ou campo faltando são rejeitados sem criar o evento (R01).
- **CA-F02-02** — Data de início no passado é rejeitada ao criar e ao editar (R01).
- **CA-F02-03** — Todo evento nasce rascunho e não aparece na vitrine; depois de publicado aparece na vitrine com nome, data, local e preço (R02).
- **CA-F02-04** — Cada evento tem página de gestão com URL própria (`/organizador/eventos/:id`) onde o organizador edita e publica, e que contém os espaços de check-in e painel (R04).
- **CA-F02-05** — Editar a lotação para um valor maior e o preço para outro valor positivo é aceito (R01, R03).
- **CA-F02-06** — A lista da área de organizador mostra só os eventos do organizador da sessão; abrir, editar ou publicar pela URL direta um evento de outro organizador responde 404 sem exibir nome, números ou ingressos e sem efeito (R13).

## F03 — Gateway simulado

**Objetivo:** simular o gateway de pagamento externo de forma assíncrona e durável, respondendo conforme o final do cartão, sem nenhuma chave real.

**Regras atendidas:** R08 (lado do gateway); R06 (a solicitação não bloqueia a compra); validação do cartão de 16 dígitos.

**Provê:**
- `validarCartao(numero)`: verdadeiro só para exatamente 16 dígitos.
- `solicitarPagamento(ticketId, cartao, tx)`: grava em `payment_requests` (`ticket_id`, final do cartão, resultado decidido pelo final, `respond_at` sorteado, `processed_at`) na transação de quem chama e retorna sem esperar a resposta. O número completo do cartão não é guardado.
- Tabela de respostas do modo padrão: final `0001` aprovado em 2–5 s; `0002` recusado em 2–5 s; `0003` aprovado em 30–40 s; `0004` recusado em 30–40 s; qualquer outro final recusado em 2–5 s (atrasos sorteados em 2,0–3,5 s e 30,0–37,0 s, dentro das faixas).
- Worker no processo do app que entrega as respostas vencidas (verificação a cada ≤ 250 ms), uma única vez por solicitação, inclusive depois de um reinício.
- Registro de callback `aoResponder((ticketId, resultado) => …)`, com `resultado` = `approved` | `declined`.
- Variável `GATEWAY_DELAY_SCALE` (ausente = `1`, modo padrão; só o projeto de gates a reduz).

**Consome:** F01 — banco, migrações, processo do app e harness (`up.sh` inicia o worker; `gates.sh` roda os testes).

**Critérios de aceite:**
- **CA-F03-01** — No modo padrão, final `0001` é aprovado e `0002` é recusado, cada um com resposta entre 2 e 5 segundos após a solicitação (R08).
- **CA-F03-02** — No modo padrão, final `0003` é aprovado e `0004` é recusado, cada um com resposta entre 30 e 40 segundos (R08).
- **CA-F03-03** — No modo padrão, qualquer outro final é recusado com resposta entre 2 e 5 segundos (R08).
- **CA-F03-04** — `validarCartao` rejeita número com menos ou mais de 16 dígitos ou com caracteres não numéricos, e nenhuma solicitação é gravada para cartão inválido (cartão de 16 dígitos).
- **CA-F03-05** — `solicitarPagamento` retorna sem esperar o atraso; a resposta chega depois pelo callback registrado, exatamente uma vez por solicitação, mesmo que o app reinicie no meio do atraso (R06, R08).
- **CA-F03-06** — O `compose.yaml` não define `GATEWAY_DELAY_SCALE` nem chave de pagamento; o produto subido no modo padrão processa pagamentos sem nenhuma chave (R08).

## F04 — Compra e vitrine

**Objetivo:** permitir que o participante compre um ingresso na vitrine e acompanhe os seus ingressos, garantindo a lotação sob concorrência e aplicando a resposta do gateway.

**Regras atendidas:** R02 (só publicado vende), R03, R05, R06, R07, R08, R09.

**Provê:**
- Tabela `tickets` (`id` string, `event_id`, `user_id` — nulo nas compras da API —, `buyer_email`, `code` único de 8 caracteres sem a letra `Z`, `status`, `price_cents` copiado do evento na compra, `checked_in` booleano, `created_at`).
- `reservarIngresso(eventId, comprador, cartao)`: numa transação curta, trava a linha do evento (`SELECT … FOR UPDATE`), confere que o evento está publicado, conta pendentes + confirmados, insere o ingresso `pending` e chama `solicitarPagamento`; erros `cartao_invalido` (antes de tocar o banco), `evento_indisponivel`, `esgotado`.
- `vagasDisponiveis(eventId)` (R05; 0 em evento cancelado) e `ocupadas(eventId)`.
- Aplicação da resposta do gateway (registrada em `aoResponder`): `UPDATE tickets SET status = … WHERE id = $1 AND status = 'pending'` — aprovado → `confirmed`, recusado → `declined`.
- Compra na vitrine: botão em `GET /eventos/:id` e `POST /eventos/:id/comprar` (com `exigeParticipante`); a mensagem "Ingressos esgotados" no lugar do botão quando não há vaga e como resposta a uma tentativa sem vaga.
- "Meus ingressos" em `GET /meus-ingressos`: evento, rótulo do status e código de cada ingresso do participante da sessão.
- Checagem de lotação (R03) no ponto de validação da edição da F02: lotação nova < ocupadas é rejeitada.
- Rótulos de status da interface (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`).

**Consome:**
- F01 — sessão, `exigeParticipante`, `users` (participante comprador).
- F02 — `events` (status, lotação, preço), vitrine e detalhe, ponto de validação da edição.
- F03 — `validarCartao`, `solicitarPagamento`, `aoResponder`.

**Critérios de aceite:**
- **CA-F04-01** — O participante logado compra um ingresso de evento publicado; a resposta vem sem esperar o gateway e o ingresso nasce `pendente` (R06).
- **CA-F04-02** — Com cartão final `0001`, o ingresso aparece `confirmado` em "Meus ingressos" em até 5 segundos após a compra (R08).
- **CA-F04-03** — Com cartão recusado, o ingresso fica `recusado` e a vaga volta a ficar disponível (R05, R08).
- **CA-F04-04** — Enquanto pendente, o ingresso ocupa vaga; vagas disponíveis = lotação − (pendentes + confirmados) (R05, R06).
- **CA-F04-05** — Sem vaga disponível, o detalhe do evento exibe "Ingressos esgotados" no lugar da compra, e uma tentativa de compra sem vaga responde "Ingressos esgotados" sem criar ingresso (R07).
- **CA-F04-06** — Sob concorrência, as vagas ocupadas nunca passam da lotação: teste de integração com 30 reservas simultâneas em evento de lotação 5 cria exatamente 5 ingressos, em pelo menos 5 rodadas com eventos novos, dentro de `./scripts/gates.sh` (R07).
- **CA-F04-07** — Cada ingresso tem código único; "Meus ingressos" mostra evento, status (rótulo) e código de cada ingresso do participante da sessão, e só os dele (R09).
- **CA-F04-08** — Editar a lotação para menos que as vagas ocupadas é rejeitado; para valor igual ou maior é aceito (R03, R05).
- **CA-F04-09** — O preço é copiado para o ingresso no momento da compra; mudar o preço do evento não altera ingressos já criados (R03).
- **CA-F04-10** — Evento em rascunho ou cancelado não aceita compra pela vitrine (R02).
- **CA-F04-11** — Cartão sem 16 dígitos é rejeitado antes de criar o ingresso (a contagem de ingressos não muda) (R06).
- **CA-F04-12** — A resposta do gateway só altera ingresso `pending`; ingresso em qualquer outro status não muda quando a resposta chega (R08, R11).
- **CA-F04-13** — Visitante que tenta comprar é levado a `/entrar` sem criar ingresso (R06).

## F05 — API de parceiros

**Objetivo:** expor a venda a parceiros pela API de contrato fixo, usando a mesma lotação, os mesmos ingressos e o mesmo gateway da vitrine.

**Regras atendidas:** R02, R05, R06, R07, R09; contrato fixo da API.

**Provê:**
- Autenticação por `X-Api-Key` com a chave de parceiro de desenvolvimento documentada no `README.md`, verificada **antes** de ler o corpo: sem cabeçalho ou com chave inválida → `401 {"error":"unauthorized"}`.
- `GET /api/partner/events` → `200` com lista de `{ "id", "name", "startsAt", "priceCents", "availableSeats" }`, só eventos publicados e não cancelados; `startsAt` em ISO 8601 com deslocamento; `availableSeats` = `vagasDisponiveis`.
- `POST /api/partner/events/{eventId}/purchases` com corpo `{ "buyerEmail", "cardNumber" }` → `202 { "ticketId", "code", "status": "pending" }`; erros nesta ordem: `422 {"error":"invalid_request"}` (corpo inválido: campo faltando, e-mail mal formado ou cartão sem 16 dígitos), `404 {"error":"event_not_available"}` (inexistente, rascunho ou cancelado), `409 {"error":"sold_out"}` (sem vaga).
- `GET /api/partner/tickets/{ticketId}` → `200 { "ticketId", "code", "eventId", "status", "checkedIn" }` para ingresso de qualquer canal; inexistente → `404 {"error":"ticket_not_found"}`.
- `scripts/burst.sh <eventId> [n]`: dispara `n` (padrão 30) compras simultâneas e imprime a contagem por status HTTP.

**Consome:**
- F02 — `eventosPublicados()` e os campos do evento (`name`, `starts_at`, `price_cents`, `status`).
- F04 — `reservarIngresso` (com `user_id` nulo e `buyer_email`), `vagasDisponiveis`, tabela `tickets`.

**Critérios de aceite:**
- **CA-F05-01** — Nas três rotas, sem o cabeçalho `X-Api-Key` ou com chave errada, a resposta é `401 {"error":"unauthorized"}`, mesmo com corpo inválido (contrato fixo).
- **CA-F05-02** — `GET /api/partner/events` responde `200` com os campos `id`, `name`, `startsAt`, `priceCents`, `availableSeats` (IDs como string), listando só publicados e não cancelados, com `availableSeats` igual às vagas disponíveis (R02, R05).
- **CA-F05-03** — `POST …/purchases` válido responde `202 {"ticketId","code","status":"pending"}` sem esperar o gateway; o ingresso ocupa vaga imediatamente (R05, R06).
- **CA-F05-04** — A ordem de erros é 422 → 404 → 409: corpo inválido em evento inexistente responde 422; corpo válido em evento inexistente, em rascunho ou cancelado responde 404 `event_not_available`; corpo válido em evento publicado sem vaga responde 409 `sold_out` (R02, R07).
- **CA-F05-05** — `GET /api/partner/tickets/{id}` devolve `ticketId`, `code`, `eventId`, `status` (valor da API) e `checkedIn` de ingressos vendidos pela API e pela vitrine; ID inexistente responde `404 {"error":"ticket_not_found"}` (R09).
- **CA-F05-06** — `./scripts/burst.sh` com 30 compras simultâneas num evento novo de lotação 5 imprime exatamente 5 respostas 202 e 25 respostas 409, sem nenhum outro código, em pelo menos duas rodadas com eventos novos (R07).
- **CA-F05-07** — Compras pela API não ficam vinculadas a conta de participante e não aparecem em "Meus ingressos" de ninguém (R06, R09).

## F06 — Check-in

**Objetivo:** permitir que o organizador faça o check-in de ingressos na página de gestão do evento, com a mensagem exata da regra R10.

**Regras atendidas:** R10, R04, R13.

**Provê:**
- `fazerCheckin(eventId, code)`, que devolve a primeira situação verdadeira, nesta ordem: código inexistente ou de outro evento → "Ingresso inválido para este evento"; evento cancelado → "Evento cancelado"; ingresso não confirmado → "Ingresso não confirmado"; ingresso já com check-in → "Ingresso já utilizado"; nenhuma das anteriores → "Entrada liberada" (marca `checked_in = true` com `UPDATE … WHERE checked_in = false`, sem mudar o `status`).
- Formulário de código no parcial `_checkin` da página de gestão e `POST /organizador/eventos/:id/checkin` (dono do evento apenas).

**Consome:**
- F02 — página de gestão e parcial `_checkin`, `eventoDoOrganizador` (posse), `status` do evento.
- F04 — tabela `tickets` (`code`, `status`, `checked_in`) e ingressos vendidos na vitrine.
- F05 — ingressos vendidos pela API (mesma tabela) e o campo `checkedIn` de `GET /api/partner/tickets/{id}`, que passa a refletir o check-in.

**Critérios de aceite:**
- **CA-F06-01** — Código inexistente ou de ingresso de outro evento resulta em "Ingresso inválido para este evento" (R10).
- **CA-F06-02** — Em evento cancelado, um código do próprio evento resulta em "Evento cancelado", ou essa mensagem aparece no lugar do campo de check-in (R10).
- **CA-F06-03** — Ingresso pendente, recusado, cancelado ou estornado do próprio evento resulta em "Ingresso não confirmado" (R10).
- **CA-F06-04** — Ingresso confirmado que já passou pelo check-in resulta em "Ingresso já utilizado" (R10).
- **CA-F06-05** — Ingresso confirmado sem check-in resulta em "Entrada liberada" e fica com check-in registrado, mantendo o status `confirmado` (R10).
- **CA-F06-06** — Quando mais de uma situação é verdadeira, vale a primeira da ordem de R10 (teste por combinação), e duas tentativas simultâneas com o mesmo código produzem uma única "Entrada liberada" (R10).
- **CA-F06-07** — O check-in só existe na página de gestão do dono do evento; outro organizador, participante e visitante não conseguem fazer check-in nem ver o resultado (R04, R13).

## F07 — Painel

**Objetivo:** mostrar, na página de gestão, os números do evento contando as vendas da vitrine e da API.

**Regras atendidas:** R12, R05, R03, R04, R13.

**Provê:**
- `painelDoEvento(eventId)` → `{ confirmados, pendentes, checkins, vagasDisponiveis, receitaCents, estornados }`, calculado a partir de `tickets` e `vagasDisponiveis`.
- Parcial `_painel` da página de gestão com os rótulos "Confirmados", "Pendentes", "Check-ins", "Vagas disponíveis", "Receita" (formato `R$ 350,00`) e "Estornados".

**Consome:**
- F02 — página de gestão e parcial `_painel`, `eventoDoOrganizador` (posse).
- F04 — tabela `tickets` (`status`, `price_cents`, `checked_in`) e `vagasDisponiveis`.
- F05 — ingressos vendidos pela API (mesma tabela) e `availableSeats`, que precisa coincidir com "Vagas disponíveis".

**Critérios de aceite:**
- **CA-F07-01** — "Confirmados" conta os ingressos confirmados, inclusive os que já passaram pelo check-in; "Pendentes" conta os pendentes (R12).
- **CA-F07-02** — "Check-ins" conta os ingressos confirmados que já passaram pelo check-in (R12).
- **CA-F07-03** — "Vagas disponíveis" segue R05: lotação − (pendentes + confirmados), e 0 em evento cancelado (R05, R12).
- **CA-F07-04** — "Receita" soma `price_cents` só dos ingressos confirmados, com o preço vigente no momento de cada compra; pendentes, recusados, cancelados e estornados não entram (R03, R12).
- **CA-F07-05** — "Estornados" conta os ingressos estornados (R12).
- **CA-F07-06** — O painel só aparece na página de gestão do dono do evento; outro organizador, participante e visitante não veem nenhum número (R04, R13).

## F08 — Cancelamento

**Objetivo:** permitir que o organizador cancele um evento publicado, de forma irreversível, levando o cancelamento a todas as features que o evento toca.

**Regras atendidas:** R11; integradas: R02, R05, R08, R10, R12, R13.

**Provê:**
- `cancelarEvento(eventId, organizerId)`: numa transação que trava a linha do evento, muda `status` para `cancelled`, `confirmed` → `refunded` e `pending` → `cancelled` em todos os ingressos do evento (dentro do limite de 10 segundos de R11, na própria requisição).
- Ação "Cancelar evento" na página de gestão (`POST /organizador/eventos/:id/cancelar`), só para evento publicado do dono.
- Bloqueio de edição e de publicação de evento cancelado: a página de gestão não oferece o formulário de edição nem a publicação, e o servidor rejeita `POST …/editar` e `POST …/publicar`.

**Consome:**
- F02 — `events.status`, página de gestão, edição e publicação, vitrine.
- F03 — respostas tardias do gateway, entregues por `aoResponder`.
- F04 — tabela `tickets`, aplicação condicional da resposta do gateway (`WHERE status = 'pending'`), trava por evento usada em `reservarIngresso`, "Meus ingressos".
- F05 — listagem, compra e consulta da API.
- F06 — `fazerCheckin` e a ordem de R10.
- F07 — `painelDoEvento`.

**Critérios de aceite:**
- **CA-F08-01** — O dono cancela um evento publicado pela página de gestão; o cancelamento é irreversível (não há ação nem rota que o desfaça) e evento em rascunho não oferece cancelamento (R11).
- **CA-F08-02** — Em até 10 segundos após o cancelamento, os ingressos confirmados ficam estornados e os pendentes ficam cancelados (R11).
- **CA-F08-03** — Uma resposta do gateway que chega depois do cancelamento não muda o status de nenhum ingresso do evento (R08, R11).
- **CA-F08-04** — Evento cancelado sai da vitrine e da listagem da API e não vende por nenhum canal (R02, R11).
- **CA-F08-05** — Evento cancelado não pode ser editado nem republicado: a página de gestão não oferece essas ações e o servidor as rejeita (R11).
- **CA-F08-06** — Uma compra concorrente com o cancelamento termina recusada ou é alcançada pelo cancelamento; nunca sobra ingresso pendente ou confirmado em evento cancelado (R07, R11).
- **CA-F08-07** — Outro organizador não consegue cancelar o evento, nem pela URL direta (R13).

## Grafo de dependências

Arestas no formato **consumidora ← provedora** (19 arestas):

| # | Aresta | O que passa pela aresta | XF |
| --- | --- | --- | --- |
| 1 | F02 ← F01 | sessão, `exigeOrganizador`, organizadores da seed, migrações | XF-01 |
| 2 | F03 ← F01 | banco, processo do app, harness (`up.sh` inicia o worker) | XF-02 |
| 3 | F04 ← F01 | sessão, `exigeParticipante`, participante cadastrado | XF-03 |
| 4 | F04 ← F02 | `events` (status, lotação, preço), vitrine, ponto de validação da edição | XF-04 |
| 5 | F04 ← F03 | `validarCartao`, `solicitarPagamento`, `aoResponder` | XF-05 |
| 6 | F05 ← F02 | `eventosPublicados()` e campos do evento | XF-06 |
| 7 | F05 ← F04 | `reservarIngresso`, `vagasDisponiveis`, `tickets` | XF-07 |
| 8 | F06 ← F02 | página de gestão, parcial `_checkin`, posse do evento | XF-08 |
| 9 | F06 ← F04 | `tickets` da vitrine (`code`, `status`, `checked_in`) | XF-09 |
| 10 | F06 ← F05 | ingressos vendidos pela API; `checkedIn` na consulta | XF-10 |
| 11 | F07 ← F02 | página de gestão, parcial `_painel`, posse do evento | XF-11 |
| 12 | F07 ← F04 | `tickets` da vitrine com `price_cents`; `vagasDisponiveis` | XF-12 |
| 13 | F07 ← F05 | vendas da API; `availableSeats` | XF-13 |
| 14 | F08 ← F02 | `events.status`, edição, publicação, vitrine | XF-14 |
| 15 | F08 ← F03 | respostas tardias do gateway | XF-15 |
| 16 | F08 ← F04 | `tickets`, aplicação condicional da resposta, "Meus ingressos" | XF-16 |
| 17 | F08 ← F05 | listagem, compra e consulta da API | XF-17 |
| 18 | F08 ← F06 | `fazerCheckin` e a ordem de R10 | XF-18 |
| 19 | F08 ← F07 | `painelDoEvento` | XF-19 |

```mermaid
graph LR
  F01[F01 Fundação e contas] --> F02[F02 Eventos]
  F01 --> F03[F03 Gateway simulado]
  F01 --> F04[F04 Compra e vitrine]
  F02 --> F04
  F03 --> F04
  F02 --> F05[F05 API de parceiros]
  F04 --> F05
  F02 --> F06[F06 Check-in]
  F04 --> F06
  F05 --> F06
  F02 --> F07[F07 Painel]
  F04 --> F07
  F05 --> F07
  F02 --> F08[F08 Cancelamento]
  F03 --> F08
  F04 --> F08
  F05 --> F08
  F06 --> F08
  F07 --> F08
```

No diagrama, a seta vai da provedora para a consumidora. O grafo é acíclico.

## Waves

| Wave | Features | Paralela? | Depende de (já mergeadas na `main`) |
| --- | --- | --- | --- |
| W0 | F01 | não | — |
| W1 | F02 ∥ F03 | **sim** | W0 |
| W2 | F04 | não | W0, W1 |
| W3 | F05 | não | W0–W2 |
| W4 | F06 ∥ F07 | **sim** | W0–W3 |
| W5 | F08 | não | W0–W4 |

- Features da mesma wave não dependem entre si: F02 e F03 consomem só F01; F06 e F07 consomem só F02, F04 e F05. Por isso podem ser implementadas ao mesmo tempo, cada uma na sua branch e no seu worktree, e integradas à `main` por PRs.
- Cada wave começa com todas as waves anteriores mergeadas na `main`: a branch de uma feature sai da `main` que já contém as suas provedoras.
- Pontos de conflito previstos nas waves paralelas: `specs/state.json` (manter as entradas das duas features), `AGENTS.md` e a página de gestão (F06 e F07 editam parciais separados, `_checkin` e `_painel`). Conflitos são resolvidos com merge da `main` na branch, nunca com rebase.

## Critérios cross-feature

Cada aresta do grafo tem pelo menos um critério cross-feature. O contrato que cobre o critério é o da feature **consumidora**, porque a provedora já está na `main` quando a consumidora é avaliada.

| XF | Aresta | Critério | Regras | Contrato que cobre |
| --- | --- | --- | --- | --- |
| XF-01 | F02 ← F01 | O organizador A da seed entra com as credenciais do `README.md` e cria um evento em `/organizador/eventos/novo`; o mesmo caminho, acessado por visitante, leva a `/entrar`, e acessado pelo participante da seed tem acesso negado, sem criar evento. | R13 | `specs/features/F02-eventos/contract.md` |
| XF-02 | F03 ← F01 | Depois de `./scripts/up.sh`, sem nenhuma variável extra, uma solicitação de pagamento com final `0001` é respondida aprovada entre 2 e 5 segundos pelo worker que a subida iniciou (modo padrão, sem chave real). | R08 | `specs/features/F03-gateway/contract.md` |
| XF-03 | F04 ← F01 | Um participante cadastrado pela interface (`/cadastro`) compra um ingresso na vitrine e o vê em "Meus ingressos"; o participante da seed não vê esse ingresso nos seus. | R06, R09 | `specs/features/F04-compra/contract.md` |
| XF-04 | F04 ← F02 | Evento publicado aceita compra na vitrine e rascunho não (404 no detalhe e na compra); editar a lotação para menos que as vagas ocupadas é rejeitado e para mais é aceito; depois de mudar o preço, só as compras seguintes usam o preço novo (`price_cents` dos ingressos anteriores inalterado). | R02, R03 | `specs/features/F04-compra/contract.md` |
| XF-05 | F04 ← F03 | Na vitrine, compra com final `0001` fica confirmada em "Meus ingressos" em até 5 segundos; compra com final `0002` fica recusada e a vaga volta a ficar disponível. | R05, R08 | `specs/features/F04-compra/contract.md` |
| XF-06 | F05 ← F02 | Evento em rascunho não aparece em `GET /api/partner/events`; depois de publicado aparece com `id`, `name`, `startsAt`, `priceCents` iguais aos cadastrados pelo organizador. | R02 | `specs/features/F05-api-parceiros/contract.md` |
| XF-07 | F05 ← F04 | Compras pela API ocupam a mesma lotação da vitrine: num evento de lotação 2 com uma compra pendente da vitrine, uma compra pela API zera `availableSeats` e a vitrine passa a exibir "Ingressos esgotados"; `./scripts/burst.sh` com 30 compras simultâneas em lotação 5 resulta em exatamente 5×202 e 25×409, em duas rodadas com eventos novos. | R05, R06, R07 | `specs/features/F05-api-parceiros/contract.md` |
| XF-08 | F06 ← F02 | O formulário de check-in aparece só na página de gestão (`/organizador/eventos/:id`) do dono; outro organizador, pela URL direta, não vê o formulário nem consegue enviar um código. | R04, R13 | `specs/features/F06-checkin/contract.md` |
| XF-09 | F06 ← F04 | Código de ingresso comprado na vitrine e confirmado resulta em "Entrada liberada" (e depois "Ingresso já utilizado"); código de ingresso ainda pendente resulta em "Ingresso não confirmado". | R09, R10 | `specs/features/F06-checkin/contract.md` |
| XF-10 | F06 ← F05 | Código de ingresso vendido pela API e confirmado faz check-in com "Entrada liberada" e `GET /api/partner/tickets/{id}` passa a mostrar `"checkedIn": true` com `status` ainda `confirmed`; código vendido pela API para outro evento resulta em "Ingresso inválido para este evento". | R10 | `specs/features/F06-checkin/contract.md` |
| XF-11 | F07 ← F02 | O painel aparece na página de gestão do dono; outro organizador, participante e visitante, pela URL direta, não veem nenhum número do evento. | R04, R12, R13 | `specs/features/F07-painel/contract.md` |
| XF-12 | F07 ← F04 | O painel conta pendentes e confirmados vindos da vitrine; com uma compra a R$ 100,00, mudança de preço para R$ 150,00 e outra compra confirmada, a receita é R$ 250,00 (preço de cada compra). | R03, R12 | `specs/features/F07-painel/contract.md` |
| XF-13 | F07 ← F05 | Vendas pela API entram em "Confirmados" e "Pendentes" do painel, e "Vagas disponíveis" do painel é igual ao `availableSeats` da API para o mesmo evento. | R05, R12 | `specs/features/F07-painel/contract.md` |
| XF-14 | F08 ← F02 | Evento cancelado sai da vitrine (lista e detalhe) e a página de gestão não permite editá-lo nem republicá-lo; `POST` de edição ou publicação é rejeitado sem efeito. | R02, R11 | `specs/features/F08-cancelamento/contract.md` |
| XF-15 | F08 ← F03 | Ingresso comprado com final `0003` e evento cancelado antes de 30 segundos: o ingresso fica `cancelled` e continua `cancelled` depois que a resposta tardia do gateway chega (verificado após 45 segundos da compra). | R08, R11 | `specs/features/F08-cancelamento/contract.md` |
| XF-16 | F08 ← F04 | Após o cancelamento, ingressos da vitrine confirmados ficam estornados e pendentes ficam cancelados em até 10 segundos; "Meus ingressos" mostra os rótulos `estornado` e `cancelado`; a vitrine não vende mais o evento. | R05, R11 | `specs/features/F08-cancelamento/contract.md` |
| XF-17 | F08 ← F05 | Após o cancelamento, o evento some de `GET /api/partner/events`; uma compra pela API responde `404 {"error":"event_not_available"}`; `GET /api/partner/tickets/{id}` mostra `refunded` para o antes confirmado e `cancelled` para o antes pendente. | R02, R11 | `specs/features/F08-cancelamento/contract.md` |
| XF-18 | F08 ← F06 | No check-in de evento cancelado, código de ingresso estornado do próprio evento resulta em "Evento cancelado" (antes de "Ingresso não confirmado"), ou a mensagem aparece no lugar do campo; código inexistente continua "Ingresso inválido para este evento" se o campo estiver disponível. | R10, R11 | `specs/features/F08-cancelamento/contract.md` |
| XF-19 | F08 ← F07 | O painel de evento cancelado mostra Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 0,00 e Estornados igual ao número de confirmados antes do cancelamento. | R05, R11, R12 | `specs/features/F08-cancelamento/contract.md` |

## Matriz de regras

| Regra | Critérios que a citam |
| --- | --- |
| R01 | CA-F02-01, CA-F02-02, CA-F02-05 |
| R02 | CA-F02-03, CA-F04-10, CA-F05-02, CA-F05-04, CA-F08-04, XF-04, XF-06, XF-14, XF-17 |
| R03 | CA-F02-05, CA-F04-08, CA-F04-09, CA-F07-04, XF-04, XF-12 |
| R04 | CA-F02-04, CA-F06-07, CA-F07-06, XF-08, XF-11 |
| R05 | CA-F04-03, CA-F04-04, CA-F04-08, CA-F05-02, CA-F05-03, CA-F07-03, XF-05, XF-07, XF-13, XF-16, XF-19 |
| R06 | CA-F03-05, CA-F04-01, CA-F04-04, CA-F04-11, CA-F04-13, CA-F05-03, CA-F05-07, XF-03, XF-07 |
| R07 | CA-F04-05, CA-F04-06, CA-F05-04, CA-F05-06, CA-F08-06, XF-07 |
| R08 | CA-F03-01, CA-F03-02, CA-F03-03, CA-F03-05, CA-F03-06, CA-F04-02, CA-F04-03, CA-F04-12, CA-F08-03, XF-02, XF-05, XF-15 |
| R09 | CA-F04-07, CA-F05-05, CA-F05-07, XF-03, XF-09 |
| R10 | CA-F06-01, CA-F06-02, CA-F06-03, CA-F06-04, CA-F06-05, CA-F06-06, XF-09, XF-10, XF-18 |
| R11 | CA-F04-12, CA-F08-01, CA-F08-02, CA-F08-03, CA-F08-04, CA-F08-05, CA-F08-06, XF-14, XF-15, XF-16, XF-17, XF-18, XF-19 |
| R12 | CA-F07-01, CA-F07-02, CA-F07-03, CA-F07-04, CA-F07-05, XF-11, XF-12, XF-13, XF-19 |
| R13 | CA-F01-06, CA-F02-06, CA-F06-07, CA-F07-06, CA-F08-07, XF-01, XF-08, XF-11 |

## Fora de escopo

| ID | Item |
| --- | --- |
| FORA-01 | Deploy e qualquer ambiente além do local. |
| FORA-02 | Gateway de pagamento real, e-mail e notificações. |
| FORA-03 | App mobile e qualidade visual: nenhum critério avalia design. |
| FORA-04 | Cadastro de organizador pelo produto. |
| FORA-05 | Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência de ingresso pelo participante. |
| FORA-06 | Atualização em tempo real: recarregar a página para ver o status novo basta. |
| FORA-07 | Fuso horário: use o que preferir; o fluxo só usa datas com pelo menos um dia de folga. |

## Definição de pronto de uma feature

Uma feature está pronta quando, ao mesmo tempo:

1. o relatório de avaliação **mais recente** da feature (em `specs/features/<pasta>/reports/`), produzido por um avaliador independente — agente de contexto separado, que não implementou a feature —, aprova **todos** os itens do `contract.md`, inclusive os que cobrem os critérios cross-feature da feature;
2. o PR da branch da feature está mergeado na `main`, e `./scripts/gates.sh` passa na `main`;
3. `specs/state.json` registra a feature como `concluida`, com o caminho desse relatório em `latestReport` e o link do PR em `pr`.
