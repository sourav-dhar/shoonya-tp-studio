// Tests of scripts/fixtures/sanitise.js: what a recorded response may contain before it is committed.
//   npm run test:scripts
// Samples that look like forbidden data are assembled here at run time, so a plain grep of the repository finds none.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { sanitise, readDummySecrets, readDenylist } = require("./sanitise");

const SEED_EMAIL = "owner@preview.shoonya.invalid";
const ANCHOR = "2026-12-12T09:00:00Z";

const jwt = () => ["eyJa", "eyJb", "c"].join(".");
const password = () => "pv-" + "A".repeat(24);
const foreignEmail = () => ["a", "b.example"].join("@");
const internalIp = () => "10." + "1.2.3";
const homePath = () => ["/Us", "ers/", "someone/"].join("");
const foreignOrigin = () => "https://" + "example.org";
const DUMMY = "preview-only-literal-1";
const DENIED = "Some-Host";

function sanitiseCopy(body, opts) {
  const before = JSON.stringify(body);
  const out = sanitise(body, opts);
  assert.equal(JSON.stringify(body), before, "the input must stay untouched");
  return out;
}

test("the API origin becomes http://api.test", () => {
  const { body, findings } = sanitiseCopy({ photo: "http://localhost:8010/media/x.png" });
  assert.deepEqual(body, { photo: "http://api.test/media/x.png" });
  assert.deepEqual(findings, []);
});

test("another API origin can be given", () => {
  const { body } = sanitiseCopy({ a: "http://localhost:9999/x" }, { apiOrigin: "http://localhost:9999" });
  assert.deepEqual(body, { a: "http://api.test/x" });
});

test("the seed frontend origin becomes root-relative", () => {
  const { body, findings } = sanitiseCopy({
    a: "http://localhost:3010/logo192.png",
    b: "http://localhost:3010/#/projects/7",
  });
  assert.deepEqual(body, { a: "/logo192.png", b: "/#/projects/7" });
  assert.deepEqual(findings, []);
});

test("JWT strings are masked", () => {
  const { body, findings } = sanitiseCopy({ note: jwt() });
  assert.deepEqual(body, { note: "<jwt>" });
  assert.deepEqual(findings, [{ path: "$.note", kind: "jwt" }]);
});

test("tokens in access and refresh are masked without a finding", () => {
  const { body, findings } = sanitiseCopy({ access: jwt(), refresh: jwt() });
  assert.deepEqual(body, { access: "<jwt>", refresh: "<jwt>" });
  assert.deepEqual(findings, []);
});

test("a JWT anywhere else is a finding", () => {
  const { findings } = sanitiseCopy({ list: [{ access_note: "see " + jwt() }] });
  assert.deepEqual(findings, [{ path: "$.list[0].access_note", kind: "jwt" }]);
});

test("a timestamp after the anchor plus one day becomes the anchor and is reported", () => {
  const { body, warnings, findings } = sanitiseCopy({ updated: "2026-12-19T10:22:11.123456Z" });
  assert.deepEqual(body, { updated: ANCHOR });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^\$\.updated: 2026-12-19T10:22:11\.123456Z after .+, set to the anchor$/);
  assert.deepEqual(findings, []);
});

test("a timestamp up to the anchor plus one day is kept by default", () => {
  const { body, warnings } = sanitiseCopy({ a: "2026-12-12T08:00:00Z", b: "2026-12-13T09:00:00Z", c: "2026-12-13" });
  assert.deepEqual(body, { a: "2026-12-12T08:00:00Z", b: "2026-12-13T09:00:00Z", c: "2026-12-13" });
  assert.deepEqual(warnings, []);
});

test("a date up to FIXED_NOW plus one day is kept when limit is given", () => {
  const limit = "2026-12-16T04:30:00Z";
  const { body, warnings } = sanitiseCopy(
    { a: "2026-12-15", b: "2026-12-15T23:59:00Z", c: "2026-12-19T00:00:00Z" },
    { limit }
  );
  assert.deepEqual(body, { a: "2026-12-15", b: "2026-12-15T23:59:00Z", c: ANCHOR });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^\$\.c: 2026-12-19T00:00:00Z after 2026-12-16T04:30:00Z, set to the anchor$/);
});

test("a late date-only string becomes the anchor date", () => {
  const { body } = sanitiseCopy({ day: "2026-12-30" });
  assert.deepEqual(body, { day: "2026-12-12" });
});

test("an embedded Python timestamp is rewritten", () => {
  const { body } = sanitiseCopy({ name: "Payment Report x 2026-12-19 10:22:11.5" });
  assert.deepEqual(body, { name: "Payment Report x 2026-12-12T09:00:00Z" });
});

