# Contrato — F05 API de parceiros

O avaliador executa todos os itens abaixo, na ordem, no commit avaliado, e registra a saída real de cada um (status HTTP e corpo).

## Pré-requisitos de ambiente

- Linux ou macOS (ou WSL2), Docker com **Compose v2**, `git`, `curl`, `node` (LTS; gera datas e lê JSON no host), `xargs` com `-P`.
- `CATRACA_PORT` e `COMPOSE_PROJECT_NAME` exportados; **`GATEWAY_DELAY_SCALE` não definido** (modo padrão).
- Produto subido na raiz do worktree avaliado com `./scripts/up.sh` antes de C-02. Todos os comandos rodam na raiz do worktree, no mesmo shell.
- Cada item cria os próprios eventos (sufixo `$RUN`). C-05 prepara um evento cancelado por `UPDATE` SQL (o cancelamento pela interface é da F08).

## Variáveis e preâmbulo

```sh
export CATRACA_PORT=${CATRACA_PORT:-8080} COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME:-catraca}
unset GATEWAY_DELAY_SCALE
WEB="http://localhost:$CATRACA_PORT"; API="$WEB"; KEY="catraca-parceiro-dev"
export API KEY
J=$(mktemp -d); RUN=$(date +%s)
sql() { docker compose exec -T db psql -U catraca -d catraca -tAc "$1"; }
dia() { node -e 'const d=new Date(Date.now()+Number(process.argv[1])*864e5);console.log(d.toISOString().slice(0,10)+"T20:00")' "$1"; }
entrar() { curl -s -o /dev/null -w '%{http_code}\n' -c "$J/$1.jar" -b "$J/$1.jar" -X POST "$WEB/entrar" --data-urlencode "email=$2" --data-urlencode "senha=$3"; }
criar() { curl -s -o "$J/criar.html" -w '%{http_code} %{redirect_url}\n' -b "$J/$1.jar" -X POST "$WEB/organizador/eventos/novo" \
  --data-urlencode "nome=$2" --data-urlencode "inicio=${5:-$(dia 30)}" --data-urlencode "local=Bar do Contrato" \
  --data-urlencode "lotacao=$3" --data-urlencode "preco=$4" | sed 's#http[^ ]*/##'; }
idde() { echo "$1" | awk '{print $2}'; }
publicar() { curl -s -o /dev/null -w '%{http_code}\n' -b "$J/$1.jar" -X POST "$WEB/organizador/eventos/$2/publicar"; }
evento() { E=$(idde "$(criar a "$1" "$2" "$3")"); publicar a "$E" >/dev/null; echo "$E"; }
comprar() { curl -s -o "$J/compra.html" -w '%{http_code}\n' -b "$J/$1.jar" -X POST "$WEB/eventos/$2/comprar" --data-urlencode "cartao=$3"; }
# api_comprar EVENTO CORPO_JSON → "corpo status"
api_comprar() { curl -s -w ' %{http_code}\n' -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d "$2"; }
corpo() { printf '{"buyerEmail":"%s","cardNumber":"%s"}' "${2:-contrato@example.com}" "$1"; }
campo() { sed -E "s/.*\"$1\":\"?([^\",}]*)\"?.*/\1/"; }
lista() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"; }
do_evento() { lista | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const e=JSON.parse(s).find(x=>x.id===process.argv[1]);console.log(e?JSON.stringify(e)+" chaves="+Object.keys(e).join(","):"ausente")})' "$1"; }
vagas_api() { lista | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const e=JSON.parse(s).find(x=>x.id===process.argv[1]);console.log(e?e.availableSeats:"ausente")})' "$1"; }
entrar a organizador.a@catraca.local catraca123
entrar s participante@catraca.local catraca123
```

## Itens

