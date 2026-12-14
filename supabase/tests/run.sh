#!/usr/bin/env bash
# Spins up a throwaway Postgres, applies supabase/migrations, runs api.test.mts. Leaves nothing behind.
set -euo pipefail
cd "$(dirname "$0")"
B=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1); B=${B:-$(dirname "$(command -v initdb)")}
D=$(mktemp -d /var/tmp/cmpg.XXXX); chmod 777 "$D"
RUN() { if [ "$(id -u)" = 0 ]; then su postgres -c "$*"; else bash -c "$*"; fi; }
trap 'RUN "$B/pg_ctl -D $D/data stop -m fast" >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
RUN "$B/initdb -D $D/data -A trust -U postgres" >/dev/null
RUN "$B/pg_ctl -D $D/data -o \"-p 54330 -k $D\" -l $D/log start -w" >/dev/null
P="psql -h $D -p 54330 -U postgres -v ON_ERROR_STOP=1 -q"
$P -c 'create database cm'
$P -d cm -f supabase-stub.sql
for m in ../migrations/*.sql; do $P -d cm -f "$m" 2>&1 | grep -v NOTICE || true; done
[ -d node_modules/pg ] || npm i --no-save --no-audit --no-fund pg@8 >/dev/null
PGHOST=$D PGPORT=54330 node --experimental-strip-types api.test.mts
node --experimental-strip-types mail.test.mts
