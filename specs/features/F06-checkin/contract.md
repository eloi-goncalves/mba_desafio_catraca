# Contrato — F06 Check-in

O avaliador executa todos os itens abaixo, na ordem, no commit avaliado, e registra a saída real de cada um.

## Pré-requisitos de ambiente

- Linux ou macOS (ou WSL2), Docker com Compose v2, `git`, `curl`, `xargs` com `-P`, `node` (LTS, só para datas no host).
- `CATRACA_PORT` e `COMPOSE_PROJECT_NAME` exportados; `GATEWAY_DELAY_SCALE` **não definido** (modo padrão).
- Produto subido com `./scripts/up.sh` na raiz do worktree avaliado antes de C-02. Todos os comandos rodam na raiz do worktree, no mesmo shell.
- C-05 prepara "evento cancelado" com `UPDATE` SQL explícito (a interface de cancelamento é da F08): é preparação, não o que se avalia.

## Variáveis e preâmbulo

```sh
export CATRACA_PORT=${CATRACA_PORT:-8080} COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME:-catraca}
unset GATEWAY_DELAY_SCALE
WEB="http://localhost:$CATRACA_PORT"; API="$WEB"; KEY="catraca-parceiro-dev"
J=$(mktemp -d); RUN=$(date +%s)
sql() { docker compose exec -T db psql -U catraca -d catraca -tAc "$1"; }
dia() { node -e 'const d=new Date(Date.now()+Number(process.argv[1])*864e5);console.log(d.toISOString().slice(0,10)+"T20:00")' "$1"; }
entrar() { curl -s -o /dev/null -w '%{http_code}\n' -c "$J/$1.jar" -b "$J/$1.jar" -X POST "$WEB/entrar" --data-urlencode "email=$2" --data-urlencode "senha=$3"; }
criar() { curl -s -o "$J/criar.html" -w '%{http_code} %{redirect_url}\n' -b "$J/$1.jar" -X POST "$WEB/organizador/eventos/novo" \
  --data-urlencode "nome=$2" --data-urlencode "inicio=$(dia 30)" --data-urlencode "local=Bar do Contrato" \
  --data-urlencode "lotacao=$3" --data-urlencode "preco=$4" | sed 's#http[^ ]*/##'; }
idde() { echo "$1" | awk '{print $2}'; }
publicar() { curl -s -o /dev/null -w '%{http_code}\n' -b "$J/$1.jar" -X POST "$WEB/organizador/eventos/$2/publicar"; }
evento() { E=$(idde "$(criar "${4:-a}" "$1" "$2" "$3")"); publicar "${4:-a}" "$E" >/dev/null; echo "$E"; }   # evento NOME LOTACAO PRECO [JAR]
comprar() { curl -s -o "$J/compra.html" -w '%{http_code}\n' -b "$J/$1.jar" -X POST "$WEB/eventos/$2/comprar" --data-urlencode "cartao=$3"; }
codigo_de() { curl -s -b "$J/$1.jar" "$WEB/meus-ingressos" | grep 'class="ingresso"' | grep "data-evento=\"$2\"" | sed -E 's/.*<td class="codigo">([^<]*)<.*/\1/'; }
# api_comprar EVENTO CARTAO → JSON e status; campo NOME extrai do JSON
api_comprar() { curl -s -w ' %{http_code}\n' -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' \
  -d "{\"buyerEmail\":\"contrato.$RUN@example.com\",\"cardNumber\":\"$2\"}"; }
campo() { sed -E "s/.*\"$1\":\"?([^\",}]*)\"?.*/\1/"; }
ticket() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$1"; }
lista() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"; }
gestao() { curl -s -w '\nHTTP %{http_code}\n' -b "$J/$1.jar" "$WEB/organizador/eventos/$2"; }
# checkin JAR EVENTO CODIGO → "HTTP <status> | <mensagem>"
checkin() { curl -s -o "$J/ck.html" -w '%{http_code}' -b "$J/$1.jar" -X POST "$WEB/organizador/eventos/$2/checkin" --data-urlencode "codigo=$3" \
  | sed 's/^/HTTP /'; printf ' | %s\n' "$(grep -o '<p class="checkin-resultado">[^<]*' "$J/ck.html" | sed 's/.*>//')"; }
# painel JAR EVENTO → "confirmados=… pendentes=… checkins=… vagas=… receita=… estornados=…"
painel() { curl -s -b "$J/$1.jar" "$WEB/organizador/eventos/$2" | grep -o 'data-painel="[a-z]*">[^<]*' | sed -E 's/data-painel="([a-z]*)">/\1=/' | tr '\n' ' '; echo; }
entrar a organizador.a@catraca.local catraca123
entrar b organizador.b@catraca.local catraca123
entrar s participante@catraca.local catraca123
```

Esperado no preâmbulo: `303` três vezes.

## Itens

