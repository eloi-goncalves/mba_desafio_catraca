# Spec — F03 Gateway simulado

## Contexto

- PRD: seção "F03 — Gateway simulado", critérios **CA-F03-01..06**; consumidora de **XF-02** (F03 ← F01).
- Regras: R08 (lado do gateway), R06 (a solicitação não bloqueia a compra), cartão de 16 dígitos.
- Wave W1, em paralelo com a F02. A F03 só toca `src/gateway/`, `migrations/F03-*`, o gancho de inicialização em `src/main.ts` e `tests/**/gateway*`.

### Lista do gateway no modo padrão (literal do brief — imutável)

> Final 0001: aprovado, com resposta entre 2 e 5 segundos
> Final 0002: recusado, com resposta entre 2 e 5 segundos
> Final 0003: aprovado, com resposta entre 30 e 40 segundos
> Final 0004: recusado, com resposta entre 30 e 40 segundos
> Qualquer outro final: recusado, com resposta entre 2 e 5 segundos
>
> O número do cartão tem 16 dígitos (ex.: 4000000000000001); fora disso, a compra é rejeitada antes de criar o ingresso.

| Final | Resultado | Faixa do brief | Atraso sorteado (escala 1) |
| --- | --- | --- | --- |
| `0001` | `approved` | 2–5 s | 2,0–3,5 s |
| `0002` | `declined` | 2–5 s | 2,0–3,5 s |
| `0003` | `approved` | 30–40 s | 30,0–37,0 s |
| `0004` | `declined` | 30–40 s | 30,0–37,0 s |
| qualquer outro | `declined` | 2–5 s | 2,0–3,5 s |

O sorteio fica no meio das faixas para que a latência do worker (≤ 250 ms) e o tempo do avaliador recarregar a página não estourem os limites ("em até 5 segundos").

## Decisões

| # | Decisão | Justificativa |
| --- | --- | --- |
| D1 | **Gateway durável no banco**: `solicitarPagamento` grava uma linha em `payment_requests` na **transação de quem chama**, com o resultado já decidido pelo final do cartão e `respond_at = now() + atraso`; retorna sem esperar. | R06 (resposta imediata); a solicitação só existe se a compra existir (mesma transação); sobrevive a reinício. |
| D2 | **Worker no processo do app** (`iniciarGateway`), com `setInterval` de **100 ms** (configurável por `GATEWAY_POLL_MS`, máximo 250): numa transação, `SELECT … FROM payment_requests WHERE processed_at IS NULL AND respond_at <= clock_timestamp() ORDER BY respond_at LIMIT 50 FOR UPDATE SKIP LOCKED`; para cada linha chama os callbacks registrados **na mesma transação** e marca `processed_at = clock_timestamp()`; `COMMIT`. Um ciclo não começa enquanto o anterior roda. | Entrega exatamente uma vez: callback e marca são atômicos; `SKIP LOCKED` permite mais de um processo (testes) sem duplicar; após reinício, os vencidos são entregues no primeiro ciclo. |
| D3 | Atraso × **`GATEWAY_DELAY_SCALE`** (ausente = `1`; aceita número > 0). Só o `compose.gates.yaml` define (`0.01`); o `compose.yaml` não. Log de inicialização: `gateway simulado iniciado modo=padrao escala=1 intervaloMs=100` (ou `modo=acelerado escala=0.01` quando ≠ 1). | Dica do brief: atraso configurável só no ambiente de testes; o modo padrão segue a lista. Efeito observável de XF-02 e CA-F03-06. |
| D4 | O número completo do cartão **nunca** é guardado nem logado: só `last4`. | Higiene mínima de dados de cartão. |
| D5 | `validarCartao(numero)`: `typeof numero === 'string' && /^[0-9]{16}$/.test(numero)`. `solicitarPagamento` revalida e lança `CartaoInvalido` **antes** de gravar. | CA-F03-04; defesa em profundidade para F04/F05. |
| D6 | Callbacks: `aoResponder(fn)` registra `fn(ticketId, resultado, tx)`; o worker chama todos, em ordem de registro. Erro num callback desfaz a transação daquela linha (fica para o próximo ciclo) e é logado. | A F04 aplica a resposta com `UPDATE … WHERE status='pending'` na mesma transação. |
| D7 | `payment_requests.ticket_id` é `text` **sem FK** para `tickets`. | A F03 entra antes da F04 (W1) e a ferramenta de diagnóstico (D8) cria solicitações avulsas. |
| D8 | **Ferramenta de diagnóstico** `src/gateway/cli.ts`, rodada dentro do container do app, que usa `solicitarPagamento` de verdade e deixa a entrega para o **worker do app iniciado pelo `up.sh`** (a CLI não processa nada): `solicitar <cartao> [--nao-esperar]` e `consultar <ticketId>`. | Torna XF-02 e CA-F03-01..05 verificáveis por comando antes de existir compra (F04). |
| D9 | Log por entrega: `gateway resposta entregue ticket=<id> resultado=<approved|declined> atrasoMs=<n>` (uma linha por solicitação). | Prova observável de "exatamente uma vez" (contar linhas no `docker compose logs`). |

