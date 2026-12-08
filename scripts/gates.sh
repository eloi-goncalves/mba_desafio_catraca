#!/bin/sh
# Gates: lint (eslint), tipos (tsc --noEmit) e testes (node --test) num projeto Docker separado.
# Sai com o código dos gates e sempre derruba o projeto de gates.
set -eu
cd "$(dirname "$0")/.."

P="${COMPOSE_PROJECT_NAME:-catraca}-gates"
DC="docker compose -p $P -f compose.gates.yaml"

limpar() {
  $DC down -v --remove-orphans >/dev/null 2>&1 || true
}
trap limpar EXIT INT TERM

codigo=0
$DC build || codigo=$?
if [ "$codigo" -eq 0 ]; then
  $DC run --rm test || codigo=$?
fi

if [ "$codigo" -eq 0 ]; then
  echo "GATES OK"
else
  echo "GATES FALHARAM (código $codigo)"
fi
exit "$codigo"
