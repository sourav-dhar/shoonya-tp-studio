const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync, execFileSync } = require("node:child_process");
const { waitForKey, main } = require("./wait-base-cache");

const CLI = path.join(__dirname, "wait-base-cache.js");
const KEY = "test-counts-jest.abc";
const entry = (key, ref = "refs/heads/master") => ({ key, ref });
const answer = (entries) => ({ ok: true, status: 200, json: async () => ({ actions_caches: entries }) });

// A stub API that answers the n-th call with pages[n] (the last one repeats); time advances by what `sleep` is given.
function stub(pages) {
  const calls = [];
  const sleeps = [];
  let t = 0;
  return {
    calls,
    sleeps,
    opts: {
      key: KEY,
      repo: "o/r",
      token: "tkn",
      ownRef: "refs/pull/7/merge",
      timeoutMs: 120000,
      intervalMs: 30000,
      log: () => {},
      now: () => t,
      sleep: async (ms) => {
        sleeps.push(ms);
        t += ms;
      },
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        const page = pages[Math.min(calls.length - 1, pages.length - 1)];
        if (page instanceof Error) throw page;
        return page;
      },
    },
  };
}

test("found on the third poll, asking the caches API for the key", async () => {
  const s = stub([answer([]), answer([]), answer([entry(`${KEY}-55.1`)])]);
  assert.equal(await waitForKey(s.opts), true);
  assert.equal(s.sleeps.length, 2);
  assert.equal(s.calls[0].url, `https://api.github.com/repos/o/r/actions/caches?key=${KEY}-&per_page=100`);
  assert.equal(s.calls[0].init.headers.authorization, "Bearer tkn");
});

test("times out when nothing appears", async () => {
  const s = stub([answer([])]);
  assert.equal(await waitForKey(s.opts), false);
  assert.equal(s.calls.length, 5);
});

test("neither a longer sha nor another branch's entry counts", async () => {
  const s = stub([answer([entry(`${KEY}d-55.1`), entry(`${KEY}-55.1`, "refs/pull/8/merge"), entry("test-counts-pw.abc-1.1")])]);
  assert.equal(await waitForKey(s.opts), false);
});

test("an entry this run could restore that master did not write is refused", async () => {
  const s = stub([answer([entry(`${KEY}-55.1`), entry(`${KEY}-99.1`, "refs/pull/7/merge")])]);
  await assert.rejects(waitForKey(s.opts), /not written by master/);
});

test("an HTTP error is reported and retried; a network error too", async () => {
  const logs = [];
  const s = stub([{ ok: false, status: 403 }, new Error("ECONNRESET"), answer([entry(`${KEY}-1.1`)])]);
  assert.equal(await waitForKey({ ...s.opts, log: (l) => logs.push(l) }), true);
  assert.match(logs.join("\n"), /HTTP 403/);
  assert.match(logs.join("\n"), /ECONNRESET/);
});

test("a caches list that could never be read is not the same as not found", async () => {
  const s = stub([{ ok: false, status: 403 }]);
  await assert.rejects(waitForKey(s.opts), /could not list the caches/);
});

// ---- the command ----

function repo({ saves = true, pkg = { config: { pwProjects: "desktop" } } } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wait-cli-"));
  const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd: dir, stdio: "pipe" });
  git("init", "-q", "-b", "master");
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
  if (saves) {
    fs.mkdirSync(path.join(dir, "scripts/ci"), { recursive: true });
    fs.writeFileSync(path.join(dir, "scripts/ci/wait-base-cache.js"), "//\n");
  }
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  return dir;
}

const clean = () => {
  const env = { ...process.env };
  for (const k of ["GITHUB_ACTIONS", "GH_TOKEN", "GITHUB_OUTPUT", "GITHUB_REF", "GITHUB_REPOSITORY", "GITHUB_EVENT_NAME"]) delete env[k];
  return env;
};

