// Tests of scripts/fixtures/record.js and preflight.js: the recorder that freezes what each role receives from the
// seeded, pinned backend into e2e/fixtures/real. Everything runs against a stub backend on 127.0.0.1 and temporary
// directories: no Docker, no real accounts. Every refusal is proven twice: the exit code and message, and that nothing
// reached the stub and nothing was written.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawn } = require("node:child_process");
const { requestKey } = require("../../e2e/support/requestKey");
const { stableStringify } = require("./requests");
const accounts = require("../seed/accounts.json");
const { ROLE_ACCOUNTS } = require("../../e2e/support/roles");
const { localOnly, checkRecordable, passwordFor } = require("./preflight");
const { record, main } = require("./record");

const ACCOUNTS_FILE = path.join(__dirname, "..", "seed", "accounts-file.js");
const RECORD_JS = path.join(__dirname, "record.js");
const OWNER = "owner";

const ME_PATH = "/users/account/me/fetch/";
const SEED_USERS = { annotator: 6, reviewer: 7, superchecker: 8, manager: 5, owner: 2, admin: 4 };

const cleanup = [];
test.after(() => {
  for (const dir of cleanup) fs.rmSync(dir, { recursive: true, force: true });
});

// ---- helpers ---------------------------------------------------------------------------------------------------------

function b64(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

// JWT-shaped, assembled at run time: no literal token in this file.
function makeJwt(tag) {
  return `${b64({ alg: "none", typ: "JWT" })}.${b64({ tag, n: crypto.randomUUID() })}.${crypto.randomBytes(9).toString("base64url")}`;
}

function entry(method, requestPath, roles, extra = {}) {
  const key = extra.key || requestKey({ method, url: requestPath, body: extra.body });
  const out = { key, method, path: requestPath };
  if (extra.body !== undefined) out.body = extra.body;
  out.roles = roles;
  out.readOnly = extra.readOnly === undefined ? true : extra.readOnly;
  if (!out.readOnly) out.note = "mutation: not recorded; tests give an override";
  return out;
}

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

// A throwaway repository root: ops/ci/core-ref, ops/preview/.state, a clean git clone as the backend, the fixtures dir.
function makeWorld({ entries = [], env = "ci", coreShaOverride, manifest, passwords } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "record-world-"));
  cleanup.push(root);
  const coreDir = path.join(root, "backend-clone");
  fs.mkdirSync(coreDir);
  git(coreDir, "init", "-q");
  git(coreDir, "config", "user.email", "t@preview.shoonya.invalid");
  git(coreDir, "config", "user.name", "t");
  fs.writeFileSync(path.join(coreDir, "README"), "x\n");
  git(coreDir, "add", "README");
  git(coreDir, "commit", "-q", "-m", "x");
  const pin = git(coreDir, "rev-parse", "HEAD");
  fs.mkdirSync(path.join(root, "ops", "ci"), { recursive: true });
  fs.writeFileSync(path.join(root, "ops", "ci", "core-ref"), `${pin}\n`);
  const stateDir = path.join(root, "ops", "preview", ".state");
  fs.mkdirSync(stateDir, { recursive: true });
  fs.writeFileSync(path.join(stateDir, "core-sha"), `${coreShaOverride || pin}\n`);
  if (env !== null) fs.writeFileSync(path.join(stateDir, "env"), `${env}\n`);
  if (manifest !== null) {
    fs.writeFileSync(path.join(stateDir, "manifest.json"), JSON.stringify(manifest || { seedVersion: 1, users: SEED_USERS }, null, 2) + "\n");
  }
  const accountsFile = path.join(stateDir, "accounts.local.json");
  execFileSync(process.execPath, [ACCOUNTS_FILE, "ensure", accountsFile, "--source", "seed"]);
  const state = JSON.parse(fs.readFileSync(accountsFile, "utf8"));
  if (passwords) {
    for (const [key, value] of Object.entries(passwords)) state.accounts[key].password = value;
    fs.writeFileSync(accountsFile, JSON.stringify(state, null, 2));
  }
  const out = path.join(root, "e2e", "fixtures");
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "requests.json"), stableStringify(entries));
  const byEmail = {};
  for (const account of Object.values(state.accounts)) if (account.password) byEmail[account.email] = account.password;
  const manifestUsed = manifest || { seedVersion: 1, users: SEED_USERS };
  return { root, coreDir, pin, stateDir, accountsFile, out, byEmail, state, manifest: manifestUsed };
}

