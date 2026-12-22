// What the browser of a real-backend spec may send. The run shares one database and no entity is reserved for these
// specs, so they are read-only (P-24); third parties are live services (K-122) and are never called.
"use strict";
const { isReadOnly } = require("../../scripts/fixtures/classify");

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const LOGIN_PATH = "/users/auth/jwt/create";

// "pass", "external" (another machine) or "write" (a request to the API that is not a read and not the login).
function verdict(method, url, api) {
  const target = new URL(url);
  if (!LOCAL_HOSTS.has(target.hostname)) return "external";
  const verb = method.toUpperCase();
  if (target.origin !== new URL(api).origin || verb === "OPTIONS") return "pass";
  if (verb === "POST" && target.pathname === LOGIN_PATH && !target.search) return "pass";
  return isReadOnly(verb, `${target.pathname}${target.search}`) ? "pass" : "write";
}

module.exports = { verdict };
