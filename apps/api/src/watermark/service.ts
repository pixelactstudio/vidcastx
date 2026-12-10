import type { TranscodeWatermark, WatermarkPosition } from "@vidcastx/queue/types";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

export const MAX_WATERMARK_TEXT = 100;
export const MIN_WATERMARK_OPACITY = 10;
export const DEFAULT_WATERMARK_POSITION: WatermarkPosition = "bottom-right";
export const DEFAULT_WATERMARK_OPACITY = 60;

/** Statuses in which a video has not been transcoded yet, so its own watermark still applies. */
const BEFORE_TRANSCODE = new Set(["draft", "uploaded", "queued"]);

/** The organization's watermark: `text` null means none. */
export interface OrganizationWatermark {
  text: string | null;
  position: WatermarkPosition;
  opacity: number;
}

/** A video's choice: the organization's watermark, its own text, or none. */
export type VideoWatermarkMode = "organization" | "custom" | "off";

/** C0 and C1 control characters: line breaks, tabs, escapes. */
function isControlCharacter(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f);
}

/**
 * One line of plain text: control characters (line breaks, tabs) become
 * spaces and runs of spaces one. Empty after that: null.
 */
export function cleanWatermarkText(text: string): string | null {
  const cleaned = [...text]
    .map((character) => (isControlCharacter(character) ? " " : character))
    .join("")
    .replaceAll(/\s+/g, " ")
    .trim();
  return cleaned === "" ? null : cleaned.slice(0, MAX_WATERMARK_TEXT);
}

export async function organizationWatermark(orgId: string): Promise<OrganizationWatermark> {
  const [row] = await db
    .select({
      text: organizationSettings.watermarkText,
      position: organizationSettings.watermarkPosition,
      opacity: organizationSettings.watermarkOpacity,
    })
    .from(organizationSettings)
    .where(eq(organizationSettings.orgId, orgId))
    .limit(1);
  return row ?? { text: null, position: DEFAULT_WATERMARK_POSITION, opacity: DEFAULT_WATERMARK_OPACITY };
}

/** Change any of the organization's watermark settings; `text: null` (or blank) turns it off. */
export async function updateOrganizationWatermark(
  orgId: string,
  patch: { text?: string | null; position?: WatermarkPosition; opacity?: number },
): Promise<OrganizationWatermark> {
  const set = {
    ...(patch.text === undefined ? {} : { watermarkText: patch.text === null ? null : cleanWatermarkText(patch.text) }),
    ...(patch.position === undefined ? {} : { watermarkPosition: patch.position }),
    ...(patch.opacity === undefined ? {} : { watermarkOpacity: patch.opacity }),
  };
  await db
    .insert(organizationSettings)
    .values({ orgId, ...set })
    .onConflictDoUpdate({ target: organizationSettings.orgId, set: { ...set, updatedAt: new Date() } });
  return organizationWatermark(orgId);
}

interface VideoWatermarkRow {
  status: string;
  watermarkText: string | null;
  watermarkOff: boolean;
}

/** What a video asked for, and the text that would be burned in when it is transcoded. */
export async function videoWatermark(orgId: string, video: VideoWatermarkRow) {
  const organization = await organizationWatermark(orgId);
  return {
    mode: watermarkMode(video),
    text: video.watermarkText,
    appliedText: watermarkTextFor(video, organization),
    editable: BEFORE_TRANSCODE.has(video.status),
  };
}

function watermarkMode(video: Pick<VideoWatermarkRow, "watermarkText" | "watermarkOff">): VideoWatermarkMode {
  if (video.watermarkOff) return "off";
  return video.watermarkText === null ? "organization" : "custom";
}

function watermarkTextFor(
  video: Pick<VideoWatermarkRow, "watermarkText" | "watermarkOff">,
  organization: OrganizationWatermark,
): string | null {
  if (video.watermarkOff) return null;
  return video.watermarkText ?? organization.text;
}

/**
 * Set a video's own watermark before it is transcoded. After that the
 * renditions are made, so the change could not reach them: 409.
 */
export async function setVideoWatermark(
  video: VideoWatermarkRow & { id: string },
  choice: { mode: VideoWatermarkMode; text?: string },
): Promise<{ ok: true } | { ok: false; code: 400 | 409; error: string }> {
  if (!BEFORE_TRANSCODE.has(video.status)) {
    return {
      ok: false,
      code: 409,
      error: `The video is ${video.status}: its renditions are made, so its watermark can no longer change`,
    };
  }
  const text = choice.mode === "custom" ? cleanWatermarkText(choice.text ?? "") : null;
  if (choice.mode === "custom" && text === null) {
    return { ok: false, code: 400, error: "A custom watermark needs some text" };
  }
  await db
    .update(videos)
    .set({ watermarkText: text, watermarkOff: choice.mode === "off" })
    .where(eq(videos.id, video.id));
  return { ok: true };
}

/** The watermark a transcode of this video burns in, or undefined for none. Read when the job is queued. */
export async function resolveWatermark(orgId: string, videoId: string): Promise<TranscodeWatermark | undefined> {
  const [row] = await db
    .select({ watermarkText: videos.watermarkText, watermarkOff: videos.watermarkOff })
    .from(videos)
    .where(eq(videos.id, videoId))
    .limit(1);
  if (!row) return undefined;
  const organization = await organizationWatermark(orgId);
  const text = watermarkTextFor(row, organization);
  return text === null ? undefined : { text, position: organization.position, opacity: organization.opacity };
}
