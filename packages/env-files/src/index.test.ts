import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createEnv } from "@t3-oss/env-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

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
    const env = withFileSecrets({ JWT_SECRET: "direct", JWT_SECRET_FILE: secretFile("jwt", "file") });
    expect(() => env.JWT_SECRET).toThrow(EnvFileError);
  });

  it("says which file it could not read", () => {
    const env = withFileSecrets({ JWT_SECRET_FILE: path.join(directory, "missing") });
    expect(() => env.JWT_SECRET).toThrow(/JWT_SECRET_FILE: cannot read/);
  });

  it("reads only the files of the settings asked for, so another tool's _FILE variable is left alone", () => {
    const env = withFileSecrets({ PATCH_FILE: path.join(directory, "missing"), PORT: "4001" });
    expect(env.PORT).toBe("4001");
    expect(Object.entries(env)).toEqual([
      ["PATCH_FILE", path.join(directory, "missing")],
      ["PORT", "4001"],
    ]);
  });

  it("says a setting given as a file is set", () => {
    const env = withFileSecrets({ JWT_SECRET_FILE: secretFile("jwt", "s3cret"), EMPTY_FILE: "" });
    expect("JWT_SECRET" in env).toBe(true);
    expect("EMPTY" in env).toBe(false);
    expect("PORT" in env).toBe(false);
  });

  it("reads a file once, however often the setting is read", () => {
    const file = secretFile("jwt", "first");
    const env = withFileSecrets({ JWT_SECRET_FILE: file });
    expect(env.JWT_SECRET).toBe("first");
    writeFileSync(file, "second");
    expect(env.JWT_SECRET).toBe("first");
  });

  it("has no symbol keys, like a plain environment", () => {
    const env = withFileSecrets({ PORT: "4001" });
    expect(Reflect.get(env, Symbol.iterator)).toBeUndefined();
    expect(Symbol.iterator in env).toBe(false);
    expect("PORT" in env).toBe(true);
  });

  it("feeds createEnv, as each env.ts uses it", () => {
    const env = createEnv({
      server: { JWT_SECRET: z.string().min(1), PORT: z.coerce.number() },
      runtimeEnv: withFileSecrets({
        JWT_SECRET_FILE: secretFile("jwt", "s3cret\n"),
        PATCH_FILE: path.join(directory, "missing"),
        PORT: "4001",
        EMPTY: "",
      }),
      emptyStringAsUndefined: true,
    });
    expect(env.JWT_SECRET).toBe("s3cret");
    expect(env.PORT).toBe(4001);
  });
});
