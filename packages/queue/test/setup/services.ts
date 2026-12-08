import { startTestServices } from "@vidcastx/testing/services";

/** Integration global setup: the queues only need Redis. */
export default function setup(): Promise<() => Promise<void>> {
  return startTestServices({ redis: true });
}
