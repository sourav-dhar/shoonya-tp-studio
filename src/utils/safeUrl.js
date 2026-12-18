// URLs that come from task or dataset data (for example `image_url` in the metadata of an OCR task) are
// written by other users. `window.open("javascript:...")` and `<a href="javascript:...">` run script in the
// opener's origin, with access to the access token in localStorage. Everything that opens or links a
// data-derived URL goes through here, and only http: and https: pass.

/**
 * Returns the normalised absolute http(s) URL, or null when the value is not one.
 * The URL parser does what a browser does (trims surrounding whitespace and control characters, drops tabs
 * and newlines inside the scheme, lower-cases the scheme), so obfuscated schemes such as " JaVa\tScRiPt:" are
 * judged by what the browser would run. The returned href, not the input, must be used.
 */
export const safeHttpUrl = (value) => {
  if (typeof value !== "string") return null;
  let parsed;
  try {
    parsed = new URL(value);
  } catch (e) {
    return null;
  }
  return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
};

/** Opens a data-derived URL in a new tab if it is http(s). Returns whether it was opened. */
export const openSafeUrl = (value) => {
  const href = safeHttpUrl(value);
  if (!href) return false;
  window.open(href, "_blank", "noopener,noreferrer");
  return true;
};

/**
 * A path inside this app taken from data (for example a notification's `on_click`): it must start with a single
 * "/" and contain no backslash, whitespace or control character. Anything else (an absolute URL, a
 * protocol-relative "//host", "javascript:") becomes "/". react-router's Link and navigate() would otherwise
 * follow an absolute URL out of the app.
 */
export const safeAppPath = (value) => {
  if (typeof value !== "string") return "/";
  // eslint-disable-next-line no-control-regex
  return /^\/(?![\/\\])[^\\\s\u0000-\u001f]*$/.test(value) ? value : "/";
};
