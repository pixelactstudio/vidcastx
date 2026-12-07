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
};
