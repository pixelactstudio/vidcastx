/** Where a video's AI run stands, as the studio shows it. */
export type AiRunStatus = "disabled" | "none" | "pending" | "processing" | "completed" | "failed";

type StageStatus = "pending" | "processing" | "completed" | "failed";

/**
 * Roll the stage statuses of a run up into one: any failure fails the run,
 * then any work in flight, then pending; all completed is completed. With
 * no stages the run is `none`, or `disabled` when AI is not configured.
 */
export function aiRunStatus(stages: StageStatus[], enabled: boolean): AiRunStatus {
  if (stages.length === 0) return enabled ? "none" : "disabled";
  if (stages.includes("failed")) return "failed";
  if (stages.includes("processing")) return "processing";
  if (stages.includes("pending")) return stages.includes("completed") ? "processing" : "pending";
  return "completed";
}
