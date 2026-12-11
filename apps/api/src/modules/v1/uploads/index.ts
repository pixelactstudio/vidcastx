import { accessControl } from "@server/auth";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import {
  MultipartAbortBody,
  MultipartCompleteBody,
  MultipartInitBody,
  MultipartInitResponse,
  MultipartListPartsQuery,
  MultipartPartsResponse,
  MultipartSignQuery,
  MultipartSignResponse,
  SuccessResponse,
} from "../videos/model";
import { allowUploadOrigin, directUploadPreflight, originAllowed, partSigningRateLimiter } from "./cors";
import {
  CreateUploadBody,
  CreatedUploadResponse,
  ErrorResponse,
  ListUploadsQuery,
  UploadIdParam,
  UploadListResponse,
  UploadResponse,
  UploadTokenParam,
} from "./model";
import { presentUpload } from "./presenter";
import { UploadService } from "./service";

/** Preflight hook for the token-authorized routes; registered in `app.ts` ahead of the app-wide CORS policy. */
export const answerDirectUploadPreflight = directUploadPreflight(async (token) => {
  const upload = await UploadService.findByToken(token);
  return upload?.corsOrigin ?? null;
});

/**
 * Direct uploads, managed by the developer's server (API key) or a member:
 * create one, read them, cancel one.
 */
export const uploadController = new Elysia({ prefix: "/uploads", name: "upload-controller" })
  .use(accessControl)
  .guard({ principal: true, requireFullLibrary: true })

  .post(
    "/",
    async function createUpload({ body, principal, status }) {
      const result = await UploadService.create(principal.userId, principal.orgId, body);
      if (!result.ok) return status(400, { error: result.error });
      return result.upload;
    },
    {
      detail: operation("Uploads", "Create a direct upload", {
        description:
          "Creates the draft video at once and returns a `url` the browser uploads to without any key, from `corsOrigin` only, until `expiresAt`. `timeoutSeconds` sets how long the browser has to start uploading: one hour by default, from 60 seconds to a week. Once it starts (`multipart/init`), `expiresAt` moves to give it the server's transfer window (`DIRECT_UPLOAD_TRANSFER_SECONDS`, 24 hours by default) to finish. The `url` carries a secret token and is returned only here. Sends `upload.created`. Send an `Idempotency-Key` header to make retries safe: the same key and body within 24 hours returns the first response.",
      }),
      idempotent: true,
      body: CreateUploadBody,
      response: { 200: CreatedUploadResponse, 400: ErrorResponse, 409: ErrorResponse, 422: ErrorResponse },
    },
  )

  .get(
    "/",
    async function listUploads({ query, principal }) {
      const page = query.page ?? 1;
      const limit = query.limit ?? 10;
      const { uploads, total } = await UploadService.list(principal.orgId, { page, limit, status: query.status });
      return { page, limit, total, uploads };
    },
    {
      detail: operation("Uploads", "List direct uploads", { description: "Newest first. Filter by `status`." }),
      query: ListUploadsQuery,
      response: { 200: UploadListResponse },
    },
  )

  .get(
    "/:id",
    async function getUpload({ params, principal, status }) {
      const upload = await UploadService.get(params.id, principal.orgId);
      if (!upload) return status(404, { error: "Upload not found" });
      return presentUpload(upload);
    },
    {
      detail: operation("Uploads", "Get a direct upload"),
      params: UploadIdParam,
      response: { 200: UploadResponse, 404: ErrorResponse },
    },
  )

  .post(
    "/:id/cancel",
    async function cancelUpload({ params, principal, status }) {
      const upload = await UploadService.get(params.id, principal.orgId);
      if (!upload) return status(404, { error: "Upload not found" });
      const result = await UploadService.cancel(upload);
      if (!result.ok) return status(result.code, { error: result.error });
      return presentUpload(result.upload);
    },
    {
      detail: operation("Uploads", "Cancel a direct upload", {
        description:
          "Stops a `waiting` upload: the URL stops working, what the browser sent is discarded and the draft video is deleted. Sends `upload.cancelled`.",
      }),
      params: UploadIdParam,
      response: { 200: UploadResponse, 404: ErrorResponse, 409: ErrorResponse },
    },
  );

