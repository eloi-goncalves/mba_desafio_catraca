# Spec — F01 Fundação e contas

## Contexto

- PRD: seção "F01 — Fundação e contas" (`specs/PRD.md`), critérios **CA-F01-01..06**. A F01 é a raiz do grafo e não consome nada; é provedora de XF-01 (F02), XF-02 (F03) e XF-03 (F04).
- Regras: R13 (participante e visitante fora da área de organizador) e os papéis do brief (visitante, participante, organizador vindo da seed, parceiro). Harness: um comando sobe tudo a partir de um clone limpo, com a seed; um derruba; um roda os gates; seed idempotente com dois organizadores e um participante; nenhuma chave real.
- Esta spec fixa a stack, o layout de pastas, o harness e as convenções que todas as features seguintes usam. Mudança aqui depois da F01 exige commit `docs(F01): …` com motivo.

## Decisões

| # | Decisão | Justificativa |
| --- | --- | --- |
| D1 | **Node.js 24 LTS + TypeScript**, executando os `.ts` direto pelo *type stripping* nativo do Node 24 (sem etapa de build). `tsconfig.json` com `"erasableSyntaxOnly": true`, `"allowImportingTsExtensions": true`, `"verbatimModuleSyntax": true`, `"noEmit": true`, `"strict": true`, `"module"/"moduleResolution": "nodenext"`; imports relativos com extensão `.ts`; `package.json` com `"type": "module"`. | Uma linguagem só, e o avaliador já tem Node; sem compilação, o mesmo código roda nos testes e no container. `tsc --noEmit` é o gate de tipos. |
| D2 | **Fastify 5** com páginas **renderizadas no servidor** (template strings + `esc()`), formulários HTML `application/x-www-form-urlencoded` (`@fastify/formbody`) e sessão por cookie assinado (`@fastify/cookie`). | Toda a interface fica exercitável por `curl` com cookie jar, que é como o avaliador (um agente) a usa. |
| D3 | **PostgreSQL 17** em container, SQL explícito com **`pg`** (`Pool` com `max: 20`), migrações SQL versionadas e trava `SELECT … FOR UPDATE` por evento (F04, F08). | Trava de linha transacional para R07/R03/R11; pool folgado para a rajada de 30 compras simultâneas. |
| D4 | Testes com **`node:test`** (`node --test`), lint com **ESLint 9** (flat config + `typescript-eslint`), tipos com **`tsc --noEmit`**. | Zero dependência extra de runner; os testes rodam os mesmos `.ts` do produto. |
| D5 | Versões **exatas** no `package.json` (sem `^`/`~`) e `package-lock.json` versionado; imagens Docker com tag exata. | Reprodutibilidade no clone limpo do avaliador. |
| D6 | Um único servidor em `http://localhost:${CATRACA_PORT:-8080}`: produto (`$WEB`) e API de parceiros (`$API`) no mesmo endereço. | Uma porta para o `down` encerrar e o avaliador conferir. |
| D7 | Entrypoint do container: **migrar → seed → iniciar worker do gateway (F03) → escutar**; o servidor só abre a porta depois da seed; `/health` só responde 200 nesse ponto. | `up.sh` com `--wait` só retorna com a seed carregada (CA-F01-01). |
| D8 | Senha com `node:crypto` `scrypt` (sal aleatório de 16 bytes, chave de 64 bytes), guardada como `scrypt:<sal base64>:<hash base64>`; comparação com `timingSafeEqual`. | Sem dependência nativa; a senha nunca é guardada em claro (CA-F01-05). |
| D9 | Sessão: cookie `catraca_sessao` assinado com `SESSION_SECRET`, valor = `id` do usuário, `HttpOnly`, `SameSite=Lax`, `Path=/`; `POST /sair` limpa o cookie. | Simples, sem tabela de sessão; suficiente para um MVP local. |
| D10 | Guardas: um hook global `onRequest` protege **todo** caminho que começa com `/organizador` (inclusive rotas inexistentes): visitante → `303 Location: /entrar`; usuário que não é organizador → `403` com a página "Acesso negado" (sem dado algum). | Cobre "qualquer rota `/organizador/**`" sem depender de cada rota lembrar da guarda (R13). |
| D11 | Credenciais e chave de parceiro são **valores de desenvolvimento fixos**, versionados no `compose.yaml`/seed e documentados no `README.md`; nenhum `.env` é necessário. | Clone limpo sobe sem passo extra; não são segredos reais. |
| D12 | Migrações nomeadas **por feature**: `migrations/F0N-NNN-<descricao>.sql`, aplicadas em ordem lexicográfica, registradas em `schema_migrations(nome, aplicada_em)`, cada uma numa transação, sob `pg_advisory_lock(727274)`. | Features paralelas (W1, W4) criam migrações sem colidir no número; a ordem F01 < F02 < … respeita o grafo. A trava evita corrida entre processos de teste. |
| D13 | IDs de domínio são strings com prefixo + 10 caracteres aleatórios minúsculos de `[a-z0-9]` via `crypto.randomInt` (`usr_`, `evt_`, `tkt_`). Utilitário `novoId(prefixo)` em `src/ids.ts`. | O enunciado pede IDs como string; prefixo ajuda a ler evidências. |
| D14 | Fuso: container com `TZ=America/Sao_Paulo`; datas guardadas em `timestamptz`; a conversão de/para o horário local é explícita (F02). | FORA-07; datas legíveis na interface. |