// A stub backend on an ephemeral 127.0.0.1 port. `answer(request)` returns { status, type, json | text, headers }.
async function startStub(answer, world, { opaque = false, identity } = {}) {
  const seen = [];
  const probed = new Set();
  const issued = [];
  const tokens = new Map();
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      const record = { method: req.method, url: req.url, auth: req.headers.authorization || "", body };
      seen.push(record);
      if (req.method === "POST" && req.url === "/users/auth/jwt/create") {
        const given = JSON.parse(body || "{}");
        if (world.byEmail[given.email] !== given.password) {
          res.writeHead(401, { "Content-Type": "application/json" }).end('{"detail":"no"}');
          return;
        }
        const pair = opaque
          ? { access: `tok_${crypto.randomBytes(18).toString("hex")}`, refresh: `tok_${crypto.randomBytes(18).toString("hex")}` }
          : { access: makeJwt("access"), refresh: makeJwt("refresh") };
        tokens.set(pair.access, given.email);
        issued.push(pair.access, pair.refresh);
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(pair));
        return;
      }
      const token = record.auth.replace(/^JWT /, "");
      if (!tokens.has(token)) {
        res.writeHead(401, { "Content-Type": "application/json" }).end('{"detail":"no token"}');
        return;
      }
      // the recorder asks who this token belongs to, once, before it replays anything (M4): the stub answers as the backend would
      if (req.method === "GET" && req.url === ME_PATH && !probed.has(token)) {
        probed.add(token);
        record.probe = true;
        const email = tokens.get(token);
        const key = Object.keys(world.state.accounts).find((k) => world.state.accounts[k].email === email);
        const who = identity ? identity({ email, key }) : { id: SEED_USERS[key], email, username: key };
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(who));
        return;
      }
      const reply = answer({ ...record, email: tokens.get(token), origin: `http://127.0.0.1:${server.address().port}` }) || { status: 404, type: "application/json", json: {} };
      const headers = { "Content-Type": reply.type || "application/json", ...(reply.headers || {}) };
      res.writeHead(reply.status || 200, headers);
      res.end(reply.text !== undefined ? reply.text : reply.json === undefined ? "" : JSON.stringify(reply.json));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  return {
    api: `http://127.0.0.1:${port}`,
    port,
    seen,
    issued,
    // requests that are not the login
    apiCalls: () => seen.filter((r) => !(r.method === "POST" && r.url === "/users/auth/jwt/create") && !r.probe),
    probes: () => seen.filter((r) => r.probe),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function makeIo() {
  const lines = [];
  return { out: (line) => lines.push(`${line}`), err: (line) => lines.push(`${line}`), lines, text: () => lines.join("\n") };
}

function args(world, api, extra = [], { denylist = false } = {}) {
  // tests and CI have no private deny list: they say so (M3)
  return ["--api", api, "--out", world.out, "--root", world.root, "--state-dir", world.stateDir, "--core-dir", world.coreDir, ...(denylist ? [] : ["--no-denylist"]), ...extra];
}

async function run(world, stub, { deps = {}, extra = [], api, denylist = false } = {}) {
  const io = makeIo();
  const code = await main(args(world, api || stub.api, extra, { denylist }), { io, env: {}, ...deps });
  return { code, io, text: io.text() };
}

function listing(dir) {
  return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : null;
}

function hashTree(dir) {
  const hash = crypto.createHash("sha256");
  (function visit(current) {
    for (const name of fs.readdirSync(current).sort()) {
      const full = path.join(current, name);
      if (fs.statSync(full).isDirectory()) visit(full);
      else hash.update(path.relative(dir, full)).update(fs.readFileSync(full));
    }
  })(dir);
  return hash.digest("hex");
}

async function withStub(world, answer, body, options) {
  const stub = await startStub(answer, world, options);
  try {
    return await body(stub);
  } finally {
    await stub.close();
  }
}

// ---- preflight -------------------------------------------------------------------------------------------------------

test("localOnly accepts localhost and 127.0.0.1 and nothing else", () => {
  assert.equal(localOnly("http://localhost:8010").origin, "http://localhost:8010");
  assert.equal(localOnly("http://127.0.0.1:9").origin, "http://127.0.0.1:9");
  for (const bad of [
    "http://example.org:8010",
    "http://localhost.example.org:8010",
    "http://[::1]:8010",
    "http://10.0.0.5:8010",
    "https://localhost:8010",
    "http://user@localhost:8010",
    "http://user:pw@127.0.0.1:8010",
    "localhost:8010",
    "not a url",
    "",
  ]) {
    assert.throws(() => localOnly(bad), /only localhost or 127\.0\.0\.1/, bad);
  }
});

test("checkRecordable is empty for a clean ci stack at the pin", () => {
  const world = makeWorld();
  assert.deepEqual(checkRecordable({ root: world.root, stateDir: world.stateDir, coreDir: world.coreDir }), []);
});

test("checkRecordable names each problem", () => {
  const dev = makeWorld({ env: "dev" });
  assert.match(checkRecordable({ root: dev.root, stateDir: dev.stateDir, coreDir: dev.coreDir }).join("\n"), /ENV=dev: scripts\/preview\.sh up --reset --ci-env/);
  const noEnv = makeWorld({ env: null });
  assert.match(checkRecordable({ root: noEnv.root, stateDir: noEnv.stateDir, coreDir: noEnv.coreDir }).join("\n"), /ENV=/);
  const other = makeWorld({ coreShaOverride: "0123456789abcdef0123456789abcdef01234567" });
  assert.match(checkRecordable({ root: other.root, stateDir: other.stateDir, coreDir: other.coreDir }).join("\n"), /backend 0123456 is running, the pin is [0-9a-f]{7}/);
  const noManifest = makeWorld({ manifest: null });
  assert.match(checkRecordable({ root: noManifest.root, stateDir: noManifest.stateDir, coreDir: noManifest.coreDir }).join("\n"), /no seed manifest/);
  const dirty = makeWorld();
  fs.writeFileSync(path.join(dirty.coreDir, "stray.txt"), "x");
  assert.match(checkRecordable({ root: dirty.root, stateDir: dirty.stateDir, coreDir: dirty.coreDir }).join("\n"), /backend clone has local changes/);
  const missing = makeWorld();
  assert.match(checkRecordable({ root: missing.root, stateDir: missing.stateDir, coreDir: path.join(missing.root, "nowhere") }).join("\n"), /backend clone/);
});

test("checkRecordable refuses a clone that is not at the pin, and a missing or malformed pin", () => {
  const world = makeWorld();
  git(world.coreDir, "commit", "-q", "--allow-empty", "-m", "later");
  assert.match(checkRecordable({ root: world.root, stateDir: world.stateDir, coreDir: world.coreDir }).join("\n"), /clone is at [0-9a-f]{7}, the pin is [0-9a-f]{7}/);
  const nopin = makeWorld();
  fs.rmSync(path.join(nopin.root, "ops", "ci", "core-ref"));
  assert.match(checkRecordable({ root: nopin.root, stateDir: nopin.stateDir, coreDir: nopin.coreDir }).join("\n"), /ops\/ci\/core-ref/);
  const badpin = makeWorld();
  fs.writeFileSync(path.join(badpin.root, "ops", "ci", "core-ref"), "main\n");
  assert.match(checkRecordable({ root: badpin.root, stateDir: badpin.stateDir, coreDir: badpin.coreDir }).join("\n"), /ops\/ci\/core-ref/);
});

test("passwordFor reads one password and never quotes the file in an error", () => {
  const world = makeWorld();
  assert.equal(passwordFor(world.accountsFile, OWNER), world.state.accounts[OWNER].password);
  assert.throws(
    () => passwordFor(world.accountsFile, "nobody"),
    (error) => !JSON.stringify([error.message, error.stderr && error.stderr.toString()]).includes(world.state.accounts[OWNER].password)
  );
});

// ---- the four refusals of a wrong backend ----------------------------------------------------------------------------

for (const [name, mutate, message] of [
  ["refuses another backend sha", () => ({ coreShaOverride: "0123456789abcdef0123456789abcdef01234567" }), /backend 0123456 is running, the pin is/],
  ["refuses ENV=dev", () => ({ env: "dev" }), /ENV=dev/],
  ["refuses without a seed manifest", () => ({ manifest: null }), /no seed manifest/],
]) {
  test(name, async () => {
    const world = makeWorld({ entries: [entry("GET", ME_PATH, [1])], ...mutate() });
    await withStub(world, () => ({ json: {} }), async (stub) => {
      const { code, text } = await run(world, stub);
      assert.equal(code, 1);
      assert.match(text, message);
      assert.equal(stub.seen.length, 0, "no request reached the stub");
      assert.deepEqual(listing(world.out), ["requests.json"]);
    });
  });
}

test("refuses a dirty backend clone", async () => {
  const world = makeWorld({ entries: [entry("GET", ME_PATH, [1])] });
  fs.writeFileSync(path.join(world.coreDir, "local-change.txt"), "x");
  await withStub(world, () => ({ json: {} }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 1);
    assert.match(text, /the backend clone has local changes/);
    assert.equal(stub.seen.length, 0);
    assert.deepEqual(listing(world.out), ["requests.json"]);
  });
});