test("a timestamp with an offset is compared as an instant", () => {
  // 2026-12-16T09:59:00+05:30 is 04:29 UTC: before the limit. 10:01+05:30 is 04:31 UTC: after.
  const { body } = sanitiseCopy(
    { before: "2026-12-16T09:59:00+05:30", after: "2026-12-16T10:01:00+05:30" },
    { limit: "2026-12-16T04:30:00Z" }
  );
  assert.deepEqual(body, { before: "2026-12-16T09:59:00+05:30", after: ANCHOR });
});

test("password: the generated format is masked and reported", () => {
  const { body, findings } = sanitiseCopy({ note: `login with ${password()} now` });
  assert.deepEqual(body, { note: "login with <password> now" });
  assert.deepEqual(findings, [{ path: "$.note", kind: "password" }]);
});

test("secret-key: values of secret-named keys are masked and reported", () => {
  for (const [key, value] of [
    ["password", "x"],
    ["api_key", "x"],
    ["new_password", "x"],
    ["refresh_token", "x"],
    ["invite_code", "seedinvite0001"],
    ["email_verification_code", "123456"],
    ["password_update_code", "abc"],
    ["otp", "123456"],
    ["accessToken", "x"],
  ]) {
    const { body, findings } = sanitiseCopy({ inner: { [key]: value } });
    assert.deepEqual(body, { inner: { [key]: "<redacted>" } }, key);
    assert.deepEqual(findings, [{ path: `$.inner.${key}`, kind: "secret-key" }], key);
  }
});

test("secret-key: an empty value, a non-string value and a harmless key are not findings", () => {
  const harmless = { password: "", token_count: 3, tokens_used: "y", id: "z", has_password: true, token_expiry: 300, token: null, key: "k" };
  const { body, findings } = sanitiseCopy(harmless);
  assert.deepEqual(body, harmless);
  assert.deepEqual(findings, []);
});

test("email: an address outside the seed domain is masked and reported", () => {
  const { body, findings } = sanitiseCopy({ contact: `write to ${foreignEmail()}.` });
  assert.deepEqual(body, { contact: `write to redacted@preview.shoonya.invalid.` });
  assert.deepEqual(findings, [{ path: "$.contact", kind: "email" }]);
});

test("email: the seed domain and its subdomains are not findings", () => {
  const { body, findings } = sanitiseCopy({ a: SEED_EMAIL, b: "x@media.preview.shoonya.invalid" });
  assert.deepEqual(body, { a: SEED_EMAIL, b: "x@media.preview.shoonya.invalid" });
  assert.deepEqual(findings, []);
});

test("email: a look-alike of the seed domain is a finding", () => {
  const lookalike = "x@evil-preview.shoonya.invalid";
  const { findings } = sanitiseCopy({ a: lookalike });
  assert.deepEqual(findings, [{ path: "$.a", kind: "email" }]);
});

test("email: an address in allowed.emails is kept", () => {
  const address = foreignEmail();
  const { body, findings } = sanitiseCopy({ a: address }, { allowed: { origins: [], emails: [address.toUpperCase()] } });
  assert.deepEqual(body, { a: address });
  assert.deepEqual(findings, []);
});

test("ip: an address other than loopback is masked and reported", () => {
  const { body, findings } = sanitiseCopy({ host: `at ${internalIp()}` });
  assert.deepEqual(body, { host: "at <ip>" });
  assert.deepEqual(findings, [{ path: "$.host", kind: "ip" }]);
});

test("ip: loopback is not a finding", () => {
  const { body, findings } = sanitiseCopy({ a: "127.0.0.1", b: "0.0.0.0" });
  assert.deepEqual(body, { a: "127.0.0.1", b: "0.0.0.0" });
  assert.deepEqual(findings, []);
});

test("home-path: a home directory is masked and reported", () => {
  const { body, findings } = sanitiseCopy({ file: `${homePath()}Workspace/key` });
  assert.equal(body.file, "<home>/Workspace/key");
  assert.deepEqual(findings, [{ path: "$.file", kind: "home-path" }]);
  const windows = sanitiseCopy({ file: ["C:", "Users", "someone", "x"].join("\\") });
  assert.deepEqual(windows.findings, [{ path: "$.file", kind: "home-path" }]);
});

test("origin: an unknown origin is reported and kept; api.test and allowed origins are not findings", () => {
  const { body, findings } = sanitiseCopy({ link: `${foreignOrigin()}/page` });
  assert.deepEqual(body, { link: `${foreignOrigin()}/page` });
  assert.deepEqual(findings, [{ path: "$.link", kind: "origin" }]);
  const quiet = sanitiseCopy(
    { a: "http://api.test/x", b: `${foreignOrigin()}/page` },
    { allowed: { origins: [foreignOrigin()], emails: [] } }
  );
  assert.deepEqual(quiet.findings, []);
});

