// The sanitiser every recorded response passes before it may be committed (P-61, P-62). It rewrites what is harmless
// (origins, dates the server computed from its own clock) and masks AND REPORTS everything that must never reach a
// public repository: passwords of the generated format, secret-named fields, JWTs, addresses outside the seed domain,
// IPv4 addresses, home directories, unknown origins, the committed dummy secrets and an optional private deny list.
// A finding stops the recorder: nothing is written. Pure: no network; the readers at the bottom read two local files.
//
// A finding names a path and a kind, never the value. Paths use the shape.js notation: `$`, `.key`, `[index]`; a key
// that itself produced a finding is shown by its position, `[k<n>]`, so the report cannot leak it.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const SEED_DOMAIN = "preview.shoonya.invalid";
const API_ORIGIN = "http://api.test";
const DAY_MS = 24 * 60 * 60 * 1000;

const SECRET_KEYS = [
  /(^|_)(password|passwd|secret|token|api_?key|private_?key|otp)($|_)/i,
  /^(invite_code|.*_verification_code|.*_update_code)$/i,
  /[a-z0-9](Password|Passwd|Secret|Token|ApiKey|PrivateKey|Otp)($|[A-Z_])/,
];
const TOKEN_FIELDS = new Set(["access", "refresh"]);
const LOOPBACK = new Set(["127.0.0.1", "0.0.0.0"]);

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Replace every match for which `decide(match)` returns a string; a null keeps the match. Reports whether any changed.
function substitute(text, regex, decide) {
  let changed = false;
  const out = text.replace(regex, (match) => {
    const replacement = decide(match);
    if (replacement === null) return match;
    changed = true;
    return replacement;
  });
  return { text: out, changed };
}

function literalPattern(list) {
  const words = (list || []).filter((word) => typeof word === "string" && word !== "");
  return words.length ? new RegExp(words.map(escapeRegExp).join("|"), "gi") : null;
}

// ---- rules: each reads ctx.text and may change it, and add kinds and warnings ------------------------------

function originsRule(ctx) {
  const { apiOrigin, webOrigin } = ctx.opts;
  ctx.text = ctx.text.split(apiOrigin).join(API_ORIGIN).split(webOrigin).join("");
}

function jwtRule(ctx) {
  const found = substitute(ctx.text, /eyJ[A-Za-z0-9_-]*\.eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]*/g, () => "<jwt>");
  ctx.text = found.text;
  if (found.changed && !TOKEN_FIELDS.has(ctx.keyName)) ctx.kinds.add("jwt");
}

function secretKeyRule(ctx) {
  if (ctx.isKey || typeof ctx.keyName !== "string" || ctx.text === "") return;
  if (!SECRET_KEYS.some((pattern) => pattern.test(ctx.keyName))) return;
  ctx.text = "<redacted>";
  ctx.kinds.add("secret-key");
}

function passwordRule(ctx) {
  const found = substitute(ctx.text, /pv-[A-Za-z0-9]{24}/g, () => "<password>");
  ctx.text = found.text;
  if (found.changed) ctx.kinds.add("password");
}

function literalRule(ctx, list, kind) {
  const pattern = literalPattern(list);
  if (!pattern) return;
  const found = substitute(ctx.text, pattern, () => "<redacted>");
  ctx.text = found.text;
  if (found.changed) ctx.kinds.add(kind);
}

function emailRule(ctx) {
  const allowed = new Set(ctx.opts.allowed.emails.map((e) => e.toLowerCase()));
  const found = substitute(ctx.text, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (match) => {
    const lower = match.toLowerCase();
    const domain = lower.slice(lower.lastIndexOf("@") + 1);
    if (domain === SEED_DOMAIN || domain.endsWith(`.${SEED_DOMAIN}`) || allowed.has(lower)) return null;
    return `redacted@${SEED_DOMAIN}`;
  });
  ctx.text = found.text;
  if (found.changed) ctx.kinds.add("email");
}

function ipRule(ctx) {
  const found = substitute(ctx.text, /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, (match) => (LOOPBACK.has(match) ? null : "<ip>"));
  ctx.text = found.text;
  if (found.changed) ctx.kinds.add("ip");
}

