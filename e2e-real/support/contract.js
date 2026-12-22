// Compares one role's recorded fixtures with what the live backend answers now: status and shape per request. Pure:
// `send(entry)` makes the request and resolves to { status, type, text }.
"use strict";
const { requestKey } = require("../../e2e/support/requestKey");
const { shapeOf, diffShapes } = require("../../e2e/support/shape");
const { isReplayable } = require("../../scripts/fixtures/requests");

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

// { compared, diffs }. Throws when there is nothing to compare, so that a lost fixture file cannot pass.
async function compareRole({ role, api, fixture, requests, send }) {
  const keys = fixture && typeof fixture === "object" ? Object.keys(fixture).sort() : [];
  if (!keys.length || Array.isArray(fixture)) throw new Error(`no fixtures for role ${role}: npm run fixtures:record (TESTING.md, Fixtures)`);
  const byKey = new Map(requests.map((entry) => [entry.key, entry]));
  const diffs = [];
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
    diffs.push(...diffShapes(shapeOf(recorded.body), shapeOf(json.value), `${key} $`));
  }
  return { compared, diffs };
}

module.exports = { compareRole };
