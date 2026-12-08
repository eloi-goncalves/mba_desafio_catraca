# Contrato — F03 Gateway simulado

O avaliador executa todos os itens abaixo, na ordem, no commit avaliado, e registra a saída real de cada um. Antes da F04 não existe compra: as solicitações de pagamento são disparadas pela ferramenta de diagnóstico `src/gateway/cli.ts` **dentro do container do app**, e a resposta é entregue pelo **worker que o `./scripts/up.sh` iniciou** (a ferramenta só grava e observa).

## Pré-requisitos de ambiente

- Linux ou macOS (ou WSL2), Docker com **Compose v2**, `git`, `curl`, `node` (LTS; só para ler JSON no host em C-08).
- `CATRACA_PORT` e `COMPOSE_PROJECT_NAME` exportados; **`GATEWAY_DELAY_SCALE` não definido** (modo padrão) em todos os itens.
- Produto subido na raiz do worktree avaliado com `./scripts/up.sh`, **sem nenhuma variável além das duas acima**, antes de C-02. Todos os comandos rodam na raiz do worktree, no mesmo shell.
- Tempo total aproximado: 3 min (C-04 e C-07 esperam respostas de 30–40 s).

## Variáveis e preâmbulo

```sh
export CATRACA_PORT=${CATRACA_PORT:-8080} COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME:-catraca}
unset GATEWAY_DELAY_SCALE
WEB="http://localhost:$CATRACA_PORT"
J=$(mktemp -d)
sql() { docker compose exec -T db psql -U catraca -d catraca -tAc "$1"; }
gw() { docker compose exec -T app node src/gateway/cli.ts "$@"; }
campo() { sed -E "s/.*\"$1\":\"?([^\",}]*)\"?.*/\1/"; }
faixa() { ms=$(echo "$1" | campo atrasoMs); if [ "$ms" -ge "$2" ] && [ "$ms" -le "$3" ]; then echo "atrasoMs=$ms dentro de $2..$3"; else echo "FORA: atrasoMs=$ms"; fi; }
```

## Itens

| Item | Descrição | Resultado esperado |
| --- | --- | --- |
| C-01 | `./scripts/gates.sh` (inclui o teste unitário das faixas com escala 1 e os de worker com escala 0.01) | exit 0 e `GATES OK`; a saída lista os testes de `gateway` com `ok` |
| C-02 | Modo padrão sem chave: `compose.yaml` não define escala nem chave de pagamento; o worker subiu com escala 1 | `grep` vazio no `compose.yaml`; `printenv GATEWAY_DELAY_SCALE` no app falha; log `gateway simulado iniciado modo=padrao escala=1` |
| C-03 | XF-02 + finais `0001`/`0002` no produto subido pelo `up.sh` | `0001` → `"resultado":"approved"`; `0002` → `"declined"`; ambos `atrasoMs` entre 2000 e 5000; log do worker do app com `resposta entregue ticket=<id>` para cada um |
| C-04 | Finais `0003`/`0004` (lentos) | `0003` → `approved`, `0004` → `declined`; ambos `atrasoMs` entre 30000 e 40000 |
| C-05 | Qualquer outro final | `4000000000000005` e `4000000000009999` → `declined`, `atrasoMs` entre 2000 e 5000 |
| C-06 | Cartão inválido não grava solicitação; cartão completo nunca guardado | `123`, 15 dígitos, 17 dígitos e `400000000000000a` → exit 2 com `cartao_invalido`; contagem de `payment_requests` inalterada; colunas da tabela sem número completo (`last4` com 4 dígitos) |
| C-07 | Retorna sem esperar; entrega exatamente uma vez mesmo com reinício do app no meio do atraso | `--nao-esperar` volta em < 2 s com `"processado":false`; após `docker compose restart app` e 40 s, `consultar` → `"processado":true`, `approved`, `atrasoMs` entre 30000 e 40000 (contado desde a solicitação); exatamente **1** linha `resposta entregue ticket=<id>` no log |
| C-08 | O produto no modo padrão processa pagamento sem nenhuma chave | o serviço `app` só tem `DATABASE_URL,PARTNER_API_KEY,PORT,SESSION_SECRET,TZ` no ambiente (`docker compose config`); C-03 aprovado nessa configuração |

## Comandos

### C-01

