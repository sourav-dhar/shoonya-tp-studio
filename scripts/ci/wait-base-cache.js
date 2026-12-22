#!/usr/bin/env node
// Waits for the test counts a commit's master run saves in the Actions cache, and says whether to restore them.
//   node scripts/ci/wait-base-cache.js --key test-counts-jest.<sha> --ref <sha> [--list-key pwRealProjects]
//     [--timeout <seconds>]
// The key is test-counts-<name>.<sha>; an entry is `<key>-<run id>.<attempt>` on refs/heads/master. Writes restore=true|false to $GITHUB_OUTPUT.
// Exit 0: found, or nothing to wait for (the commit predates the counts cache, or does not run that Playwright list).
// Exit 1: not found in time (check-test-counts.js --require-base then says to re-run).
// Exit 2: usage, an unreadable ref, or (not on master) an entry this run could restore that master did not write, or a
// cache list that could not be read, so that this cannot be ruled out. Uses the Node built-ins only.
const fs = require("node:fs");
const lib = require("./lib");
const cb = require("./counts-base");

const MASTER = "refs/heads/master";

class Unlisted extends Error {}

async function waitForKey({ key, repo, token, ownRef, timeoutMs, intervalMs, fetchImpl = fetch, now = Date.now, sleep, log = console.log }) {
  const pause = sleep || ((ms) => new Promise((done) => setTimeout(done, ms)));
  // Listed for every ref: a run restores from its own ref before master, so an entry there would win over master's.
  const url = `https://api.github.com/repos/${repo}/actions/caches?key=${encodeURIComponent(`${key}-`)}&per_page=100`;
  const start = now();
  let listed = false;
  for (;;) {
    let entries = null;
    try {
      const res = await fetchImpl(url, {
        headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" },
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) entries = (await res.json()).actions_caches || [];
      else log(`base cache: the caches list answered HTTP ${res.status}`);
    } catch (err) {
      log(`base cache: the caches list could not be read (${err.message})`);
    }
    if (entries) {
      listed = true;
      const ours = entries.filter((e) => String(e.key).startsWith(`${key}-`));
      if (ownRef && ownRef !== MASTER && ours.some((e) => e.ref === ownRef)) {
        throw new Error(`base cache ${key}: an entry on ${ownRef} was not written by master: delete it (gh cache delete) and re-run`);
      }
      if (ours.some((e) => e.ref === MASTER)) return true;
    }
    if (now() - start >= timeoutMs) {
      if (!listed) throw new Unlisted(`base cache ${key}: could not list the caches`);
      return false;
    }
    await pause(intervalMs);
  }
}

function parseArgs(argv) {
  const out = {};
  const known = ["--key", "--ref", "--list-key", "--timeout"];
  for (let i = 0; i < argv.length; i += 2) {
    if (!known.includes(argv[i]) || i + 1 >= argv.length) throw new Error(`unknown argument or missing value: ${argv[i]}`);
    out[argv[i].slice(2)] = argv[i + 1];
  }
  if (!out.key || !out.ref) throw new Error("usage: wait-base-cache.js --key <key> --ref <sha> [--list-key <k>] [--timeout <s>]");
  return out;
}

async function main(argv, { env = process.env, cwd = lib.ROOT, log = console.log, fetchImpl, now = Date.now, sleep } = {}) {
  const restore = (yes) => {
    if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `restore=${yes}\n`);
  };
  try {
    const opts = parseArgs(argv);
    if (env.GITHUB_ACTIONS !== "true" || !env.GH_TOKEN) {
      log("base cache: skipped (not in Actions)");
      return 0;
    }
    if (!cb.onRef(opts.ref, cb.HELPER, { cwd })) {
      log(`base cache ${opts.key}: ${opts.ref} predates the counts cache: nothing to wait for`);
      restore(false);
      return 0;
    }
    if (opts["list-key"] && !cb.baseProjectList(opts.ref, opts["list-key"], { cwd })) {
      log(`base cache ${opts.key}: ${opts.ref} does not run config.${opts["list-key"]} yet: nothing to wait for`);
      restore(false);
      return 0;
    }
    const started = now();
    const timeout = Number(opts.timeout || 900);
    if (!Number.isFinite(timeout) || timeout < 0) throw new Error(`bad --timeout ${opts.timeout}`);
    const found = await waitForKey({
      key: opts.key,
      repo: env.GITHUB_REPOSITORY,
      token: env.GH_TOKEN,
      ownRef: env.GITHUB_REF,
      timeoutMs: timeout * 1000,
      intervalMs: 30000,
      fetchImpl,
      now,
      sleep,
      log,
    });
    restore(found);
    log(found ? `base cache ${opts.key}: found after ${Math.round((now() - started) / 1000)} s` : `base cache ${opts.key}: not found after ${timeout} s`);
    return found ? 0 : 1;
  } catch (err) {
    log(err.message);
    restore(false);
    // A run on master saves counts and restores whatever this says: an unreadable list does not stop it.
    return err instanceof Unlisted && env.GITHUB_REF === MASTER ? 1 : 2;
  }
}

module.exports = { waitForKey, main };

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
