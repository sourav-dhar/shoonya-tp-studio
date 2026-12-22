#!/usr/bin/env node
// Freezes what each of the six roles really receives from the seeded, pinned preview backend into committed, sanitised
// fixtures: e2e/fixtures/real/role-1.json ... role-6.json ({ "<requestKey>": { status, body } }), manifest.json (a byte
// copy of the seed manifest) and meta.json ({ coreRef, seedVersion }).
//
//   node scripts/fixtures/record.js [--api http://localhost:8010] [--out e2e/fixtures]
//        [--root <repo>] [--state-dir <dir>] [--core-dir <backend clone>]        (the last three: tests and odd layouts)
//        [--no-denylist]        record without SHOONYA_FIXTURE_DENYLIST (the live host, address and mailbox are then NOT checked)
//
// Fail-closed (P-116). Nothing is written unless every check passes, and the checks run in this order:
//   1. --api must be localhost or 127.0.0.1 (exit 2); SHOONYA_FIXTURE_DENYLIST, when set, must be readable (exit 2).
//   2. The preview must run the pinned backend (`ops/ci/core-ref`) from a clean clone at the pin with ENV=ci and have a seed
//      manifest (exit 1, each problem printed with its fix).
//   3. Before any request: every entry of requests.json that claims to be read-only is asked again, with its body, whether
//      it may be replayed (`isReplayable`: a stale `readOnly: true` is refused), a GET whose last segment the route
//      snapshot (`backend-get-routes.json`) marks as mutating (or has not judged) is refused, a key must match its
//      request, and the keys, paths and bodies must pass the sanitiser unchanged.
//   4. Replay with Node fetch as each role, in key order; a same-origin GET redirect (Django's slash) is followed by hand,
//      its target checked like an entry, any other redirect refused. A non-JSON answer is skipped with a
//      warning; 204 is stored as a null body.
//   5. Every body is sanitised. A finding, any sanitiser warning that is not a timestamp rewrite, a response-map key the
//      sanitiser would report or change, or any literal of this run's six passwords and twelve tokens in anything to be
//      written, stops the run: findings print `<role> <key> <path> <kind>`, never a value.
//   6. The six files, manifest and meta are written to a temporary directory beside the output, scanned again with the CI
//      scanner (`scanFiles`, a second pass), and only then renamed over <out>/real. Any failure removes the directory.
// Exit 0 ok; 1 refused (a finding, a wrong backend, a failed login); 2 usage, a non-local API or an unreadable deny list.
"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { requestKey } = require("../../e2e/support/requestKey");
const { RECORDER_LIMIT } = require("../../e2e/support/clock");
const { ROLE_ACCOUNTS, accountFor } = require("../../e2e/support/roles");
const { isReplayable, stableStringify } = require("./requests");
const { isReadOnly, lastSegment } = require("./classify");
const { sanitise: realSanitise, readDummySecrets, readDenylist } = require("./sanitise");
const { scanFiles: realScanFiles } = require("./scan");
const { readSnapshot } = require("./backend-routes");
const { ROOT, localOnly, checkRecordable, coreDirDefault, login, passwordFor } = require("./preflight");

const ROLES = [1, 2, 3, 4, 5, 6];
const WEB_ORIGIN = "http://localhost:3010";

class Refusal extends Error {
  constructor(exit, lines) {
    super(lines[0]);
    this.exit = exit;
    this.lines = lines;
  }
}

// `$.key: <timestamp> after <limit>, set to the anchor` is the one warning the sanitiser may give (P-93): the server's own
// now(). Anything else (a key collision, a short literal) is a problem to look at.
const TIMESTAMP_WARNING = /^\$[A-Za-z0-9_.[\]]*: \d{4}-\d{2}-\d{2}[T 0-9:.+Z-]* after \d{4}-\d{2}-\d{2}T[0-9:.]+Z, set to the anchor$/;

// The last segments of GET routes that the backend's route table marks as mutating, or has not judged yet.
function mutatingSegments(snapshot) {
  const out = new Set();
  for (const route of snapshot.routes) {
    if (route.mutating !== false) out.add(lastSegment(route.urlPath));
  }
  return out;
}

