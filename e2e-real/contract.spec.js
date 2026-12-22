// The fixture contract (3.0-5): the recorded answers the mocked tests are built on (e2e/fixtures/real/, 3.0-4b) still
// have the status and shape of what the pinned, seeded backend answers. No browser; only read-only requests.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { test, expect } = require("@playwright/test");
const { manifest, ROLE_ACCOUNT, API } = require("./support/accounts");
const { apiToken } = require("./support/login");
const { compareRole } = require("./support/contract");
const { replay } = require("../scripts/fixtures/record");
const { isReadOnly } = require("../scripts/fixtures/classify");

const ROOT = path.join(__dirname, "..");
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
const RERECORD = "re-record the fixtures (TESTING.md, Fixtures); a mismatch is not flaky (K-46)";

// The committed pin: a CI run with another backend (the core_ref input) overwrites the file, not HEAD.
function committedPin() {
  try {
    return execFileSync("git", ["-C", ROOT, "show", "HEAD:ops/ci/core-ref"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch (error) {
    return fs.readFileSync(path.join(ROOT, "ops/ci/core-ref"), "utf8").trim();
  }
}

// In order, and nothing after a failure: without the right backend and seed the comparisons would mean nothing.
test.describe.configure({ mode: "serial" });

test("fixtures come from the pinned backend and this seed", async () => {
  const live = fs.readFileSync(path.join(ROOT, "ops/preview/.state/core-sha"), "utf8").trim();
  test.info().annotations.push({ type: "live backend", description: live.slice(0, 7) });
  // The file, not HEAD: a core_ref dispatch writes the backend it asked for there, and that one must be running.
  expect(live, "the running backend is not ops/ci/core-ref: scripts/preview.sh up --reset --ci-env").toBe(
    fs.readFileSync(path.join(ROOT, "ops/ci/core-ref"), "utf8").trim()
  );
  expect(readJson("e2e/fixtures/real/meta.json").coreRef, `meta.json is not from the pinned backend: ${RERECORD}`).toBe(committedPin());
  expect(manifest(), `the seed manifest differs from the recorded one: ${RERECORD}`).toEqual(readJson("e2e/fixtures/real/manifest.json"));
});

for (const [role, key] of Object.entries(ROLE_ACCOUNT)) {
  test(`role ${role} fixtures match the live response shapes`, async () => {
    const file = `e2e/fixtures/real/role-${role}.json`;
    const access = await apiToken(key);
    // The recorder's own replay: redirects are followed by hand, to the same origin and only to another read.
    const send = async (entry) => {
      const response = await replay({ api: API, entry, access, fetchFn: fetch, isAllowed: (method, target) => isReadOnly(method, target) });
      const type = String(response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      return { status: response.status, type, text: await response.text() };
    };
    const { compared, diffs } = await compareRole({
      role,
      api: API,
      fixture: fs.existsSync(path.join(ROOT, file)) ? readJson(file) : null,
      requests: readJson("e2e/fixtures/requests.json"),
      send,
    });
    expect(diffs, `recorded -> live: ${RERECORD}`).toEqual([]);
    expect(compared).toBeGreaterThan(0);
  });
}
