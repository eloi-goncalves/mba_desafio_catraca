#!/bin/sh
# Rajada: dispara N (padrão 30) compras simultâneas pela API de parceiros num evento e conta os
# status HTTP (sort | uniq -c). Num evento de lotação 5 a saída esperada é "5 202" e "25 409".
# Uso: ./scripts/burst.sh <eventId> [n]   (API e KEY do ambiente; padrões do README)
set -eu

if [ "$#" -lt 1 ] || [ -z "$1" ]; then
  echo "uso: $0 <eventId> [n]" >&2
  exit 2
fi

E="$1"
N="${2:-30}"
API="${API:-http://localhost:${CATRACA_PORT:-8080}}"
KEY="${KEY:-catraca-parceiro-dev}"

seq "$N" | xargs -P "$N" -I{} curl -s -o /dev/null -w "%{http_code}\n" \
  -X POST "$API/api/partner/events/$E/purchases" \
  -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c
