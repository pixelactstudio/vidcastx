import { t } from "elysia";

import { DOMAIN_PATTERN, MAX_EMBED_DOMAINS, MAX_IP_RULES } from "./rules";

/** Most calls to action per video. */
export const MAX_CALLS_TO_ACTION = 10;
/** Shortest and longest viewing password. */
export const PASSWORD_MIN_LENGTH = 4;
export const PASSWORD_MAX_LENGTH = 128;

const AccessMode = t.Union([t.Literal("token"), t.Literal("password"), t.Literal("members")], {
  description:
    "Who may watch the video while it is private, besides holders of a playback token your server mints: `token` nobody else, `password` anyone who types its password on the watch page or embed, `members` signed-in members of the organization. A public video plays for anyone with its playback ID, whatever this says.",
});

const EmbedDomains = t.Array(t.String({ pattern: DOMAIN_PATTERN, maxLength: 253 }), {
  maxItems: MAX_EMBED_DOMAINS,
  description:
    "Host names that may embed and play it (`example.com`, or `*.example.com` for its subdomains). Empty: any site.",
});

const IpRules = (description: string) =>
  t.Array(t.String({ minLength: 2, maxLength: 64 }), { maxItems: MAX_IP_RULES, description });

const CallToAction = t.Object({
  id: t.String({ description: "Set by the API; send it back to keep the same call to action." }),
  placement: t.Union([t.Literal("overlay"), t.Literal("end")], {
    description: "`overlay` shows over the video from `startSeconds` to `endSeconds`; `end` shows on the end screen.",
  }),
  text: t.String({ maxLength: 140, description: "The message, such as `Get the full course`." }),
  buttonLabel: t.String({ minLength: 1, maxLength: 40, description: "The button's label, such as `Enroll`." }),
  url: t.String({ description: "The http(s) link the button opens in a new tab." }),
  startSeconds: t.Nullable(t.Number({ minimum: 0, description: "Overlay: when it appears. Null for `end`." })),
  endSeconds: t.Nullable(
    t.Number({ minimum: 0, description: "Overlay: when it goes away; null: until the video ends." }),
  ),
});

const CallToActionInput = t.Composite([
  t.Omit(CallToAction, ["id", "url"]),
  t.Object({
    id: t.Optional(t.String({ pattern: "^cta_[A-Za-z0-9_-]{1,40}$", description: "Keep an existing one's ID." })),
    url: t.String({ pattern: String.raw`^https?://\S+$`, maxLength: 2048, description: "An http(s) URL." }),
  }),
]);

/** What `GET /v1/videos/:id/viewer-settings` answers. Never the password, only whether one is set. */
export const VideoViewerSettingsResponse = t.Object({
  access: AccessMode,
  hasPassword: t.Boolean({ description: "Whether a viewing password is set." }),
  watchPageEnabled: t.Nullable(
    t.Boolean({ description: "The watch page and oEmbed. `null`: the organization's setting." }),
  ),
  embedEnabled: t.Nullable(t.Boolean({ description: "The embed. `null`: the organization's setting." })),
  embedDomains: t.Nullable(EmbedDomains),
  ipAllowList: t.Nullable(IpRules("Addresses and CIDR ranges that may play it. `null`: the organization's.")),
  ipDenyList: t.Nullable(IpRules("Addresses and CIDR ranges that may not play it. `null`: the organization's.")),
  callsToAction: t.Array(CallToAction),
  effective: t.Object(
    {
      watchPage: t.Boolean(),
      embed: t.Boolean(),
      embedDomains: t.Array(t.String()),
      ipAllowList: t.Array(t.String()),
      ipDenyList: t.Array(t.String()),
    },
    { description: "What applies now, with the organization's settings filled in." },
  ),
});

/** What `PATCH /v1/videos/:id/viewer-settings` takes: any subset. */
export const UpdateVideoViewerSettingsBody = t.Partial(
  t.Object({
    access: AccessMode,
    password: t.Nullable(
      t.String({
        minLength: PASSWORD_MIN_LENGTH,
        maxLength: PASSWORD_MAX_LENGTH,
        description: "Sets the viewing password (stored hashed); `null` removes it. `password` access needs one.",
      }),
    ),
    watchPageEnabled: t.Nullable(t.Boolean()),
    embedEnabled: t.Nullable(t.Boolean()),
    embedDomains: t.Nullable(EmbedDomains),
    ipAllowList: t.Nullable(IpRules("Addresses and CIDR ranges that may play it. `null`: the organization's.")),
    ipDenyList: t.Nullable(IpRules("Addresses and CIDR ranges that may not play it. `null`: the organization's.")),
    callsToAction: t.Array(CallToActionInput, {
      maxItems: MAX_CALLS_TO_ACTION,
      description: "Replaces the whole list. At most one `end` call to action.",
    }),
  }),
);

/** What `GET /v1/playback/:playbackId/page` answers: how a watch page or embed should look and behave. */
export const PlaybackPageResponse = t.Object({
  access: t.Union([t.Literal("public"), t.Literal("token"), t.Literal("password"), t.Literal("members")], {
    description:
      "`public` plays with the playback ID; `token` needs a playback token; `password` and `members` can get one with `POST …/unlock` or `POST …/member-token`.",
  }),
  watchPage: t.Boolean({ description: "Whether the watch page and oEmbed answer for it." }),
  embed: t.Boolean({ description: "Whether the embed answers for it." }),
  embedDomains: t.Array(t.String(), {
    description: "Host names that may frame the embed and play it. Empty: any site.",
  }),
  branding: t.Object({
    name: t.Nullable(t.String()),
    logoUrl: t.Nullable(t.String()),
    accentColor: t.Nullable(t.String()),
    playerColor: t.Nullable(t.String({ description: "The player's colour: its own setting, else the accent." })),
  }),
});

export const UnlockPlaybackBody = t.Object({ password: t.String({ minLength: 1, maxLength: PASSWORD_MAX_LENGTH }) });

/** A playback token minted for a viewer who passed a password or membership check. */
export const ViewerTokenResponse = t.Object({
  token: t.String({ description: "Pass it as `?token=` on every playback URL." }),
  expiresAt: t.String({ format: "date-time" }),
});

/** A call to action as players get it in the playback metadata. */
export const PlaybackCallToAction = CallToAction;

export const ErrorResponse = t.Object({ error: t.String() });
