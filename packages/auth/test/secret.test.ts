import { describe, expect, it } from "vitest";

import { secretProblem, signingSecret } from "../src/secret";

const STRONG = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";

describe("secretProblem", () => {
  it("accepts anything outside production", () => {
    expect(secretProblem("supersecret", false)).toBeNull();
    expect(secretProblem("x", false)).toBeNull();
  });

  it("refuses a short secret in production", () => {
    expect(secretProblem("a".repeat(31), true)).toMatch(/at least 32 characters/);
    expect(secretProblem("a".repeat(32), true)).toBeNull();
  });

  it("refuses the example values even when they are long enough", () => {
    expect(secretProblem("super_secret_random_string_for_signing_tokens", true)).toMatch(/example value/);
    expect(secretProblem("SuperSecret", true)).toMatch(/example value/);
  });

  it("accepts a generated secret", () => {
    expect(secretProblem(STRONG, true)).toBeNull();
  });
});

describe("signingSecret", () => {
  it("fails validation with the reason in production", () => {
    const result = signingSecret(true).safeParse("transcoder_shared_secret");
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toMatch(/example value/);
    expect(signingSecret(true).safeParse(STRONG).success).toBe(true);
  });

  it("still needs a value outside production", () => {
    expect(signingSecret(false).safeParse("").success).toBe(false);
    expect(signingSecret(false).safeParse("dev").success).toBe(true);
  });
});
