// The growth check against a temporary git repository (CI_REPO_ROOT points the script at it).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync, execFileSync } = require("node:child_process");
const { canonical } = require("../../e2e/support/ratchet");

const CLI = path.join(__dirname, "check-ratchet-growth.js");
const A11Y = "e2e/a11y-baseline.json";
const LAYOUT = "e2e/layout-baseline.json";
const BASE_A = { "p|role5": { "color-contrast": 3, "image-alt": 1 }, "q|role1": { label: 2 } };
const BASE_L = { "p|role5|360": { overflow: 1 } };

// A repository whose branch `base` holds the baselines, and whose HEAD (branch `work`) is checked out on top.
function repo({ onBase = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ratchet-growth-"));
  const git = (...a) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: dir, stdio: "pipe" });
  git("init", "-q", "-b", "master");
  fs.mkdirSync(path.join(dir, "e2e"), { recursive: true });
  fs.writeFileSync(path.join(dir, "README"), "x\n");
  if (onBase) {
    fs.writeFileSync(path.join(dir, A11Y), canonical(BASE_A));
    fs.writeFileSync(path.join(dir, LAYOUT), canonical(BASE_L));
  }
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  git("branch", "base");
  git("checkout", "-q", "-b", "work");
  return { dir, git };
}
const set = (dir, file, value) => fs.writeFileSync(path.join(dir, file), typeof value === "string" ? value : canonical(value));
function commit(git, message) {
  git("add", "-A");
  git("commit", "-q", "-m", message);
}
const run = (dir, ...args) => spawnSync("node", [CLI, ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, CI_REPO_ROOT: dir } });
const check = (dir, ...extra) => run(dir, A11Y, LAYOUT, "--against", "base", ...extra);
const cleanup = (dir) => fs.rmSync(dir, { recursive: true, force: true });
const out = (r) => r.stdout + r.stderr;

test("an unchanged baseline passes", () => {
  const { dir } = repo();
  try {
    const r = check(dir);
    assert.equal(r.status, 0, out(r));
    assert.match(r.stdout, /ratchet growth: OK/);
  } finally {
    cleanup(dir);
  }
});

test("a grown count fails and names the file, key and rule", () => {
  const { dir, git } = repo();
  try {
    set(dir, A11Y, { ...BASE_A, "p|role5": { "color-contrast": 4, "image-alt": 1 } });
    commit(git, "grow");
    const r = check(dir);
    assert.equal(r.status, 1, out(r));
    assert.match(r.stdout, /e2e\/a11y-baseline\.json p\|role5 color-contrast: 3 -> 4/);
    assert.match(r.stdout, /ratchet growth: FAIL/);
  } finally {
    cleanup(dir);
  }
});

test("a new rule in an existing key fails, even when another rule of the key fell", () => {
  const { dir, git } = repo();
  try {
    set(dir, A11Y, { ...BASE_A, "p|role5": { "color-contrast": 2, "aria-label": 1 } });
    commit(git, "swap one violation for another");
    const r = check(dir);
    assert.equal(r.status, 1, out(r));
    assert.match(r.stdout, /p\|role5 aria-label: 0 -> 1/);
  } finally {
    cleanup(dir);
  }
});

test("a new key with counts fails", () => {
  const { dir, git } = repo();
  try {
    set(dir, LAYOUT, { ...BASE_L, "new|role5|360": { overflow: 1 } });
    commit(git, "new view");
    const r = check(dir);
    assert.equal(r.status, 1, out(r));
    assert.match(r.stdout, /e2e\/layout-baseline\.json new\|role5\|360 overflow: 0 -> 1/);
  } finally {
    cleanup(dir);
  }
});

test("a lowered count passes", () => {
  const { dir, git } = repo();
  try {
    set(dir, A11Y, { ...BASE_A, "p|role5": { "color-contrast": 2 } });
    commit(git, "fix");
    const r = check(dir);
    assert.equal(r.status, 0, out(r));
  } finally {
    cleanup(dir);
  }
});

test("a removed key passes", () => {
  const { dir, git } = repo();
  try {
    set(dir, A11Y, { "p|role5": BASE_A["p|role5"] });
    set(dir, LAYOUT, {});
    commit(git, "views removed");
    const r = check(dir);
    assert.equal(r.status, 0, out(r));
  } finally {
    cleanup(dir);
  }
});