test("dummy-secret: a value of the committed dummy secrets is masked and reported", () => {
  const { body, findings } = sanitiseCopy({ note: `the ${DUMMY}!` }, { dummySecrets: [DUMMY] });
  assert.deepEqual(body, { note: "the <redacted>!" });
  assert.deepEqual(findings, [{ path: "$.note", kind: "dummy-secret" }]);
});

test("denylist: a private literal is masked case-insensitively and reported", () => {
  const { body, findings } = sanitiseCopy({ note: `on ${DENIED.toLowerCase()} today` }, { denylist: [DENIED] });
  assert.deepEqual(body, { note: "on <redacted> today" });
  assert.deepEqual(findings, [{ path: "$.note", kind: "denylist" }]);
});

test("an empty literal in the lists is ignored", () => {
  const { body, findings } = sanitiseCopy({ note: "plain" }, { dummySecrets: [""], denylist: [""] });
  assert.deepEqual(body, { note: "plain" });
  assert.deepEqual(findings, []);
});

test("object keys are sanitised too", () => {
  const { body, findings } = sanitiseCopy({ [foreignEmail()]: 1, fine: { [password()]: 2 } });
  assert.deepEqual(body, { "redacted@preview.shoonya.invalid": 1, fine: { "<password>": 2 } });
  assert.deepEqual(findings, [
    { path: "$", kind: "email" },
    { path: "$.fine", kind: "password" },
  ]);
});

test("one finding per path and kind, however many keys or matches", () => {
  const { findings } = sanitiseCopy({
    [foreignEmail()]: 1,
    ["z@" + "other.example"]: 2,
    list: [`${internalIp()} and ${["10.", "9.8.7"].join("")}`],
  });
  assert.deepEqual(findings, [
    { path: "$", kind: "email" },
    { path: "$.list[0]", kind: "ip" },
  ]);
});

test("findings never print a value, not even through a path", () => {
  const key = foreignEmail();
  const { findings } = sanitiseCopy({ [key]: { inner: password() } });
  assert.equal(JSON.stringify(findings).includes(key), false);
  assert.equal(JSON.stringify(findings).includes("pv-"), false);
  assert.deepEqual(findings, [
    { path: "$", kind: "email" },
    { path: "$[k0].inner", kind: "password" },
  ]);
});

test("two keys that become one are reported as a warning", () => {
  const { body, warnings } = sanitiseCopy({ [foreignEmail()]: 1, ["z@" + "other.example"]: 2 });
  assert.deepEqual(Object.keys(body), ["redacted@preview.shoonya.invalid"]);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^\$: two keys became one/);
});

test("a string may be hit by several rules", () => {
  const input = `${foreignEmail()} ${internalIp()} ${password()}`;
  const { body, findings } = sanitiseCopy({ a: input });
  assert.deepEqual(body, { a: "redacted@preview.shoonya.invalid <ip> <password>" });
  assert.deepEqual(
    findings.map((f) => f.kind).sort(),
    ["email", "ip", "password"]
  );
});

test("clean data passes unchanged, and sanitising twice changes nothing", () => {
  const body = {
    id: 7,
    name: "Kokborok QA review (seed)",
    ok: true,
    nothing: null,
    owner: SEED_EMAIL,
    when: "2026-12-12T09:00:00Z",
    list: [1, "two", { three: 3 }],
    link: "http://api.test/media/x.png",
  };
  const once = sanitiseCopy(body);
  assert.deepEqual(once.body, body);
  assert.deepEqual(once.findings, []);
  assert.deepEqual(once.warnings, []);
  const masked = sanitiseCopy({ a: `${foreignEmail()} ${internalIp()} ${jwt()}` });
  const twice = sanitiseCopy(masked.body);
  assert.deepEqual(twice.body, masked.body);
  assert.deepEqual(twice.findings, []);
});

// ---- property test -------------------------------------------------------------------------------------------

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SAFE_KEYS = ["alpha", "beta", "gamma", "delta", "items", "name", "count", "status", "title", "size"];
const SAFE_WORDS = ["hello", "some text", "Kokborok", "ok", "Tripura", "a longer sentence here"];

function randomTree(rand, depth) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const roll = rand();
  if (depth <= 0 || roll < 0.3) return roll < 0.15 ? pick(SAFE_WORDS) : Math.floor(rand() * 10000);
  if (roll < 0.6) return Array.from({ length: 1 + Math.floor(rand() * 3) }, () => randomTree(rand, depth - 1));
  const out = {};
  const count = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < count; i += 1) out[pick(SAFE_KEYS) + i] = randomTree(rand, depth - 1);
  return out;
}

