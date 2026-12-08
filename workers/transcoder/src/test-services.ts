import { startTestServices } from "@vidcastx/testing/services";

/** Integration global setup: the transcoder's tests need Redis for BullMQ. */
export default function setup(): Promise<() => Promise<void>> {
  return startTestServices({ redis: true });
}
