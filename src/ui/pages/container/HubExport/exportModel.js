// What the export screens say about what the server answered (backend hub/export_views.py, export_bundle.py).

const REPO_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9_.-]{0,94}[A-Za-z0-9_])?$/;

/** Why the server would refuse this repository name (hub/export_payload.py), or "". */
export function repoNameProblem(name) {
  if (!name) return "Give the repository a name.";
  const fine = REPO_NAME.test(name) && !/--|\.\./.test(name) && !/\.git$/i.test(name);
  return fine
    ? ""
    : "Use letters, digits, '.', '_' and '-', at most 96 characters, without '..' or '--'. Start and end with a letter or a digit.";
}

/** The states in which the server is still working. */
export const ACTIVE = ["queued", "building", "pushing"];

const STANDING = {
  queued: { word: "Waiting", tone: "default" },
  building: { word: "Building", tone: "default" },
  built: { word: "Ready to review", tone: "success" },
  failed: { word: "Failed", tone: "error" },
  pushing: { word: "Sending", tone: "default" },
  pushed: { word: "Sent", tone: "success" },
};
const EXPIRED = { word: "Files expired", tone: "warning" };

/** The server keeps the folder of a built export for seven days (`files_until`). */
export const hasExpired = (job, now = Date.now()) =>
  job.state === "built" && Boolean(job.files_until) && new Date(job.files_until).getTime() < now;

export function standingOf(job, now = Date.now()) {
  if (hasExpired(job, now)) return EXPIRED;
  return STANDING[job.state] || { word: job.state, tone: "default" };
}

export const when = (text) => {
  const date = text ? new Date(text) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })
    : "";
};

export const count = (number) => Number(number).toLocaleString("en-GB");

const counted = (number, one, many) => `${count(number)} ${number === 1 ? one : many}`;

const SINGULAR = { options: "option", labels: "label" };

/** Where a text of the form stands, in words (`report.form_text[].where`). */
export function placeOf(where) {
  if (where === "title") return "Form title";
  if (where === "instructions") return "Instructions";
  const [kind, name, key, code, part] = where.split(".");
  if (kind === "fields" && key) return `Field “${name}”: ${key}`;
  if (kind !== "questions" || !key) return where;
  const question = `Question “${name}”`;
  if (key === "scale_labels") return `${question}: scale label ${code}`;
  if (SINGULAR[key]) return `${question}: ${SINGULAR[key]} “${code}”, ${part}`;
  return `${question}: ${key}`;
}

/** The report's warnings without the reasons the export is out of date, which are said on their own. */
export function warningsOf(job) {
  const stale = new Set(job.stale || []);
  return (job.report?.warnings || []).filter((warning) => !stale.has(warning));
}

const LEFT_OUT = [
  ["without_final_answer", "finished task with no final answer", "finished tasks with no final answer"],
  ["withdrawn", "task of a withdrawn record", "tasks of withdrawn records"],
  ["without_record", "task with no readable record", "tasks with no readable record"],
  ["excluded", "task that someone on the exclusion list worked on", "tasks that someone on the exclusion list worked on"],
  ["restricted_source", "row of a source that is not public", "rows of a source that is not public"],
];

/** What the build left out, one line each. `options` are those the export was asked with. */
export function leftOutLines(report, options = {}) {
  const lines = LEFT_OUT.filter(([key]) => report.left_out?.[key] > 0).map(([key, one, many]) =>
    counted(report.left_out[key], one, many)
  );
  if (report.left_out_fields?.length) lines.push(`Fields: ${report.left_out_fields.join(", ")}`);
  if (options.leave_out_guidance) lines.push("The form's instructions, descriptions and placeholders");
  const { email = 0, phone = 0 } = report.contacts || {};
  if (email || phone) {
    lines.push(
      `${counted(email, "e-mail address", "e-mail addresses")} and ${counted(phone, "phone number", "phone numbers")}, ` +
        "taken out of the texts"
    );
  }
  if (report.marks_dropped) {
    lines.push(`${counted(report.marks_dropped, "mark", "marks")} on a text that changed after the task was made`);
  }
  if (report.corrections_dropped) {
    lines.push(
      `${counted(report.corrections_dropped, "corrected text", "corrected texts")} of a text that changed or was cut`
    );
  }
  return lines;
}

/** One name from each line that has one. */
export const creditsOf = (text) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