### Versões fixadas

| Item | Versão |
| --- | --- |
| Imagem do app | `node:24.23.0-bookworm-slim` |
| Imagem do banco | `postgres:17.12-bookworm` |
| `fastify` | `5.12.8` |
| `@fastify/cookie` | `11.1.5` |
| `@fastify/formbody` | `9.0.2` |
| `pg` | `8.23.1` |
| `typescript` (dev) | `6.0.3` |
| `@types/node` (dev) | `24.19.4` |
| `@types/pg` (dev) | `8.23.1` |
| `eslint` (dev) | `9.39.5` |
| `@eslint/js` (dev) | `9.39.5` |
| `typescript-eslint` (dev) | `8.75.0` |

Se uma versão não instalar no momento da implementação, use a patch mais próxima da mesma linha e registre o motivo num commit `docs(F01): …`.

## Layout de pastas

```text
.
├── AGENTS.md  CLAUDE.md  README.md
├── .gitattributes  .gitignore  .dockerignore
├── package.json  package-lock.json  tsconfig.json  eslint.config.js
├── Dockerfile  compose.yaml  compose.gates.yaml
├── scripts/            up.sh  down.sh  gates.sh  (burst.sh na F05)   — POSIX sh, LF, 100755
├── migrations/         F01-001-usuarios.sql  (F02-…, F03-…, F04-… nas features seguintes)
├── src/
│   ├── main.ts         entrypoint: migrar → seed → iniciarGateway (F03) → listen
│   ├── app.ts          construirApp({ pool }) → FastifyInstance (usado pelos testes com inject)
│   ├── config.ts       leitura de PORT, DATABASE_URL, SESSION_SECRET, PARTNER_API_KEY, GATEWAY_DELAY_SCALE
│   ├── db.ts           criarPool(), comTransacao(pool, fn), tipo Executor (Pool | PoolClient)
│   ├── migrar.ts       migrar(pool)
│   ├── seed.ts         seed(pool)
│   ├── ids.ts          novoId(prefixo)
│   ├── html.ts         esc(), layout({ titulo, usuario, corpo }), formatarReais(cents), formatarDataHora(date)
│   └── contas/         tipos.ts (Papel, Usuario)  senha.ts  sessao.ts  guardas.ts  rotas.ts
└── tests/
    ├── helpers/        banco.ts (prepara o banco de teste) · app.ts (constrói o app e faz login via inject)
    ├── unit/           *.test.ts
    └── integration/    *.test.ts
```

