# Security Policy

## Supported Versions

| Version                                 | Security fixes                                                                                              |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Newest release (`vX.Y.Z` tag)           | Yes, in a new patch release.                                                                                |
| Older releases                          | No. Upgrade to the newest release.                                                                          |
| `dev` branch (before the first release) | Yes. No release is published yet: fixes land on `dev`, the branch the install guide builds from until v1. |

Once v1.0.0 is out, the newest minor release of the newest major gets fixes. A change to this window is announced in the release notes.

## Reporting a Vulnerability

**Please do not disclose vulnerabilities publicly before a fix is released.**

Preferred channel:

- **GitHub Private Security Advisories:** [Submit a private report](https://github.com/pixelactstudio/vidcastx/security/advisories/new)

Alternative:

- **Email:** chaudhary.dev.talan@gmail.com — PGP available on request.

### What to include

- Affected component (API route, worker, package, etc.)
- Reproduction steps or proof-of-concept
- Impact — what an attacker can do
- Suggested fix, if any

### Response times

- **Acknowledgement:** within 48 hours of receipt.
- **Triage + severity assessment:** within 5 business days.
- **Fix ETA:** communicated after triage; depends on severity and complexity.
- **Disclosure:** coordinated with the reporter; CVE requested for high / critical issues.

## Scope

In scope:

- API endpoints under `apps/api`
- Auth flows (Better-Auth, sessions, the workers' tokens on the internal endpoints)
- Frontend at `apps/app` (XSS, CSRF, leaked tokens)
- Video and live pipeline (upload presign, transcoder and live workers, MediaMTX auth, playback tokens)
- The published images and the self-hosting files: `docker-compose.prod.yml`, `docker-compose.live-node.yml`, the example settings files, `deploy/` and their defaults. An unsafe default we ship is our bug.
- Workflow definitions under `.github/`

Out of scope:

- An install that changed the shipped defaults to unsafe ones (for example publishing Postgres or Redis, or `WEBHOOKS_ALLOW_PRIVATE_URLS=true` on a shared network)
- Issues in dependencies already tracked publicly (report upstream)
- DoS via brute force or volumetric attack
- Findings against default-disabled features

## Security Best Practices for Operators

The self-hosting docs' Security page (`apps/docs/content/docs/self-hosting/security.mdx`) is the full guide. In short:

- Run behind TLS, with the web app and the API on one host name. Terminate TLS at a reverse proxy and set `TRUST_PROXY` only behind one.
- Generate every secret in your settings file with `openssl rand -hex`, keep that file out of git and readable by its owner only, and rotate a secret as the Security page describes (`BETTER_AUTH_SECRET`, `JWT_SECRET`, `TRANSCODER_SECRET`, `PLAYBACK_SIGNING_SECRET`, OAuth client secrets).
- The services use scoped accounts: the API's database role (`POSTGRES_APP_USER`) and the bucket user (`MINIO_APP_USER`). Give remote workers and live nodes those keys, never the Postgres owner or the MinIO root keys, and use least-privilege IAM with a managed database or S3 provider.
- Verify the images' cosign signatures before running a release, and upgrade when a release fixes a vulnerability.
- Enable 2FA on your GitHub, hosting, DNS and database provider accounts.

## Responsible Disclosure

We credit researchers who follow this policy in the security advisory they surface. Thank you for keeping the ecosystem safe.
