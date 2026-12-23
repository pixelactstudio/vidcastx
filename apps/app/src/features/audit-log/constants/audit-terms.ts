import type { AuditFilters } from "#app/features/audit-log/api/audit-queries";

/** What an event can be about, as the API filters it (`targetType`). */
export const AUDIT_KINDS = [
  { value: "member", label: "Members", one: "Member" },
  { value: "invitation", label: "Invitations", one: "Invitation" },
  { value: "api_key", label: "API keys", one: "API key" },
  { value: "webhook", label: "Webhooks", one: "Webhook" },
  { value: "video", label: "Videos", one: "Video" },
  { value: "live_stream", label: "Live streams", one: "Live stream" },
  { value: "organization", label: "Organization and settings", one: "Organization" },
  { value: "domain", label: "Email domains", one: "Email domain" },
  { value: "user", label: "Accounts", one: "Account" },
] as const;

/** Every action the API records, with its name in words. */
export const AUDIT_ACTIONS: Record<string, string> = {
  "api_key.created": "API key created",
  "api_key.updated": "API key updated",
  "api_key.revoked": "API key revoked",
  "domain.added": "Email domain added",
  "domain.verified": "Email domain verified",
  "domain.updated": "Email domain updated",
  "domain.removed": "Email domain removed",
  "invitation.created": "Invitation created",
  "invitation.canceled": "Invitation canceled",
  "live_stream.created": "Live stream created",
  "live_stream.updated": "Live stream updated",
  "live_stream.enabled": "Live stream enabled",
  "live_stream.disabled": "Live stream disabled",
  "live_stream.key_reset": "Stream key reset",
  "live_stream.deleted": "Live stream deleted",
  "lti_platform.created": "Learning platform registered",
  "lti_platform.deleted": "Learning platform removed",
  "member.joined": "Member joined",
  "member.auto_joined": "Member joined by email domain",
  "member.role_changed": "Member role changed",
  "member.folder_access_changed": "Folder access changed",
  "member.left": "Member left",
  "member.removed": "Member removed",
  "organization.created": "Organization created",
  "organization.updated": "Organization updated",
  "organization.settings_changed": "Settings changed",
  "organization.watermark_changed": "Watermark changed",
  "organization.retention_changed": "Retention changed",
  "organization.export_requested": "Export requested",
  "organization.child_created": "Child organization created",
  "organization.child_updated": "Child organization updated",
  "organization.child_deleted": "Child organization deleted",
  "organization.suspended": "Organization suspended",
  "organization.unsuspended": "Organization unsuspended",
  "organization.deleted": "Organization deleted",
  "user.suspended": "Account suspended",
  "user.unsuspended": "Account unsuspended",
  "user.deleted": "Account deleted",
  "video.created": "Video created",
  "video.updated": "Video updated",
  "video.moved": "Video moved",
  "video.published": "Video published",
  "video.visibility_changed": "Video visibility changed",
  "video.trashed": "Video moved to the trash",
  "video.restored": "Video restored",
  "video.deleted": "Video deleted",
  "video.legal_hold_placed": "Legal hold placed",
  "video.legal_hold_lifted": "Legal hold lifted",
  "webhook.created": "Webhook created",
  "webhook.updated": "Webhook updated",
  "webhook.secret_rotated": "Webhook secret rotated",
  "webhook.deleted": "Webhook deleted",
};

export interface AuditChoice {
  filters: AuditFilters;
  /** How far back was asked: a number of days, `date`, or empty. */
  period: string;
}

export const NO_CHOICE: AuditChoice = {
  filters: { targetType: "", actorUserId: "", action: "", since: "" },
  period: "",
};
