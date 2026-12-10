/** What the home page knows about the organization's setup; `null` where it could not be read or is not shown. */
export interface SetupFacts {
  videos: number | null;
  apiKeys: number | null;
  webhooks: number | null;
  members: number | null;
  liveStreams: number | null;
  /** Server issues that need action (errors and warnings, WEB-32); `null` for anyone but an owner. */
  systemIssues: number | null;
}

export type SetupStepId = "system" | "upload" | "api-key" | "webhook" | "invite" | "live";

export interface SetupStep {
  id: SetupStepId;
  done: boolean;
}

/**
 * The getting-started steps that apply: credentials only for people who may create them, live only when the
 * server streams. A step whose fact is unknown is left out rather than shown as undone.
 */
export function setupSteps(facts: SetupFacts): SetupStep[] {
  const steps: (SetupStep | null)[] = [
    facts.systemIssues === null ? null : { id: "system", done: facts.systemIssues === 0 },
    facts.videos === null ? null : { id: "upload", done: facts.videos > 0 },
    facts.apiKeys === null ? null : { id: "api-key", done: facts.apiKeys > 0 },
    facts.webhooks === null ? null : { id: "webhook", done: facts.webhooks > 0 },
    facts.members === null ? null : { id: "invite", done: facts.members > 1 },
    facts.liveStreams === null ? null : { id: "live", done: facts.liveStreams > 0 },
  ];
  return steps.filter((step) => step !== null);
}

/** The first word of a person's name, for a greeting; the whole value when it has no spaces. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}
