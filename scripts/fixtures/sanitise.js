// The sanitiser every recorded response passes before it may be committed (P-92, P-93). It rewrites what is harmless
// (origins, dates the server computed from its own clock) and masks AND REPORTS everything that must never reach a
// public repository: passwords of the generated format, secret-named fields (and everything below them), JWTs, generic
// credentials, addresses outside the seed domain, IP addresses, home directories, unknown origins, the committed dummy
// secrets and an optional private deny list. A finding stops the recorder: nothing is written. Pure: no network; the
// readers at the bottom read two local files.
//
// Every string is also checked in a folded copy (Unicode compatibility form, no invisible format characters,
// percent-decoded, HTML entities decoded), so `user%40host.example` or a full-width at-sign cannot slip past.
//
// A finding names a path and a kind, never the value. Paths use the shape.js notation: `$`, `.key`, `[index]`; a key
// that is not a plain word (letters, digits, underscore, at most 40, not only digits), or that itself produced a
// finding, is shown by its position, `[k<n>]`, so a report cannot leak it.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const SEED_DOMAIN = "preview.shoonya.invalid";
const API_ORIGIN = "http://api.test";
const DAY_MS = 24 * 60 * 60 * 1000;
const TOKEN_FIELDS = new Set(["access", "refresh"]);
const LOOPBACK = new Set(["127.0.0.1", "0.0.0.0"]);
const SAFE_KEY = /^[A-Za-z0-9_]{1,40}$/;

// ---- secret-named keys ---------------------------------------------------------------------------------------------

// "newPassword", "NEW_PASSWORD", "set-cookie" and "access.token" all become lower-case words.
function wordsOf(key) {
  return String(key)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

const SECRET_EXACT = new Set([
  "password", "passwd", "pwd", "pass", "secret", "token", "otp", "pin", "credentials", "credential", "authorization",
  "cookie", "signature", "dsn",
]);
// A compound word such as "newpassword" or "csrfmiddlewaretoken" counts when it ends with one of these.
const SECRET_SUFFIXES = ["password", "passwd", "secret", "token", "apikey", "privatekey", "sessionid", "sessionkey", "cookie", "signature"];
const SECRET_BIGRAMS = new Set([
  "api key", "private key", "access key", "session id", "session key", "database url", "invite code", "reset code",
  "verification code", "update code",
]);

function wordIsSecret(word) {
  return (
    SECRET_EXACT.has(word) ||
    SECRET_SUFFIXES.some((s) => word.endsWith(s)) ||
    word.startsWith("csrf") ||
    word.startsWith("password") ||
    word.startsWith("passwd")
  );
}

// Any word of the key names a secret ("refresh_token", "email_verification_code", "NEWPASSWORD"); a key that is just
// "access" or "refresh" holds a token.
function isSecretKey(key) {
  const words = wordsOf(key);
  if (words.length === 1 && TOKEN_FIELDS.has(words[0])) return true;
  if (words.some(wordIsSecret)) return true;
  return words.some((w, i) => i > 0 && SECRET_BIGRAMS.has(`${words[i - 1]} ${w}`));
}

// The key ENDS in a secret word: a number under it ("otp": 123456) is the secret, while "token_expiry": 300 is not.
function endsInSecret(key) {
  const words = wordsOf(key);
  const last = words[words.length - 1];
  if (last === undefined) return false;
  if (words.length === 1 && TOKEN_FIELDS.has(last)) return true;
  if (wordIsSecret(last)) return true;
  return words.length > 1 && SECRET_BIGRAMS.has(`${words[words.length - 2]} ${last}`);
}

// ---- helpers ---------------------------------------------------------------------------------------------------------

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

// ---- rules: each reads ctx.text and may change it, and add kinds and warnings ----------------------------------------

function originsRule(ctx) {
  const { apiOrigin, webOrigin } = ctx.opts;
  ctx.text = ctx.text.split(apiOrigin).join(API_ORIGIN).split(webOrigin).join("");
}

// The lookbehind keeps the scan linear: a match can only start where a run of token characters starts.
function jwtRule(ctx) {
  const found = substitute(ctx.text, /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]*\.eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]*/g, () => "<jwt>");
  ctx.text = found.text;
  if (found.changed && !TOKEN_FIELDS.has(ctx.keyName)) ctx.kinds.add("jwt");
}

// Everything below a secret-named key is secret; a JWT already masked in access / refresh is the one exception.
function secretKeyRule(ctx) {
  if (ctx.isKey || !ctx.inSecret || ctx.text === "") return;
  if (TOKEN_FIELDS.has(ctx.keyName) && ctx.text === "<jwt>") return;
  ctx.text = "<redacted>";
  ctx.kinds.add("secret-key");
}

