# Spec — F04 Compra e vitrine

## Contexto

- PRD: seção "F04 — Compra e vitrine", critérios **CA-F04-01..13**; consumidora de **XF-03** (← F01), **XF-04** (← F02) e **XF-05** (← F03).
- Regras: R02 (só publicado vende), R03 (lotação ≥ ocupadas; preço novo só para compras seguintes), R05 (ocupadas = pendentes + confirmados; disponíveis = lotação − ocupadas; 0 se cancelado), R06 (uma compra = um ingresso; nasce pendente; ocupa vaga; resposta sem esperar o gateway), R07 (sem vaga → "Ingressos esgotados"; nunca passa da lotação, nem com concorrência), R08 (aprovado → confirmado; recusado → recusado e libera vaga), R09 (código único; "Meus ingressos" com evento, status e código).
- Wave W2. A `reservarIngresso` é reutilizada pela API (F05) e a trava por evento é a mesma do cancelamento (F08).

## Decisões

| # | Decisão | Justificativa |
| --- | --- | --- |
| D1 | **R07 com trava pessimista por evento**: `reservarIngresso` abre uma transação curta e faz `SELECT id, status, capacity, price_cents FROM events WHERE id = $1 FOR UPDATE`; confere `status = 'published'`; conta `SELECT count(*) FROM tickets WHERE event_id = $1 AND status IN ('pending','confirmed')`; se `ocupadas >= capacity` → `esgotado`; senão `INSERT` do ingresso `pending` e `solicitarPagamento(ticketId, cartao, tx)` **na mesma transação**; `COMMIT`. | Compras do mesmo evento ficam serializadas pela trava de linha; eventos diferentes não se bloqueiam. A contagem acontece com a trava, então duas transações nunca veem a mesma vaga livre. |
| D2 | O cartão é validado (`validarCartao`) **antes** de abrir a transação (`cartao_invalido` sem tocar o banco). | R06/brief: cartão inválido é rejeitado antes de criar o ingresso. |
| D3 | Resposta do gateway aplicada por callback registrado em `aoResponder`, na transação do worker: `UPDATE tickets SET status = $2, updated_at = now() WHERE id = $1 AND status = 'pending'` (`approved` → `confirmed`, `declined` → `declined`). | R08; e R11: resposta tardia não altera `cancelled`/`refunded` (condição `status='pending'`). |
| D4 | `price_cents` é **copiado** do evento para o ingresso no `INSERT`. | R03/R12: receita com o preço vigente em cada compra. |
| D5 | Código do ingresso: 8 caracteres de `ABCDEFGHJKMNPQRSTUVWXY23456789` (sem `Z`, `I`, `L`, `O`, `0`, `1`) via `crypto.randomInt`, com `UNIQUE`; em colisão (`23505` no `code`), nova tentativa (até 5) dentro da mesma transação com `SAVEPOINT`. | R09; `ZZZZZZZZ` (passo 10 do fluxo) nunca é um código real. |
| D6 | Checagem de lotação na edição (R03) registrada com `registrarValidacaoDeEdicao` da F02: dentro da transação com o evento travado, `nova capacidade < ocupadas` → erro "A lotação não pode ser menor que as vagas ocupadas (N)". | Mesma trava da compra: edição e compra não se cruzam. |
| D7 | Compra na vitrine responde com **redirect imediato** (`303` para `/meus-ingressos`) depois do `COMMIT`, sem esperar o gateway. | R06. |
| D8 | Pool `pg` com `max: 20` (F01) e transação curta (sem I/O externo dentro). | Rajada de 30 compras sem 500/timeout. |
| D9 | Não há unicidade por comprador ou e-mail: o mesmo participante pode comprar várias vezes (um ingresso por compra). | Regra não existe no brief; a rajada usa compras repetidas. |

## Modelo de dados

`migrations/F04-001-ingressos.sql`:

```sql
CREATE TABLE tickets (
  id          text PRIMARY KEY,                                  -- tkt_<10>
  event_id    text NOT NULL REFERENCES events(id),
  user_id     text REFERENCES users(id),                         -- NULL nas compras da API (F05)
  buyer_email text NOT NULL,
  code        char(8) NOT NULL UNIQUE CHECK (code ~ '^[A-HJKMNP-Y2-9]{8}$'),
  status      text NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','confirmed','declined','cancelled','refunded')),
  price_cents integer NOT NULL CHECK (price_cents > 0),
  checked_in  boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX tickets_event_status_idx ON tickets (event_id, status);
CREATE INDEX tickets_user_idx ON tickets (user_id);
```

