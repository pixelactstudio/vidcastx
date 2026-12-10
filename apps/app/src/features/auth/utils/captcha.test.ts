import { describe, expect, it } from "vitest";

import { captchaFetchOptions } from "./captcha";

describe("captchaFetchOptions", () => {
  it("sends the answer in the header the API reads", () => {
    expect(captchaFetchOptions("tok")).toEqual({ headers: { "x-captcha-response": "tok" } });
  });

  it("sends nothing without an answer", () => {
    expect(captchaFetchOptions(null)).toBeUndefined();
  });
});
