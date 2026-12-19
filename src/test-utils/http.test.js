import { createHash } from "crypto";
import axios from "axios";
import { mockHttp, requestKey } from "./http";

const sha10 = (text) => createHash("sha1").update(text).digest("hex").slice(0, 10);

let http;
afterEach(() => {
  if (http) {
    const current = http;
    http = undefined;
    current.restore();
  }
});

test("fetch and axios calls are answered and recorded", async () => {
  http = mockHttp({
    "GET /notifications/": { body: [{ id: 1 }] },
    "PATCH /notifications/changeState": { body: { ok: true } },
  });
  const res = await fetch("http://localhost:8000/notifications/", { method: "get" });
  expect(await res.json()).toEqual([{ id: 1 }]);
  const patched = await axios.patch("http://localhost:8000/notifications/changeState", { notif_id: 3 });
  expect(patched.data).toEqual({ ok: true });
  expect(patched.status).toBe(200);
  expect(http.calls.map((c) => [c.via, c.key])).toEqual([
    ["fetch", "GET /notifications/"],
    ["axios", `PATCH /notifications/changeState #${sha10('{"notif_id":3}')}`],
  ]);
  expect(http.calls[1].body).toEqual({ notif_id: 3 });
  expect(http.calls[1].method).toBe("PATCH");
  expect(http.calls[1].url).toBe("http://localhost:8000/notifications/changeState");
});

test("every axios method the app transport uses is covered", async () => {
  http = mockHttp({ "GET /a": { body: 1 }, "POST /a": { body: 2 }, "PUT /a": { body: 3 }, "PATCH /a": { body: 4 }, "DELETE /a": { body: 5 } });
  const answers = [
    (await axios.get("http://h/a", { headers: {} })).data,
    (await axios.post("http://h/a", undefined, { headers: {} })).data,
    (await axios.put("http://h/a")).data,
    (await axios.patch("http://h/a")).data,
    (await axios.delete("http://h/a", { headers: {} })).data,
  ];
  expect(answers).toEqual([1, 2, 3, 4, 5]);
});

test("fetch body is parsed and keyed by its canonical hash", async () => {
  http = mockHttp({ "POST /users/auth/jwt/create": { body: { access: "a" } } });
  await fetch("http://h/users/auth/jwt/create", { method: "POST", body: JSON.stringify({ password: "x", email: "e" }) });
  expect(http.calls[0].body).toEqual({ password: "x", email: "e" });
  expect(http.calls[0].key).toBe(`POST /users/auth/jwt/create #${sha10('{"email":"e","password":"x"}')}`);
});

test("a FormData body is kept as it is and adds no hash", async () => {
  http = mockHttp({ "POST /upload": { body: {} } });
  const form = new FormData();
  form.append("a", "1");
  await axios.post("http://h/upload", form);
  expect(http.calls[0].key).toBe("POST /upload");
  expect(http.calls[0].body).toBe(form);
});

test("query parameters are sorted in the key", () => {
  expect(requestKey({ method: "get", url: "http://x/a/?b=2&a=1&a=0" })).toBe("GET /a/?a=0&a=1&b=2");
});

test("a Date in a body hashes as its ISO string, like the e2e requestKey (toJSON)", () => {
  const at = new Date("2026-12-15T10:00:00.000Z");
  expect(requestKey({ method: "POST", url: "/u", body: { at } })).toBe(requestKey({ method: "POST", url: "/u", body: { at: "2026-12-15T10:00:00.000Z" } }));
  expect(requestKey({ method: "POST", url: "/u", body: { list: [{ at }] } })).toBe(
    requestKey({ method: "POST", url: "/u", body: { list: [{ at: at.toISOString() }] } })
  );
  expect(requestKey({ method: "POST", url: "/u", body: at })).toBe(`POST /u #${sha10(JSON.stringify(at.toISOString()))}`);
});

test("axios params: null and undefined are skipped, arrays are name[], dates are ISO, like real axios", async () => {
  http = mockHttp({ "GET /a/?a%5B%5D=1&a%5B%5D=2&d=x&e=2026-12-15T10%3A00%3A00.000Z&f=%7B%22k%22%3A1%7D": { body: "ok" } });
  const params = { a: [1, 2], b: null, c: undefined, d: "x", e: new Date("2026-12-15T10:00:00.000Z"), f: { k: 1 } };
  expect((await axios.get("http://h/a/", { params })).data).toBe("ok");
});

test("a URLSearchParams, FormData or Blob body adds no hash (deliberate; the e2e key hashes its empty object)", () => {
  expect(requestKey({ method: "POST", url: "/u", body: new URLSearchParams({ a: "1" }) })).toBe("POST /u");
  expect(requestKey({ method: "POST", url: "/u", body: new FormData() })).toBe("POST /u");
  expect(requestKey({ method: "POST", url: "/u", body: new Blob(["x"]) })).toBe("POST /u");
});

test("a Request object passed as the fetch input is read by url and method; its body is ignored", async () => {
  http = mockHttp({ "POST /r": { body: "ok" } });
  const response = await fetch(new Request("http://h/r", { method: "POST", body: JSON.stringify({ a: 1 }) }));
  expect(await response.json()).toBe("ok");
  expect(http.calls[0].key).toBe("POST /r");
  expect(http.calls[0].body).toBeUndefined();
});

