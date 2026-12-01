#!/usr/bin/env bash
# Updates a server set up with deploy/setup.sh to the latest code: pulls, rebuilds and restarts the app. Pending
# database migrations run automatically before the new version starts.
#
#   sudo bash deploy/update.sh
set -euo pipefail

cd "$(dirname "$0")/.."
git pull --ff-only
docker compose up -d --build

# Prints the app's health URL, built from the port Docker actually published (APP_PORT may be e.g. 3000 or
# 127.0.0.1:9000) instead of assuming 3000, where another service on a shared server may be listening.
health_url() {
  local published host
  published="$(docker compose port app 3000 2>/dev/null | head -n1)" || return 1
  [[ -n "$published" ]] || return 1
  host="${published%:*}"
  case "$host" in "" | 0.0.0.0 | "::" | "[::]") host="127.0.0.1" ;; esac
  printf 'http://%s:%s/api/health' "$host" "${published##*:}"
}

for _ in $(seq 1 60); do
  # Only this app's health endpoint answers {"status":"ok",…}; any other page that returns 200 does not count.
  if url="$(health_url)" && curl -fsS "$url" 2>/dev/null | grep -q '"status":"ok"'; then
    echo "Updated and healthy ($url)."
    exit 0
  fi
  sleep 3
done
echo "The app did not become healthy; see: docker compose logs app migrate" >&2
exit 1
