import { z } from "zod";

const MessageValueSchema = z.object({ error: z.string() });
const CodeValueSchema = z.object({ code: z.string() });
const ValidationValueSchema = z.object({ message: z.string() });

/** Pulls a human message out of whatever the API put in an error body. */
export function messageFromErrorValue(value: unknown, fallback = "Something went wrong"): string {
  if (typeof value === "string" && value.length > 0) return value;
  const plain = MessageValueSchema.safeParse(value);
  if (plain.success) return plain.data.error;
  const validation = ValidationValueSchema.safeParse(value);
  if (validation.success) return validation.data.message;
  return fallback;
}

/** An error response from the Vidcastx API. */
export class ApiError extends Error {
  readonly status: number;
  /** The API's stable name for the reason (`full_library_required`, `feature_off`), when it gave one. */
  readonly code: string | null;

  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/** Whether the API gave a verdict (gone, not allowed) rather than failing to answer. */
export function isRefusal(error: unknown): boolean {
  return error instanceof ApiError && error.status < 500;
}

/** What the API answers when it broke and has nothing to say. */
const NO_REASON = new Set(["Internal server error", "Something went wrong", "The server returned an empty response"]);

/** Why a load failed, as a sentence: the reason the API gave, else that the server did not answer. */
export function failureReason(error: unknown): string {
  if (!(error instanceof ApiError) || NO_REASON.has(error.message)) return "The server did not answer.";
  return /[.!?]$/.test(error.message) ? error.message : `${error.message}.`;
}

interface TreatyLike<T> {
  data: T | null;
  error: { status: unknown; value: unknown } | null;
}

/**
 * Unwraps an Eden Treaty response: returns the data or throws an `ApiError`,
 * so TanStack Query and mutations see failures as rejections.
 */
export function unwrap<T>(response: TreatyLike<T>): T {
  const { data, error } = response;
  if (error !== null) {
    const status = typeof error.status === "number" ? error.status : 500;
    throw new ApiError(status, messageFromErrorValue(error.value), CodeValueSchema.safeParse(error.value).data?.code);
  }
  if (data === null) throw new ApiError(500, "The server returned an empty response");
  return data;
}

/** A message that is safe to show for any thrown value. */
export function errorMessage(error: unknown, fallback = "Something went wrong"): string {
  return error instanceof Error && error.message.length > 0 ? error.message : fallback;
}

interface AuthCallResult<T> {
  data: T | null;
  error: { status?: number | undefined; message?: string | undefined } | null;
}

/** Like `unwrap`, for the Better-Auth client, whose failures carry `{ status, message }`. */
export function unwrapAuth<T>({ data, error }: AuthCallResult<T>): T {
  if (error !== null) throw new ApiError(error.status ?? 500, error.message ?? "Something went wrong");
  if (data === null) throw new ApiError(500, "The server returned an empty response");
  return data;
}
