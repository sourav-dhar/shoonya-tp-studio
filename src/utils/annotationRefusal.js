// Reading the answer to a save. The API instance resolves every status (validateStatus), so a refusal arrives as a
// response; an error that carries one is read the same way.

// The server's words for a result it refuses (400 with `message`), otherwise null.
export const refusalMessage = (resOrErr) => {
  const res = resOrErr?.response ?? resOrErr;
  const message = res?.status === 400 ? res.data?.message : null;
  return typeof message === "string" && message ? message : null;
};

// The server's words for a save the caller is not allowed to make (403 with `message`), otherwise null.
export const forbiddenMessage = (resOrErr) => {
  const res = resOrErr?.response ?? resOrErr;
  const message = res?.status === 403 ? res.data?.message : null;
  return typeof message === "string" && message ? message : null;
};

// What a failed save says: the server's own words on a custom project, `fallback` on every other.
export const saveErrorMessage = (projectType, res, fallback) =>
  (projectType === "CustomAnnotation" && refusalMessage(res)) || fallback;

// What to say for a save that was not stored (the server's words, or `fallback`), and null for a stored one.
export const saveFailure = (resOrErr, fallback) =>
  resOrErr?.status >= 200 && resOrErr.status < 300 ? null : refusalMessage(resOrErr) ?? fallback;
