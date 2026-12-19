// Shared guards of the two fixture CLIs (discover.js and record.js): which origins they may talk to, whether the preview
// is in the state a recording needs (the pinned backend from a clean clone, ENV=ci, a seed manifest), the login and the
// private password file. Nothing here prints a password or a token.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..", "..");
const ACCOUNTS_FILE_SCRIPT = path.join(ROOT, "scripts", "seed", "accounts-file.js");
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const SHA = /^[0-9a-f]{40}$/;

// The URL when it is plain http to localhost or 127.0.0.1 (no user name, no password); otherwise throws. The tools
// carry real throwaway tokens: they can never be pointed at the live server.
function localOnly(value) {
  let url;
  try {
    url = new URL(String(value));
  } catch (error) {
    url = null;
  }
  if (!url || url.protocol !== "http:" || url.username || url.password || !LOCAL_HOSTS.has(url.hostname)) {
    let shown = "an unreadable address";
    if (url) shown = `${url.protocol}//${url.host}`;
    throw new Error(`refusing ${shown}: only localhost or 127.0.0.1 (over http) is allowed`);
  }
  return url;
}

function short(text) {
  const hex = String(text || "").trim().slice(0, 7);
  return /^[0-9a-f]{1,7}$/.test(hex) ? hex : "?";
}

function readText(file) {
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch (error) {
    return null;
  }
}

function gitIn(cwd, args) {
  return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
}

// Problems that make a recording unsafe or meaningless (empty when fine). Every message says how to fix it.
function checkRecordable({ root, stateDir, coreDir }) {
  const problems = [];
  const pin = readText(path.join(root, "ops", "ci", "core-ref"));
  if (!pin || !SHA.test(pin)) problems.push("ops/ci/core-ref is missing or is not one 40-character sha");
  const running = readText(path.join(stateDir, "core-sha"));
  if (pin && SHA.test(pin) && running !== pin) {
    problems.push(`backend ${short(running)} is running, the pin is ${short(pin)}: scripts/preview.sh up --reset --ci-env`);
  }
  let status = null;
  let head = null;
  try {
    status = gitIn(coreDir, ["status", "--porcelain"]);
    head = gitIn(coreDir, ["rev-parse", "HEAD"]).trim();
  } catch (error) {
    problems.push("the backend clone cannot be read: scripts/preview.sh up --reset --ci-env creates it");
  }
  if (status !== null && status.trim() !== "") problems.push("the backend clone has local changes: discard them (it is a throwaway clone)");
  if (head !== null && pin && SHA.test(pin) && head !== pin) {
    problems.push(`the backend clone is at ${short(head)}, the pin is ${short(pin)}: scripts/preview.sh up --reset --ci-env`);
  }
  const env = readText(path.join(stateDir, "env"));
  if (env !== "ci") problems.push(`the backend runs with ENV=${/^[a-z]{1,12}$/.test(env || "") ? env : "unknown"}: scripts/preview.sh up --reset --ci-env`);
  if (!fs.existsSync(path.join(stateDir, "manifest.json"))) problems.push("no seed manifest: the preview was started with --no-seed");
  return problems;
}

// The sibling `backend-preview` of the main checkout of this repository, as scripts/preview.sh resolves it; CORE_DIR wins.
function coreDirDefault(root, env = process.env) {
  if (env.CORE_DIR) return path.resolve(env.CORE_DIR);
  const common = gitIn(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]).trim();
  return path.join(path.dirname(common), "..", "backend-preview");
}

// One login. Redirects are refused (a server must not be able to forward the password). The error names the role and the
// status, never the body or the password.
async function login(api, email, password, { role, fetchFn = fetch } = {}) {
  let response;
  try {
    response = await fetchFn(`${api}/users/auth/jwt/create`, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
  } catch (error) {
    throw new Error(`login failed for role ${role}: no answer`);
  }
  if (response.status !== 200) throw new Error(`login failed for role ${role}: HTTP ${response.status}`);
  let tokens;
  try {
    tokens = await response.json();
  } catch (error) {
    tokens = null;
  }
  if (!tokens || typeof tokens.access !== "string" || typeof tokens.refresh !== "string") {
    throw new Error(`login failed for role ${role}: unexpected answer`);
  }
  return { access: tokens.access, refresh: tokens.refresh };
}

// The password of one account from the private state file, through the seed's own reader. stdout is captured, stderr is
// dropped (it could quote the file), and nothing is echoed on failure.
function passwordFor(stateFile, key) {
  try {
    return execFileSync(process.execPath, [ACCOUNTS_FILE_SCRIPT, "password", stateFile, key], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).replace(/\r?\n$/, "");
  } catch (error) {
    throw new Error(`no password for ${key} in the accounts file`);
  }
}

module.exports = { ROOT, localOnly, checkRecordable, coreDirDefault, login, passwordFor };
