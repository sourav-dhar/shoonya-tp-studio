#!/usr/bin/env node
// Captures the signed-in `me` body (GET /users/account/me/fetch/) of the six seeded role accounts from a LOCAL preview
// and writes it as src/test-utils/fixtures/me/role-<n>.json, the Jest kit's users (3a-1, P-101). Only a loopback API is
// accepted, redirects are refused (a loopback server must not forward a password-bearing POST), and --out must be inside
// src/test-utils/fixtures. Passwords come from the git-ignored state file through scripts/seed/accounts-file.js, are held
// in memory only and are never printed or written. All six bodies are read first; a body that holds an address outside
// @preview.shoonya.invalid (anywhere, keys included), a phone number, an IP address, a home path, a secret field or
// a password, that differs from the account's entry in scripts/seed/accounts.json, or that has a top-level key outside
// the allow-list, is refused before anything is written; the six files are then written to temporary names and renamed.
// (Self-contained on purpose: it may reuse the 3.0-4a sanitiser once that has merged.)
//
//   node scripts/fixtures/capture-me.js --api http://localhost:8010 \
//     --state ops/preview/.state/accounts.local.json --out src/test-utils/fixtures/me
//
// Exit 0 ok; 1 a login, a read or a sanitiser failure; 2 usage, a non-loopback API or an --out outside the fixtures.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ACCOUNTS_FILE_SCRIPT = path.join(__dirname, "..", "seed", "accounts-file.js");
const CATALOGUE_PATH = path.join(__dirname, "..", "seed", "accounts.json");
const FIXTURES_ROOT = path.join(__dirname, "..", "..", "src", "test-utils", "fixtures");
const ROLE_ACCOUNTS = { 1: "annotator", 2: "reviewer", 3: "superchecker", 4: "manager", 5: "owner", 6: "admin" };
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
// The top-level keys of GET /users/account/me/fetch/ at the pinned backend (UserProfileSerializer); anything else is refused.
const ALLOWED_KEYS = [
  "id", "username", "email", "languages", "availability_status", "enable_mail", "first_name", "last_name", "phone",
  "profile_photo", "role", "organization", "unverified_email", "date_joined", "participation_type", "prefer_cl_ui", "is_active",
];

// Any "@" (also as %40, and after NFKC: the full-width and small-commercial at signs become "@").
const ADDRESS_HINT = /(?:@|%40)/i;
const ADDRESS_LIKE = /[^\s,;<>"']*(?:@|%40)[^\s,;<>"']*/gi;
const PREVIEW_ADDRESS = /^[^@%]+@preview\.shoonya\.invalid$/;
const SECRET_KEY = /(^|_)(password|passwd|secret|token|access|refresh|api_?key|private_?key|otp)($|_)/i;
const SECRET_VALUE = /pv-[A-Za-z0-9]{24}|eyJ/;
const SENSITIVE_VALUE = /\b(?:\d{1,3}\.){3}\d{1,3}\b|\/Users\/|\/home\/|\\Users\\|\+\d[\d\s().-]{6,}\d/;

// Throws when anything in `body` (values, array items and object KEYS, at any depth, after NFKC normalisation) is:
// an address that is not exactly <name>@preview.shoonya.invalid (every address-like token is checked, so a second
// address cannot hide behind a first, and "%40" counts as "@"); a field named like a secret with a value, or a value
// that looks like a JWT or a generated preview password, or one of `forbid` (the passwords); an IPv4 address, a
// home-directory path, a phone number (any value of a `phone` key, or a "+<digits>" run). The error names the path,
// never the value. Returns the body unchanged.
function sanitiseMe(body, { forbid = [] } = {}) {
  const normal = (text) => String(text).normalize("NFKC");
  const checkAddresses = (text, where, suffix) => {
    const found = normal(text);
    if (!ADDRESS_HINT.test(found)) return;
    for (const token of found.match(ADDRESS_LIKE) || []) {
      if (!PREVIEW_ADDRESS.test(token)) throw new Error(`not a preview address: ${where}${suffix}`);
    }
  };
  const walk = (value, where, key) => {
    if (typeof value === "string") {
      const text = normal(value);
      if (forbid.some((secret) => secret && value.includes(secret))) throw new Error(`body holds a secret: ${where}`);
      if (value !== "" && SECRET_KEY.test(key)) throw new Error(`body holds a secret: ${where}`);
      if (SECRET_VALUE.test(text)) throw new Error(`body holds a secret: ${where}`);
      checkAddresses(value, where, "");
      if (SENSITIVE_VALUE.test(text) || (value !== "" && key === "phone")) throw new Error(`body holds a sensitive value: ${where}`);
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, where ? `${where}.${index}` : String(index), key));
    } else if (value && typeof value === "object") {
      for (const [name, item] of Object.entries(value)) {
        const at = where ? `${where}.${name}` : name;
        checkAddresses(name, at, " (key)");
        walk(item, at, name);
      }
    }
  };
  walk(body, "", "");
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

