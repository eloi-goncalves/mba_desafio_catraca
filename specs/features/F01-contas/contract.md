# Contrato — F01 Fundação e contas

O avaliador executa todos os itens abaixo, na ordem, no commit avaliado, e registra a saída real de cada um.

## Pré-requisitos de ambiente

- Linux ou macOS (ou WSL2), Docker Engine com **Docker Compose v2** (`docker compose version`), `git`, `curl`, `node` (LTS, só para gerar datas e ler JSON no host).
- Porta livre para o produto em `CATRACA_PORT` e nome de projeto exclusivo em `COMPOSE_PROJECT_NAME` (ambos exportados no shell antes de qualquer comando).
- `GATEWAY_DELAY_SCALE` **não definido** (modo padrão).
- Nenhum `.env` e nenhuma dependência instalada no host (`npm install` **não** é rodado pelo avaliador).
- Os itens criam os próprios dados com sufixo `$RUN` e não dependem de dados de outros itens, exceto onde indicado.

## Variáveis e preâmbulo

Rode uma vez, na raiz do worktree avaliado, no mesmo shell de todos os itens (C-01 cria um clone limpo e entra nele com `cd`; os itens seguintes rodam no clone):

```sh
export CATRACA_PORT=${CATRACA_PORT:-8080} COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME:-catraca}
unset GATEWAY_DELAY_SCALE
WEB="http://localhost:$CATRACA_PORT"; API="$WEB"; KEY="catraca-parceiro-dev"
J=$(mktemp -d); RUN=$(date +%s)
sql() { docker compose exec -T db psql -U catraca -d catraca -tAc "$1"; }
entrar() { curl -s -o /dev/null -w '%{http_code}\n' -c "$J/$1.jar" -b "$J/$1.jar" -X POST "$WEB/entrar" --data-urlencode "email=$2" --data-urlencode "senha=$3"; }
```

Credenciais da seed: `organizador.a@catraca.local` / `catraca123` · `organizador.b@catraca.local` / `catraca123` · `participante@catraca.local` / `catraca123`.

## Itens

| Item | Descrição | Resultado esperado |
| --- | --- | --- |
| C-01 | Clone limpo + `./scripts/up.sh` | exit 0; `GET /health` → `200 {"status":"ok"}`; sem `.env` e sem `node_modules` no clone |
| C-02 | Seed carregada: as três contas entram | `POST /entrar` → `303` para A, B e participante; 3 linhas na tabela `users` com os papéis corretos |
| C-03 | `./scripts/down.sh` encerra tudo | exit 0; `curl` em `$WEB/health` → `000`; nenhum container do projeto em `docker ps` |
| C-04 | Subir de novo funciona, inclusive a seed | `./scripts/up.sh` exit 0; logins de C-02 → `303`; continua havendo exatamente 1 linha por e-mail da seed |
| C-05 | `./scripts/gates.sh` roda lint, tipos e testes | exit 0; saída mostra `eslint`, `tsc --noEmit`, testes `node --test` com `# fail 0`, e `GATES OK`; nenhum container `*-gates` sobra |
| C-06 | Cadastro, entrada e saída de participante | `GET /cadastro` tem `name="nome"`, `name="email"`, `name="senha"`; `POST /cadastro` → `303` e o topo mostra `Olá, <nome>`; `POST /sair` → `303` e o topo mostra "Entrar"; `POST /entrar` com a conta nova → `303` |
| C-07 | Cadastro inválido é rejeitado | e-mail repetido → `409` + "E-mail já cadastrado"; nome/e-mail/senha vazios → `422`; nenhuma conta nova criada; senha errada em `/entrar` → `401` |
| C-08 | Senha só como hash; sem cadastro de organizador | `password_hash` começa com `scrypt:` e não contém a senha; `GET /cadastro` não tem campo de papel; `POST /cadastro` com `role=organizer&papel=organizer` cria conta `participant` |
| C-09 | Guardas da área de organizador (R13) | visitante em `/organizador`, `/organizador/eventos` e `/organizador/qualquer` → `303 Location: /entrar`; participante → `403` com "Acesso negado" e sem dado de evento; organizador A → `200` em `/organizador` |
| C-10 | Portabilidade dos scripts | `git ls-files -s scripts` → `100755` em `up.sh`, `down.sh`, `gates.sh`; `git ls-files --eol` sem `i/crlf` |
| C-11 | Sem chave real e sem `.env` exigido | `grep -n 'GATEWAY_DELAY_SCALE' compose.yaml` vazio; `docker compose config` não tem variável com valor vindo de `.env`; o banco não publica porta (`docker port` do container `db` não lista nenhuma porta publicada) |

