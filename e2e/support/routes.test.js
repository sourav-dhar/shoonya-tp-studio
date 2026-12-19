// Tests of e2e/routes.js: the views, their roles, widths and interaction steps. No browser: steps run on a fake page.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ROUTES, rolesOf, widthsOf, stepsOf, resolvePath, runSteps } = require("../routes");
const { SHOT_ROLES, ROLE6_SHOT_ROLES } = require("./roles");

const ROOT = path.join(__dirname, "..", "..");
const MANIFEST_FILES = [
  path.join(ROOT, "e2e", "fixtures", "real", "manifest.json"),
  path.join(ROOT, "ops", "preview", ".state", "manifest.json"),
];
const manifestFile = MANIFEST_FILES.find((file) => fs.existsSync(file));

// Ids and paths of the card's table (permanent: screenshot names and fixtures key on them).
const BASE_VIEWS = {
  "profile-self": "/profile/{self}",
  "profile-other": "/profile/{users.reviewer}",
  "edit-profile": "/edit-profile",
  "change-password": "/Change-Password",
  "progress-self": "/progress/{self}",
  "progress-other": "/progress/{users.reviewer}",
  projects: "/projects",
  "project-details": "/projects/{projects.qa-published}",
  "project-settings": "/projects/{projects.qa-published}/projectsetting",
  "create-annotation-project": "/create-annotation-project/{workspaces.kok-text}",
  "create-collection-project": "/create-collection-project/{workspaces.kok-text}",
  analytics: "/analytics",
  workspaces: "/workspaces",
  "workspace-details": "/workspaces/{workspaces.kok-text}",
  "workspace-settings": "/workspaces/{workspaces.kok-text}/workspacesetting",
  "my-organization": "/my-organization/{org.main}",
  admin: "/admin",
  datasets: "/datasets",
  "dataset-details": "/datasets/{datasets.kok-qa}",
  "dataset-settings": "/datasets/{datasets.kok-qa}/datasetsetting",
  "create-dataset-instance": "/create-Dataset-Instance-Button",
  "datasets-automate": "/datasets/automate",
  "create-dataset-and-project": "/datasets/create-dataset-and-project",
  transliteration: "/transliteration/",
  "not-found": "/no-such-page", // 3a-3.2 (D3)
};

const FAKE_MANIFEST = {
  users: { owner: 41, annotator: 44, reviewer: 45 },
  projects: { "qa-published": 3 },
  workspaces: { "kok-text": 7 },
  org: { main: 1 },
  datasets: { "kok-qa": 9 },
};