// Every container of the tree with its path, so a sample can be planted at a random place.
function containers(node, nodePath, out = []) {
  if (Array.isArray(node)) {
    out.push({ node, path: nodePath });
    node.forEach((item, i) => containers(item, `${nodePath}[${i}]`, out));
  } else if (node && typeof node === "object") {
    out.push({ node, path: nodePath });
    for (const key of Object.keys(node)) containers(node[key], `${nodePath}.${key}`, out);
  }
  return out;
}

const SAMPLES = [
  { kind: "jwt", make: jwt },
  { kind: "password", make: password },
  { kind: "email", make: foreignEmail },
  { kind: "ip", make: internalIp },
  { kind: "home-path", make: homePath },
  { kind: "origin", make: foreignOrigin, kept: true },
  { kind: "dummy-secret", make: () => DUMMY },
  { kind: "denylist", make: () => DENIED },
];

test("every forbidden sample is masked and reported, wherever it sits", () => {
  const rand = mulberry32(20261219);
  const opts = { dummySecrets: [DUMMY], denylist: [DENIED] };
  for (let n = 0; n < 200; n += 1) {
    const root = { top: randomTree(rand, 4), other: randomTree(rand, 3) };
    const spots = containers(root, "$");
    const spot = spots[Math.floor(rand() * spots.length)];
    const sample = SAMPLES[n % SAMPLES.length];
    const text = sample.make();
    const where = ["value", "inside", "key", "secret-key"][Math.floor(rand() * 4)];
    let expected;
    if (where === "secret-key") {
      // a secret-named key holds the sample as its value
      const key = ["password", "api_key", "refresh_token"][Math.floor(rand() * 3)];
      const holder = spot.node;
      if (Array.isArray(holder)) holder.push({ [key]: text });
      else holder[key] = text;
      const at = Array.isArray(holder) ? `${spot.path}[${holder.length - 1}].${key}` : `${spot.path}.${key}`;
      expected = [{ path: at, kinds: ["secret-key", ...(sample.kind === "jwt" ? ["jwt"] : [])] }];
      // a secret key masks its whole value: the sample inside it must be gone as well
      const out = sanitise(root, opts);
      assert.equal(JSON.stringify(out.body).includes(text), false, `${sample.kind} in a secret key (${n})`);
      assert.deepEqual(
        out.findings.map((f) => f.path).sort(),
        expected.flatMap((e) => e.kinds.map(() => e.path)).sort(),
        `${sample.kind} in a secret key (${n})`
      );
      assert.ok(out.findings.some((f) => f.kind === "secret-key"), `secret-key reported (${n})`);
      continue;
    }
    if (where === "key") {
      if (Array.isArray(spot.node)) spot.node.push({ [text]: 1 });
      else spot.node[text] = 1;
      expected = { path: Array.isArray(spot.node) ? `${spot.path}[${spot.node.length - 1}]` : spot.path, kind: sample.kind };
    } else if (where === "inside") {
      const value = `before ${text} after`;
      if (Array.isArray(spot.node)) spot.node.push(value);
      else spot.node.planted = value;
      const at = Array.isArray(spot.node) ? `${spot.path}[${spot.node.length - 1}]` : `${spot.path}.planted`;
      expected = { path: at, kind: sample.kind };
    } else {
      if (Array.isArray(spot.node)) spot.node.push(text);
      else spot.node.planted = text;
      const at = Array.isArray(spot.node) ? `${spot.path}[${spot.node.length - 1}]` : `${spot.path}.planted`;
      expected = { path: at, kind: sample.kind };
    }
    const out = sanitise(root, opts);
    if (!sample.kept) {
      assert.equal(JSON.stringify(out.body).includes(text), false, `${sample.kind} survived (${n}, ${where})`);
    }
    assert.equal(out.findings.length, 1, `${sample.kind} findings (${n}, ${where}): ${JSON.stringify(out.findings)}`);
    assert.equal(out.findings[0].kind, expected.kind, `${sample.kind} kind (${n}, ${where})`);
    assert.equal(out.findings[0].path, expected.path, `${sample.kind} path (${n}, ${where})`);
  }
});

// ---- readers ---------------------------------------------------------------------------------------------------

function tempFile(name, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "san-"));
  const file = path.join(dir, name);
  fs.writeFileSync(file, text);
  return file;
}

