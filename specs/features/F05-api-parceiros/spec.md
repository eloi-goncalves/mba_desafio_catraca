# Spec — F05 API de parceiros

## Contexto

- PRD: seção "F05 — API de parceiros", critérios **CA-F05-01..07**; consumidora de **XF-06** (← F02) e **XF-07** (← F04).
- Regras: R02, R05, R06, R07, R09 e o **contrato fixo** da API (imutável).
- Wave W3. A API usa a mesma `reservarIngresso`, a mesma tabela `tickets` e o mesmo gateway da vitrine.

### Contrato fixo (literal do brief — não muda)

> A API de parceiros tem contrato fixo porque o avaliador conversa com ela pela linha de comando. Toda rota exige o cabeçalho X-Api-Key com a chave de parceiro documentada no README; sem ele, ou com chave inválida, a resposta é 401 com {"error":"unauthorized"}. Os IDs são strings, no formato que você escolher.
>
> Eventos à venda (publicados e não cancelados), com availableSeats igual às vagas disponíveis de R05:
>
> ```
> GET /api/partner/events
>
> 200
> [
>   {
>     "id": "evt_8f2k",
>     "name": "Jazz no Porão",
>     "startsAt": "2026-12-05T21:00:00-03:00",
>     "priceCents": 10000,
>     "availableSeats": 2
>   }
> ]
> ```
>
> Compra de um ingresso:
>
> ```
> POST /api/partner/events/{eventId}/purchases
> Content-Type: application/json
>
> { "buyerEmail": "ana@example.com", "cardNumber": "4000000000000001" }
>
> 202
> { "ticketId": "tkt_51xq", "code": "K7Q2M9XA", "status": "pending" }
> ```
>
> Depois da chave, os erros da compra são verificados nesta ordem: corpo inválido (campo faltando, e-mail mal formado ou cartão sem 16 dígitos) responde 422 com {"error":"invalid_request"}; evento inexistente, em rascunho ou cancelado responde 404 com {"error":"event_not_available"}; falta de vaga responde 409 com {"error":"sold_out"}.
>
> Consulta de um ingresso, de qualquer canal de venda:
>
> ```
> GET /api/partner/tickets/{ticketId}
>
> 200
> { "ticketId": "tkt_51xq", "code": "K7Q2M9XA", "eventId": "evt_8f2k", "status": "confirmed", "checkedIn": false }
> ```
>
> Ingresso inexistente responde 404 com {"error":"ticket_not_found"}. Compras pela API não ficam vinculadas a contas de participante, mas valem para lotação, painel, check-in e cancelamento exatamente como as da vitrine.

Resumo dos códigos de erro: `unauthorized` (401), `invalid_request` (422), `event_not_available` (404), `sold_out` (409), `ticket_not_found` (404).

## Decisões

| # | Decisão | Justificativa |
| --- | --- | --- |
| D1 | Rotas num **plugin Fastify encapsulado** com prefixo `/api/partner`; a chave é conferida num hook **`onRequest`** (roda antes do parse do corpo): ausente ou diferente de `PARTNER_API_KEY` (comparação em tempo constante) → `401 {"error":"unauthorized"}`. | Ordem 401 antes de 422 mesmo com corpo malformado. |
| D2 | `setErrorHandler` do plugin: qualquer erro de parse/conteúdo (`FST_ERR_CTP_*`, JSON inválido, corpo vazio, content-type diferente de JSON, corpo grande) → **`422 {"error":"invalid_request"}`**; nunca 400/415. Erro inesperado → `500 {"error":"internal_error"}`. | O contrato só tem 422 para corpo inválido. |
| D3 | Validação manual do corpo (sem schema do Fastify, para controlar a ordem): objeto JSON; `buyerEmail` string com `^[^\s@]+@[^\s@]+\.[^\s@]+$`; `cardNumber` passa em `validarCartao` (string de 16 dígitos). Campos extras são ignorados. | CA-F05-04. |
| D4 | Compra: `reservarIngresso(pool, eventId, { userId: null, email: buyerEmail }, cardNumber)`; `evento_indisponivel` → 404 `event_not_available`; `esgotado` → 409 `sold_out`; sucesso → `202 {"ticketId","code","status":"pending"}`. Um `eventId` com formato qualquer (inclusive inexistente) passa pela validação do corpo **antes** (422 tem precedência). | Mesma lotação e trava da vitrine (R07); ordem 422 → 404 → 409. |
| D5 | Serialização com objetos montados à mão, nesta ordem de chaves: evento `{id, name, startsAt, priceCents, availableSeats}`; compra `{ticketId, code, status}`; consulta `{ticketId, code, eventId, status, checkedIn}`. `startsAt` em ISO 8601 com offset de America/Sao_Paulo e segundos (`2027-01-10T20:00:00-03:00`). `availableSeats` = `vagasDisponiveis`. | Contrato exato. |
| D6 | Listagem: `eventosPublicados()` (status `published`) ordenados por `starts_at`, com `availableSeats` calculado por evento. | R02/R05. |
| D7 | `scripts/burst.sh <eventId> [n=30]` (POSIX `sh`, 100755): usa `API=${API:-http://localhost:${CATRACA_PORT:-8080}}` e `KEY=${KEY:-catraca-parceiro-dev}` e executa exatamente o comando do fluxo do avaliador (`seq n | xargs -P n -I{} curl … | sort | uniq -c`), com `buyerEmail` `carga{}@example.com` e cartão `4000000000000001`. Sem `eventId` → uso e exit 2. | Prova repetível de R07 pela API. |
| D8 | Chave de parceiro de desenvolvimento: **`catraca-parceiro-dev`** (no `compose.yaml` e no `README.md`). | REQ do harness: chave documentada; não é segredo. |