function homePathRule(ctx) {
  const found = substitute(ctx.text, /(\/Users\/|\/home\/|[A-Za-z]:\\Users\\)[^\s"'/\\]+/g, () => "<home>");
  ctx.text = found.text;
  if (found.changed) ctx.kinds.add("home-path");
}

// An origin that is neither the mocked API nor allowed is kept (it may be a public link) and reported.
function originRule(ctx) {
  const allowed = new Set([API_ORIGIN, ...ctx.opts.allowed.origins.map((o) => o.toLowerCase())]);
  for (const match of ctx.text.match(/https?:\/\/[^\s"'/?#)\]>,;]+/g) || []) {
    if (!allowed.has(match.toLowerCase().replace(/[.:]+$/, ""))) ctx.kinds.add("origin");
  }
}

const TIMESTAMP = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?/g;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function instantOf(text) {
  const parts = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(text);
  if (!parts) return Date.parse(`${text}T00:00:00.000Z`);
  const [, date, hm, seconds = "00", fraction = "0", zone = "Z"] = parts;
  const offset = zone === "Z" ? "Z" : `${zone.slice(0, 3)}:${zone.slice(-2)}`;
  return Date.parse(`${date}T${hm}:${seconds}.${fraction.padEnd(3, "0").slice(0, 3)}${offset}`);
}

// A timestamp later than the limit can only be the server's own now(): it becomes the anchor, with a warning.
function timestampRule(ctx) {
  const { anchor, limitMs, limitText } = ctx.opts;
  const warnAndAnchor = (match, replacement) => {
    const ms = instantOf(match);
    if (Number.isNaN(ms) || ms <= limitMs) return null;
    ctx.warnings.push(`${ctx.path}: ${match} after ${limitText}, set to the anchor`);
    return replacement;
  };
  if (DATE_ONLY.test(ctx.text)) {
    ctx.text = substitute(ctx.text, /^.*$/, (match) => warnAndAnchor(match, anchor.slice(0, 10))).text;
  } else {
    ctx.text = substitute(ctx.text, TIMESTAMP, (match) => warnAndAnchor(match, anchor)).text;
  }
}

// Order matters (P-61). One rule per line: the tests prove that removing any line makes one of them fail.
const RULES = [
  { name: "origins", apply: (ctx) => originsRule(ctx) },
  { name: "jwt", apply: (ctx) => jwtRule(ctx) },
  { name: "secret-key", apply: (ctx) => secretKeyRule(ctx) },
  { name: "password", apply: (ctx) => passwordRule(ctx) },
  { name: "dummy-secret", apply: (ctx) => literalRule(ctx, ctx.opts.dummySecrets, "dummy-secret") },
  { name: "denylist", apply: (ctx) => literalRule(ctx, ctx.opts.denylist, "denylist") },
  { name: "email", apply: (ctx) => emailRule(ctx) },
  { name: "ip", apply: (ctx) => ipRule(ctx) },
  { name: "home-path", apply: (ctx) => homePathRule(ctx) },
  { name: "origin", apply: (ctx) => originRule(ctx) },
  { name: "timestamp", apply: (ctx) => timestampRule(ctx) },
];

function sanitiseString(text, opts, where) {
  const ctx = { opts, text, kinds: new Set(), warnings: [], ...where };
  for (const rule of RULES) rule.apply(ctx);
  return ctx;
}

function normalise(options) {
  const anchor = (options && options.anchor) || "2026-12-12T09:00:00Z";
  const anchorMs = Date.parse(anchor);
  if (Number.isNaN(anchorMs)) throw new Error("sanitise: the anchor is not a timestamp");
  const limitText = (options && options.limit) || new Date(anchorMs + DAY_MS).toISOString();
  const limitMs = Date.parse(limitText);
  if (Number.isNaN(limitMs)) throw new Error("sanitise: the limit is not a timestamp");
  const allowed = (options && options.allowed) || require("./allowed.json");
  return {
    apiOrigin: (options && options.apiOrigin) || "http://localhost:8010",
    webOrigin: (options && options.webOrigin) || "http://localhost:3010",
    anchor,
    limitText,
    limitMs,
    allowed: { origins: allowed.origins || [], emails: allowed.emails || [] },
    denylist: (options && options.denylist) || [],
    dummySecrets: (options && options.dummySecrets) || [],
  };
}

function sanitise(body, options) {
  const opts = normalise(options);
  const warnings = [];
  const findings = [];
  const seen = new Set();

  function report(at, kinds) {
    for (const kind of kinds) {
      const id = `${at}\u0000${kind}`;
      if (seen.has(id)) continue;
      seen.add(id);
      findings.push({ path: at, kind });
    }
  }

  function walk(value, at, keyName) {
    if (typeof value === "string") {
      const result = sanitiseString(value, opts, { path: at, keyName, isKey: false });
      report(at, result.kinds);
      warnings.push(...result.warnings);
      return result.text;
    }
    if (Array.isArray(value)) return value.map((item, i) => walk(item, `${at}[${i}]`, keyName));
    if (value !== null && typeof value === "object") {
      const out = {};
      Object.keys(value).forEach((key, i) => {
        const renamed = sanitiseString(key, opts, { path: at, keyName: null, isKey: true });
        report(at, renamed.kinds);
        warnings.push(...renamed.warnings);
        const child = renamed.kinds.size ? `${at}[k${i}]` : `${at}.${renamed.text}`;
        if (Object.prototype.hasOwnProperty.call(out, renamed.text)) {
          warnings.push(`${at}: two keys became one after sanitising`);
        }
        Object.defineProperty(out, renamed.text, {
          value: walk(value[key], child, key),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      });
      return out;
    }
    return value;
  }

  const sanitised = walk(body, "$", null);
  return { body: sanitised, warnings, findings };
}

// ---- readers -------------------------------------------------------------------------------------------------------

function resolveFromRoot(file) {
  return path.isAbsolute(file) ? file : path.join(ROOT, file);
}

// The values of the committed preview env's secret and password variables. A URL or a rate limit is not a secret.
function readDummySecrets(envFile = "ops/preview/preview.env") {
  const secrets = [];
  for (const line of fs.readFileSync(resolveFromRoot(envFile), "utf8").split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || !/SECRET|PASSWORD/.test(match[1].toUpperCase())) continue;
    const value = match[2].replace(/^(["'])(.*)\1$/, "$2");
    if (value === "" || /^https?:\/\//i.test(value) || /^\d+\/\w+$/.test(value)) continue;
    if (!secrets.includes(value)) secrets.push(value);
  }
  return secrets;
}

// One literal per line of a private file outside git (SHOONYA_FIXTURE_DENYLIST). Nothing here prints its content.
function readDenylist(file = process.env.SHOONYA_FIXTURE_DENYLIST) {
  if (!file || !fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
}

module.exports = { sanitise, readDummySecrets, readDenylist, RULES, SEED_DOMAIN };
