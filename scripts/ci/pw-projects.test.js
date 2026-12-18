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