## Modelo de dados

Sem tabela nova. Usa `events` (F02) e `tickets` (F04); compras da API gravam `user_id = NULL` e `buyer_email` do corpo.

## Interfaces providas

| Método e rota | Sucesso | Erros (nesta ordem) |
| --- | --- | --- |
| `GET /api/partner/events` | `200` array de `{ "id", "name", "startsAt", "priceCents", "availableSeats" }` | `401 {"error":"unauthorized"}` |
| `POST /api/partner/events/{eventId}/purchases` | `202 {"ticketId","code","status":"pending"}` | `401 unauthorized` → `422 invalid_request` → `404 event_not_available` → `409 sold_out` |
| `GET /api/partner/tickets/{ticketId}` | `200 {"ticketId","code","eventId","status","checkedIn"}` (qualquer canal) | `401 unauthorized` → `404 {"error":"ticket_not_found"}` |

Todas as respostas são `application/json; charset=utf-8`. Rotas inexistentes sob `/api/partner` com chave válida → `404 {"error":"not_found"}`; sem chave → 401.

```ts
// src/parceiros/*
validarCorpoCompra(corpo: unknown): { buyerEmail: string; cardNumber: string } | null
serializarEvento(e: Evento, vagas: number): { id: string; name: string; startsAt: string; priceCents: number; availableSeats: number }
formatarStartsAt(d: Date): string           // "2027-01-10T20:00:00-03:00"
ingressoPorId(db: Executor, ticketId: string): Promise<Ingresso | null>
rotasParceiros(app: FastifyInstance, o: { pool: Pool; chave: string }): Promise<void>
```

## Interfaces consumidas

- F02: `eventosPublicados`, campos `name`, `starts_at`, `price_cents`, `status`.
- F04: `reservarIngresso` (com `userId: null`), `vagasDisponiveis`, tabela `tickets`, `ErroCompra`.
- F03 (via F04): `validarCartao`.
- F01: `PARTNER_API_KEY` do ambiente, `compose.yaml`.

## Casos de erro

| Situação | Resposta |
| --- | --- |
| Sem `X-Api-Key` ou chave errada (qualquer rota, qualquer corpo) | `401 {"error":"unauthorized"}` |
| Corpo não-JSON, JSON malformado, vazio, não objeto | `422 {"error":"invalid_request"}` |
| `buyerEmail` ausente/mal formado; `cardNumber` ausente, número, ≠ 16 dígitos | `422 {"error":"invalid_request"}` |
| Corpo válido + evento inexistente, rascunho ou cancelado | `404 {"error":"event_not_available"}` |
| Corpo válido + publicado sem vaga | `409 {"error":"sold_out"}` |
| Ingresso inexistente | `404 {"error":"ticket_not_found"}` |

## Riscos

- **Fastify responde 400/415 por conta própria:** coberto por D2 e por testes de JSON malformado e `Content-Type: text/plain`.
- **Rajada devolvendo 500/503:** pool 20, transação curta; o teste de integração conta todos os códigos e só aceita 202 e 409 (30 compras × 5 rodadas em eventos novos de lotação 5).
- **Dedup por e-mail inventada:** proibida (a rajada usa e-mails distintos, mas compras repetidas com o mesmo e-mail também são válidas).
