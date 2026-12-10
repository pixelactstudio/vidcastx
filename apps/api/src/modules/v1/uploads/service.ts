import { env } from "@server/env";
import { objectStorage } from "@server/lib/object-storage";
import { tryCatch } from "@server/utils/try-catch";
import { emitEvent } from "@server/webhooks/emit";

import { and, desc, eq, lte, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { uploads } from "@vidcastx/database/schema/upload-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { generateId } from "@vidcastx/database/utils/id";

import type { DraftSettings } from "../videos/service";
import { resolveOrgLimits } from "../organization-limits/service";
import { resolveOrgDefaults } from "../organization-settings/service";
import { emitVideoEvent } from "../videos/events";
import { VideoService } from "../videos/service";
import { deleteVideoPermanently } from "../videos/trash";
import { refuseOverStorageQuota } from "@server/usage/quota";
import { refuseDeclaredSize } from "../videos/upload-limits";
import { DEFAULT_TIMEOUT_SECONDS } from "./model";
import { presentUpload } from "./presenter";
import { directUploadUrl, generateUploadToken, hashUploadToken, parseCorsOrigin } from "./token";

type Upload = typeof uploads.$inferSelect;
type UploadStatus = Upload["status"];
type Video = typeof videos.$inferSelect;

/** The upload-closing statuses the developer or the timeout job set. */
type ClosedStatus = Extract<UploadStatus, "cancelled" | "timed_out">;

/** Why a token-authorized request is refused, by the upload's state. */
const CLOSED_REFUSALS: Record<Exclude<UploadStatus, "waiting">, { code: 409 | 410; error: string }> = {
  completed: { code: 409, error: "This upload is already complete" },
  errored: { code: 409, error: "This upload was aborted" },
  cancelled: { code: 410, error: "This upload was cancelled" },
  timed_out: { code: 410, error: "This upload has expired" },
};

/** Events are a side effect of a change that already happened: a failure is logged, not raised. */
async function emitUploadEvent(
  type: "upload.created" | "upload.completed" | "upload.cancelled" | "upload.timed_out" | "upload.errored",
  upload: Upload,
): Promise<void> {
  const [, error] = await tryCatch(emitEvent(upload.orgId, type, presentUpload(upload)));
  if (error) console.error(`[webhooks] Could not emit ${type} for ${upload.id}`, error);
}

/** Set the upload's status (and more) if it is still waiting; the updated row, or null when it no longer was. */
async function transition(
  uploadId: string,
  patch: Partial<Pick<Upload, "status" | "multipartUploadId" | "expiresAt">>,
): Promise<Upload | null> {
  const [row] = await db
    .update(uploads)
    .set(patch)
    .where(and(eq(uploads.id, uploadId), eq(uploads.status, "waiting")))
    .returning();
  return row ?? null;
}

/** Abort the S3 multipart session and delete the draft, if it is still one. */
async function discardDraft(upload: Upload): Promise<void> {
  if (!upload.videoId) return;
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, upload.videoId),
    with: { assets: { columns: { storageKey: true } } },
  });
  if (!video) return;
  if (upload.multipartUploadId && video.masterAccessUrl) {
    await objectStorage().abortMultipartUpload(video.masterAccessUrl, upload.multipartUploadId);
  }
  // A completion that raced the close already queued the video: keep it.
  if (video.status === "draft") await deleteVideoPermanently(video);
}

/** Close a waiting upload as cancelled or timed out, clean up after it and tell the endpoints. */
async function closeUpload(upload: Upload, status: ClosedStatus): Promise<Upload | null> {
  const closed = await transition(upload.id, { status });
  if (!closed) return null;
  const [, error] = await tryCatch(discardDraft(closed));
  if (error) console.error(`[Uploads] Could not clean up after ${status} upload ${upload.id}`, error);
  await emitUploadEvent(status === "cancelled" ? "upload.cancelled" : "upload.timed_out", closed);
  return closed;
}

