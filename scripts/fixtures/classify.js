// Which API requests may be replayed against the preview backend: reads only. Matches the LAST path segment exactly
// (P-63); a substring match once classed `send_user_analytics` (which queues report mails) as a read.
//
// The deny list applies to EVERY method, GET and HEAD included: the pinned backend has GET routes that change state
// (archive a project, export, publish, pull new items, deduplicate a dataset, stop or delete celery jobs).
// `backend-get-routes.json` and its test keep this list honest against the backend's own route table.
"use strict";

const READ_ONLY_POST_SEGMENTS = [
  "get_analytics",
  "user_analytics",
  "cumulative_tasks_count",
  "cumulative_tasks_count_all",
  "periodical_tasks_count",
  "performance_analytics_data",
  "get_data_items",
  "project_analytics",
  "quality_reports",
];

// Mail, scheduling, export, publish and the other state changes (some are classes named `Get*` in the app).
const NEVER_READ_ONLY = [
  /^send_/,
  /^schedule_/,
  /^project_(export|publish)$/,
  /^archive$/,
  /^pull_new_items$/,
  /^remove_duplicates/,
  /^change_/,
  /^(stopping|resume|delete)_celery_task/,
];

function lastSegment(path) {
  const pathname = String(path).split(/[?#]/)[0];
  const segments = pathname.split("/").filter(Boolean);
  return segments.length ? segments[segments.length - 1] : "";
}

function parsedBody(body) {
  if (typeof body !== "string") return body;
  try {
    return JSON.parse(body);
  } catch (error) {
    return undefined;
  }
}

// Some read-only analytics POSTs send mail when the body asks for it: a truthy `send_mail`, or any other `send_*` field.
function asksToSend(value) {
  if (value === null || typeof value !== "object") return false;
  return Object.keys(value).some(
    (key) => (key === "send_mail" ? Boolean(value[key]) : /^send_/.test(key)) || asksToSend(value[key])
  );
}

// `allowedPosts` and `body` are options: the list is a parameter so that a test can prove NEVER_READ_ONLY wins over it;
// the body is what the screen sent, which the recorder must pass (a body can turn a read into a mail).
function isReadOnly(method, path, { allowedPosts = READ_ONLY_POST_SEGMENTS, body } = {}) {
  const verb = String(method).toUpperCase();
  const segment = lastSegment(path);
  if (NEVER_READ_ONLY.some((pattern) => pattern.test(segment))) return false;
  if (verb === "GET" || verb === "HEAD") return true;
  if (verb !== "POST") return false;
  if (asksToSend(parsedBody(body))) return false;
  return allowedPosts.includes(segment);
}

module.exports = { READ_ONLY_POST_SEGMENTS, NEVER_READ_ONLY, isReadOnly };
