import { startTestServices } from "@vidcastx/testing/services";

/**
 * Integration global setup: Postgres and Redis for every test, plus MinIO for the few files that run against
 * the real object storage (`real-storage.integration.test.ts`); the others swap in an in-memory fake.
 */
export default function setup(): Promise<() => Promise<void>> {
  return startTestServices({ postgres: true, redis: true, objectStorage: true });
}