/** The refusal for a token request on a closed or expired upload, or null while it is usable. */
function refusalFor(upload: Upload, now: Date) {
  if (upload.status !== "waiting") return CLOSED_REFUSALS[upload.status];
  if (upload.expiresAt <= now || !upload.videoId) return CLOSED_REFUSALS.timed_out;
  return null;
}

/** The refusal for a multipart step naming another S3 session than the one the upload started. */
function unknownSession(upload: Upload, uploadId: string) {
  return upload.multipartUploadId === uploadId
    ? null
    : { ok: false as const, code: 400 as const, error: "Unknown uploadId for this upload" };
}

export const UploadService = {
  /**
   * Create a direct upload: its draft video and the URL the browser
   * uploads to. Fails on a bad CORS origin or a folder outside the org.
   */
  async create(
    userId: string | null,
    orgId: string,
    body: { corsOrigin: string; timeoutSeconds?: number; video?: DraftSettings },
  ) {
    const corsOrigin = parseCorsOrigin(body.corsOrigin);
    if (!corsOrigin) return { ok: false as const, error: "corsOrigin must be an http(s) origin, without a path" };
    const settings = await VideoService.withFolderDefaults(orgId, body.video ?? {});
    if (!settings) return { ok: false as const, error: "Folder not found" };

    const { token, hash } = generateUploadToken();
    const timeoutSeconds = body.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS;
    const upload = await db.transaction(async (tx) => {
      const draft = VideoService.draftValues(
        userId,
        orgId,
        settings,
        null,
        (await resolveOrgDefaults(orgId, tx)).video,
      );
      await tx.insert(videos).values(draft);
      const [row] = await tx
        .insert(uploads)
        .values({
          id: generateId("upl"),
          orgId,
          videoId: draft.id,
          tokenHash: hash,
          corsOrigin,
          timeoutSeconds,
          expiresAt: new Date(Date.now() + timeoutSeconds * 1000),
        })
        .returning();
      if (!row) throw new Error(`Insert of the upload for video ${draft.id} returned no row`);
      return row;
    });

    await emitUploadEvent("upload.created", upload);
    if (upload.videoId) await emitVideoEvent("video.created", upload.videoId);
    return {
      ok: true as const,
      upload: {
        id: upload.id,
        videoId: upload.videoId,
        url: directUploadUrl(token),
        status: "waiting" as const,
        expiresAt: upload.expiresAt,
      },
    };
  },

  async get(id: string, orgId: string) {
    const upload = await db.query.uploads.findFirst({ where: and(eq(uploads.id, id), eq(uploads.orgId, orgId)) });
    return upload ?? null;
  },

  /** An organization's uploads, newest first. */
  async list(orgId: string, query: { page: number; limit: number; status?: UploadStatus }) {
    const filters = and(eq(uploads.orgId, orgId), query.status ? eq(uploads.status, query.status) : undefined);
    const [rows, totalRow] = await Promise.all([
      db.query.uploads.findMany({
        where: filters,
        orderBy: [desc(uploads.createdAt), desc(uploads.id)],
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      }),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(uploads)
        .where(filters),
    ]);
    return { uploads: rows.map((row) => presentUpload(row)), total: totalRow[0]?.count ?? 0 };
  },

  /** Cancel a waiting upload: abort what the browser sent and delete the draft. */
  async cancel(upload: Upload) {
    const closed = await closeUpload(upload, "cancelled");
    if (!closed) return { ok: false as const, code: 409 as const, error: "Only a waiting upload can be cancelled" };
    return { ok: true as const, upload: closed };
  },

  /**
   * Resolve the upload a token authorizes, with its draft video, or the
   * refusal: unknown token (404), closed or expired upload (409/410).
   */
  async authorize(token: string, now: Date = new Date()) {
    const upload = await UploadService.findByToken(token);
    if (!upload) return { ok: false as const, code: 404 as const, error: "Upload not found", upload: null };
    const refusal = refusalFor(upload, now);
    if (refusal) return { ok: false as const, ...refusal, upload };
    const video = upload.videoId ? await db.query.videos.findFirst({ where: eq(videos.id, upload.videoId) }) : null;
    if (!video) return { ok: false as const, ...CLOSED_REFUSALS.timed_out, upload };
    return { ok: true as const, upload, video };
  },

  async findByToken(token: string) {
    // Comparing digests in SQL is no timing oracle: a caller cannot steer the hash of a guess.
    const upload = await db.query.uploads.findFirst({ where: eq(uploads.tokenHash, hashUploadToken(token)) });
    return upload ?? null;
  },

  /**
   * Start (or restart) the S3 multipart session of a waiting upload. A
   * session the browser started before is aborted first.
   */
  async startMultipart(upload: Upload, video: Video, contentType: string, size?: number) {
    const limits = await resolveOrgLimits(video.orgId);
    const refusal =
      VideoService.requireDraft(video) ??
      refuseDeclaredSize(size, limits.maxUploadBytes) ??
      (await refuseOverStorageQuota(video.orgId, size, limits));
    if (refusal) return refusal;
    if (upload.multipartUploadId && video.masterAccessUrl) {
      const [, error] = await tryCatch(
        objectStorage().abortMultipartUpload(video.masterAccessUrl, upload.multipartUploadId),
      );
      if (error) console.error(`[Uploads] Could not abort the previous session of upload ${upload.id}`, error);
    }
    const started = await VideoService.initMultipart(video, contentType);
    // The URL's expiry is the deadline to start: a started transfer gets the transfer window to finish.
    const transferEnds = new Date(Date.now() + env.DIRECT_UPLOAD_TRANSFER_SECONDS * 1000);
    const expiresAt = upload.expiresAt > transferEnds ? upload.expiresAt : transferEnds;
    if (!(await transition(upload.id, { multipartUploadId: started.uploadId, expiresAt }))) {
      return { ok: false as const, code: 409 as const, error: "This upload is no longer waiting" };
    }
    return { ok: true as const, ...started };
  },

  async signPart(upload: Upload, video: Video, uploadId: string, partNumber: number) {
    return unknownSession(upload, uploadId) ?? VideoService.signPart(video, uploadId, partNumber);
  },

  async listParts(upload: Upload, video: Video, uploadId: string) {
    const refusal = unknownSession(upload, uploadId) ?? VideoService.requireDraft(video);
    if (refusal) return refusal;
    return { ok: true as const, parts: await VideoService.listParts(video, uploadId) };
  },

  /** Finish the upload: the video is queued and the upload completed. */
  async complete(upload: Upload, video: Video, uploadId: string, parts: { ETag: string; PartNumber: number }[]) {
    const refusal = unknownSession(upload, uploadId);
    if (refusal) return refusal;
    const result = await VideoService.completeMultipart(video, uploadId, parts);
    // Too large (413): the file is deleted but the draft and the upload stay, so the browser can send a smaller one.
    if (!result.ok) return result;
    const completed = await transition(upload.id, { status: "completed" });
    if (completed) await emitUploadEvent("upload.completed", completed);
    return { ok: true as const };
  },

  /** The browser gave up: the S3 session is aborted, the video fails and the upload errors. */
  async abort(upload: Upload, video: Video, uploadId: string) {
    const refusal = unknownSession(upload, uploadId);
    if (refusal) return refusal;
    const result = await VideoService.abortMultipart(video, uploadId);
    if (!result.ok) return result;
    const errored = await transition(upload.id, { status: "errored", multipartUploadId: null });
    if (errored) await emitUploadEvent("upload.errored", errored);
    return { ok: true as const };
  },

  /**
   * Time out every waiting upload past its expiry: abort its multipart
   * session and delete its draft. One failing upload is logged and skipped.
   * Returns how many uploads timed out.
   */
  async timeOutExpired(now: Date): Promise<number> {
    const expired = await db.query.uploads.findMany({
      where: and(eq(uploads.status, "waiting"), lte(uploads.expiresAt, now)),
    });
    let timedOut = 0;
    for (const upload of expired) {
      const [closed, error] = await tryCatch(closeUpload(upload, "timed_out"));
      if (error) console.error(`[Uploads] Could not time out upload ${upload.id}`, error);
      if (closed) timedOut += 1;
    }
    return timedOut;
  },
};
