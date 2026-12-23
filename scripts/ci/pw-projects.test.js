const test = require("node:test");
const assert = require("node:assert/strict");
const { projectList, flags } = require("./pw-projects");

test("the project list comes from PW_PROJECTS, else from package.json config", () => {
  assert.deepEqual(projectList({ PW_PROJECTS: "a, b" }, { config: { pwProjects: "x,y" } }), ["a", "b"]);
  assert.deepEqual(projectList({}, { config: { pwProjects: "desktop,mobile,csp" } }), ["desktop", "mobile", "csp"]);
});

test("an empty list is an error", () => {
  assert.throws(() => projectList({}, {}), /no Playwright projects/);
});

test("flags are one --project per name", () => {
  assert.equal(flags(["desktop", "csp"]), "--project=desktop --project=csp");
});

test("PW_PROJECTS is ignored in GitHub Actions: code a PR runs cannot narrow the run through the environment", () => {
  const pkg = { config: { pwProjects: "desktop,mobile,csp" } };
  assert.deepEqual(projectList({ PW_PROJECTS: "desktop", GITHUB_ACTIONS: "true" }, pkg), ["desktop", "mobile", "csp"]);
  assert.deepEqual(projectList({ PW_PROJECTS: "desktop" }, pkg), ["desktop"]);
});

const { spawnSync } = require("node:child_process");
const path = require("node:path");

const BOTH = { config: { pwProjects: "desktop,mobile,csp", pwRealProjects: "contract,real" } };

test("a named list reads its config key, and no name is the mocked list", () => {
  assert.deepEqual(projectList({}, BOTH, "real"), ["contract", "real"]);
  assert.deepEqual(projectList({}, BOTH, "mocked"), ["desktop", "mobile", "csp"]);
  assert.deepEqual(projectList({}, BOTH), ["desktop", "mobile", "csp"]);
});

test("an unknown list name is an error, never an empty or default list", () => {
  for (const name of ["visual", "", "__proto__", "toString"]) {
    assert.throws(() => projectList({}, BOTH, name), /unknown Playwright project list/, JSON.stringify(name));
  }
});

test("a named list that package.json lacks is an error", () => {
  assert.throws(() => projectList({}, { config: { pwProjects: "a" } }, "real"), /no Playwright projects/);
});

test("PW_PROJECTS overrides only the mocked list, and only outside Actions", () => {
  assert.deepEqual(projectList({ PW_PROJECTS: "desktop" }, BOTH, "real"), ["contract", "real"]);
  assert.deepEqual(projectList({ PW_PROJECTS: "desktop", GITHUB_ACTIONS: "true" }, BOTH, "real"), ["contract", "real"]);
});

test("the CLI takes the list name after flags|csv and keeps the mocked list without one", () => {
  const run = (...args) => spawnSync("node", [path.join(__dirname, "pw-projects.js"), ...args], { encoding: "utf8", env: { PATH: process.env.PATH } });
  assert.equal(run("csv", "real").stdout.trim(), "contract,real,forms");
  assert.equal(run("flags", "real").stdout.trim(), "--project=contract --project=real --project=forms");
  assert.equal(run("csv").stdout.trim(), "desktop,mobile,csp");
  assert.equal(run("csv", "nope").status, 2);
  assert.equal(run("csv", "real", "extra").status, 2);
});
