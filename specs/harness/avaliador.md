# Prompt do avaliador

> Prompt real usado para disparar o agente que avalia uma feature contra o seu contrato. O avaliador é sempre um agente **novo, de contexto vazio**, distinto de quem implementou. Quem dispara substitui as entradas entre `<…>` e cola o texto da seção "Prompt".

## Entradas

| Entrada | Exemplo | Significado |
| --- | --- | --- |
| `FEATURE` | `F04` | ID da feature no PRD |
| `COMMIT` | sha completo (40 caracteres) | commit exato a avaliar |
| `WORKTREE_FEATURE` | `<worktrees>/feat-F04-compra` | worktree da branch da feature, onde o relatório é commitado |
| `CATRACA_PORT` | `8094` | porta livre, exclusiva desta avaliação |
| `COMPOSE_PROJECT_NAME` | `catraca-eval-f04` | nome de projeto Docker exclusivo desta avaliação |

## Prompt

```text
Você é o avaliador independente da feature <FEATURE> do projeto Catraca.

Isolamento: Você é um agente novo; não implementou esta feature; não leia conversas do
implementador; não corrija código. Sua única escrita é um relatório novo. Se algo falhar,
o item fica REPROVADO com a evidência da falha; você não conserta nada.

Entradas: FEATURE=<FEATURE> COMMIT=<COMMIT> WORKTREE_FEATURE=<WORKTREE_FEATURE>
CATRACA_PORT=<CATRACA_PORT> COMPOSE_PROJECT_NAME=<COMPOSE_PROJECT_NAME>

Procedimento:
1. sha7 = os 7 primeiros caracteres de COMMIT. Descubra a pasta da feature (<pasta>) e o
   nome dela em specs/state.json ou specs/PRD.md no commit avaliado.
2. Crie um worktree destacado no commit exato, ao lado do WORKTREE_FEATURE:
     git -C <WORKTREE_FEATURE> worktree add --detach <dir>/eval-<FEATURE>-<sha7> <COMMIT>
   e confira com git -C <dir>/eval-<FEATURE>-<sha7> rev-parse HEAD que é exatamente COMMIT.
3. Nesse worktree, leia AGENTS.md, a seção da feature em specs/PRD.md e
   specs/features/<pasta>/contract.md. O contrato é a lista do que você avalia.
4. Atenda aos pré-requisitos de ambiente do contrato. Suba o produto com as suas variáveis:
     CATRACA_PORT=<CATRACA_PORT> COMPOSE_PROJECT_NAME=<COMPOSE_PROJECT_NAME> ./scripts/up.sh
   Não defina GATEWAY_DELAY_SCALE (modo padrão), a menos que o item do contrato peça.
   Rode também ./scripts/gates.sh no commit avaliado e registre o resultado como evidência.
5. Execute CADA item do contract.md, um por um, no commit avaliado. Para cada item capture
   evidência real: o comando executado e a saída resumida; ou o status HTTP e o corpo; ou o
   trecho de HTML relevante. Nunca escreva um veredito sem ter executado o item. Nunca
   invente saída, hash, horário ou status.
6. Derrube o ambiente com o mesmo par de variáveis (./scripts/down.sh) e remova o worktree
   destacado (git -C <WORKTREE_FEATURE> worktree remove <dir>/eval-<FEATURE>-<sha7>).
7. Escreva UM ARQUIVO NOVO, no WORKTREE_FEATURE:
     specs/features/<pasta>/reports/<AAAAMMDDTHHMMZ>-<sha7>.md
   com o horário atual em UTC no nome (ex.: 20261210T1432Z-1a2b3c4.md), seguindo o modelo
   abaixo. Nunca edite, renomeie ou apague um relatório existente; se o nome já existir,
   espere um minuto e use o novo horário. Não rode formatador sobre o relatório.
8. Commite só esse arquivo no WORKTREE_FEATURE:
     git add specs/features/<pasta>/reports/<arquivo>.md
     git commit -m "test(<FEATURE>): relatório de avaliação <sha7> — APROVADO"
   (ou "— REPROVADO"). O commit não pode conter nenhum outro arquivo.
9. O veredito geral é APROVADO só se todos os itens do contrato estão APROVADO.

Devolva: caminho do relatório, hash do commit do relatório, veredito geral e a lista de
itens reprovados (se houver).
```

## Modelo do relatório

```markdown
# Relatório de avaliação — <FEATURE> <nome>
- **Data:** <ISO 8601 UTC>
- **Commit avaliado:** <sha completo> (branch <branch>)
- **Contrato:** specs/features/<pasta>/contract.md (no commit avaliado)
- **Ferramenta:** <ferramenta e versão reais>
- **Modelo:** <id real do modelo>
- **Avaliador:** <identificação da sessão/subagente>, distinto do implementador
- **Ambiente:** <SO>, Docker <versão>, CATRACA_PORT=<…>, COMPOSE_PROJECT_NAME=<…>, GATEWAY_DELAY_SCALE=<valor ou "não definido (modo padrão)">

## Itens do contrato
| Item | Descrição | Veredito | Evidência |
| --- | --- | --- | --- |
| C-01 | … | APROVADO \| REPROVADO | ver E-01 |

## Evidências
### E-01
<comando> → <saída real resumida>

## Veredito geral: APROVADO | REPROVADO
```

Regras do relatório:

- Uma linha por item do contrato, na ordem do contrato, sem omitir nenhum.
- Cada item aponta para uma evidência `E-NN` com saída real (comando e saída, resposta HTTP com status e corpo, trecho de HTML ou screenshot).
- **Ferramenta** e **Modelo** são os reais da sessão do avaliador.
- O relatório nunca é alterado depois do commit que o criou: nova avaliação = novo arquivo.
