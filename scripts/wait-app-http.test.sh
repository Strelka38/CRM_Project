#!/usr/bin/env bash
# Behavioral tests for scripts/wait-app-http.sh. No Docker, no deploy.
# Run: bash scripts/wait-app-http.test.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck disable=SC1091
source "$ROOT/scripts/wait-app-http.sh"

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"; [[ -n "${SERVER_PID:-}" ]] && kill "$SERVER_PID" 2>/dev/null || true' EXIT

cat > "$TMP/compose" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
cmd="$1"
case "$cmd" in
  logs)
    cat "${LOG_FILE:?}"
    ;;
  exec)
    n=0
    [[ -f "${COUNT_FILE:?}" ]] && n="$(cat "$COUNT_FILE")"
    n=$((n + 1))
    printf '%s' "$n" > "$COUNT_FILE"
    if [[ "${FAKE_EXEC_SLEEP:-0}" != "0" ]]; then
      sleep "$FAKE_EXEC_SLEEP"
    fi
    need="$(cat "${SUCCEED_ON:?}")"
    if [[ "$n" -ge "$need" ]]; then
      exit 0
    fi
    exit 1
    ;;
  *)
    echo "unexpected: $*" >&2
    exit 2
    ;;
esac
SH
chmod +x "$TMP/compose"

reset_fake() {
  printf '%s\n' "$1" > "$TMP/log"
  printf '0' > "$TMP/count"
  printf '%s' "$2" > "$TMP/succeed"
  export LOG_FILE="$TMP/log"
  export COUNT_FILE="$TMP/count"
  export SUCCEED_ON="$TMP/succeed"
  unset FAKE_EXEC_SLEEP
}

# Log marker alone is not readiness.
reset_fake "==> Entrypoint done, server process starting" 99
export APP_HTTP_TIMEOUT=2
export APP_HTTP_INTERVAL=1
set +e
out="$(wait_app_http "$TMP/compose" 2>&1)"
status=$?
set -e
[[ "$status" -ne 0 ]] || fail "log line must not count as ready: $out"
[[ "$out" == *"не ответило по HTTP"* ]] || fail "timeout should say HTTP: $out"
[[ "$out" == *"ОШИБКА: контейнер app не стартовал."* ]] || fail "timeout should print the banner: $out"
[[ "$out" == *"server process starting"* ]] || fail "timeout should dump logs: $out"

# Fresh FATAL fails without waiting out the timeout.
reset_fake "FATAL: AUTH_SECRET is required in production" 99
export APP_HTTP_TIMEOUT=30
export APP_HTTP_INTERVAL=5
start=$(date +%s)
set +e
out="$(wait_app_http "$TMP/compose" 2>&1)"
status=$?
set -e
end=$(date +%s)
[[ "$status" -ne 0 ]] || fail "FATAL should fail the wait: $out"
[[ "$out" == *"FATAL"* ]] || fail "FATAL should be in the dumped log: $out"
[[ $((end - start)) -lt 5 ]] || fail "FATAL should return before the timeout ($((end - start))s)"

# HTTP success wins even if an old readiness phrase is in the log.
reset_fake "Starting application" 1
export APP_HTTP_TIMEOUT=5
export APP_HTTP_INTERVAL=1
export APP_HTTP_FAIL_NOTE="Снимок (если делали) лежит в backups/."
set +e
out="$(wait_app_http "$TMP/compose" 2>&1)"
status=$?
set -e
[[ "$status" -eq 0 ]] || fail "HTTP success should return 0: $out"
[[ "$out" == *"Приложение ответило по HTTP."* ]] || fail "success line missing: $out"
unset APP_HTTP_FAIL_NOTE

# Second poll succeeds.
reset_fake "Applying migrations" 2
export APP_HTTP_TIMEOUT=6
export APP_HTTP_INTERVAL=1
set +e
out="$(wait_app_http "$TMP/compose" 2>&1)"
status=$?
set -e
[[ "$status" -eq 0 ]] || fail "retry should reach HTTP: $out"
[[ "$(cat "$TMP/count")" -eq 2 ]] || fail "expected 2 exec attempts, got $(cat "$TMP/count")"

# Probe duration counts toward the deadline. A 1s probe must not be followed
# by the full 10s interval once less than that remains.
reset_fake "booting" 99
export APP_HTTP_TIMEOUT=3
export APP_HTTP_INTERVAL=10
export FAKE_EXEC_SLEEP=1
start=$(date +%s)
set +e
out="$(wait_app_http "$TMP/compose" 2>&1)"
status=$?
set -e
end=$(date +%s)
unset FAKE_EXEC_SLEEP
[[ "$status" -ne 0 ]] || fail "slow probes should still time out: $out"
[[ "$out" == *"не ответило по HTTP"* ]] || fail "slow probes should hit the timeout error: $out"
took=$((end - start))
[[ "$took" -ge 2 ]] || fail "deadline returned too early (${took}s)"
[[ "$took" -le 6 ]] || fail "deadline must include probe time, took ${took}s (interval is 10s)"

# The probe itself: 2xx/3xx is ready; 500 is not; a closed port is not.
if ! command -v node >/dev/null 2>&1; then
  fail "node is required to test the HTTP probe"
fi

node -e '
const fs = require("fs");
const http = require("http");
const s = http.createServer((req, res) => {
  if (req.url === "/500") {
    res.writeHead(500);
    res.end();
    return;
  }
  res.writeHead(302, { Location: "/login" });
  res.end();
});
s.listen(0, "127.0.0.1", () => {
  fs.writeSync(1, String(s.address().port));
});
' > "$TMP/port" &
SERVER_PID=$!
for _ in 1 2 3 4 5 6 7 8 9 10; do
  [[ -s "$TMP/port" ]] && break
  sleep 0.1
done
PORT="$(cat "$TMP/port")"
[[ -n "$PORT" ]] || fail "probe server did not start"

set +e
APP_HTTP_PORT="$PORT" APP_HTTP_PATH="/" node -e "$(app_http_probe_js)"
probe_status=$?
APP_HTTP_PORT="$PORT" APP_HTTP_PATH="/500" node -e "$(app_http_probe_js)"
down_status=$?
APP_HTTP_PORT=1 APP_HTTP_PATH="/" node -e "$(app_http_probe_js)"
closed_status=$?
set -e
[[ "$probe_status" -eq 0 ]] || fail "302 must count as an HTTP response"
[[ "$down_status" -ne 0 ]] || fail "500 must not count as an HTTP response"
[[ "$closed_status" -ne 0 ]] || fail "closed port must not count as an HTTP response"

echo "scripts/wait-app-http.test.sh ok"