## Modelo de dados

`migrations/F03-001-pagamentos.sql`:

```sql
CREATE TABLE payment_requests (
  id           bigserial PRIMARY KEY,
  ticket_id    text NOT NULL,
  last4        char(4) NOT NULL CHECK (last4 ~ '^[0-9]{4}$'),
  outcome      text NOT NULL CHECK (outcome IN ('approved', 'declined')),
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  respond_at   timestamptz NOT NULL,
  processed_at timestamptz
);
CREATE INDEX payment_requests_pendentes_idx ON payment_requests (respond_at) WHERE processed_at IS NULL;
```

## Interfaces providas

```ts
type Resultado = 'approved' | 'declined';
class CartaoInvalido extends Error { readonly codigo = 'cartao_invalido' }   // sem parameter properties

validarCartao(numero: unknown): numero is string
decidirResposta(cartao: string, escala: number, aleatorio?: () => number): { resultado: Resultado; atrasoMs: number }
solicitarPagamento(ticketId: string, cartao: string, tx: Executor): Promise<void>   // grava e retorna
aoResponder(fn: (ticketId: string, resultado: Resultado, tx: PoolClient) => Promise<void>): void
iniciarGateway(o: { pool: Pool; log: FastifyBaseLogger; escala?: number; intervaloMs?: number }): { parar(): Promise<void> }
processarVencidas(pool: Pool): Promise<number>     // um ciclo do worker (usado pelos testes)
escalaDoAmbiente(): number                         // GATEWAY_DELAY_SCALE ausente → 1
```

`respond_at` é calculado no banco: `clock_timestamp() + make_interval(secs => $atraso)`, para que `requested_at`, `respond_at` e `processed_at` usem o mesmo relógio.

### Ferramenta de diagnóstico (`node src/gateway/cli.ts`)

Executada com `docker compose exec -T app node src/gateway/cli.ts …` (usa `DATABASE_URL` do container).

| Comando | Comportamento | Saída (stdout, uma linha JSON) | Exit |
| --- | --- | --- | --- |
| `solicitar <cartao>` | cria `ticketId = tkt_diag_<10>`, chama `solicitarPagamento` numa transação própria e espera (consultando a linha a cada 100 ms, até 60 s) o worker do app marcar `processed_at` | `{"ticketId":"tkt_diag_…","final":"0001","resultado":"approved","atrasoMs":2731,"processado":true}` — `atrasoMs` = `processed_at − requested_at` | 0 |
| `solicitar <cartao> --nao-esperar` | grava e sai imediatamente | `{"ticketId":"…","final":"0003","resultado":null,"atrasoMs":null,"processado":false}` | 0 |
| `consultar <ticketId>` | lê a linha | mesmo formato (`resultado` só aparece quando `processado` é `true`) | 0 (1 se não existe) |
| cartão inválido | não grava nada | stderr `cartao_invalido` | 2 |
| tempo esgotado (60 s) | — | `{"ticketId":"…","processado":false,…}` | 3 |

`resultado` só é exposto depois da entrega (`processado: true`), como num gateway real.

## Interfaces consumidas

- F01: `Pool`/`comTransacao`/`Executor`, `migrar`, entrypoint `src/main.ts` (a F03 chama `iniciarGateway` entre a seed e o `listen` e o para no SIGTERM), logger do Fastify, `compose.yaml` (não define `GATEWAY_DELAY_SCALE`), `compose.gates.yaml` (define `0.01`), `gates.sh`.

## Casos de erro

| Situação | Comportamento |
| --- | --- |
| Cartão com ≠ 16 dígitos, não numérico ou não string | `CartaoInvalido`; nada gravado |
| `GATEWAY_DELAY_SCALE` inválido (≤ 0, não numérico) | o app não sobe (erro de configuração explícito) |
| Callback lança erro | `ROLLBACK` daquela linha; nova tentativa no próximo ciclo; erro logado |
| App reinicia com solicitações vencidas | entregues no primeiro ciclo após subir, uma vez |
| Dois processos com worker | `FOR UPDATE SKIP LOCKED` impede entrega dupla |

## Riscos

- **Estourar "em até 5 s":** atraso máximo 3,5 s + ciclo ≤ 100 ms; teste unitário com escala 1 garante as faixas.
- **Escala vazando para o modo padrão:** `compose.yaml` não menciona a variável (verificado no contrato); log de inicialização mostra `modo=padrao escala=1`.
- **Teste lento:** os gates usam `0.01` (2–3,5 s viram 20–35 ms); a prova das faixas reais é unitária (`decidirResposta` com escala 1) + itens do contrato no modo padrão.
