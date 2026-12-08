import { startTestServices } from "@vidcastx/testing/services";

/** Integration global setup: the migrations run against Postgres with pgvector. */
export default function setup(): Promise<() => Promise<void>> {
  return startTestServices({ postgres: true });
}
