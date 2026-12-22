// What the browser of a real-backend spec may send. The run shares one database and no entity is reserved for these
// specs, so they are read-only (P-24); third parties are live services (K-122) and are never called.
"use strict";
const assert = require("node:assert/strict");
const { isReadOnly } = require("../../scripts/fixtures/classify");

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const LOGIN_PATH = "/users/auth/jwt/create";

// "pass", "external" (another machine) or "write" (a request to the API that is not a read and not the login). `body`
// is what the page sends: an analytics POST that asks for mail is a write (classify.js).
function verdict(method, url, api, body) {
  const target = new URL(url);
  if (!LOCAL_HOSTS.has(target.hostname)) return "external";
  const verb = method.toUpperCase();
  if (target.origin !== new URL(api).origin || verb === "OPTIONS") return "pass";
  if (verb === "POST" && target.pathname === LOGIN_PATH && !target.search) return "pass";
  return isReadOnly(verb, `${target.pathname}${target.search}`, { body }) ? "pass" : "write";
}

// Runs `use` with every request of the browser context held to the verdict, then fails if anything was a write.
async function guardContext(context, use, api) {
  const writes = [];
  await context.route("**/*", (route) => {
    const request = route.request();
    const answer = verdict(request.method(), request.url(), api, request.postData());
    if (answer === "write") writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
    return answer === "pass" ? route.fallback() : route.abort();
  });
  await use(writes);
  assert.deepEqual(writes, [], `a real-backend spec must not write: ${writes.join(", ")}`);
}

module.exports = { verdict, guardContext };