test("readDummySecrets reads the preview env", () => {
  const file = tempFile("env", "# a comment\nSECRET_KEY=s1\nDB_PASSWORD=p1\nDB_HOST=db\n\nOTHER=x\n");
  assert.deepEqual(readDummySecrets(file), ["s1", "p1"]);
});

test("readDummySecrets skips links and rate limits by their variable name, and keeps any other secret-like name", () => {
  const file = tempFile(
    "env",
    [
      "FRONTEND_URL_FOR_RESET_PASSWORD=http://localhost:3010/x",
      "PASSWORD_CHANGE_THROTTLE_MINUTE=1000/min",
      "SECRET_KEY_RESET_PASSWORD=abc",
      "API_TOKEN=tok123",
      "DB_SALT=salty",
      "SENTRY_DSN=dsn-value",
      "API_KEY_RATE=5",
      "SECRET_URL=zz",
      "SECRET_KEY=http://looks-like-a-url",
      "DEBUG=true",
    ].join("\n")
  );
  assert.deepEqual(readDummySecrets(file), ["abc", "tok123", "salty", "dsn-value", "http://looks-like-a-url"]);
});

test("readDummySecrets finds the committed preview env's secrets", () => {
  const secrets = readDummySecrets();
  assert.ok(secrets.length >= 3, "SECRET_KEY, SECRET_KEY_RESET_PASSWORD and DB_PASSWORD are there");
  for (const secret of secrets) assert.ok(secret.length >= 8, "a secret of the committed env is long");
});

test("readDenylist ignores comments and blanks and returns [] when unset", () => {
  const file = tempFile("deny.txt", "# private\n\nFirst-Literal\n  second literal  \n#x\n");
  assert.deepEqual(readDenylist(file), ["First-Literal", "second literal"]);
  assert.deepEqual(readDenylist(undefined), []);
  assert.deepEqual(readDenylist(""), []);
});

test("readDenylist throws when it is set but the file cannot be read, and the error names the variable only", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "san-"));
  for (const bad of [path.join(dir, "no-such-file"), dir]) {
    assert.throws(
      () => readDenylist(bad),
      (error) => {
        assert.equal(error.message, "SHOONYA_FIXTURE_DENYLIST is set but the file cannot be read");
        assert.equal(error.message.includes(dir), false);
        return true;
      }
    );
  }
});

test("readDenylist reads SHOONYA_FIXTURE_DENYLIST by default", () => {
  const file = tempFile("deny.txt", "Env-Literal\n");
  const before = process.env.SHOONYA_FIXTURE_DENYLIST;
  process.env.SHOONYA_FIXTURE_DENYLIST = file;
  try {
    assert.deepEqual(readDenylist(), ["Env-Literal"]);
  } finally {
    if (before === undefined) delete process.env.SHOONYA_FIXTURE_DENYLIST;
    else process.env.SHOONYA_FIXTURE_DENYLIST = before;
  }
});

// ---- secret-named keys: the whole subtree, numbers, many spellings (review round 1) ---------------------------------

test("secret-key: every secret-like name is masked, in any spelling", () => {
  const names = [
    "password", "PASSWORD", "Password", "NEWPASSWORD", "new_password", "newPassword", "oldPassword", "passwd", "pwd", "pass",
    "secret", "secretKey", "SECRET_KEY", "token", "accessToken", "refresh_token", "csrftoken", "csrf_token", "csrfmiddlewaretoken",
    "apiKey", "APIKEY", "API_KEY", "api-key", "private_key", "otp", "pin", "authorization", "Authorization", "cookie", "set-cookie",
    "csrf", "CSRF_KEY", "sessionid", "sessionId", "session_key", "credentials", "signature", "dsn", "database_url", "access", "refresh",
    "invite_code", "inviteCode", "reset_code", "resetCode", "verification_code", "email_verification_code", "update_code",
  ];
  for (const name of names) {
    const { body, findings } = sanitiseCopy({ [name]: "value-123456" });
    assert.deepEqual(Object.values(body), ["<redacted>"], name);
    assert.deepEqual(findings.map((f) => f.kind), ["secret-key"], name);
  }
});

test("secret-key: everything below a secret-named key is masked and reported", () => {
  const { body, findings } = sanitiseCopy({
    password: { value: "hunter2" },
    token: [{ v: "hunter2" }, "second", 7],
    credentials: { nested: { deeper: ["x", { y: 12 }] }, ok: true, none: null },
  });
  assert.deepEqual(body, {
    password: { value: "<redacted>" },
    token: [{ v: "<redacted>" }, "<redacted>", "<redacted>"],
    credentials: { nested: { deeper: ["<redacted>", { y: "<redacted>" }] }, ok: true, none: null },
  });
  assert.deepEqual(
    findings.map((f) => f.path),
    ["$.password.value", "$.token[0].v", "$.token[1]", "$.token[2]", "$.credentials.nested.deeper[0]", "$.credentials.nested.deeper[1].y"]
  );
});

