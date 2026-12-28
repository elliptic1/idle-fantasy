#!/usr/bin/env bash
# Installs or updates the dev-notes service for the current user. Safe to run again.
set -euo pipefail

src=$(cd "$(dirname "$0")" && pwd)
share="$HOME/.local/share/if-dev-notes"
units="$HOME/.config/systemd/user"
port=8776
https_port=8444

# free: nothing on the HTTPS port; ours: already pointing here; taken: something else.
serve=$(tailscale serve status --json | python3 -I -c '
import json, sys
https_port, target = sys.argv[1], sys.argv[2]
config = json.loads(sys.stdin.read() or "{}") or {}
state = "free"
for part in [config, *(config.get("Foreground") or {}).values()]:
    web = [v for k, v in (part.get("Web") or {}).items() if k.endswith(":" + https_port)]
    funnel = any(k.endswith(":" + https_port) and v for k, v in (part.get("AllowFunnel") or {}).items())
    if not web and https_port not in (part.get("TCP") or {}):
        continue
    ours = part is config and not funnel and web == [{"Handlers": {"/": {"Proxy": target}}}]
    state = "ours" if ours else "taken"
    if state == "taken":
        break
print(state)
' "$https_port" "http://127.0.0.1:$port")

if [ "$serve" = taken ]; then
  echo "error: tailscale serve port $https_port is already serving something else (tailscale serve status)" >&2
  exit 1
fi

install -D -m 0644 "$src/server.py" "$share/server.py"
install -D -m 0644 "$src/if-dev-notes.service" "$units/if-dev-notes.service"
systemctl --user daemon-reload
systemctl --user enable if-dev-notes.service
systemctl --user restart if-dev-notes.service

healthy=
for _ in $(seq 30); do
  if curl -fsS --max-time 2 "http://127.0.0.1:$port/health" >/dev/null 2>&1; then
    healthy=1
    break
  fi
  sleep 1
done
if [ -z "$healthy" ]; then
  echo "error: the service did not answer /health (journalctl --user -u if-dev-notes)" >&2
  exit 1
fi

if [ "$serve" = free ]; then
  tailscale serve --bg --https="$https_port" "http://127.0.0.1:$port"
fi

echo "dev-notes is running."
if [ "$(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null)" != yes ]; then
  echo "To keep it running while logged out: loginctl enable-linger"
fi
echo "Set the GitHub secret the internal testing build uses (run inside the repo):"
# The hostname is worked out when you run the line, so it is never written down.
cat <<EOF
  gh secret set DEV_NOTES_URL --body "https://\$(tailscale status --json --peers=false | python3 -I -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))'):$https_port"
EOF