test("refuses a non-local API with exit 2 and sends nothing", async () => {
  const world = makeWorld({ entries: [entry("GET", ME_PATH, [1])] });
  const calls = [];
  const io = makeIo();
  const code = await main(args(world, "http://example.org:8010"), { io, env: {}, fetch: async (...a) => calls.push(a) });
  assert.equal(code, 2);
  assert.match(io.text(), /only localhost or 127\.0\.0\.1/);
  assert.equal(calls.length, 0);
  assert.deepEqual(listing(world.out), ["requests.json"]);
});

test("run as a program, a non-local API is exit 2 before any request", async () => {
  const world = makeWorld({ entries: [entry("GET", ME_PATH, [1])] });
  const child = spawn(process.execPath, [RECORD_JS, ...args(world, "http://example.org:8010")], { env: { PATH: process.env.PATH } });
  let output = "";
  child.stdout.on("data", (c) => (output += c));
  child.stderr.on("data", (c) => (output += c));
  const code = await new Promise((resolve) => child.on("close", resolve));
  assert.equal(code, 2);
  assert.match(output, /only localhost or 127\.0\.0\.1/);
});

test("exits 2 when SHOONYA_FIXTURE_DENYLIST is set but unreadable", async () => {
  const world = makeWorld({ entries: [entry("GET", ME_PATH, [1])] });
  await withStub(world, () => ({ json: {} }), async (stub) => {
    const io = makeIo();
    const code = await main(args(world, stub.api), { io, env: { SHOONYA_FIXTURE_DENYLIST: path.join(world.root, "no-such-file") } });
    assert.equal(code, 2);
    assert.match(io.text(), /SHOONYA_FIXTURE_DENYLIST/);
    assert.equal(stub.seen.length, 0);
    assert.deepEqual(listing(world.out), ["requests.json"]);
  });
});

// ---- what is replayed ------------------------------------------------------------------------------------------------

test("records only read-only requests of each role", async () => {
  const get = entry("GET", ME_PATH, [1, 5]);
  const patch = entry("PATCH", "/users/account/update/", [1, 5], { readOnly: false, body: { first_name: "x" } });
  const world = makeWorld({ entries: [get, patch] });
  await withStub(world, (req) => (req.method === "GET" && req.url === ME_PATH ? { json: { id: 3, who: req.email } } : { status: 500, json: {} }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 0, text);
    const gets = stub.apiCalls().filter((r) => r.method === "GET" && r.url === ME_PATH);
    assert.equal(gets.length, 2);
    assert.equal(stub.apiCalls().filter((r) => r.method !== "GET").length, 0, "the PATCH was never sent");
    for (const role of [1, 5]) {
      const file = JSON.parse(fs.readFileSync(path.join(world.out, "real", `role-${role}.json`), "utf8"));
      assert.deepEqual(Object.keys(file), [get.key]);
      assert.equal(file[get.key].status, 200);
      assert.equal(file[get.key].body.who, accounts.accounts[ROLE_ACCOUNTS[role]].email);
    }
    for (const role of [2, 3, 4, 6]) assert.deepEqual(JSON.parse(fs.readFileSync(path.join(world.out, "real", `role-${role}.json`), "utf8")), {});
    assert.match(text, /role 1: recorded 1 responses/);
    assert.match(text, /role 2: recorded 0 responses/);
  });
});

test("the request carries the role's own token and nothing is followed", async () => {
  const get = entry("GET", "/projects/?page=1", [4]);
  const world = makeWorld({ entries: [get] });
  await withStub(world, () => ({ json: { ok: true } }), async (stub) => {
    const { code } = await run(world, stub);
    assert.equal(code, 0);
    const call = stub.apiCalls()[0];
    assert.match(call.auth, /^JWT eyJ/);
    assert.ok(stub.issued.includes(call.auth.slice(4)));
  });
});

