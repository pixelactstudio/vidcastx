import { describe, expect, it } from "vitest";

import { encryptionParams } from "../src/encryption";

describe("encryptionParams (MKT-38)", () => {
  it("sends nothing by default, so the bucket's default encryption applies", () => {
    expect(encryptionParams(undefined, undefined)).toEqual({});
  });

  it("asks for provider-managed keys", () => {
    expect(encryptionParams("AES256", undefined)).toEqual({ ServerSideEncryption: "AES256" });
  });

  it("asks for KMS, with the default key or a named one", () => {
    expect(encryptionParams("aws:kms", undefined)).toEqual({ ServerSideEncryption: "aws:kms" });
    expect(encryptionParams("aws:kms", "alias/vidcastx")).toEqual({
      ServerSideEncryption: "aws:kms",
      SSEKMSKeyId: "alias/vidcastx",
    });
  });

  it("refuses a KMS key without KMS encryption", () => {
    expect(() => encryptionParams(undefined, "alias/vidcastx")).toThrow("S3_SSE=aws:kms");
    expect(() => encryptionParams("AES256", "alias/vidcastx")).toThrow("S3_SSE=aws:kms");
  });
});
