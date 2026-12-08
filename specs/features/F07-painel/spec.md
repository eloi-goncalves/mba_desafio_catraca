# Spec — F07 Painel

## Contexto

A página de gestão mostra os números do evento, contando as vendas da vitrine e da API (R12). Consome a página de gestão e a posse (F02), `tickets` e `vagasDisponiveis` (F04) e as vendas da API (F05, mesma tabela). Wave W4, em paralelo com a F06: a F07 só edita `src/painel/**`, `src/eventos/views/_painel.ts` e, se preciso, o registro em `src/app.ts`.

## Decisões

| # | Decisão | Justificativa |
| --- | --- | --- |
| D1 | `painelDoEvento(db, eventId)` faz **uma** consulta agregada sobre `tickets` com `count(*) FILTER (WHERE …)` e `sum(price_cents) FILTER (WHERE status='confirmed')`, mais `vagasDisponiveis` da F04. | Números consistentes entre si (mesma leitura); reaproveita R05 da F04 em vez de recalcular. |
| D2 | Definições: Confirmados = `status='confirmed'` (com ou sem check-in); Pendentes = `status='pending'`; Check-ins = `status='confirmed' AND checked_in`; Vagas disponíveis = `vagasDisponiveis(eventId)` (0 se cancelado); Receita = soma de `price_cents` dos confirmados (preço copiado na compra); Estornados = `status='refunded'`. | Literal de R12; estorno nunca entra na receita. |
| D3 | Receita formatada `R$ 1.234,56` a partir de centavos inteiros (sem ponto flutuante). | Fluxo do avaliador confere `R$ 350,00` e `R$ 0,00`. |
| D4 | Marcação: `<dl class="painel">` com pares `<dt>Rótulo</dt><dd data-painel="chave">valor</dd>`; chaves `confirmados`, `pendentes`, `checkins`, `vagas`, `receita`, `estornados`. | Verificável por `grep` e legível por pessoas. |
| D5 | O painel só é renderizado dentro da página de gestão, que já passa por `eventoDoOrganizador` (F02) e pela guarda da F01. Não há rota própria do painel. | R13 sem superfície nova. |

## Interfaces providas

```ts
interface Painel { confirmados: number; pendentes: number; checkins: number; vagasDisponiveis: number;
                   receitaCents: number; estornados: number }
painelDoEvento(db, eventId: string): Promise<Painel>
formatarReais(cents: number): string     // 35000 → "R$ 350,00"
renderPainel(ctx: { evento: Evento }): Promise<string>
```

## Interfaces consumidas

- F02: página de gestão, parcial `_painel`, `eventoDoOrganizador`.
- F04: `tickets (status, price_cents, checked_in)`, `vagasDisponiveis(db, eventId)`.
- F05: `availableSeats` de `GET /api/partner/events` usa a mesma `vagasDisponiveis`.

## Casos de erro

| Situação | Resposta |
| --- | --- |
| Outro organizador / inexistente | `404` genérico da página de gestão, sem números |
| Participante / visitante | `403` / `303 /entrar` (F01) |

## Riscos

- Conflito com a F06 em `src/app.ts`/`specs/state.json` (W4 paralela): manter os dois registros.
