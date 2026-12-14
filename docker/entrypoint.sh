#!/bin/sh
set -eu

# shellcheck disable=SC1091
. "$(dirname "$0")/prod-secrets.sh" 2>/dev/null || . /prod-secrets.sh

echo "==> Checking production secrets..."
require_runtime_secrets

host="${POSTGRES_HOST:-db}"
port="${POSTGRES_PORT:-5432}"
echo "==> Waiting for database at ${host}:${port}..."
i=0
until node -e "const n=require('net');const h=process.env.POSTGRES_HOST||'db';const p=Number(process.env.POSTGRES_PORT||5432);const s=n.connect(p,h,()=>{s.end();process.exit(0)});s.on('error',()=>process.exit(1))"; do
  i=$((i + 1))
  if [ "$i" -ge 60 ]; then
    echo "Database is not ready after 60s (${host}:${port})" >&2
    exit 1
  fi
  sleep 1
done

# Prisma migrations are the source of truth for the schema. A failure must
# stop the container — never serve app code against a lagging/broken schema.
echo "==> Applying migrations (prisma migrate deploy)..."
if ! npx prisma migrate deploy; then
  cat >&2 <<'EOF'

########################################################################
##  ERROR: prisma migrate deploy FAILED — refusing to start the app.
##  Fix the migration, then restart the container.
##
##  Inspect:   docker compose logs app
##    docker compose run --rm --no-deps --entrypoint sh app -c \
##      'npx prisma migrate status'
##  Do not mark a migration applied unless you have compared the
##  entire migration SQL with the live schema.
##  Then:      docker compose up -d app
########################################################################

EOF
  npx prisma migrate status >&2 || true
  exit 1
fi

echo "==> Schema safety net (frozen; new changes go into prisma/migrations)..."
if ! npx prisma db execute --schema prisma/schema.prisma --file prisma/ensure-columns.sql; then
  echo "WARN: ensure-columns.sql failed — trying TS ensure-schema" >&2
fi
if ! npx tsx prisma/ensure-schema.ts; then
  echo "WARN: ensure-schema failed — app will still start" >&2
fi

echo "==> Bootstrapping (safe if already initialized)..."
if ! npx tsx prisma/seed.ts; then
  if [ "${NODE_ENV:-}" = "production" ] || [ "${BOOTSTRAP_MODE:-}" = "prod" ]; then
    cat >&2 <<'EOF'

########################################################################
##  ERROR: prisma seed FAILED — refusing to start the app.
##  Inspect:   docker compose logs app
########################################################################

EOF
    exit 1
  fi
  echo "WARN: seed failed — app will still start" >&2
fi

echo "==> Entrypoint done, server process starting"
exec "$@"
