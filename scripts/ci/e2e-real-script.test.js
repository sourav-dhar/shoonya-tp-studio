// scripts/e2e-real.sh with stubbed curl, npm and npx in a copy of the script: no Docker, no build, no browser.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const SCRIPT = path.join(__dirname, "..", "e2e-real.sh");

function sandbox({ code = "401", env = "ci", built = true, npm = 0 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-real-sh-"));
  for (const sub of ["scripts/ci", "bin", "ops/preview/.state"]) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  fs.copyFileSync(SCRIPT, path.join(dir, "scripts", "e2e-real.sh"));
  fs.copyFileSync(path.join(__dirname, "pw-projects.js"), path.join(dir, "scripts", "ci", "pw-projects.js"));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ config: { pwRealProjects: "contract,real" } }));
  if (env) fs.writeFileSync(path.join(dir, "ops", "preview", ".state", "env"), `${env}\n`);
  if (built) {
    fs.mkdirSync(path.join(dir, "build-real"));
    fs.writeFileSync(path.join(dir, "build-real", "index.html"), "x");
  }
  const stub = (name, body) => fs.writeFileSync(path.join(dir, "bin", name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  stub("curl", `printf ${code}`);
  stub("npm", `echo "npm $* BUILD_PATH=$BUILD_PATH" >> "${dir}/calls"; exit ${npm}`);
  stub("npx", `echo "npx $* E2E_REAL=$E2E_REAL" >> "${dir}/calls"`);
  return dir;
}

function run(dir, args = [], extra = {}) {
  const r = spawnSync("bash", [path.join(dir, "scripts", "e2e-real.sh"), ...args], {
    cwd: os.tmpdir(),
    encoding: "utf8",
    env: { PATH: `${dir}/bin:${process.env.PATH}`, ...extra },
  });
  const calls = fs.existsSync(path.join(dir, "calls")) ? fs.readFileSync(path.join(dir, "calls"), "utf8") : "";
  return { ...r, calls };
}

const TESTS = "npx playwright test --project=contract --project=real";

test("with a built bundle it runs the real projects with E2E_REAL=1 and passes arguments on", () => {
  const r = run(sandbox(), ["--grep", "role 1"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.calls, `${TESTS} --grep role 1 E2E_REAL=1\n`);
  assert.equal(r.stderr, "");
});

test("it builds build-real with the build job's command when it is missing, or with --rebuild", () => {
  for (const r of [run(sandbox({ built: false })), run(sandbox(), ["--rebuild"])]) {
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.calls, `npm run build:preview BUILD_PATH=build-real\n${TESTS} E2E_REAL=1\n`);
  }
});

test("a failed build stops it", () => {
  const r = run(sandbox({ built: false, npm: 7 }));
  assert.equal(r.status, 7);
  assert.doesNotMatch(r.calls, /npx/);
});

test("another API port is refused (the bundle is built for 8010)", () => {
  const r = run(sandbox(), [], { PREVIEW_API_PORT: "8011" });
  assert.equal(r.status, 2);
  assert.equal(r.calls, "");
});

test("an API that does not answer 401 is exit 3 and says how to start the preview", () => {
  for (const code of ["000", "200"]) {
    const r = run(sandbox({ code }));
    assert.equal(r.status, 3, code);
    assert.match(r.stderr, /scripts\/preview\.sh up --reset --ci-env --no-frontend/);
    assert.equal(r.calls, "");
  }
});

test("a preview that is not ENV=ci is warned about", () => {
  for (const env of ["dev", ""]) {
    const r = run(sandbox({ env }));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /warning: .*--ci-env/);
  }
});
