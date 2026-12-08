# Contrato — F04 Compra e vitrine

O avaliador executa todos os itens abaixo, na ordem, no commit avaliado, e registra a saída real de cada um.

## Pré-requisitos de ambiente

- Linux ou macOS (ou WSL2), Docker com **Compose v2**, `git`, `curl`, `node` (LTS; só para gerar datas no host), `xargs` com `-P`.
- `CATRACA_PORT` e `COMPOSE_PROJECT_NAME` exportados; **`GATEWAY_DELAY_SCALE` não definido** (modo padrão).
- Produto subido na raiz do worktree avaliado com `./scripts/up.sh` antes de C-02. Todos os comandos rodam na raiz do worktree, no mesmo shell.
- Cada item cria os próprios eventos e participantes (sufixo `$RUN`). C-04 e C-11 esperam respostas de 30–40 s.
- C-09 e C-11 preparam um estado que só a F08 produz pela interface (evento cancelado, ingresso cancelado) com um `UPDATE` SQL explícito; isso é preparação, não o que está sendo avaliado.

## Variáveis e preâmbulo

```sh
export CATRACA_PORT=${CATRACA_PORT:-8080} COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME:-catraca}
unset GATEWAY_DELAY_SCALE
WEB="http://localhost:$CATRACA_PORT"; API="$WEB"; KEY="catraca-parceiro-dev"
J=$(mktemp -d); RUN=$(date +%s)
sql() { docker compose exec -T db psql -U catraca -d catraca -tAc "$1"; }
dia() { node -e 'const d=new Date(Date.now()+Number(process.argv[1])*864e5);console.log(d.toISOString().slice(0,10)+"T20:00")' "$1"; }
entrar() { curl -s -o /dev/null -w '%{http_code}\n' -c "$J/$1.jar" -b "$J/$1.jar" -X POST "$WEB/entrar" --data-urlencode "email=$2" --data-urlencode "senha=$3"; }
cadastrar() { curl -s -o /dev/null -w '%{http_code}\n' -c "$J/$1.jar" -b "$J/$1.jar" -X POST "$WEB/cadastro" --data-urlencode "nome=$2" --data-urlencode "email=$3" --data-urlencode "senha=$4"; }
criar() { curl -s -o "$J/criar.html" -w '%{http_code} %{redirect_url}\n' -b "$J/$1.jar" -X POST "$WEB/organizador/eventos/novo" \
  --data-urlencode "nome=$2" --data-urlencode "inicio=$(dia ${5:-30})" --data-urlencode "local=Bar do Contrato" \
  --data-urlencode "lotacao=$3" --data-urlencode "preco=$4" | sed 's#http[^ ]*/##'; }
idde() { echo "$1" | awk '{print $2}'; }
publicar() { curl -s -o /dev/null -w '%{http_code}\n' -b "$J/$1.jar" -X POST "$WEB/organizador/eventos/$2/publicar"; }
evento() { E=$(idde "$(criar a "$1" "$2" "$3")"); publicar a "$E" >/dev/null; echo "$E"; }   # cria e publica como A
editar() { curl -s -o "$J/editar.html" -w '%{http_code}\n' -b "$J/$1.jar" -X POST "$WEB/organizador/eventos/$2/editar" \
  --data-urlencode "nome=$3" --data-urlencode "inicio=$(dia 30)" --data-urlencode "local=Bar do Contrato" \
  --data-urlencode "lotacao=$4" --data-urlencode "preco=$5"; }
# comprar JAR EVENTO CARTAO → "status redirect tempo"
comprar() { curl -s -o "$J/compra.html" -w '%{http_code} %{redirect_url} %{time_total}\n' -b "$J/$1.jar" -X POST "$WEB/eventos/$2/comprar" --data-urlencode "cartao=$3"; }
ingressos() { curl -s -b "$J/$1.jar" "$WEB/meus-ingressos" | grep 'class="ingresso"'; }
status_de() { ingressos "$1" | grep "data-evento=\"$2\"" | sed -E 's/.*<td class="status">([^<]*)<.*/\1/'; }
codigo_de() { ingressos "$1" | grep "data-evento=\"$2\"" | sed -E 's/.*<td class="codigo">([^<]*)<.*/\1/'; }
detalhe() { curl -s -b "$J/$1.jar" "$WEB/eventos/$2"; }
entrar a organizador.a@catraca.local catraca123
entrar s participante@catraca.local catraca123
cadastrar p "Comprador $RUN" "comprador.$RUN@example.com" "senha$RUN"
```

