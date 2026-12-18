const API = "http://api.test";

const ME = {
  id: 1,
  email: "test@example.com",
  role: 5,
  organization: { id: 1, title: "Test" },
};

const json = (route, status, body) =>
  route.fulfill({
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify(body),
  });

/**
 * Intercepts every request to http://api.test so the e2e suite needs no backend.
 * `login` picks the outcome of POST /users/auth/jwt/create.
 * `session: "expired"` makes every other call answer 401 like an expired access token.
 * `fixtures` maps "METHOD /path" (trailing slash optional) to a response body, or to a function of the
 * request that returns one; it is consulted before the defaults below, so a fixture can replace any of them.
 */
async function mockApi(page, { login = "ok", session = "valid", fixtures = {} } = {}) {
  await page.route(`${API}/**`, async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();

    // CORS preflight for the JSON POSTs and the Authorization header.
    if (method === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
          "access-control-allow-headers": "*",
        },
      });
    }

    if (method === "POST" && pathname === "/users/auth/jwt/create") {
      switch (login) {
        case "ok":
          return json(route, 200, { access: "a", refresh: "r" });
        case "fail":
          return json(route, 401, { message: "Invalid credentials" });
        case "noMessage":
          return json(route, 500, {});
        case "networkError":
          return route.abort();
        default:
          throw new Error(`Unknown login mode: ${login}`);
      }
    }

    if (session === "expired") {
      return json(route, 401, {
        detail: "Given token not valid for any token type",
        code: "token_not_valid",
      });
    }

    const fixture = fixtures[`${method} ${pathname}`] ?? fixtures[`${method} ${pathname.replace(/\/$/, "")}`];
    if (fixture !== undefined) {
      return json(route, 200, typeof fixture === "function" ? fixture(request) : fixture);
    }

    if (method === "GET" && pathname === "/users/account/me/fetch/") {
      return json(route, 200, ME);
    }

    return json(route, 200, method === "GET" ? [] : {});
  });
}

module.exports = { mockApi };