Rótulos da interface: `pending` → `pendente`, `confirmed` → `confirmado`, `declined` → `recusado`, `cancelled` → `cancelado`, `refunded` → `estornado`.

## Interfaces providas

### Funções (`src/compra/*`)

```ts
type StatusIngresso = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
interface Ingresso { id: string; eventId: string; userId: string | null; buyerEmail: string; code: string;
                     status: StatusIngresso; priceCents: number; checkedIn: boolean; createdAt: Date }
class ErroCompra extends Error { codigo: 'cartao_invalido' | 'evento_indisponivel' | 'esgotado' }

reservarIngresso(pool: Pool, eventId: string, comprador: { userId: string | null; email: string }, cartao: string): Promise<Ingresso>
ocupadas(db: Executor, eventId: string): Promise<number>               // pending + confirmed
vagasDisponiveis(db: Executor, eventId: string): Promise<number>       // 0 se cancelado ou inexistente; senão max(0, capacity − ocupadas)
ingressosDoUsuario(db: Executor, userId: string): Promise<Array<Ingresso & { eventName: string }>>  // por created_at asc
rotuloIngresso(s: StatusIngresso): string
registrarRespostaDoGateway(): void   // chama aoResponder(...) com o UPDATE condicional (D3); chamado em construirApp
```

`evento_indisponivel` = evento inexistente, `draft` ou `cancelled`. Ordem dentro de `reservarIngresso`: cartão → evento disponível → vaga.

### Rotas

| Método e rota | Entrada | Resposta |
| --- | --- | --- |
| `GET /eventos/:id` (seção `#compra` da F02) | — | evento publicado com vaga: `<p class="vagas">Vagas disponíveis: <span data-vagas>N</span></p>` e `<form method="post" action="/eventos/{id}/comprar">` com `<input name="cartao" inputmode="numeric">` e botão "Comprar"; sem vaga: `<p class="esgotado">Ingressos esgotados</p>` **no lugar** do formulário (sem `name="cartao"`) |
| `POST /eventos/:id/comprar` | `cartao` | visitante: `303 Location: /entrar` (sem criar); organizador: `403`; participante: sucesso `303 Location: /meus-ingressos`; cartão inválido `422` com `<p class="erro">Cartão inválido: informe os 16 dígitos</p>`; evento rascunho/cancelado/inexistente `404`; sem vaga `409` com `<p class="esgotado">Ingressos esgotados</p>` |
| `GET /meus-ingressos` | — | `exigeParticipante`; `200` com uma linha por ingresso **do usuário da sessão**, numa única linha de HTML cada: `<tr class="ingresso" data-evento="{eventId}" data-status="{valor}"><td class="evento">{nome}</td><td class="status">{rótulo}</td><td class="codigo">{código}</td></tr>`, ordenadas por `created_at` (mais antigo primeiro) |

A checagem de lotação na edição (`POST /organizador/eventos/:id/editar`, rota da F02) passa a responder `422` com `<ul class="erros"><li class="erro">A lotação não pode ser menor que as vagas ocupadas (N)</li></ul>`.

## Interfaces consumidas

- F01: `exigeParticipante`, `req.usuario`, `users`, `comTransacao`, `novoId`, `layout`.
- F02: `events` (`status`, `capacity`, `price_cents`), `eventoPublicado`, seção `#compra` do detalhe, `registrarValidacaoDeEdicao`.
- F03: `validarCartao`, `solicitarPagamento(ticketId, cartao, tx)`, `aoResponder`.

## Casos de erro

| Situação | Vitrine | `ErroCompra` |
| --- | --- | --- |
| Visitante | `303 /entrar` | — |
| Organizador tentando comprar | `403` | — |
| Cartão ≠ 16 dígitos | `422` + "Cartão inválido: informe os 16 dígitos"; nada criado | `cartao_invalido` |
| Evento inexistente, rascunho ou cancelado | `404` | `evento_indisponivel` |
| Sem vaga | `409` + "Ingressos esgotados"; nada criado | `esgotado` |
| Edição com lotação < ocupadas | `422` + mensagem; nada alterado | — |
| Resposta do gateway para ingresso não pendente | ignorada (0 linhas) | — |

## Riscos

- **Overbooking (112/100):** provado por teste de integração com 30 `reservarIngresso` simultâneos em lotação 5, **5 rodadas** com eventos novos, cada rodada exigindo exatamente 5 ingressos e 25 `esgotado`; e pela rajada pela vitrine no contrato.
- **Deadlock/timeouts:** transação curta, uma única trava por evento, pool 20.
- **Status sobrescrito por resposta tardia:** coberto pelo teste de CA-F04-12 (ingresso `cancelled` e `refunded` não mudam quando a resposta chega).
