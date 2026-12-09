# Spec — F08 Cancelamento

## Contexto

O organizador cancela um evento publicado, de forma irreversível (R11). O cancelamento encontra todas as outras features: vitrine e edição (F02), respostas tardias do gateway (F03), ingressos e "Meus ingressos" (F04), API (F05), check-in (F06) e painel (F07). Wave W5, a última.

## Decisões

| # | Decisão | Justificativa |
| --- | --- | --- |
| D1 | `cancelarEvento(db, eventId, organizerId)` numa transação: `SELECT … FROM events WHERE id=$1 AND organizer_id=$2 FOR UPDATE` (a **mesma trava** de `reservarIngresso`, da edição e do check-in); se `status <> 'published'` → erro; senão `UPDATE events SET status='cancelled'`, `UPDATE tickets SET status='refunded' WHERE event_id=$1 AND status='confirmed'` e `UPDATE tickets SET status='cancelled' WHERE event_id=$1 AND status='pending'`; `COMMIT`. | Tudo acontece na própria requisição (bem dentro dos 10 s de R11). Compra concorrente espera a trava e, ao continuar, vê o evento cancelado e é recusada (CA-F08-06). |
| D2 | Respostas tardias do gateway já são aplicadas pela F04 com `UPDATE … WHERE status='pending'`; após o cancelamento nenhum ingresso do evento está `pending`, logo a resposta não muda nada. A F08 acrescenta testes que provam isso e duas garantias de concorrência: o cancelamento muda os ingressos num único `UPDATE … SET status = CASE …` (uma confirmação concorrente não escapa) e a aplicação da resposta trava a linha do evento (`FOR SHARE`) antes da do ingresso, na mesma ordem evento → ingresso do cancelamento e do check-in (sem deadlock com o lote do worker). | R11 ("resposta que chegue depois não muda"); a ordem única de travas evita o deadlock visto no teste de concorrência. |
| D3 | `POST /organizador/eventos/:id/cancelar`: dono + publicado → `303 Location: /organizador/eventos/<id>`; rascunho ou já cancelado → `409` "Só evento publicado pode ser cancelado"; outro organizador / inexistente → `404` genérico, sem efeito. | R11, R13. |
| D4 | Evento cancelado: a página de gestão **não** mostra o formulário de edição nem o de publicação; a seção `<section id="cancelamento">` mostra `<p class="evento-cancelado">Evento cancelado</p>`. Para publicado, mostra `<form method="post" action="/organizador/eventos/{id}/cancelar"><button>Cancelar evento</button></form>`; para rascunho, fica vazia. | Ação irreversível visível só onde vale. |
| D5 | O servidor rejeita `POST …/editar` e `POST …/publicar` de evento cancelado com `409` "Evento cancelado não pode ser alterado", sem efeito: na edição, a rota checa o status antes de validar o formulário e `editarEvento` checa de novo com a linha travada (as validações de `registrarValidacaoDeEdicao` respondem `422`, não `409`); na publicação, a condição `status='draft'` já existente recusa e a rota mostra a mensagem. | R11 "não pode ser editado nem republicado"; a checagem sob a trava cobre a corrida com o cancelamento. |
| D6 | O check-in continua disponível em evento cancelado (decisão D4 da F06) e responde "Evento cancelado" para códigos do próprio evento. | R10/R11 com uma forma fixa. |

## Interfaces providas

```ts
cancelarEvento(db, eventId: string, organizerId: string): Promise<'cancelado' | 'nao_encontrado' | 'nao_publicado'>
renderCancelamento(ctx: { evento: Evento }): string
```

## Interfaces consumidas

- F02: `events.status`, página de gestão (`<section id="cancelamento">`), edição (`registrarValidacaoDeEdicao`) e publicação, vitrine (`404` para cancelado).
- F03: `aoResponder` (respostas tardias).
- F04: `tickets`, `registrarRespostaDoGateway` (`WHERE status='pending'`), trava por evento, "Meus ingressos" com os rótulos `estornado` e `cancelado`.
- F05: listagem (só publicados), compra (`404 event_not_available` para cancelado), consulta.
- F06: `fazerCheckin`. F07: `painelDoEvento`.

## Casos de erro

| Situação | Resposta |
| --- | --- |
| Cancelar rascunho ou cancelado | `409`, nada muda |
| Editar/publicar cancelado | `409`, nada muda |
| Outro organizador | `404` genérico, nada muda |

## Riscos

- Compra concorrente com o cancelamento: coberta pela trava única por evento (teste de integração dedicado).
