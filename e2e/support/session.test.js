// Tests of e2e/support/{clock,roles,session}.js with a fake page (no browser).
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { FIXED_NOW, RECORDER_LIMIT, fixClock } = require("./clock");
const { ROLE_ACCOUNTS, accountFor } = require("./roles");
const { signInAs } = require("./session");

function fakePage() {
  const calls = [];
  return {
    calls,
    clock: { setFixedTime: async (date) => calls.push(["setFixedTime", date]) },
    addInitScript: async (fn, arg) => calls.push(["addInitScript", fn, arg]),
    goto: async (url) => calls.push(["goto", url]),
  };
}

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    snapshot: () => Object.fromEntries(map),
  };
}

test("fixClock sets FIXED_NOW", async () => {
  assert.equal(FIXED_NOW, "2026-12-15T10:00:00+05:30");
  const page = fakePage();
  await fixClock(page);
  assert.equal(page.calls.length, 1);
  assert.equal(page.calls[0][0], "setFixedTime");
  assert.ok(page.calls[0][1] instanceof Date);
  assert.equal(page.calls[0][1].toISOString(), "2026-12-15T04:30:00.000Z");
});

test("the recorder's sanitiser limit is FIXED_NOW plus one day", () => {
  const limit = new Date(Date.parse(FIXED_NOW) + 24 * 60 * 60 * 1000).toISOString().replace(".000Z", "Z");
  assert.equal(RECORDER_LIMIT, limit);
  assert.equal(RECORDER_LIMIT, "2026-12-16T04:30:00Z");
});

test("accountFor maps the six roles", () => {
  assert.deepEqual(ROLE_ACCOUNTS, { 1: "annotator", 2: "reviewer", 3: "superchecker", 4: "manager", 5: "owner", 6: "admin" });
  assert.deepEqual(accountFor(5), { key: "owner", email: "owner@preview.shoonya.invalid" });
  assert.deepEqual(accountFor(6), { key: "admin", email: "admin@preview.shoonya.invalid" });
  for (const role of [1, 2, 3, 4]) {
    const { key, email } = accountFor(role);
    assert.equal(key, ROLE_ACCOUNTS[role]);
    assert.match(email, /^[a-z_]+@preview\.shoonya\.invalid$/);
  }
  assert.throws(() => accountFor(7), /unknown role 7/);
  assert.throws(() => accountFor(undefined), /unknown role undefined/);
});

test("signInAs plants once and opens the route", async () => {
  const page = fakePage();
  await signInAs(page, 1);
  assert.equal(page.calls.length, 2);
  const [init, goto] = page.calls;
  assert.equal(init[0], "addInitScript");
  assert.deepEqual(init[2], { email: accountFor(1).email });
  assert.deepEqual(goto, ["goto", "/#/projects"]);

  // run the init function twice against fake storage, as a reload would
  const saved = { local: global.localStorage, session: global.sessionStorage };
  const local = fakeStorage();
  const session = fakeStorage();
  global.localStorage = local;
  global.sessionStorage = session;
  try {
    init[1](init[2]);
    assert.deepEqual(local.snapshot(), {
      shoonya_access_token: "e2e-access",
      shoonya_refresh_token: "e2e-refresh",
      email_id: accountFor(1).email,
    });
    // the app clears the tokens (an expired session); a reload must not plant them again
    local.removeItem("shoonya_access_token");
    local.removeItem("shoonya_refresh_token");
    local.removeItem("email_id");
    init[1](init[2]);
    assert.deepEqual(local.snapshot(), {});
  } finally {
    global.localStorage = saved.local;
    global.sessionStorage = saved.session;
  }
});

test("signInAs opens the route it is given", async () => {
  const page = fakePage();
  await signInAs(page, 5, { route: "/datasets/automate" });
  assert.deepEqual(page.calls[1], ["goto", "/#/datasets/automate"]);
  assert.deepEqual(page.calls[0][2], { email: "owner@preview.shoonya.invalid" });
});

test("signInAs refuses a route without a leading slash and an unknown role, before touching the page", async () => {
  const page = fakePage();
  await assert.rejects(() => signInAs(page, 1, { route: "projects" }), /route must start with/);
  await assert.rejects(() => signInAs(page, 9), /unknown role 9/);
  assert.deepEqual(page.calls, []);
});

test("the init script is self-contained, so Playwright can serialise it", async () => {
  const page = fakePage();
  await signInAs(page, 2);
  const source = page.calls[0][1].toString();
  // a function sent to the browser may not use module variables: only its argument and the page's own globals
  assert.doesNotMatch(source, /require\(|accountFor|ROLE_ACCOUNTS|module\./);
});
