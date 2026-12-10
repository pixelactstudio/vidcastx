import { describe, expect, it } from "vitest";

import { totpSecret } from "#app/features/settings/utils/totp";

describe("totpSecret", () => {
  it("reads the secret of an otpauth URI, in groups of four", () => {
    expect(totpSecret("otpauth://totp/Vidcastx:ada%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Vidcastx")).toBe(
      "JBSW Y3DP EHPK 3PXP",
    );
  });

  it("is empty without a secret", () => {
    expect(totpSecret("otpauth://totp/Vidcastx")).toBe("");
  });
});