test("a read-only POST is replayed with its body", async () => {
  const body = { from_date: "2026-12-01", to_date: "2026-12-10" };
  const post = entry("POST", "/workspaces/3/get_analytics/", [5], { body });
  const world = makeWorld({ entries: [post] });
  await withStub(world, (req) => ({ json: { got: JSON.parse(req.body) } }), async (stub) => {
    const { code } = await run(world, stub);
    assert.equal(code, 0);
    assert.deepEqual(JSON.parse(stub.apiCalls()[0].body), body);
    const file = JSON.parse(fs.readFileSync(path.join(world.out, "real", "role-5.json"), "utf8"));
    assert.deepEqual(file[post.key].body.got, body);
  });
});

test("refuses a stale readOnly true", async () => {
  const stale = entry("GET", "/projects/1/archive/", [5]);
  const world = makeWorld({ entries: [stale, entry("GET", ME_PATH, [5])] });
  await withStub(world, () => ({ json: {} }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 1);
    assert.match(text, /refusing GET \/projects\/1\/archive\/: no longer read-only/);
    assert.equal(stub.seen.length, 0, "not even the login was sent");
    assert.deepEqual(listing(world.out), ["requests.json"]);
  });
});

test("refuses a request body that asks to send mail", async () => {
  const post = entry("POST", "/workspaces/3/get_analytics/", [5], { body: { send_mail: true } });
  const world = makeWorld({ entries: [post] });
  await withStub(world, () => ({ json: {} }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 1);
    assert.match(text, /no longer read-only/);
    assert.equal(stub.seen.length, 0);
  });
});

test("refuses a replayed GET that the route snapshot marks as mutating", async () => {
  const get = entry("GET", "/widgets/3/frobnicate/", [5]);
  const world = makeWorld({ entries: [get] });
  const snapshot = { coreRef: world.pin, routes: [{ file: "x/views.py", view: "frobnicate", urlPath: "frobnicate", methods: ["GET"], mutating: true }] };
  await withStub(world, () => ({ json: {} }), async (stub) => {
    const { code, text } = await run(world, stub, { deps: { snapshot } });
    assert.equal(code, 1);
    assert.match(text, /refusing GET \/widgets\/3\/frobnicate\/: .*marks "frobnicate" as mutating/);
    assert.equal(stub.seen.length, 0);
    assert.deepEqual(listing(world.out), ["requests.json"]);
  });
  // an unjudged route (null) is treated as mutating too
  snapshot.routes[0].mutating = null;
  await withStub(world, () => ({ json: {} }), async (stub) => {
    assert.equal((await run(world, stub, { deps: { snapshot } })).code, 1);
  });
  // the real snapshot lets an ordinary read through
  await withStub(world, () => ({ json: {} }), async (stub) => {
    assert.equal((await run(world, stub)).code, 0);
  });
});

test("refuses an entry whose key does not match its request", async () => {
  const forged = entry("GET", "/projects/1/", [5], { key: "GET /something/else/" });
  const world = makeWorld({ entries: [forged] });
  await withStub(world, () => ({ json: {} }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 1);
    assert.match(text, /key does not match/);
    assert.equal(stub.seen.length, 0);
  });
});

test("refuses when a request key holds an address outside the seed domain", async () => {
  const address = ["someone", "example.org"].join("@");
  const world = makeWorld({ entries: [entry("GET", `/users/search/?q=${address}`, [5])] });
  await withStub(world, () => ({ json: {} }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 1);
    assert.match(text, /email/);
    assert.ok(!text.includes("someone"), "the address is never printed");
    assert.equal(stub.seen.length, 0);
    assert.deepEqual(listing(world.out), ["requests.json"]);
  });
});

test("an address of the seed domain in a request key is fine", async () => {
  const world = makeWorld({ entries: [entry("GET", `/users/search/?q=owner@preview.shoonya.invalid`, [5])] });
  await withStub(world, () => ({ json: {} }), async (stub) => {
    assert.equal((await run(world, stub)).code, 0);
  });
});

// ---- what is written -------------------------------------------------------------------------------------------------

test("sanitises the body", async () => {
  const get = entry("GET", ME_PATH, [1]);
  const world = makeWorld({ entries: [get] });
  await withStub(world, (req) => ({ json: { photo: `${req.origin}/media/a.png`, site: "http://localhost:3010/projects/7" } }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 0, text);
    const file = JSON.parse(fs.readFileSync(path.join(world.out, "real", "role-1.json"), "utf8"));
    assert.equal(file[get.key].body.photo, "http://api.test/media/a.png");
    assert.equal(file[get.key].body.site, "/projects/7");
  });
});

test("refuses and writes nothing on a finding", async () => {
  const get = entry("GET", ME_PATH, [1]);
  const world = makeWorld({ entries: [get] });
  const leaked = `pv-${"q".repeat(24)}`;
  fs.mkdirSync(path.join(world.out, "real"));
  fs.writeFileSync(path.join(world.out, "real", "role-1.json"), "sentinel");
  const before = hashTree(world.out);
  await withStub(world, () => ({ json: { comment: leaked } }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 1);
    assert.match(text, new RegExp(`1 ${get.key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\$\\.comment password`));
    assert.ok(!text.includes(leaked), "the value is never printed");
    assert.equal(hashTree(world.out), before, "--out is untouched");
    assert.deepEqual(listing(world.out), ["real", "requests.json"]);
  });
});

