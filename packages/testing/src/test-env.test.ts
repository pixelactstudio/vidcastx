import { afterEach, describe, expect, it } from "vitest";

import { applyTestEnv } from "./test-env";

const KEYS = ["VIDCASTX_TEST_A", "VIDCASTX_TEST_B"];

afterEach(() => {
  for (const key of KEYS) Reflect.deleteProperty(process.env, key);
});

describe("applyTestEnv", () => {
  it("fills defaults only where a variable is unset or empty", () => {
    process.env.VIDCASTX_TEST_A = "from-shell";
    process.env.VIDCASTX_TEST_B = "";

    applyTestEnv({ defaults: { VIDCASTX_TEST_A: "default", VIDCASTX_TEST_B: "default" } });

    expect(process.env.VIDCASTX_TEST_A).toBe("from-shell");
    expect(process.env.VIDCASTX_TEST_B).toBe("default");
  });

  it("always applies overrides", () => {
    process.env.VIDCASTX_TEST_A = "from-shell";

    applyTestEnv({ overrides: { VIDCASTX_TEST_A: "" } });

    expect(process.env.VIDCASTX_TEST_A).toBe("");
  });
});
