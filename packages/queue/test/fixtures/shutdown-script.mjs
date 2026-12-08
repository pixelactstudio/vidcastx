/**
 * Run as a separate Node process by shutdown.integration.test.ts: registers the shutdown
 * handlers for a worker that takes 100 ms to close, then waits to be signalled.
 */
import { registerWorkerShutdown } from "../../src/shutdown.ts";

const worker = {
  name: "test-worker",
  close: async () => {
    await new Promise((resolve) => setTimeout(resolve, 100));
    console.warn("worker closed");
  },
};

registerWorkerShutdown(worker, { graceMs: 5000 });
setInterval(() => undefined, 1000);
console.warn("ready");
