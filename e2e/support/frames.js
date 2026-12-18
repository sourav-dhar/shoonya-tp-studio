// Label Studio renders <HyperText> into <iframe srcdoc sandbox="allow-scripts allow-same-origin">, and that is
// where an injected payload would run. Anything read from `page` alone (page.evaluate, page.locator) sees
// only the top document, so these helpers look in every frame, including those iframes.

/** Values of `expression` evaluated in every frame that can be reached. Frames that cannot be read are skipped. */
async function inEveryFrame(page, fn, arg) {
  const out = [];
  for (const frame of page.frames()) {
    try {
      out.push(await frame.evaluate(fn, arg));
    } catch (error) {
      // a frame that navigated away or is not scriptable
    }
  }
  return out;
}

/** The values of window.__pwned found in any frame (empty when nothing ran). */
async function pwnedAnywhere(page) {
  return (await inEveryFrame(page, () => window.__pwned)).filter((value) => value !== undefined);
}

/** Every securitypolicyviolation line recorded by the init script, from every frame. */
async function violationsAnywhere(page) {
  return (await inEveryFrame(page, () => window.__cspViolations || [])).flat();
}

/** How many elements matching `selector` exist in any frame. */
async function countAnywhere(page, selector) {
  return (await inEveryFrame(page, (s) => document.querySelectorAll(s).length, selector)).reduce((a, b) => a + b, 0);
}

module.exports = { pwnedAnywhere, violationsAnywhere, countAnywhere, inEveryFrame };
