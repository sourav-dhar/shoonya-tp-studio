import { navLinksFor, NAV_LINKS } from "./navigation";
import { userForRole } from "../../test-utils/users";

const labels = (user) => navLinksFor(user).map((l) => l.label);

test.each([
  [1, ["Projects", "Analytics"]],
  [2, ["Projects", "Analytics"]],
  [3, ["Projects", "Analytics"]],
  [4, ["Workspaces", "Projects", "Datasets", "Analytics"]],
  [5, ["Organization", "Projects", "Datasets", "Analytics", "Admin"]],
  [6, ["Organization", "Projects", "Datasets", "Analytics", "Admin"]],
])("links per role (D4): role %i", (role, expected) => {
  expect(labels(userForRole(role))).toEqual(expected);
});

test("organization link uses the user's organisation", () => {
  const user = { ...userForRole(5), organization: { id: 7, title: "x" } };
  expect(navLinksFor(user).find((l) => l.id === "organization").to).toBe("/my-organization/7");
});

test("no organisation, no link", () => {
  expect(labels({ ...userForRole(5), organization: null })).not.toContain("Organization");
});

test("unknown role gives no links", () => {
  expect(navLinksFor([])).toEqual([]); // the store's initial `data: []`
  expect(navLinksFor(undefined)).toEqual([]);
  expect(navLinksFor({ role: 9 })).toEqual([]);
});

test("paths", () => {
  const byId = Object.fromEntries(navLinksFor(userForRole(6)).map((l) => [l.id, l.to]));
  expect(byId).toMatchObject({ projects: "/projects", datasets: "/datasets", analytics: "/analytics", admin: "/admin" });
  expect(navLinksFor(userForRole(4)).find((l) => l.id === "workspaces").to).toBe("/workspaces");
});

test("the table has one row per id, in display order", () => {
  expect(NAV_LINKS.map((l) => l.id)).toEqual(["organization", "workspaces", "projects", "datasets", "analytics", "admin"]);
});

test("a resolved link carries only id, label and to", () => {
  navLinksFor(userForRole(5)).forEach((link) => expect(Object.keys(link).sort()).toEqual(["id", "label", "to"]));
});