test("growth in the second file fails although the first is fine", () => {
  const { dir, git } = repo();
  try {
    set(dir, A11Y, { "p|role5": { "color-contrast": 1 } });
    set(dir, LAYOUT, { "p|role5|360": { overflow: 2 } });
    commit(git, "one down, one up");
    const r = check(dir);
    assert.equal(r.status, 1, out(r));
    assert.match(r.stdout, /layout-baseline\.json p\|role5\|360 overflow: 1 -> 2/);
  } finally {
    cleanup(dir);
  }
});

test("a base without the file is a first run", () => {
  const { dir, git } = repo({ onBase: false });
  try {
    set(dir, A11Y, BASE_A);
    set(dir, LAYOUT, {});
    commit(git, "add the baselines");
    const r = check(dir);
    assert.equal(r.status, 0, out(r));
    assert.match(r.stdout, /first run/);
  } finally {
    cleanup(dir);
  }
});

test("a first run still refuses a non-canonical file", () => {
  const { dir, git } = repo({ onBase: false });
  try {
    set(dir, A11Y, '{"a":{"x":1}}\n');
    set(dir, LAYOUT, {});
    commit(git, "add the baselines");
    const r = check(dir);
    assert.equal(r.status, 1, out(r));
  } finally {
    cleanup(dir);
  }
});

test("a Ratchet-growth trailer turns growth into a warning", () => {
  const { dir, git } = repo();
  try {
    set(dir, A11Y, { ...BASE_A, "p|role5": { "color-contrast": 4, "image-alt": 1 } });
    commit(git, "upgrade axe\n\nRatchet-growth: axe-core 4.15 added a rule");
    const r = check(dir);
    assert.equal(r.status, 0, out(r));
    assert.match(r.stdout, /::warning::.*p\|role5 color-contrast: 3 -> 4.*Ratchet-growth: axe-core 4\.15 added a rule/);
    assert.match(r.stdout, /ratchet growth: OK/);
  } finally {
    cleanup(dir);
  }
});

test("a trailer with no reason, or in a commit the base already had, does not count", () => {
  const { dir, git } = repo();
  try {
    set(dir, A11Y, { ...BASE_A, "p|role5": { "color-contrast": 4, "image-alt": 1 } });
    // git would strip the trailing blanks of a normal message: keep them, as an editor-less script could
    git("add", "-A");
    git("commit", "-q", "--cleanup=verbatim", "-m", "grow\n\nRatchet-growth:   \n\nmore text\n");
    assert.equal(check(dir).status, 1);
    // a wrong trailer name
    git("commit", "-q", "--amend", "-m", "grow\n\nRatchet-growht: typo");
    assert.equal(check(dir).status, 1);
    // the trailer sits on a commit that is part of the base, not of the pull request
    git("checkout", "-q", "base");
    fs.writeFileSync(path.join(dir, "NOTE"), "n\n");
    git("add", "NOTE");
    git("commit", "-q", "-m", "older change\n\nRatchet-growth: an older reason");
    git("checkout", "-q", "work");
    git("rebase", "-q", "base");
    const r = check(dir);
    assert.equal(r.status, 1, out(r));
  } finally {
    cleanup(dir);
  }
});

test("a trailer allows only growth: it does not excuse a non-canonical file", () => {
  const { dir, git } = repo();
  try {
    set(dir, A11Y, '{"p|role5":{"color-contrast":1}}\n');
    commit(git, "compact\n\nRatchet-growth: reason");
    const r = check(dir);
    assert.equal(r.status, 1, out(r));
  } finally {
    cleanup(dir);
  }
});

test("a non-canonical file fails", () => {
  const { dir, git } = repo();
  try {
    for (const [bad, why] of [
      ['{"p|role5":{"color-contrast":1}}\n', "compact"],
      [JSON.stringify({ "q|role1": { label: 2 }, "p|role5": { "color-contrast": 3 } }, null, 2) + "\n", "unsorted keys"],
      [canonical(BASE_A).trimEnd(), "no trailing newline"],
      [canonical({ "p|role5": { "color-contrast": 3, "image-alt": 0 } }), "a zero count"],
      [canonical({ "p|role5": {}, "q|role1": { label: 2 } }), "an empty entry"],
      [canonical({ "p|role5": { "color-contrast": -1 } }), "a negative count"],
      [canonical({ "p|role5": { "color-contrast": 1.5 } }), "a fractional count"],
      ["[]\n", "an array"],
      ["{not json", "malformed JSON"],
      ["", "an empty file"],
    ]) {
      set(dir, A11Y, bad);
      commit(git, `bad: ${why}`);
      const r = check(dir);
      assert.equal(r.status, 1, `${why}: ${out(r)}`);
      assert.match(r.stdout, /a11y-baseline\.json/, why);
    }
  } finally {
    cleanup(dir);
  }
});

