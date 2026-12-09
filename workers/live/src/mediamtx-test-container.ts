import type { StartedTestContainer } from "testcontainers";
import { GenericContainer, Wait } from "testcontainers";

/** Pinned like every tool image (decisions.md): the MediaMTX version the compose files run for ingest. */
const MEDIAMTX_IMAGE = "bluenviron/mediamtx:1.21.4";

/** The servers MediaMTX logs `[<name>] listener opened` for once they accept connections. */
type MediaMtxListener = "RTSP" | "RTMP" | "API";

/**
 * Start MediaMTX for an integration test with `config` as its whole
 * configuration, and wait until every listener in `listeners` is open. When
 * it does not come up within a minute (inside the tests' two-minute hook),
 * its output is printed before the error is rethrown: a wait timeout alone
 * does not say why.
 */
export async function startMediaMtx(
  config: string,
  ports: number[],
  listeners: MediaMtxListener[],
): Promise<StartedTestContainer> {
  const output: string[] = [];
  try {
    return await new GenericContainer(MEDIAMTX_IMAGE)
      .withCopyContentToContainer([{ content: config, target: "/mediamtx.yml" }])
      .withExposedPorts(...ports)
      .withLogConsumer((stream) => {
        stream.on("data", (chunk: Buffer | string) => {
          output.push(chunk.toString());
        });
      })
      .withWaitStrategy(Wait.forAll(listeners.map((listener) => Wait.forLogMessage(`[${listener}] listener opened`))))
      .withStartupTimeout(60_000)
      .start();
  } catch (error) {
    console.error(`MediaMTX did not start; its output:\n${output.join("")}`, error);
    throw error;
  }
}
