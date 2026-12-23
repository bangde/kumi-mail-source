#!/usr/bin/env bash
# Kumi Mail with Bulwark's built-in MOCK mail server (no real mailbox; any username/password signs in).
# For UI work and screenshots. Open http://127.0.0.1:3000   Stop: dev/stop.sh
# With --assistant the Kumi Assistant runs against local stand-ins for the AI providers and Twenty (dev/mock-assistant.mjs).
set -e
cd "$(dirname "$0")/.."
LOGS="${KUMI_LOG_DIR:-$HOME/.cache/kumi-mail}"; mkdir -p "$LOGS"   # outside the repo: the dev server watches it
set -a; . dev/kumi.env; . dev/.secrets.env; set +a
export DEV_MOCK_JMAP=true JMAP_SERVER_URL=http://127.0.0.1:3000/api/dev-jmap HOSTNAME=127.0.0.1 PORT=3000
if [ "$1" = "--assistant" ]; then
  export KUMI_ASSISTANT_STAND_IN=http://127.0.0.1:3099
  export ANTHROPIC_BASE_URL=http://127.0.0.1:3099 ANTHROPIC_API_KEY=local-stand-in TWENTY_API_URL=http://127.0.0.1:3099 TWENTY_API_KEY=local-stand-in
  nohup node dev/mock-assistant.mjs > "$LOGS/assistant.log" 2>&1 &
fi
nohup npm run dev -- -H 127.0.0.1 -p 3000 > "$LOGS/mock.log" 2>&1 &
echo "Kumi Mail (mock) starting on http://127.0.0.1:3000  (log: $LOGS/mock.log)"
