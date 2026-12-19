import role1 from "./fixtures/me/role-1.json";
import role2 from "./fixtures/me/role-2.json";
import role3 from "./fixtures/me/role-3.json";
import role4 from "./fixtures/me/role-4.json";
import role5 from "./fixtures/me/role-5.json";
import role6 from "./fixtures/me/role-6.json";

// The seeded preview account behind each role (scripts/seed/accounts.json).
export const ROLE_ACCOUNT = { 1: "annotator", 2: "reviewer", 3: "superchecker", 4: "manager", 5: "owner", 6: "admin" };

// The `me` bodies (GET /users/account/me/fetch/) of those accounts, captured from a fresh seeded preview by
// scripts/fixtures/capture-me.js (3a-1, P-101). When the recorded e2e fixtures arrive (3.0-4b) this reads
// e2e/fixtures/real/role-<n>.json instead and an equality test replaces the captured files.
const BODIES = { 1: role1, 2: role2, 3: role3, 4: role4, 5: role5, 6: role6 };

/** The signed-in user of `role` (1 to 6) as the backend returns it: a deep copy, safe to change. */
export function userForRole(role) {
  if (!Object.prototype.hasOwnProperty.call(BODIES, role)) throw new Error(`no user for role ${role}`);
  return JSON.parse(JSON.stringify(BODIES[role]));
}
