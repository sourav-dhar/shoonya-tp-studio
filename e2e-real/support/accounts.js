// The accounts and ids of the real, seeded preview: addresses and roles from the committed catalogue, passwords from the
// git-ignored state file that scripts/preview.sh wrote (never printed, never committed, P-49), ids from the seed
// manifest. SEED_ACCOUNTS and SEED_MANIFEST name other files.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { readCatalogue } = require("../../scripts/seed/accounts-file");
const { localOnly } = require("../../scripts/fixtures/preflight");
const { ROLE_ACCOUNTS } = require("../../e2e/support/roles");

const STATE = path.join(__dirname, "..", "..", "ops", "preview", ".state");

// Real passwords are sent here, so only this machine is allowed.
const API = localOnly(process.env.E2E_REAL_API || "http://localhost:8010").origin;

// The parsed file, or null. The reason is dropped on purpose: a JSON.parse message quotes the text it was given.
function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    return null;
  }
}

function account(key) {
  const catalogue = readCatalogue().accounts;
  if (!Object.prototype.hasOwnProperty.call(catalogue, key)) throw new Error(`account ${key} is not in the catalogue`);
  const state = readJson(process.env.SEED_ACCOUNTS || path.join(STATE, "accounts.local.json"));
  const password = state?.accounts?.[key]?.password;
  if (!password) throw new Error(`no password for ${key}: run scripts/preview.sh up`);
  return { email: catalogue[key].email, password, role: catalogue[key].role };
}

function manifest() {
  const file = process.env.SEED_MANIFEST || path.join(STATE, "manifest.json");
  const parsed = readJson(file);
  if (!parsed) throw new Error(`no seed manifest at ${file}: run scripts/preview.sh up`);
  return parsed;
}

module.exports = { account, manifest, ROLE_ACCOUNT: ROLE_ACCOUNTS, API };
