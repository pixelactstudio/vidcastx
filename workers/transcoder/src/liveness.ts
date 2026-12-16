import fsp from "node:fs/promises";

/**
 * Whether a job's work is still moving, for the heartbeat: FFmpeg's progress
 * and each upload tick it, and a file being downloaded counts while it grows.
 */
export class Liveness {
  private ticks = 0;
  private seenTicks = -1;
  private watched: string | undefined;
  private watchedSize = -1;

  /** Something moved: FFmpeg wrote more, a file was uploaded. */
  tick(): void {
    this.ticks++;
  }

  /** Count a growing file (a download in progress) as movement; `undefined` stops watching. */
  watch(filePath: string | undefined): void {
    this.watched = filePath;
    this.watchedSize = -1;
  }

  /** True when anything moved since the last call (and on the first call). */
  async moved(): Promise<boolean> {
    if (this.watched !== undefined) {
      const size = await fileSize(this.watched);
      if (size !== this.watchedSize) {
        this.watchedSize = size;
        this.ticks++;
      }
    }
    const moved = this.ticks !== this.seenTicks;
    this.seenTicks = this.ticks;
    return moved;
  }
}

async function fileSize(filePath: string): Promise<number> {
  try {
    return (await fsp.stat(filePath)).size;
  } catch (error) {
    // Not created yet: the download has not written its first byte.
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return 0;
    throw error;
  }
}
