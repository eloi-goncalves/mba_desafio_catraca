# Plano — F08 Cancelamento

Branch `feat/F08-cancelamento` (wave W5). Toque em `src/cancelamento/`, na seção `#cancelamento` e no bloqueio de edição/publicação (`src/eventos/views/gestao.ts`, `src/eventos/rotas-organizador.ts`), no registro em `src/app.ts` e em `tests/**/cancelamento*`.

| # | Etapa | Arquivos | Prova | Commit sugerido |
| --- | --- | --- | --- | --- |
| 1 | `cancelarEvento` transacional com a trava por evento. | `src/cancelamento/cancelamento.ts` | `tests/integration/cancelamento.test.ts`: confirmados → `refunded`, pendentes → `cancelled`, recusados intactos; rascunho → `nao_publicado`; outro organizador → `nao_encontrado` | `feat(F08): cancelamento transacional do evento` |
| 2 | Rota, seção `#cancelamento` e bloqueio de edição/publicação. | `src/cancelamento/rotas.ts`, `src/eventos/views/gestao.ts`, `src/eventos/rotas-organizador.ts` | `tests/integration/cancelamento-rotas.test.ts`: 303; página sem form de edição/publicação; `editar`/`publicar` → 409 sem efeito; B → 404 | `feat(F08): cancelar na página de gestão e bloquear edição` |
| 3 | Resposta tardia (escala 0.01): ingresso `0003` cancelado continua `cancelled` após a resposta. | `tests/integration/cancelamento-gateway.test.ts` | `processed_at` preenchido e status `cancelled` | `test(F08): resposta tardia do gateway não muda cancelado` |
| 4 | Concorrência: 30 compras pela API em paralelo com o cancelamento, 5 rodadas. | `tests/integration/cancelamento-concorrente.test.ts` | nenhum `pending`/`confirmed` no evento cancelado | `test(F08): compra concorrente com cancelamento` |
| 5 | XF-14..XF-19 ponta a ponta: vitrine, API, "Meus ingressos", check-in e painel após o cancelamento. | `tests/integration/xf-cancelamento.test.ts` | teste verde | `test(F08): critérios cross-feature do cancelamento` |
| 6 | Gates verdes; contrato executado pelo implementador (sem relatório); `specs/state.json` → `em_avaliacao`. | `specs/state.json` | `./scripts/gates.sh` exit 0 | `chore(F08): pronta para avaliação` |
