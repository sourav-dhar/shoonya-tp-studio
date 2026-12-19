// The role-to-account map of the seeded preview (P-65). A role is the backend's `role` number of the account that
// the view is opened as; the addresses come from the committed catalogue, never typed here.
"use strict";
const accounts = require("../../scripts/seed/accounts.json");

// 5 is a superuser, like the live owner (K-58); 6 is an admin and not a superuser (K-57).
const ROLE_ACCOUNTS = { 1: "annotator", 2: "reviewer", 3: "superchecker", 4: "manager", 5: "owner", 6: "admin" };

// Screenshot and axe roles (D15, pending; this is the default). One constant each, so the owner's answer is a
// one-line change: the views only role 6 may open use ROLE6_SHOT_ROLES.
const SHOT_ROLES = [5, 1];
const ROLE6_SHOT_ROLES = [6, 1];

function accountFor(role) {
  const key = Object.prototype.hasOwnProperty.call(ROLE_ACCOUNTS, role) ? ROLE_ACCOUNTS[role] : undefined;
  const account = key && accounts.accounts[key];
  if (!account) throw new Error(`unknown role ${role}`);
  return { key, email: account.email };
}

module.exports = { ROLE_ACCOUNTS, accountFor, SHOT_ROLES, ROLE6_SHOT_ROLES };
