// Tests of e2e/support/shape.js: the response shapes the contract test compares.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { shapeOf, diffShapes } = require("./shape");

test("identical shapes have no diff", () => {
  const value = { a: 1, b: ["x"], c: { d: null, e: true } };
  assert.deepEqual(diffShapes(shapeOf(value), shapeOf(JSON.parse(JSON.stringify(value)))), []);
});

test("a missing key is reported", () => {
  assert.deepEqual(diffShapes(shapeOf({ a: 1 }), shapeOf({})), ["$.a: expected number, live missing"]);
});

test("an extra live key is reported", () => {
  assert.deepEqual(diffShapes(shapeOf({}), shapeOf({ a: 1 })), ["$.a: expected missing, live number"]);
  assert.deepEqual(diffShapes(shapeOf({ a: 1 }), shapeOf({ a: 1, b: "x" })), ["$.b: expected missing, live string"]);
});

test("a type change is reported", () => {
  assert.deepEqual(diffShapes(shapeOf({ a: 1 }), shapeOf({ a: "1" })), ["$.a: expected number, live string"]);
});

test("null against a string is a difference", () => {
  assert.deepEqual(diffShapes(shapeOf({ a: null }), shapeOf({ a: "x" })), ["$.a: expected null, live string"]);
  assert.deepEqual(diffShapes(shapeOf({ a: "x" }), shapeOf({ a: null })), ["$.a: expected string, live null"]);
});

test("array elements are merged", () => {
  assert.deepEqual(shapeOf([{ a: 1 }, { b: "x" }]), { array: { object: { a: "number", b: "string" } } });
});

test("an empty array is compatible with any array", () => {
  assert.deepEqual(shapeOf([]), { array: null });
  assert.deepEqual(diffShapes(shapeOf({ a: [] }), shapeOf({ a: [1, 2] })), []);
  assert.deepEqual(diffShapes(shapeOf({ a: [1, 2] }), shapeOf({ a: [] })), []);
});

test("an array is not an object", () => {
  assert.deepEqual(diffShapes(shapeOf({ a: [] }), shapeOf({ a: {} })), ["$.a: expected array, live object"]);
  assert.deepEqual(diffShapes(shapeOf([1]), shapeOf("x")), ["$: expected array, live string"]);
});

// Members sort by their canonical JSON, so a primitive (`"null"`) comes before an object (`{"object":...}`).
test("mixed elements make a sorted union", () => {
  const forward = shapeOf([1, "x", 2]);
  const backward = shapeOf(["x", 1]);
  assert.deepEqual(forward, { array: { union: ["number", "string"] } });
  assert.deepEqual(forward, backward);
  assert.deepEqual(shapeOf([null, { a: 1 }, { b: 2 }]), {
    array: { union: ["null", { object: { a: "number", b: "number" } }] },
  });
});

test("nested unions flatten", () => {
  assert.deepEqual(shapeOf([[1], ["x"], [null]]), { array: { array: { union: ["null", "number", "string"] } } });
  assert.deepEqual(shapeOf([[1, "x"], null]), { array: { union: ["null", { array: { union: ["number", "string"] } }] } });
});

test("a union accepts its members", () => {
  const { array: union } = shapeOf([1, "x"]);
  assert.deepEqual(diffShapes(union, shapeOf(1)), []);
  assert.deepEqual(diffShapes(union, shapeOf("y")), []);
  assert.deepEqual(diffShapes(union, shapeOf(true)), ["$: expected number|string, live boolean"]);
  assert.deepEqual(diffShapes(union, union), []);
});

test("a live union inside the expected union matches; a wider one does not", () => {
  const wide = shapeOf([1, "x", null]).array;
  const narrow = shapeOf([1, "x"]).array;
  assert.deepEqual(diffShapes(wide, narrow), []);
  assert.deepEqual(diffShapes(narrow, wide), ["$: expected number|string, live null|number|string"]);
});

test("nested paths", () => {
  assert.deepEqual(diffShapes(shapeOf({ a: [{ b: 1 }] }), shapeOf({ a: [{ b: "x" }] })), [
    "$.a[].b: expected number, live string",
  ]);
});

test("the output is sorted", () => {
  const diffs = diffShapes(shapeOf({ z: 1, a: 1, m: "x" }), shapeOf({ q: 1, m: 2 }));
  assert.deepEqual(diffs, [
    "$.a: expected number, live missing",
    "$.m: expected string, live number",
    "$.q: expected missing, live number",
    "$.z: expected number, live missing",
  ]);
});

test("shapeOf does not read key order", () => {
  assert.deepEqual(shapeOf({ b: 1, a: "x" }), shapeOf({ a: "x", b: 1 }));
});
