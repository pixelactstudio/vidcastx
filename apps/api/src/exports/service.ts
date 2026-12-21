import { Readable } from "node:stream";
import type { MailSender } from "@vidcastx/auth/email";
import { webAppOrigin } from "@server/auth/app-origin";
import { emailSettings } from "@server/email/mailer";
import { queuedMailSender } from "@server/email/sender";
import { env } from "@server/env";
import { objectStorage } from "@server/lib/object-storage";
import { tryCatch } from "@server/utils/try-catch";

import { exportReadyEmail } from "@vidcastx/auth/email";
import { and, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization, user } from "@vidcastx/database/schema/auth-schema";
import { dataExports } from "@vidcastx/database/schema/export-schema";

import type { ExportStats, ExportSubject } from "./document";
import { discoverVideos } from "./discovery";
import { EXPORT_LINK_SECONDS, exportDocument } from "./document";

export type DataExportRow = typeof dataExports.$inferSelect;

/** An export still running after this long is taken to have died with its API instance, and runs again. */
const STALE_RUN_MS = 60 * 60 * 1000;

/** Exports listed per person or organization: the most recent. */
const LIST_LIMIT = 20;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Where an export's download is offered in the web app, by kind. */
const DOWNLOAD_PAGES: Record<DataExportRow["kind"], string> = {
  organization: "/settings/data#exports",
  discovery: "/settings/data#discovery",
  account: "/settings/account#export",
};

let sender: MailSender = queuedMailSender();

/** Test seam: capture the "export ready" email instead of queuing it. */
export function setExportMailSender(next: MailSender): void {
  sender = next;
}

/** The export as the API returns it: no storage key, no requester id. */
export function presentExport(row: DataExportRow) {
  return {
    id: row.id,
    kind: row.kind,
    query: row.query,
    status: row.status,
    byteSize: row.byteSize,
    videoCount: row.videoCount,
    error: row.error,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
    expiresAt: row.expiresAt,
  };
}

export type RequestResult = { ok: true; export: DataExportRow } | { ok: false; error: string };

const ALREADY_RUNNING = "An export is already being prepared. Wait for it to finish, then ask again.";

/** One export at a time per organization, or per person for their own data. */
async function hasOpenExport(owner: { orgId: string } | { userId: string }): Promise<boolean> {
  const open = inArray(dataExports.status, ["queued", "running"]);
  const [row] = await db
    .select({ id: dataExports.id })
    .from(dataExports)
    .where(
      "orgId" in owner
        ? and(open, eq(dataExports.orgId, owner.orgId))
        : and(open, eq(dataExports.requestedBy, owner.userId), isNull(dataExports.orgId)),
    )
    .limit(1);
  return row !== undefined;
}

/** Queue an export of the whole organization (DATA-08), or of the videos a search matches (MKT-18). */
export async function requestOrganizationExport(
  orgId: string,
  requestedBy: string | null,
  query: string | null = null,
): Promise<RequestResult> {
  if (await hasOpenExport({ orgId })) return { ok: false, error: ALREADY_RUNNING };
  const [row] = await db
    .insert(dataExports)
    .values({ orgId, requestedBy, kind: query === null ? "organization" : "discovery", query })
    .returning();
  if (!row) throw new Error("Inserting the export returned no row");
  return { ok: true, export: row };
}

/** Queue an export of one person's own data (DATA-08). */
export async function requestAccountExport(userId: string): Promise<RequestResult> {
  if (await hasOpenExport({ userId })) return { ok: false, error: ALREADY_RUNNING };
  const [row] = await db.insert(dataExports).values({ requestedBy: userId, kind: "account" }).returning();
  if (!row) throw new Error("Inserting the export returned no row");
  return { ok: true, export: row };
}

/** The organization's exports, newest first: whole-organization and discovery ones. */
export async function listOrganizationExports(orgId: string): Promise<DataExportRow[]> {
  return db
    .select()
    .from(dataExports)
    .where(eq(dataExports.orgId, orgId))
    .orderBy(desc(dataExports.createdAt))
    .limit(LIST_LIMIT);
}

/** One person's exports of their own data, newest first. */
export async function listAccountExports(userId: string): Promise<DataExportRow[]> {
  return db
    .select()
    .from(dataExports)
    .where(and(eq(dataExports.requestedBy, userId), isNull(dataExports.orgId)))
    .orderBy(desc(dataExports.createdAt))
    .limit(LIST_LIMIT);
}

/** A short-lived link to a ready export, or null when it is not one of the owner's or not ready. */
export async function exportDownloadUrl(
  id: string,
  owner: { orgId: string } | { userId: string },
): Promise<string | null> {
  const [row] = await db
    .select({ storageKey: dataExports.storageKey, status: dataExports.status })
    .from(dataExports)
    .where(
      "orgId" in owner
        ? and(eq(dataExports.id, id), eq(dataExports.orgId, owner.orgId))
        : and(eq(dataExports.id, id), eq(dataExports.requestedBy, owner.userId), isNull(dataExports.orgId)),
    )
    .limit(1);
  if (row?.status !== "ready" || !row.storageKey) return null;
  return objectStorage().signedGetUrl(row.storageKey, 15 * 60);
}

