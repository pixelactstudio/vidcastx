import type { IngestPath, IngestSource, MediaMtxClient } from "@server/live/mediamtx";
import { livePath } from "@server/live/ingest";
import { MediaMtxError } from "@server/live/mediamtx";

/** An in-memory MediaMTX control API: the paths that are online, who was kicked, and which paths record. */
export class FakeMediaMtx implements MediaMtxClient {
  readonly paths = new Map<string, IngestPath>();
  readonly kicked: IngestSource[] = [];
  /** The paths with a recording configuration. */
  readonly recording = new Set<string>();
  /** When true, every call fails as if MediaMTX were unreachable. */
  down = false;
  /** When true, MediaMTX refuses to turn recording on (a configuration write that fails). */
  refuseRecording = false;

  /** An encoder publishes to the stream's path (over RTMP unless `type` says otherwise), online since `since`. */
  publish(liveStreamId: string, since: Date = new Date(0), type = "rtmpConn"): IngestSource {
    const source = { type, id: `conn-${liveStreamId}` };
    const name = livePath(liveStreamId);
    this.paths.set(name, { name, online: true, onlineSince: since, source });
    return source;
  }

  /** The encoder leaves: MediaMTX forgets the path. */
  stop(liveStreamId: string): void {
    this.paths.delete(livePath(liveStreamId));
  }

  /** Answer with `answer()`, or reject as an unreachable MediaMTX does (asynchronously, like the real client). */
  private respond<T>(answer: () => T): Promise<T> {
    if (this.down) return Promise.reject(new MediaMtxError("fake MediaMTX is down"));
    return Promise.resolve(answer());
  }

  getPath(name: string): Promise<IngestPath | null> {
    return this.respond(() => this.paths.get(name) ?? null);
  }

  listPaths(): Promise<IngestPath[]> {
    return this.respond(() => [...this.paths.values()]);
  }

  /** Whether MediaMTX records the stream's path. */
  records(liveStreamId: string): boolean {
    return this.recording.has(livePath(liveStreamId));
  }

  startRecording(name: string): Promise<void> {
    if (!this.down && this.refuseRecording) {
      return Promise.reject(new MediaMtxError("fake MediaMTX refused the configuration"));
    }
    return this.respond(() => {
      this.recording.add(name);
    });
  }

  stopRecording(name: string): Promise<void> {
    return this.respond(() => {
      this.recording.delete(name);
    });
  }

  listRecordingPaths(): Promise<string[]> {
    return this.respond(() => [...this.recording]);
  }

  kick(source: IngestSource): Promise<void> {
    return this.respond(() => {
      this.kicked.push(source);
      for (const [name, path] of this.paths) if (path.source?.id === source.id) this.paths.delete(name);
    });
  }
}
