import { startTestServices } from "@vidcastx/testing/services";

/** Integration global setup: the storage package only needs object storage (MinIO). */
export default function setup(): Promise<() => Promise<void>> {
  return startTestServices({ objectStorage: true });
}
