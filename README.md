# Catraca

MVP de venda de ingressos para eventos pequenos. Documentação completa na entrega final; esta seção "Como rodar" é provisória.

## Como rodar

Requisitos no host: Docker (com Compose v2), Git e Node.js LTS. Nada mais é instalado no host: dependências, migrações e seed rodam dentro dos containers.

```sh
./scripts/up.sh      # build da imagem, migrações, seed; retorna com o produto saudável
./scripts/down.sh    # derruba tudo o que a subida iniciou (os dados do banco persistem)
./scripts/gates.sh   # lint (eslint), tipos (tsc --noEmit) e testes (node --test) num projeto Docker separado
./scripts/burst.sh <eventId> [n]   # n (padrão 30) compras simultâneas pela API de parceiros; conta os status HTTP
```

- Endereço: `http://localhost:8080` (produto e API de parceiros no mesmo endereço). `GET /health` → `{"status":"ok"}`.
- Variáveis opcionais: `CATRACA_PORT` (padrão `8080`) e `COMPOSE_PROJECT_NAME` (padrão `catraca`) para subir uma segunda cópia em paralelo, ex.: `CATRACA_PORT=18082 COMPOSE_PROJECT_NAME=catraca-f02 ./scripts/up.sh` (derrube com as mesmas variáveis).
- Nenhum `.env` é necessário; o banco não publica porta no host.

## Credenciais de desenvolvimento

Criadas pela seed (idempotente: roda a cada subida sem duplicar). Não são segredos.

| Conta | E-mail | Senha |
| --- | --- | --- |
| Organizador A | `organizador.a@catraca.local` | `catraca123` |
| Organizador B | `organizador.b@catraca.local` | `catraca123` |
| Participante | `participante@catraca.local` | `catraca123` |

Chave de desenvolvimento da API de parceiros: `catraca-parceiro-dev` (cabeçalho `X-Api-Key`; rotas em `/api/partner/*`, ex.: `curl -s -H "X-Api-Key: catraca-parceiro-dev" http://localhost:8080/api/partner/events`). Novos participantes se cadastram em `/cadastro`; organizadores existem só pela seed.
