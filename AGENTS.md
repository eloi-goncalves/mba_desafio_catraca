# AGENTS.md — Catraca

Porta de entrada dos agentes deste repositório. Leia este arquivo inteiro antes de qualquer tarefa.

## Propósito

A Catraca é um MVP de venda de ingressos para eventos pequenos: vitrine, compra com gateway de pagamento simulado e assíncrono, API de parceiros, check-in, painel e cancelamento. O produto é construído por agentes, feature por feature, seguindo o PRD (`specs/PRD.md`); cada feature é aprovada por um avaliador independente antes de entrar na `main`.

## Comandos

| Comando | O que faz | Disponível |
| --- | --- | --- |
| `./scripts/up.sh` | sobe tudo a partir de um clone limpo (build, migrações, seed) em `http://localhost:${CATRACA_PORT:-8080}` | disponível |
| `./scripts/down.sh` | derruba tudo o que a subida iniciou (sem apagar dados; a seed roda de novo sem erro) | disponível |
| `./scripts/gates.sh` | roda os gates: lint, checagem de tipos e testes automatizados, num projeto Docker separado | disponível |
| `./scripts/burst.sh <eventId> [n]` | dispara `n` (padrão 30) compras simultâneas pela API de parceiros e conta os status HTTP | a partir da F05 |

Os comandos rodam com `sh` em Linux ou macOS com Docker, Git e Node.js LTS; nada além disso no host (sem `make`). Variáveis aceitas:

- `CATRACA_PORT` (padrão `8080`) e `COMPOSE_PROJECT_NAME` (padrão `catraca`): use valores próprios ao subir em worktrees paralelos ou durante uma avaliação; nunca mude os padrões.
- `GATEWAY_DELAY_SCALE`: só o projeto de gates a define para encurtar os atrasos do gateway. O modo padrão (sem a variável) segue a lista de tempos do gateway e é o que o avaliador usa.

Código: `src/` (um diretório por feature, rotas registradas em `src/app.ts`), migrações em `migrations/F0N-NNN-<descricao>.sql`, testes em `tests/{unit,integration}/*.test.ts` com `node:test` (helpers em `tests/helpers/`: `prepararBanco`, `appDeTeste`, `entrar`, `cadastrar`). Os testes de integração usam o Postgres do projeto de gates; rode-os por `./scripts/gates.sh`.

## Regras do projeto

1. **Contrato da API de parceiros é fixo:** rotas, campos, status HTTP, códigos de erro e a ordem de validação (401 → 422 → 404 → 409) estão em `specs/PRD.md` (F05). Não mude.
2. **Modo padrão do gateway é intocável:** os finais de cartão e as faixas de tempo do gateway simulado não mudam; atraso configurável só fora do modo padrão. Nenhuma chave real de pagamento.
3. **Lotação (R07) só com trava transacional:** toda compra, edição de lotação e cancelamento trava a linha do evento na mesma transação em que conta as vagas ocupadas. Nada de checar vaga fora da transação.
4. **Relatórios de avaliação são imutáveis:** cada avaliação gera **um arquivo novo** em `specs/features/<pasta>/reports/`; um relatório commitado nunca é editado, renomeado, apagado ou reformatado. Correção gera relatório novo.
5. **Nenhum formatador ou linter toca `specs/features/*/reports/`:** essa pasta fica excluída de toda configuração de formatação e lint.
6. **Quem implementa não avalia:** o implementador nunca escreve relatório de avaliação nem marca a feature como `concluida` em `specs/state.json`. A avaliação é de um agente novo, de contexto separado (`specs/harness/avaliador.md`).
7. **Commits:** Conventional Commits em português (ex.: `feat(F04): reserva de vaga com trava por evento`), atômicos. Nunca `--no-verify`, rebase, amend, squash local ou force push sobre commits existentes.
8. **Mudanças por branch e PR:** toda mudança entra na `main` por PR, a partir de uma branch criada da `main` (`feat/<pasta>` para features). Para trazer a `main` para a branch, use merge, nunca rebase.
9. **Portabilidade:** arquivos com fim de linha LF; scripts POSIX `sh` com bit executável; nenhum caminho absoluto de máquina.
10. **Segredos:** nada de `.env` versionado nem chave real. Credenciais da seed e chave de parceiro são valores de desenvolvimento documentados no `README.md`.
11. **Spec acompanha o código:** se a implementação exigir mudar spec ou contrato, mude-os na mesma branch, em commit próprio `docs(<F>): …`, explicando o motivo. Nunca enfraqueça um critério do PRD.

## Mapa dos artefatos

| Artefato | Caminho |
| --- | --- |
| PRD (features, provê/consome, grafo, waves, critérios, cross-feature, fora de escopo) | `specs/PRD.md` |
| Pasta de cada feature: spec, plano, contrato e relatórios de avaliação | `specs/features/F0N-<slug>/` (`spec.md`, `plan.md`, `contract.md`, `reports/`) |
| Arquivo de estado (status e relatório mais recente por feature) | `specs/state.json` |
| Prompt do implementador | `specs/harness/implementador.md` |
| Prompt do avaliador (isolamento e formato do relatório) | `specs/harness/avaliador.md` |
| Como rodar, endereços, credenciais, decisões | `README.md` |
| Instruções para Claude Code (aponta para este arquivo) | `CLAUDE.md` |

Pastas das features: `F01-contas`, `F02-eventos`, `F03-gateway`, `F04-compra`, `F05-api-parceiros`, `F06-checkin`, `F07-painel`, `F08-cancelamento`.

## Fluxo de trabalho por feature

1. **Spec** (`spec.md`): decisões técnicas da feature, a partir da seção dela no PRD.
2. **Plano** (`plan.md`): etapas de implementação.
3. **Contrato** (`contract.md`): pré-requisitos de ambiente, itens verificáveis por comando ou efeito observável e o mapeamento de cada critério `CA-F0N-NN` e `XF-NN` da feature para pelo menos um item.
4. **Implementação:** na branch `feat/<pasta>`, num worktree próprio, seguindo `specs/harness/implementador.md`; termina com `./scripts/gates.sh` verde e `specs/state.json` em `em_avaliacao`.
5. **Avaliação independente:** agente novo, de contexto vazio, com `specs/harness/avaliador.md`, avalia o commit exato e grava um relatório novo. Item reprovado volta para correção e para uma nova avaliação.
6. **PR:** com o relatório mais recente aprovando tudo, `specs/state.json` vai para `concluida` (com `latestReport`) e a branch entra na `main` por PR com merge commit.

Status em `specs/state.json`: `planejada` → `em_implementacao` → `em_avaliacao` → `reprovada` (volta para `em_implementacao`) ou `concluida`.
