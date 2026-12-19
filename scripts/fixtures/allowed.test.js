// Guards of scripts/fixtures/allowed.json: the only way past a sanitiser finding is a reviewed, reasoned, exact entry.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const allowed = require("./allowed.json");

// Samples that look like forbidden data are assembled here, so a grep of the repository finds none.
const at = (local, host) => [local, host].join("@");
const ip = (...parts) => parts.join(".");

const ROOT = path.join(__dirname, "..", "..");
const LOCAL_HOST = /^(localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|.*\.(local|internal|localhost|lan)$)/i;

// Returns the problems of an allow list; the real file must have none.
function problems(list) {
  const out = [];
  const reasons = list._reasons || {};
  const known = new Set(["origins", "emails", "ips", "_reasons"]);
  for (const key of Object.keys(list)) if (!known.has(key)) out.push(`unknown section ${key}`);
  for (const section of ["origins", "emails", "ips"]) {
    if (!Array.isArray(list[section])) out.push(`${section} must be a list`);
  }
  const entries = [...(list.origins || []), ...(list.emails || []), ...(list.ips || [])];
  for (const entry of entries) {
    if (typeof reasons[entry] !== "string" || reasons[entry].trim() === "") out.push(`${entry}: no reason in _reasons`);
  }
  for (const key of Object.keys(reasons)) if (!entries.includes(key)) out.push(`${key}: a reason without an entry`);
  for (const email of list.emails || []) {
    if (!/^[^@\s*]+@[^@\s*]+\.[a-z]{2,}$/i.test(email)) out.push(`${email}: an e-mail entry must be one exact address`);
  }
  for (const origin of list.origins || []) {
    const match = /^https?:\/\/([a-z0-9.-]+)(:\d+)?$/i.exec(origin);
    if (!match) out.push(`${origin}: an origin entry must be exactly scheme://host[:port]`);
    else if (LOCAL_HOST.test(match[1])) out.push(`${origin}: a local or private origin is never allowed`);
  }
  for (const ip of list.ips || []) {
    if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) out.push(`${ip}: an ip entry must be one exact dotted address`);
  }
  return out;
}

test("allowed.json has no entry without a reason, and every entry is exact", () => {
  assert.deepEqual(problems(allowed), []);
});

test("the guard itself rejects what it should", () => {
  const base = { origins: [], emails: [], ips: [], _reasons: {} };
  const bad = (patch) => problems({ ...base, ...patch });
  const mail = at("a", "b.example");
  assert.ok(bad({ emails: [mail] }).some((p) => /no reason/.test(p)));
  assert.ok(bad({ emails: [mail], _reasons: { [mail]: " " } }).some((p) => /no reason/.test(p)));
  assert.ok(bad({ emails: [at("*", "b.example")], _reasons: { [at("*", "b.example")]: "x" } }).some((p) => /exact address/.test(p)));
  assert.ok(bad({ emails: ["not an address"], _reasons: { "not an address": "x" } }).some((p) => /exact address/.test(p)));
  assert.ok(bad({ origins: ["https://x.example/path"], _reasons: { "https://x.example/path": "x" } }).some((p) => /scheme:\/\/host/.test(p)));
  assert.ok(bad({ origins: ["https://*.example"], _reasons: { "https://*.example": "x" } }).some((p) => /scheme:\/\/host/.test(p)));
  for (const local of ["http://localhost:8010", `http://${ip(127, 0, 0, 1)}`, `http://${ip(10, 1, 2, 3)}:80`, "http://printer.local", `http://${ip(192, 168, 1, 4)}`]) {
    assert.ok(bad({ origins: [local], _reasons: { [local]: "x" } }).some((p) => /never allowed/.test(p)), local);
  }
  assert.ok(bad({ ips: [ip(1, 2, 3, "*")], _reasons: { [ip(1, 2, 3, "*")]: "x" } }).some((p) => /dotted address/.test(p)));
  assert.ok(bad({ _reasons: { "orphan": "x" } }).some((p) => /without an entry/.test(p)));
  assert.ok(bad({ extra: [] }).some((p) => /unknown section/.test(p)));
  assert.deepEqual(
    bad({
      origins: ["https://docs.example.org"],
      emails: [at("help", "docs.example.org")],
      ips: [ip(1, 2, 3, 4)],
      _reasons: { "https://docs.example.org": "public link", [at("help", "docs.example.org")]: "public contact", [ip(1, 2, 3, 4)]: "version string" },
    }),
    []
  );
});

test("fixtures and the fixture scripts have a code owner", () => {
  const owners = fs.readFileSync(path.join(ROOT, ".github", "CODEOWNERS"), "utf8");
  for (const covered of ["/scripts/fixtures/", "/e2e/fixtures/"]) {
    assert.ok(owners.split("\n").some((line) => line.trim().startsWith(covered) && /@\S+/.test(line)), `${covered} needs an owner`);
  }
});
