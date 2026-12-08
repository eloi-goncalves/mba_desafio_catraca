# Spec — F06 Check-in

## Contexto

O organizador informa o código de um ingresso na página de gestão do evento e recebe a mensagem da primeira situação verdadeira de R10. Consome a página de gestão e a posse (F02), a tabela `tickets` (F04) e os ingressos vendidos pela API (F05). Wave W4, em paralelo com a F07: a F06 só edita `src/checkin/**`, `src/eventos/views/_checkin.ts`, `migrations/F06-*` e o registro da rota em `src/app.ts`.

## Decisões

| # | Decisão | Justificativa |
| --- | --- | --- |
| D1 | `fazerCheckin(db, eventId, code)` roda numa transação: `SELECT status FROM events WHERE id=$1 FOR UPDATE` (mesma trava da compra e do cancelamento) e `SELECT … FROM tickets WHERE event_id=$1 AND code=$2 FOR UPDATE`. Ordem de avaliação de R10: ingresso inexistente/de outro evento → evento cancelado → não confirmado → já utilizado → liberada. | Ordem literal de R10; a trava por evento evita corrida com o cancelamento (F08). |
| D2 | "Entrada liberada" executa `UPDATE tickets SET checked_in = true, checked_in_at = now() WHERE id=$1 AND checked_in = false`; o `status` não muda. Zero linhas afetadas → "Ingresso já utilizado". | `checkedIn` é campo à parte; tentativas simultâneas produzem uma única liberação (CA-F06-06). |
| D3 | O código é normalizado com `trim().toUpperCase()` antes da busca. | Evita falso "inválido" por espaço ou minúscula. |
| D4 | **Forma de "Evento cancelado":** o campo de check-in **continua disponível** em evento cancelado e o `POST` responde pela lista de R10 (código do próprio evento → "Evento cancelado"; código inexistente → "Ingresso inválido para este evento"). | R10 admite as duas formas; fixamos uma para o veredito ser objetivo. |
| D5 | `POST /organizador/eventos/:id/checkin` (atrás da guarda da F01 e de `eventoDoOrganizador`) responde `200` com a página de gestão completa e `<p class="checkin-resultado">{mensagem}</p>` dentro de `<section id="checkin">`. Evento inexistente ou de outro organizador → `404` genérico, sem efeito. | Verificável por `curl`; R13. |
| D6 | Migração `migrations/F06-001-checkin.sql` acrescenta `checked_in_at timestamptz` (a coluna `checked_in` já existe desde a F04). | Registro do momento, sem mudar o contrato da API. |

## Interfaces providas

```ts
type ResultadoCheckin = 'Ingresso inválido para este evento' | 'Evento cancelado' | 'Ingresso não confirmado'
                      | 'Ingresso já utilizado' | 'Entrada liberada';
fazerCheckin(db, eventId: string, code: string): Promise<ResultadoCheckin>
renderCheckin(ctx: { evento: Evento; resultado?: string }): string
```

Parcial `_checkin`: `<form method="post" action="/organizador/eventos/{id}/checkin"><label>Código do ingresso <input name="codigo" required></label><button>Registrar entrada</button></form>` e, após um envio, `<p class="checkin-resultado">{mensagem}</p>`.

## Interfaces consumidas

- F01: guarda `/organizador/**` (visitante → `303 /entrar`; participante → `403`).
- F02: `eventoDoOrganizador`, página de gestão e parcial `_checkin`.
- F04/F05: `tickets (id, event_id, code, status, checked_in)`; `GET /api/partner/tickets/{id}` expõe `checked_in` como `checkedIn`.

## Casos de erro

| Situação | Resposta |
| --- | --- |
| Campo `codigo` vazio | `200`, "Ingresso inválido para este evento" |
| Evento de outro organizador / inexistente | `404` "Página não encontrada", nada muda |
| Visitante / participante | `303 /entrar` / `403 Acesso negado` (F01) |

## Riscos

- Conflito com a F07 em `src/app.ts` e `specs/state.json` (W4 paralela): resolver mantendo os dois registros.