/** Take the oldest queued export (or one whose run died), so only one instance writes it. */
async function claimNext(now: Date): Promise<DataExportRow | null> {
  const staleBefore = new Date(now.getTime() - STALE_RUN_MS).toISOString();
  const next = sql`(select ${dataExports.id} from ${dataExports}
    where ${dataExports.status} = 'queued'
       or (${dataExports.status} = 'running' and ${dataExports.startedAt} < ${staleBefore}::timestamp)
    order by ${dataExports.createdAt} limit 1 for update skip locked)`;
  const [row] = await db
    .update(dataExports)
    .set({ status: "running", startedAt: now, error: null })
    .where(eq(dataExports.id, next))
    .returning();
  return row ?? null;
}

async function subjectOf(row: DataExportRow): Promise<ExportSubject | null> {
  if (row.kind === "account") return row.requestedBy ? { kind: "account", userId: row.requestedBy } : null;
  if (!row.orgId) return null;
  if (row.kind === "organization") return { kind: "organization", orgId: row.orgId };
  const query = row.query ?? "";
  const matches = await discoverVideos(row.orgId, query);
  return { kind: "discovery", orgId: row.orgId, query, videoIds: matches.map((match) => match.id) };
}

function storageKeyOf(row: DataExportRow): string {
  return row.orgId
    ? `exports/${row.orgId}/${row.id}.json`
    : `exports/users/${row.requestedBy ?? "none"}/${row.id}.json`;
}

/** How the export is described in its email, and whose it is. */
async function subjectLabel(row: DataExportRow): Promise<{ subject: string; organizationName?: string | undefined }> {
  if (row.kind === "account") return { subject: "your account's data" };
  if (!row.orgId) return { subject: "the organization" };
  const [org] = await db
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, row.orgId))
    .limit(1);
  const name = org?.name ?? "the organization";
  const subject = row.kind === "discovery" ? `${name}’s videos matching "${row.query ?? ""}"` : `${name}’s data`;
  return { subject, organizationName: org?.name };
}

/** Tell the person who asked that their export is ready. A failure to queue the email is only logged. */
async function announce(row: DataExportRow, expiresAt: Date): Promise<void> {
  if (!row.requestedBy) return;
  const [recipient] = await db
    .select({ name: user.name, email: user.email })
    .from(user)
    .where(and(eq(user.id, row.requestedBy), isNull(user.deletedAt)))
    .limit(1);
  if (!recipient) return;
  const [, error] = await tryCatch(
    (async () => {
      await sender.send({
        to: recipient.email,
        ...exportReadyEmail({
          brand: emailSettings.branding,
          userName: recipient.name,
          ...(await subjectLabel(row)),
          downloadUrl: `${webAppOrigin(env)}${DOWNLOAD_PAGES[row.kind]}`,
          expiresAt,
        }),
      });
    })(),
  );
  if (error) console.error(`[exports] Could not send the ready email of ${row.id}`, error);
}

/** Write one claimed export to the bucket and mark it ready, or failed. */
async function runExport(row: DataExportRow, now: Date): Promise<void> {
  const subject = await subjectOf(row);
  if (!subject) {
    await db
      .update(dataExports)
      .set({ status: "failed", error: "What this export covered no longer exists.", completedAt: now })
      .where(eq(dataExports.id, row.id));
    return;
  }
  const key = storageKeyOf(row);
  const stats: ExportStats = { videoCount: 0 };
  const [, error] = await tryCatch(
    objectStorage().writeStream(key, Readable.from(exportDocument(subject, stats, now)), "application/json"),
  );
  if (error) {
    console.error(`[exports] Could not write export ${row.id}`, error);
    await db
      .update(dataExports)
      .set({ status: "failed", error: "The export could not be written. Ask for it again.", completedAt: new Date() })
      .where(eq(dataExports.id, row.id));
    return;
  }
  const info = await objectStorage().stat(key);
  const completedAt = new Date();
  const expiresAt = new Date(
    completedAt.getTime() + Math.min(env.EXPORT_RETENTION_DAYS * DAY_MS, EXPORT_LINK_SECONDS * 1000),
  );
  await db
    .update(dataExports)
    .set({
      status: "ready",
      storageKey: key,
      byteSize: info?.size ?? null,
      videoCount: stats.videoCount,
      completedAt,
      expiresAt,
    })
    .where(eq(dataExports.id, row.id));
  await announce(row, expiresAt);
}

/** Write queued exports, one after another, until none is left or `budgetMs` has passed. Returns how many ran. */
export async function runQueuedExports(budgetMs = 4 * 60 * 1000): Promise<number> {
  const deadline = Date.now() + budgetMs;
  let ran = 0;
  while (Date.now() < deadline) {
    const row = await claimNext(new Date());
    if (!row) break;
    await runExport(row, new Date());
    ran += 1;
  }
  return ran;
}

/** Delete exports past their expiry, file first, and failed ones after the same window. Returns how many went. */
export async function purgeExpiredExports(now: Date): Promise<number> {
  const failedBefore = new Date(now.getTime() - env.EXPORT_RETENTION_DAYS * DAY_MS);
  const expired = await db
    .select({ id: dataExports.id, storageKey: dataExports.storageKey })
    .from(dataExports)
    .where(
      or(
        and(isNotNull(dataExports.expiresAt), lt(dataExports.expiresAt, now)),
        and(eq(dataExports.status, "failed"), lt(dataExports.createdAt, failedBefore)),
      ),
    )
    .limit(500);
  for (const row of expired) {
    if (row.storageKey) await objectStorage().deleteObject(row.storageKey);
  }
  if (expired.length === 0) return 0;
  await db.delete(dataExports).where(
    inArray(
      dataExports.id,
      expired.map((row) => row.id),
    ),
  );
  return expired.length;
}
