// Which API requests may be replayed against the preview backend: reads only. Matches the LAST path segment exactly
// (P-63); a substring match once classed `send_user_analytics` (which queues report mails) as a read.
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

// Mail, scheduling, export and publish: some of these are classes named `Get*` in the app, but they change state.
const NEVER_READ_ONLY = [/^send_/, /^schedule_/, /^project_export$/, /^project_publish$/];

function lastSegment(path) {
  const pathname = String(path).split(/[?#]/)[0];
  const segments = pathname.split("/").filter(Boolean);
  return segments.length ? segments[segments.length - 1] : "";
}

// `allowedPosts` is a parameter only so that a test can prove NEVER_READ_ONLY wins over the list.
function isReadOnly(method, path, allowedPosts = READ_ONLY_POST_SEGMENTS) {
  const verb = String(method).toUpperCase();
  if (verb === "GET" || verb === "HEAD") return true;
  if (verb !== "POST") return false;
  const segment = lastSegment(path);
  if (NEVER_READ_ONLY.some((pattern) => pattern.test(segment))) return false;
  return allowedPosts.includes(segment);
}

module.exports = { READ_ONLY_POST_SEGMENTS, NEVER_READ_ONLY, isReadOnly };
