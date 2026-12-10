import { readFileSync } from "node:fs";

/** The suffix that names a file holding a setting's value: `JWT_SECRET_FILE=/run/secrets/jwt`. */
const FILE_SUFFIX = "_FILE";

/** Thrown when a setting is given both directly and as a file, or its file cannot be read. */
export class EnvFileError extends Error {
  override name = "EnvFileError";
}

type Environment = Record<string, string | undefined>;

/**
 * The environment, where reading `<NAME>` reads the file `<NAME>_FILE` names when that is set, for secrets mounted
 * as files (Docker and Kubernetes secrets) instead of plain variables. A file's single trailing newline is dropped.
 * Setting both `<NAME>` and `<NAME>_FILE` is an error, as in the official Postgres image. Each `env.ts` passes its
 * `process.env` through this before validating it.
 *
 * Files are read only for the settings the service asks for, so a `_FILE` variable that belongs to something else
 * (a CI runner's `PATCH_FILE`, say) is left alone.
 */
export function withFileSecrets(source: Environment): Environment {
  const read = new Map<string, string>();
  const fileValue = (environment: Environment, name: string): string | undefined => {
    const path = environment[`${name}${FILE_SUFFIX}`];
    if (path === undefined || path === "") return undefined;
    const direct = environment[name];
    if (direct !== undefined && direct !== "") {
      throw new EnvFileError(`${name} and ${name}${FILE_SUFFIX} are both set: keep one`);
    }
    const cached = read.get(name);
    if (cached !== undefined) return cached;
    const value = readSecret(`${name}${FILE_SUFFIX}`, path);
    read.set(name, value);
    return value;
  };
  return new Proxy<Environment>(
    { ...source },
    {
      get(target, property, receiver) {
        if (typeof property === "string") {
          const value = fileValue(target, property);
          if (value !== undefined) return value;
        }
        return Reflect.get(target, property, receiver);
      },
      has(target, property) {
        if (Reflect.has(target, property)) return true;
        if (typeof property !== "string") return false;
        const path = target[`${property}${FILE_SUFFIX}`];
        return path !== undefined && path !== "";
      },
    },
  );
}

function readSecret(key: string, path: string): string {
  try {
    return readFileSync(path, "utf8").replace(/\r?\n$/, "");
  } catch (error) {
    throw new EnvFileError(`${key}: cannot read ${path}`, { cause: error });
  }
}