| Item | Descrição | Resultado esperado |
| --- | --- | --- |
| C-01 | `./scripts/gates.sh` | exit 0, `GATES OK`; testes `parceiros:` com `ok`, inclusive a rajada de 30 compras (5 rodadas) |
| C-02 | 401 nas três rotas sem chave e com chave errada, mesmo com corpo inválido | 6 respostas `401 {"error":"unauthorized"}`, mais 2 com corpo `{` |
| C-03 | XF-06/CA-F05-02: rascunho fora; publicado com os campos cadastrados | rascunho `ausente`; após publicar: chaves `id,name,startsAt,priceCents,availableSeats`, `id` igual ao da interface (string), `name` igual, `startsAt` `<data>T20:00:00-03:00`, `priceCents` `10000`, `availableSeats` `2` |
| C-04 | CA-F05-03: compra válida → 202 pendente sem esperar; ocupa vaga na hora | `202` com chaves `ticketId,code,status` e `"status":"pending"` em < 1 s; `availableSeats` de 2 para 1 imediatamente |
| C-05 | CA-F05-04: ordem 422 → 404 → 409 e nunca 400 | corpo inválido em evento inexistente → `422`; JSON malformado, `text/plain`, `cardNumber` `123`, `cardNumber` numérico, sem `buyerEmail`, e-mail ruim → `422 invalid_request`; válido em inexistente, rascunho e cancelado → `404 event_not_available`; válido em lotado → `409 sold_out` |
| C-06 | CA-F05-05: consulta de ingresso da API e da vitrine; inexistente → 404 | API: `200` com chaves `ticketId,code,eventId,status,checkedIn`, `status` muda para `confirmed` em ≤ 5 s com `0001`, `checkedIn` `false`; vitrine: `200` com o mesmo `code` mostrado em "Meus ingressos"; `tkt_naoexiste` → `404 {"error":"ticket_not_found"}` |
| C-07 | XF-07: vitrine e API dividem a lotação | lotação 2: compra pendente na vitrine (`0003`) → `availableSeats` 1; compra API (`0003`) → `202` e `availableSeats` 0; vitrine mostra "Ingressos esgotados"; nova compra API → `409 sold_out` |
| C-08 | CA-F05-06/XF-07: `./scripts/burst.sh` em lotação 5, duas rodadas (eventos novos) | cada rodada imprime exatamente `5 202` e `25 409`, nenhuma outra linha; banco com 5 ingressos por evento |
| C-09 | CA-F05-07: compra da API não fica vinculada a conta | `user_id` nulo no banco; o código não aparece em "Meus ingressos" do participante da seed nem de um participante novo |
| C-10 | R02/R05 na listagem: cancelado fora; `availableSeats` = vagas de R05 | evento com 1 pendente e 1 confirmado em lotação 5 → `availableSeats` `3`; após `UPDATE` para cancelado → `ausente` |

## Comandos

### C-01

```sh
./scripts/gates.sh > "$J/gates.log" 2>&1; echo "exit=$?"
grep -E '(ok|not ok) [0-9]+ - parceiros' "$J/gates.log"; grep -E '^# (pass|fail)' "$J/gates.log"; tail -n 1 "$J/gates.log"
```

### C-02

```sh
E=$(evento "C02 $RUN" 2 10)
# "X-Sem-Chave: 1" = requisição sem o cabeçalho X-Api-Key
for H in "X-Sem-Chave: 1" "X-Api-Key: errada"; do
  curl -s -w ' %{http_code}\n' -H "$H" "$API/api/partner/events"
  curl -s -w ' %{http_code}\n' -H "$H" -X POST "$API/api/partner/events/$E/purchases" -H 'Content-Type: application/json' -d "$(corpo 4000000000000001)"
  curl -s -w ' %{http_code}\n' -H "$H" "$API/api/partner/tickets/tkt_qualquer"
done
curl -s -w ' %{http_code}\n' -X POST "$API/api/partner/events/$E/purchases" -H 'Content-Type: application/json' -d '{'
curl -s -w ' %{http_code}\n' -H 'X-Api-Key: errada' -X POST "$API/api/partner/events/$E/purchases" -H 'Content-Type: application/json' -d '{'
```

Esperado: 8 linhas `{"error":"unauthorized"} 401`.

### C-03

```sh
N="C03 Jazz $RUN"; D=$(dia 30); E=$(idde "$(criar a "$N" 2 100,00 "$D")"); echo "$E"
do_evento "$E"
publicar a "$E"
do_evento "$E"; echo "esperado startsAt=${D}:00-03:00"
```

Esperado: `ausente`; `303`; `{"id":"<E>","name":"C03 Jazz <RUN>","startsAt":"<D>:00-03:00","priceCents":10000,"availableSeats":2} chaves=id,name,startsAt,priceCents,availableSeats`.

### C-04

```sh
E=$(evento "C04 $RUN" 2 10)
vagas_api "$E"
curl -s -w ' %{http_code} %{time_total}\n' -X POST "$API/api/partner/events/$E/purchases" -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d "$(corpo 4000000000000003)"
vagas_api "$E"
```

Esperado: `2`; `{"ticketId":"tkt_…","code":"XXXXXXXX","status":"pending"} 202 <t>` com `t` < 1; `1`.

### C-05

```sh
api_comprar evt_naoexiste '{"buyerEmail":"x","cardNumber":"123"}'
EP=$(evento "C05 Pub $RUN" 5 10)
api_comprar "$EP" '{'
curl -s -w ' %{http_code}\n' -X POST "$API/api/partner/events/$EP/purchases" -H "X-Api-Key: $KEY" -H 'Content-Type: text/plain' -d 'oi'
api_comprar "$EP" "$(corpo 123)"
api_comprar "$EP" '{"buyerEmail":"a@example.com","cardNumber":4000000000000001}'
api_comprar "$EP" '{"cardNumber":"4000000000000001"}'
api_comprar "$EP" "$(corpo 4000000000000001 nao-e-email)"
api_comprar evt_naoexiste "$(corpo 4000000000000001)"
ER=$(idde "$(criar a "C05 Rasc $RUN" 5 10)"); api_comprar "$ER" "$(corpo 4000000000000001)"
EC=$(evento "C05 Canc $RUN" 5 10); sql "update events set status='cancelled' where id='$EC'"; api_comprar "$EC" "$(corpo 4000000000000001)"
EL=$(evento "C05 Lot $RUN" 1 10); api_comprar "$EL" "$(corpo 4000000000000003)" >/dev/null; api_comprar "$EL" "$(corpo 4000000000000001)"
```

