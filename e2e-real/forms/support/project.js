// The project's own screens: create with custom questions, members, publish, pulls and the task list.
"use strict";
const { expect } = require("@playwright/test");
const { choose, buildForm } = require("./owner");

const after = (label) => `xpath=//*[normalize-space(text())="${label}"]/following::*[@role="button"][1]`;

/** Creates a custom project from the create page. `stage` is the label of the page's own list. Returns the id. */
async function createProject(page, { workspaceId, datasetId, title, form, stage, annotators, beforeCreate }) {
  await page.goto(`/#/create-annotation-project/${workspaceId}?dataset=${datasetId}`);
  await page.getByRole("heading", { name: "Custom questions" }).waitFor({ timeout: 30000 });
  await page.getByRole("textbox").nth(0).fill(title);
  await page.getByRole("textbox").nth(1).fill("Release gate test project");
  await buildForm(page, form);
  await page.getByRole("button", { name: "Confirm Selections" }).click();
  await choose(page, page.locator(after("Select Sampling Type:")), "Full");
  if (stage) await choose(page, page.locator(after("Project Stage:")), stage);
  if (annotators) await choose(page, page.locator(after("Annotators Per Task:")), String(annotators));
  if (beforeCreate) await beforeCreate();
  await page.getByRole("button", { name: "Create Project" }).click();
  await page.waitForURL(/#\/projects\/\d+$/, { timeout: 30000 });
  return Number(/(\d+)$/.exec(page.url())[1]);
}

/** Adds one person on the Annotators, Reviewers or Super Checkers tab. */
async function addMember(page, projectId, tab, username) {
  await page.goto(`/#/projects/${projectId}`);
  await page.getByRole("tab", { name: tab, exact: true }).click();
  await page.getByRole("button", { name: new RegExp(`^Add ${tab.trim()} to Project`, "i") }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox").fill(username);
  await page.getByRole("option", { name: username, exact: true }).click();
  await page.keyboard.press("Escape");
  const added = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes(`/projects/${projectId}/add_project_`));
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  expect((await added).status()).toBeLessThan(300);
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

/** Pulls up to 15 tasks with the list's own buttons. */
async function pull(page, projectId) {
  await page.goto(`/#/projects/${projectId}`);
  await choose(page, page.getByRole("button", { name: /^Pull Size/ }), "15");
  const pulled = page.waitForResponse((r) => /\/assign_new(_review|_and_reviewed)?_tasks\/|assign_new_tasks|assign_new_review_tasks|super_check/.test(r.url()) && r.request().method() === "POST");
  await page.getByRole("button", { name: "Pull New Batch" }).click();
  expect((await pulled).status()).toBe(200);
}

module.exports = { createProject, addMember, openSettings, publish, pull };