test("refuses when a body contains a password of this run, whatever its format", async () => {
  const plain = "lantern ledger seven quokka";
  const passwords = {};
  for (const key of Object.values(ROLE_ACCOUNTS)) passwords[key] = `${plain} ${key}`;
  const get = entry("GET", ME_PATH, [1]);
  const world = makeWorld({ entries: [get], passwords });
  await withStub(world, () => ({ json: { note: `${plain} ${ROLE_ACCOUNTS[1]}` } }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 1);
    assert.match(text, /secret-literal/);
    assert.ok(!text.includes(plain), "the password is never printed");
    assert.deepEqual(listing(world.out), ["requests.json"]);
  });
});

test("refuses when a body contains a token of this run, whatever its format", async () => {
  const get = entry("GET", ME_PATH, [1]);
  const world = makeWorld({ entries: [get] });
  let echoed = "";
  await withStub(
    world,
    (req) => {
      echoed = req.auth.slice(4);
      return { json: { note: `session ${echoed}` } };
    },
    async (stub) => {
      const { code, text } = await run(world, stub);
      assert.equal(code, 1);
      assert.match(text, /secret-literal/);
      assert.ok(!text.includes(echoed), "the token is never printed");
      assert.deepEqual(listing(world.out), ["requests.json"]);
    },
    { opaque: true }
  );
});

test("skips a non-JSON answer with a warning", async () => {
  const csv = entry("GET", "/csv/", [5]);
  const me = entry("GET", ME_PATH, [5]);
  const world = makeWorld({ entries: [csv, me] });
  await withStub(world, (req) => (req.url === "/csv/" ? { type: "text/csv", text: "a,b\n1,2\n" } : { json: { id: 1 } }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 0, text);
    assert.match(text, /skipped GET \/csv\/: text\/csv/);
    const file = JSON.parse(fs.readFileSync(path.join(world.out, "real", "role-5.json"), "utf8"));
    assert.deepEqual(Object.keys(file), [me.key]);
  });
});

test("a 204 is stored with a null body and an error status keeps its body", async () => {
  const empty = entry("GET", "/empty/", [5]);
  const nope = entry("GET", "/projects/projects_list/optimized/", [5]);
  const world = makeWorld({ entries: [empty, nope] });
  await withStub(world, (req) => (req.url === "/empty/" ? { status: 204 } : { status: 400, json: { message: "Please Login!" } }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 0, text);
    const file = JSON.parse(fs.readFileSync(path.join(world.out, "real", "role-5.json"), "utf8"));
    assert.deepEqual(file[empty.key], { status: 204, body: null });
    assert.deepEqual(file[nope.key], { status: 400, body: { message: "Please Login!" } });
  });
});

test("a redirect to another origin is refused and never followed", async () => {
  const get = entry("GET", ME_PATH, [5]);
  const world = makeWorld({ entries: [get] });
  const other = await startStub(() => ({ json: { followed: true } }), world);
  try {
    await withStub(world, () => ({ status: 302, headers: { Location: `${other.api}/elsewhere/` }, json: {} }), async (stub) => {
      const { code, text } = await run(world, stub);
      assert.equal(code, 1);
      assert.ok(!text.includes("elsewhere"));
      assert.equal(stub.apiCalls().length, 1);
      assert.equal(other.seen.length, 0, "the other origin never saw the request, let alone the token");
      assert.deepEqual(listing(world.out), ["requests.json"]);
    });
  } finally {
    await other.close();
  }
});

test("a same-origin redirect (Django's slash) is followed by hand and stored under the key the screen sent", async () => {
  const get = entry("GET", "/projects/1", [5]);
  const world = makeWorld({ entries: [get] });
  await withStub(world, (req) => (req.url === "/projects/1" ? { status: 301, headers: { Location: "/projects/1/" }, json: {} } : { json: { id: 1 } }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 0, text);
    assert.deepEqual(stub.apiCalls().map((r) => r.url), ["/projects/1", "/projects/1/"]);
    assert.ok(stub.apiCalls().every((r) => r.auth.startsWith("JWT ")));
    const file = JSON.parse(fs.readFileSync(path.join(world.out, "real", "role-5.json"), "utf8"));
    assert.deepEqual(file["GET /projects/1"], { status: 200, body: { id: 1 } });
  });
});

test("a redirect to a mutating route, a loop, or a redirect of a POST is refused", async () => {
  for (const [name, entries, answer] of [
    ["to a route the classifier rejects", [entry("GET", "/projects/1", [5])], (req) => (req.url === "/projects/1" ? { status: 301, headers: { Location: "/projects/1/archive/" }, json: {} } : { json: {} })],
    ["a loop", [entry("GET", "/loop/", [5])], () => ({ status: 301, headers: { Location: "/loop/" }, json: {} })],
    ["of a POST", [entry("POST", "/workspaces/3/get_analytics/", [5], { body: { a: 1 } })], () => ({ status: 307, headers: { Location: "/workspaces/3/get_analytics/" }, json: {} })],
  ]) {
    const world = makeWorld({ entries });
    await withStub(world, answer, async (stub) => {
      const { code } = await run(world, stub);
      assert.equal(code, 1, name);
      assert.ok(!stub.apiCalls().some((r) => r.url.includes("archive")), `${name}: the target was never requested`);
      assert.ok(stub.apiCalls().length <= 4, name);
      assert.deepEqual(listing(world.out), ["requests.json"]);
    });
  }
});

test("a timestamp rewrite is a non-fatal warning", async () => {
  const get = entry("GET", ME_PATH, [5]);
  const world = makeWorld({ entries: [get] });
  await withStub(world, () => ({ json: { server_time: "2027-03-01T10:00:00Z", at: "2026-12-12T09:30:00Z" } }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 0, text);
    assert.match(text, /warning.*server_time.*set to the anchor/);
    const file = JSON.parse(fs.readFileSync(path.join(world.out, "real", "role-5.json"), "utf8"));
    assert.equal(file[get.key].body.server_time, "2026-12-12T09:00:00Z");
    assert.equal(file[get.key].body.at, "2026-12-12T09:30:00Z");
  });
});