/**
 * The browser's side of a direct upload: the multipart steps under the
 * upload URL, authorized by its token alone and open to its `corsOrigin`.
 * Resolve is at the top level (not in a `.group()` callback): Elysia v1.4
 * skips resolve hooks inside group callbacks.
 */
export const directUploadController = new Elysia({ prefix: "/direct-uploads/:token", name: "direct-upload-controller" })
  .guard({ params: UploadTokenParam })
  .resolve(async function authorizeUploadToken({ params, request, set, status }) {
    const access = await UploadService.authorize(params.token);
    if (access.upload) {
      if (!originAllowed(request.headers.get("origin"), access.upload.corsOrigin)) {
        return status(403, { error: "This origin may not use this upload" });
      }
      allowUploadOrigin(set.headers, access.upload.corsOrigin);
    }
    if (!access.ok) return status(access.code, { error: access.error });
    return { upload: access.upload, video: access.video };
  })

  .post(
    "/multipart/init",
    async function initDirectUpload({ upload, video, body, status }) {
      const result = await UploadService.startMultipart(upload, video, body.contentType, body.size);
      if (!result.ok) return status(result.code, { error: result.error });
      return { uploadId: result.uploadId };
    },
    {
      detail: operation("Uploads", "Start a direct upload's multipart upload", {
        auth: "public",
        description:
          "Under the upload `url`, authorized by its token. Starting again aborts the previous session. Then sign each part, upload it, and `complete`. Send `size` to have a file over the server's upload limit refused at once (413).",
      }),
      body: MultipartInitBody,
      response: {
        200: MultipartInitResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        410: ErrorResponse,
        413: ErrorResponse,
      },
    },
  )

  .get(
    "/multipart/sign-part",
    async function signDirectUploadPart({ upload, video, query, status }) {
      if (!(await partSigningRateLimiter.isAllowed(upload.id))) {
        return status(429, { error: "Too many part signatures; slow down" });
      }
      const signed = await UploadService.signPart(upload, video, query.uploadId, query.partNumber);
      if (!signed.ok) return status(signed.code, { error: signed.error });
      return { url: signed.url, headers: signed.headers };
    },
    {
      detail: operation("Uploads", "Get a presigned URL for a direct upload part", {
        auth: "public",
        description:
          "PUT the part's bytes to `url` with `headers`. Limited to 100 signatures per 5 seconds per upload.",
      }),
      query: MultipartSignQuery,
      response: {
        200: MultipartSignResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        410: ErrorResponse,
        429: ErrorResponse,
      },
    },
  )

  .get(
    "/multipart/list-parts",
    async function listDirectUploadParts({ upload, video, query, status }) {
      const result = await UploadService.listParts(upload, video, query.uploadId);
      if (!result.ok) return status(result.code, { error: result.error });
      return result.parts;
    },
    {
      detail: operation("Uploads", "List a direct upload's uploaded parts", {
        auth: "public",
        description: "Lists the parts already uploaded, so an interrupted upload can resume.",
      }),
      query: MultipartListPartsQuery,
      response: {
        200: MultipartPartsResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        410: ErrorResponse,
      },
    },
  )

  .post(
    "/multipart/complete",
    async function completeDirectUpload({ upload, video, body, status }) {
      const result = await UploadService.complete(upload, video, body.uploadId, body.parts);
      if (!result.ok) return status(result.code, { error: result.error });
      return { status: "success", videoId: video.id };
    },
    {
      detail: operation("Uploads", "Complete a direct upload", {
        auth: "public",
        description: "Stitches the parts together and queues the video for processing. Sends `upload.completed`.",
      }),
      body: MultipartCompleteBody,
      response: {
        200: SuccessResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        410: ErrorResponse,
        413: ErrorResponse,
      },
    },
  )

  .delete(
    "/multipart/abort",
    async function abortDirectUpload({ upload, video, body, status }) {
      const result = await UploadService.abort(upload, video, body.uploadId);
      if (!result.ok) return status(result.code, { error: result.error });
      return { status: "success", videoId: video.id };
    },
    {
      detail: operation("Uploads", "Abort a direct upload", {
        auth: "public",
        description:
          "The browser gives up: the parts are discarded, the video is marked failed and the upload `errored`.",
      }),
      body: MultipartAbortBody,
      response: {
        200: SuccessResponse,
        400: ErrorResponse,
        403: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        410: ErrorResponse,
      },
    },
  );
