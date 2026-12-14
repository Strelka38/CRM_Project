#!/bin/sh
# Shared prod secret checks for docker/entrypoint.sh and install/deploy prompts.
# Keep rules in sync with web/src/lib/prod-secrets.ts
# shellcheck shell=sh
#
# AUTH_SECRET: every production-like start.
# Bootstrap password: install/deploy prompt + prisma seed (first admin only).

AUTH_SECRET_MIN_LENGTH=32
BOOTSTRAP_PASSWORD_MIN_LENGTH=8

is_forbidden_auth_secret() {
  case "$1" in
    build-time-placeholder-not-used-at-runtime|\
    dev-secret-change-me-in-production-32chars|\
    generate-a-long-random-string|\
    changeme|secret|password)
      return 0
      ;;
    *)
      return 1
      ;;
  esac
}

is_weak_bootstrap_password() {
  _pw="$1"
  _len=$(printf '%s' "$_pw" | wc -c | tr -d ' ')
  if [ "$_len" -lt "$BOOTSTRAP_PASSWORD_MIN_LENGTH" ]; then
    return 0
  fi
  _lower=$(printf '%s' "$_pw" | tr '[:upper:]' '[:lower:]')
  case "$_lower" in
    manager123|changeme|password|admin|admin123|12345678|qwerty|qwerty123|secret|password123)
      return 0
      ;;
    *)
      return 1
      ;;
  esac
}

require_runtime_secrets() {
  _prod_like=0
  if [ "${NODE_ENV:-}" = "production" ] || [ "${BOOTSTRAP_MODE:-}" = "prod" ]; then
    _prod_like=1
  fi
  if [ "$_prod_like" -eq 0 ]; then
    return 0
  fi

  _secret="${AUTH_SECRET:-${NEXTAUTH_SECRET:-}}"
  if [ -z "$_secret" ]; then
    echo "FATAL: AUTH_SECRET is required in production (set a long random value in .env)" >&2
    exit 1
  fi
  _slen=$(printf '%s' "$_secret" | wc -c | tr -d ' ')
  if [ "$_slen" -lt "$AUTH_SECRET_MIN_LENGTH" ]; then
    echo "FATAL: AUTH_SECRET must be at least ${AUTH_SECRET_MIN_LENGTH} characters" >&2
    exit 1
  fi
  if is_forbidden_auth_secret "$_secret"; then
    echo "FATAL: AUTH_SECRET is a known placeholder — generate a new random secret" >&2
    exit 1
  fi
}