test("secret-key: a number is a secret when its key ends in a secret word", () => {
  for (const [key, value] of [["otp", 123456], ["pin", 1234], ["password", 5], ["api_key", 99], ["secret", 1], ["new_password", 2], ["token", 3]]) {
    const { body, findings } = sanitiseCopy({ [key]: value });
    assert.deepEqual(Object.values(body), ["<redacted>"], key);
    assert.deepEqual(findings, [{ path: `$.${key}`, kind: "secret-key" }], key);
  }
  const keep = { has_password: true, token_expiry: 300, token_count: 3, otp_enabled: true, pinned: 4, password_set: false, ok: 12 };
  const { body, findings } = sanitiseCopy(keep);
  assert.deepEqual(body, keep);
  assert.deepEqual(findings, []);
});

test("secret-key: access and refresh hold opaque tokens; a masked JWT there is not a finding", () => {
  assert.deepEqual(sanitiseCopy({ access: "opaque-token-value", refresh: "x" }).findings.map((f) => f.kind), ["secret-key", "secret-key"]);
  assert.deepEqual(sanitiseCopy({ access: jwt(), refresh: jwt() }).findings, []);
});

// ---- time-boxed: no input makes a rule blow up -------------------------------------------------------------------------

test("no rule takes a second on a hostile 200 KB string", () => {
  const big = 200000;
  const inputs = {
    "a run": "a".repeat(big),
    "a run around an at-sign": "a".repeat(big / 2) + "@" + "a".repeat(big / 2),
    "a run of eyJ": "eyJ".repeat(big / 6),
    "dotted digits": "1.".repeat(big / 2),
    "colon pairs": "a:".repeat(big / 2),
    "dots": ".".repeat(big),
    "slashes": "//".repeat(big / 2),
    "scheme": "http://".repeat(big / 14),
    "percent": "%".repeat(big),
    "pem": "-----BEGIN " + "PRIVATE KEY-----" + "x".repeat(big),
    "credentials in a url": "a://" + "b:".repeat(big / 4),
    "entities": "&#".repeat(big / 2),
  };
  for (const [name, text] of Object.entries(inputs)) {
    const started = process.hrtime.bigint();
    sanitise({ value: text });
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    assert.ok(ms < 1000, `${name}: ${ms.toFixed(0)} ms`);
  }
});

test("the lookbehinds keep ordinary addresses and tokens matching", () => {
  for (const address of [["a.b", "c.example"], ["x_a.b+c", "d.example"], ["first.last", "sub.example.co"]].map((p) => p.join("@"))) {
    assert.deepEqual(sanitiseCopy({ a: `mail ${address}.` }).findings, [{ path: "$.a", kind: "email" }], address);
  }
  assert.deepEqual(sanitiseCopy({ a: `x ${jwt()} y` }).findings, [{ path: "$.a", kind: "jwt" }]);
});

// ---- the second pass: other spellings of the same thing --------------------------------------------------------------------

test("a folded copy catches other spellings of an address", () => {
  const user = "user";
  const host = "gmail.com";
  const spellings = {
    "percent-encoded": `${user}%40${host}`,
    "encoded twice": `${user}%2540${host}`,
    "decimal entity": `${user}&#64;${host}`,
    "hex entity": `${user}&#x40;${host}`,
    "named entity": `${user}&commat;${host}`,
    "full-width at-sign": `${user}\uFF20${host}`,
    "zero-width space inside": `us\u200Be\u200Dr@${host}`,
    "zero-width space inside the host": `${user}@gma\u200Bil.com`,
    "non-latin local part": `\u044E\u0437\u0435\u0440@${host}`,
    "quoted local part": `"${user}"@${host}`,
    "no dot in the host": `${user}@localhost`,
  };
  for (const [name, text] of Object.entries(spellings)) {
    const { body, findings } = sanitiseCopy({ a: text });
    assert.deepEqual(findings, [{ path: "$.a", kind: "email" }], name);
    assert.equal(JSON.stringify(body).includes(user + "%40"), false, name);
    assert.equal(body.a.includes("gmail"), false, `${name} is masked, not kept`);
  }
  // the seed domain stays fine in every spelling
  assert.deepEqual(sanitiseCopy({ a: "owner%40preview.shoonya.invalid" }).findings, []);
});

