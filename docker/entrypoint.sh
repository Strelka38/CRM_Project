#!/bin/sh
set -eu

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
# not keep the app down (the safety net below patches known columns), but it
# has to be impossible to miss in `docker compose logs app`.
echo "==> Applying migrations (prisma migrate deploy)..."
if ! npx prisma migrate deploy; then
  cat >&2 <<'EOF'

########################################################################
##  ERROR: prisma migrate deploy FAILED — DB schema may lag the code.
##  The app still starts; the ensure-schema safety net runs next.
##
##  Inspect:   docker compose exec app npx prisma migrate status
##  A migration failed because its column/type already exists
##  (added earlier by ensure-schema) -> mark it applied:
##    docker compose exec app npx prisma migrate resolve --applied <name>
##  Then:      docker compose restart app
########################################################################

EOF
  npx prisma migrate status >&2 || true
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
  echo "WARN: seed failed — app will still start" >&2
fi

echo "==> Starting application..."
exec "$@"
