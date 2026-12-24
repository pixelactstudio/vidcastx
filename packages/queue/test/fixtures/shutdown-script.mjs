/**
 * Run as a separate Node process by shutdown.integration.test.ts: registers the shutdown
 * handlers for a worker that takes 100 ms to close (or never closes, with `stuck`), then
 * waits to be signalled.
 */
import { registerWorkerShutdown } from "../../src/shutdown.ts";

const stuck = process.argv[2] === "stuck";

const worker = {
  name: "test-worker",
  close: async () => {
    if (stuck) await new Promise(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 100));
    console.warn("worker closed");
  },
};

registerWorkerShutdown(worker, {
  graceMs: stuck ? 200 : 5000,
  onGraceElapsed: () => {
    console.warn("grace elapsed: stopping media tools");
  },
});
setInterval(() => undefined, 1000);
console.warn("ready");