Esperado no preâmbulo: `303` três vezes.

## Itens

| Item | Descrição | Resultado esperado |
| --- | --- | --- |
| C-01 | `./scripts/gates.sh` | exit 0, `GATES OK`; a saída inclui o teste "30 reservas simultâneas" (5 rodadas) com `ok` e o teste de resposta do gateway só para pendente com `ok` |
| C-02 | XF-03/XF-05: participante cadastrado pela interface compra com `0001`; resposta sem esperar; pendente → confirmado em até 5 s; aparece em "Meus ingressos" com evento, status e código; o participante da seed não vê | compra `303 …/meus-ingressos` em < 1 s; logo depois `pendente`; após `sleep 5`, `confirmado`; código casa `^[A-HJKMNP-Y2-9]{8}$`; linha com o nome do evento; seed: `0` ocorrências do código |
| C-03 | XF-05/CA-F04-03: cartão `0002` → recusado e vaga volta | lotação 1: após a compra o detalhe mostra "Ingressos esgotados"; após `sleep 5`, status `recusado`, detalhe volta a ter `name="cartao"` e `Vagas disponíveis: 1` |
| C-04 | Pendente ocupa vaga (R05/R06) | lotação 2 + compra `0003`: status `pendente`, `Vagas disponíveis: 1`; banco com 1 `pending` |
| C-05 | Sem vaga: "Ingressos esgotados" no lugar da compra e como resposta (R07) | lotação 1 + compra `0003` pendente: detalhe para outro participante sem `name="cartao"` e com "Ingressos esgotados"; tentativa → `409` + "Ingressos esgotados"; 1 ingresso no banco |
| C-06 | Rajada pela vitrine (R07): 30 compras simultâneas em lotação 5, duas rodadas em eventos novos | cada rodada: `5 303` e `25 409`, nenhum outro código; 5 ingressos no banco por evento |
| C-07 | Código único e "Meus ingressos" só do dono (R09) | `count(*) − count(distinct code) = 0`; índice único em `code`; o código comprado pela seed não aparece para o participante novo e vice-versa |
| C-08 | XF-04/CA-F04-08: lotação × ocupadas na edição | 2 ocupadas: editar lotação 1 → `422` + "A lotação não pode ser menor que as vagas ocupadas (2)" e `capacity` continua 2; editar para 2 → `303`; para 3 → `303` |
| C-09 | XF-04/CA-F04-10: rascunho e cancelado não vendem | rascunho: detalhe `404`, compra `404`; cancelado (preparado por SQL): detalhe `404`, compra `404`; nenhum ingresso criado |
| C-10 | XF-04/CA-F04-09: preço copiado na compra | compra a R$ 100,00, edição para R$ 150,00, nova compra: `price_cents` `10000` e `15000`, na ordem |
| C-11 | CA-F04-11/12: cartão inválido rejeitado antes; resposta tardia não muda ingresso não pendente | `cartao=123` e 17 dígitos → `422` + mensagem, contagem inalterada; ingresso `0003` marcado `cancelled` por SQL continua `cancelled` 40 s depois (a resposta foi entregue: `processed_at` preenchido) |
| C-12 | CA-F04-13: visitante e organizador não compram | visitante → `303 …/entrar`; organizador → `403`; nenhum ingresso criado |
| C-13 | R05 ao recusar: vaga liberada é vendável | lotação 1: `0002` → recusado após 5 s; nova compra `0001` → `303` e confirmada em 5 s |

