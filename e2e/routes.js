// The views of the logged-in app: one entry per screen state that is screenshotted, checked with axe and recorded in
// the fixtures. Ids are permanent (screenshot names and fixture requests key on them). Playwright never loads this
// file as a test: only `*.spec.js` files are tests (P-31). Its Node tests: e2e/support/routes.test.js.
//
// Entry: { id, path, roles?, widths?, tab?, steps?, ready?, dense?, visual? }
//   path    root-relative app route; `{a.b}` is a dot path into the seed manifest, `{self}` the role's own user id
//   roles   who opens it (default SHOT_ROLES; ROLE6_SHOT_ROLES for the views only role 6 may open)
//   widths  1440 and 390 by default
//   tab     shorthand for a first step that clicks that tab
//   steps   interaction states (open menu, dialog, popover, snackbar, panel): see Step
//   ready   what to wait for before the screenshot: { role?, name?, text? }
//   dense   true when the large-text checks of 3.0-6 run on it
//   visual  { maxDiffPixels?, mask?, reason } for a screenshot that needs a tolerance
// Step = { click: { role, name } } | { fill: { label, value } } | { press: string } | { waitFor: { role?, name?, text? } }
"use strict";
const { ROLE_ACCOUNTS, SHOT_ROLES, ROLE6_SHOT_ROLES } = require("./support/roles");

const ROUTES = [
  { id: "profile-self", path: "/profile/{self}" },
  { id: "profile-other", path: "/profile/{users.reviewer}" },
  { id: "edit-profile", path: "/edit-profile" },
  { id: "change-password", path: "/Change-Password" },
  { id: "progress-self", path: "/progress/{self}" },
  { id: "progress-other", path: "/progress/{users.reviewer}" },
  { id: "projects", path: "/projects", dense: true },
  { id: "project-details", path: "/projects/{projects.qa-published}", dense: true },
  { id: "project-settings", path: "/projects/{projects.qa-published}/projectsetting" },
  { id: "create-annotation-project", path: "/create-annotation-project/{workspaces.kok-text}" },
  { id: "create-collection-project", path: "/create-collection-project/{workspaces.kok-text}" },
  { id: "analytics", path: "/analytics", dense: true },
  { id: "workspaces", path: "/workspaces" },
  { id: "workspace-details", path: "/workspaces/{workspaces.kok-text}", dense: true },
  { id: "workspace-settings", path: "/workspaces/{workspaces.kok-text}/workspacesetting" },
  { id: "my-organization", path: "/my-organization/{org.main}", dense: true },
  { id: "admin", path: "/admin", dense: true },
  { id: "datasets", path: "/datasets", dense: true },
  { id: "dataset-details", path: "/datasets/{datasets.kok-qa}", dense: true },
  { id: "dataset-settings", path: "/datasets/{datasets.kok-qa}/datasetsetting" },
  { id: "create-dataset-instance", path: "/create-Dataset-Instance-Button" },
  { id: "datasets-automate", path: "/datasets/automate", roles: ROLE6_SHOT_ROLES },
  { id: "create-dataset-and-project", path: "/datasets/create-dataset-and-project", roles: ROLE6_SHOT_ROLES },
  { id: "transliteration", path: "/transliteration/" },
  // An address no route matches (3a-3.2, D3): the 404 page inside the shell. No placeholder, so any role opens it.
  { id: "not-found", path: "/no-such-page" },
];

const STEP_ACTIONS = ["click", "fill", "press", "waitFor"];

function rolesOf(route) {
  return route.roles || SHOT_ROLES;
}

function widthsOf(route) {
  return route.widths || [1440, 390];
}

function assertStep(route, step, index) {
  const keys = step && typeof step === "object" ? Object.keys(step) : [];
  const where = `route ${route.id}: step ${index}`;
  if (keys.length !== 1 || !STEP_ACTIONS.includes(keys[0])) {
    throw new Error(`${where} must have exactly one of ${STEP_ACTIONS.join(", ")}`);
  }
  const action = step[keys[0]];
  if (keys[0] === "click" && !(action && action.role && action.name)) throw new Error(`${where}: click needs role and name`);
  if (keys[0] === "fill" && !(action && action.label && typeof action.value === "string")) {
    throw new Error(`${where}: fill needs label and value`);
  }
  if (keys[0] === "press" && typeof action !== "string") throw new Error(`${where}: press needs a key name`);
  if (keys[0] === "waitFor" && !(action && (action.role || action.text))) {
    throw new Error(`${where}: waitFor needs a role or a text`);
  }
}

// `tab: "X"` becomes a first click on that tab, then the route's own steps.
function stepsOf(route) {
  const steps = [];
  if (route.tab) steps.push({ click: { role: "tab", name: route.tab } });
  steps.push(...(route.steps || []));
  steps.forEach((step, index) => assertStep(route, step, index));
  return steps;
}

function lookup(manifest, dotPath) {
  let node = manifest;
  for (const part of dotPath.split(".")) {
    if (node === null || typeof node !== "object" || !Object.prototype.hasOwnProperty.call(node, part)) return undefined;
    node = node[part];
  }
  return typeof node === "number" || typeof node === "string" ? node : undefined;
}

// The path with its placeholders filled from the seed manifest, for one role.
function resolvePath(route, manifest, role) {
  return route.path.replace(/\{([^{}]+)\}/g, (placeholder, name) => {
    const value = name === "self" ? lookup(manifest, `users.${ROLE_ACCOUNTS[role]}`) : lookup(manifest, name);
    if (value === undefined) throw new Error(`route ${route.id}: unknown placeholder ${placeholder}`);
    return encodeURIComponent(String(value));
  });
}

// Performs the route's steps on a Playwright page. Callers wait for the page to settle before and after.
async function runSteps(page, route) {
  for (const step of stepsOf(route)) {
    if (step.click) {
      await page.getByRole(step.click.role, { name: step.click.name }).first().click();
    } else if (step.fill) {
      await page.getByLabel(step.fill.label).fill(step.fill.value);
    } else if (step.press) {
      await page.keyboard.press(step.press);
    } else {
      const { role, name, text } = step.waitFor;
      const locator = role ? page.getByRole(role, name ? { name } : undefined) : page.getByText(text);
      await locator.first().waitFor();
    }
  }
}

module.exports = { ROUTES, rolesOf, widthsOf, stepsOf, resolvePath, runSteps };
