import type { CSSProperties } from "react";

import type { AppPlayerOptions } from "#app/components/app-player";

/** Inline theme variables: the shadcn tokens a branded page overrides. */
export type ThemeVariables = CSSProperties & Partial<Record<"--primary" | "--primary-foreground" | "--ring", string>>;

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

const HEX_COLOR = /^#[\da-f]{6}$/i;

/** An 8-bit sRGB channel as linear light. WCAG's 0.03928 threshold falls between 10 and 11 out of 255. */
function linear(channel: number): number {
  const value = channel / 255;
  return channel <= 10 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** Black or white, whichever reads better on a `#rrggbb` colour (WCAG relative luminance). */
function textOn(color: string): string {
  const rgb = Number.parseInt(color.slice(1), 16);
  const luminance = 0.2126 * linear((rgb >> 16) & 255) + 0.7152 * linear((rgb >> 8) & 255) + 0.0722 * linear(rgb & 255);
  return luminance > 0.179 ? "#000000" : "#ffffff";
}

/** The theme variables a page sets for the organization's accent: buttons and focus rings take it. */
export function accentVariables(accentColor: string | null | undefined): ThemeVariables {
  if (!accentColor || !HEX_COLOR.test(accentColor)) return {};
  const color = accentColor.toLowerCase();
  return { "--primary": color, "--primary-foreground": textOn(color), "--ring": color };
}