Cada feature seguinte cria a sua pasta em `src/` (`eventos/`, `gateway/`, `compra/`, `parceiros/`, `checkin/`, `painel/`, `cancelamento/`) e registra as rotas em `src/app.ts`.

## Harness

### `Dockerfile` (multi-stage)

- `deps`: `FROM node:24.23.0-bookworm-slim`, `WORKDIR /app`, copia `package.json` e `package-lock.json`, `RUN npm ci`.
- `dev` (usado pelos gates): `FROM deps`, `COPY . .`.
- `runtime` (usado pelo `compose.yaml`): `FROM node:24.23.0-bookworm-slim`, `ENV NODE_ENV=production`, `npm ci --omit=dev`, copia `src/` e `migrations/`, `USER node`, `EXPOSE 8080`, `CMD ["node", "src/main.ts"]`.
- `.dockerignore`: `node_modules`, `.git`, `specs`, `*.md`, `coverage`.

### `compose.yaml`

- `name: catraca` (sobrescrevível por `COMPOSE_PROJECT_NAME`, que tem precedência sobre `name:`).
- Serviço `db`: `postgres:17.12-bookworm`; `POSTGRES_USER=catraca`, `POSTGRES_PASSWORD=catraca`, `POSTGRES_DB=catraca`, `TZ=America/Sao_Paulo`; volume nomeado `dbdata:/var/lib/postgresql/data`; **sem `ports`**; healthcheck `pg_isready -U catraca -d catraca` (intervalo 2 s, 30 tentativas).
- Serviço `app`: `build: { context: ., target: runtime }`; `init: true` (SIGTERM chega ao Node); `ports: ["${CATRACA_PORT:-8080}:8080"]`; `depends_on: { db: { condition: service_healthy } }`; ambiente fixo:
  - `PORT=8080`
  - `DATABASE_URL=postgres://catraca:catraca@db:5432/catraca`
  - `SESSION_SECRET=catraca-dev-session-secret-nao-e-segredo`
  - `PARTNER_API_KEY=catraca-parceiro-dev`
  - `TZ=America/Sao_Paulo`
  - **sem** `GATEWAY_DELAY_SCALE` e sem qualquer chave de pagamento.
- Healthcheck do `app`: `node -e "fetch('http://localhost:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"` (intervalo 2 s, 60 tentativas, `start_period` 5 s).

### `compose.gates.yaml`

- Sem `name:` fixo: o projeto é passado pelo `gates.sh` como `-p "${COMPOSE_PROJECT_NAME:-catraca}-gates"`.
- `db`: mesma imagem e credenciais, dados em `tmpfs` (efêmero), sem `ports`, healthcheck igual.
- `test`: `build: { context: ., target: dev }`; ambiente `DATABASE_URL=postgres://catraca:catraca@db:5432/catraca`, `SESSION_SECRET=gates`, `PARTNER_API_KEY=catraca-parceiro-dev`, `TZ=America/Sao_Paulo`, **`GATEWAY_DELAY_SCALE=0.01`**; `depends_on` com `service_healthy`; `command: sh -c "npm run lint && npm run typecheck && npm test"`; sem `ports`.

### Scripts (POSIX `sh`, `set -eu`, `cd "$(dirname "$0")/.."` no início)

| Script | Comportamento |
| --- | --- |
| `scripts/up.sh` | `docker compose up -d --build --wait`; ao final imprime `Catraca no ar em http://localhost:${CATRACA_PORT:-8080}` e as credenciais de desenvolvimento. Exit ≠ 0 se a subida falhar. |
| `scripts/down.sh` | `docker compose down --remove-orphans` (**sem `-v`**: os dados persistem e a seed roda de novo sobre eles). |
| `scripts/gates.sh` | `P="${COMPOSE_PROJECT_NAME:-catraca}-gates"`; `docker compose -p "$P" -f compose.gates.yaml build`; `docker compose -p "$P" -f compose.gates.yaml run --rm test` (guarda o código de saída); `docker compose -p "$P" -f compose.gates.yaml down -v --remove-orphans`; `exit` com o código do `run` (ou do `build`, se ele falhou). Imprime `GATES OK` ou `GATES FALHARAM (código N)`. |

