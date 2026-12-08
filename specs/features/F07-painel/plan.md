# Plano — F07 Painel

Branch `feat/F07-painel` (wave W4, paralela à F06). Toque só em `src/painel/`, `src/eventos/views/_painel.ts`, no registro em `src/app.ts` (se preciso) e em `tests/**/painel*`.

| # | Etapa | Arquivos | Prova | Commit sugerido |
| --- | --- | --- | --- | --- |
| 1 | `formatarReais`. | `src/painel/formato.ts` | `tests/unit/painel-formato.test.ts`: 0 → `R$ 0,00`; 35000 → `R$ 350,00`; 123456 → `R$ 1.234,56` | `feat(F07): formatação de receita em reais` |
| 2 | `painelDoEvento` com consulta agregada. | `src/painel/painel.ts` | `tests/integration/painel.test.ts`: tickets em todos os status + check-in → cada número; preço 100 e 150 → 250; cancelado → vagas 0 | `feat(F07): números do painel conforme R12` |
| 3 | Parcial `_painel` na página de gestão. | `src/eventos/views/_painel.ts` | `tests/integration/painel-pagina.test.ts`: dono vê os 6 rótulos; B → 404 sem números | `feat(F07): painel na página de gestão` |
| 4 | XF-12/XF-13: vendas da vitrine e da API; "Vagas disponíveis" = `availableSeats`. | `tests/integration/xf-painel.test.ts` | teste verde | `test(F07): critérios cross-feature do painel` |
| 5 | Gates verdes; contrato executado pelo implementador (sem relatório); `specs/state.json` → `em_avaliacao`. | `specs/state.json` | `./scripts/gates.sh` exit 0 | `chore(F07): pronta para avaliação` |
