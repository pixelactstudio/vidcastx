/**
 * Who may create an account and how people sign in, beyond the sign-up
 * mode: password sign-in can be turned off once an OAuth provider is set
 * up, and sign-up can be limited to some email domains.
 */
export interface SignInPolicy {
  /** Email and password sign-in and sign-up (`PASSWORD_SIGN_IN_ENABLED`). */
  passwordEnabled: boolean;
  /** Domains new accounts may use (`SIGN_UP_ALLOWED_DOMAINS`); empty: any. Invited addresses are always let in. */
  allowedDomains: string[];
}

/** The domain of an address, lower case; empty when the address has none. */
export function emailDomain(email: string): string {
  const at = email.lastIndexOf("@");
  return at === -1
    ? ""
    : email
        .slice(at + 1)
        .trim()
        .toLowerCase();
}

/**
 * Normalizes a list of domains: lower case, without a leading `@`, no
 * blanks or duplicates. `*.example.com` also matches subdomains.
 */
export function normalizeDomains(domains: readonly string[]): string[] {
  const cleaned = domains.map((domain) => domain.trim().toLowerCase().replace(/^@/, "")).filter(Boolean);
  return [...new Set(cleaned)];
}

/** Whether `domain` is one of `allowed`, where `*.example.com` covers example.com and every subdomain of it. */
export function domainAllowed(domain: string, allowed: readonly string[]): boolean {
  return allowed.some((entry) =>
    entry.startsWith("*.") ? domain === entry.slice(2) || domain.endsWith(entry.slice(1)) : domain === entry,
  );
}

/** Whether the policy lets an account be created for `email` without an invitation. */
export function emailDomainAllowed(policy: Pick<SignInPolicy, "allowedDomains">, email: string): boolean {
  return policy.allowedDomains.length === 0 || domainAllowed(emailDomain(email), policy.allowedDomains);
}
