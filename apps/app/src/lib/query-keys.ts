/**
 * Query-key roots. Everything the API returns is scoped to the active
 * organization, so the organization id leads every key: switching
 * organizations can never show another organization's cached data.
 */
export const queryKeys = {
  /** Folder browsing and the trash. */
  library: (orgId: string) => ["org", orgId, "library"] as const,
  /** Single-video reads: detail, insights, transcript, playback token. */
  videos: (orgId: string) => ["org", orgId, "videos"] as const,
  /** Search results. */
  search: (orgId: string) => ["org", orgId, "search"] as const,
  /** API keys and webhooks. */
  developers: (orgId: string) => ["org", orgId, "developers"] as const,
  /** Playlists: list, detail and the picker of videos to add. */
  playlists: (orgId: string) => ["org", orgId, "playlists"] as const,
  /** Abuse reports and the accessibility report. */
  moderation: (orgId: string) => ["org", orgId, "moderation"] as const,
  /** Live streams: list, detail, sessions, health, playback token. */
  liveStreams: (orgId: string) => ["org", orgId, "live-streams"] as const,
  /** The organization's settings (defaults for new videos and streams, AI, trash, branding). */
  organizationSettings: (orgId: string) => ["org", orgId, "settings"] as const,
  /** The organization's AI settings and usage. */
  ai: (orgId: string) => ["org", orgId, "ai"] as const,
  /** Members and invitations. */
  members: (orgId: string) => ["org", orgId, "members"] as const,
  /** Who may do what: email domains, folder access, child organizations. */
  access: (orgId: string) => ["org", orgId, "access"] as const,
  /** Viewer analytics of the organization and its videos. */
  analytics: (orgId: string) => ["org", orgId, "analytics"] as const,
  /** The audit log. */
  audit: (orgId: string) => ["org", orgId, "audit"] as const,
  /** The instance administrator's lists of users and organizations; not tied to an organization. */
  admin: () => ["instance", "admin"] as const,
  /** The signed-in user's own sessions and sign-in methods; not tied to an organization. */
  account: (userId: string) => ["user", userId, "account"] as const,
};
