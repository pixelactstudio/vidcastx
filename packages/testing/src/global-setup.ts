import { startTestServices } from "./services";

/** Global setup with every service: Postgres, Redis and MinIO. */
export default function setup(): Promise<() => Promise<void>> {
  return startTestServices({ postgres: true, redis: true, objectStorage: true });
}
