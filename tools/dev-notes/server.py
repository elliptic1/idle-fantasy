#!/usr/bin/env python3
"""Turns a note dictated in the game into a T3 Code agent thread. See README.md.

A note starts an agent with full access to this machine: every check fails closed.
Listens on 127.0.0.1 only, behind `tailscale serve`.
"""

import ipaddress
import json
import os
import re
import signal
import subprocess
import sys
import threading
import time
import unicodedata
from concurrent.futures import Future
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BODY = 64 * 1024
MAX_TEXT = 8000
ID_PATTERN = re.compile(r"[0-9A-Za-z-]{8,64}")
TAILNETS = (ipaddress.ip_network("100.64.0.0/10"), ipaddress.ip_network("fd7a:115c:a1e0::/48"))
SOCKET_TIMEOUT = 10
BODY_TIMEOUT = 20
TAILSCALE_TIMEOUT = 5
FETCH_TIMEOUT = 20
LAUNCH_TIMEOUT = float(os.environ.get("DEV_NOTES_LAUNCH_TIMEOUT") or 90)
RATE_LIMIT = 10
RATE_WINDOW = 600
KEEP_IDS = 200

PORT = int(os.environ.get("DEV_NOTES_PORT") or 8776)
T3 = os.environ.get("DEV_NOTES_T3")
PROJECT = os.path.expanduser(os.environ.get("DEV_NOTES_PROJECT") or "~/workspace/idle-fantasy")
STATE_DIR = os.path.expanduser(os.environ.get("DEV_NOTES_STATE") or "~/.local/state/if-dev-notes/")

# What t3 says when it refused before making a thread. After any other failure there may be one.
NOT_STARTED = ("No running T3 Code server", "No T3 Code project matches", "The server refused the arguments")

UNKNOWN_OUTCOME = (504, {"ok": False, "error": "The note may have gone through. Check T3 before sending it again."})


class NotStarted(Exception):
    """The launch failed and there is certainly no thread."""


def log(message):
    print(message, file=sys.stderr, flush=True)


def failure(status, error):
    return status, {"ok": False, "error": error}


