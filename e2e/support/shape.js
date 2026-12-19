// The shape of a JSON value, and the difference between two shapes (the contract test compares the recorded shape of a
// response with the live one). Pure.
//   Shape = "string" | "number" | "boolean" | "null" | { array: Shape | null } | { object: { [key]: Shape } }
//         | { union: Shape[] }
"use strict";
const { canonicalJson } = require("./requestKey");

function isArray(s) {
  return typeof s === "object" && s !== null && "array" in s;
}
function isObject(s) {
  return typeof s === "object" && s !== null && "object" in s;
}
function isUnion(s) {
  return typeof s === "object" && s !== null && "union" in s;
}

function members(shape) {
  return isUnion(shape) ? shape.union : [shape];
}

// One shape for two: equal shapes stay, two objects take the union of their keys, two arrays merge their elements,
// anything else becomes a union (sorted, flattened, deduplicated).
function merge(a, b) {
  if (canonicalJson(a) === canonicalJson(b)) return a;
  const parts = [];
  let object = null;
  let array;
  let sawArray = false;
  for (const member of [...members(a), ...members(b)]) {
    if (isObject(member)) {
      object = object ? mergeObjects(object, member) : member;
    } else if (isArray(member)) {
      array = sawArray ? mergeArrays(array, member) : member;
      sawArray = true;
    } else {
      parts.push(member);
    }
  }
  if (object) parts.push(object);
  if (sawArray) parts.push(array);
  const unique = new Map(parts.map((p) => [canonicalJson(p), p]));
  const sorted = [...unique.keys()].sort().map((k) => unique.get(k));
  return sorted.length === 1 ? sorted[0] : { union: sorted };
}

function mergeObjects(a, b) {
  const out = {};
  for (const key of new Set([...Object.keys(a.object), ...Object.keys(b.object)])) {
    const left = a.object[key];
    const right = b.object[key];
    Object.defineProperty(out, key, {
      value: left === undefined ? right : right === undefined ? left : merge(left, right),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return { object: out };
}

function mergeArrays(a, b) {
  if (a.array === null) return b;
  if (b.array === null) return a;
  return { array: merge(a.array, b.array) };
}

function shapeOf(value) {
  if (value === null || value === undefined) return "null";
  if (Array.isArray(value)) {
    let element = null;
    for (const item of value) {
      const shape = shapeOf(item);
      element = element === null ? shape : merge(element, shape);
    }
    return { array: element };
  }
  if (typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value)) {
      if (value[key] === undefined) continue;
      Object.defineProperty(out, key, { value: shapeOf(value[key]), enumerable: true, writable: true, configurable: true });
    }
    return { object: out };
  }
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? typeof value : "null";
}

function nameOf(shape) {
  if (isUnion(shape)) return shape.union.map(nameOf).join("|");
  if (isArray(shape)) return "array";
  if (isObject(shape)) return "object";
  return shape;
}

function diffShapes(expected, actual, path = "$") {
  return diff(expected, actual, path).sort();
}

function diff(expected, actual, path) {
  if (canonicalJson(expected) === canonicalJson(actual)) return [];
  if (isUnion(expected) || isUnion(actual)) {
    const accepted = members(expected);
    const ok = members(actual).every((live) => accepted.some((member) => diff(member, live, path).length === 0));
    return ok ? [] : [`${path}: expected ${nameOf(expected)}, live ${nameOf(actual)}`];
  }
  if (isArray(expected) && isArray(actual)) {
    if (expected.array === null || actual.array === null) return [];
    return diff(expected.array, actual.array, `${path}[]`);
  }
  if (isObject(expected) && isObject(actual)) {
    const out = [];
    for (const key of new Set([...Object.keys(expected.object), ...Object.keys(actual.object)])) {
      const left = expected.object[key];
      const right = actual.object[key];
      if (right === undefined) out.push(`${path}.${key}: expected ${nameOf(left)}, live missing`);
      else if (left === undefined) out.push(`${path}.${key}: expected missing, live ${nameOf(right)}`);
      else out.push(...diff(left, right, `${path}.${key}`));
    }
    return out;
  }
  return [`${path}: expected ${nameOf(expected)}, live ${nameOf(actual)}`];
}

module.exports = { shapeOf, diffShapes };
