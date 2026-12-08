# Contrato — F02 Eventos

O avaliador executa todos os itens abaixo, na ordem, no commit avaliado, e registra a saída real de cada um.

## Pré-requisitos de ambiente

- Linux ou macOS (ou WSL2), Docker com **Compose v2**, `git`, `curl`, `node` (LTS; só para gerar datas no host).
- `CATRACA_PORT` (porta livre) e `COMPOSE_PROJECT_NAME` (exclusivo) exportados; `GATEWAY_DELAY_SCALE` **não definido**.
- Produto subido na raiz do worktree avaliado com `./scripts/up.sh` (exit 0) antes de C-02. Todos os comandos rodam na raiz do worktree, no mesmo shell.
- Cada item cria os próprios eventos com nome único (sufixo `$RUN`); nenhum item depende de outro.

## Variáveis e preâmbulo

```sh
export CATRACA_PORT=${CATRACA_PORT:-8080} COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME:-catraca}
unset GATEWAY_DELAY_SCALE
WEB="http://localhost:$CATRACA_PORT"; API="$WEB"; KEY="catraca-parceiro-dev"
J=$(mktemp -d); RUN=$(date +%s)
sql() { docker compose exec -T db psql -U catraca -d catraca -tAc "$1"; }
dia() { node -e 'const d=new Date(Date.now()+Number(process.argv[1])*864e5);console.log(d.toISOString().slice(0,10)+"T20:00")' -- "$1"; }
entrar() { curl -s -o /dev/null -w '%{http_code}\n' -c "$J/$1.jar" -b "$J/$1.jar" -X POST "$WEB/entrar" --data-urlencode "email=$2" --data-urlencode "senha=$3"; }
# criar JAR NOME LOTACAO PRECO [DIAS=30] → imprime "status id"
criar() { curl -s -o "$J/criar.html" -w '%{http_code} %{redirect_url}\n' -b "$J/$1.jar" -X POST "$WEB/organizador/eventos/novo" \
  --data-urlencode "nome=$2" --data-urlencode "inicio=$(dia ${5:-30})" --data-urlencode "local=Bar do Contrato" \
  --data-urlencode "lotacao=$3" --data-urlencode "preco=$4" | sed 's#http[^ ]*/##'; }
idde() { echo "$1" | awk '{print $2}'; }
publicar() { curl -s -o /dev/null -w '%{http_code}\n' -b "$J/$1.jar" -X POST "$WEB/organizador/eventos/$2/publicar"; }
# editar JAR EVENTO NOME LOTACAO PRECO [DIAS=30]
editar() { curl -s -o "$J/editar.html" -w '%{http_code}\n' -b "$J/$1.jar" -X POST "$WEB/organizador/eventos/$2/editar" \
  --data-urlencode "nome=$3" --data-urlencode "inicio=$(dia ${6:-30})" --data-urlencode "local=Bar do Contrato" \
  --data-urlencode "lotacao=$4" --data-urlencode "preco=$5"; }
gestao() { curl -s -o "$J/gestao.html" -w '%{http_code}\n' -b "$J/$1.jar" "$WEB/organizador/eventos/$2"; }
entrar a organizador.a@catraca.local catraca123
entrar b organizador.b@catraca.local catraca123
entrar p participante@catraca.local catraca123
```

Esperado no preâmbulo: `303` nos três logins.

## Itens

