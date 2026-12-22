/**
 * Sends one of the AnnotationSchema API objects with fetch and gives back the status and the JSON. The screen does not
 * use APITransport: it drops the body of a refusal, and the server's problems are in that body (K-p2-1a-1). A 401
 * still ends the session (utils/sessionExpiry wraps fetch). A request that never got an answer is status 0.
 */
export default async function callApi(api) {
  const init = { method: api.method, headers: api.getHeaders().headers };
  if (api.method !== "GET") init.body = JSON.stringify(api.getBody());
  try {
    const response = await fetch(api.apiEndPoint(), init);
    const data = await response.json().catch(() => null);
    return { status: response.status, ok: response.ok, data };
  } catch (error) {
    return { status: 0, ok: false, data: null };
  }
}
