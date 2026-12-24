import type { AppPlayerOptions } from "#app/components/app-player";

/** The organization's branding, as the page settings carry it. */
export interface PageBranding {
  name: string | null;
  logoUrl: string | null;
  accentColor: string | null;
  playerColor: string | null;
}

// The API only stores host names and `*.` wildcards; anything else never reaches a header.
const HOST_SOURCE = /^(?:\*\.)?[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)*(?::\d{1,5})?$/;

/**
 * The `Content-Security-Policy` of the embed: any site may frame it when the list is empty;
 * otherwise this app and the listed sites only (`*.example.com` covers its subdomains).
 */
export function embedFramePolicy(embedDomains: readonly string[]): string {
  const hosts = embedDomains.map((domain) => domain.toLowerCase()).filter((domain) => HOST_SOURCE.test(domain));
  if (embedDomains.length === 0) return "frame-ancestors *";
  return ["frame-ancestors 'self'", ...hosts].join(" ");
}

/** The name viewers see in titles and headers: the organization's brand, else this install's product name. */
export function siteName(branding: PageBranding | null | undefined, productName: string): string {
  return branding?.name ?? productName;
}

/** The player's colour is the link's `color` when it has one, else the organization's. */
export function brandedPlayerOptions(
  options: AppPlayerOptions,
  branding: PageBranding | null | undefined,
): AppPlayerOptions {
  const color = branding?.playerColor;
  if (options.accentColor !== undefined || !color) return options;
  return { ...options, accentColor: color };
}