function passwordRule(ctx) {
  const found = substitute(ctx.text, /pv-[A-Za-z0-9]{24}/g, () => "<password>");
  ctx.text = found.text;
  if (found.changed) ctx.kinds.add("password");
}

// Credentials that are not ours: bearer and authorization headers, cloud and code-host keys, PEM blocks and
// `scheme://user:password@host`.
const SECRET_PATTERNS = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\bAuthorization\s*:\s*\S+/gi,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bsk-[A-Za-z0-9_-]{20,}/g,
  /-----BEGIN [A-Z ]*(?:PRIVATE KEY|CERTIFICATE)-----[\s\S]*?(?:-----END [A-Z ]*-----|$)/g,
  /\b[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s:@/"']+:[^\s@/"']+@/g,
];

function secretPatternRule(ctx) {
  for (const pattern of SECRET_PATTERNS) {
    const found = substitute(ctx.text, pattern, () => "<redacted>");
    ctx.text = found.text;
    if (found.changed) ctx.kinds.add("secret-pattern");
  }
}

function literalRule(ctx, list, kind) {
  const pattern = literalPattern(list);
  if (!pattern) return;
  const found = substitute(ctx.text, pattern, () => "<redacted>");
  ctx.text = found.text;
  if (found.changed) ctx.kinds.add(kind);
}

// Local part: letters and digits of any script, or a quoted string; domain: a dotted name, or `localhost`.
const EMAIL =
  /(?<![\p{L}\p{N}._%+-])(?:"[^"\s@]{1,64}"|[\p{L}\p{N}._%+-]+)@(?:[\p{L}\p{N}.-]+\.\p{L}{2,}|localhost\b)/giu;

function emailRule(ctx) {
  const allowed = new Set(ctx.opts.allowed.emails.map((e) => e.toLowerCase()));
  const found = substitute(ctx.text, EMAIL, (match) => {
    const lower = match.toLowerCase();
    const domain = lower.slice(lower.lastIndexOf("@") + 1);
    if (domain === SEED_DOMAIN || domain.endsWith(`.${SEED_DOMAIN}`) || allowed.has(lower)) return null;
    return `redacted@${SEED_DOMAIN}`;
  });
  ctx.text = found.text;
  if (found.changed) ctx.kinds.add("email");
}

const H = "[0-9A-Fa-f]{1,4}";
const IPV4 = /(?<![0-9.])(?:\d{1,3}\.){3}\d{1,3}(?![0-9])/g;
const IPV6 = new RegExp(
  `(?<![0-9A-Fa-f:])(?:(?:${H}:){7}${H}|(?:${H}(?::${H}){0,6})?::(?:${H}(?::${H}){0,6})?)(?![0-9A-Fa-f:])`,
  "g"
);

function ipRule(ctx) {
  const allowed = new Set([...LOOPBACK, ...ctx.opts.allowed.ips]);
  const v4 = substitute(ctx.text, IPV4, (match) => (allowed.has(match) ? null : "<ip>"));
  const v6 = substitute(v4.text, IPV6, (match) => (match === "::" || allowed.has(match) ? null : "<ip>"));
  ctx.text = v6.text;
  if (v4.changed || v6.changed) ctx.kinds.add("ip");
}

