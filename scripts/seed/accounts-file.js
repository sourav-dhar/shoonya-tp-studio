#!/usr/bin/env node
// The preview's throwaway logins: the committed catalogue (scripts/seed/accounts.json, no passwords) and the private,
// per-database state file (ops/preview/.state/accounts.local.json, git-ignored, mode 600) that holds one random
// password per login account. Nothing here talks to a server.
//
//   node scripts/seed/accounts-file.js ensure <state file> --source seed|bootstrap [--catalogue <accounts.json>]
//   node scripts/seed/accounts-file.js print <state file>
//   node scripts/seed/accounts-file.js password <state file> <key>
//
//   node scripts/seed/accounts-file.js summary <manifest file>   (what the seed made, for the preview summary)
//
// For GitHub Actions (3.0-5a; the passwords are throwaway, but the repository, its logs and its artifacts are public):
//   ACCOUNTS_MASK_FD=<n> node scripts/seed/accounts-file.js ensure ...
//       after writing, writes "::add-mask::<password>" for EVERY password of the state file (new and kept) to file
//       descriptor n (3 or more; the job opens it with `exec 3>&1` before anything can print, so that a pipeline such
//       as `| tee` cannot swallow the lines). A descriptor that is not a number, is below 3, is not open or cannot be
//       written is exit 2 (checked before anything is written; nothing is printed): a job that cannot mask must not
//       go on. Unset: nothing is written.
//   node scripts/seed/accounts-file.js redact <state file> <file>...
//       replaces every password of the state file by *** in each file (in place, bytes and mode kept) and prints
//       "redacted <n> in <file>" per changed file, "skipped <file> (missing|not a file)" otherwise; never a password.
//   node scripts/seed/accounts-file.js scan <state file> <file>...
//       prints "found <n> in <file>" per file that still holds a password and exits 1 if there was any.
//
// Exit 0 ok; 1 missing or damaged file, missing key or password (scan: a password found); 2 usage, a catalogue address
// outside the domain, or an unusable ACCOUNTS_MASK_FD.
"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const CATALOGUE_PATH = path.join(__dirname, "accounts.json");
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const WARNING =
  "LOCAL PREVIEW AND CI ONLY. Throwaway logins for this machine's preview database. Never use them anywhere else.";
const SOURCES = ["seed", "bootstrap"];

function readCatalogue(file) {
  return JSON.parse(fs.readFileSync(file || CATALOGUE_PATH, "utf8"));
}

// "pv-" and 24 characters drawn uniformly from [A-Za-z0-9].
function newPassword() {
  let out = "pv-";
  for (let i = 0; i < 24; i += 1) out += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return out;
}

function outsideDomain(address, domain) {
  return !String(address).toLowerCase().endsWith("@" + domain);
}

// Throws an error with code OUTSIDE_DOMAIN for the first address (of any account, either source) outside `domain`.
function checkDomain(catalogue) {
  for (const account of Object.values(catalogue.accounts)) {
    for (const address of [account.email, account.unverified_email]) {
      if (address !== undefined && outsideDomain(address, catalogue.domain)) {
        const error = new Error(`refusing: ${address} is not on @${catalogue.domain}`);
        error.code = "OUTSIDE_DOMAIN";
        throw error;
      }
    }
  }
}

function damaged(stateFile) {
  const error = new Error(`damaged accounts file ${stateFile}: delete it (the next scripts/preview.sh up --reset makes a new one)`);
  error.code = "DAMAGED_STATE";
  return error;
}