| Item | Descrição | Resultado esperado |
| --- | --- | --- |
| C-01 | `./scripts/gates.sh` | exit 0; a saída inclui os testes de check-in (ordem de R10 e concorrente) com `ok` |
| C-02 | XF-09/CA-F06-05/04: código da vitrine confirmado | 1º envio `HTTP 200 \| Entrada liberada`; 2º `HTTP 200 \| Ingresso já utilizado` |
| C-03 | XF-09/CA-F06-03: código pendente (vitrine, `0003`) e recusado (`0002`) | `HTTP 200 \| Ingresso não confirmado` nos dois |
| C-04 | XF-10/CA-F06-01: código vendido pela API; inexistente; de outro evento | código da API confirmado → `Entrada liberada` e o ticket com `"status":"confirmed"` e `"checkedIn":true`; `ZZZZZZZZ` → `Ingresso inválido para este evento`; código de um evento de B no evento de A → `Ingresso inválido para este evento` |
| C-05 | CA-F06-02/06: evento cancelado (preparado por SQL) | o campo continua na página (`1`); código pendente do próprio evento → `Evento cancelado` (não "Ingresso não confirmado"); `ZZZZZZZZ` → `Ingresso inválido para este evento` |
| C-06 | CA-F06-06: 10 envios simultâneos do mesmo código confirmado | exatamente `1 Entrada liberada` e `9 Ingresso já utilizado` |
| C-07 | XF-08/CA-F06-07: só o dono faz check-in | B: nome do evento `0` vezes na página e `HTTP 404`; POST de B `HTTP 404` sem mensagem e o ticket continua `checkedIn` `false`; participante `403`; visitante `303` |

## Comandos

### C-01

```sh
./scripts/gates.sh; echo "exit=$?"
```

### C-02

```sh
E=$(evento "Check-in C02 $RUN" 5 30)
comprar s "$E" 4000000000000001; sleep 6
C=$(codigo_de s "$E"); echo "$C"
checkin a "$E" "$C"; checkin a "$E" "$C"
```

### C-03

```sh
E=$(evento "Check-in C03 $RUN" 5 30)
comprar s "$E" 4000000000000003; sleep 1; checkin a "$E" "$(codigo_de s "$E")"
E2=$(evento "Check-in C03b $RUN" 5 30)
comprar s "$E2" 4000000000000002; sleep 6; checkin a "$E2" "$(codigo_de s "$E2")"
```

### C-04

```sh
E=$(evento "Check-in C04 $RUN" 5 30)
R=$(api_comprar "$E" 4000000000000001); T=$(echo "$R" | campo ticketId); C=$(echo "$R" | campo code); sleep 6
checkin a "$E" "$C"; ticket "$T"; echo
checkin a "$E" ZZZZZZZZ
EB=$(evento "Check-in C04 B $RUN" 1 20 b); CB=$(api_comprar "$EB" 4000000000000001 | campo code)
checkin a "$E" "$CB"
```

### C-05

```sh
E=$(evento "Check-in C05 $RUN" 5 30)
C=$(api_comprar "$E" 4000000000000003 | campo code)
sql "UPDATE events SET status='cancelled' WHERE id='$E'"
gestao a "$E" | grep -c 'name="codigo"'
checkin a "$E" "$C"; checkin a "$E" ZZZZZZZZ
```

### C-06

```sh
E=$(evento "Check-in C06 $RUN" 5 30)
C=$(api_comprar "$E" 4000000000000001 | campo code); sleep 6
seq 10 | xargs -P 10 -I{} curl -s -b "$J/a.jar" -X POST "$WEB/organizador/eventos/$E/checkin" --data-urlencode "codigo=$C" \
  | grep -o '<p class="checkin-resultado">[^<]*' | sed 's/.*>//' | sort | uniq -c
```

### C-07

```sh
E=$(evento "Segredo C07 $RUN" 5 30)
R=$(api_comprar "$E" 4000000000000001); T=$(echo "$R" | campo ticketId); C=$(echo "$R" | campo code); sleep 6
gestao b "$E" | grep -c "Segredo C07 $RUN"; gestao b "$E" | tail -1
checkin b "$E" "$C"; ticket "$T" | campo checkedIn
curl -s -o /dev/null -w '%{http_code}\n' -b "$J/s.jar" -X POST "$WEB/organizador/eventos/$E/checkin" --data-urlencode "codigo=$C"
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$WEB/organizador/eventos/$E/checkin" --data-urlencode "codigo=$C"
```

Esperado: `0`; `HTTP 404`; `HTTP 404 | ` (sem mensagem); `false`; `403`; `303`.

Ao final: `./scripts/down.sh`.

## Mapeamento

| Critério do PRD | Itens |
| --- | --- |
| CA-F06-01 | C-04 |
| CA-F06-02 | C-05 |
| CA-F06-03 | C-03 |
| CA-F06-04 | C-02 |
| CA-F06-05 | C-02, C-04 |
| CA-F06-06 | C-05, C-06, C-01 |
| CA-F06-07 | C-07 |
| XF-08 (F06 ← F02) | C-07 |
| XF-09 (F06 ← F04) | C-02, C-03 |
| XF-10 (F06 ← F05) | C-04 |
| Gates (obrigatório) | C-01 |
