import { startTestServices } from "@vidcastx/testing/services";

/** Integration global setup: BullMQ needs Redis, and the job handler stores its output in MinIO. */
export default function setup(): Promise<() => Promise<void>> {
  return startTestServices({ redis: true, objectStorage: true });
}
