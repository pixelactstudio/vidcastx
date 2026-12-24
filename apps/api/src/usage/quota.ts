import type { OrgLimits } from "@server/modules/v1/organization-limits/service";
import { instanceLimitSettings, resolveOrgLimits } from "@server/modules/v1/organization-limits/service";
import { formatBytes } from "@server/modules/v1/videos/upload-limits";

import { eq, gte, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organizationLimits } from "@vidcastx/database/schema/organization-limits-schema";
import { organizationUsageDaily } from "@vidcastx/database/schema/usage-schema";

import { latestStorage, liveSecondsThisMonth, monthStart } from "./report";

/** The refusal of an upload over the storage quota: 413, like a file over the upload limit. */
export interface QuotaRefusal {
  ok: false;
  code: 413;
  error: string;
}

/**
 * Whether storing `addingBytes` more keeps an organization within its
 * storage quota (MKT-20). Pure: `usedBytes` is the last measurement. A
 * quota of 0 is none; an organization at its quota takes nothing more,
 * even an upload whose size it did not declare.
 */
export function storageQuotaRefusal(maxStorageBytes: number, usedBytes: number, addingBytes = 0): QuotaRefusal | null {
  if (maxStorageBytes <= 0) return null;
  if (usedBytes < maxStorageBytes && usedBytes + addingBytes <= maxStorageBytes) return null;
  return {
    ok: false,
    code: 413,
    error: `This would take the organization past its storage quota (${formatBytes(maxStorageBytes)})`,
  };
}

/** The storage-quota refusal of an upload to `orgId`, or null. Reads the hourly measurement. */
export async function refuseOverStorageQuota(
  orgId: string,
  addingBytes = 0,
  limits?: Pick<OrgLimits, "maxStorageBytes">,
): Promise<QuotaRefusal | null> {
  const { maxStorageBytes } = limits ?? (await resolveOrgLimits(orgId));
  if (maxStorageBytes <= 0) return null;
  const { bytes } = await latestStorage(orgId);
  return storageQuotaRefusal(maxStorageBytes, bytes ?? 0, addingBytes);
}

/** Whether an organization streamed all the live hours of its monthly quota. */
export async function liveQuotaReached(orgId: string): Promise<boolean> {
  const { maxLiveHoursPerMonth } = await resolveOrgLimits(orgId);
  return maxLiveHoursPerMonth > 0 && (await liveSecondsThisMonth(orgId)) >= maxLiveHoursPerMonth * 3600;
}

/**
 * The organizations that used up their encoding quota this month (MKT-20):
 * the dispatcher leaves their queued videos waiting. Only organizations
 * with usage this month can be in it.
 */
export async function organizationsOverEncodingQuota(now = new Date()): Promise<Set<string>> {
  const quotaMinutes = sql`coalesce(${organizationLimits.maxEncodedMinutesPerMonth}, ${instanceLimitSettings.maxEncodedMinutesPerMonth})`;
  const rows = await db
    .select({ orgId: organizationUsageDaily.orgId })
    .from(organizationUsageDaily)
    .leftJoin(organizationLimits, eq(organizationLimits.orgId, organizationUsageDaily.orgId))
    .where(gte(organizationUsageDaily.day, monthStart(now)))
    .groupBy(organizationUsageDaily.orgId, organizationLimits.maxEncodedMinutesPerMonth)
    .having(sql`${quotaMinutes} > 0 and sum(${organizationUsageDaily.encodedSeconds}) >= ${quotaMinutes} * 60`);
  return new Set(rows.map((row) => row.orgId));
}
