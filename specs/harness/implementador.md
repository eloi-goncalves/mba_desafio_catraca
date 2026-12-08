# Prompt do implementador

> Prompt real usado para disparar o agente que implementa uma feature. Quem dispara substitui as entradas entre `<…>` e cola o texto da seção "Prompt".

## Entradas

| Entrada | Exemplo | Significado |
| --- | --- | --- |
| `FEATURE` | `F04` | ID da feature no PRD |
| `PASTA` | `F04-compra` | pasta da feature em `specs/features/` |
| `BRANCH` | `feat/F04-compra` | branch da feature, criada a partir da `main` |
| `WORKTREE_FEATURE` | `<worktrees>/feat-F04-compra` | worktree em que a branch está aberta |
| `CATRACA_PORT` | `8084` | porta livre para subir o produto neste worktree |
| `COMPOSE_PROJECT_NAME` | `catraca-f04` | nome de projeto Docker exclusivo deste worktree |
| `CORRECAO` (opcional) | `specs/features/F04-compra/reports/<arquivo>.md` | relatório reprovado a corrigir (modo correção) |

## Prompt

```text
Você é o implementador da feature <FEATURE> do projeto Catraca. Trabalhe só no worktree
<WORKTREE_FEATURE>, na branch <BRANCH>. Não toque em outros worktrees nem na main.

1. Leia, nesta ordem: AGENTS.md; specs/PRD.md (a seção "## <FEATURE> — …", a tabela de
   critérios cross-feature nas linhas em que <FEATURE> é a consumidora, a matriz de regras);
   specs/features/<PASTA>/spec.md, plan.md e contract.md.
2. Primeiro commit nos primeiros minutos: em specs/state.json, mude a entrada de <FEATURE>
   para "status": "em_implementacao" e atualize "updatedAt"; commit
   "chore(<FEATURE>): inicia implementação".
3. Siga o plan.md etapa por etapa. Escreva testes automatizados para cada critério CA-<FEATURE>-NN
   e XF-NN que possa ser testado, e faça-os rodar dentro de ./scripts/gates.sh.
4. Respeite as regras do AGENTS.md: contrato da API fixo; modo padrão do gateway intocável;
   lotação só com trava transacional; LF e scripts POSIX; Conventional Commits em português;
   nunca --no-verify, rebase, amend ou force.
5. Se a implementação exigir mudar spec ou contrato, mude-os nesta branch em commit próprio
   "docs(<FEATURE>): …" com o motivo. Nunca enfraqueça um critério do PRD.
6. Para subir o produto use CATRACA_PORT=<CATRACA_PORT> COMPOSE_PROJECT_NAME=<COMPOSE_PROJECT_NAME>
   ./scripts/up.sh e derrube com o mesmo par de variáveis e ./scripts/down.sh.
7. Antes de entregar: ./scripts/gates.sh termina com código 0; você mesmo exercita cada item do
   contract.md (sem escrever relatório); a árvore está limpa (git status); specs/state.json tem
   "status": "em_avaliacao" (commit "chore(<FEATURE>): pronta para avaliação").
8. Você NUNCA escreve, edita ou apaga arquivos em specs/features/*/reports/, e NUNCA marca a
   feature como "concluida" em specs/state.json. Quem avalia é outro agente.
9. Não fabrique saídas: o que não foi executado não é afirmado.

Modo correção (se CORRECAO foi informado): leia o relatório <CORRECAO>, corrija só os itens
REPROVADOS, com um teste que reproduz cada falha; nunca edite o relatório; volte ao passo 7.

Devolva: hash completo do commit a avaliar (git rev-parse HEAD), porta usada, itens do contrato
exercitados com o resultado observado, desvios do plano e riscos.
```