| Item | Descrição | Resultado esperado |
| --- | --- | --- |
| C-01 | `./scripts/gates.sh` no commit avaliado | exit 0 e `GATES OK` |
| C-02 | XF-01: organizador A da seed cria evento; visitante e participante barrados no mesmo caminho | A: `GET …/novo` 200 com os 5 campos e `POST` → `303` para `/organizador/eventos/evt_…`; visitante: `GET` e `POST` → `303 …/entrar`; participante: `GET` e `POST` → `403`; nenhum evento criado por visitante/participante |
| C-03 | Campos obrigatórios e limites (R01) | lotação `0`, `1.5`; preço `0`; nome vazio → `422` com a mensagem; nenhum desses eventos existe no banco; válido → `303` |
| C-04 | Data no passado rejeitada ao criar e ao editar (R01) | criar com ontem → `422` + "A data de início precisa estar no futuro" e evento inexistente; editar com ontem → `422`, `starts_at` inalterado |
| C-05 | Nasce rascunho; publicado aparece na vitrine (R02) | antes: gestão com `data-status="draft"`, vitrine sem o nome, detalhe `404`; publicar → `303`; depois: vitrine com nome, data, local e `R$ 100,00`, detalhe `200`; publicar de novo → `409` |
| C-06 | Página de gestão com URL própria e espaços de check-in e painel (R04) | `GET /organizador/eventos/<id>` → `200` com `action="/organizador/eventos/<id>/editar"`, `action="/organizador/eventos/<id>/publicar"` (rascunho), `id="checkin"`, `id="painel"`, `id="cancelamento"` |
| C-07 | Editar lotação para mais e preço para outro positivo (R01, R03) | `303`; banco com `capacity=3` e `price_cents=15000`; gestão mostra `R$ 150,00` |
| C-08 | R13 na lista e na URL direta | lista de B não contém o nome do evento de A; B em `GET` da gestão → `404` e `0` ocorrências do nome; B em `POST editar` e `POST publicar` → `404` sem efeito (nome, lotação e status inalterados) |
| C-09 | Participante e visitante fora da área de eventos (R13) | participante em `/organizador/eventos` e na gestão de A → `403` sem o nome; visitante → `303 …/entrar` sem o nome |

## Comandos

### C-01

```sh
./scripts/gates.sh > "$J/gates.log" 2>&1; echo "exit=$?"; tail -n 3 "$J/gates.log"
```

### C-02

```sh
curl -s -b "$J/a.jar" "$WEB/organizador/eventos/novo" | grep -oE 'name="(nome|inicio|local|lotacao|preco)"' | sort -u
R=$(criar a "XF01 A $RUN" 2 100,00); echo "$R"; E=$(idde "$R")
echo "$E" | grep -E '^evt_[a-z0-9]+$'
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' "$WEB/organizador/eventos/novo"
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -X POST "$WEB/organizador/eventos/novo" \
  --data-urlencode "nome=XF01 V $RUN" --data-urlencode "inicio=$(dia 30)" --data-urlencode "local=X" --data-urlencode "lotacao=2" --data-urlencode "preco=10"
curl -s -o /dev/null -w '%{http_code}\n' -b "$J/p.jar" "$WEB/organizador/eventos/novo"
curl -s -o /dev/null -w '%{http_code}\n' -b "$J/p.jar" -X POST "$WEB/organizador/eventos/novo" \
  --data-urlencode "nome=XF01 P $RUN" --data-urlencode "inicio=$(dia 30)" --data-urlencode "local=X" --data-urlencode "lotacao=2" --data-urlencode "preco=10"
sql "select name from events where name like 'XF01 % $RUN' order by name"
```

Esperado: os 5 nomes de campo; `303 evt_…`; o id casa com `^evt_`; visitante `303 …/entrar` duas vezes; participante `403` duas vezes; o SQL lista só `XF01 A $RUN`.

### C-03

```sh
criar a "C03 L0 $RUN" 0 100; grep -o 'Lotação deve ser um número inteiro maior ou igual a 1' "$J/criar.html"
criar a "C03 L15 $RUN" 1.5 100; grep -o 'Lotação deve ser um número inteiro maior ou igual a 1' "$J/criar.html"
criar a "C03 P0 $RUN" 2 0; grep -o 'Preço deve ser maior que zero' "$J/criar.html"
criar a "" 2 100; grep -o 'Informe o nome' "$J/criar.html"
sql "select count(*) from events where name like 'C03 % $RUN'"
criar a "C03 OK $RUN" 1 0,50
```

Esperado: `422` + mensagem nas quatro primeiras; `0`; a última `303 evt_…`.

### C-04

```sh
criar a "C04 Ontem $RUN" 2 100 -1; grep -o 'A data de início precisa estar no futuro' "$J/criar.html"
sql "select count(*) from events where name='C04 Ontem $RUN'"
E=$(idde "$(criar a "C04 $RUN" 2 100)")
ANTES=$(sql "select starts_at from events where id='$E'")
editar a "$E" "C04 $RUN" 2 100 -1; grep -o 'A data de início precisa estar no futuro' "$J/editar.html"
[ "$(sql "select starts_at from events where id='$E'")" = "$ANTES" ] && echo "inalterado"
```