// --out must resolve to the allowed root or a directory inside it.
function assertOutDir(outDir, root = FIXTURES_ROOT) {
  const relative = path.relative(path.resolve(root), path.resolve(outDir));
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    const label = path.resolve(root) === FIXTURES_ROOT ? "src/test-utils/fixtures" : path.resolve(root);
    throw new Error(`--out must be inside ${label}`);
  }
}

// The role, the allow-list of top-level keys and the account's identity (scripts/seed/accounts.json) of one body.
function checkAccountBody(body, key, entry, role) {
  if (body.role !== role) throw new Error(`${key} answered role ${body.role}, expected ${role}`);
  for (const name of Object.keys(body)) {
    if (!ALLOWED_KEYS.includes(name)) throw new Error(`${key} answered an unexpected key: ${name}`);
  }
  const expected = { email: entry.email, username: key, first_name: entry.first_name, last_name: entry.last_name, languages: entry.languages };
  for (const [field, want] of Object.entries(expected)) {
    if (JSON.stringify(body[field]) !== JSON.stringify(want)) throw new Error(`${key}: ${field} differs from scripts/seed/accounts.json`);
  }
  return body;
}

// One login and one read. Redirects are refused: a (loopback) server must not be able to forward the password. The
// error text names the account and the status, never the password.
async function captureOne({ api, key, email, password, fetchFn = fetch }) {
  const base = api.replace(/\/$/, "");
  const login = await fetchFn(`${base}/users/auth/jwt/create`, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!login.ok) throw new Error(`login of ${key} refused (status ${login.status})`);
  const { access } = await login.json();
  if (!access) throw new Error(`login of ${key} returned no access token`);
  const me = await fetchFn(`${base}/users/account/me/fetch/`, { method: "GET", redirect: "error", headers: { Authorization: `JWT ${access}` } });
  if (!me.ok) throw new Error(`reading me as ${key} failed (status ${me.status})`);
  return me.json();
}

function passwordFor(stateFile, key) {
  return execFileSync(process.execPath, [ACCOUNTS_FILE_SCRIPT, "password", stateFile, key], { encoding: "utf8" }).replace(/\n$/, "");
}

async function captureAll({ api, stateFile, outDir, allowedRoot = FIXTURES_ROOT, fetchFn = fetch, getPassword = passwordFor }) {
  assertLoopback(api);
  assertOutDir(outDir, allowedRoot);
  const catalogue = JSON.parse(fs.readFileSync(CATALOGUE_PATH, "utf8")).accounts;
  const bodies = {};
  const passwords = [];
  for (const [role, key] of Object.entries(ROLE_ACCOUNTS)) {
    const password = getPassword(stateFile, key);
    passwords.push(password);
    bodies[role] = await captureOne({ api, key, email: catalogue[key].email, password, fetchFn });
  }
  for (const body of Object.values(bodies)) sanitiseMe(body, { forbid: passwords });
  for (const [role, key] of Object.entries(ROLE_ACCOUNTS)) checkAccountBody(bodies[role], key, catalogue[key], Number(role));
  // Everything is vetted: write the six to temporary names, then rename them.
  fs.mkdirSync(outDir, { recursive: true });
  const temporary = [];
  try {
    for (const [role, body] of Object.entries(bodies)) {
      const file = path.join(outDir, `.role-${role}.json.${process.pid}.tmp`);
      temporary.push(file);
      fs.writeFileSync(file, JSON.stringify(body, null, 2) + "\n");
    }
    for (const [index, role] of Object.keys(bodies).entries()) fs.renameSync(temporary[index], path.join(outDir, `role-${role}.json`));
  } finally {
    for (const file of temporary) fs.rmSync(file, { force: true });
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

// `deps` (tests only): fetchFn, getPassword, allowedRoot.
async function main(argv, deps = {}) {
  const args = parseArgs(argv);
  if (!args) {
    process.stderr.write("usage: capture-me.js [--api <loopback url>] [--state <accounts file>] [--out <directory>]\n");
    return 2;
  }
  try {
    assertLoopback(args.api);
    assertOutDir(args.outDir, deps.allowedRoot);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    return 2;
  }
  try {
    const count = await captureAll({ ...args, ...deps });
    process.stdout.write(`captured ${count} me bodies into ${args.outDir}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`capture-me: ${error.message}\n`);
    return 1;
  }
}

module.exports = { sanitiseMe, ROLE_ACCOUNTS, assertLoopback, assertOutDir, checkAccountBody, captureOne, captureAll, main };

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
