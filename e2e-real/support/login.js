// Signs in to the real backend: through the landing page's login sheet, as a person does, or for a token.
"use strict";
const { account, API } = require("./accounts");
const { login } = require("../../scripts/fixtures/preflight");

// `password` replaces the account's (a wrong one). The selectors are those of e2e/login.spec.js.
async function loginViaUi(page, key, { password } = {}) {
  const who = account(key);
  await page.goto("/#/");
  await page.getByRole("button", { name: "Log in" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Email").fill(who.email);
  await dialog.getByLabel("Password", { exact: true }).fill(password ?? who.password);
  await dialog.getByRole("button", { name: "Log in" }).click();
}

// An access token. A failure names the account and the status, never the answer or the password.
async function apiToken(key) {
  const who = account(key);
  return (await login(API, who.email, who.password, { role: who.role })).access;
}

module.exports = { loginViaUi, apiToken };