test("a folded copy catches an encoded origin, an encoded home path and an encoded password", () => {
  assert.deepEqual(sanitiseCopy({ a: "http%3A%2F%2Fexample.org%2Fx" }).findings, [{ path: "$.a", kind: "origin" }]);
  assert.deepEqual(sanitiseCopy({ a: "%2FUsers%2Fsomeone" }).findings, [{ path: "$.a", kind: "home-path" }]);
  assert.deepEqual(sanitiseCopy({ a: `pv%2D${"A".repeat(24)}` }).findings, [{ path: "$.a", kind: "password" }]);
  // an invisible character in the middle of a password
  assert.deepEqual(sanitiseCopy({ a: `pv-${"A".repeat(12)}\u200B${"A".repeat(12)}` }).findings, [{ path: "$.a", kind: "password" }]);
  // a lone percent sign is not an error
  assert.deepEqual(sanitiseCopy({ a: "100% sure, 50%2 and %zz" }).findings, []);
});

test("ip: addresses in more spellings, IPv6 included", () => {
  for (const [name, text] of Object.entries({
    "between underscores": `x_${internalIp()}_y`,
    "after a colon": `host:${internalIp()}`,
    "short IPv6": "2001:db8::1",
    "IPv6 loopback": "::1",
    "full IPv6": "2001:0db8:0000:0000:0000:0000:0000:0001",
    "IPv6 in a sentence": "peer fe80::1ff:fe23:4567:890a is up",
  })) {
    assert.deepEqual(sanitiseCopy({ a: text }).findings, [{ path: "$.a", kind: "ip" }], name);
  }
  for (const text of ["2026-12-15T10:00:00.123456Z", "time 10:30:45 ok", "v1.2.3", "1.2.3", "12:30", ["12345", 1, 2, 3].join("."), [9, 1, 2, 3333].join(".")]) {
    assert.deepEqual(sanitiseCopy({ a: text }).findings, [], text);
  }
});

test("ip: an address in allowed.ips is kept", () => {
  const version = ["1", "2", "3", "4"].join(".");
  assert.deepEqual(sanitiseCopy({ a: version }).findings, [{ path: "$.a", kind: "ip" }]);
  const quiet = sanitiseCopy({ a: version }, { allowed: { origins: [], emails: [], ips: [version] } });
  assert.deepEqual(quiet.findings, []);
  assert.deepEqual(quiet.body, { a: version });
});

test("home-path: other spellings of a home directory", () => {
  for (const [name, text] of Object.entries({
    "lower-case drive": ["c:", "users", "someone"].join("\\"),
    "doubled backslashes": ["C:", "", "Users", "", "someone"].join("\\"),
    "upper-case folder": ["D:", "USERS", "someone"].join("\\"),
    "root": ["/ro", "ot/", "x"].join(""),
    "home": ["/ho", "me/", "someone"].join(""),
  })) {
    assert.deepEqual(sanitiseCopy({ a: text }).findings, [{ path: "$.a", kind: "home-path" }], name);
  }
  // `/users/` of the API is an ordinary path
  assert.deepEqual(sanitiseCopy({ a: "http://api.test/users/account/me/fetch/" }).findings, []);
});

test("origin: schemes in any case, protocol-relative and other schemes", () => {
  for (const [name, text] of Object.entries({
    "upper-case scheme": "HTTPS://" + "Example.org/x",
    "protocol-relative": "//" + "example.org/x",
    "ftp": "ftp://" + "example.org/x",
    "websocket": "wss://" + "example.org/x",
  })) {
    assert.deepEqual(sanitiseCopy({ a: `see ${text}` }).findings, [{ path: "$.a", kind: "origin" }], name);
  }
  for (const text of ["http://api.test/x", "/projects//x", "a//b", "see (http://api.test) now"]) {
    assert.deepEqual(sanitiseCopy({ a: text }).findings, [], text);
  }
});

test("secret-pattern: credentials that are not ours", () => {
  const samples = {
    "bearer token": "Bearer " + "abcdefgh12345678",
    "authorization header": "Authorization: " + "Basic dXNlcjpwdw==",
    "cloud access key": "AKI" + "A" + "ABCDEFGHIJKLMNOP",
    "code host token": "gh" + "p_" + "A".repeat(30),
    "api secret": "s" + "k-" + "B".repeat(30),
    "pem block": "-----BEGIN " + "RSA PRIVATE KEY-----\nabcdef\n-----END RSA PRIVATE KEY-----",
    "password in a url": "post" + "gres://" + "user:" + "pw" + "@" + "db.example.org/main",
  };
  for (const [name, text] of Object.entries(samples)) {
    const { body, findings } = sanitiseCopy({ a: `x ${text} y` });
    assert.ok(findings.some((f) => f.kind === "secret-pattern"), name);
    assert.equal(JSON.stringify(body).includes(text.slice(0, 12)), false, `${name} is masked`);
  }
  assert.deepEqual(sanitiseCopy({ a: "Bearer tokens are fine" }).findings, []);
});

