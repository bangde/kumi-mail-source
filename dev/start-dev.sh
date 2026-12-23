#!/usr/bin/env bash
# Kumi Mail dev server (hot reload) against the real Stalwart, via the local proxy.
# Open http://127.0.0.1:3080   Stop: dev/stop.sh
set -e
cd "$(dirname "$0")/.."
LOGS="${KUMI_LOG_DIR:-$HOME/.cache/kumi-mail}"; mkdir -p "$LOGS"   # outside the repo: the dev server watches it
set -a; . dev/kumi.env; . dev/.secrets.env; set +a
export JMAP_SERVER_URL=http://127.0.0.1:3080
nohup node dev/same-origin-proxy.mjs > "$LOGS/proxy.log" 2>&1 &
nohup npm run dev -- -H 127.0.0.1 -p 3000 > "$LOGS/dev.log" 2>&1 &
echo "Kumi Mail (dev, Stalwart) starting: open http://127.0.0.1:3080  (log: $LOGS/dev.log)"
