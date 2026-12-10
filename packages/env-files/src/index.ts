import { readFileSync } from "node:fs";

/** The suffix that names a file holding a setting's value: `JWT_SECRET_FILE=/run/secrets/jwt`. */
const FILE_SUFFIX = "_FILE";

/** Thrown when a setting is given both directly and as a file, or its file cannot be read. */
export class EnvFileError extends Error {
  override name = "EnvFileError";
}

type Environment = Record<string, string | undefined>;

/**
 * The environment with every `<NAME>_FILE` setting read into `<NAME>`, for secrets mounted as files (Docker and
 * Kubernetes secrets) instead of plain variables. A file's single trailing newline is dropped. Setting both
 * `<NAME>` and `<NAME>_FILE` is an error, as in the official Postgres image. Each `env.ts` passes its
 * `process.env` through this before validating it.
 */
export function withFileSecrets(source: Environment): Environment {
  const resolved: Environment = { ...source };
  for (const [key, path] of Object.entries(source)) {
    if (!key.endsWith(FILE_SUFFIX) || key === FILE_SUFFIX || path === undefined || path === "") continue;
    const name = key.slice(0, -FILE_SUFFIX.length);
    const direct = source[name];
    if (direct !== undefined && direct !== "") {
      throw new EnvFileError(`${name} and ${key} are both set: keep one`);
    }
    resolved[name] = readSecret(key, path);
  }
  return resolved;
}

function readSecret(key: string, path: string): string {
  try {
    return readFileSync(path, "utf8").replace(/\r?\n$/, "");
  } catch (error) {
    throw new EnvFileError(`${key}: cannot read ${path}`, { cause: error });
  }
}
