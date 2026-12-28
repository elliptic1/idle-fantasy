// tools/dev-notes/server.py with fake t3, tailscale and git executables: a note starts an agent with full
// access to the machine, so who gets through and how often it launches are what matter.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SERVER = join(import.meta.dirname, "..", "tools", "dev-notes", "server.py");
const skip = spawnSync("python3", ["--version"]).status === 0 ? false : "python3 is not installed";

const PHONE = "100.64.0.1";
const WHOIS: Record<string, object> = {
  [PHONE]: { User: 7, Hostinfo: { OS: "android" } },
  "fd7a:115c:a1e0::2": { User: 7, Hostinfo: { OS: "iOS" } },
  "100.64.0.3": { User: 7, Hostinfo: { OS: "linux" } },
  "100.64.0.4": { User: 8, Hostinfo: { OS: "android" } },
  "100.64.0.5": { User: 7, Hostinfo: { OS: "android" }, Tags: ["tag:ci"] },
  "192.168.1.5": { User: 7, Hostinfo: { OS: "android" } },
};

// The fakes. t3 takes its behaviour from <dir>/mode and records each call in <dir>/calls.
const FAKES: Record<string, string> = {
  t3: `
import json, os, sys, time, uuid
dir = os.environ["FAKE_DIR"]
message = sys.stdin.buffer.read().decode()
name = uuid.uuid4().hex
with open(os.path.join(dir, "calls", name), "w") as f:
    json.dump({"argv": sys.argv[1:], "stdin": message}, f)
try:
    mode = open(os.path.join(dir, "mode")).read()
except FileNotFoundError:
    mode = ""
if mode == "fail":
    sys.exit("secret stderr detail")
if mode == "off":
    sys.exit("No running T3 Code server uses secret stderr detail")
if mode == "noid":
    print("{}")
    sys.exit(0)
if mode == "hang":
    time.sleep(30)
if mode == "slow":
    time.sleep(0.5)
print(json.dumps({"threadId": "thread-" + name}))
`,
  tailscale: `
import json, os, sys
if sys.argv[1] == "status":
    print(json.dumps({"Self": {"UserID": 7}}))
else:
    node = json.loads(os.environ["FAKE_WHOIS"]).get(sys.argv[-1])
    if node is None:
        sys.exit("peer not found")
    print(json.dumps({"Node": node}))
`,
  git: `
import os, sys
with open(os.path.join(os.environ["FAKE_DIR"], "git.log"), "a") as f:
    f.write(" ".join(sys.argv[1:]) + "\\n")
sys.exit(1)
`,
};

interface Reply { status: number; body: any; headers: Record<string, unknown> }

async function start(t: { after(fn: () => unknown): void }, env: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "dev-notes-"));
  mkdirSync(join(dir, "calls"));
  for (const [name, code] of Object.entries(FAKES)) {
    writeFileSync(join(dir, name), `#!/usr/bin/env -S python3 -I -S\n${code}`);
    chmodSync(join(dir, name), 0o755);
  }
  const port = await new Promise<number>((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  let child: ChildProcess;
  let log = "";

  const send = (method: string, path: string, headers: Record<string, string | string[]>, body = "") =>
    new Promise<Reply>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port, method, path, headers, agent: false }, (res) => {
        let text = "";
        res.on("data", (chunk) => (text += chunk));
        res.on("end", () => resolve({ status: res.statusCode!, body: text && JSON.parse(text), headers: res.headers }));
      });
      req.on("error", reject);
      req.end(body);
    });

  const boot = async () => {
    child = spawn("python3", ["-I", SERVER], {
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        FAKE_DIR: dir,
        FAKE_WHOIS: JSON.stringify(WHOIS),
        DEV_NOTES_PORT: String(port),
        DEV_NOTES_T3: join(dir, "t3"),
        DEV_NOTES_PROJECT: join(dir, "repo"),
        DEV_NOTES_STATE: join(dir, "state"),
        ...env,
      },
      stdio: ["ignore", "ignore", "pipe"],
    });
    child.stderr!.on("data", (chunk) => (log += chunk));
    for (let i = 0; i < 200; i++) {
      if (await send("GET", "/health", {}).then((r) => r.status === 200, () => false)) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`server did not start: ${log}`);
  };
  const stop = () =>
    new Promise<void>((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) return resolve();
      child.on("exit", () => resolve());
      child.kill("SIGTERM");
    });
  t.after(async () => {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  await boot();

  const headers = (extra: Record<string, string | string[] | undefined> = {}) => {
    const all: Record<string, string | string[] | undefined> = {
      Host: "box.example.ts.net:8444",
      "X-Idle-Fantasy-Note": "1",
      "Content-Type": "application/json",
      "X-Forwarded-For": PHONE,
      ...extra,
    };
    return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined)) as Record<string, string | string[]>;
  };
  const post = (body: unknown, extra: Record<string, string | string[] | undefined> = {}) => {
    const raw = typeof body === "string" ? body : JSON.stringify(body);
    return send("POST", "/note", { "Content-Length": String(Buffer.byteLength(raw)), ...headers(extra) }, raw);
  };
  return {
    dir, send, post, headers, boot, stop,
    log: () => log,
    mode: (mode: string) => writeFileSync(join(dir, "mode"), mode),
    calls: () => readdirSync(join(dir, "calls")).map((f) => JSON.parse(readFileSync(join(dir, "calls", f), "utf8"))),
  };
}

