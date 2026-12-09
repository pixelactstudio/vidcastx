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

  /** An encoder publishes to the stream's path (over RTMP), online since `since`. */
  publish(liveStreamId: string, since: Date = new Date(0)): IngestSource {
    const source = { type: "rtmpConn", id: `conn-${liveStreamId}` };
    const name = livePath(liveStreamId);
    this.paths.set(name, { name, online: true, onlineSince: since, source });
    return source;
  }

  /** The encoder leaves: MediaMTX forgets the path. */
  stop(liveStreamId: string): void {
    this.paths.delete(livePath(liveStreamId));
  }

  private check(): void {
    if (this.down) throw new MediaMtxError("fake MediaMTX is down");
  }

  getPath(name: string): Promise<IngestPath | null> {
    this.check();
    return Promise.resolve(this.paths.get(name) ?? null);
  }

  listPaths(): Promise<IngestPath[]> {
    this.check();
    return Promise.resolve([...this.paths.values()]);
  }

  /** Whether MediaMTX records the stream's path. */
  records(liveStreamId: string): boolean {
    return this.recording.has(livePath(liveStreamId));
  }

  startRecording(name: string): Promise<void> {
    this.check();
    if (this.refuseRecording) return Promise.reject(new MediaMtxError("fake MediaMTX refused the configuration"));
    this.recording.add(name);
    return Promise.resolve();
  }

  stopRecording(name: string): Promise<void> {
    this.check();
    this.recording.delete(name);
    return Promise.resolve();
  }

  listRecordingPaths(): Promise<string[]> {
    this.check();
    return Promise.resolve([...this.recording]);
  }

  kick(source: IngestSource): Promise<void> {
    this.check();
    this.kicked.push(source);
    for (const [name, path] of this.paths) if (path.source?.id === source.id) this.paths.delete(name);
    return Promise.resolve();
  }
}
