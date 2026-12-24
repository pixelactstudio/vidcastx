/** An ID a caller may send in `X-Request-Id` and have echoed back: short, and safe in logs. */
const CALLER_REQUEST_ID = /^[\w.-]{1,128}$/;

const idByRequest = new WeakMap<Request, string>();

/**
 * The request's ID: the caller's `X-Request-Id` when it is a plain token,
 * otherwise a new UUID. The same request always gets the same ID, so the
 * response header and the server log agree.
 */
export function requestIdOf(request: Request): string {
  let id = idByRequest.get(request);
  if (!id) {
    const sent = request.headers.get("x-request-id");
    id = sent && CALLER_REQUEST_ID.test(sent) ? sent : crypto.randomUUID();
    idByRequest.set(request, id);
  }
  return id;
}