function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// A request key may be shown only when the sanitiser has nothing to say about it (a key can hold the data).
function labelOf(entry, index, options, sanitise) {
  const result = sanitise(String(entry.key), options);
  return result.findings.length === 0 && sameJson(result.body, entry.key) ? entry.key : `entry ${index}`;
}

// Everything that can be checked without a network: the shape of the entries, today's classifier, the route table,
// the key, and whether a key, a path or a body would be reported or rewritten by the sanitiser.
function checkEntries(entries, { snapshot, sanitise, options }) {
  const problems = [];
  const segments = mutatingSegments(snapshot);
  entries.forEach((entry, index) => {
    if (!entry || typeof entry !== "object" || typeof entry.key !== "string" || typeof entry.method !== "string" || typeof entry.path !== "string" || !Array.isArray(entry.roles)) {
      problems.push(`entry ${index}: not a request entry`);
      return;
    }
    if (entry.readOnly !== true) return;
    const label = labelOf(entry, index, options, sanitise);
    if (!isReplayable(entry)) {
      problems.push(`refusing ${label}: no longer read-only`);
      return;
    }
    const verb = entry.method.toUpperCase();
    if ((verb === "GET" || verb === "HEAD") && segments.has(lastSegment(entry.path))) {
      problems.push(`refusing ${label}: the backend's route table marks "${lastSegment(entry.path)}" as mutating or has not judged it`);
      return;
    }
    if (requestKey({ method: entry.method, url: entry.path, body: entry.body }) !== entry.key) {
      problems.push(`refusing ${label}: the key does not match the request`);
      return;
    }
    const probe = { key: entry.key, path: entry.path, body: entry.body === undefined ? null : entry.body };
    const result = sanitise(probe, options);
    if (result.findings.length) {
      for (const finding of result.findings) problems.push(`entry ${index} ${finding.path} ${finding.kind}`);
    } else if (!sameJson(result.body, probe)) {
      problems.push(`refusing entry ${index}: the key, path or body would be rewritten by the sanitiser (a request key is never rewritten)`);
    }
  });
  return problems;
}

function secretLiterals(secrets) {
  return secrets.filter((value) => typeof value === "string" && value !== "");
}

// Entries of one role file that contain a secret of this run, by key (`$` for the map itself, e.g. a secret in a key).
function literalFindings(role, map, secrets) {
  const found = [];
  for (const [key, value] of Object.entries(map)) {
    const text = JSON.stringify([key, value]);
    if (secrets.some((secret) => text.includes(secret) || text.includes(JSON.stringify(secret).slice(1, -1)))) found.push({ role, key, path: "$", kind: "secret-literal" });
  }
  return found;
}

function readRequests(out) {
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(path.join(out, "requests.json"), "utf8"));
  } catch (error) {
    throw new Refusal(1, ["requests.json is missing or is not JSON: npm run fixtures:discover"]);
  }
  if (!Array.isArray(parsed)) throw new Refusal(1, ["requests.json is not a list of requests"]);
  return parsed;
}

// Django answers `GET /projects/1` with a 301 to `/projects/1/`, and the browser follows it. The recorder follows such a
// redirect itself, by hand and only as far as it is safe: a GET or HEAD, to the same origin, at most MAX_HOPS times, and
// the target is asked the same two questions as any request (the classifier, the route table). Anything else is a refusal
// (a redirect to another host would carry the token there). The answer is stored under the key the screen sent.
const MAX_HOPS = 3;

async function replay({ api, entry, access, fetchFn, isAllowed }) {
  const headers = { Authorization: `JWT ${access}`, "Content-Type": "application/json" };
  let method = entry.method;
  let target = `${api}${entry.path}`;
  let body;
  if (entry.body !== undefined) body = typeof entry.body === "string" ? entry.body : JSON.stringify(entry.body);
  for (let hop = 0; ; hop += 1) {
    const init = { method, headers, redirect: "manual" };
    if (body !== undefined) init.body = body;
    const response = await fetchFn(target, init);
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    const verb = method.toUpperCase();
    if (hop >= MAX_HOPS || (verb !== "GET" && verb !== "HEAD")) throw new Error("redirect refused");
    let next;
    try {
      next = new URL(response.headers.get("location") || "", target);
    } catch (error) {
      throw new Error("redirect refused");
    }
    if (next.origin !== api || !isAllowed(method, next.pathname + next.search)) throw new Error("redirect refused");
    target = next.href;
    body = undefined;
  }
}

