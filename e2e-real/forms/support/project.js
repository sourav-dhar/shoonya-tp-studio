// The project's own screens: create with custom questions, members, publish, pulls and the task list.
"use strict";
const { expect } = require("@playwright/test");
const { choose, buildForm } = require("./owner");

const after = (label) => `xpath=//*[normalize-space(text())="${label}"]/following::*[@role="button"][1]`;

/** Creates a custom project from the create page. `stage` is the label of the page's own list. Returns the id. */
async function createProject(page, { workspaceId, datasetId, title, form, stage, annotators, beforeCreate }) {
  await page.goto(`/#/create-annotation-project/${workspaceId}?dataset=${datasetId}`);
  await page.getByRole("heading", { name: "Custom questions" }).waitFor({ timeout: 60000 });
  await page.getByRole("textbox").nth(0).fill(title);
  await page.getByRole("textbox").nth(1).fill("Release gate test project");
  await buildForm(page, form);
  await page.getByRole("button", { name: "Confirm Selections" }).click();
  await choose(page, page.locator(after("Select Sampling Type:")), "Full");
  if (stage) await choose(page, page.locator(after("Project Stage:")), stage);
  if (annotators) await page.locator('xpath=//*[normalize-space(text())="Annotators Per Task:"]/following::input[1]').fill(String(annotators));
  if (beforeCreate) await beforeCreate();
  // the app opens the new project and then reloads the page: wait for the reload, or it undoes the next clicks
  const reloaded = page.waitForEvent("load", { timeout: 30000 });
  await page.getByRole("button", { name: "Create Project" }).click();
  await reloaded;
  await page.waitForURL(/#\/projects\/\d+$/);
  return Number(/(\d+)$/.exec(page.url())[1]);
}

/** The project page, once its details are in: the tabs are drawn then. */
async function openProject(page, projectId, type = "CustomAnnotation") {
  await page.goto(`/#/projects/${projectId}`);
  await expect(page.getByRole("paragraph").filter({ hasText: new RegExp(`^${type}$`) })).toBeVisible({ timeout: 30000 });
}

/** Adds one person on the Annotators, Reviewers or Super Checkers tab. */
async function addMember(page, projectId, tab, username, type) {
  await openProject(page, projectId, type);
  await page.getByRole("tab", { name: tab, exact: true }).click();
  await page.getByRole("button", { name: /^Add .*to Project$/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox").fill(username);
  await page.getByRole("option", { name: username, exact: true }).click();
  const added = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes(`/projects/${projectId}/add_project_`));
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  expect((await added).status()).toBeLessThan(300);
  await expect(dialog).toHaveCount(0);
}

async function openSettings(page, projectId) {
  await page.goto(`/#/projects/${projectId}/projectsetting`);
  await page.getByRole("tab", { name: "Advanced" }).click();
}

async function publish(page, projectId) {
  await openSettings(page, projectId);
  const published = page.waitForResponse((r) => r.url().includes(`/projects/${projectId}/project_publish`));
  await page.getByRole("button", { name: "Publish Project" }).click();
  expect((await published).status()).toBe(200);
}

/** Gets the list's own pull buttons ready. The returned function presses "Pull New Batch" and gives the answer. */
async function readyToPull(page, projectId, tab, type) {
  await openProject(page, projectId, type);
  if (tab) await page.getByRole("tab", { name: tab, exact: true }).click();
  const panel = page.locator('[role="tabpanel"]:visible').first();
  // the Pull Size goes back to half of the project's batch whenever the project's details arrive (a finding,
  // K-core-pin-1): choose until the choice stays, and check below what was really asked for
  const size = panel.getByRole("button", { name: /^Pull Size/ });
  await expect(async () => {
    await choose(page, size, "15");
    await page.waitForTimeout(1000);
    await expect(size).toHaveText("15", { timeout: 1000 });
  }).toPass({ timeout: 30000 });
  return async () => {
    const pulled = page.waitForResponse((r) => r.request().method() === "POST" && /\/projects\/\d+\/assign_new/.test(r.url()));
    await panel.getByRole("button", { name: "Pull New Batch" }).click();
    const response = await pulled;
    expect(response.request().postDataJSON().num_tasks, "the Pull Size that was chosen").toBe(15);
    return response;
  };
}

/** Pulls up to 15 tasks with the list's own buttons, from the tab of the person's work. */
async function pull(page, projectId, tab, type) {
  const press = await readyToPull(page, projectId, tab, type);
  expect((await press()).status()).toBe(200);
}

module.exports = { createProject, addMember, openSettings, publish, pull, readyToPull };