Esperado: `422` + mensagem; `0`; `422` + mensagem; `inalterado`.

### C-05

```sh
N="C05 Show $RUN"; E=$(idde "$(criar a "$N" 2 100,00)")
gestao a "$E"; grep -o 'data-status="draft"' "$J/gestao.html"
curl -s "$WEB/" | grep -c "$N"
curl -s -o /dev/null -w '%{http_code}\n' "$WEB/eventos/$E"
publicar a "$E"
curl -s "$WEB/" | grep "data-id=\"$E\"" | grep -c "$N"
curl -s "$WEB/" | grep -A6 "data-id=\"$E\"" | grep -oE 'Bar do Contrato|R\$ 100,00|[0-9]{2}/[0-9]{2}/[0-9]{4} 20:00' | sort -u
curl -s -o /dev/null -w '%{http_code}\n' "$WEB/eventos/$E"
publicar a "$E"
```

Esperado: `data-status="draft"`; `0`; `404`; `303`; `1`; `Bar do Contrato`, `R$ 100,00` e a data `dd/mm/aaaa 20:00`; `200`; `409`.

### C-06

```sh
E=$(idde "$(criar a "C06 $RUN" 2 100)")
gestao a "$E"
grep -oE "action=\"/organizador/eventos/$E/(editar|publicar)\"|id=\"(checkin|painel|cancelamento)\"" "$J/gestao.html" | sort -u
```

Esperado: `200` e as cinco marcas (`…/editar`, `…/publicar`, `id="cancelamento"`, `id="checkin"`, `id="painel"`).

### C-07

```sh
E=$(idde "$(criar a "C07 $RUN" 2 100,00)")
editar a "$E" "C07 $RUN" 3 150,00
sql "select capacity, price_cents from events where id='$E'"
gestao a "$E"; grep -o 'R\$ 150,00' "$J/gestao.html" | head -1
```

Esperado: `303`; `3|15000`; `200` e `R$ 150,00`.

### C-08

```sh
N="C08 Segredo A $RUN"; E=$(idde "$(criar a "$N" 2 100)")
curl -s -b "$J/b.jar" "$WEB/organizador/eventos" | grep -c "$N"
curl -s -b "$J/a.jar" "$WEB/organizador/eventos" | grep -c "$N"
gestao b "$E"; grep -c "$N" "$J/gestao.html"; grep -cE 'Bar do Contrato|R\$ 100,00' "$J/gestao.html"
editar b "$E" "Invadido $RUN" 99 1
publicar b "$E"
sql "select name, capacity, status from events where id='$E'"
```

Esperado: `0` (B); `1` (A); `404`, `0`, `0`; `404`; `404`; `C08 Segredo A $RUN|2|draft`.

### C-09

```sh
N="C09 $RUN"; E=$(idde "$(criar a "$N" 2 100)")
curl -s -o "$J/x.html" -w '%{http_code}\n' -b "$J/p.jar" "$WEB/organizador/eventos/$E"; grep -c "$N" "$J/x.html"
curl -s -o "$J/x.html" -w '%{http_code}\n' -b "$J/p.jar" "$WEB/organizador/eventos"; grep -c "$N" "$J/x.html"
curl -s -o "$J/x.html" -w '%{http_code} %{redirect_url}\n' "$WEB/organizador/eventos/$E"; grep -c "$N" "$J/x.html"
```

Esperado: `403`, `0`; `403`, `0`; `303 …/entrar`, `0`.

Ao final: `./scripts/down.sh`.

## Mapeamento

| Critério do PRD | Itens |
| --- | --- |
| CA-F02-01 | C-03, C-02 |
| CA-F02-02 | C-04 |
| CA-F02-03 | C-05 |
| CA-F02-04 | C-06 |
| CA-F02-05 | C-07 |
| CA-F02-06 | C-08, C-09 |
| XF-01 (F02 ← F01) | C-02, C-09 |
| Gates (obrigatório) | C-01 |