test("refuses on a warning that is not a timestamp rewrite", async () => {
  const get = entry("GET", ME_PATH, [5]);
  const world = makeWorld({ entries: [get] });
  await withStub(world, () => ({ json: { id: 1 } }), async (stub) => {
    // a deny-list literal shorter than six characters makes the sanitiser warn about every body
    const { code, text } = await run(world, stub, { deps: { denylist: ["zq"] } });
    assert.equal(code, 1);
    assert.match(text, /warning .*shorter than 6 characters/);
    assert.deepEqual(listing(world.out), ["requests.json"]);
  });
});

test("the second scan pass refuses and leaves --out untouched", async () => {
  const get = entry("GET", ME_PATH, [5]);
  const world = makeWorld({ entries: [get] });
  fs.mkdirSync(path.join(world.out, "real"));
  fs.writeFileSync(path.join(world.out, "real", "role-5.json"), "sentinel");
  const before = hashTree(world.out);
  // the first pass (the sanitiser) is stubbed clean and lets a local origin through; the CI scan still sees it
  const passThrough = (body) => ({ body, warnings: [], findings: [] });
  await withStub(world, () => ({ json: { link: "http://localhost:8010/media/a.png" } }), async (stub) => {
    const { code, text } = await run(world, stub, { deps: { sanitise: passThrough } });
    assert.equal(code, 1);
    assert.match(text, /unsanitised-origin/);
    assert.equal(hashTree(world.out), before);
    assert.deepEqual(listing(world.out), ["real", "requests.json"], "no temporary directory is left");
  });
});

test("a failed run leaves no temporary directory next to the output", async () => {
  const world = makeWorld({ entries: [entry("GET", ME_PATH, [5])] });
  await withStub(world, () => ({ json: { x: `pv-${"z".repeat(24)}` } }), async (stub) => {
    assert.equal((await run(world, stub)).code, 1);
    assert.deepEqual(listing(world.out), ["requests.json"]);
    assert.deepEqual(listing(path.dirname(world.out)), ["fixtures"]);
  });
});

test("writes meta.json with the pin and seedVersion, and a byte copy of the manifest", async () => {
  const manifest = { seedVersion: 7, users: SEED_USERS, projects: { a: 1 } };
  const world = makeWorld({ entries: [entry("GET", ME_PATH, [5])], manifest });
  await withStub(world, () => ({ json: { id: 1 } }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 0, text);
    const real = path.join(world.out, "real");
    assert.deepEqual(listing(real), ["manifest.json", "meta.json", "role-1.json", "role-2.json", "role-3.json", "role-4.json", "role-5.json", "role-6.json"]);
    assert.equal(fs.readFileSync(path.join(real, "meta.json"), "utf8"), stableStringify({ coreRef: world.pin, seedVersion: 7 }));
    assert.deepEqual(fs.readFileSync(path.join(real, "manifest.json")), fs.readFileSync(path.join(world.stateDir, "manifest.json")));
    assert.ok(fs.readFileSync(path.join(real, "role-5.json"), "utf8").endsWith("\n"));
  });
});

test("a second run is byte-identical", async () => {
  const entries = [entry("GET", ME_PATH, [1, 5]), entry("GET", "/projects/?page=1", [5]), entry("POST", "/workspaces/3/get_analytics/", [5], { body: { a: 1 } })];
  const world = makeWorld({ entries });
  const answer = (req) => ({ json: { url: req.url, list: [{ b: 2, a: 1 }], who: req.email } });
  await withStub(world, answer, async (stub) => {
    assert.equal((await run(world, stub)).code, 0);
    const first = hashTree(world.out);
    assert.equal((await run(world, stub)).code, 0);
    assert.equal(hashTree(world.out), first);
  });
});

test("a run replaces the previous recording and drops what it no longer holds", async () => {
  const world = makeWorld({ entries: [entry("GET", ME_PATH, [5])] });
  fs.mkdirSync(path.join(world.out, "real"));
  fs.writeFileSync(path.join(world.out, "real", "old-role.json"), "{}");
  await withStub(world, () => ({ json: {} }), async (stub) => {
    assert.equal((await run(world, stub)).code, 0);
    assert.ok(!fs.existsSync(path.join(world.out, "real", "old-role.json")));
    assert.deepEqual(listing(world.out), ["real", "requests.json"]);
  });
});

test("record() reports per-role counts, and a login failure names the role, never the password", async () => {
  const world = makeWorld({ entries: [entry("GET", ME_PATH, [1])] });
  await withStub(world, () => ({ json: {} }), async (stub) => {
    const result = await record({ api: stub.api, out: world.out, stateDir: world.stateDir, coreDir: world.coreDir, root: world.root, io: makeIo(), noDenylist: true });
    assert.equal(result.perRole[1], 1);
    assert.equal(result.perRole[5], 0);
  });
  const wrong = makeWorld({ entries: [entry("GET", ME_PATH, [1])] });
  await withStub(wrong, () => ({ json: {} }), async (stub) => {
    // the stub knows other passwords than the state file does
    wrong.byEmail = {};
    const { code, text } = await run(wrong, stub);
    assert.equal(code, 1);
    assert.match(text, /login failed for role 1: HTTP 401/);
    for (const account of Object.values(wrong.state.accounts)) if (account.password) assert.ok(!text.includes(account.password));
    assert.deepEqual(listing(wrong.out), ["requests.json"]);
  });
});

// ---- survivors of the first mutation run (each line removed from record.js, a test must fail) ------------------------

