// The manager's "all tasks" screen (/projects/:id/Alltask/:taskId), which shows every row of a task. The writes that
// can be reached from the page are Skip on a frozen task and Delete. The mock accepts what the backend would refuse:
// these tests say what the screen asks for, not who is allowed to.
const { test, expect } = require("@playwright/test");
const { openScreen, audited, annotationOf } = require("./support/annotationScreen");

test("Skip on the all-tasks screen marks the row on screen as skipped", async ({ page }) => {
  // two rows; Label Studio shows the last one, the reader's own review
  const rows = [
    annotationOf(21, { completed_by: 2, result: audited() }),
    annotationOf(22, { completed_by: 1, annotation_type: 2, parent_annotation: 21, result: audited() }),
  ];
  const { writes, writtenIds } = await openScreen(page, {
    screen: "Alltask",
    rows,
    role: 5,
    task: { task_status: "freezed" },
  });
  await expect(page.getByText("#22")).toBeVisible();
  await page.locator("button").filter({ hasText: /^\s*Skip\s*$/ }).first().click();
  await expect.poll(() => writes().length).toBeGreaterThan(0);
  expect(writtenIds()).toEqual(["PATCH /annotation/22/"]);
  expect(writes()[0]).toMatchObject({ task_id: "5", annotation_status: "skipped" });
  expect(writes()[0]).not.toHaveProperty("result");
});

test("Delete on the all-tasks screen deletes only the row on screen, not its copies", async ({ page }) => {
  // a review starts as a copy of the annotation: the same answer ids
  const rows = [
    annotationOf(21, { completed_by: 2, result: audited() }),
    annotationOf(22, { completed_by: 3, annotation_type: 2, parent_annotation: 21, result: audited() }),
  ];
  const { writes, writtenIds } = await openScreen(page, { screen: "Alltask", rows, role: 5 });
  await expect(page.getByText("#22")).toBeVisible();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Proceed" }).click();
  await expect.poll(() => writes().length).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  expect(writtenIds()).toEqual(["DELETE /annotation/22/"]);
});