### `package.json` — scripts

| Script | Comando |
| --- | --- |
| `start` | `node src/main.ts` |
| `lint` | `eslint .` |
| `typecheck` | `tsc --noEmit` |
| `test` | `node --test --test-reporter=tap --test-concurrency=1 "tests/**/*.test.ts"` |

O repórter TAP é fixo para que a saída dos gates seja a mesma com ou sem TTY: cada teste aparece como `ok N - <nome>` / `not ok N - <nome>` (indentado quando é subteste) e o resumo traz `# pass N` e `# fail 0`. Os nomes dos testes (`describe`/`test`) começam pelo assunto (ex.: `gateway: …`, `compra: 30 reservas simultâneas …`), para o avaliador localizá-los com `grep`.

`eslint.config.js` ignora `node_modules/**` e `specs/**` (relatórios de avaliação nunca são tocados por formatador ou lint). Não há Prettier.

## Modelo de dados

`migrations/F01-001-usuarios.sql`:

```sql
CREATE TABLE users (
  id            text PRIMARY KEY,                 -- usr_<10>
  name          text NOT NULL CHECK (length(trim(name)) > 0),
  email         text NOT NULL UNIQUE,             -- guardado em minúsculas, sem espaços nas pontas
  password_hash text NOT NULL,                    -- scrypt:<sal>:<hash>
  role          text NOT NULL CHECK (role IN ('organizer', 'participant')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
```

`schema_migrations(nome text PRIMARY KEY, aplicada_em timestamptz NOT NULL DEFAULT now())` é criada por `migrar()`.

### Seed (`src/seed.ts`, idempotente)

`INSERT … ON CONFLICT (email) DO NOTHING` para:

| Conta | Nome | E-mail | Senha | Papel |
| --- | --- | --- | --- | --- |
| Organizador A | `Organizador A` | `organizador.a@catraca.local` | `catraca123` | `organizer` |
| Organizador B | `Organizador B` | `organizador.b@catraca.local` | `catraca123` | `organizer` |
| Participante | `Participante Seed` | `participante@catraca.local` | `catraca123` | `participant` |

O hash é calculado na hora; se a conta já existe, nada muda. A seed não cria eventos.

## Interfaces providas

### Rotas HTTP

| Método e rota | Entrada | Resposta |
| --- | --- | --- |
| `GET /health` | — | `200 {"status":"ok"}` |
| `GET /cadastro` | — | `200`, formulário `method="post" action="/cadastro"` com `<input name="nome">`, `<input name="email" type="email">`, `<input name="senha" type="password">`. Não existe campo de papel. |
| `POST /cadastro` | `nome`, `email`, `senha` (form) | sucesso: cria `participant`, abre a sessão, `303 Location: /`. Campo vazio (após `trim`) ou e-mail sem `@`: `422` com o formulário e `<p class="erro">Preencha nome, e-mail e senha válidos</p>`. E-mail já cadastrado (comparação em minúsculas): `409` com `<p class="erro">E-mail já cadastrado</p>`. Qualquer campo extra (ex.: `role`, `papel`) é ignorado. |
| `GET /entrar` | — | `200`, formulário `action="/entrar"` com `email` e `senha`. |
| `POST /entrar` | `email`, `senha` | sucesso: abre a sessão e `303` para `/organizador/eventos` (organizador) ou `/` (participante). Falha: `401` com `<p class="erro">E-mail ou senha inválidos</p>`. |
| `POST /sair` | — | limpa o cookie e `303 Location: /`. |
| `GET /organizador` | — | (guardada) `200` com "Área do organizador" e link para `/organizador/eventos`. |
| `GET /organizador/eventos` | — | (guardada) `200` com o título "Meus eventos" e nenhuma lista: índice provisório, destino do login do organizador. Fica em `src/contas/rotas.ts`; a F02 remove essa rota ao registrar a lista real (registrar as duas derruba a subida com rota duplicada). |
| `GET /` | — | página inicial com o layout (a F02 a transforma na vitrine). |