test("ids are unique", () => {
  const ids = ROUTES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("there are 25 base views with the card's ids and paths (24 and the 404 page of 3a-3.2)", () => {
  assert.equal(ROUTES.length, 25);
  assert.deepEqual(Object.fromEntries(ROUTES.map((r) => [r.id, r.path])), BASE_VIEWS);
});

test("every placeholder resolves against e2e/fixtures/real/manifest.json (or the local preview manifest)", { skip: manifestFile ? false : "no seed manifest yet (3.0-4b1 records it)" }, () => {
  const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
  for (const route of ROUTES) {
    for (const role of rolesOf(route)) {
      const resolved = resolvePath(route, manifest, role);
      assert.doesNotMatch(resolved, /[{}]|undefined/, route.id);
    }
  }
});

// The manifest comes from the seed (scripts/seed): a placeholder that names a key the seed does not produce would open
// `/projects/undefined`. This reads the seed's own definitions, so it needs neither Docker nor a recorded manifest.
test("every placeholder names a key the seed's definitions produce", () => {
  const read = (...parts) => fs.readFileSync(path.join(ROOT, "scripts", "seed", ...parts), "utf8");
  const accounts = Object.keys(JSON.parse(read("accounts.json")).accounts);
  const seedRows = read("seed_rows.py");
  const workRows = read("work_rows.py");
  const seedPreview = read("seed_preview.py");
  const has = (text, key) => text.includes(`"${key}"`);
  const producers = {
    users: (key) => accounts.includes(key),
    workspaces: (key) => new RegExp(`"key": "${key}"`).test(seedRows),
    datasets: (key) => new RegExp(`"key": "${key}"`).test(seedRows),
    projects: (key) => new RegExp(`_project\\("${key}"`).test(workRows),
    org: (key) => has(seedRows, key) && has(seedPreview, key), // the organisation keys are string literals
  };
  const seen = new Set();
  for (const route of ROUTES) {
    for (const [, name] of route.path.matchAll(/\{([^{}]+)\}/g)) {
      if (name === "self") continue;
      const [section, key, ...rest] = name.split(".");
      assert.equal(rest.length, 0, `${route.id}: {${name}} is not section.key`);
      assert.ok(producers[section], `${route.id}: {${name}} names a section the seed does not write`);
      assert.ok(producers[section](key), `${route.id}: {${name}} is not produced by the seed`);
      seen.add(name);
    }
  }
  assert.deepEqual([...seen].sort(), [
    "datasets.kok-qa",
    "org.main",
    "projects.qa-published",
    "users.reviewer",
    "workspaces.kok-text",
  ]);
});

test("every placeholder of a path names a key of the card's manifest sketch", () => {
  // Guards the table above without a manifest: each placeholder resolves against FAKE_MANIFEST for every role.
  for (const route of ROUTES) {
    for (const role of rolesOf(route)) {
      assert.doesNotThrow(() => resolvePath(route, { ...FAKE_MANIFEST, users: { ...FAKE_MANIFEST.users, admin: 42 } }, role), route.id);
    }
  }
});

test("{self} resolves to the role's own id", () => {
  const route = ROUTES.find((r) => r.id === "profile-self");
  assert.equal(resolvePath(route, FAKE_MANIFEST, 5), "/profile/41");
  assert.equal(resolvePath(route, FAKE_MANIFEST, 1), "/profile/44");
});

test("a manifest dot path resolves", () => {
  const route = ROUTES.find((r) => r.id === "project-settings");
  assert.equal(resolvePath(route, FAKE_MANIFEST, 5), "/projects/3/projectsetting");
  const other = ROUTES.find((r) => r.id === "progress-other");
  assert.equal(resolvePath(other, FAKE_MANIFEST, 1), "/progress/45");
});

test("resolvePath throws on an unknown placeholder", () => {
  const route = { id: "x-view", path: "/projects/{projects.missing}" };
  assert.throws(() => resolvePath(route, FAKE_MANIFEST, 5), /^Error: route x-view: unknown placeholder \{projects\.missing\}$/);
  assert.throws(() => resolvePath({ id: "y", path: "/a/{nothing.here.at.all}" }, FAKE_MANIFEST, 5), /unknown placeholder \{nothing\.here\.at\.all\}/);
  // a placeholder that names an object, not an id, is also unknown
  assert.throws(() => resolvePath({ id: "z", path: "/a/{projects}" }, FAKE_MANIFEST, 5), /unknown placeholder \{projects\}/);
  // {self} needs the role's account in the manifest
  assert.throws(() => resolvePath(ROUTES.find((r) => r.id === "profile-self"), FAKE_MANIFEST, 6), /unknown placeholder \{self\}/);
});

test("a manifest value is encoded for the path", () => {
  const route = { id: "enc", path: "/x/{a.b}" };
  assert.equal(resolvePath(route, { a: { b: "one two/three" } }, 5), "/x/one%20two%2Fthree");
  assert.equal(resolvePath(route, { a: { b: 7 } }, 5), "/x/7");
});

test("a path without placeholders is returned as it is", () => {
  assert.equal(resolvePath(ROUTES.find((r) => r.id === "projects"), {}, 5), "/projects");
});

test("the D15 default roles", () => {
  assert.deepEqual(SHOT_ROLES, [5, 1]);
  assert.deepEqual(rolesOf(ROUTES.find((r) => r.id === "projects")), [5, 1]);
  for (const id of ["datasets-automate", "create-dataset-and-project"]) {
    assert.deepEqual(rolesOf(ROUTES.find((r) => r.id === id)), ROLE6_SHOT_ROLES, id);
  }
  assert.deepEqual(
    ROUTES.filter((r) => r.roles).map((r) => r.id).sort(),
    ["create-dataset-and-project", "datasets-automate"]
  );
});

test("the eight dense views", () => {
  assert.deepEqual(
    ROUTES.filter((r) => r.dense).map((r) => r.id).sort(),
    ["admin", "analytics", "dataset-details", "datasets", "my-organization", "project-details", "projects", "workspace-details"]
  );
});

test("widths only take 1440 and 390", () => {
  for (const route of ROUTES) {
    for (const width of widthsOf(route)) assert.ok([1440, 390].includes(width), `${route.id}: ${width}`);
  }
  assert.deepEqual(widthsOf({ id: "a", path: "/" }), [1440, 390]);
  assert.deepEqual(widthsOf({ id: "a", path: "/", widths: [390] }), [390]);
});

test("tab expands to one click step", () => {
  assert.deepEqual(stepsOf({ id: "a", path: "/", tab: "Members" }), [{ click: { role: "tab", name: "Members" } }]);
  assert.deepEqual(stepsOf({ id: "a", path: "/" }), []);
});

test("tab runs before steps when both are set", () => {
  const steps = stepsOf({ id: "a", path: "/", tab: "Members", steps: [{ press: "Escape" }] });
  assert.deepEqual(steps, [{ click: { role: "tab", name: "Members" } }, { press: "Escape" }]);
});

test("every step has exactly one action", () => {
  for (const route of ROUTES) {
    for (const step of stepsOf(route)) assert.equal(Object.keys(step).length, 1, route.id);
  }
  for (const bad of [{}, { click: { role: "button", name: "x" }, press: "A" }, { hover: "x" }]) {
    assert.throws(() => stepsOf({ id: "bad", path: "/", steps: [bad] }), /route bad: step 0/);
  }
});

test("runSteps performs each kind in order", async () => {
  const log = [];
  const locator = (what) => ({
    first: () => ({
      click: async () => log.push(`${what}.first().click()`),
      waitFor: async () => log.push(`${what}.first().waitFor()`),
    }),
  });
  const page = {
    getByRole: (role, options) => locator(`getByRole("${role}",${JSON.stringify(options)})`),
    getByLabel: (label) => ({ fill: async (value) => log.push(`getByLabel("${label}").fill("${value}")`) }),
    getByText: (text) => locator(`getByText("${text}")`),
    keyboard: { press: async (key) => log.push(`keyboard.press("${key}")`) },
  };
  await runSteps(page, {
    id: "all-kinds",
    path: "/",
    tab: "Members",
    steps: [
      { fill: { label: "Search", value: "x" } },
      { press: "Escape" },
      { waitFor: { text: "Done" } },
      { waitFor: { role: "dialog", name: "Edit" } },
      { click: { role: "button", name: "Save" } },
    ],
  });
  assert.deepEqual(log, [
    'getByRole("tab",{"name":"Members"}).first().click()',
    'getByLabel("Search").fill("x")',
    'keyboard.press("Escape")',
    'getByText("Done").first().waitFor()',
    'getByRole("dialog",{"name":"Edit"}).first().waitFor()',
    'getByRole("button",{"name":"Save"}).first().click()',
  ]);
});

test("a waitFor needs a role or a text", async () => {
  assert.throws(() => stepsOf({ id: "w", path: "/", steps: [{ waitFor: {} }] }), /route w: step 0/);
});

test("every path is a route of the app", () => {
  const source = fs.readFileSync(path.join(ROOT, "src", "web.route.js"), "utf8");
  const declared = [...source.matchAll(/path="([^"]+)"/g)].map((m) => m[1].replace(/^\//, ""));
  for (const route of ROUTES) {
    if (route.id === "not-found") {
      // The 404 view is an address no route matches: the app must have its catch-all route (3a-3.2).
      assert.ok(declared.includes("*"), "src/web.route.js has no path=\"*\" route for the not-found view");
      continue;
    }
    const wanted = route.path
      .replace(/^\//, "")
      .split("/")
      .map((segment) => (segment.startsWith("{") ? ":param" : segment))
      .join("/");
    const matches = declared.some(
      (pattern) => pattern.split("/").map((segment) => (segment.startsWith(":") ? ":param" : segment)).join("/") === wanted
    );
    assert.ok(matches, `${route.id}: ${route.path} is not a path in src/web.route.js`);
  }
});
