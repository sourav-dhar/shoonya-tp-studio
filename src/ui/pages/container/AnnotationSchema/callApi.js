/**
 * Sends one of the AnnotationSchema API objects with fetch and gives back the status and the JSON. The screen does not
 * use APITransport: it drops the body of a refusal, and the server's problems are in that body (K-p2-1a-1). A 401
 * still ends the session (utils/sessionExpiry wraps fetch). A request that never got an answer is status 0; with
 * `timeoutMs` it is given up after that long. `body` is sent as it is, in place of the object's own.
 */
export default async function callApi(api, { timeoutMs, body } = {}) {
  const init = { method: api.method, headers: api.getHeaders().headers };
  if (api.method !== "GET") init.body = body ?? JSON.stringify(api.getBody());
  let timer;
  if (timeoutMs) {
    const controller = new AbortController();
    init.signal = controller.signal;
    timer = setTimeout(() => controller.abort(), timeoutMs);
  }
  try {
    const response = await fetch(api.apiEndPoint(), init);
    const data = await response.json().catch(() => null);
    return { status: response.status, ok: response.ok, data };
  } catch (error) {
    return { status: 0, ok: false, data: null };
  } finally {
    clearTimeout(timer);
  }
}
