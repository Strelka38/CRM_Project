#!/usr/bin/env bash
# Tests for docker/prod-secrets.sh. Run: bash scripts/prod-secrets.test.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck disable=SC1091
source "$ROOT/docker/prod-secrets.sh"

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

is_forbidden_auth_secret "build-time-placeholder-not-used-at-runtime" \
  || fail "placeholder should be forbidden"
is_forbidden_auth_secret "$(printf 'a%.0s' {1..32})" \
  && fail "random secret must not be forbidden"

is_weak_bootstrap_password "manager123" || fail "manager123 is weak"
is_weak_bootstrap_password "changeme" || fail "changeme is weak"
is_weak_bootstrap_password "short" || fail "short is weak"
is_weak_bootstrap_password "solid-pass-9x" && fail "solid-pass-9x should be ok"

set +e
out="$(
  unset AUTH_SECRET NEXTAUTH_SECRET BOOTSTRAP_MANAGER_PASSWORD
  export NODE_ENV=production
  require_runtime_secrets 2>&1
)"
status=$?
set -e
[[ "$status" -ne 0 ]] || fail "expected non-zero without AUTH_SECRET"
[[ "$out" == *"AUTH_SECRET"* ]] || fail "message should mention AUTH_SECRET: $out"

# Every start: AUTH only. Missing/weak bootstrap password must not block restart.
set +e
out="$(
  unset BOOTSTRAP_MANAGER_PASSWORD
  export NODE_ENV=production
  export AUTH_SECRET="$(printf 'x%.0s' {1..32})"
  export BOOTSTRAP_MODE=prod
  require_runtime_secrets 2>&1
)"
status=$?
set -e
[[ "$status" -eq 0 ]] || fail "bootstrap password must not be required at every start: $out"

set +e
out="$(
  export NODE_ENV=production
  export AUTH_SECRET="$(printf 'z%.0s' {1..32})"
  export BOOTSTRAP_MODE=prod
  export BOOTSTRAP_MANAGER_PASSWORD=manager123
  require_runtime_secrets 2>&1
)"
status=$?
set -e
[[ "$status" -eq 0 ]] || fail "weak bootstrap password must not fail runtime AUTH check: $out"

set +e
out="$(
  unset AUTH_SECRET NEXTAUTH_SECRET BOOTSTRAP_MODE BOOTSTRAP_MANAGER_PASSWORD
  export NODE_ENV=development
  require_runtime_secrets 2>&1
)"
status=$?
set -e
[[ "$status" -eq 0 ]] || fail "non-prod should skip checks: $out"

grep -q 'migrate resolve --applied' "$ROOT/docker/entrypoint.sh" \
  && fail "entrypoint must not auto-suggest migrate resolve --applied"
grep -q 'ERROR: prisma seed FAILED' "$ROOT/docker/entrypoint.sh" \
  || fail "prod seed must fail-fast"
grep -q 'is_weak_bootstrap_password' "$ROOT/install.sh" \
  || fail "install.sh should use shared password checker"
grep -q 'is_weak_admin_password' "$ROOT/install.sh" \
  && fail "install.sh should not duplicate the denylist"
grep -q 'is_weak_bootstrap_password' "$ROOT/scripts/pack-vps-archive.sh" \
  || fail "pack-vps-archive deploy.sh should use shared password checker"
grep -q 'is_weak_admin_password' "$ROOT/scripts/pack-vps-archive.sh" \
  && fail "pack-vps-archive should not duplicate the denylist"
grep -q 'ОШИБКА: контейнер app не стартовал' "$ROOT/scripts/wait-app-http.sh" \
  || fail "HTTP wait should surface a start failure"
grep -q 'APP_HTTP_FAIL_NOTE' "$ROOT/scripts/pack-vps-archive.sh" \
  || fail "update.sh should pass a failure note into the HTTP wait"
grep -q 'wait_app_http' "$ROOT/install.sh" \
  || fail "install.sh should wait for HTTP"
hits="$(grep -c 'wait_app_http' "$ROOT/scripts/pack-vps-archive.sh")"
[[ "$hits" -ge 2 ]] || fail "deploy.sh and update.sh should both wait for HTTP (found $hits)"
grep -q 'Starting application' "$ROOT/install.sh" \
  && fail "install.sh must not treat a log line as readiness"
grep -q 'Starting application' "$ROOT/scripts/pack-vps-archive.sh" \
  && fail "archive scripts must not treat a log line as readiness"
grep -q 'Starting application' "$ROOT/docker/entrypoint.sh" \
  && fail "entrypoint log marker should be replaced"
grep -q 'server process starting' "$ROOT/docker/entrypoint.sh" \
  || fail "entrypoint should say the server process is starting"
grep -q 'FALLBACK=' "$ROOT/scripts/pack-vps-archive.sh" \
  && fail "pack must not fall back to an older archive image"
grep -q 'dist/bsg-crm-vps-' "$ROOT/scripts/pack-vps-archive.sh" \
  && fail "pack must not read crm-app.tar.gz from an old dist archive"
grep -q 'не перезаписываю' "$ROOT/install.sh" \
  || fail "install.sh should refuse to overwrite .env"
guard_line="$(grep -n 'не перезаписываю' "$ROOT/install.sh" | head -1 | cut -d: -f1)"
write_line="$(grep -nF 'cat > "$ROOT/.env"' "$ROOT/install.sh" | head -1 | cut -d: -f1)"
[[ -n "$guard_line" && -n "$write_line" && "$guard_line" -lt "$write_line" ]] \
  || fail "install.sh .env guard must run before writing .env (guard=$guard_line write=$write_line)"
grep -q 'isProductionLike' "$ROOT/web/prisma/seed.ts" \
  || fail "seed should treat NODE_ENV=production as production bootstrap"
awk '
  /async function main/ { inmain=1 }
  inmain && /isProductionLike/ { saw=1 }
  inmain && saw && /return;/ && !ret { ret=NR }
  inmain && /clearCatalog/ { clear=NR }
  inmain && /importCatalog/ { imp=NR }
  inmain && /ensureSpecialtiesAndEmployee/ { demo=NR }
  END {
    if (!(saw && ret && clear && imp && demo && ret < clear && clear < imp && ret < demo)) exit 1
  }
' "$ROOT/web/prisma/seed.ts" \
  || fail "production seed must return before demo users and catalog import"
grep -q 'password unchanged' "$ROOT/web/prisma/seed.ts" \
  || fail "repeat bootstrap should leave the admin password unchanged"
grep -q 'Specialties: created' "$ROOT/web/prisma/seed.ts" \
  || fail "repeat bootstrap should report created and unchanged specialties"

echo "scripts/prod-secrets.test.sh ok"
