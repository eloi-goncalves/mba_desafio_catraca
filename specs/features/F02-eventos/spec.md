# Spec — F02 Eventos

## Contexto

- PRD: seção "F02 — Eventos", critérios **CA-F02-01..06**; consumidora de **XF-01** (F02 ← F01).
- Regras: R01 (campos, lotação ≥ 1, preço > 0, data futura ao criar **e** editar), R02 (nasce rascunho; só publicado e não cancelado na vitrine), R04 (página de gestão com URL própria), R13 (cada organizador só vê e opera os próprios eventos, inclusive pela URL direta).
- Wave W1, em paralelo com a F03. A F02 só toca `src/eventos/`, `migrations/F02-*` e o registro das rotas em `src/app.ts`.

## Decisões

| # | Decisão | Justificativa |
| --- | --- | --- |
| D1 | `events.id` = `evt_<10>` (`novoId('evt')`). | IDs string (contrato da API). |
| D2 | Preço guardado em **centavos** (`price_cents int`); o formulário aceita `100`, `100,00`, `100.00`, `100,5` (regex `^\d{1,7}([.,]\d{1,2})?$`), convertido sem ponto flutuante (parte inteira × 100 + centavos). | Receita exata (R12) e `priceCents` da API. |
| D3 | O campo `inicio` é `datetime-local` (`AAAA-MM-DDTHH:MM`), interpretado como horário de **America/Sao_Paulo** (offset calculado com `Intl.DateTimeFormat` para a data; hoje −03:00) e guardado em `timestamptz`. | FORA-07; `startsAt` da API sai com o mesmo offset. |
| D4 | Validação **no servidor**, ao criar e ao editar, com mensagens exibidas em `<ul class="erros"><li>…</li></ul>`: nome e local não vazios; `inicio` válido e **> `now()`**; lotação inteira `^\d+$` e 1..100000; preço > 0. Inválido → `422` e nada muda. | R01; o avaliador confere a mensagem e o efeito. |
| D5 | Toda consulta da área de organizador passa por `eventoDoOrganizador(db, eventId, organizerId)` (`WHERE id = $1 AND organizer_id = $2`). Evento inexistente **ou de outro organizador** → `404` com a página genérica "Página não encontrada" (sem nome, números, ingressos nem o id). | R13: não vazar nem a existência. |
| D6 | A edição roda numa transação que trava a linha (`SELECT … FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE`) e executa as **validações de edição registradas** (`registrarValidacaoDeEdicao`) antes do `UPDATE`. A F04 registra ali a checagem de lotação × ocupadas (R03). | Ponto de extensão sem a F02 conhecer `tickets`; mesma trava da compra. |
| D7 | Página de gestão em `src/eventos/views/gestao.ts`, composta por **parciais em arquivos próprios**: `src/eventos/views/_checkin.ts` (`renderCheckin`, devolve `''` na F02; F06 preenche) e `src/eventos/views/_painel.ts` (`renderPainel`, devolve `''`; F07 preenche), mais a seção `<section id="cancelamento">` (vazia; F08 preenche). | F06 e F07 (wave paralela W4) editam arquivos diferentes; menos conflito. |
| D8 | Publicar é `UPDATE events SET status='published' WHERE id=$1 AND organizer_id=$2 AND status='draft'`; zero linhas → `409` "Só evento em rascunho pode ser publicado" (ou `404` se não for do organizador). | R02; idempotência segura. |
| D9 | A vitrine (`GET /`) lista `eventosPublicados()` ordenados por `starts_at`; o detalhe `GET /eventos/:id` responde `404` para rascunho, cancelado e inexistente. Bloquear edição/publicação de **cancelado** é responsabilidade da F08. | R02; fronteira com a F08. |

## Modelo de dados

`migrations/F02-001-eventos.sql`:

```sql
CREATE TABLE events (
  id           text PRIMARY KEY,                                  -- evt_<10>
  organizer_id text NOT NULL REFERENCES users(id),
  name         text NOT NULL CHECK (length(trim(name)) > 0),
  starts_at    timestamptz NOT NULL,
  venue        text NOT NULL CHECK (length(trim(venue)) > 0),
  capacity     integer NOT NULL CHECK (capacity >= 1),
  price_cents  integer NOT NULL CHECK (price_cents > 0),
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_organizer_idx ON events (organizer_id);
CREATE INDEX events_status_idx ON events (status);
```

## Interfaces providas

### Rotas (área de organizador: todas atrás da guarda da F01)

| Método e rota | Entrada | Resposta |
| --- | --- | --- |
| `GET /organizador/eventos` | — | `200`, título "Meus eventos", link "Novo evento" (`/organizador/eventos/novo`) e uma linha por evento **do organizador da sessão**: `<li class="evento" data-id="evt_…"><a href="/organizador/eventos/evt_…">{nome}</a> — {rótulo do status}</li>` |
| `GET /organizador/eventos/novo` | — | `200`, `<form method="post" action="/organizador/eventos/novo">` com `name="nome"`, `name="inicio"` (`type="datetime-local"`), `name="local"`, `name="lotacao"`, `name="preco"` |
| `POST /organizador/eventos/novo` | `nome`, `inicio`, `local`, `lotacao`, `preco` | válido: cria `draft` e `303 Location: /organizador/eventos/<id>`; inválido: `422` com o formulário preenchido e as mensagens |
| `GET /organizador/eventos/:id` | — | página de gestão (abaixo); não dono / inexistente → `404` genérico |
| `POST /organizador/eventos/:id/editar` | os mesmos cinco campos (todos obrigatórios) | válido: `303 Location: /organizador/eventos/<id>`; inválido: `422` com a página de gestão e as mensagens; não dono → `404` sem efeito |
| `POST /organizador/eventos/:id/publicar` | — | rascunho do dono: `303 Location: /organizador/eventos/<id>`; já publicado: `409`; não dono → `404` sem efeito |

