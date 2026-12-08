# Contrato — F08 Cancelamento

O avaliador executa todos os itens abaixo, na ordem, no commit avaliado, e registra a saída real de cada um.

## Pré-requisitos de ambiente

- Linux ou macOS (ou WSL2), Docker com Compose v2, `git`, `curl`, `xargs` com `-P`, `node` (LTS, só para datas no host e JSON).
- `CATRACA_PORT` e `COMPOSE_PROJECT_NAME` exportados; `GATEWAY_DELAY_SCALE` **não definido** (modo padrão). C-03 espera 45 s pela resposta tardia.
- Produto subido com `./scripts/up.sh` na raiz do worktree avaliado antes de C-02. Nenhum estado é preparado por SQL: tudo pela interface e pela API.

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

Auxiliares deste contrato:

```sh
cancelar() { curl -s -o /dev/null -w '%{http_code}\n' -b "$J/$1.jar" -X POST "$WEB/organizador/eventos/$2/cancelar"; }
status_t() { ticket "$1" | campo status; }
na_lista() { lista | grep -c "\"$1\""; }
```

## Itens

| Item | Descrição | Resultado esperado |
| --- | --- | --- |
| C-01 | `./scripts/gates.sh` | exit 0; a saída inclui os testes de cancelamento (resposta tardia e concorrente) com `ok` |
| C-02 | CA-F08-01/02, XF-17: cancelar E com T5 (`0003`, pendente) e T6 (`0001`, confirmado) | `cancelar` → `303`; em até 10 s: T6 `refunded`, T5 `cancelled`; E fora da listagem (`0`); compra pela API → `{"error":"event_not_available"} 404` |
| C-03 | XF-15/CA-F08-03: 45 s após a compra de T5, a resposta tardia não muda | T5 `cancelled`; T6 `refunded` |
| C-04 | XF-14/CA-F08-04/05: vitrine e bloqueio | vitrine sem o nome (`0`); detalhe `404`; página de gestão: `0` forms de editar/publicar/cancelar e "Evento cancelado" presente; POST `editar` e `publicar` → `409`, nome inalterado; cancelar de novo → `409` |
| C-05 | XF-16: ingressos da vitrine e "Meus ingressos" | participante com 1 confirmado e 1 pendente; após cancelar: rótulos `estornado` e `cancelado`; compra pela vitrine → `404` |
| C-06 | XF-18: check-in em evento cancelado | código de T6 (estornado) → `Evento cancelado`; `ZZZZZZZZ` → `Ingresso inválido para este evento` |
| C-07 | XF-19: painel após cancelamento | `confirmados=0 pendentes=0 checkins=0 vagas=0 receita=R$ 0,00 estornados=1` |
| C-08 | CA-F08-01/07: rascunho não oferece cancelamento; outro organizador não cancela | rascunho: `0` forms de cancelar e POST → `409`; B cancelando evento de A → `404` e evento continua na listagem (`1`) |
| C-09 | CA-F08-06: 30 compras pela API em paralelo com o cancelamento | nenhum ingresso `pending`/`confirmed` no evento (contagem `0` via API) e todas as respostas são `202` ou `404`/`409` |

## Comandos

### C-01

```sh
./scripts/gates.sh; echo "exit=$?"
```

### C-02

```sh
E=$(evento "Cancelar C02 $RUN" 5 50)
R5=$(api_comprar "$E" 4000000000000003); T5=$(echo "$R5" | campo ticketId); T5_EM=$(date +%s)
R6=$(api_comprar "$E" 4000000000000001); T6=$(echo "$R6" | campo ticketId); C6=$(echo "$R6" | campo code)
sleep 6; status_t "$T6"; status_t "$T5"
cancelar a "$E"; sleep 10
status_t "$T6"; status_t "$T5"; na_lista "$E"; api_comprar "$E" 4000000000000001
```

Esperado: `confirmed`, `pending`; `303`; `refunded`, `cancelled`, `0`, `{"error":"event_not_available"} 404`. O cancelamento acontece antes de 30 s da compra de T5.

