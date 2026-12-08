#!/bin/sh
# Derruba tudo o que ./scripts/up.sh iniciou. Os dados do banco persistem (sem -v);
# a seed roda de novo sem erro na próxima subida.
set -eu
cd "$(dirname "$0")/.."

docker compose down --remove-orphans
