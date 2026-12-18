// The review list (GET /task/?review_status=...) names the annotator of every task. Since wave 7 the backend sends the
// user name (`annotator_username`) to everybody and the e-mail address (`annotator_mail`) only to the people who edit the
// project; the table shows the user name, whoever is looking.
export const REVIEW_ANNOTATOR_COLUMN = "Annotator";

export const hasAnnotatorColumn = (task) =>
  !!task && ("annotator_username" in task || "annotator_mail" in task);

export const annotatorOfTask = (task) =>
  task?.annotator_username || task?.annotator_mail || "-";
