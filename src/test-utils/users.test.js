import { userForRole, ROLE_ACCOUNT } from "./users";

test.each([1, 2, 3, 4, 5, 6])("role %i user has that role and a preview address", (role) => {
  const user = userForRole(role);
  expect(user.role).toBe(role);
  expect(user.email).toBe(`${ROLE_ACCOUNT[role]}@preview.shoonya.invalid`);
  expect(user.organization).toEqual(expect.objectContaining({ id: expect.any(Number) }));
});

test("the role map names the six seeded logins", () => {
  expect(ROLE_ACCOUNT).toEqual({ 1: "annotator", 2: "reviewer", 3: "superchecker", 4: "manager", 5: "owner", 6: "admin" });
});

test("each call returns a fresh copy", () => {
  userForRole(1).organization.id = -1;
  expect(userForRole(1).organization.id).not.toBe(-1);
});

test("an unknown role throws", () => {
  expect(() => userForRole(7)).toThrow("no user for role 7");
  expect(() => userForRole(undefined)).toThrow("no user for role undefined");
});