### C-03

```sh
sleep $((45 - ($(date +%s) - T5_EM))); status_t "$T5"; status_t "$T6"
```

### C-04

```sh
curl -s "$WEB/" | grep -c "Cancelar C02 $RUN"; curl -s -o /dev/null -w '%{http_code}\n' "$WEB/eventos/$E"
gestao a "$E" | grep -c -e '/editar"' -e '/publicar"' -e '/cancelar"'; gestao a "$E" | grep -c 'Evento cancelado'
curl -s -o /dev/null -w '%{http_code}\n' -b "$J/a.jar" -X POST "$WEB/organizador/eventos/$E/editar" \
  --data-urlencode "nome=Alterado $RUN" --data-urlencode "inicio=$(dia 30)" --data-urlencode "local=X" --data-urlencode "lotacao=5" --data-urlencode "preco=50"
publicar a "$E"; cancelar a "$E"; sql "SELECT name, status FROM events WHERE id='$E'"
```

Esperado: `0`; `404`; `0`; `1` ou mais; `409`; `409`; `409`; `Cancelar C02 <RUN>|cancelled`.

### C-05

```sh
E=$(evento "Cancelar C05 $RUN" 5 40)
comprar s "$E" 4000000000000001; sleep 6; comprar s "$E" 4000000000000003; sleep 1
cancelar a "$E"; sleep 2
curl -s -b "$J/s.jar" "$WEB/meus-ingressos" | grep "data-evento=\"$E\"" | grep -o '<td class="status">[^<]*' | sed 's/.*>//' | sort
comprar s "$E" 4000000000000001
```

Esperado: `cancelado`, `estornado`; `404`.

### C-06

```sh
checkin a "$E" "$(codigo_de s "$E" | head -1)"
E=$(sql "SELECT id FROM events WHERE name='Cancelar C02 $RUN'"); checkin a "$E" "$C6"; checkin a "$E" ZZZZZZZZ
```

Esperado: `HTTP 200 | Evento cancelado` (código de C-05 e C6) e `HTTP 200 | Ingresso inválido para este evento`.

### C-07

```sh
painel a "$E"
```

### C-08

```sh
ER=$(idde "$(criar a "Rascunho C08 $RUN" 5 10)")
gestao a "$ER" | grep -c '/cancelar"'; cancelar a "$ER"
EP=$(evento "Publicado C08 $RUN" 5 10); cancelar b "$EP"; na_lista "$EP"
```

Esperado: `0`; `409`; `404`; `1`.

### C-09

```sh
E=$(evento "Corrida C09 $RUN" 5 10)
( seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w '%{http_code}\n' -X POST "$API/api/partner/events/$E/purchases" \
    -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d '{"buyerEmail":"corrida{}@example.com","cardNumber":"4000000000000001"}' > "$J/c09.txt" ) &
sleep 0.2; cancelar a "$E"; wait; sleep 6
sort "$J/c09.txt" | uniq -c
sql "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('pending','confirmed')"
```

Esperado: só `202`, `404` e `409` na contagem; `0`.

Ao final: `./scripts/down.sh`.

## Mapeamento

| Critério do PRD | Itens |
| --- | --- |
| CA-F08-01 | C-02, C-04, C-08 |
| CA-F08-02 | C-02, C-05 |
| CA-F08-03 | C-03, C-01 |
| CA-F08-04 | C-02, C-04, C-05 |
| CA-F08-05 | C-04 |
| CA-F08-06 | C-09, C-01 |
| CA-F08-07 | C-08 |
| XF-14 (F08 ← F02) | C-04 |
| XF-15 (F08 ← F03) | C-03 |
| XF-16 (F08 ← F04) | C-05 |
| XF-17 (F08 ← F05) | C-02 |
| XF-18 (F08 ← F06) | C-06 |
| XF-19 (F08 ← F07) | C-07 |
| Gates (obrigatório) | C-01 |