const note = (id: string, text = "make the boat faster") => ({ id, text });

test("a note starts one thread with the exact command and message", { skip }, async (t) => {
  const s = await start(t);
  const text = "  $(touch pwned); `id` --help\n-x \"quoted\" é ";
  const context = { version: "1.2.3", platform: "android", place: "Old\nTown\u0007" + "x".repeat(200), level: 12, extra: "no" };
  const reply = await s.post({ id: "note-0001", text, context });
  assert.equal(reply.status, 200);
  assert.equal(reply.body.ok, true);
  assert.match(reply.body.threadId, /^thread-/);
  assert.equal(reply.headers["access-control-allow-origin"], undefined);

  const [call, ...rest] = s.calls();
  assert.equal(rest.length, 0);
  assert.deepEqual(call.argv, [
    "thread", "start", "--provider", "claudeAgent", "--model", "claude-opus-5-6", "--option", "effort=medium",
    "--worktree", "origin/develop", "--json", join(s.dir, "repo"), "-",
  ]);
  const place = ("Old Town " + "x".repeat(200)).slice(0, 80);
  assert.equal(call.stdin,
    `${text}\n\nSent by Todd from inside the game with the in-game note button (internal testing build). ` +
    `It was probably dictated, so read odd words by sound. version: 1.2.3, platform: android, place: ${place}, level: 12. ` +
    "Follow AGENTS.md: ship it to internal testing (develop). Todd is on the phone, so make sensible choices rather than stopping to ask.");
  assert.equal(readFileSync(join(s.dir, "git.log"), "utf8"), `-C ${join(s.dir, "repo")} fetch -q origin develop\n`);
  for (const file of ["ids.json", "notes.jsonl"]) assert.equal(statSync(join(s.dir, "state", file)).mode & 0o777, 0o600);
  assert.equal(JSON.parse(readFileSync(join(s.dir, "state", "notes.jsonl"), "utf8")).text, text);
  assert.ok(!s.log().includes("touch pwned"), "note text must not be logged");

  assert.equal((await s.post(note("note-ipv6"), { "X-Forwarded-For": "fd7a:115c:a1e0::2" })).status, 200);
});