O layout (`layout()`) mostra no topo: visitante → links "Entrar" e "Criar conta"; logado → `<span class="usuario">Olá, <nome></span>` e um formulário `POST /sair` com o botão "Sair"; participante → link "Meus ingressos" (`/meus-ingressos`, F04); organizador → link "Meus eventos" (`/organizador/eventos`, F02).

### Funções e tipos (`src/contas/*`, `src/db.ts`, `src/html.ts`)

```ts
type Papel = 'organizer' | 'participant';
interface Usuario { id: string; name: string; email: string; role: Papel }
type Executor = import('pg').Pool | import('pg').PoolClient;

// db.ts
criarPool(url?: string): Pool
comTransacao<T>(pool: Pool, fn: (tx: PoolClient) => Promise<T>): Promise<T>   // BEGIN/COMMIT/ROLLBACK
// contas/senha.ts
gerarHash(senha: string): Promise<string>
conferirSenha(senha: string, hash: string): Promise<boolean>
// contas/sessao.ts
usuarioDaSessao(req: FastifyRequest): Usuario | null      // preenchido por hook global em req.usuario
abrirSessao(reply: FastifyReply, usuarioId: string): void
fecharSessao(reply: FastifyReply): void
// contas/guardas.ts  (preHandlers)
exigeOrganizador(req, reply)   // visitante → 303 /entrar; não organizador → 403 "Acesso negado"
exigeParticipante(req, reply)  // visitante → 303 /entrar; não participante → 403 "Acesso negado"
// html.ts
esc(s: string): string
layout(o: { titulo: string; usuario: Usuario | null; corpo: string }): string
formatarReais(cents: number): string        // 35000 → "R$ 350,00" (espaço comum U+0020)
formatarDataHora(d: Date): string           // "dd/mm/aaaa HH:MM" em America/Sao_Paulo
// app.ts
construirApp(o: { pool: Pool }): Promise<FastifyInstance>
```

`req.usuario` é preenchido por um hook global `onRequest` (lê o cookie assinado e busca o usuário); rotas `/api/partner/**` não leem sessão.

## Interfaces consumidas

Nenhuma (raiz do grafo).

## Casos de erro

| Situação | Resposta |
| --- | --- |
| Visitante em `/organizador` ou qualquer `/organizador/**` (existente ou não) | `303 Location: /entrar`, corpo sem dados |
| Participante em `/organizador/**` | `403`, página "Acesso negado" sem nome, número ou ingresso de evento |
| Cookie adulterado ou de usuário inexistente | tratado como visitante |
| Cadastro com campo vazio / e-mail inválido | `422` + mensagem; nada é criado |
| Cadastro com e-mail existente | `409` + "E-mail já cadastrado"; nada é criado |
| Login inválido | `401` + "E-mail ou senha inválidos" |
| Banco indisponível na subida | o container sai com erro; `up.sh --wait` falha com exit ≠ 0 |

## Riscos

- **CRLF / bit executável:** `.gitattributes` `* text=auto eol=lf`; bit `100755` dado com `git update-index --chmod=+x`; conferir `git ls-files --eol` e `git ls-files -s scripts`.
- **`down` mascarando a seed:** o `down` não usa `-v`, então o re-up exercita a idempotência da seed (CA-F01-02/04).
- **Nome do projeto pela pasta:** `name: catraca` garante que `down` encontre o que o `up` criou em qualquer pasta de clone.
- **CSRF:** mitigado por `SameSite=Lax`; fora do escopo do MVP.
- **Type stripping:** sintaxe não apagável (enum, namespace, parameter properties) quebra a execução; `erasableSyntaxOnly` faz o `tsc` acusar antes.
