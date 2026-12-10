/** The settings whose combinations the startup check reads (a subset of `env`). */
export interface ConfigCheckSettings {
  NODE_ENV: "development" | "test" | "production";
  API_PUBLIC_URL: string;
  APP_URL?: string | undefined;
  BETTER_AUTH_URL: string;
  TRUSTED_ORIGINS: readonly string[];
  SMTP_HOST?: string | undefined;
  EMAIL_VERIFICATION_REQUIRED?: boolean | undefined;
  TRUST_PROXY: boolean;
  TRUSTED_PROXIES?: string | undefined;
  LIVE_ENABLED: boolean;
  LIVE_READ_SECRET?: string | undefined;
}

export interface ConfigCheck {
  /** Combinations that cannot work: the API refuses to start. */
  errors: string[];
  /** Combinations that work but are risky or likely mistakes: logged at startup. */
  warnings: string[];
}

function originOf(url: string): string | null {
  return URL.canParse(url) ? new URL(url).origin : null;
}

function hostnameOf(url: string): string | null {
  return URL.canParse(url) ? new URL(url).hostname : null;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function isPlainHttpPublic(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname } = new URL(url);
  return protocol === "http:" && !LOCAL_HOSTS.has(hostname);
}

/**
 * Checks settings against each other. Each env.ts validates its variables alone; the mistakes
 * self-hosters actually hit are combinations (troubleshooting.mdx lists their symptoms).
 */
export function checkConfig(settings: ConfigCheckSettings): ConfigCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const appUrl = settings.APP_URL ?? settings.TRUSTED_ORIGINS[0];
  const appOrigin = appUrl ? originOf(appUrl) : null;

  if (appOrigin && !settings.TRUSTED_ORIGINS.some((origin) => originOf(origin) === appOrigin)) {
    errors.push(`APP_URL (${appOrigin}) is not in TRUSTED_ORIGINS: the web app could not call the API or sign in.`);
  }
  if (settings.EMAIL_VERIFICATION_REQUIRED === true && !settings.SMTP_HOST) {
    errors.push(
      "EMAIL_VERIFICATION_REQUIRED=true without SMTP_HOST: verification links would only reach the log, so no new user could sign in.",
    );
  }

  if (appUrl && hostnameOf(appUrl) !== hostnameOf(settings.API_PUBLIC_URL)) {
    warnings.push(
      `APP_URL (${String(hostnameOf(appUrl))}) and API_PUBLIC_URL (${String(hostnameOf(settings.API_PUBLIC_URL))}) have different host names: browsers may not send the session cookie, which shows as a sign-in loop.`,
    );
  }
  if (originOf(settings.BETTER_AUTH_URL) !== originOf(settings.API_PUBLIC_URL)) {
    warnings.push(
      "BETTER_AUTH_URL and API_PUBLIC_URL differ: OAuth callbacks and email links are built from BETTER_AUTH_URL.",
    );
  }
  if (settings.NODE_ENV === "production") {
    const publicUrls: [string, string | undefined][] = [
      ["API_PUBLIC_URL", settings.API_PUBLIC_URL],
      ["APP_URL", appUrl],
    ];
    for (const [name, url] of publicUrls) {
      if (url && isPlainHttpPublic(url)) {
        warnings.push(
          `${name} uses http:// in production: session cookies are not Secure and browsers block mixed content.`,
        );
      }
    }
  }
  if (settings.TRUST_PROXY && settings.TRUSTED_PROXIES) {
    warnings.push("TRUST_PROXY and TRUSTED_PROXIES are both set: TRUSTED_PROXIES wins.");
  }
  if (settings.LIVE_ENABLED && !settings.LIVE_READ_SECRET) {
    warnings.push(
      "LIVE_ENABLED=true without LIVE_READ_SECRET: no live worker can read a stream, so nothing goes live.",
    );
  }
  return { errors, warnings };
}

/** Logs the outcome; returns false when the API must not start. */
export function reportConfigCheck(check: ConfigCheck): boolean {
  for (const warning of check.warnings) console.warn(`[config] ${warning}`);
  for (const error of check.errors) console.error(`[config] ${error}`);
  return check.errors.length === 0;
}
