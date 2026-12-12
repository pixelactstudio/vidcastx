interface TokenGrant {
  accessToken: string;
  expiresInSeconds: number;
}

/** Narrow the token endpoint's JSON to what we rely on; anything else is a protocol error, not a guess. */
function parseTokenGrant(body: unknown): TokenGrant {
  if (typeof body === "object" && body !== null && "access_token" in body && "expires_in" in body) {
    const { access_token: accessToken, expires_in: expiresInSeconds } = body;
    const isValid =
      typeof accessToken === "string" &&
      accessToken !== "" &&
      typeof expiresInSeconds === "number" &&
      Number.isFinite(expiresInSeconds) &&
      expiresInSeconds > 0;
    if (isValid) return { accessToken, expiresInSeconds };
  }
  throw new Error("Unexpected token response: expected { access_token: string, expires_in: number > 0 }");
}

/** The API answered an authenticated request with a non-2xx status. */
export class MachineApiError extends Error {
  readonly endpoint: string;
  readonly status: number;

  constructor(endpoint: string, status: number, body: string, message?: string) {
    super(message ?? `[M2M Client] API Error at ${endpoint}: ${String(status)} ${body}`);
    this.name = "MachineApiError";
    this.endpoint = endpoint;
    this.status = status;
  }
}

const TOKEN_ENDPOINT = "/api/internal/token";

/** The API refused the token itself: rotated secret, restored database, clock skew. */
const isRejectedToken = (status: number): boolean => status === 401 || status === 403;

export class MachineClient {
  private readonly apiUrl: string;
  private readonly clientId: string;
  private readonly clientSecret: string;

  // Internal Cache State
  private accessToken: string | null = null;
  private tokenExpirationTime = 0;
  /** A token exchange already underway, shared by concurrent callers. */
  private pendingToken: Promise<string> | null = null;

  constructor(config: { apiUrl: string; clientId: string; clientSecret: string }) {
    this.apiUrl = config.apiUrl;
    this.clientId = config.clientId;
    this.clientSecret = config.clientSecret;
  }

  /**
   * Retrieve a valid JWT Token. Fetch a new one if missing or expiring soon.
   * Concurrent callers share one exchange so parallel jobs do not burn the API's token rate limit.
   * @private
   */
  private async getAccessToken(): Promise<string> {
    // CACHE HIT: Token is valid for at least 60 more seconds
    if (this.accessToken && Date.now() < this.tokenExpirationTime - 60_000) {
      return this.accessToken;
    }

    this.pendingToken ??= this.exchangeCredentials().finally(() => {
      this.pendingToken = null;
    });
    return this.pendingToken;
  }

  private async exchangeCredentials(): Promise<string> {
    console.warn(`[${this.clientId}] Requesting new M2M Access Token...`);
    const requestedAt = Date.now();

    const response = await fetch(`${this.apiUrl}${TOKEN_ENDPOINT}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: this.clientId,
        clientSecret: this.clientSecret,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new MachineApiError(
        TOKEN_ENDPOINT,
        response.status,
        errText,
        `Failed to authenticate ${this.clientId}: ${String(response.status)} ${errText}`,
      );
    }

    const grant = parseTokenGrant(await response.json());
    this.accessToken = grant.accessToken;
    this.tokenExpirationTime = requestedAt + grant.expiresInSeconds * 1000;

    return grant.accessToken;
  }

  /**
   * A generic, authenticated fetch wrapper.
   * This replaces specific domain logic so the package remains purely about M2M Auth.
   *
   * @param endpoint
   * @param options
   */
  async request(endpoint: string, options: RequestInit = {}): Promise<unknown> {
    const response = await this.send(endpoint, options, await this.getAccessToken());
    if (response.ok) return response.json();
    if (!isRejectedToken(response.status)) throw await apiError(endpoint, response);

    // The cached token is no good any more: drop it and try once with a fresh one.
    await response.body?.cancel();
    this.accessToken = null;
    this.tokenExpirationTime = 0;
    const retried = await this.send(endpoint, options, await this.getAccessToken());
    if (!retried.ok) throw await apiError(endpoint, retried);
    return retried.json();
  }

  private send(endpoint: string, options: RequestInit, token: string): Promise<Response> {
    // Merge the Authorization header with any other headers passed in
    const headers = new Headers(options.headers);
    if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    headers.set("Authorization", `Bearer ${token}`);
    return fetch(`${this.apiUrl}${endpoint}`, { ...options, headers });
  }
}

async function apiError(endpoint: string, response: Response): Promise<MachineApiError> {
  return new MachineApiError(endpoint, response.status, await response.text());
}
