import { rolesFor, ROUTE_ACCESS } from "./routeAccess";

test.each([
  ["/admin", [5, 6]],
  ["/workspaces", [4, 5, 6]],
  ["/workspaces/3", [4, 5, 6]],
  ["/workspaces/3/workspacesetting", [4, 5, 6]],
  ["/my-organization/2", [5, 6]],
  ["/datasets", [4, 5, 6]],
  ["/datasets/4", [4, 5, 6]],
  ["/datasets/4/datasetsetting", [4, 5, 6]],
  // the server lets only the organisation's owner and Admins import (card P4-3a)
  ["/datasets/4/import-from-hub", [5, 6]],
  ["/create-Dataset-Instance-Button", [4, 5, 6]],
  ["/create-Dataset-Instance-Button/", [4, 5, 6]],
  ["/datasets/automate", [5, 6]],
  ["/datasets/create-dataset-and-project", [5, 6]],
  ["/projects/9/projectsetting", [4, 5, 6]],
  ["/create-annotation-project/3", [4, 5, 6]],
  ["/create-collection-project/3", [4, 5, 6]],
  ["/annotation-schema/new", [4, 5, 6]],
  ["/projects", null],
  ["/projects/9", null],
  ["/projects/9/task/2", null],
  ["/analytics", null],
  ["/profile/4", null],
  ["/progress/4", null],
  ["/Change-Password", null],
  ["/edit-profile", null],
  ["/transliteration/", null],
  ["/projects/9/AudioTranscriptionLandingPage/2", null],
  ["/no-such-page", null],
])("the access table: %s", (path, roles) => {
  expect(rolesFor(path)).toEqual(roles);
});

test("static paths win over :param paths", () => {
  expect(rolesFor("/datasets/automate")).toEqual([5, 6]);
  expect(rolesFor("/datasets/create-dataset-and-project")).toEqual([5, 6]);
  // not the roles of `/datasets/:datasetId`, which includes 4
  expect(rolesFor("/datasets/automate")).not.toContain(4);
});

// The router matches without regard to case, with or without a trailing slash and after decoding percent escapes:
// the table must see the same URL as the router does, or a guarded page could be reached by spelling it differently.
test.each([
  ["/ADMIN", [5, 6]],
  ["/Admin/", [5, 6]],
  ["/admin/", [5, 6]],
  ["/%61dmin", [5, 6]],
  ["/Datasets/AUTOMATE", [5, 6]],
  ["/datasets/automate/", [5, 6]],
  ["/datasets/%61utomate", [5, 6]],
  ["/WorkSpaces", [4, 5, 6]],
  ["/MY-ORGANIZATION/2", [5, 6]],
  ["/projects/9/PROJECTSETTING", [4, 5, 6]],
])("the same URL spelled differently: %s", (path, roles) => {
  expect(rolesFor(path)).toEqual(roles);
});

test("every row names only roles 1 to 6, sorted, without duplicates", () => {
  for (const { pattern, roles } of ROUTE_ACCESS) {
    expect(pattern.startsWith("/")).toBe(true);
    expect(roles).toEqual([...new Set(roles)].sort());
    expect(roles.every((r) => Number.isInteger(r) && r >= 1 && r <= 6)).toBe(true);
  }
});

test("the table cannot be changed from outside", () => {
  expect(Object.isFrozen(ROUTE_ACCESS)).toBe(true);
  expect(Object.isFrozen(ROUTE_ACCESS[0])).toBe(true);
  expect(Object.isFrozen(ROUTE_ACCESS[0].roles)).toBe(true);
});
