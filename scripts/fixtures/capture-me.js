#!/usr/bin/env node
// Captures the signed-in `me` body (GET /users/account/me/fetch/) of the six seeded role accounts from a LOCAL preview
// and writes it as src/test-utils/fixtures/me/role-<n>.json, the Jest kit's users (3a-1, P-68). Only a loopback API is
// accepted. Passwords come from the git-ignored state file through scripts/seed/accounts-file.js, are held in memory
// only and are never printed or written; a body that holds an address outside @preview.shoonya.invalid, or a password,
// is refused before anything is written.
//
//   node scripts/fixtures/capture-me.js --api http://localhost:8010 \
//     --state ops/preview/.state/accounts.local.json --out src/test-utils/fixtures/me
//
// Exit 0 ok; 1 a login, a read or a sanitiser failure; 2 usage or a non-loopback API.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ACCOUNTS_FILE_SCRIPT = path.join(__dirname, "..", "seed", "accounts-file.js");
const CATALOGUE_PATH = path.join(__dirname, "..", "seed", "accounts.json");
const ROLE_ACCOUNTS = { 1: "annotator", 2: "reviewer", 3: "superchecker", 4: "manager", 5: "owner", 6: "admin" };
const DOMAIN_SUFFIX = ".invalid";
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

// Throws when any string anywhere in `body` holds an "@" and does not end in ".invalid" (the error names the path),
// or holds one of `forbid` (the passwords). Returns the body unchanged.
function sanitiseMe(body, { forbid = [] } = {}) {
  const walk = (value, where) => {
    if (typeof value === "string") {
      if (forbid.some((secret) => secret && value.includes(secret))) throw new Error(`body holds a secret: ${where}`);
      if (value.includes("@") && !value.endsWith(DOMAIN_SUFFIX)) throw new Error(`not a preview address: ${where}`);
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, where ? `${where}.${index}` : String(index)));
    } else if (value && typeof value === "object") {
      for (const [key, item] of Object.entries(value)) walk(item, where ? `${where}.${key}` : key);
    }
  };
  walk(body, "");
  return body;
}

function assertLoopback(api) {
  let url;
  try {
    url = new URL(api);
  } catch (error) {
    throw new Error(`--api must be a loopback address (localhost, 127.0.0.1 or [::1]); got an unreadable value`);
  }
  if (!LOOPBACK_HOSTS.includes(url.hostname) || url.protocol !== "http:") {
    throw new Error(`--api must be a loopback address (localhost, 127.0.0.1 or [::1]) over http; got host ${url.hostname}`);
  }
}

// One login and one read. The error text names the account and the status, never the password.
async function captureOne({ api, key, email, password, fetchFn = fetch }) {
  const base = api.replace(/\/$/, "");
  const login = await fetchFn(`${base}/users/auth/jwt/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!login.ok) throw new Error(`login of ${key} refused (status ${login.status})`);
  const { access } = await login.json();
  if (!access) throw new Error(`login of ${key} returned no access token`);
  const me = await fetchFn(`${base}/users/account/me/fetch/`, { method: "GET", headers: { Authorization: `JWT ${access}` } });
  if (!me.ok) throw new Error(`reading me as ${key} failed (status ${me.status})`);
  return me.json();
}

function passwordFor(stateFile, key) {
  return execFileSync(process.execPath, [ACCOUNTS_FILE_SCRIPT, "password", stateFile, key], { encoding: "utf8" }).replace(/\n$/, "");
}

async function captureAll({ api, stateFile, outDir, fetchFn = fetch, getPassword = passwordFor }) {
  assertLoopback(api);
  const catalogue = JSON.parse(fs.readFileSync(CATALOGUE_PATH, "utf8")).accounts;
  const bodies = {};
  const passwords = [];
  for (const [role, key] of Object.entries(ROLE_ACCOUNTS)) {
    const password = getPassword(stateFile, key);
    passwords.push(password);
    const body = await captureOne({ api, key, email: catalogue[key].email, password, fetchFn });
    if (body.role !== Number(role)) throw new Error(`${key} answered role ${body.role}, expected ${role}`);
    bodies[role] = body;
  }
  for (const body of Object.values(bodies)) sanitiseMe(body, { forbid: passwords });
  fs.mkdirSync(outDir, { recursive: true });
  for (const [role, body] of Object.entries(bodies)) {
    fs.writeFileSync(path.join(outDir, `role-${role}.json`), JSON.stringify(body, null, 2) + "\n");
  }
  return Object.keys(bodies).length;
}

function parseArgs(argv) {
  const out = { api: "http://localhost:8010", stateFile: "ops/preview/.state/accounts.local.json", outDir: "src/test-utils/fixtures/me" };
  for (let i = 0; i < argv.length; i += 2) {
    const value = argv[i + 1];
    if (!value) return null;
    if (argv[i] === "--api") out.api = value;
    else if (argv[i] === "--state") out.stateFile = value;
    else if (argv[i] === "--out") out.outDir = value;
    else return null;
  }
  return out;
}

async function main(argv) {
  const args = parseArgs(argv);
  if (!args) {
    process.stderr.write("usage: capture-me.js [--api <loopback url>] [--state <accounts file>] [--out <directory>]\n");
    return 2;
  }
  try {
    assertLoopback(args.api);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    return 2;
  }
  try {
    const count = await captureAll(args);
    process.stdout.write(`captured ${count} me bodies into ${args.outDir}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`capture-me: ${error.message}\n`);
    return 1;
  }
}

module.exports = { sanitiseMe, ROLE_ACCOUNTS, assertLoopback, captureOne, captureAll };

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