// Unix home directories are case-sensitive (`/users/` is an ordinary API path); the Windows form is not.
const HOME_PATH = /(?:\/(?:Users|home)\/|\/root\/)[^\s"'/\\]+/g;
const HOME_PATH_WINDOWS = /[A-Za-z]:\\{1,2}[Uu][Ss][Ee][Rr][Ss]\\{1,2}[^\s"'/\\]+/g;

function homePathRule(ctx) {
  const unix = substitute(ctx.text, HOME_PATH, () => "<home>");
  const windows = substitute(unix.text, HOME_PATH_WINDOWS, () => "<home>");
  ctx.text = windows.text;
  if (unix.changed || windows.changed) ctx.kinds.add("home-path");
}

// What a server error page or a debug view leaks (3.0-4b1 review): a Python traceback, the absolute path of a file on a
// server or on a Windows drive, and a server or framework banner. Reported and masked like everything else here. The
// filesystem roots are listed (not "any path that starts with a slash"): the app's own routes are ordinary paths.
const TRACEBACK = /Traceback \(most recent call last\)|File "[^"\n]{1,300}", line \d+/g;

function tracebackRule(ctx) {
  const found = substitute(ctx.text, TRACEBACK, () => "<redacted>");
  ctx.text = found.text;
  if (found.changed) ctx.kinds.add("traceback");
}

const FS_ROOTS = "app|usr|var|opt|etc|srv|tmp|bin|lib|lib64|proc|mnt|sys|run|code|workspace";
const FS_PATH = new RegExp(`(?<![\\w/.:-])/(?:${FS_ROOTS})/[^\\s"'<>]+|(?<![A-Za-z0-9])[A-Za-z]:[\\\\/](?!/)[^\\s"'<>]+`, "g");

function fsPathRule(ctx) {
  const found = substitute(ctx.text, FS_PATH, () => "<redacted>");
  ctx.text = found.text;
  if (found.changed) ctx.kinds.add("fs-path");
}

const BANNER = /\b(?:nginx|gunicorn|Django|Python|CPython|Werkzeug|uvicorn|Apache|WSGIServer|OpenSSL)\/\d[\w.+-]*|\bServer:[ \t]*\S+/g;

function serverBannerRule(ctx) {
  const found = substitute(ctx.text, BANNER, () => "<redacted>");
  ctx.text = found.text;
  if (found.changed) ctx.kinds.add("server-banner");
}

// An origin that is neither the mocked API nor allowed is kept (it may be a public link) and reported. Any scheme of
// the web (case-insensitive) and protocol-relative `//host` count.
const ORIGIN = /(?:\b(?:https?|ftp|wss?):\/\/|(?<![\w:/.])\/\/)[^\s"'/?#)\]>,;]+/gi;

function originRule(ctx) {
  const allowed = new Set([API_ORIGIN, ...ctx.opts.allowed.origins.map((o) => o.toLowerCase())]);
  for (const match of ctx.text.match(ORIGIN) || []) {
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

// Order matters (P-92). One rule per line: the tests prove that removing any line makes one of them fail.
const RULES = [
  { name: "origins", apply: (ctx) => originsRule(ctx) },
  { name: "jwt", apply: (ctx) => jwtRule(ctx) },
  { name: "secret-key", apply: (ctx) => secretKeyRule(ctx) },
  { name: "password", apply: (ctx) => passwordRule(ctx) },
  { name: "secret-pattern", apply: (ctx) => secretPatternRule(ctx) },
  { name: "dummy-secret", apply: (ctx) => literalRule(ctx, ctx.opts.dummySecrets, "dummy-secret") },
  { name: "denylist", apply: (ctx) => literalRule(ctx, ctx.opts.denylist, "denylist") },
  { name: "email", apply: (ctx) => emailRule(ctx) },
  { name: "ip", apply: (ctx) => ipRule(ctx) },
  { name: "home-path", apply: (ctx) => homePathRule(ctx) },
  { name: "traceback", apply: (ctx) => tracebackRule(ctx) },
  { name: "fs-path", apply: (ctx) => fsPathRule(ctx) },
  { name: "server-banner", apply: (ctx) => serverBannerRule(ctx) },
  { name: "origin", apply: (ctx) => originRule(ctx) },
  { name: "timestamp", apply: (ctx) => timestampRule(ctx) },
];

const ENTITIES = { commat: "@", period: ".", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", sol: "/", colon: ":" };

// The string as another reader would see it: compatibility-normalised (a full-width at-sign becomes "@"), without
// zero-width and other format characters, HTML entities and percent escapes decoded.
function folded(text) {
  let out = text;
  // up to three rounds, so a doubly encoded value (`%2540`) is also decoded
  for (let round = 0; round < 3; round += 1) {
    const next = unfold(out);
    if (next === out) break;
    out = next;
  }
  return out;
}

function unfold(text) {
  let out = text.normalize("NFKC").replace(/\p{Cf}/gu, "");
  out = out.replace(/&#(\d+);|&#x([0-9a-f]+);|&([a-z]+);/gi, (match, dec, hex, name) => {
    if (name) return ENTITIES[name.toLowerCase()] || match;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
  try {
    return decodeURIComponent(out);
  } catch (error) {
    return out.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
      try {
        return decodeURIComponent(run);
      } catch (inner) {
        return run;
      }
    });
  }
}

function sanitiseString(text, opts, where) {
  const ctx = { opts, text, kinds: new Set(), warnings: [], ...where };
  for (const rule of RULES) rule.apply(ctx);
  const other = folded(text);
  if (other !== text) {
    const again = { opts, text: other, kinds: new Set(), warnings: [], ...where };
    for (const rule of RULES) rule.apply(again);
    const extra = [...again.kinds].filter((kind) => !ctx.kinds.has(kind));
    extra.forEach((kind) => ctx.kinds.add(kind));
    // what the folded copy found cannot be located in the original: mask the whole string (an origin stays readable)
    if (extra.some((kind) => kind !== "origin")) ctx.text = "<redacted>";
  }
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
    allowed: { origins: allowed.origins || [], emails: allowed.emails || [], ips: allowed.ips || [] },
    denylist: (options && options.denylist) || [],
    dummySecrets: (options && options.dummySecrets) || [],
  };
}

// How a child is named in a path: `.key` for a plain word, `[k<position>]` otherwise or when the key is a finding.
function childPath(at, text, index, hadFinding) {
  return !hadFinding && SAFE_KEY.test(text) && !/^\d+$/.test(text) ? `${at}.${text}` : `${at}[k${index}]`;
}

function sanitise(body, options) {
  const opts = normalise(options);
  const warnings = [];
  const findings = [];
  const seen = new Set();
  for (const list of [opts.dummySecrets, opts.denylist]) {
    if (list.some((literal) => typeof literal === "string" && literal !== "" && literal.length < 6)) {
      warnings.push("a dummy-secret or denylist literal is shorter than 6 characters: it may match ordinary text");
    }
  }

  function report(at, kinds) {
    for (const kind of kinds) {
      const id = `${at}\u0000${kind}`;
      if (seen.has(id)) continue;
      seen.add(id);
      findings.push({ path: at, kind });
    }
  }

  // inSecret: a key above names a secret (every string below is masked). numSecret: a key above, or this one, ends in a
  // secret word (every number below is masked): "token_expiry": 300 is a secret-named key whose number is not a secret.
  function walk(value, at, keyName, inSecret, numSecret) {
    if (typeof value === "string") {
      const result = sanitiseString(value, opts, { path: at, keyName, isKey: false, inSecret });
      report(at, result.kinds);
      warnings.push(...result.warnings);
      return result.text;
    }
    if (typeof value === "number") {
      // a number is a secret below a secret-named key, or directly under a key that ends in a secret word
      if (numSecret) {
        report(at, ["secret-key"]);
        return "<redacted>";
      }
      return value;
    }
    if (Array.isArray(value)) return value.map((item, i) => walk(item, `${at}[${i}]`, keyName, inSecret, numSecret));
    if (value !== null && typeof value === "object") {
      const out = {};
      Object.keys(value).forEach((key, i) => {
        const renamed = sanitiseString(key, opts, { path: at, keyName: null, isKey: true, inSecret: false });
        report(at, renamed.kinds);
        warnings.push(...renamed.warnings);
        if (Object.prototype.hasOwnProperty.call(out, renamed.text)) {
          warnings.push(`${at}: two keys became one after sanitising`);
        }
        Object.defineProperty(out, renamed.text, {
          value: walk(
            value[key],
            childPath(at, renamed.text, i, renamed.kinds.size > 0),
            key,
            inSecret || isSecretKey(key),
            numSecret || endsInSecret(key)
          ),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      });
      return out;
    }
    return value;
  }

  const sanitised = walk(body, "$", null, false, false);
  return { body: sanitised, warnings, findings };
}

// ---- readers -------------------------------------------------------------------------------------------------------

function resolveFromRoot(file) {
  return path.isAbsolute(file) ? file : path.join(ROOT, file);
}

const SECRET_NAME = /SECRET|PASSWORD|TOKEN|KEY|SALT|DSN/;
// Variables that name a secret but hold a link or a rate limit (FRONTEND_URL_FOR_RESET_PASSWORD, *_THROTTLE_*).
const NOT_A_SECRET_NAME = /(^|_)(URL|THROTTLE|RATE)(_|$)/;

// The values of the committed preview env's secret-like variables, chosen by variable name, not by what the value
// looks like.
function readDummySecrets(envFile = "ops/preview/preview.env") {
  const secrets = [];
  for (const line of fs.readFileSync(resolveFromRoot(envFile), "utf8").split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const name = match[1].toUpperCase();
    if (!SECRET_NAME.test(name) || NOT_A_SECRET_NAME.test(name)) continue;
    const value = match[2].replace(/^(["'])(.*)\1$/, "$2");
    if (value !== "" && !secrets.includes(value)) secrets.push(value);
  }
  return secrets;
}

// One literal per line of a private file outside git (SHOONYA_FIXTURE_DENYLIST). Unset: no list. Set but unreadable:
// an error, because a check that silently does nothing is worse than none. Nothing here prints the file's content.
function readDenylist(file = process.env.SHOONYA_FIXTURE_DENYLIST) {
  if (file === undefined || file === "") return [];
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    throw new Error("SHOONYA_FIXTURE_DENYLIST is set but the file cannot be read");
  }
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
}

module.exports = { sanitise, readDummySecrets, readDenylist, childPath, isSecretKey, RULES, SEED_DOMAIN };