Mensagens de validação (literais): "Informe o nome", "Informe o local", "Data de início inválida", "A data de início precisa estar no futuro", "Lotação deve ser um número inteiro maior ou igual a 1", "Preço deve ser maior que zero".

### Página de gestão (`GET /organizador/eventos/:id`)

Em ordem:

1. `<h1>{nome}</h1>` e `<dl class="evento">` com Data (`dd/mm/aaaa HH:MM`), Local, Lotação, Preço (`R$ 100,00`) e Status (`<dd data-status="draft|published|cancelled">rascunho|publicado|cancelado</dd>`).
2. `<form method="post" action="/organizador/eventos/{id}/editar">` com os cinco campos preenchidos (o `inicio` no formato `datetime-local`).
3. Se `draft`: `<form method="post" action="/organizador/eventos/{id}/publicar"><button>Publicar</button></form>`.
4. `<section id="cancelamento"></section>` (F08).
5. `<section id="checkin">${await renderCheckin(ctx)}</section>` (F06).
6. `<section id="painel">${await renderPainel(ctx)}</section>` (F07).

Erros de edição aparecem no topo em `<ul class="erros">`.

### Vitrine (pública)

| Método e rota | Resposta |
| --- | --- |
| `GET /` | `200`, "Eventos à venda" e um `<li class="evento-vitrine" data-id="evt_…">` por evento publicado com nome (link `/eventos/{id}`), data `dd/mm/aaaa HH:MM`, local e preço `R$ 100,00`. |
| `GET /eventos/:id` | publicado: `200` com `<h1>{nome}</h1>`, data, local, preço e `<section id="compra"></section>` (F04 preenche); rascunho, cancelado ou inexistente: `404` "Página não encontrada". |

### Funções (`src/eventos/repo.ts`, `src/eventos/edicao.ts`, `src/eventos/views/*`)

```ts
type StatusEvento = 'draft' | 'published' | 'cancelled';
interface Evento { id: string; organizerId: string; name: string; startsAt: Date; venue: string;
                   capacity: number; priceCents: number; status: StatusEvento; createdAt: Date }
interface DadosEvento { name: string; startsAt: Date; venue: string; capacity: number; priceCents: number }

validarFormularioEvento(campos: Record<string, unknown>, agora?: Date): { dados?: DadosEvento; erros: string[] }
converterPreco(texto: string): number | null          // "100,00" → 10000
converterInicio(texto: string): Date | null           // "2027-01-10T20:00" em America/Sao_Paulo
criarEvento(db: Executor, organizerId: string, dados: DadosEvento): Promise<Evento>
eventoDoOrganizador(db: Executor, eventId: string, organizerId: string): Promise<Evento | null>
eventosDoOrganizador(db: Executor, organizerId: string): Promise<Evento[]>
eventoPublicado(db: Executor, eventId: string): Promise<Evento | null>     // status = 'published'
eventosPublicados(db: Executor): Promise<Evento[]>                         // status = 'published', por starts_at
editarEvento(pool: Pool, eventId: string, organizerId: string, dados: DadosEvento):
  Promise<{ ok: true } | { ok: false; status: 404 | 409 | 422; erros: string[] }>
publicarEvento(db: Executor, eventId: string, organizerId: string): Promise<'ok' | 'nao_encontrado' | 'conflito'>

// ponto de extensão da edição (D6)
type ValidacaoDeEdicao = (tx: PoolClient, atual: Evento, novos: DadosEvento) => Promise<string | null>;
registrarValidacaoDeEdicao(v: ValidacaoDeEdicao): void
// parciais da página de gestão
interface GestaoContexto { evento: Evento; db: Executor; usuario: Usuario; mensagemCheckin?: string }
renderGestao(ctx: GestaoContexto & { erros?: string[]; status?: number }): Promise<string>
renderCheckin(ctx: GestaoContexto): Promise<string>   // F02: ''
renderPainel(ctx: GestaoContexto): Promise<string>    // F02: ''
rotuloEvento(s: StatusEvento): 'rascunho' | 'publicado' | 'cancelado'
```

## Interfaces consumidas

- F01: `exigeOrganizador` e a guarda global de `/organizador*`, `req.usuario`, tabela `users` (organizadores da seed), `migrar`, `layout`, `esc`, `formatarReais`, `formatarDataHora`, `novoId`, `comTransacao`.

## Casos de erro

| Situação | Resposta |
| --- | --- |
| Campo faltando/vazio, lotação 0, negativa ou não inteira, preço 0/negativo/ilegível, data inválida | `422` + mensagens; nada criado/alterado |
| Data de início ≤ agora (criar ou editar) | `422` + "A data de início precisa estar no futuro" |
| Abrir/editar/publicar evento de outro organizador ou inexistente | `404` genérico, sem dados e sem efeito |
| Publicar evento que não é rascunho | `409` "Só evento em rascunho pode ser publicado" |
| Detalhe público de rascunho/cancelado/inexistente | `404` |

## Riscos

- **Vazamento entre organizadores (R13):** nunca buscar evento só por `id` na área de organizador; testes com o organizador B em todas as rotas.
- **Fuso:** conversão explícita em America/Sao_Paulo; teste com uma data conhecida (`2027-01-10T20:00` → `2027-01-10T23:00:00Z`).
- **Conflitos na W4:** manter `gestao.ts` estável; F06/F07 só editam os parciais.
