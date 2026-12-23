import type { SystemIssue, SystemStatus } from "#app/features/settings/api/system-status";

/** A queue as the sentence about its failed jobs calls it. */
const JOB_WORDS: Record<string, string> = {
  "video-transcode": "transcoding",
  "video-ingest": "URL import",
  "video-ai": "AI",
  "webhook-delivery": "webhook",
  live: "live",
  email: "email",
};

export interface IssueText {
  title: string;
  detail: string;
}

/** The API's one message as a title and the rest: split at the first full stop or colon. */
function split(message: string): IssueText {
  const at = /[.:] /.exec(message);
  if (!at) return { title: message.replace(/\.$/, ""), detail: "" };
  const detail = message.slice(at.index + at[0].length);
  return { title: message.slice(0, at.index), detail: `${detail.charAt(0).toUpperCase()}${detail.slice(1)}` };
}

/** What is wrong in a few words, and what it means. Issues without words of their own read as the API says them. */
export function issueText(issue: SystemIssue, queues: SystemStatus["queues"]): IssueText {
  const waiting = queues["video-transcode"]?.waiting ?? 0;
  if (issue.id === "transcoder-missing") {
    return {
      title: "No transcoder is connected",
      detail:
        waiting > 0
          ? `${String(waiting)} ${waiting === 1 ? "video waits" : "videos wait"}. They stay in the queue until a transcoder starts.`
          : "New uploads wait in the queue until one starts.",
    };
  }
  if (issue.id === "transcoder-backlog") {
    return {
      title: `${String(waiting)} videos wait for a transcoder`,
      detail: "Add transcoders to clear the queue faster.",
    };
  }
  if (issue.id === "maintenance") {
    return { title: "The server is read-only", detail: "Every change is refused until MAINTENANCE_MODE is off." };
  }
  if (issue.id === "live-worker-missing") {
    return { title: "No live worker is connected", detail: "Live streaming is on, but streams cannot start." };
  }
  if (issue.id.endsWith("-failed")) {
    const name = issue.id.slice(0, -"-failed".length);
    const failed = queues[name]?.failed ?? 0;
    return {
      title: `${String(failed)} ${JOB_WORDS[name] ?? name} ${failed === 1 ? "job" : "jobs"} failed`,
      detail: "The API log says why.",
    };
  }
  return split(issue.message);
}
