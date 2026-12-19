// The Jest kit's `requestKey` (src/test-utils/http.js) and the mocked e2e's (e2e/support/requestKey.js) must give the
// same key for the same request: a fixture recorded for one is found by the other (P-103). This is the agreement test
// owed since 3a-1.1. The three body kinds the kit deliberately keys differently, and a Request body, are listed as
// expected differences below; any other difference is a failure.
import { mockHttp, requestKey as kitKey } from "./http";

const { requestKey: e2eKey } = require("../../e2e/support/requestKey");

const huge = { toJSON: () => ({ when: "2026-12-15T10:00:00.000Z" }) };

const AGREE = [
  ["a plain GET", { method: "get", url: "/projects/" }],
  ["a method in lower case", { method: "patch", url: "/notifications/changeState", body: { notif_id: 11 } }],
  ["an absolute url, host ignored", { method: "GET", url: "https://api.invalid:8000/projects/?page=2" }],
  ["query pairs sorted by name", { method: "GET", url: "/tasks/?z=1&a=2&m=3" }],
  ["a repeated name sorted by value", { method: "GET", url: "/tasks/?id=3&id=1&id=2" }],
  ["a repeated name and another name", { method: "GET", url: "/tasks/?b=2&id=3&a=1&id=1" }],
  ["unicode in the query", { method: "GET", url: "/search/?q=কোকবোরোক" }],
  ["a percent-encoded query value", { method: "GET", url: "/search/?q=a%20b%26c%3Dd%2Fe" }],
  ["a plus sign in the query", { method: "GET", url: "/search/?q=a+b" }],
  ["an empty query value", { method: "GET", url: "/search/?q=&r=1" }],
  ["a fragment is not part of the key", { method: "GET", url: "/projects/?a=1#top" }],
  ["a JSON string body", { method: "POST", url: "/x/", body: '{"b":1,"a":2}' }],
  ["the same body as an object", { method: "POST", url: "/x/", body: { b: 1, a: 2 } }],
  ["object keys in another order", { method: "POST", url: "/x/", body: { a: 2, b: 1 } }],
  ["nested objects and arrays", { method: "POST", url: "/x/", body: { z: [{ b: 1, a: [3, { y: 1, x: 2 }] }], a: { d: 1, c: 2 } } }],
  ["undefined and function values", { method: "POST", url: "/x/", body: { a: undefined, b: () => 1, c: 1, d: [undefined, () => 2, 3] } }],
  ["null values", { method: "POST", url: "/x/", body: { a: null, b: [null] } }],
  ["a Date and a toJSON object", { method: "POST", url: "/x/", body: { at: new Date("2026-12-15T10:00:00Z"), huge } }],
  ["a key called __proto__", { method: "POST", url: "/x/", body: JSON.parse('{"__proto__":{"a":1},"b":2}') }],
  ["raw text that is not JSON", { method: "POST", url: "/x/", body: "not json: a=1&b=2" }],
  ["an empty string body", { method: "POST", url: "/x/", body: "" }],
  ["no body", { method: "POST", url: "/x/" }],
  ["a null body", { method: "POST", url: "/x/", body: null }],
  ["a number body", { method: "POST", url: "/x/", body: 5 }],
  ["a JSON number string", { method: "POST", url: "/x/", body: "5" }],
  ["a boolean body", { method: "POST", url: "/x/", body: false }],
  ["an array body", { method: "POST", url: "/x/", body: [{ b: 1, a: 2 }, "t"] }],
  ["the notification ids of mark all", { method: "PATCH", url: "/notifications/changeState", body: { notif_id: [11, 12, 13] } }],
];

test.each(AGREE)("the kit and the e2e requestKey agree: %s", (name, request) => {
  expect(kitKey(request)).toBe(e2eKey(request));
});

test("the table covers a body that adds a hash and one that does not", () => {
  expect(AGREE.filter(([, r]) => / #[0-9a-f]{10}$/.test(kitKey(r))).length).toBeGreaterThan(10);
  expect(AGREE.filter(([, r]) => !/ #/.test(kitKey(r))).length).toBeGreaterThan(10);
});

// The deliberate differences (P-103): the e2e key hashes the empty own-property object of these bodies, the kit adds
// no hash. If either side changes, this list changes with it.
describe("expected differences", () => {
  const cases = [
    ["a URLSearchParams body", () => new URLSearchParams("a=1&b=2")],
    ["a FormData body", () => {
      const form = new FormData();
      form.append("a", "1");
      return form;
    }],
    ["a Blob body", () => new Blob(["abc"])],
  ];
  test.each(cases)("%s adds no hash in the kit and one in the e2e key", (name, make) => {
    const request = { method: "POST", url: "/upload/", body: make() };
    expect(kitKey(request)).toBe("POST /upload/");
    expect(e2eKey(request)).toMatch(/^POST \/upload\/ #[0-9a-f]{10}$/);
  });

  test("a Request given to fetch is read by url and method; its body is ignored", async () => {
    const http = mockHttp({ "POST /x/": { body: {} } });
    try {
      await fetch(new Request("http://api.test/x/", { method: "POST", body: JSON.stringify({ a: 1 }) }));
      expect(http.calls.map((call) => call.key)).toEqual(["POST /x/"]);
      expect(e2eKey({ method: "POST", url: "/x/", body: { a: 1 } })).not.toBe("POST /x/");
    } finally {
      http.restore();
    }
  });
});