test("a baseline file that is gone fails", () => {
  const { dir, git } = repo();
  try {
    fs.rmSync(path.join(dir, A11Y));
    commit(git, "delete");
    const r = check(dir);
    assert.equal(r.status, 1, out(r));
    assert.match(r.stdout, /a11y-baseline\.json/);
  } finally {
    cleanup(dir);
  }
});

test("a base whose baseline cannot be read fails closed", () => {
  const { dir, git } = repo();
  try {
    git("checkout", "-q", "base");
    set(dir, A11Y, "{not json");
    commit(git, "break the base");
    git("checkout", "-q", "work");
    git("rebase", "-q", "base");
    const r = check(dir);
    assert.notEqual(r.status, 0, out(r));
  } finally {
    cleanup(dir);
  }
});

test("a base whose baseline is valid JSON of the wrong shape fails closed", () => {
  const { dir, git } = repo();
  try {
    git("checkout", "-q", "base");
    set(dir, A11Y, '{"p|role5":{"color-contrast":0}}\n');
    commit(git, "break the base");
    git("checkout", "-q", "work");
    git("rebase", "-q", "base");
    set(dir, A11Y, { "p|role5": { "color-contrast": 1 } }); // this branch repairs it
    commit(git, "repair");
    const r = check(dir);
    assert.equal(r.status, 2, out(r));
    assert.match(r.stderr, /malformed/);
  } finally {
    cleanup(dir);
  }
});

test("an unresolvable --against ref exits 2 (a ratchet never passes because its base was unreadable)", () => {
  const { dir } = repo();
  try {
    const r = run(dir, A11Y, "--against", "no-such-ref");
    assert.equal(r.status, 2, out(r));
  } finally {
    cleanup(dir);
  }
});

test("usage errors exit 2", () => {
  const { dir } = repo();
  try {
    for (const args of [[], [A11Y], ["--against", "base"], [A11Y, "--against"], [A11Y, "--against", "base", "--bogus"]]) {
      const r = run(dir, ...args);
      assert.equal(r.status, 2, `${args.join(" ")}: ${out(r)}`);
    }
  } finally {
    cleanup(dir);
  }
});

test("a reason shorter than 8 characters does not count (a hint, not a control)", () => {
  const { dir, git } = repo();
  try {
    set(dir, A11Y, { ...BASE_A, "p|role5": { "color-contrast": 4, "image-alt": 1 } });
    commit(git, "grow\n\nRatchet-growth: ok");
    const r = check(dir);
    assert.equal(r.status, 1, out(r));
    assert.match(r.stdout, /at least 8 characters/);
    git("commit", "-q", "--amend", "-m", "grow\n\nRatchet-growth: 1234567");
    assert.equal(check(dir).status, 1);
    git("commit", "-q", "--amend", "-m", "grow\n\nRatchet-growth: 12345678");
    assert.equal(check(dir).status, 0);
  } finally {
    cleanup(dir);
  }
});

test("a key with a control character cannot forge a workflow command", () => {
  const { dir, git } = repo();
  try {
    set(dir, A11Y, '{\n  "a\\n::error::injected": {\n    "x": 1\n  }\n}\n');
    commit(git, "evil key");
    const r = check(dir);
    assert.equal(r.status, 1, out(r));
    assert.doesNotMatch(out(r), /^::error::/m);
    assert.match(r.stdout, /control/);
  } finally {
    cleanup(dir);
  }
});

test("a base whose baseline has a control-character key fails closed without printing it raw", () => {
  const { dir, git } = repo();
  try {
    git("checkout", "-q", "base");
    set(dir, A11Y, '{\n  "a\\n::error::injected": {\n    "x": 1\n  }\n}\n');
    commit(git, "evil base");
    git("checkout", "-q", "work");
    git("rebase", "-q", "base");
    set(dir, A11Y, { "p|role5": { x: 1 } });
    commit(git, "repair");
    const r = check(dir);
    assert.equal(r.status, 2, out(r));
    assert.doesNotMatch(out(r), /^::error::/m);
  } finally {
    cleanup(dir);
  }
});
