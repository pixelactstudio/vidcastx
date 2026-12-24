import type { DocumentDecoration } from "elysia/types";

/** The tags of the public API reference, in the order the docs list them. */
export const API_TAGS = [
  { name: "Videos", description: "Create, upload, update, trash and delete videos." },
  {
    name: "Uploads",
    description: "Direct uploads: a URL your server creates so a browser uploads a video without any key.",
  },
  { name: "Folders", description: "Organise videos into folders and browse the library." },
  {
    name: "Playlists",
    description: "Ordered lists of videos, with a public page and embed for public ones.",
  },
  {
    name: "Accessibility",
    description: "The organization's accessibility report: captions, transcripts and audio description per video.",
  },
  {
    name: "Abuse Reports",
    description: "Reports viewers file from public pages, and taking videos down.",
  },
  { name: "Search", description: "Find videos and moments across the library by text and by meaning." },
  { name: "Playback", description: "Public playback: metadata, HLS playlists, poster, preview and view counting." },
  {
    name: "Live Streams",
    description:
      "Live streams an encoder publishes to, their stream keys and their sessions. Off unless `LIVE_ENABLED` is set.",
  },
  { name: "API Keys", description: "Create and revoke the organization's API keys." },
  {
    name: "Signing Keys",
    description:
      "Key pairs your servers sign playback tokens with, so private videos play without an API call per viewer.",
  },
  {
    name: "Webhooks",
    description: "Endpoints that receive signed video, upload and live stream events, and their delivery log.",
  },
  {
    name: "Organization",
    description:
      "The organization's settings (defaults for new videos and live streams, media, AI, trash, branding), its limits, email domains, folder access and child organizations.",
  },
  {
    name: "Audit",
    description:
      "The organization's audit log: who changed members, keys, settings, videos, webhooks and live streams.",
  },
  {
    name: "Admin",
    description:
      "Instance administration for the people `INSTANCE_ADMIN_EMAILS` names: users, organizations and per-organization limits.",
  },
  {
    name: "System",
    description: "Checks of the instance's own setup for organization owners, such as email delivery.",
  },
] as const;

export type ApiTag = (typeof API_TAGS)[number]["name"];

/**
 * Who may call an operation:
 * - `org` — an API key (`Authorization: Bearer`) or a signed-in session
 * - `session` — a signed-in session only; API keys are refused
 * - `public` — nobody needs to sign in (signed videos need `?token=`)
 */
export type OperationAuth = "org" | "session" | "public";

const SECURITY: Record<OperationAuth, Record<string, string[]>[]> = {
  org: [{ apiKey: [] }, { sessionCookie: [] }],
  session: [{ sessionCookie: [] }],
  public: [],
};

/** The `detail` of a route: its tag, summary and the credentials it accepts. */
export function operation(
  tag: ApiTag,
  summary: string,
  options: { auth?: OperationAuth; description?: string; responses?: DocumentDecoration["responses"] } = {},
): DocumentDecoration {
  return {
    tags: [tag],
    summary,
    ...(options.description ? { description: options.description } : {}),
    security: SECURITY[options.auth ?? "org"],
    ...(options.responses ? { responses: options.responses } : {}),
  };
}
