// The real contract spec, run by Playwright against a stub backend that answers with the recorded fixtures (no browser,
// no Docker), in a copy of the files it needs. Shows that e2e-real/contract.spec.js itself fails when an answer changes
// or another backend runs, not only the helpers it calls.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { requestKey } = require("../../e2e/support/requestKey");
const { ROLE_ACCOUNTS, accountFor } = require("../../e2e/support/roles");

const ROOT = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const PIN = read("ops/ci/core-ref").trim();

function sandbox(coreSha) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "contract-run-"));
  for (const entry of ["playwright.config.js", "package.json", "e2e-real", "e2e/support", "e2e/fixtures", "scripts", "ops/ci"]) {
    fs.cpSync(path.join(ROOT, entry), path.join(dir, entry), { recursive: true });
  }
  fs.symlinkSync(fs.realpathSync(path.join(ROOT, "node_modules")), path.join(dir, "node_modules"));
  const state = path.join(dir, "ops", "preview", ".state");
  fs.mkdirSync(state, { recursive: true });
  fs.writeFileSync(path.join(state, "core-sha"), `${coreSha}\n`);
  fs.copyFileSync(path.join(ROOT, "e2e/fixtures/real/manifest.json"), path.join(state, "manifest.json"));
  const accounts = Object.fromEntries(Object.values(ROLE_ACCOUNTS).map((key) => [key, { password: `stub-${key}` }]));
  fs.writeFileSync(path.join(state, "accounts.local.json"), JSON.stringify({ accounts }));
  fs.mkdirSync(path.join(dir, "build-real"));
  fs.writeFileSync(path.join(dir, "build-real", "index.html"), "stub");
  return dir;
}

// Answers as the recording says; `change(role, key, answer)` may alter one.
function stubBackend(change) {
  const fixtures = Object.fromEntries(Object.keys(ROLE_ACCOUNTS).map((role) => [role, JSON.parse(read(`e2e/fixtures/real/role-${role}.json`))]));
  return http.createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      const reply = (status, value) => {
        response.writeHead(status, { "Content-Type": "application/json" });
        response.end(status === 204 ? undefined : JSON.stringify(value));
      };
      if (request.url === "/users/auth/jwt/create") {
        const { email } = JSON.parse(body);
        const role = Object.keys(ROLE_ACCOUNTS).find((r) => accountFor(Number(r)).email === email);
        return reply(200, { access: `role-${role}`, refresh: "r" });
      }
      const role = String(request.headers.authorization).replace("JWT role-", "");
      const key = requestKey({ method: request.method, url: request.url, body: body || undefined });
      const recorded = fixtures[role] && fixtures[role][key];
      if (!recorded) return reply(404, {});
      const answer = change(role, key, recorded);
      return reply(answer.status, answer.body);
    });
  });
}

async function runContract({ change = (role, key, answer) => answer, coreSha = PIN } = {}) {
  const dir = sandbox(coreSha);
  const server = stubBackend(change);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    return await new Promise((resolve) => {
      const child = spawn(path.join(dir, "node_modules", ".bin", "playwright"), ["test", "--project=contract", "--reporter=line"], {
        cwd: dir,
        env: { PATH: process.env.PATH, HOME: process.env.HOME, E2E_REAL: "1", E2E_REAL_API: `http://127.0.0.1:${server.address().port}` },
      });
      let output = "";
      child.stdout.on("data", (chunk) => (output += chunk));
      child.stderr.on("data", (chunk) => (output += chunk));
      child.on("close", (status) => resolve({ status, output }));
    });
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const LIST = "GET /projects/projects_list/optimized/";
const only = (wanted, alter) => (role, key, answer) => (role === wanted && key === LIST ? alter(answer) : answer);

test("the contract spec passes against answers that are the recording", { timeout: 120000 }, async () => {
  const r = await runContract();
  assert.equal(r.status, 0, r.output);
  assert.match(r.output, /7 passed/);
});

test("the contract spec fails on a changed answer", { timeout: 120000 }, async () => {
  const r = await runContract({ change: only("2", (a) => ({ ...a, body: a.body.map(({ title, ...rest }) => rest) })) });
  assert.equal(r.status, 1, r.output);
  assert.match(r.output, /\$\[\]\.title: expected string, live missing/);
});

test("the contract spec fails when a recorded list comes back empty", { timeout: 120000 }, async () => {
  const r = await runContract({ change: only("1", (a) => ({ ...a, body: [] })) });
  assert.equal(r.status, 1, r.output);
  assert.match(r.output, /recorded a non-empty array, live empty/);
});

test("the contract spec fails when the running backend is not the pin", { timeout: 120000 }, async () => {
  const r = await runContract({ coreSha: "0".repeat(40) });
  assert.equal(r.status, 1, r.output);
  assert.match(r.output, /the running backend is not ops\/ci\/core-ref/);
});