## Comandos

### C-01

```sh
./scripts/gates.sh > "$J/gates.log" 2>&1; echo "exit=$?"
grep -E '(ok|not ok) [0-9]+ - .*(30 reservas simultâneas|só para pendente)' "$J/gates.log"; grep -E '^# (pass|fail)' "$J/gates.log"; tail -n 1 "$J/gates.log"
```

### C-02

```sh
N="C02 Show $RUN"; E=$(evento "$N" 2 100,00)
comprar p "$E" 4000000000000001
status_de p "$E"
sleep 5; status_de p "$E"
C=$(codigo_de p "$E"); echo "$C" | grep -E '^[A-HJKMNP-Y2-9]{8}$'
ingressos p | grep "data-evento=\"$E\"" | grep -c "$N"
curl -s -b "$J/s.jar" "$WEB/meus-ingressos" | grep -c "$C"
```

Esperado: `303 …/meus-ingressos <t>` com `t` < 1; `pendente`; `confirmado`; o código; `1`; `0`.

### C-03

```sh
E=$(evento "C03 $RUN" 1 50)
comprar p "$E" 4000000000000002
detalhe s "$E" | grep -c 'Ingressos esgotados'
sleep 5; status_de p "$E"
detalhe s "$E" | grep -oE 'name="cartao"|Vagas disponíveis: <span data-vagas>1'
```

Esperado: `303 …`; `1`; `recusado`; `name="cartao"` e `Vagas disponíveis: <span data-vagas>1`.

### C-04

```sh
E=$(evento "C04 $RUN" 2 50)
comprar p "$E" 4000000000000003
status_de p "$E"
detalhe s "$E" | grep -o 'Vagas disponíveis: <span data-vagas>[0-9]*'
sql "select status, count(*) from tickets where event_id='$E' group by status"
```

Esperado: `303 …`; `pendente`; `…data-vagas>1`; `pending|1`.

### C-05

```sh
E=$(evento "C05 $RUN" 1 50)
comprar p "$E" 4000000000000003
detalhe s "$E" | grep -c 'name="cartao"'; detalhe s "$E" | grep -o 'Ingressos esgotados'
comprar s "$E" 4000000000000001; grep -o 'Ingressos esgotados' "$J/compra.html"
sql "select count(*) from tickets where event_id='$E'"
```

Esperado: `303 …`; `0`; `Ingressos esgotados`; `409 …` + `Ingressos esgotados`; `1`.

### C-06

```sh
for r in 1 2; do
  E=$(evento "C06 Rajada $r $RUN" 5 10)
  seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -b "$J/p.jar" \
    -X POST "$WEB/eventos/$E/comprar" --data-urlencode "cartao=4000000000000001" | sort | uniq -c
  sql "select count(*) from tickets where event_id='$E'"
done
```

Esperado, em cada rodada: `5 303` e `25 409` (nenhuma outra linha); `5`.

### C-07

```sh
E=$(evento "C07 $RUN" 5 20)
comprar s "$E" 4000000000000001 >/dev/null; comprar p "$E" 4000000000000001 >/dev/null
CS=$(codigo_de s "$E" | tail -1); CP=$(codigo_de p "$E" | tail -1); echo "$CS $CP"
ingressos p | grep -c "$CS"; ingressos s | grep -c "$CP"
sql "select count(*) - count(distinct code) from tickets"
sql "select indexdef from pg_indexes where tablename='tickets' and indexdef ilike '%unique%(code)%'"
```

Esperado: dois códigos distintos; `0`; `0`; `0`; uma linha `CREATE UNIQUE INDEX … (code)`.

### C-08

