# Catraca

MVP de venda de ingressos para eventos pequenos (vitrine, compra com gateway simulado assíncrono, API de parceiros, check-in, painel e cancelamento), construído por agentes feature a feature e com cada feature aprovada por um avaliador independente.

## Como rodar

Requisitos no host: Docker (com Compose v2), Git e Node.js LTS. Nada mais é instalado no host: dependências, migrações e seed rodam dentro dos containers.

```sh
./scripts/up.sh      # build da imagem, migrações, seed; retorna com o produto saudável
./scripts/down.sh    # derruba tudo o que a subida iniciou (os dados do banco persistem)
./scripts/gates.sh   # lint (eslint), tipos (tsc --noEmit) e testes (node --test) num projeto Docker separado
./scripts/burst.sh <eventId> [n]   # n (padrão 30) compras simultâneas pela API de parceiros; conta os status HTTP
```

- Endereço: `http://localhost:8080` (produto e API de parceiros no mesmo endereço). `GET /health` → `{"status":"ok"}`.
- Variáveis opcionais: `CATRACA_PORT` (padrão `8080`) e `COMPOSE_PROJECT_NAME` (padrão `catraca`) para subir uma segunda cópia em paralelo, ex.: `CATRACA_PORT=18082 COMPOSE_PROJECT_NAME=catraca-f02 ./scripts/up.sh` (derrube com as mesmas variáveis).
- Nenhum `.env` é necessário; o banco não publica porta no host.

## Endereços

- Produto (`$WEB`): `http://localhost:8080` — vitrine em `/`, cadastro em `/cadastro`, login em `/entrar`, "Meus ingressos" em `/meus-ingressos`, área do organizador em `/organizador/eventos` (página de gestão de cada evento em `/organizador/eventos/<id>`).
- API de parceiros (`$API`): `http://localhost:8080` (rotas `/api/partner/*`, cabeçalho `X-Api-Key`).

## Credenciais de desenvolvimento

Criadas pela seed (idempotente: roda a cada subida sem duplicar). Não são segredos.

| Conta | E-mail | Senha |
| --- | --- | --- |
| Organizador A | `organizador.a@catraca.local` | `catraca123` |
| Organizador B | `organizador.b@catraca.local` | `catraca123` |
| Participante | `participante@catraca.local` | `catraca123` |

Chave de desenvolvimento da API de parceiros: `catraca-parceiro-dev` (cabeçalho `X-Api-Key`; rotas em `/api/partner/*`, ex.: `curl -s -H "X-Api-Key: catraca-parceiro-dev" http://localhost:8080/api/partner/events`). Novos participantes se cadastram em `/cadastro`; organizadores existem só pela seed.

## Mapa dos artefatos

| Artefato | Caminho |
| --- | --- |
| PRD (features, provê/consome, grafo, waves, critérios, cross-feature, fora de escopo) | [`specs/PRD.md`](specs/PRD.md) |
| Spec, plano, contrato e relatórios de cada feature | `specs/features/F0N-<slug>/` → `spec.md`, `plan.md`, `contract.md`, `reports/` |
| Pastas das features | [F01-contas](specs/features/F01-contas), [F02-eventos](specs/features/F02-eventos), [F03-gateway](specs/features/F03-gateway), [F04-compra](specs/features/F04-compra), [F05-api-parceiros](specs/features/F05-api-parceiros), [F06-checkin](specs/features/F06-checkin), [F07-painel](specs/features/F07-painel), [F08-cancelamento](specs/features/F08-cancelamento) |
| Arquivo de estado (status e relatório mais recente por feature) | [`specs/state.json`](specs/state.json) |
| Porta de entrada dos agentes | [`AGENTS.md`](AGENTS.md) (`CLAUDE.md` aponta para ele) |
| Prompts do implementador e do avaliador | [`specs/harness/implementador.md`](specs/harness/implementador.md), [`specs/harness/avaliador.md`](specs/harness/avaliador.md) |

PRs da wave paralela W1 (F02 ∥ F03, implementadas ao mesmo tempo em branches/worktrees separados):

- F02 Eventos: https://github.com/eloi-goncalves/mba_desafio_catraca/pull/5
- F03 Gateway simulado: https://github.com/eloi-goncalves/mba_desafio_catraca/pull/4

PRs da wave paralela W4 (F06 ∥ F07, também implementadas ao mesmo tempo):

- F06 Check-in: https://github.com/eloi-goncalves/mba_desafio_catraca/pull/8
- F07 Painel: https://github.com/eloi-goncalves/mba_desafio_catraca/pull/9

## Decisões

- **Stack:** Node.js 24 + TypeScript executado direto pelo Node (type stripping, sem build), Fastify com HTML renderizado no servidor e PostgreSQL 17, tudo em Docker Compose. Motivo: o avaliador só tem Docker, Git e Node; um único runtime, sem front-end separado, e um banco com transações e travas de linha reais para R07.
- **R07 sob concorrência:** toda compra (vitrine e API), edição de lotação e cancelamento abre uma transação, trava a linha do evento com `SELECT … FOR UPDATE` e, dentro dela, conta pendentes + confirmados antes de inserir o ingresso. Compras simultâneas do mesmo evento são serializadas pela trava, então as vagas ocupadas nunca passam da lotação. Prova: testes de integração com rajadas concorrentes (`tests/integration/compra-concorrente.test.ts`, `parceiros-rajada.test.ts`) e `./scripts/burst.sh <eventId>` (30 compras simultâneas → 5×202 e 25×409 com lotação 5).
- **Gateway assíncrono:** a compra grava o ingresso `pending` e uma solicitação ao gateway (com o resultado e o instante de resposta sorteado na faixa do final do cartão) e responde na hora. Um worker no próprio processo consulta periodicamente as solicitações vencidas (`FOR UPDATE SKIP LOCKED`) e entrega a resposta, que só altera ingressos ainda `pending` (`WHERE status='pending'`); por isso resposta que chega depois de um cancelamento não muda nada. As solicitações ficam no banco e sobrevivem a reinício. `GATEWAY_DELAY_SCALE` encurta os atrasos só no projeto de gates; o modo padrão segue a lista de tempos do enunciado e não usa chave nenhuma.
- **Avaliação isolada do implementador:** cada feature foi implementada por um subagente e avaliada por outro subagente novo, de contexto vazio, com o prompt de `specs/harness/avaliador.md`, sobre o commit exato, num worktree destacado e com porta/projeto Docker próprios. O avaliador grava um relatório novo em `reports/` (data, commit, ferramenta, modelo, veredito por item com evidência), commitado sozinho e nunca alterado; reprovação gera correção e novo relatório.
