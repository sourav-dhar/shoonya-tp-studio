// A tiny static server for the production build that sends the enforced Content-Security-Policy on every
// response, like the production host will. Single-page fallback: a path that is not a file gets index.html.
// Usage: node e2e/support/cspServer.js [port] [dir]
const http = require("http");
const fs = require("fs");
const path = require("path");
const { POLICY } = require("./csp");

const PORT = Number(process.argv[2] || 4174);
const ROOT = path.resolve(process.argv[3] || "build");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
};

http
  .createServer((req, res) => {
    const { pathname } = new URL(req.url, "http://localhost");
    let file = path.join(ROOT, decodeURIComponent(pathname));
    if (!file.startsWith(ROOT)) {
      res.writeHead(403).end();
      return;
    }
    const isAsset = pathname.startsWith("/static/");
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      if (isAsset) {
        res.writeHead(404, { "Content-Security-Policy": POLICY }).end("Not found");
        return;
      }
      file = path.join(ROOT, "index.html");
    }
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
      "Content-Security-Policy": POLICY,
      "Cache-Control": "no-cache",
    });
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT, () => console.log(`CSP server for ${ROOT} on http://localhost:${PORT}`));
