import type { StartedTestContainer } from "testcontainers";
import { GenericContainer, Wait } from "testcontainers";

/** Pinned like every tool image (decisions.md): the same build ingest runs in docker-compose.prod.yml. */
const MEDIAMTX_IMAGE =
  "bluenviron/mediamtx:1.21.4-ffmpeg@sha256:1fa0abbefb6f181bf0da075c65a75505ee43bb9996e4a4b5fd30a4ab7dea01e6";

/** The servers a test waits for. */
type MediaMtxServer = "RTSP" | "RTMP";

/** What a server logs once it accepts connections: `[RTSP] started with listeners on …` (older builds: `listener opened`). */
const READY = "(started with listeners|listener opened)";

/**
 * Start MediaMTX for an integration test with `config` as its whole
 * configuration, and wait until every server in `servers` listens. When
 * it does not come up within a minute (inside the tests' two-minute hook),
 * its output is printed before the error is rethrown: a wait timeout alone
 * does not say why.
 */
export async function startMediaMtx(
  config: string,
  ports: number[],
  servers: MediaMtxServer[],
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
      .withWaitStrategy(
        Wait.forAll(servers.map((server) => Wait.forLogMessage(new RegExp(String.raw`\[${server}\] ${READY}`)))),
      )
      .withStartupTimeout(60_000)
      .start();
  } catch (error) {
    console.error(`MediaMTX did not start; its output:\n${output.join("")}`, error);
    throw error;
  }
}
