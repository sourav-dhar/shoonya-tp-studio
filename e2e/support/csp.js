// The Content-Security-Policy the production host is meant to ENFORCE (deploy/linode/Caddyfile in the
// backend repo runs it as Report-Only today). It is the Report-Only policy of that file with the API host
// of the e2e build (http://api.test) and `script-src 'self'` enforced: no 'unsafe-inline' and no
// 'unsafe-eval' for scripts. Keep the two in step when either changes.
const POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' http://api.test https://xlit-api.ai4bharat.org https://glossary-api.ai4bharat.org https://*.e2enetworks.net",
  "frame-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
  "form-action 'self'",
].join("; ");

module.exports = { POLICY };