// Runs main() in this process with a stub API; returns { code, output, logs }.
async function command(dir, args, pages, env = {}) {
  const output = path.join(dir, "gh-output");
  fs.writeFileSync(output, "");
  const s = stub(pages);
  const logs = [];
  const code = await main(args, {
    env: { GITHUB_ACTIONS: "true", GH_TOKEN: "tkn", GITHUB_REPOSITORY: "o/r", GITHUB_REF: "refs/pull/7/merge", GITHUB_EVENT_NAME: "pull_request", GITHUB_OUTPUT: output, ...env },
    cwd: dir,
    log: (l) => logs.push(l),
    fetchImpl: s.opts.fetchImpl,
    now: s.opts.now,
    sleep: s.opts.sleep,
  });
  return { code, output: fs.readFileSync(output, "utf8"), logs: logs.join("\n"), calls: s.calls };
}

const ARGS = ["--key", KEY, "--ref", "HEAD", "--timeout", "60"];

test("a found entry says restore=true", async () => {
  const r = await command(repo(), ARGS, [answer([entry(`${KEY}-1.1`)])]);
  assert.deepEqual([r.code, r.output], [0, "restore=true\n"]);
  assert.match(r.logs, /base cache test-counts-jest\.abc: found/);
});

test("not found is exit 1 and restore=false", async () => {
  const r = await command(repo(), ARGS, [answer([])]);
  assert.deepEqual([r.code, r.output], [1, "restore=false\n"]);
  assert.match(r.logs, /not found after 60 s/);
});

test("a base that predates the counts cache is not waited for, and nothing is restored", async () => {
  const r = await command(repo({ saves: false }), ARGS, [answer([entry(`${KEY}-1.1`, "refs/pull/7/merge")])]);
  assert.deepEqual([r.code, r.output, r.calls.length], [0, "restore=false\n", 0]);
});

test("a list the base does not run is not waited for", async () => {
  const r = await command(repo(), [...ARGS, "--list-key", "pwRealProjects"], [answer([])]);
  assert.deepEqual([r.code, r.output, r.calls.length], [0, "restore=false\n", 0]);
  const has = await command(repo(), [...ARGS, "--list-key", "pwProjects"], [answer([entry(`${KEY}-1.1`)])]);
  assert.equal(has.output, "restore=true\n");
});

test("a planted entry is exit 2; so is a list that cannot be read on a pull request, but not on master", async () => {
  const planted = await command(repo(), ARGS, [answer([entry(`${KEY}-9.1`, "refs/pull/7/merge")])]);
  assert.equal(planted.code, 2);
  assert.doesNotMatch(planted.output, /restore=true/);
  const blind = await command(repo(), ARGS, [{ ok: false, status: 403 }]);
  assert.equal(blind.code, 2);
  const push = await command(repo(), ARGS, [{ ok: false, status: 403 }], { GITHUB_EVENT_NAME: "push", GITHUB_REF: "refs/heads/master" });
  assert.deepEqual([push.code, push.output], [1, "restore=false\n"]);
  const dispatch = await command(repo(), ARGS, [{ ok: false, status: 403 }], { GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_REF: "refs/heads/master" });
  assert.equal(dispatch.code, 1);
});

test("a ref that cannot be read is exit 2", async () => {
  const r = await command(repo(), ["--key", KEY, "--ref", "nosuch"], [answer([])]);
  assert.equal(r.code, 2);
});

test("outside Actions, or without a token, it is skipped", () => {
  const r = spawnSync("node", [CLI, "--key", KEY, "--ref", "HEAD"], { encoding: "utf8", env: clean() });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /skipped \(not in Actions\)/);
});

test("a missing --key or an unknown argument is exit 2", () => {
  for (const args of [["--ref", "HEAD"], ["--key", KEY], ["--key", KEY, "--ref", "HEAD", "--nope"]]) {
    const r = spawnSync("node", [CLI, ...args], { encoding: "utf8", env: clean() });
    assert.equal(r.status, 2, `${args} ${r.stdout}${r.stderr}`);
  }
});
