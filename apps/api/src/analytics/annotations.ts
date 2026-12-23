import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { analyticsAnnotations } from "@vidcastx/database/schema/analytics-schema";

/** The columns of a note as the API shows them. */
const SHOWN = {
  id: analyticsAnnotations.id,
  day: analyticsAnnotations.day,
  label: analyticsAnnotations.label,
  videoId: analyticsAnnotations.videoId,
};

export async function createAnnotation(input: {
  orgId: string;
  videoId: string | null;
  day: string;
  label: string;
  createdBy: string | null;
}) {
  const [created] = await db.insert(analyticsAnnotations).values(input).returning(SHOWN);
  if (!created) throw new Error("Insert of an analytics annotation returned no row");
  return created;
}

export async function findAnnotation(orgId: string, id: string) {
  const [row] = await db
    .select(SHOWN)
    .from(analyticsAnnotations)
    .where(and(eq(analyticsAnnotations.orgId, orgId), eq(analyticsAnnotations.id, id)));
  return row ?? null;
}

export async function deleteAnnotation(id: string): Promise<void> {
  await db.delete(analyticsAnnotations).where(eq(analyticsAnnotations.id, id));
}
