#!/usr/bin/env bash
# Kumi Mail against the real Stalwart on the NAS (read-only towards the server; nothing on it is changed).
# Builds if needed, then serves on 127.0.0.1:3000 behind a local same-origin proxy.
# Open http://127.0.0.1:3080   Stop: dev/stop.sh   Rebuild after code changes: dev/start.sh --build
set -e
cd "$(dirname "$0")/.."
LOGS="${KUMI_LOG_DIR:-$HOME/.cache/kumi-mail}"; mkdir -p "$LOGS"   # outside the repo: the dev server watches it
set -a; . dev/kumi.env; . dev/.secrets.env; set +a
export JMAP_SERVER_URL=http://127.0.0.1:3080 HOSTNAME=127.0.0.1 PORT=3000
if [ "$1" = "--build" ] || [ ! -f .next/BUILD_ID ]; then npm run build > "$LOGS/build.log" 2>&1 || { echo "build failed, see $LOGS/build.log"; exit 1; }; fi
nohup node dev/same-origin-proxy.mjs > "$LOGS/proxy.log" 2>&1 &
nohup npm start > "$LOGS/app.log" 2>&1 &
echo "Kumi Mail starting: open http://127.0.0.1:3080  (logs in $LOGS)"