Esperado: `{"error":"invalid_request"} 422` nas sete primeiras; `{"error":"event_not_available"} 404` em inexistente, rascunho e cancelado (`UPDATE 1` antes); `{"error":"sold_out"} 409` no lotado. Nenhum `400` nem `415`.

### C-06

```sh
E=$(evento "C06 $RUN" 5 10)
R=$(api_comprar "$E" "$(corpo 4000000000000001)"); echo "$R"; T=$(echo "$R" | campo ticketId)
curl -s -w ' %{http_code}\n' -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$T"
sleep 5; curl -s -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$T" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const o=JSON.parse(s);console.log(Object.keys(o).join(","),o.status,o.checkedIn,o.eventId)})'
comprar s "$E" 4000000000000001
CV=$(curl -s -b "$J/s.jar" "$WEB/meus-ingressos" | grep "data-evento=\"$E\"" | sed -E 's/.*<td class="codigo">([^<]*)<.*/\1/')
TV=$(sql "select id from tickets where code='$CV'")
curl -s -w ' %{http_code}\n' -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$TV"
curl -s -w ' %{http_code}\n' -H "X-Api-Key: $KEY" "$API/api/partner/tickets/tkt_naoexiste"
```

Esperado: `202`; `200` com `"status":"pending"`; `ticketId,code,eventId,status,checkedIn confirmed false <E>`; `303`; `200` com `"code":"<CV>"` e `"eventId":"<E>"`; `{"error":"ticket_not_found"} 404`.

### C-07

```sh
E=$(evento "C07 $RUN" 2 10)
comprar s "$E" 4000000000000003
vagas_api "$E"
api_comprar "$E" "$(corpo 4000000000000003)"
vagas_api "$E"
curl -s -b "$J/s.jar" "$WEB/eventos/$E" | grep -o 'Ingressos esgotados'
api_comprar "$E" "$(corpo 4000000000000001)"
```

Esperado: `303`; `1`; `… 202`; `0`; `Ingressos esgotados`; `{"error":"sold_out"} 409`.

### C-08

```sh
./scripts/burst.sh; echo "sem-argumento exit=$?"
for r in 1 2; do
  E=$(evento "C08 Rajada $r $RUN" 5 10)
  ./scripts/burst.sh "$E"
  sql "select count(*) from tickets where event_id='$E'"
done
```

Esperado: `sem-argumento exit=2`; em cada rodada exatamente as linhas `      5 202` e `     25 409` (espaçamento do `uniq -c`) e `5`.

### C-09

```sh
E=$(evento "C09 $RUN" 5 10)
R=$(api_comprar "$E" "$(corpo 4000000000000001 parceiro.$RUN@example.com)"); T=$(echo "$R" | campo ticketId); C=$(echo "$R" | campo code)
sql "select user_id is null, buyer_email from tickets where id='$T'"
curl -s -o /dev/null -w '%{http_code}\n' -c "$J/n.jar" -X POST "$WEB/cadastro" --data-urlencode "nome=Novo $RUN" --data-urlencode "email=parceiro.$RUN@example.com" --data-urlencode "senha=x$RUN"
curl -s -b "$J/n.jar" "$WEB/meus-ingressos" | grep -c "$C"
curl -s -b "$J/s.jar" "$WEB/meus-ingressos" | grep -c "$C"
```

Esperado: `t|parceiro.<RUN>@example.com`; `303` (conta nova com o mesmo e-mail do comprador); `0`; `0`.

### C-10

```sh
E=$(evento "C10 $RUN" 5 10)
api_comprar "$E" "$(corpo 4000000000000003)" >/dev/null
api_comprar "$E" "$(corpo 4000000000000001)" >/dev/null; sleep 5
sql "select status, count(*) from tickets where event_id='$E' group by status order by status"
vagas_api "$E"
sql "update events set status='cancelled' where id='$E'"; vagas_api "$E"
```

Esperado: `confirmed|1` e `pending|1`; `3`; `UPDATE 1` e `ausente`.

Ao final: `./scripts/down.sh`.

## Mapeamento

| Critério do PRD | Itens |
| --- | --- |
| CA-F05-01 | C-02 |
| CA-F05-02 | C-03, C-10 |
| CA-F05-03 | C-04 |
| CA-F05-04 | C-05 |
| CA-F05-05 | C-06 |
| CA-F05-06 | C-08, C-01 |
| CA-F05-07 | C-09 |
| XF-06 (F05 ← F02) | C-03, C-10 |
| XF-07 (F05 ← F04) | C-07, C-08 |
| Gates (obrigatório) | C-01 |
