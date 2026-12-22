import { revisionLimit } from "./revisionLimit";

const project = { id: 1, revision_loop_count: 3 };
const task = (super_check_count) => ({ revision_loop_count: { super_check_count } });

test("counts the rejections the project still allows on the task", () => {
  expect(revisionLimit(project, "1", task(1))).toEqual({ known: true, canReject: true, left: 2 });
  expect(revisionLimit(project, "1", task(3))).toEqual({ known: true, canReject: false, left: 0 });
});

test.each([
  ["no project yet", [], task(0)],
  ["another project's details", { id: 2, revision_loop_count: 3 }, task(0)],
  ["no task yet", project, undefined],
  ["a task without a count", project, { revision_loop_count: {} }],
])("is unknown, and Reject off, with %s", (_, details, of) => {
  expect(revisionLimit(details, "1", of)).toEqual({ known: false, canReject: false, left: undefined });
});
