const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { MARKERS, main } = require("./check-voice-lab");

const build = (text) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "voice-check-"));
  fs.mkdirSync(path.join(dir, "static", "js"), { recursive: true });
  fs.writeFileSync(path.join(dir, "static", "js", "main.js"), text);
  return dir;
};

const quiet = (run) => {
  const { log, error } = console;
  console.log = console.error = () => {};
  try {
    return run();
  } finally {
    Object.assign(console, { log, error });
  }
};

test("a build without voice typing passes --absent and fails --present", () => {
  const dir = build("const a = 1;");
  assert.equal(quiet(() => main([dir, "--absent"])), 0);
  assert.equal(quiet(() => main([dir, "--present"])), 1);
});

test("one marker is enough to fail --absent; --present wants all of them", () => {
  const one = build(MARKERS[0]);
  assert.equal(quiet(() => main([one, "--absent"])), 1);
  assert.equal(quiet(() => main([one, "--present"])), 1);
  assert.equal(quiet(() => main([build(MARKERS.join(";")), "--present"])), 0);
});

test("bad usage", () => {
  assert.equal(quiet(() => main([])), 2);
  assert.equal(quiet(() => main(["/no/such/dir", "--absent"])), 2);
});