```sh
N="C08 $RUN"; E=$(evento "$N" 2 50)
comprar p "$E" 4000000000000003 >/dev/null; comprar s "$E" 4000000000000003 >/dev/null
editar a "$E" "$N" 1 50; grep -o 'A lotação não pode ser menor que as vagas ocupadas (2)' "$J/editar.html"
sql "select capacity from events where id='$E'"
editar a "$E" "$N" 2 50; editar a "$E" "$N" 3 50
sql "select capacity from events where id='$E'"
```

Esperado: `422` + mensagem; `2`; `303`; `303`; `3`.

### C-09

```sh
ER=$(idde "$(criar a "C09 Rascunho $RUN" 2 50)")
curl -s -o /dev/null -w '%{http_code}\n' "$WEB/eventos/$ER"; comprar p "$ER" 4000000000000001
EC=$(evento "C09 Cancelado $RUN" 2 50)
sql "update events set status='cancelled' where id='$EC'"     # preparação (F08 faz isso pela interface)
curl -s -o /dev/null -w '%{http_code}\n' "$WEB/eventos/$EC"; comprar p "$EC" 4000000000000001
sql "select count(*) from tickets where event_id in ('$ER','$EC')"
```

Esperado: `404`; `404 …`; `UPDATE 1`; `404`; `404 …`; `0`.

### C-10

```sh
N="C10 $RUN"; E=$(evento "$N" 5 100,00)
comprar p "$E" 4000000000000001 >/dev/null
editar a "$E" "$N" 5 150,00
comprar p "$E" 4000000000000001 >/dev/null
sql "select price_cents from tickets where event_id='$E' order by created_at"
```

Esperado: `303` (edição); `10000` e `15000`, nessa ordem.

### C-11

```sh
E=$(evento "C11 $RUN" 5 50)
comprar p "$E" 123; grep -o 'Cartão inválido: informe os 16 dígitos' "$J/compra.html"
comprar p "$E" 40000000000000011
sql "select count(*) from tickets where event_id='$E'"
comprar p "$E" 4000000000000003 >/dev/null
T=$(sql "select id from tickets where event_id='$E'")
sql "update tickets set status='cancelled' where id='$T'"     # preparação: simula o cancelamento (F08)
sleep 40
sql "select t.status, p.processed_at is not null from tickets t join payment_requests p on p.ticket_id=t.id where t.id='$T'"
```

Esperado: `422 …` + mensagem; `422 …`; `0`; `UPDATE 1`; `cancelled|t`.

### C-12

```sh
E=$(evento "C12 $RUN" 5 50)
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -X POST "$WEB/eventos/$E/comprar" --data-urlencode "cartao=4000000000000001"
comprar a "$E" 4000000000000001
sql "select count(*) from tickets where event_id='$E'"
```

Esperado: `303 …/entrar`; `403 …`; `0`.

### C-13

```sh
E=$(evento "C13 $RUN" 1 50)
comprar p "$E" 4000000000000002 >/dev/null; sleep 5; status_de p "$E"
comprar s "$E" 4000000000000001; sleep 5; status_de s "$E"
```

Esperado: `recusado`; `303 …/meus-ingressos …`; `confirmado`.

Ao final: `./scripts/down.sh`.

## Mapeamento

| Critério do PRD | Itens |
| --- | --- |
| CA-F04-01 | C-02 |
| CA-F04-02 | C-02 |
| CA-F04-03 | C-03, C-13 |
| CA-F04-04 | C-04, C-03 |
| CA-F04-05 | C-05, C-03 |
| CA-F04-06 | C-01, C-06 |
| CA-F04-07 | C-02, C-07 |
| CA-F04-08 | C-08 |
| CA-F04-09 | C-10 |
| CA-F04-10 | C-09 |
| CA-F04-11 | C-11 |
| CA-F04-12 | C-11, C-01 |
| CA-F04-13 | C-12 |
| XF-03 (F04 ← F01) | C-02, C-07 |
| XF-04 (F04 ← F02) | C-08, C-09, C-10 |
| XF-05 (F04 ← F03) | C-02, C-03 |
| Gates (obrigatório) | C-01 |