## Comandos

### C-01

```sh
D=$(mktemp -d)
git clone -q "$(git rev-parse --show-toplevel)" "$D/catraca"
git -C "$D/catraca" checkout -q --detach "$(git rev-parse HEAD)"
cd "$D/catraca"
test ! -e .env && test ! -e node_modules && echo "limpo"
./scripts/up.sh; echo "exit=$?"
curl -s -w ' %{http_code}\n' "$WEB/health"
```

Esperado: `limpo`, `exit=0`, `{"status":"ok"} 200`. Os itens seguintes rodam neste diretório (`$D/catraca`), depois do preâmbulo.

### C-02

```sh
entrar a organizador.a@catraca.local catraca123
entrar b organizador.b@catraca.local catraca123
entrar p participante@catraca.local catraca123
sql "select email, role from users where email like '%@catraca.local' order by email"
```

Esperado: `303` três vezes; `organizador.a@catraca.local|organizer`, `organizador.b@catraca.local|organizer`, `participante@catraca.local|participant`.

### C-03

```sh
./scripts/down.sh; echo "exit=$?"
curl -s -o /dev/null -w '%{http_code}\n' --max-time 3 "$WEB/health"
docker ps --filter "label=com.docker.compose.project=$COMPOSE_PROJECT_NAME" --format '{{.Names}}' | wc -l
docker ps
```

Esperado: `exit=0`; `000`; `0`; `docker ps` não lista container cujo nome comece com `$COMPOSE_PROJECT_NAME`.

### C-04

```sh
./scripts/up.sh; echo "exit=$?"
entrar a organizador.a@catraca.local catraca123
entrar b organizador.b@catraca.local catraca123
entrar p participante@catraca.local catraca123
sql "select email, count(*) from users where email like '%@catraca.local' group by email order by email"
```

Esperado: `exit=0`; `303` três vezes; cada e-mail da seed com contagem `1`.

### C-05

```sh
./scripts/gates.sh > "$J/gates.log" 2>&1; echo "exit=$?"
grep -E 'eslint|tsc --noEmit|# fail 0|GATES OK' "$J/gates.log"
docker ps -a --filter "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME}-gates" -q | wc -l
```

Esperado: `exit=0`; linhas com `eslint`, `tsc --noEmit`, `# fail 0` e `GATES OK`; `0` containers de gates restantes.

### C-06

```sh
curl -s "$WEB/cadastro" | grep -oE 'name="(nome|email|senha)"' | sort -u
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -c "$J/n.jar" -b "$J/n.jar" -X POST "$WEB/cadastro" \
  --data-urlencode "nome=Nova $RUN" --data-urlencode "email=nova.$RUN@example.com" --data-urlencode "senha=segredo$RUN"
curl -s -b "$J/n.jar" "$WEB/" | grep -o "Olá, Nova $RUN"
curl -s -o /dev/null -w '%{http_code}\n' -c "$J/n.jar" -b "$J/n.jar" -X POST "$WEB/sair"
curl -s -b "$J/n.jar" "$WEB/" | grep -c "Olá, Nova $RUN"
curl -s -b "$J/n.jar" "$WEB/" | grep -o '>Entrar<'
entrar n2 "nova.$RUN@example.com" "segredo$RUN"
```

