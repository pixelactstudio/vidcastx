import { checkWebhookUrl, isPrivateAddress, pinToAddress, resolveWebhookTarget } from "@server/webhooks/url-guard";
import { describe, expect, it } from "bun:test";

describe("isPrivateAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::",
    "fe80::1",
    "fd12:3456::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "64:ff9b::7f00:1", // NAT64 translation of 127.0.0.1
    "64:ff9b::a9fe:a9fe", // NAT64 translation of 169.254.169.254
    "::7f00:1", // IPv4-compatible 127.0.0.1
    "2002:7f00:1::", // 6to4 embedding 127.0.0.1
    "2002:a9fe:a9fe::1", // 6to4 embedding 169.254.169.254
  ])("treats %s as private", (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });

  it.each(["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"])(
    "treats %s as public",
    (ip) => {
      expect(isPrivateAddress(ip)).toBe(false);
    },
  );
});

const resolvesTo =
  (...addresses: string[]) =>
  () =>
    Promise.resolve(addresses);

describe("checkWebhookUrl", () => {
  it("accepts an https URL that resolves to public addresses", async () => {
    const result = await checkWebhookUrl("https://hooks.example.com/x", {
      allowPrivate: false,
      resolve: resolvesTo("93.184.216.34"),
    });
    expect(result).toEqual({ ok: true });
  });

  it("rejects non-http schemes and embedded credentials", async () => {
    const options = { allowPrivate: false, resolve: resolvesTo("93.184.216.34") };
    expect((await checkWebhookUrl("ftp://example.com/", options)).ok).toBe(false);
    expect((await checkWebhookUrl("https://user:pass@example.com/", options)).ok).toBe(false);
    expect((await checkWebhookUrl("not a url", options)).ok).toBe(false);
  });

  it("rejects private IP literals, including bracketed IPv6", async () => {
    const options = { allowPrivate: false, resolve: resolvesTo() };
    expect((await checkWebhookUrl("http://127.0.0.1:8080/hook", options)).ok).toBe(false);
    expect((await checkWebhookUrl("http://[::1]/hook", options)).ok).toBe(false);
    expect((await checkWebhookUrl("http://169.254.169.254/latest", options)).ok).toBe(false);
  });

  it("rejects a hostname when any resolved address is private", async () => {
    const result = await checkWebhookUrl("https://sneaky.example.com/", {
      allowPrivate: false,
      resolve: resolvesTo("93.184.216.34", "10.0.0.5"),
    });
    expect(result.ok).toBe(false);
  });

  it("rejects a hostname that does not resolve", async () => {
    const result = await checkWebhookUrl("https://nowhere.invalid/", {
      allowPrivate: false,
      resolve: () => Promise.reject(new Error("ENOTFOUND")),
    });
    expect(result.ok).toBe(false);
  });

  it("allows private targets when explicitly enabled", async () => {
    const result = await checkWebhookUrl("http://127.0.0.1:8080/hook", { allowPrivate: true, resolve: resolvesTo() });
    expect(result).toEqual({ ok: true });
  });
});

describe("resolveWebhookTarget", () => {
  it("hands back the validated addresses so the caller can connect to exactly those", async () => {
    const result = await resolveWebhookTarget("https://hooks.example.com/x", {
      allowPrivate: false,
      resolve: resolvesTo("93.184.216.34", "2606:2800:220:1::1"),
    });
    expect(result).toEqual({ ok: true, addresses: ["93.184.216.34", "2606:2800:220:1::1"] });
  });

  it("has nothing to pin for an IP literal or when private targets are allowed", async () => {
    const options = { allowPrivate: false, resolve: resolvesTo() };
    expect(await resolveWebhookTarget("http://93.184.216.34/x", options)).toEqual({ ok: true, addresses: [] });
    expect(await resolveWebhookTarget("http://127.0.0.1/x", { ...options, allowPrivate: true })).toEqual({
      ok: true,
      addresses: [],
    });
  });

  it("refuses what checkWebhookUrl refuses", async () => {
    const result = await resolveWebhookTarget("https://sneaky.example.com/", {
      allowPrivate: false,
      resolve: resolvesTo("93.184.216.34", "64:ff9b::7f00:1"),
    });
    expect(result.ok).toBe(false);
  });
});

describe("pinToAddress", () => {
  it("connects to the address but keeps the original host for Host and TLS", () => {
    expect(pinToAddress("https://hooks.example.com/a/b?c=1", "93.184.216.34")).toEqual({
      url: "https://93.184.216.34/a/b?c=1",
      host: "hooks.example.com",
      serverName: "hooks.example.com",
    });
  });

  it("keeps a non-default port in the Host header and brackets IPv6 addresses", () => {
    expect(pinToAddress("https://hooks.example.com:8443/x", "2606:2800:220:1::1")).toEqual({
      url: "https://[2606:2800:220:1::1]:8443/x",
      host: "hooks.example.com:8443",
      serverName: "hooks.example.com",
    });
  });

  it("sends no TLS server name over plain http", () => {
    expect(pinToAddress("http://hooks.example.com:8080/x", "93.184.216.34")).toEqual({
      url: "http://93.184.216.34:8080/x",
      host: "hooks.example.com:8080",
      serverName: undefined,
    });
  });
});
