# Dev notes

Internal testing builds of the game have a note button. A dictated note is POSTed to a small service
on the Linux box, which starts a T3 Code agent thread with it.

Flow: game -> HTTPS on the tailnet (`tailscale serve`, port 8444) -> `server.py` on
`127.0.0.1:8776` -> `t3 thread start` in a new worktree from `origin/develop`.

It uses the CLI of the build the T3 server is running from; `DEV_NOTES_T3` names another one.

## Access rules

A note starts an agent with full access to the machine. `POST /note` is accepted only when:

- it has the header `X-Idle-Fantasy-Note: 1`, a `*.ts.net` Host and a JSON body up to 64 KiB;
- `X-Forwarded-For` is exactly one tailnet address, and `tailscale whois` says it is an Android or
  iOS device, untagged, belonging to the same user as this machine. Any error refuses the note.

At most 10 launches in 10 minutes. Never expose it with `tailscale funnel`. Anything already running
on the box can forge these headers.

Body: `{"id": "<8-64 letters, digits, dashes>", "text": "...", "context": {"version", "platform",
"place", "level"}}`. Sending the same `id` again returns the first result without a second thread.

## Install

    tools/dev-notes/install.sh

Run it again after changing `server.py`. It prints the command that sets the `DEV_NOTES_URL` secret.

## Moving to another computer

Since 2027-01-02 it runs on `t3os`. On the new box: clone the repo to `~/workspace/idle-fantasy`, add it as a T3
project, sign in `gh` and Claude, run `install.sh`, then set the secret. An installed build can be pointed at the new
box at once: note window, "Sends to", type its Tailscale name.

## Logs and saved notes

    journalctl --user -u if-dev-notes -f

Every accepted note is kept in `~/.local/state/if-dev-notes/notes.jsonl`, including ones that failed
to launch. `ids.json` there remembers which ids were already launched.

## Switch off

    systemctl --user disable --now if-dev-notes
    tailscale serve --https=8444 off