// Before anything is replayed: the account this token belongs to must be the seeded one of the role (the id of the seed
// manifest, the address of the committed catalogue). A stack that was reset by someone else, another seed or another
// database would otherwise be recorded as if it were this one.
async function confirmIdentity({ base, role, access, manifest, fetchFn }) {
  const expectedId = manifest && manifest.users ? manifest.users[ROLE_ACCOUNTS[role]] : undefined;
  if (typeof expectedId !== "number") throw new Refusal(1, [`backend identity: the seed manifest has no user for role ${role}`]);
  let who = null;
  try {
    const response = await fetchFn(`${base}/users/account/me/fetch/`, { method: "GET", redirect: "manual", headers: { Authorization: `JWT ${access}` } });
    if (response.status === 200) who = await response.json();
  } catch (error) {
    who = null;
  }
  if (!who || typeof who !== "object") throw new Refusal(1, [`backend identity: role ${role}: the answer of /users/account/me/fetch/ was not understood`]);
  const email = String(who.email || "").toLowerCase();
  if (who.id !== expectedId || email !== accountFor(role).email.toLowerCase()) {
    throw new Refusal(1, [`backend identity: role ${role} does not match the seed manifest: scripts/preview.sh up --reset --ci-env`]);
  }
}

function contentTypeOf(response) {
  const type = String(response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  return /^[a-z0-9.+/-]{1,60}$/.test(type) ? type : "unknown";
}

function isJsonType(type) {
  return type === "application/json" || type.endsWith("+json");
}

function removeQuietly(target) {
  fs.rmSync(target, { recursive: true, force: true });
}

// Replaces <out>/real by the finished temporary directory. The old directory is kept until the new one is in place.
function swapIn(temporary, real) {
  const parked = `${real}.old-${process.pid}`;
  const had = fs.existsSync(real);
  if (had) fs.renameSync(real, parked);
  try {
    fs.renameSync(temporary, real);
  } catch (error) {
    if (had) fs.renameSync(parked, real);
    throw error;
  }
  if (had) removeQuietly(parked);
}

// deps (tests only): fetch, sanitise, scanFiles, snapshot, denylist, env, io.
async function record({ api, out, stateDir, coreDir, root = ROOT, io, ...deps }) {
  const fetchFn = deps.fetch || globalThis.fetch;
  const sanitise = deps.sanitise || realSanitise;
  const scanFiles = deps.scanFiles || realScanFiles;
  const env = deps.env || process.env;

  // 1. Where, and the private deny list
  let base;
  try {
    base = localOnly(api).origin;
  } catch (error) {
    throw new Refusal(2, [error.message]);
  }
  let denylist = deps.denylist;
  let dummySecrets;
  try {
    if (!denylist) denylist = readDenylist(env.SHOONYA_FIXTURE_DENYLIST);
    dummySecrets = deps.dummySecrets || readDummySecrets();
  } catch (error) {
    throw new Refusal(2, [/^SHOONYA_FIXTURE_DENYLIST/.test(error.message) ? error.message : "the committed dummy secrets cannot be read"]);
  }
  // Without a private deny list the live host, address and mailbox are NOT checked: say so, and go on only when asked to.
  if (denylist.length === 0) {
    if (!deps.noDenylist) {
      throw new Refusal(2, [
        "no deny list: private literals are NOT checked. Set SHOONYA_FIXTURE_DENYLIST to a file outside git (one literal per line), or pass --no-denylist to record without one.",
      ]);
    }
    if (io) io.err("no deny list: private literals are NOT checked (--no-denylist)");
  }
  const options = { apiOrigin: base, webOrigin: WEB_ORIGIN, limit: RECORDER_LIMIT, dummySecrets, denylist };

  // 2. Which backend
  const problems = checkRecordable({ root, stateDir, coreDir });
  if (problems.length) throw new Refusal(1, problems);

  // 3. What may be replayed, before any request
  const entries = readRequests(out);
  const snapshot = deps.snapshot || readSnapshot();
  const refused = checkEntries(entries, { snapshot, sanitise, options });
  if (refused.length) throw new Refusal(1, refused);
  const replayable = entries.filter((entry) => entry.readOnly === true).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  let manifest;
  const manifestBytes = fs.readFileSync(path.join(stateDir, "manifest.json"));
  try {
    manifest = JSON.parse(manifestBytes.toString("utf8"));
  } catch (error) {
    throw new Refusal(1, ["the seed manifest is not JSON"]);
  }

  // 4. Replay, role by role. A redirect target is allowed only when it would have been allowed as an entry.
  const blockedSegments = mutatingSegments(snapshot);
  const isAllowed = (method, requestPath) => isReadOnly(method, requestPath) && !blockedSegments.has(lastSegment(requestPath));
  const accountsFile = path.join(stateDir, "accounts.local.json");
  const passwords = {};
  for (const role of ROLES) {
    try {
      passwords[role] = passwordFor(accountsFile, ROLE_ACCOUNTS[role]);
    } catch (error) {
      throw new Refusal(1, [`no password for role ${role} in the accounts file: scripts/preview.sh up --reset --ci-env`]);
    }
  }
  const secrets = Object.values(passwords);
  const maps = {};
  const findings = [];
  const warnings = [];
  const skipped = [];
  for (const role of ROLES) {
    const map = {};
    const wanted = replayable.filter((entry) => entry.roles.includes(role));
    maps[role] = map;
    if (!wanted.length) continue;
    let tokens;
    try {
      tokens = await login(base, accountFor(role).email, passwords[role], { role, fetchFn });
    } catch (error) {
      throw new Refusal(1, [error.message]);
    }
    secrets.push(tokens.access, tokens.refresh);
    await confirmIdentity({ base, role, access: tokens.access, manifest, fetchFn });
    for (const entry of wanted) {
      let response;
      let text;
      try {
        response = await replay({ api: base, entry, access: tokens.access, fetchFn, isAllowed });
        text = await response.text();
      } catch (error) {
        throw new Refusal(1, [`role ${role}: request failed for ${entry.key}`]);
      }
      const type = contentTypeOf(response);
      let body = null;
      if (response.status !== 204) {
        if (!isJsonType(type)) {
          skipped.push(`skipped ${entry.key}: ${type} (HTTP ${response.status})`);
          continue;
        }
        try {
          body = JSON.parse(text);
        } catch (error) {
          throw new Refusal(1, [`${role} ${entry.key} $ invalid-json`]);
        }
      }
      // 5. sanitise
      const result = sanitise(body, options);
      for (const finding of result.findings) findings.push({ role, key: entry.key, path: finding.path, kind: finding.kind });
      for (const warning of result.warnings) warnings.push({ where: `role ${role} ${entry.key}`, text: warning });
      map[entry.key] = { status: response.status, body: result.body };
    }
  }

  // The response maps' keys, once more, after the replay (a key is never rewritten: a change is a refusal)
  for (const role of ROLES) {
    const keys = Object.keys(maps[role]);
    const probe = Object.fromEntries(keys.map((key) => [key, 0]));
    const result = sanitise(probe, options);
    result.findings.forEach((finding) => findings.push({ role, key: "[keys]", path: finding.path, kind: finding.kind }));
    if (!result.findings.length && !sameJson(Object.keys(result.body), keys)) findings.push({ role, key: "[keys]", path: "$", kind: "key-rewritten" });
    for (const warning of result.warnings) warnings.push({ where: `role ${role} keys`, text: warning });
  }

  const timestampWarnings = warnings.filter((warning) => TIMESTAMP_WARNING.test(warning.text)).map((warning) => `${warning.where}: ${warning.text}`);
  const otherWarnings = [...new Set(warnings.filter((warning) => !TIMESTAMP_WARNING.test(warning.text)).map((warning) => `${warning.where}: ${warning.text}`))];
  const pin = fs.readFileSync(path.join(root, "ops", "ci", "core-ref"), "utf8").trim();
  const meta = stableStringify({ coreRef: pin, seedVersion: manifest.seedVersion });

  // The literal check, independent of any pattern: nothing to be written may contain a password or token of this run.
  const literals = secretLiterals(secrets);
  for (const role of ROLES) findings.push(...literalFindings(role, maps[role], literals));
  for (const [name, text] of [["manifest.json", manifestBytes.toString("utf8")], ["meta.json", meta]]) {
    if (literals.some((secret) => text.includes(secret))) findings.push({ role: 0, key: name, path: "$", kind: "secret-literal" });
  }

  const lines = [];
  if (findings.length) {
    for (const finding of findings) lines.push(`${finding.role} ${finding.key} ${finding.path} ${finding.kind}`);
  }
  for (const warning of otherWarnings) lines.push(`warning ${warning}`);
  if (lines.length) throw new Refusal(1, lines);

  // 6. Write beside the output, scan again with the CI scanner, then swap in
  fs.mkdirSync(out, { recursive: true });
  const real = path.join(out, "real");
  const temporary = path.join(out, `real.tmp-${process.pid}-${crypto.randomBytes(4).toString("hex")}`);
  fs.mkdirSync(temporary);
  try {
    for (const role of ROLES) fs.writeFileSync(path.join(temporary, `role-${role}.json`), stableStringify(maps[role]));
    fs.writeFileSync(path.join(temporary, "manifest.json"), manifestBytes);
    fs.writeFileSync(path.join(temporary, "meta.json"), meta);
    const second = scanFiles(temporary, { dummySecrets, denylist });
    if (second.length) throw new Refusal(1, second.map((item) => `${item.file} ${item.path} ${item.kind}`));
    swapIn(temporary, real);
  } finally {
    removeQuietly(temporary);
  }

  const perRole = {};
  for (const role of ROLES) perRole[role] = Object.keys(maps[role]).length;
  return { perRole, warnings: timestampWarnings, skipped, findings: [] };
}

function parseArgs(argv) {
  const known = { "--api": "api", "--out": "out", "--root": "root", "--state-dir": "stateDir", "--core-dir": "coreDir" };
  const args = { api: "http://localhost:8010", noDenylist: argv.includes("--no-denylist") };
  argv = argv.filter((arg) => arg !== "--no-denylist");
  for (let i = 0; i < argv.length; i += 2) {
    const name = known[argv[i]];
    if (!name || argv[i + 1] === undefined) return null;
    args[name] = argv[i + 1];
  }
  return args;
}

async function main(argv, deps = {}) {
  const io = deps.io || { out: (line) => console.log(line), err: (line) => console.error(line) };
  const args = parseArgs(argv);
  if (!args) {
    io.err("usage: record.js [--api <url>] [--out <dir>] [--root <repo>] [--state-dir <dir>] [--core-dir <clone>] [--no-denylist]");
    return 2;
  }
  try {
    const root = args.root ? path.resolve(args.root) : ROOT;
    const out = path.resolve(args.out || path.join(root, "e2e", "fixtures"));
    const stateDir = path.resolve(args.stateDir || path.join(root, "ops", "preview", ".state"));
    const env = deps.env || process.env;
    // refuse a non-local API before anything else, including the git calls that find the backend clone
    localOnly(args.api);
    const coreDir = path.resolve(args.coreDir || coreDirDefault(root, env));
    const result = await record({ api: args.api, out, stateDir, coreDir, root, io, noDenylist: args.noDenylist, ...deps });
    for (const warning of result.skipped) io.out(warning);
    for (const warning of result.warnings) io.out(`warning ${warning}`);
    for (const role of ROLES) io.out(`role ${role}: recorded ${result.perRole[role]} responses`);
    return 0;
  } catch (error) {
    if (error instanceof Refusal) {
      error.lines.forEach((line) => io.err(line));
      return error.exit;
    }
    if (/^refusing /.test(error.message)) {
      io.err(error.message);
      return 2;
    }
    io.err(`record: ${error.message}`);
    return 1;
  }
}

module.exports = { record, main, replay, Refusal, TIMESTAMP_WARNING };

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
