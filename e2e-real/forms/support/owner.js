// What the owner does in the screens: a document dataset, a CSV upload, the form builder and the create page.
"use strict";
const { expect } = require("@playwright/test");

// A list of MUI's: the button shows its value, the choices are options in a popover that closes on the pick.
async function choose(page, control, option) {
  await control.click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
}

async function createDataset(page, name, organisationId) {
  await page.goto("/#/create-Dataset-Instance-Button");
  const boxes = page.getByRole("textbox");
  await boxes.first().fill(name);
  // The page's controls have no accessible names (a finding); the type is the one button before the organisation.
  await page.locator('xpath=//*[normalize-space(text())="Dataset_Type *:"]/following::*[@role="button"][1]').click();
  await page.getByRole("option", { name: "DocumentRecord", exact: true }).click();
  await boxes.nth(3).fill(String(organisationId));
  await page.getByRole("button", { name: "Confirm" }).click();
  await page.waitForURL(/#\/datasets\/\d+$/);
  return Number(/(\d+)$/.exec(page.url())[1]);
}

async function uploadCsv(page, datasetId, file) {
  await page.goto(`/#/datasets/${datasetId}`);
  await page.getByRole("button", { name: "Show Project Settings" }).click();
  await page.getByRole("tab", { name: "Advanced" }).click();
  await page.getByRole("button", { name: "Upload Data" }).click();
  const modal = page.locator(".MuiModal-root").last();
  await modal.locator("input[type=file]").setInputFiles(file);
  await modal.locator(".MuiSelect-select").click();
  await page.getByRole("option", { name: "csv", exact: true }).click();
  const uploaded = page.waitForResponse((r) => r.url().includes(`/data/instances/${datasetId}/upload/`));
  await modal.getByRole("button", { name: "Upload", exact: true }).click();
  expect((await uploaded).status()).toBe(201);
}

const group = (page, name) => page.getByRole("group", { name, exact: true });

// One field of the record, from a column of the dataset.
async function addField(page, number, { column, title, shownAs, marking }) {
  await page.getByRole("button", { name: /^Add a dataset column/ }).click();
  await page.getByRole("option", { name: new RegExp(`^${column} \\(`) }).click();
  const field = group(page, `Field ${number}`);
  if (title) await field.getByRole("textbox", { name: "Title" }).fill(title);
  if (shownAs) await choose(page, field.getByRole("button", { name: /^Shown as/ }), shownAs);
  if (marking) await choose(page, field.getByRole("button", { name: /^Marking selects/ }), marking);
}

// One question, as the builder's controls make it.
async function addQuestion(page, number, question) {
  await page.getByRole("button", { name: "Add question" }).click();
  const box = group(page, `Question ${number}`);
  await box.getByRole("textbox", { name: "Question", exact: true }).fill(question.title);
  if (question.type) await choose(page, box.getByRole("button", { name: /^Answer type/ }), question.type);
  await box.getByRole("textbox", { name: "Name" }).fill(question.name);
  if (question.help) await box.getByRole("textbox", { name: "Help text (optional)" }).first().fill(question.help);
  if (question.required !== undefined) await box.getByRole("checkbox", { name: "Required" }).setChecked(question.required);
  const noun = question.type === "Marking words" ? "Label" : "Option";
  for (const [index, option] of (question.options || []).entries()) {
    const row = box.getByRole("group", { name: `${noun} ${index + 1}`, exact: true });
    if (!(await row.count())) await box.getByRole("button", { name: `Add ${noun.toLowerCase()}` }).click();
    await row.getByRole("textbox", { name: "Label" }).fill(option.label);
    await row.getByRole("textbox", { name: /^Code/ }).fill(option.code);
    if (option.key) await choose(page, row.getByRole("button", { name: /^Key/ }), option.key);
  }
  if (question.most) await box.getByRole("textbox", { name: "Most answers" }).fill(String(question.most));
  if (question.characters) await box.getByRole("textbox", { name: "Most characters" }).fill(String(question.characters));
  if (question.when) {
    await box.getByRole("button", { name: "Add a condition" }).click();
    await choose(page, box.getByRole("button", { name: /^Earlier question/ }), question.when.question);
    for (const answer of question.when.anyOf) await box.getByRole("checkbox", { name: answer, exact: true }).check();
  }
}

async function buildForm(page, form) {
  await page.getByRole("textbox", { name: "Form title" }).fill(form.title);
  if (form.instructions) await page.getByRole("textbox", { name: "Instructions (optional)" }).fill(form.instructions);
  for (const [index, field] of form.fields.entries()) await addField(page, index + 1, field);
  for (const [index, question] of form.questions.entries()) await addQuestion(page, index + 1, question);
}

module.exports = { choose, createDataset, uploadCsv, addField, addQuestion, buildForm };