```sh
./scripts/gates.sh > "$J/gates.log" 2>&1; echo "exit=$?"
grep -E '(ok|not ok) [0-9]+ - gateway' "$J/gates.log" | head -20; grep -E '^# (pass|fail)' "$J/gates.log"; tail -n 1 "$J/gates.log"
```

### C-02

```sh
grep -nE 'GATEWAY_DELAY_SCALE|PAYMENT|STRIPE|PAGARME|MERCADOPAGO' compose.yaml; echo "grep=$?"
docker compose exec -T app printenv GATEWAY_DELAY_SCALE; echo "printenv=$?"
docker compose logs app | grep -o 'gateway simulado iniciado modo=padrao escala=1[^"]*'
```

Esperado: `grep=1`; `printenv=1` (sem saída); a linha de log.

### C-03

```sh
R1=$(gw solicitar 4000000000000001); echo "$R1"; faixa "$R1" 2000 5000
R2=$(gw solicitar 4000000000000002); echo "$R2"; faixa "$R2" 2000 5000
for R in "$R1" "$R2"; do T=$(echo "$R" | campo ticketId); docker compose logs app | grep -c "resposta entregue ticket=$T "; done
```

Esperado: `R1` com `"final":"0001","resultado":"approved"` e `dentro de 2000..5000`; `R2` com `"final":"0002","resultado":"declined"` e dentro da faixa; `1` e `1`.

### C-04

```sh
gw solicitar 4000000000000003 > "$J/r3" & gw solicitar 4000000000000004 > "$J/r4" & wait
cat "$J/r3" "$J/r4"; faixa "$(cat "$J/r3")" 30000 40000; faixa "$(cat "$J/r4")" 30000 40000
```

Esperado: `0003` `approved`, `0004` `declined`, ambos `dentro de 30000..40000`.

### C-05

```sh
for c in 4000000000000005 4000000000009999; do R=$(gw solicitar $c); echo "$R"; faixa "$R" 2000 5000; done
```

Esperado: `"resultado":"declined"` e `dentro de 2000..5000` para os dois.

### C-06

```sh
ANTES=$(sql "select count(*) from payment_requests")
for c in 123 400000000000001 40000000000000011 400000000000000a; do gw solicitar "$c"; echo "exit=$?"; done
DEPOIS=$(sql "select count(*) from payment_requests"); echo "antes=$ANTES depois=$DEPOIS"
sql "select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_name='payment_requests'"
sql "select count(*) from payment_requests where last4 !~ '^[0-9]{4}\$'"
```

Esperado: `cartao_invalido` e `exit=2` nos quatro; `antes` = `depois`; colunas `id,ticket_id,last4,outcome,requested_at,respond_at,processed_at`; `0`.

### C-07

```sh
INI=$(date +%s)
R=$(gw solicitar 4000000000000003 --nao-esperar); FIM=$(date +%s); echo "$R"; echo "levou=$((FIM-INI))s"
T=$(echo "$R" | campo ticketId)
sleep 5; docker compose restart app
until curl -sf "$WEB/health" >/dev/null; do sleep 1; done
sleep 40
R=$(gw consultar "$T"); echo "$R"; faixa "$R" 30000 40000
docker compose logs app | grep -c "resposta entregue ticket=$T "
```

Esperado: `"processado":false` e `levou` ≤ 2 s; depois `"processado":true,"resultado":"approved"` e `dentro de 30000..40000`; `1`.

### C-08

```sh
docker compose config --format json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(Object.keys(JSON.parse(s).services.app.environment).sort().join(",")))'
```

Esperado: `DATABASE_URL,PARTNER_API_KEY,PORT,SESSION_SECRET,TZ` — só valores de desenvolvimento do produto (sessão e chave de parceiro), nenhuma variável de gateway ou de pagamento. Com C-03 aprovado nessa configuração, o pagamento foi processado sem chave.

Ao final: `./scripts/down.sh`.

## Mapeamento

| Critério do PRD | Itens |
| --- | --- |
| CA-F03-01 | C-03, C-01 |
| CA-F03-02 | C-04, C-01 |
| CA-F03-03 | C-05, C-01 |
| CA-F03-04 | C-06, C-01 |
| CA-F03-05 | C-07, C-01 |
| CA-F03-06 | C-02, C-08 |
| XF-02 (F03 ← F01) | C-02, C-03 |
| Gates (obrigatório) | C-01 |