// ---- what a report may print ---------------------------------------------------------------------------------------------------

test("a key that is not a plain word is shown by its position in paths and warnings", () => {
  const long = "k".repeat(41);
  for (const key of ["12345", "kok-text", "has space", long, "GET /projects/?a=1"]) {
    const { findings, warnings } = sanitiseCopy({ [key]: { inner: password(), when: "2026-12-30T00:00:00Z" } });
    assert.deepEqual(findings, [{ path: "$[k0].inner", kind: "password" }], key);
    assert.match(warnings[0], /^\$\[k0\]\.when: /, key);
    assert.equal(JSON.stringify([findings, warnings]).includes(key), false, key);
  }
  assert.deepEqual(sanitiseCopy({ plain_key_1: { inner: password() } }).findings, [{ path: "$.plain_key_1.inner", kind: "password" }]);
});

test("a dummy-secret or denylist literal shorter than 6 characters is warned about", () => {
  assert.match(sanitiseCopy({}, { denylist: ["ab"] }).warnings[0], /shorter than 6 characters/);
  assert.match(sanitiseCopy({}, { dummySecrets: ["abcde"] }).warnings[0], /shorter than 6 characters/);
  assert.deepEqual(sanitiseCopy({}, { denylist: ["abcdef"], dummySecrets: [""] }).warnings, []);
});

test("sanitise throws on a value nested too deeply instead of passing it", () => {
  let deep = "x";
  for (let i = 0; i < 100000; i += 1) deep = [deep];
  assert.throws(() => sanitise(deep), RangeError);
});

// ---- what a server error page or a debug view leaks (3.0-4b1 review): reported, masked, never written ----------------

test("traceback: a Python traceback is reported and masked", () => {
  const head = ["Trace", "back (most recent call last):"].join("");
  for (const [name, text] of Object.entries({
    header: `${head}\n  File "x", line 3, in view`,
    "a frame alone": `  File "${["/ap", "p/backend/views.py"].join("")}", line 41, in get`,
  })) {
    const { body, findings } = sanitiseCopy({ detail: text });
    assert.ok(findings.some((f) => f.path === "$.detail" && f.kind === "traceback"), name);
    assert.equal(body.detail.includes("line 3") || body.detail.includes("line 41"), false, `${name}: masked`);
  }
  assert.deepEqual(sanitiseCopy({ detail: "File not found, line of work" }).findings, []);
});

test("fs-path: an absolute filesystem path of a server or a Windows drive is reported and masked", () => {
  for (const [name, text] of Object.entries({
    app: ["/ap", "p/backend/x.py"].join(""),
    usr: ["/us", "r/lib/python3.7/site.py"].join(""),
    var: ["/va", "r/log/x"].join(""),
    opt: ["/op", "t/x/y"].join(""),
    "drive, backslash": ["C:", "Windows", "System32"].join("\\"),
    "drive, slash": ["D:", "data", "x.csv"].join("/"),
    "inside a sentence": `error in ${["/ap", "p/backend/x.py"].join("")} at load`,
  })) {
    const { body, findings } = sanitiseCopy({ a: text });
    assert.deepEqual(findings, [{ path: "$.a", kind: "fs-path" }], name);
    assert.ok(!/(backend|lib|log|System32|data)/.test(body.a.replace(/error in|at load/g, "")), `${name}: masked`);
  }
  // ordinary API paths and URLs are not filesystem paths
  for (const ok of ["/projects/1/", "/data/instances/5", "/media/a.png", "http://api.test/app/x", "/users/account/me/fetch/", "see page 3: /help", "note:/x"]) {
    assert.deepEqual(sanitiseCopy({ a: ok }).findings, [], ok);
  }
});

test("server-banner: a server or framework version banner is reported and masked", () => {
  for (const text of ["nginx/1.18.0", "gunicorn/20.1.0", "Django/3.2.4", "Python/3.7.9", "Server: nginx", "built with Werkzeug/2.0.1"]) {
    const { body, findings } = sanitiseCopy({ a: text });
    assert.deepEqual(findings, [{ path: "$.a", kind: "server-banner" }], text);
    assert.ok(!/\d/.test(body.a) || /<redacted>/.test(body.a), `${text}: masked`);
  }
  for (const ok of ["Django is a framework", "Python and nginx", "the server is busy", "version 3.2"]) {
    assert.deepEqual(sanitiseCopy({ a: ok }).findings, [], ok);
  }
});