test("strangers and malformed requests launch nothing", { skip }, async (t) => {
  const s = await start(t);
  const refused: Record<string, string | string[] | undefined>[] = [
    { "X-Idle-Fantasy-Note": undefined },
    { Host: "rebound.example.com" },
    { "X-Forwarded-For": "100.64.0.3" },
    { "X-Forwarded-For": "100.64.0.4" },
    { "X-Forwarded-For": "100.64.0.5" },
    { "X-Forwarded-For": "100.64.0.9" },
    { "X-Forwarded-For": "192.168.1.5" },
    { "X-Forwarded-For": "nonsense" },
    { "X-Forwarded-For": `${PHONE}, ${PHONE}` },
    { "X-Forwarded-For": [PHONE, PHONE] },
    { "X-Forwarded-For": undefined },
  ];
  for (const extra of refused) {
    const reply = await s.post(note("note-0001"), extra);
    assert.equal(reply.status, 403, JSON.stringify(extra));
    assert.equal(reply.body.ok, false);
    assert.ok(reply.body.error);
  }

  const bad: [unknown, number][] = [
    ["not json", 400], ["[1]", 400], ["null", 400], ["[".repeat(20000), 400],
    [{ id: "note-0001" }, 400], [{ text: "hi" }, 400], [note("note-0001", "  \n "), 400],
    [note("note-0001", "x".repeat(8001)), 400], [note("short"), 400], [note("bad id!!!!"), 400],
    [note("note-0001\n"), 400], [{ id: "note-0001", text: 5 }, 400], ['{"id":"note-0001","text":"\\ud800"}', 400],
    ["x".repeat(65 * 1024), 413],
  ];
  for (const [body, status] of bad) assert.equal((await s.post(body)).status, status, String(JSON.stringify(body)).slice(0, 60));
  assert.equal((await s.post(note("note-0001"), { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await s.send("POST", "/note", { ...s.headers(), "Transfer-Encoding": "chunked" }, "{}")).status, 411);

  for (const [method, path] of [["OPTIONS", "/note"], ["GET", "/note"], ["GET", "/"], ["PUT", "/note"], ["POST", "/health"]]) {
    const reply = await s.send(method, path, {});
    assert.equal(reply.status, 404, `${method} ${path}`);
    assert.equal(reply.body.ok, false);
    assert.equal(reply.headers["access-control-allow-origin"], undefined);
  }
  assert.equal(s.calls().length, 0);
});

test("an id launches once: repeated, concurrent and after a restart", { skip }, async (t) => {
  const s = await start(t);
  s.mode("slow");
  const replies = await Promise.all([1, 2, 3, 4].map(() => s.post(note("note-same"))));
  replies.push(await s.post(note("note-same")));
  await s.stop();
  await s.boot();
  replies.push(await s.post(note("note-same")));
  for (const reply of replies) assert.deepEqual([reply.status, reply.body], [200, replies[0].body]);
  assert.equal(s.calls().length, 1);
});

test("a launch t3 refused is a 502 and can be retried; any other failure may have made a thread", { skip }, async (t) => {
  const s = await start(t);
  s.mode("off");
  const refused = await s.post(note("note-retry"));
  assert.equal(refused.status, 502);
  assert.ok(!refused.body.error.includes("secret"));
  assert.match(s.log(), /secret stderr detail/);
  s.mode("");
  assert.equal((await s.post(note("note-retry"))).status, 200);
  assert.equal(s.calls().length, 2);
  for (const mode of ["fail", "noid"]) {
    s.mode(mode);
    assert.equal((await s.post(note(`note-${mode}`))).status, 504);
    s.mode("");
    assert.equal((await s.post(note(`note-${mode}`))).status, 504, "not launched twice");
  }
  assert.equal(s.calls().length, 4);
});

test("a launch that times out is never repeated", { skip }, async (t) => {
  const s = await start(t, { DEV_NOTES_LAUNCH_TIMEOUT: "1" });
  s.mode("hang");
  const first = await s.post(note("note-slow"));
  assert.equal(first.status, 504);
  assert.equal(first.body.error, "The note may have gone through. Check T3 before sending it again.");
  s.mode("");
  await s.stop();
  await s.boot();
  assert.deepEqual((await s.post(note("note-slow"))).body, first.body);
  assert.equal(s.calls().length, 1);
});

test("at most 10 launches in 10 minutes", { skip }, async (t) => {
  const s = await start(t);
  const replies = [];
  for (let i = 0; i < 11; i++) replies.push(await s.post(note(`note-rate-${i}`)));
  assert.deepEqual(replies.map((r) => r.status), [...Array(10).fill(200), 429]);
  assert.equal((await s.post(note("note-rate-0"))).status, 200, "a known id still answers");
  assert.equal(s.calls().length, 10);
});