Esperado: os três `name=`; `303 …/`; `Olá, Nova $RUN`; `303`; `0`; `>Entrar<`; `303`.

### C-07

```sh
c() { curl -s -o "$J/c.html" -w '%{http_code}\n' -X POST "$WEB/cadastro" --data-urlencode "nome=$1" --data-urlencode "email=$2" --data-urlencode "senha=$3"; }
c "Repetida" "nova.$RUN@example.com" "x123"; grep -o 'E-mail já cadastrado' "$J/c.html"
c "" "vazio1.$RUN@example.com" "x123"
c "Sem email" "" "x123"
c "Sem senha" "vazio3.$RUN@example.com" ""
sql "select count(*) from users where email like 'vazio%.$RUN@example.com' or name='Repetida'"
entrar z organizador.a@catraca.local senha-errada
```

Esperado: `409` + `E-mail já cadastrado`; `422` três vezes; `0`; `401`.

### C-08

```sh
H=$(sql "select password_hash from users where email='nova.$RUN@example.com'")
echo "$H" | cut -c1-7; echo "$H" | grep -c "segredo$RUN"
curl -s "$WEB/cadastro" | grep -ciE 'name="(role|papel)"'
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$WEB/cadastro" --data-urlencode "nome=Org $RUN" \
  --data-urlencode "email=org.$RUN@example.com" --data-urlencode "senha=x123" -d "role=organizer&papel=organizer"
sql "select role from users where email='org.$RUN@example.com'"
```

Esperado: `scrypt:`; `0`; `0`; `303`; `participant`.

### C-09

```sh
for u in /organizador /organizador/eventos /organizador/qualquer; do
  curl -s -o /dev/null -w "$u %{http_code} %{redirect_url}\n" "$WEB$u"; done
entrar p participante@catraca.local catraca123
for u in /organizador /organizador/eventos /organizador/qualquer; do
  curl -s -o "$J/p.html" -w "$u %{http_code}\n" -b "$J/p.jar" "$WEB$u"; grep -c 'Acesso negado' "$J/p.html"; grep -c 'evt_' "$J/p.html"; done
entrar a organizador.a@catraca.local catraca123
curl -s -o /dev/null -w '%{http_code}\n' -b "$J/a.jar" "$WEB/organizador"
```

Esperado: visitante `303 …/entrar` nas três; participante `403`, `1` (ou mais) "Acesso negado" e `0` ocorrências de `evt_` em cada; organizador `200`.

### C-10

```sh
git ls-files -s scripts/up.sh scripts/down.sh scripts/gates.sh
git ls-files --eol | grep -c 'i/crlf'
```

Esperado: as três linhas começam com `100755`; `0`.

### C-11

```sh
grep -n 'GATEWAY_DELAY_SCALE' compose.yaml; echo "grep=$?"
test ! -e .env && echo "sem .env"
docker port "$(docker compose ps -q db)" | wc -l
```

Esperado: `grep=1` (nenhuma linha); `sem .env`; `0` (nenhuma porta do banco publicada no host). Obs.: `docker compose port db 5432` não serve como prova: no Compose v2.40 ele responde `:0` com código 0 mesmo sem porta publicada.

Ao final da avaliação: `./scripts/down.sh` e remover `$D`.

## Mapeamento

| Critério do PRD | Itens |
| --- | --- |
| CA-F01-01 | C-01, C-11 |
| CA-F01-02 | C-03, C-04 |
| CA-F01-03 | C-05 |
| CA-F01-04 | C-02, C-04 |
| CA-F01-05 | C-06, C-07, C-08 |
| CA-F01-06 | C-09 |
| Harness (portabilidade, obrigatório) | C-10 |

A F01 é raiz do grafo: não é consumidora de nenhum critério cross-feature (XF-01, XF-02 e XF-03 são cobertos nos contratos de F02, F03 e F04).
