// The create page of a dataset (K-p7-1-9): the titles above the fields are their labels.
const { test, expect } = require("./support/roleTest");
const { signInAs } = require("./support/session");

test("every field is named by the title above it", async ({ page, roleApi }) => {
  await roleApi(6);
  await signInAs(page, 6, { route: "/create-Dataset-Instance-Button" });
  await expect(page.getByText("Create New Dataset Instance")).toBeVisible();
  for (const name of [/^Instance_Name:/, /^Parent_Instance_Id:/, /^Instance_Description:/, /^Organisation_Id/, /^User /]) {
    await expect(page.getByRole("textbox", { name })).toBeVisible();
  }
  // Material UI's list is a button that shows the choice
  await expect(page.getByRole("button", { name: /^Dataset_Type/ })).toBeVisible();
});
