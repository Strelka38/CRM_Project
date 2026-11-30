#!/usr/bin/env bash
# Build the app image on a strong machine, then ship it to the VPS.
# Usage:
#   ./scripts/docker-build-export.sh              # writes crm-app.tar.gz
#   ./scripts/docker-build-export.sh user@host:/opt/CRM_Project
# On the VPS after scp:
#   docker load < crm-app.tar.gz
#   docker compose up -d
#
# Before building, runs `npm run check` (typecheck + lint + tests) in web/,
# so a broken tree fails in a minute instead of after the image build.
#   PRE_BUILD_CHECK=typecheck  only `npm run typecheck`
#   PRE_BUILD_CHECK=none       skip the host check (the image build still
#                              typechecks unless SKIP_TYPECHECK=1)
#   SKIP_TYPECHECK=1           emergency: also skip tsc inside the image build
#   PLATFORM=linux/arm64       target platform (default linux/amd64 = VPS)

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

IMAGE="${IMAGE_NAME:-crm-app:latest}"
OUT="${OUT_FILE:-crm-app.tar.gz}"
PLATFORM="${PLATFORM:-linux/amd64}"
PRE_BUILD_CHECK="${PRE_BUILD_CHECK:-check}"
SKIP_TYPECHECK="${SKIP_TYPECHECK:-0}"

case "$PRE_BUILD_CHECK" in
  check|typecheck)
    if [[ ! -d web/node_modules ]]; then
      echo "web/node_modules missing — run 'npm ci' in web/ (or PRE_BUILD_CHECK=none)" >&2
      exit 1
    fi
    echo "==> npm run $PRE_BUILD_CHECK (web/)"
    if ! (cd web && npm run "$PRE_BUILD_CHECK"); then
      echo "Pre-build check failed — image NOT built. Fix the errors above." >&2
      exit 1
    fi
    ;;
  none)
    echo "WARN: PRE_BUILD_CHECK=none — host check skipped" >&2
    ;;
  *)
    echo "PRE_BUILD_CHECK must be check, typecheck or none (got: $PRE_BUILD_CHECK)" >&2
    exit 1
    ;;
esac
if [[ "$SKIP_TYPECHECK" == "1" ]]; then
  echo "WARN: SKIP_TYPECHECK=1 — image is built WITHOUT a TypeScript check" >&2
fi

echo "==> Building $IMAGE for $PLATFORM (BuildKit cache enabled, no --no-cache)"
DOCKER_BUILDKIT=1 docker build --platform "$PLATFORM" \
  --build-arg SKIP_TYPECHECK="$SKIP_TYPECHECK" \
  -t "$IMAGE" -f Dockerfile .

echo "==> Saving $OUT"
docker save "$IMAGE" | gzip -1 > "$OUT"
ls -lh "$OUT"

DEST="${1:-}"
if [[ -n "$DEST" ]]; then
  echo "==> Uploading to $DEST"
  scp "$OUT" "$DEST/"
  echo "On the server:"
  echo "  cd /opt/CRM_Project && gunzip -c crm-app.tar.gz | docker load"
  echo "  docker compose up -d"
fi
