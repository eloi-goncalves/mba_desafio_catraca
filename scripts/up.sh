#!/bin/sh
# Sobe a Catraca (build, migrações, seed) e só retorna com o produto saudável.
set -eu
cd "$(dirname "$0")/.."

docker compose up -d --build --wait

PORTA="${CATRACA_PORT:-8080}"
echo ""
echo "Catraca no ar em http://localhost:${PORTA}"
echo "Credenciais de desenvolvimento (senha catraca123):"
echo "  organizador.a@catraca.local  (organizador A)"
echo "  organizador.b@catraca.local  (organizador B)"
echo "  participante@catraca.local   (participante)"
