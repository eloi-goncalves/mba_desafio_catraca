# Plano — F06 Check-in

Branch `feat/F06-checkin` (wave W4, paralela à F07). Toque só em `src/checkin/`, `src/eventos/views/_checkin.ts`, `migrations/F06-*`, no registro em `src/app.ts` e em `tests/**/checkin*`.

| # | Etapa | Arquivos | Prova | Commit sugerido |
| --- | --- | --- | --- | --- |
| 1 | Migração `checked_in_at`. | `migrations/F06-001-checkin.sql` | migração aplica no `up` e nos gates | `feat(F06): registra momento do check-in` |
| 2 | `fazerCheckin` com a ordem de R10 e trava por evento. | `src/checkin/checkin.ts` | `tests/integration/checkin.test.ts`: as 5 mensagens; combinações (cancelado + pendente → "Evento cancelado"; outro evento + confirmado → inválido); status inalterado | `feat(F06): check-in na ordem de R10` |
| 3 | Concorrência: 10 check-ins simultâneos do mesmo código. | `tests/integration/checkin-concorrente.test.ts` | exatamente 1 "Entrada liberada" e 9 "Ingresso já utilizado" | `test(F06): check-in concorrente libera uma vez` |
| 4 | Rota `POST …/checkin` e parcial. | `src/checkin/rotas.ts`, `src/eventos/views/_checkin.ts`, `src/app.ts` | `tests/integration/checkin-rotas.test.ts`: dono → 200 com mensagem; B → 404; participante → 403; visitante → 303 | `feat(F06): formulário de check-in na página de gestão` |
| 5 | XF-09/XF-10 ponta a ponta (vitrine e API; `checkedIn` vira `true`). | `tests/integration/xf-checkin.test.ts` | teste verde | `test(F06): critérios cross-feature do check-in` |
| 6 | Gates verdes; contrato executado pelo implementador (sem relatório); `specs/state.json` → `em_avaliacao`. | `specs/state.json` | `./scripts/gates.sh` exit 0 | `chore(F06): pronta para avaliação` |
