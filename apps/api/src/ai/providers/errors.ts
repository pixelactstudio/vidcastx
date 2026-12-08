/** A provider answered with an error status or a body we could not use. */
export class AiProviderError extends Error {
  readonly provider: string;
  readonly status: number | null;

  constructor(provider: string, status: number | null, message: string, options?: { cause?: unknown }) {
    super(`${provider}: ${message}`, options);
    this.name = "AiProviderError";
    this.provider = provider;
    this.status = status;
  }
}

/** The error message from a provider's JSON error body, or the raw text. */
export async function describeErrorResponse(response: Response): Promise<string> {
  const text = await response.text();
  const match = /"message"\s*:\s*"([^"]*)"/.exec(text);
  return `HTTP ${String(response.status)}: ${match?.[1] ?? text.slice(0, 200)}`;
}