test("mocks stacked on one another are restored in reverse order", () => {
  const original = global.fetch;
  const outer = mockHttp({});
  const inner = mockHttp({});
  inner.restore();
  outer.restore();
  expect(global.fetch).toBe(original);
});

test("axios params join the query of the key", async () => {
  http = mockHttp({ "GET /a/?b=1&q=2": { body: "ok" } });
  expect((await axios.get("http://h/a/?q=2", { params: { b: 1 } })).data).toBe("ok");
});

test("a path without a host is accepted and the host is ignored", () => {
  expect(requestKey({ method: "GET", url: "/a?x=1" })).toBe("GET /a?x=1");
  expect(requestKey({ method: "GET", url: "http://one.test/a?x=1" })).toBe(requestKey({ method: "GET", url: "http://two.test/a?x=1" }));
});

test("canonical body hash ignores key order", () => {
  expect(requestKey({ method: "POST", url: "/u", body: { b: 1, a: { d: 1, c: 2 } } })).toBe(
    requestKey({ method: "POST", url: "/u", body: { a: { c: 2, d: 1 }, b: 1 } })
  );
});

test("a JSON string body hashes like the object; other text hashes raw; empty adds nothing", () => {
  expect(requestKey({ method: "POST", url: "/u", body: '{"b":1,"a":2}' })).toBe(requestKey({ method: "POST", url: "/u", body: { a: 2, b: 1 } }));
  expect(requestKey({ method: "POST", url: "/u", body: "plain" })).toBe(`POST /u #${sha10("plain")}`);
  for (const empty of [undefined, null, ""]) expect(requestKey({ method: "POST", url: "/u", body: empty })).toBe("POST /u");
});

test("lookup: exact key, then method and path, then the longest prefix", async () => {
  http = mockHttp({
    "GET /p/?page=1": { body: "exact" },
    "GET /p/": { body: "path" },
    "GET /q/*": { body: "short prefix" },
    "GET /q/r/*": { body: "long prefix" },
  });
  const read = async (url) => (await axios.get(url)).data;
  expect(await read("http://h/p/?page=1")).toBe("exact");
  expect(await read("http://h/p/?page=2")).toBe("path");
  expect(await read("http://h/q/x/")).toBe("short prefix");
  expect(await read("http://h/q/r/x/")).toBe("long prefix");
});

test("a function route sees the request and sets the status", async () => {
  http = mockHttp({ "POST /users/auth/jwt/create": (req) => ({ status: 401, body: { seen: req.body.email } }) });
  await expect(axios.post("http://h/users/auth/jwt/create", { email: "a@preview.shoonya.invalid" })).rejects.toMatchObject({
    response: { status: 401, data: { seen: "a@preview.shoonya.invalid" } },
  });
});

test("a function route receives method, url, key and body", async () => {
  const seen = [];
  http = mockHttp({
    "PATCH /n": (req) => {
      seen.push(req);
      return { body: {} };
    },
  });
  await axios.patch("http://h/n", { x: 1 });
  expect(seen).toEqual([{ method: "PATCH", url: "http://h/n", key: `PATCH /n #${sha10('{"x":1}')}`, body: { x: 1 } }]);
});

test("a fetch answer below 400 is ok and one above is not", async () => {
  http = mockHttp({ "GET /ok": { body: [] }, "GET /gone": { status: 404, body: { why: "no" } } });
  expect((await fetch("http://h/ok")).ok).toBe(true);
  const gone = await fetch("http://h/gone");
  expect(gone.ok).toBe(false);
  expect(gone.status).toBe(404);
  expect(await gone.json()).toEqual({ why: "no" });
});

test("an unmatched request fails the test at restore", async () => {
  http = mockHttp({});
  await expect(fetch("http://h/x")).rejects.toThrow("mockHttp: no route for GET /x");
  await expect(axios.get("http://h/y")).rejects.toThrow("mockHttp: no route for GET /y");
  const current = http;
  http = undefined;
  expect(() => current.restore()).toThrow(/GET \/x.*GET \/y/s);
});

test("restore puts everything back even when it throws", async () => {
  const before = global.fetch;
  const beforeGet = axios.get;
  const mocked = mockHttp({});
  await fetch("http://h/x").catch(() => {});
  expect(() => mocked.restore()).toThrow();
  expect(global.fetch).toBe(before);
  expect(axios.get).toBe(beforeGet);
});

test("empty mode answers [] and {}", async () => {
  http = mockHttp({}, { unmatched: "empty" });
  expect((await axios.get("http://h/list")).data).toEqual([]);
  expect((await axios.post("http://h/make", { a: 1 })).data).toEqual({});
  expect(await (await fetch("http://h/list")).json()).toEqual([]);
  expect(http.calls).toHaveLength(3);
  expect(() => http.restore()).not.toThrow();
  http = undefined;
});

test("restore puts back fetch and axios", () => {
  const before = [global.fetch, axios.get, axios.post, axios.put, axios.patch, axios.delete];
  mockHttp({}).restore();
  expect([global.fetch, axios.get, axios.post, axios.put, axios.patch, axios.delete]).toEqual(before);
});

test("restore deletes fetch when there was none", () => {
  const original = global.fetch;
  delete global.fetch;
  try {
    mockHttp({}).restore();
    expect("fetch" in global).toBe(false);
  } finally {
    global.fetch = original;
  }
});
