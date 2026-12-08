# Contrato — F07 Painel

O avaliador executa todos os itens abaixo, na ordem, no commit avaliado, e registra a saída real de cada um.

## Pré-requisitos de ambiente

- Linux ou macOS (ou WSL2), Docker com Compose v2, `git`, `curl`, `node` (LTS, só para datas no host).
- `CATRACA_PORT` e `COMPOSE_PROJECT_NAME` exportados; `GATEWAY_DELAY_SCALE` **não definido** (modo padrão).
- Produto subido com `./scripts/up.sh` na raiz do worktree avaliado antes de C-02.
- C-04 prepara check-in, estorno e cancelamento com `UPDATE` SQL explícito (as interfaces são da F06 e da F08, de outra wave ou da mesma wave paralela): é preparação, não o que se avalia.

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
| C-01 | `./scripts/gates.sh` | exit 0; a saída inclui os testes do painel com `ok` |
| C-02 | XF-12/CA-F07-01/04: vitrine; preço vigente em cada compra | compra a R$ 100,00 (`0001`), edição para R$ 150,00, compra (`0001`), compra pendente (`0003`): `confirmados=2 pendentes=1 checkins=0 vagas=2 receita=R$ 250,00 estornados=0` |
| C-03 | XF-13/CA-F07-03: vendas da API; vagas = `availableSeats` | 2 compras pela API (`0001`, `0003`) em lotação 3: `confirmados=1 pendentes=1 … vagas=1`; `availableSeats` da API = `1` |
| C-04 | CA-F07-02/05/03: check-in, estornado, cancelado (preparados por SQL) | 3 confirmados, 1 com check-in: `checkins=1 confirmados=3`; após marcar 1 como `refunded`: `confirmados=2 estornados=1 receita` sem o estornado; após cancelar o evento: `vagas=0` |
| C-05 | XF-11/CA-F07-06: só o dono vê | B e participante: `0` ocorrências de `data-painel` e do nome; B `HTTP 404`, participante `HTTP 403`, visitante `HTTP 303` |

## Comandos

### C-01

```sh
./scripts/gates.sh; echo "exit=$?"
```

### C-02

```sh
E=$(evento "Painel C02 $RUN" 5 100)
comprar s "$E" 4000000000000001; sleep 6
curl -s -o /dev/null -w '%{http_code}\n' -b "$J/a.jar" -X POST "$WEB/organizador/eventos/$E/editar" \
  --data-urlencode "nome=Painel C02 $RUN" --data-urlencode "inicio=$(dia 30)" --data-urlencode "local=Bar do Contrato" \
  --data-urlencode "lotacao=5" --data-urlencode "preco=150"
api_comprar "$E" 4000000000000001; api_comprar "$E" 4000000000000003; sleep 6
painel a "$E"
```

### C-03

```sh
E=$(evento "Painel C03 $RUN" 3 20)
api_comprar "$E" 4000000000000001; api_comprar "$E" 4000000000000003; sleep 6
painel a "$E"
lista | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const e=JSON.parse(s).find(x=>x.id===process.argv[1]);console.log(e.availableSeats)})' "$E"
```

### C-04

```sh
E=$(evento "Painel C04 $RUN" 5 10)
for i in 1 2 3; do api_comprar "$E" 4000000000000001; done; sleep 6
T1=$(sql "SELECT id FROM tickets WHERE event_id='$E' ORDER BY id LIMIT 1")
sql "UPDATE tickets SET checked_in=true WHERE id='$T1'"; painel a "$E"
sql "UPDATE tickets SET status='refunded' WHERE id=(SELECT id FROM tickets WHERE event_id='$E' AND id<>'$T1' LIMIT 1)"; painel a "$E"
sql "UPDATE events SET status='cancelled' WHERE id='$E'"; painel a "$E"
```

Esperado: `confirmados=3 pendentes=0 checkins=1 vagas=2 receita=R$ 30,00 estornados=0`; depois `confirmados=2 … vagas=3 receita=R$ 20,00 estornados=1`; depois `vagas=0`.

### C-05

```sh
E=$(evento "Segredo Painel $RUN" 5 10); api_comprar "$E" 4000000000000001 >/dev/null
gestao b "$E" | grep -c -e 'data-painel' -e "Segredo Painel $RUN"; gestao b "$E" | tail -1
gestao s "$E" | grep -c -e 'data-painel' -e "Segredo Painel $RUN"; gestao s "$E" | tail -1
curl -s -o /dev/null -w 'HTTP %{http_code}\n' "$WEB/organizador/eventos/$E"
```

Ao final: `./scripts/down.sh`.

## Mapeamento

| Critério do PRD | Itens |
| --- | --- |
| CA-F07-01 | C-02, C-03, C-04 |
| CA-F07-02 | C-04 |
| CA-F07-03 | C-02, C-03, C-04 |
| CA-F07-04 | C-02, C-04 |
| CA-F07-05 | C-04 |
| CA-F07-06 | C-05 |
| XF-11 (F07 ← F02) | C-05 |
| XF-12 (F07 ← F04) | C-02 |
| XF-13 (F07 ← F05) | C-03 |
| Gates (obrigatório) | C-01 |
