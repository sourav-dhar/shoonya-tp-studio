// Compares one role's recorded fixtures with what the live backend answers now: status and shape per request, and a list
// that was recorded filled must not come back empty. Every read-only request of the role must have a fixture. Pure:
// `send(entry)` makes the request and resolves to { status, type, text }.
"use strict";
const { requestKey } = require("../../e2e/support/requestKey");
const { shapeOf, diffShapes } = require("../../e2e/support/shape");
const { isReplayable } = require("../../scripts/fixtures/requests");

// Read-only requests that are not in the fixtures on purpose: the recorder stores JSON answers only, and the pinned
// backend answers this one with an HTML 404 (K-121).
const NOT_RECORDED = new Set(["GET /data/instances/5/pipeline_dataset_stats/"]);

// Why a fixture's request must not be sent, or null. The token goes with every request, so the path must stay on the
// API's origin, and nothing that is not a read is ever replayed (classify.js).
function refusal(entry, key, api) {
  if (!entry) return "not in e2e/fixtures/requests.json";
  if (!isReplayable(entry)) return "not a read-only request";
  if (requestKey({ method: entry.method, url: entry.path, body: entry.body }) !== key) return "its request has another key";
  if (!entry.path.startsWith("/") || new URL(`${api}${entry.path}`).origin !== new URL(api).origin) return "its path leaves the API";
  return null;
}

function parsedJson(text) {
  try {
    return { value: JSON.parse(text) };
  } catch (error) {
    return null;
  }
}

// The array or object member of a shape (shape.js merges all of a union's arrays into one, and all its objects).
function member(shape, kind) {
  const all = shape && typeof shape === "object" && shape.union ? shape.union : [shape];
  return all.find((one) => one !== null && typeof one === "object" && kind in one);
}

// Where the recording holds elements and the live answer holds none. shape.js lets an empty array match any array, so
// without this a list that stopped returning anything would pass.
function emptied(recorded, live, path) {
  const out = [];
  const [before, after] = [member(recorded, "array"), member(live, "array")];
  if (before && after && before.array !== null) {
    if (after.array === null) out.push(`${path}: recorded a non-empty array, live empty`);
    else out.push(...emptied(before.array, after.array, `${path}[]`));
  }
  const [was, is] = [member(recorded, "object"), member(live, "object")];
  if (was && is) {
    for (const key of Object.keys(was.object).sort()) {
      if (Object.prototype.hasOwnProperty.call(is.object, key)) out.push(...emptied(was.object[key], is.object[key], `${path}.${key}`));
    }
  }
  return out;
}

// { compared, diffs }. Throws when there is nothing to compare, so that a lost fixture file cannot pass.
async function compareRole({ role, api, fixture, requests, send }) {
  const keys = fixture && typeof fixture === "object" ? Object.keys(fixture).sort() : [];
  if (!keys.length || Array.isArray(fixture)) throw new Error(`no fixtures for role ${role}: npm run fixtures:record (TESTING.md, Fixtures)`);
  const byKey = new Map(requests.map((entry) => [entry.key, entry]));
  const diffs = requests
    .filter((entry) => isReplayable(entry) && entry.roles.includes(Number(role)) && !keys.includes(entry.key) && !NOT_RECORDED.has(entry.key))
    .map((entry) => `${entry.key}: no fixture for role ${role}`);
  let compared = 0;
  for (const key of keys) {
    const entry = byKey.get(key);
    const why = refusal(entry, key, api);
    if (why) {
      diffs.push(`${key}: not sent (${why})`);
      continue;
    }
    const recorded = fixture[key];
    const live = await send(entry);
    compared += 1;
    if (live.status !== recorded.status) diffs.push(`${key}: status ${recorded.status} -> ${live.status}`);
    if (recorded.status === 204 && live.status === 204) continue;
    const json = live.type === "application/json" || live.type.endsWith("+json") ? parsedJson(live.text) : null;
    if (!json) {
      diffs.push(`${key}: live not JSON`);
      continue;
    }
    const [before, after] = [shapeOf(recorded.body), shapeOf(json.value)];
    diffs.push(...diffShapes(before, after, `${key} $`), ...emptied(before, after, `${key} $`));
  }
  return { compared, diffs };
}

module.exports = { compareRole };
