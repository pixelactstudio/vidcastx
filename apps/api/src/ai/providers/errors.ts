/** A provider answered with an error status or a body we could not use. */
export class AiProviderError extends Error {
  readonly provider: string;
  readonly status: number | null;
  /** How long the provider asked us to wait (`Retry-After`), in milliseconds. */
  readonly retryAfterMs: number | null;

  constructor(
    provider: string,
    status: number | null,
    message: string,
    options?: { cause?: unknown; retryAfterMs?: number | null },
  ) {
    super(`${provider}: ${message}`, options);
    this.name = "AiProviderError";
    this.provider = provider;
    this.status = status;
    this.retryAfterMs = options?.retryAfterMs ?? null;
  }
}

/** The model declined the request on policy grounds: asking again gives the same answer. */
export class AiRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiRefusedError";
  }
}

/** Milliseconds from a `Retry-After` header (seconds or an HTTP date); null when absent or unreadable. */
export function retryAfterMs(header: string | null, now = Date.now()): number | null {
  if (header === null || header.trim() === "") return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}

/** The `AiProviderError` for a response that is not ok. */
export async function providerErrorFrom(provider: string, response: Response): Promise<AiProviderError> {
  return new AiProviderError(provider, response.status, await describeErrorResponse(response), {
    retryAfterMs: retryAfterMs(response.headers.get("retry-after")),
  });
}

/**
 * Whether a failure would fail the same way on a retry: a refusal, or a 4xx
 * other than 408 (timeout), 409 (conflict) and 429 (rate limit), such as a
 * bad key, an unknown model or a file that is too large.
 */
export function isPermanentAiFailure(error: unknown): boolean {
  if (error instanceof AiRefusedError) return true;
  if (!(error instanceof AiProviderError) || error.status === null) return false;
  return error.status >= 400 && error.status < 500 && ![408, 409, 429].includes(error.status);
}

/** The error message from a provider's JSON error body, or the raw text. */
export async function describeErrorResponse(response: Response): Promise<string> {
  const text = await response.text();
  const match = /"message"\s*:\s*"([^"]*)"/.exec(text);
  return `HTTP ${String(response.status)}: ${match?.[1] ?? text.slice(0, 200)}`;
}