class Notes:
    """Launches each note id once and remembers the outcome across restarts."""

    def __init__(self, directory):
        os.makedirs(directory, mode=0o700, exist_ok=True)
        self.state_path = os.path.join(directory, "ids.json")
        self.notes_path = os.path.join(directory, "notes.jsonl")
        self.lock = threading.Lock()
        self.inflight = {}
        self.launches = []
        # id -> threadId, or None when a launch may or may not have happened.
        self.done = {}
        try:
            with open(self.state_path, encoding="utf-8") as file:
                self.done = dict(json.load(file))
        except FileNotFoundError:
            pass
        # Any other error stops the service: forgetting ids could start a note twice.

    def _persist(self):
        """Call with the lock held."""
        while len(self.done) > KEEP_IDS:
            del self.done[next(iter(self.done))]
        temp = self.state_path + ".tmp"
        with open(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as file:
            json.dump(list(self.done.items()), file)
            file.flush()
            os.fsync(file.fileno())
        os.replace(temp, self.state_path)

    def _save_note(self, record):
        with self.lock:
            fd = os.open(self.notes_path, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
            with open(fd, "a", encoding="utf-8") as file:
                file.write(json.dumps(record) + "\n")

    def submit(self, note_id, text, context):
        with self.lock:
            if note_id in self.done and note_id not in self.inflight:
                thread_id = self.done[note_id]
                return UNKNOWN_OUTCOME if thread_id is None else (200, {"ok": True, "threadId": thread_id})
            future = self.inflight.get(note_id)
            owner = future is None
            if owner:
                future = self.inflight[note_id] = Future()
        if not owner:
            return future.result()

        result = failure(500, "Your computer could not handle the note.")
        try:
            result = self._launch_once(note_id, text, context)
        except Exception as error:
            log(f"note {note_id}: {type(error).__name__}: {error}")
        finally:
            with self.lock:
                del self.inflight[note_id]
            future.set_result(result)
        return result

    def _launch_once(self, note_id, text, context):
        # Saved before anything can refuse it, so nothing dictated is lost.
        self._save_note({"at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "id": note_id,
                         "text": text, "context": context})
        with self.lock:
            now = time.monotonic()
            self.launches = [at for at in self.launches if now - at < RATE_WINDOW]
            if len(self.launches) >= RATE_LIMIT:
                return failure(429, "Too many notes in a few minutes. Try again later.")
            self.launches.append(now)
            # Recorded as unknown first: if the service dies mid-launch, a retry must not launch again.
            self.done[note_id] = None
            try:
                self._persist()
            except OSError:
                del self.done[note_id]
                raise

        thread_id, unknown = None, True
        try:
            thread_id = start_thread(build_message(text, context))
        except NotStarted as error:
            unknown = False
            log(f"note {note_id}: not started: {error}")
        except Exception as error:
            log(f"note {note_id}: launch failed: {type(error).__name__}: {error}")

        with self.lock:
            if thread_id:
                self.done[note_id] = thread_id
            elif not unknown:
                del self.done[note_id]
            try:
                self._persist()
            except OSError as error:
                log(f"note {note_id}: could not save state: {error}")
        if thread_id:
            return 200, {"ok": True, "threadId": thread_id}
        if unknown:
            return UNKNOWN_OUTCOME
        return failure(502, "Your computer could not start the agent. Check that T3 is running.")


def clean(value):
    text = "".join(" " if unicodedata.category(c)[0] in "CZ" else c for c in str(value))
    return text.strip()[:80]


def build_message(text, context):
    details = []
    if isinstance(context, dict):
        for key in ("version", "platform", "place", "level"):
            value = context.get(key)
            if value is not None and clean(value):
                details.append(f"{key}: {clean(value)}")
    paragraph = ("Sent by Todd from inside the game with the in-game note button (internal testing build). "
                 "It was probably dictated, so read odd words by sound.")
    if details:
        paragraph += " " + ", ".join(details) + "."
    paragraph += (" Follow AGENTS.md: ship it to internal testing (develop). Todd is on the phone, "
                  "so make sensible choices rather than stopping to ask.")
    return f"{text}\n\n{paragraph}"


def t3_command():
    """The CLI of the build that runs the T3 server: the installed `t3` can be too old to talk to it."""
    if T3:
        return [os.path.expanduser(T3)]
    try:
        with open(os.path.expanduser("~/.t3/userdata/server-runtime.json"), encoding="utf-8") as file:
            pid = int(json.load(file)["pid"])
        with open(f"/proc/{pid}/cmdline", encoding="utf-8") as file:
            argv = file.read().split("\0")
        command = argv[:argv.index("serve")]
        if command and all(os.path.isabs(part) and os.path.exists(part) for part in command):
            return command
    except (OSError, ValueError, KeyError, TypeError) as error:
        log(f"using the installed t3: {error}")
    return [os.path.expanduser("~/.t3/bin/t3")]


def start_thread(message):
    """Returns the new thread id. Raises NotStarted, or anything else when a thread may exist."""
    try:
        fetch = subprocess.run(["git", "-C", PROJECT, "fetch", "-q", "origin", "develop"],
                               stdin=subprocess.DEVNULL, capture_output=True, timeout=FETCH_TIMEOUT,
                               env={**os.environ, "GIT_TERMINAL_PROMPT": "0"})
        if fetch.returncode:
            log(f"git fetch failed: {fetch.stderr.decode(errors='replace').strip()}")
    except (OSError, subprocess.TimeoutExpired) as error:
        log(f"git fetch failed: {error}")

    command = t3_command()
    if not os.access(command[0], os.X_OK):
        raise NotStarted(f"{command[0]} is missing")
    run = subprocess.run(
        [*command, "thread", "start", "--provider", "claudeAgent", "--model", "claude-opus-5-6",
         "--option", "effort=medium", "--worktree", "origin/develop", "--json", PROJECT, "-"],
        input=message.encode(), capture_output=True, timeout=LAUNCH_TIMEOUT)
    stdout = run.stdout.decode(errors="replace")
    said = f"{run.stderr.decode(errors='replace')}\n{stdout}".strip()[:4000]
    if run.returncode:
        kind = NotStarted if any(reason in said for reason in NOT_STARTED) else RuntimeError
        raise kind(f"t3 exited {run.returncode}: {said}")
    for line in reversed(stdout.splitlines()):
        try:
            thread_id = json.loads(line)["threadId"]
        except (ValueError, KeyError, TypeError):
            continue
        if isinstance(thread_id, str) and thread_id:
            return thread_id
    raise RuntimeError(f"t3 returned no threadId: {said}")


def tailscale_json(*args):
    run = subprocess.run(["tailscale", *args], stdin=subprocess.DEVNULL, capture_output=True,
                         timeout=TAILSCALE_TIMEOUT, check=True)
    return json.loads(run.stdout)


def peer_allowed(forwarded):
    """True only for one of the owner's own untagged phones or tablets on the tailnet."""
    try:
        if len(forwarded) != 1 or "%" in forwarded[0]:
            return False
        address = ipaddress.ip_address(forwarded[0].strip())
        if not any(address in network for network in TAILNETS):
            return False
        node = tailscale_json("whois", "--json", str(address))["Node"]
        me = tailscale_json("status", "--json", "--peers=false")["Self"]["UserID"]
        return (node["Hostinfo"]["OS"].lower() in ("android", "ios")
                and not node.get("Tags")
                and isinstance(me, int) and me != 0
                and node["User"] == me)
    except Exception as error:
        log(f"peer check failed: {type(error).__name__}: {error}")
        return False


class Handler(BaseHTTPRequestHandler):
    timeout = SOCKET_TIMEOUT
    note_id = "-"
    unread = 0

    def log_message(self, format, *args):
        pass

    def reply(self, status, body):
        # Closing with unread input resets the connection and can lose the response.
        self.read_body(self.unread)
        data = json.dumps(body).encode()
        self.close_connection = True
        path = getattr(self, "path", "-")
        headers = getattr(self, "headers", None)
        peer = headers.get("X-Forwarded-For", "-") if headers else "-"
        log(f"{self.command or '-'} {path[:40]!r} {status} peer={peer[:45]!r} id={self.note_id}")
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Connection", "close")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(data)
        except OSError as error:
            log(f"could not send the response: {error}")

    def fail(self, status, error):
        self.reply(*failure(status, error))

    def send_error(self, code, message=None, explain=None):
        # The base class calls this for unsupported methods and malformed requests.
        self.fail(404 if code == 501 else code, "Not found." if code == 501 else "Bad request.")

    def read_body(self, length):
        """Reads up to length bytes within a deadline; returns what arrived."""
        self.unread = 0
        chunks, deadline = [], time.monotonic() + BODY_TIMEOUT
        try:
            while length > 0 and time.monotonic() < deadline:
                chunk = self.rfile.read1(min(length, 8192))
                if not chunk:
                    break
                chunks.append(chunk)
                length -= len(chunk)
        except OSError:
            pass
        return b"".join(chunks)

    def do_GET(self):
        if self.path == "/health":
            self.reply(200, {"ok": True})
        else:
            self.fail(404, "Not found.")

    def do_POST(self):
        lengths = self.headers.get_all("Content-Length") or []
        length = None
        if len(lengths) == 1 and re.fullmatch(r"[0-9]{1,12}", lengths[0]) and "Transfer-Encoding" not in self.headers:
            length = int(lengths[0])
            self.unread = min(length, 16 * MAX_BODY)
        if self.path != "/note":
            return self.fail(404, "Not found.")
        if self.headers.get_all("X-Idle-Fantasy-Note") != ["1"]:
            return self.fail(403, "This request did not come from the game.")
        # A web page using DNS rebinding could set the headers above, but not get a tailnet host name.
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0].rstrip(".").lower()
        if not host.endswith(".ts.net"):
            return self.fail(403, "This request did not come through Tailscale.")
        if self.headers.get_content_type() != "application/json":
            return self.fail(415, "The note must be sent as JSON.")
        if length is None:
            return self.fail(411, "The note's size is missing.")
        if length > MAX_BODY:
            return self.fail(413, "The note is too large.")
        raw = self.read_body(length)
        if not peer_allowed(self.headers.get_all("X-Forwarded-For") or []):
            return self.fail(403, "This device is not allowed to send notes.")
        try:
            if len(raw) != length:
                raise ValueError("short body")
            data = json.loads(raw.decode())
            text, note_id = data["text"], data["id"]
            if not isinstance(text, str) or not isinstance(note_id, str):
                raise ValueError("wrong types")
            text.encode()  # lone surrogates cannot be passed on
        except (ValueError, KeyError, TypeError, RecursionError):
            return self.fail(400, "The note could not be read.")
        if not ID_PATTERN.fullmatch(note_id):
            return self.fail(400, "The note's id is not valid.")
        self.note_id = note_id
        if not text.strip():
            return self.fail(400, "The note is empty.")
        if len(text) > MAX_TEXT:
            return self.fail(400, "The note is too long.")
        self.reply(*self.server.notes.submit(note_id, text, data.get("context")))


class Server(ThreadingHTTPServer):
    # Let a launch in progress finish and be recorded when the service stops.
    daemon_threads = False


def main():
    server = Server(("127.0.0.1", PORT), Handler)
    server.notes = Notes(STATE_DIR)
    stop = lambda *_: threading.Thread(target=server.shutdown).start()
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    log(f"dev-notes listening on 127.0.0.1:{PORT}")
    server.serve_forever()
    server.server_close()


if __name__ == "__main__":
    main()
