// Opens the app signed in as one of the six seeded roles, without a login screen: the API is mocked or recorded, so the
// tokens only have to exist. (3.0-5's real-backend tests log in for real.)
"use strict";
const { accountFor } = require("./roles");

// Runs in the page before any script, on every load of the tab. The guard plants the tokens once per tab, exactly as
// e2e/session.spec.js does: a session the app has cleared (an expired token) must not be planted again on reload.
// Self-contained on purpose: Playwright serialises the function, so it may use nothing but its argument and globals.
function plantSession({ email }) {
  if (!sessionStorage.getItem("seeded")) {
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("shoonya_access_token", "e2e-access");
    localStorage.setItem("shoonya_refresh_token", "e2e-refresh");
    localStorage.setItem("email_id", email);
  }
}

async function signInAs(page, role, { route = "/projects" } = {}) {
  if (typeof route !== "string" || !route.startsWith("/")) {
    throw new Error(`signInAs: route must start with "/", got ${JSON.stringify(route)}`);
  }
  const { email } = accountFor(role);
  await page.addInitScript(plantSession, { email });
  await page.goto(`/#${route}`);
}

module.exports = { signInAs };