test("refuses an entry whose key, path or body the sanitiser would rewrite", async () => {
  for (const [method, requestPath, body] of [
    ["GET", "/reports/?until=2030-01-01T00:00:00Z", undefined],
    ["POST", "/workspaces/3/get_analytics/", { to_date: "2030-01-01T00:00:00Z" }],
  ]) {
    const world = makeWorld({ entries: [entry(method, requestPath, [5], { body })] });
    await withStub(world, () => ({ json: {} }), async (stub) => {
      const { code, text } = await run(world, stub);
      assert.equal(code, 1, requestPath);
      assert.match(text, /would be rewritten by the sanitiser/);
      assert.equal(stub.seen.length, 0);
      assert.deepEqual(listing(world.out), ["requests.json"]);
    });
  }
});

test("refuses when the seed manifest holds a password of this run", async () => {
  const plain = "orchid lantern vessel nine";
  const passwords = {};
  for (const key of Object.values(ROLE_ACCOUNTS)) passwords[key] = `${plain} ${key}`;
  const world = makeWorld({ entries: [entry("GET", ME_PATH, [5])], passwords, manifest: { seedVersion: 1, users: SEED_USERS, note: `${plain} ${ROLE_ACCOUNTS[5]}` } });
  await withStub(world, () => ({ json: { id: 1 } }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 1);
    assert.match(text, /0 manifest\.json \$ secret-literal/);
    assert.ok(!text.includes(plain));
    assert.deepEqual(listing(world.out), ["requests.json"]);
  });
});

test("record() itself refuses a non-local API, whoever calls it", async () => {
  const world = makeWorld({ entries: [entry("GET", ME_PATH, [5])] });
  const calls = [];
  await assert.rejects(
    record({ api: "http://example.org:8010", out: world.out, stateDir: world.stateDir, coreDir: world.coreDir, root: world.root, io: makeIo(), noDenylist: true, fetch: async (...a) => calls.push(a) }),
    (error) => error.exit === 2 && /only localhost or 127\.0\.0\.1/.test(error.message)
  );
  assert.equal(calls.length, 0);
});

test("the response map's keys are sanitised again after the replay", async () => {
  const get = entry("GET", ME_PATH, [5]);
  const world = makeWorld({ entries: [get] });
  const real = require("./sanitise").sanitise;
  const isKeyProbe = (value) => value !== null && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length > 0 && Object.values(value).every((v) => v === 0);
  await withStub(world, () => ({ json: { id: 1 } }), async (stub) => {
    // a finding in a key
    const found = (value, options) => (isKeyProbe(value) ? { body: value, warnings: [], findings: [{ path: "$[k0]", kind: "email" }] } : real(value, options));
    let result = await run(world, stub, { deps: { sanitise: found } });
    assert.equal(result.code, 1);
    assert.match(result.text, /5 \[keys\] \$\[k0\] email/);
    // a key the sanitiser would change
    const changed = (value, options) => (isKeyProbe(value) ? { body: { renamed: 0 }, warnings: [], findings: [] } : real(value, options));
    result = await run(world, stub, { deps: { sanitise: changed } });
    assert.equal(result.code, 1);
    assert.match(result.text, /5 \[keys\] \$ key-rewritten/);
    assert.deepEqual(listing(world.out), ["requests.json"]);
  });
});

// ---- the security review of PR #42 (3.0-4b1) -------------------------------------------------------------------------

test("a 307 on a read-only POST that points to another allowed path is refused, not followed", async () => {
  const post = entry("POST", "/data/dataitems/get_data_items/", [5], { body: { instance_ids: [], search_keys: {} } });
  const world = makeWorld({ entries: [post] });
  await withStub(
    world,
    (req) => (req.url === "/data/dataitems/get_data_items/" ? { status: 307, headers: { Location: "/data/dataitems/get_data_items/?page=2" }, json: {} } : { json: { page: 2 } }),
    async (stub) => {
      const { code } = await run(world, stub);
      assert.equal(code, 1);
      assert.equal(stub.apiCalls().length, 1, "the target of the redirect was never requested");
      assert.deepEqual(listing(world.out), ["requests.json"]);
    }
  );
});

test("a login that answers a redirect is never followed, and the token or password never goes to the target", async () => {
  const world = makeWorld({ entries: [entry("GET", ME_PATH, [5])] });
  const second = await startStub(() => ({ json: {} }), world);
  let hits = 0;
  const first = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      hits += 1;
      res.writeHead(307, { Location: `${second.api}/users/auth/jwt/create` }).end();
    });
  });
  await new Promise((resolve) => first.listen(0, "127.0.0.1", resolve));
  try {
    const { code, text } = await run(world, null, { api: `http://127.0.0.1:${first.address().port}` });
    assert.equal(code, 1);
    assert.match(text, /login failed for role 5/);
    assert.equal(hits, 1);
    assert.equal(second.seen.length, 0, "the second server saw no request");
    assert.deepEqual(listing(world.out), ["requests.json"]);
  } finally {
    await new Promise((resolve) => first.close(resolve));
    await second.close();
  }
});

test("a path segment that decodes to a refused route, an encoded slash or an encoded dot segment is refused before any request", async () => {
  for (const requestPath of ["/projects/1/%61rchive/", "/projects/1/%2e%2e/archive/", "/a/%2f/b/", "/projects/%E0%A4%A/"]) {
    const world = makeWorld({ entries: [entry("GET", requestPath, [5])] });
    await withStub(world, () => ({ json: {} }), async (stub) => {
      const { code, text } = await run(world, stub);
      assert.equal(code, 1, requestPath);
      assert.match(text, /no longer read-only/);
      assert.equal(stub.seen.length, 0, `${requestPath}: nothing was sent`);
      assert.deepEqual(listing(world.out), ["requests.json"]);
    });
  }
});

