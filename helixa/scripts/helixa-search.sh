#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "Usage: helixa-search.sh <query>" >&2
  echo "Example: helixa-search.sh clawdbot" >&2
  exit 1
fi

query=$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$1")
"$(dirname "$0")/helixa-get.sh" "/api/v2/agents" "search=$query"
