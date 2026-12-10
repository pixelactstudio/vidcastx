import { env } from "@server/env";

/**
 * Runtime upload limits. Mutable so tests can change them; production reads
 * them once from the environment.
 */
export const uploadSettings = {
  /** Largest file a multipart or direct upload may store (`UPLOAD_MAX_BYTES`). */
  maxBytes: env.UPLOAD_MAX_BYTES,
};

/** The highest part number S3 accepts in a multipart upload. */
export const MAX_PART_NUMBER = 10_000;

const UNITS = ["bytes", "KiB", "MiB", "GiB", "TiB"] as const;

/** `1 MiB`, `20 GiB`, `1.5 GiB`: a byte count for people. */
export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return `${rounded} ${UNITS[unit] ?? "bytes"}`;
}

/** The refusal for a file over the limit. */
export function fileTooLarge() {
  return {
    ok: false as const,
    code: 413 as const,
    error: `The file is larger than this server accepts (${formatBytes(uploadSettings.maxBytes)})`,
  };
}

/** The refusal for a declared size over the limit, or null when it fits (or was not declared). */
export function refuseDeclaredSize(size: number | undefined) {
  return size !== undefined && size > uploadSettings.maxBytes ? fileTooLarge() : null;
}
