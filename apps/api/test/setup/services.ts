import { startTestServices } from "@vidcastx/testing/services";

/** Integration global setup: the API's tests need Postgres and Redis (object storage is faked in memory). */
export default function setup(): Promise<() => Promise<void>> {
  return startTestServices({ postgres: true, redis: true });
}
