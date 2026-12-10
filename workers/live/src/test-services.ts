import { startTestServices } from "@vidcastx/testing/services";

/** Integration global setup: the owner registry and the session-end signal live in Redis. */
export default function setup(): Promise<() => Promise<void>> {
  return startTestServices({ redis: true });
}
