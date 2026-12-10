import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { EnvFileError, withFileSecrets } from "./index";

describe("withFileSecrets (OPS-26)", () => {
  let directory = "";

  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), "env-files-"));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  function secretFile(name: string, contents: string): string {
    const file = path.join(directory, name);
    writeFileSync(file, contents);
    return file;
  }

  it("reads <NAME>_FILE into <NAME>, without the trailing newline", () => {
    const env = withFileSecrets({ JWT_SECRET_FILE: secretFile("jwt", "s3cret\n"), PORT: "4001" });
    expect(env.JWT_SECRET).toBe("s3cret");
    expect(env.PORT).toBe("4001");
  });

  it("keeps a value's own inner newlines and a Windows line ending is dropped", () => {
    expect(withFileSecrets({ KEY_FILE: secretFile("key", "a\nb\r\n") }).KEY).toBe("a\nb");
  });

  it("leaves the environment alone when no file is named", () => {
    const source = { JWT_SECRET: "direct", EMPTY_FILE: "" };
    expect(withFileSecrets(source)).toEqual(source);
  });

  it("does not change the environment it was given", () => {
    const source = { JWT_SECRET_FILE: secretFile("jwt", "s3cret") };
    withFileSecrets(source);
    expect(source).toEqual({ JWT_SECRET_FILE: source.JWT_SECRET_FILE });
  });

  it("refuses a setting given both ways", () => {
    expect(() => withFileSecrets({ JWT_SECRET: "direct", JWT_SECRET_FILE: secretFile("jwt", "file") })).toThrow(
      EnvFileError,
    );
  });

  it("says which file it could not read", () => {
    expect(() => withFileSecrets({ JWT_SECRET_FILE: path.join(directory, "missing") })).toThrow(
      /JWT_SECRET_FILE: cannot read/,
    );
  });
});
