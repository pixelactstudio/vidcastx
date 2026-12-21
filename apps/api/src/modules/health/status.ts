import { liveQueue, transcodeQueue, videoAiQueue, videoIngestQueue, webhookDeliveryQueue } from "@vidcastx/queue";

/** The counts the status endpoint shows for one queue. */
export interface QueueStatus {
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
  /** Workers connected to the queue right now (transcoders, live workers, the API's own workers). */
  workers: number;
}

/** The part of a BullMQ queue the status reads (a test can pass a fake). */
export interface StatusQueue {
  name: string;
  getJobCounts: (...types: ("waiting" | "active" | "delayed" | "failed")[]) => Promise<Record<string, number>>;
  getWorkersCount: () => Promise<number>;
}

/** A status queue that can also name its workers' connections. */
export type ListedQueue = StatusQueue & { getWorkers: () => Promise<{ [field: string]: string }[]> };

export const STATUS_QUEUES: readonly ListedQueue[] = [
  transcodeQueue,
  videoIngestQueue,
  videoAiQueue,
  webhookDeliveryQueue,
  liveQueue,
];

/** One queue's counts, or null when Redis could not answer (the error is logged). */
async function queueStatus(queue: StatusQueue): Promise<QueueStatus | null> {
  try {
    const [counts, workers] = await Promise.all([
      queue.getJobCounts("waiting", "active", "delayed", "failed"),
      queue.getWorkersCount(),
    ]);
    return {
      waiting: counts.waiting ?? 0,
      active: counts.active ?? 0,
      delayed: counts.delayed ?? 0,
      failed: counts.failed ?? 0,
      workers,
    };
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    console.error(`[status] Could not read queue ${queue.name}`, error);
    return null;
  }
}

/** Every queue's counts, keyed by queue name. */
export async function queuesStatus(queues: readonly StatusQueue[] = STATUS_QUEUES) {
  const entries = await Promise.all(queues.map(async (queue) => [queue.name, await queueStatus(queue)] as const));
  return Object.fromEntries(entries);
}