// The file's content is never quoted: it holds passwords.
function readState(stateFile) {
  let text;
  try {
    text = fs.readFileSync(stateFile, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return { _warning: WARNING, accounts: {} };
    throw error;
  }
  let state;
  try {
    state = JSON.parse(text);
  } catch (error) {
    throw damaged(stateFile);
  }
  if (!state || typeof state !== "object" || !state.accounts || typeof state.accounts !== "object" || Array.isArray(state.accounts)) {
    throw damaged(stateFile);
  }
  return state;
}

function sortedKeys(object) {
  const out = {};
  for (const key of Object.keys(object).sort()) out[key] = object[key];
  return out;
}

function writePrivate(stateFile, state) {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true, mode: 0o700 });
  const tmp = `${stateFile}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n", { mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, stateFile);
  fs.chmodSync(stateFile, 0o600);
}

// Adds the catalogue accounts of `source` that the state file lacks (a password only when `login`), refreshes the
// others from the catalogue and keeps every password (entries of other sources are left as they are), and writes the file privately. A catalogue address outside its domain writes nothing.
function ensureAccounts(stateFile, options) {
  const { source, randomPassword = newPassword } = options;
  if (!SOURCES.includes(source)) throw new Error(`unknown source ${source}`);
  const catalogue = options.catalogue || readCatalogue();
  checkDomain(catalogue);
  const state = readState(stateFile);
  state._warning = WARNING;
  state.accounts = state.accounts || {};
  for (const [key, account] of Object.entries(catalogue.accounts)) {
    if (account.source !== source) continue;
    // email, role and note always follow the catalogue; only the password is kept
    const entry = { email: account.email, role: account.role, note: account.note };
    const known = state.accounts[key];
    const password = known && known.password ? known.password : account.login ? randomPassword() : undefined;
    if (password) entry.password = password;
    state.accounts[key] = entry;
  }
  state.accounts = sortedKeys(state.accounts);
  writePrivate(stateFile, { _warning: state._warning, accounts: state.accounts });
  return readState(stateFile);
}

// One line per account, by role then key: "  <role>  <key padded to 16>  <email>  <password or (no login)>  <note>".
function formatTable(state) {
  const rows = Object.entries(state.accounts).sort(([ka, a], [kb, b]) => a.role - b.role || (ka < kb ? -1 : ka > kb ? 1 : 0));
  return rows
    .map(([key, a]) => `  ${a.role}  ${key.padEnd(16)}  ${a.email}  ${a.password || "(no login)"}  ${a.note || ""}`.trimEnd())
    .join("\n");
}

function usage(message) {
  if (message) process.stderr.write(`${message}\n`);
  process.stderr.write(
    "usage: accounts-file.js ensure <state file> --source seed|bootstrap [--catalogue <file>] | print <state file> | password <state file> <key> | summary <manifest> | redact <state file> <file>... | scan <state file> <file>...\n"
  );
  return 2;
}

// ACCOUNTS_MASK_FD: undefined when unset; the descriptor number when it is an open descriptor of 3 or more; otherwise
// an error with code BAD_MASK_FD (checked before anything is written).
function maskDescriptor(value) {
  if (value === undefined || value === "") return undefined;
  const fd = /^[0-9]+$/.test(value) ? Number(value) : NaN;
  const fail = (why) => Object.assign(new Error(`ACCOUNTS_MASK_FD=${value}: ${why}; refusing to continue without masking`), { code: "BAD_MASK_FD" });
  if (!Number.isSafeInteger(fd) || fd < 3) throw fail("must be the number of an open file descriptor, 3 or more");
  try {
    fs.fstatSync(fd);
  } catch (error) {
    throw fail("that descriptor is not open (the job runs `exec 3>&1` first)");
  }
  return fd;
}

function passwordsOf(state) {
  return [...new Set(Object.values(state.accounts).map((a) => a && a.password).filter((p) => typeof p === "string" && p !== ""))];
}

// One "::add-mask::" line per password, in one write per line (a pipe keeps each write whole).
function writeMasks(fd, state) {
  for (const password of passwordsOf(state)) fs.writeSync(fd, `::add-mask::${password}\n`);
}

function replaceBytes(buffer, needle, replacement) {
  const parts = [];
  let from = 0;
  let count = 0;
  for (let at = buffer.indexOf(needle, from); at !== -1; at = buffer.indexOf(needle, from)) {
    parts.push(buffer.subarray(from, at), replacement);
    from = at + needle.length;
    count += 1;
  }
  if (count === 0) return { buffer, count };
  parts.push(buffer.subarray(from));
  return { buffer: Buffer.concat(parts), count };
}

// redact (write = true) and scan (write = false) share the walk over the files; the file's content is never quoted.
function scrubFiles(stateFile, files, write) {
  if (!fs.existsSync(stateFile)) {
    process.stderr.write(`no accounts file: ${stateFile} does not exist, so no password can be looked for\n`);
    return 1;
  }
  const needles = passwordsOf(readState(stateFile)).map((p) => Buffer.from(p));
  let found = 0;
  for (const file of files) {
    let stat;
    try {
      stat = fs.statSync(file);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      process.stdout.write(`skipped ${file} (missing)\n`);
      continue;
    }
    if (!stat.isFile()) {
      process.stdout.write(`skipped ${file} (not a file)\n`);
      continue;
    }
    let content = fs.readFileSync(file);
    let count = 0;
    for (const needle of needles) {
      const result = replaceBytes(content, needle, Buffer.from("***"));
      content = result.buffer;
      count += result.count;
    }
    if (count === 0) continue;
    found += count;
    if (write) {
      fs.writeFileSync(file, content);
      process.stdout.write(`redacted ${count} in ${file}\n`);
    } else {
      process.stdout.write(`found ${count} in ${file}\n`);
    }
  }
  return !write && found > 0 ? 1 : 0;
}

function main(argv) {
  const [command, stateFile, ...rest] = argv;
  if (command === "ensure") {
    if (!stateFile) return usage();
    let source = "";
    let catalogueFile = "";
    for (let i = 0; i < rest.length; i += 2) {
      if (rest[i] === "--source") source = rest[i + 1] || "";
      else if (rest[i] === "--catalogue") catalogueFile = rest[i + 1] || "";
      else return usage();
    }
    if (!SOURCES.includes(source)) return usage();
    let state;
    try {
      const maskFd = maskDescriptor(process.env.ACCOUNTS_MASK_FD);
      state = ensureAccounts(stateFile, { source, catalogue: catalogueFile ? readCatalogue(catalogueFile) : undefined });
      if (maskFd !== undefined) {
        try {
          writeMasks(maskFd, state);
        } catch (error) {
          throw Object.assign(new Error(`ACCOUNTS_MASK_FD=${maskFd}: cannot write to it (${error.code}); refusing to continue without masking`), { code: "BAD_MASK_FD" });
        }
      }
    } catch (error) {
      if (error.code === "OUTSIDE_DOMAIN" || error.code === "BAD_MASK_FD") {
        process.stderr.write(`${error.message}\n`);
        return 2;
      }
      throw error;
    }
    return 0;
  }
  if (command === "redact" || command === "scan") {
    if (!stateFile || rest.length === 0) return usage();
    return scrubFiles(stateFile, rest, command === "redact");
  }
  if (command === "summary") {
    if (!stateFile || rest.length) return usage();
    const catalogue = readCatalogue();
    const seeded = Object.values(catalogue.accounts).filter((a) => a.source === "seed");
    let manifest = {};
    try {
      manifest = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    } catch (error) {
      manifest = {};
    }
    const size = (value) => (value && typeof value === "object" ? Object.keys(value).length : null);
    const parts = [
      `${size(manifest.org) === null ? new Set(seeded.map((a) => a.org)).size : size(manifest.org)} organisations`,
      `${size(manifest.users) === null ? seeded.length : size(manifest.users)} users`,
    ];
    if (size(manifest.workspaces) !== null) parts.push(`${size(manifest.workspaces)} workspaces`);
    if (size(manifest.datasets) !== null) parts.push(`${size(manifest.datasets)} datasets`);
    const items = manifest.counts && manifest.counts.dataItems;
    if (size(items) !== null) {
      const rows = Object.values(items).reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0);
      parts.push(`${rows.toLocaleString("en-US")} rows`);
    }
    if (size(manifest.projects) !== null) parts.push(`${size(manifest.projects)} projects`);
    const tasks = manifest.counts && manifest.counts.tasks;
    if (size(tasks) !== null) {
      const total = Object.values(tasks).reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0);
      parts.push(`${total.toLocaleString("en-US")} tasks`);
    }
    process.stdout.write(parts.join(", ") + "\n");
    return 0;
  }
  if (command === "print" || command === "password") {
    if (!stateFile || (command === "print" && rest.length) || (command === "password" && rest.length !== 1)) return usage();
    if (!fs.existsSync(stateFile)) {
      process.stderr.write(`no login yet: ${stateFile} does not exist (run scripts/preview.sh up)\n`);
      return 1;
    }
    const state = readState(stateFile);
    if (command === "print") {
      process.stdout.write(formatTable(state) + "\n");
      return 0;
    }
    const entry = state.accounts[rest[0]];
    if (!entry || !entry.password) {
      process.stderr.write(`no password for ${rest[0]} in ${stateFile}\n`);
      return 1;
    }
    process.stdout.write(entry.password + "\n");
    return 0;
  }
  return usage();
}

module.exports = { readCatalogue, ensureAccounts, formatTable, newPassword };

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    if (error.code !== "DAMAGED_STATE") throw error;
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
