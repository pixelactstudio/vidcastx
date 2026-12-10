/** One request the app sent, as the server would see it. */
export interface FakeRequest {
  method: string;
  /** The path without the query string, e.g. `/api/v1/webhooks/wh_1/test`. */
  path: string;
  query: URLSearchParams;
  /** The parsed JSON body; `undefined` when the request had none. */
  body: unknown;
}

/** What the fake server answers. */
export interface FakeReply {
  status: number;
  body: unknown;
}

type Handler = (request: FakeRequest, params: Record<string, string>) => FakeReply | Promise<FakeReply>;

interface Route {
  method: string;
  segments: string[];
  handler: Handler;
}

export function reply(body: unknown, status = 200): FakeReply {
  return { status, body };
}

/** An error answer in the shape every Vidcastx endpoint uses: `{ error }`. */
export function failure(status: number, message: string): FakeReply {
  return { status, body: { error: message } };
}

function matchRoute(route: Route, method: string, path: string): Record<string, string> | null {
  if (route.method !== method) return null;
  const parts = path.split("/").filter(Boolean);
  if (parts.length !== route.segments.length) return null;
  const params: Record<string, string> = {};
  for (const [index, segment] of route.segments.entries()) {
    const part = parts[index];
    if (part === undefined) return null;
    if (segment.startsWith(":")) params[segment.slice(1)] = decodeURIComponent(part);
    else if (segment !== part) return null;
  }
  return params;
}

function parseBody(body: unknown): unknown {
  if (typeof body !== "string" || body === "") return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

function methodOf(input: RequestInfo | URL, init: RequestInit | undefined): string {
  if (init?.method) return init.method.toUpperCase();
  return input instanceof Request ? input.method.toUpperCase() : "GET";
}

function urlOf(input: RequestInfo | URL): URL {
  if (input instanceof Request) return new URL(input.url);
  return new URL(typeof input === "string" ? input : input.href);
}

/**
 * A fake Vidcastx server installed at the `fetch` boundary: the real Eden and
 * Better-Auth clients, hooks and components run unchanged, and every request
 * ends up here. Routes answer in the API's own shapes; a request nobody
 * registered a route for fails the test.
 */
export class FakeApi {
  readonly requests: FakeRequest[] = [];
  readonly unhandled: string[] = [];
  private readonly routes: Route[] = [];

  /** Registers an answer. `:name` segments match any value. Later registrations win. */
  on(method: string, pattern: string, handler: Handler | FakeReply): this {
    this.routes.unshift({
      method: method.toUpperCase(),
      segments: pattern.split("/").filter(Boolean),
      handler: typeof handler === "function" ? handler : () => handler,
    });
    return this;
  }

  /** The requests that hit `method` + `pattern`, oldest first. */
  requestsTo(method: string, pattern: string): FakeRequest[] {
    const probe: Route = {
      method: method.toUpperCase(),
      segments: pattern.split("/").filter(Boolean),
      handler: () => reply(null),
    };
    return this.requests.filter((request) => matchRoute(probe, request.method, request.path) !== null);
  }

  async handle(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const url = urlOf(input);
    const request: FakeRequest = {
      method: methodOf(input, init),
      path: url.pathname,
      query: url.searchParams,
      body: parseBody(init?.body),
    };
    this.requests.push(request);
    for (const route of this.routes) {
      const params = matchRoute(route, request.method, request.path);
      if (!params) continue;
      const answer = await route.handler(request, params);
      return Response.json(answer.body, { status: answer.status });
    }
    this.unhandled.push(`${request.method} ${request.path}`);
    return Response.json({ error: `No fake route for ${request.method} ${request.path}` }, { status: 501 });
  }
}

let installed: FakeApi | null = null;

/**
 * Makes `fetch` answer from the current test's fake API. Some clients (Better-Auth)
 * keep the `fetch` they find when they are created, so the global is replaced once,
 * before the app loads, by a function that looks up the fake at call time.
 * Without a fake, nothing reaches the network.
 */
export function routeFetchToFakeApi(): void {
  globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (!installed) return Promise.reject(new Error("The test sent a request without installing a fake API"));
    return installed.handle(input, init);
  };
}

/** Starts a fresh fake API for the current test. */
export function installFakeApi(): FakeApi {
  installed = new FakeApi();
  return installed;
}

/** Fails the test that sent a request no route answered, even if the app swallowed the error. */
export function assertFakeApiSatisfied(): void {
  const fake = installed;
  installed = null;
  if (fake && fake.unhandled.length > 0) {
    throw new Error(`The app sent requests no fake route answers: ${fake.unhandled.join(", ")}`);
  }
}