test("a redirect to an escaped spelling of a refused route is refused", async () => {
  const world = makeWorld({ entries: [entry("GET", "/projects/1", [5])] });
  await withStub(world, (req) => (req.url === "/projects/1" ? { status: 301, headers: { Location: "/projects/1/%61rchive/" }, json: {} } : { json: {} }), async (stub) => {
    const { code } = await run(world, stub);
    assert.equal(code, 1);
    assert.ok(!stub.apiCalls().some((r) => r.url.includes("archive")), "the escaped target was never requested");
  });
});

test("the route snapshot also sees an escaped segment", async () => {
  const world = makeWorld({ entries: [entry("GET", "/widgets/3/%66robnicate/", [5])] });
  const snapshot = { coreRef: world.pin, routes: [{ file: "x/views.py", view: "frobnicate", urlPath: "frobnicate", methods: ["GET"], mutating: true }] };
  await withStub(world, () => ({ json: {} }), async (stub) => {
    const { code, text } = await run(world, stub, { deps: { snapshot } });
    assert.equal(code, 1);
    assert.match(text, /marks "frobnicate" as mutating/);
    assert.equal(stub.seen.length, 0);
  });
});

test("without a private deny list the recorder says so on stderr and refuses unless --no-denylist is given", async () => {
  const world = makeWorld({ entries: [entry("GET", ME_PATH, [5])] });
  await withStub(world, () => ({ json: { id: 1 } }), async (stub) => {
    let result = await run(world, stub, { denylist: true });
    assert.equal(result.code, 2);
    assert.match(result.text, /no deny list: private literals are NOT checked/);
    assert.match(result.text, /--no-denylist/);
    assert.equal(stub.seen.length, 0);
    assert.deepEqual(listing(world.out), ["requests.json"]);
    // with the flag it proceeds, and still says so
    result = await run(world, stub);
    assert.equal(result.code, 0, result.text);
    assert.match(result.text, /no deny list: private literals are NOT checked/);
    // with a deny list (a file) it neither warns nor needs the flag
    const file = path.join(world.root, "deny.txt");
    fs.writeFileSync(file, "some-literal-that-is-not-here\n");
    const io = makeIo();
    const code = await main(args(world, stub.api, [], { denylist: true }), { io, env: { SHOONYA_FIXTURE_DENYLIST: file } });
    assert.equal(code, 0, io.text());
    assert.ok(!/no deny list/.test(io.text()));
  });
});

test("an empty deny list file counts as no deny list", async () => {
  const world = makeWorld({ entries: [entry("GET", ME_PATH, [5])] });
  const file = path.join(world.root, "empty.txt");
  fs.writeFileSync(file, "# nothing\n\n");
  await withStub(world, () => ({ json: {} }), async (stub) => {
    const io = makeIo();
    const code = await main(args(world, stub.api, [], { denylist: true }), { io, env: { SHOONYA_FIXTURE_DENYLIST: file } });
    assert.equal(code, 2);
    assert.match(io.text(), /no deny list/);
    assert.equal(stub.seen.length, 0);
  });
});

test("refuses a backend whose user does not match the seed manifest, before replaying anything", async () => {
  for (const [name, identity] of [
    ["another id", ({ email, key }) => ({ id: SEED_USERS[key] + 100, email })],
    ["another address", ({ key }) => ({ id: SEED_USERS[key], email: "someone-else@preview.shoonya.invalid" })],
    ["no id", ({ email }) => ({ email })],
  ]) {
    const world = makeWorld({ entries: [entry("GET", "/projects/?page=1", [5])] });
    await withStub(world, () => ({ json: {} }), async (stub) => {
      const { code, text } = await run(world, stub);
      assert.equal(code, 1, name);
      assert.match(text, /backend identity: .*role 5 .*does not match the seed manifest/);
      assert.equal(stub.apiCalls().length, 0, `${name}: nothing was replayed`);
      assert.equal(stub.probes().length, 1);
      assert.deepEqual(listing(world.out), ["requests.json"]);
    }, { identity });
  }
});

test("refuses when the seed manifest has no user for a role that is recorded", async () => {
  const world = makeWorld({ entries: [entry("GET", "/projects/?page=1", [5])], manifest: { seedVersion: 1, users: { annotator: 6 } } });
  await withStub(world, () => ({ json: {} }), async (stub) => {
    const { code, text } = await run(world, stub);
    assert.equal(code, 1);
    assert.match(text, /backend identity/);
    assert.equal(stub.apiCalls().length, 0);
  });
});

test("the identity probe is made once per recorded role, with that role's token", async () => {
  const world = makeWorld({ entries: [entry("GET", "/projects/?page=1", [1, 5])] });
  await withStub(world, () => ({ json: {} }), async (stub) => {
    assert.equal((await run(world, stub)).code, 0);
    assert.equal(stub.probes().length, 2);
    assert.equal(new Set(stub.probes().map((p) => p.auth)).size, 2);
  });
});

test("the wiring: fixtures:scan requires files, the unit job runs it, and a crashed run's directories are git-ignored", () => {
  const root = path.join(__dirname, "..", "..");
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.match(pkg.scripts["fixtures:scan"], /scan\.js e2e\/fixtures .*--require-files/);
  assert.match(fs.readFileSync(path.join(root, ".github", "workflows", "ci.yml"), "utf8"), /run: npm run fixtures:scan\b/);
  for (const leftover of ["e2e/fixtures/real.tmp-123-abcd/role-1.json", "e2e/fixtures/real.old-123/role-1.json"]) {
    const ignored = spawnSyncGit(root, ["check-ignore", "-q", leftover]);
    assert.equal(ignored, 0, `${leftover} is ignored`);
  }
  assert.notEqual(spawnSyncGit(root, ["check-ignore", "-q", "e2e/fixtures/real/role-1.json"]), 0, "the recording itself is not ignored");
});

function spawnSyncGit(cwd, gitArgs) {
  try {
    execFileSync("git", gitArgs, { cwd, stdio: "ignore" });
    return 0;
  } catch (error) {
    return error.status;
  }
}
