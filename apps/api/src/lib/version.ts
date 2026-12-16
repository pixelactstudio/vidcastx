import { env } from "../env";

/**
 * What this API runs: the release (`VIDCASTX_VERSION`, baked into the image from VIDCASTX_TAG at
 * build time, `dev` outside an image) and the commit, when the build passed one.
 */
export const runningVersion = {
  // oxlint-disable-next-line typescript/no-unnecessary-condition -- undefined when env validation is skipped
  version: env.VIDCASTX_VERSION ?? "dev",
  revision: env.VIDCASTX_REVISION ?? null,
};
