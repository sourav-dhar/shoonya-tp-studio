// playwright.config.js has two shapes: today's mocked run, and with E2E_REAL=1 the run against the real backend.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..", "..");

function config(env) {
  const code = `const c = require("./playwright.config.js");
    const plain = (v) => JSON.stringify(v, (k, x) => (x instanceof RegExp ? String(x) : x));
    console.log(plain(c));`;
  const r = spawnSync("node", ["-e", code], { cwd: ROOT, encoding: "utf8", env: { PATH: process.env.PATH, ...env } });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test("without E2E_REAL=1 the mocked run is what it was", () => {
  for (const env of [{}, { E2E_REAL: "0" }, { E2E_REAL: "true" }]) {
    const c = config(env);
    assert.equal(path.basename(c.testDir), "e2e", JSON.stringify(env));
    assert.deepEqual(c.projects.map((p) => p.name), ["desktop", "mobile", "csp"]);
    assert.deepEqual(c.webServer.map((s) => s.url), ["http://localhost:4173", "http://localhost:4174"]);
    assert.equal(c.use.baseURL, "http://localhost:4173");
  }
});

test("E2E_REAL=1 serves build-real on 4175 and runs contract, then real, then forms, one worker", () => {
  const c = config({ E2E_REAL: "1", CI: "true" });
  assert.equal(path.basename(c.testDir), "e2e-real");
  assert.equal(c.workers, 1);
  assert.equal(c.fullyParallel, false);
  assert.equal(c.retries, 1);
  assert.equal(c.forbidOnly, true);
  assert.deepEqual(c.projects.map((p) => [p.name, p.dependencies || []]), [["contract", []], ["real", ["contract"]], ["forms", ["real"]]]);
  assert.equal(c.projects[0].testMatch, "/contract\\.spec\\.js$/");
  assert.equal(c.projects[1].testMatch, "/.*\\.spec\\.js$/");
  assert.equal(c.projects[1].testIgnore, "/contract\\.spec\\.js$|[\\\\/]forms[\\\\/]/");
  // the forms specs write, so they run after every read-only spec
  assert.equal(c.projects[2].testMatch, "/[\\\\/]forms[\\\\/].*\\.spec\\.js$/");
  assert.equal(c.webServer.length, 1);
  assert.match(c.webServer[0].command, /^npx serve -s build-real -l tcp:\/\/127\.0\.0\.1:4175 -n --no-port-switching$/);
  assert.equal(c.webServer[0].reuseExistingServer, false);
  assert.equal(c.use.baseURL, "http://localhost:4175");
  assert.equal(c.use.timezoneId, "Asia/Kolkata");
  assert.equal(c.use.locale, "en-IN");
  assert.equal(c.use.trace, "retain-on-failure");
  assert.equal(config({ E2E_REAL: "1" }).retries, 0);
});

test("the real run writes no HTML report (its data is embedded as base64 that redaction cannot reach)", () => {
  for (const env of [{ E2E_REAL: "1", CI: "true" }, { E2E_REAL: "1" }]) {
    const reporters = config(env).reporter.map((r) => r[0]);
    assert.equal(reporters.includes("html"), false, reporters.join(","));
    assert.ok(reporters.includes("json"), "the flaky report and the counts read the JSON report");
  }
});
