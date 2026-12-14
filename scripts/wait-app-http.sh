#!/usr/bin/env bash
# Wait until the app container answers with HTTP 2xx/3xx.
# 4xx/5xx and connection errors are not readiness: poll until the deadline.
# A log line is not readiness: entrypoint prints it before the server listens.
#
#   wait_app_http "${COMPOSE[@]}"
#
# Env:
#   APP_HTTP_TIMEOUT   seconds (default 180)
#   APP_HTTP_INTERVAL  poll interval seconds (default 2)
#   APP_HTTP_PORT      inside the app container (default 3000)
#   APP_HTTP_PATH      path to request (default /login)
#   APP_HTTP_FAIL_NOTE optional extra line in the error banner
app_http_probe_js() {
  cat <<'JS'
const port = process.env.APP_HTTP_PORT || "3000";
const path = process.env.APP_HTTP_PATH || "/login";
const rawBudget = Number(process.env.APP_HTTP_PROBE_MS || "4000");
const budget = Number.isFinite(rawBudget) && rawBudget > 0 ? rawBudget : 4000;
const timeoutMs = budget < 4000 ? budget : 4000;
fetch("http://127.0.0.1:" + port + path, {
  redirect: "manual",
  signal: AbortSignal.timeout(timeoutMs),
})
  .then(function (r) {
    process.exit(r.status >= 200 && r.status < 400 ? 0 : 1);
  })
  .catch(function () {
    process.exit(1);
  });
JS
}

app_http_since() {
  if date -u -d '2 seconds ago' +%Y-%m-%dT%H:%M:%SZ >/dev/null 2>&1; then
    date -u -d '2 seconds ago' +%Y-%m-%dT%H:%M:%SZ
  else
    date -u -v-2S +%Y-%m-%dT%H:%M:%SZ
  fi
}

app_http_fail() {
  local why="$1"
  shift
  echo >&2
  echo "########################################################################" >&2
  echo "##  ОШИБКА: контейнер app не стартовал." >&2
  echo "##  ${why}" >&2
  if [[ -n "${APP_HTTP_FAIL_NOTE:-}" ]]; then
    echo "##  ${APP_HTTP_FAIL_NOTE}" >&2
  fi
  echo "##  Логи ниже." >&2
  echo "########################################################################" >&2
  "$@" logs --tail=80 app >&2 || true
  return 1
}

wait_app_http() {
  if [[ "$#" -lt 1 ]]; then
    echo "wait_app_http: нужна команда compose" >&2
    return 1
  fi

  local timeout="${APP_HTTP_TIMEOUT:-180}"
  local interval="${APP_HTTP_INTERVAL:-2}"
  local port="${APP_HTTP_PORT:-3000}"
  local path="${APP_HTTP_PATH:-/login}"
  local since probe logs last
  local start deadline now elapsed remain probe_ms
  since="$(app_http_since)"
  probe="$(app_http_probe_js)"
  # Wall clock. Time inside the probe counts; do not add only the sleep interval.
  start="$(date +%s)"
  deadline=$((start + timeout))

  echo "==> Жду HTTP-ответ приложения (127.0.0.1:${port}${path}, таймаут ${timeout}с)..."

  while true; do
    now="$(date +%s)"
    if [[ "$now" -ge "$deadline" ]]; then
      break
    fi
    remain=$((deadline - now))
    probe_ms=$((remain * 1000))
    if [[ "$probe_ms" -gt 4000 ]]; then
      probe_ms=4000
    fi

    logs="$("$@" logs --since "$since" --tail=40 app 2>/dev/null || true)"
    if "$@" exec -T \
      -e "APP_HTTP_PORT=${port}" \
      -e "APP_HTTP_PATH=${path}" \
      -e "APP_HTTP_PROBE_MS=${probe_ms}" \
      app node -e "$probe" >/dev/null 2>&1; then
      echo "    Приложение ответило по HTTP."
      return 0
    fi

    if printf '%s\n' "$logs" | grep -Eq "FATAL:|ERROR: prisma migrate deploy FAILED|ERROR: prisma seed FAILED"; then
      app_http_fail "В логе текущего запуска есть FATAL / ошибка migrate или seed." "$@" || return 1
    fi

    now="$(date +%s)"
    elapsed=$((now - start))
    if [[ "$elapsed" -gt "$timeout" ]]; then
      elapsed="$timeout"
    fi
    last="$(printf '%s\n' "$logs" | awk 'NF{line=$0} END{print line}')"
    last="${last:0:180}"
    if [[ -n "$last" ]]; then
      echo "    ${elapsed}с — ответа нет; лог: ${last}"
    else
      echo "    ${elapsed}с — ответа нет"
    fi

    if [[ "$now" -ge "$deadline" ]]; then
      break
    fi
    remain=$((deadline - now))
    if [[ "$interval" -lt "$remain" ]]; then
      sleep "$interval"
    else
      sleep "$remain"
    fi
  done

  app_http_fail "Приложение не ответило по HTTP за ${timeout}с." "$@" || return 1
}
