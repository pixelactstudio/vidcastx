import { RefreshCw01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import type { VideoDetail } from "#app/features/videos/types";
import { Fact, FactList } from "#app/components/facts";
import { Section } from "#app/components/section";
import { AudioTracks } from "#app/features/videos/components/audio-tracks";
import { Downloads } from "#app/features/videos/components/downloads";
import { FileSettings } from "#app/features/videos/components/file-settings";
import { ReplacementNotice } from "#app/features/videos/components/replace-file-dialog";
import { ladderText, sourceText } from "#app/features/videos/utils/video-facts";
import { formatDateTime } from "#app/lib/format";
import { useHydrated } from "#app/lib/use-hydrated";

const CODEC_LABELS = { hevc: "HEVC", av1: "AV1" } as const;

/** What the stored file is, and while it is transcoded who does it. */
function FileFacts({ video }: { video: VideoDetail }) {
  const hydrated = useHydrated();
  const running = video.transcode;
  const ladder = running ? running.renditions.map((rendition) => rendition.name) : video.renditions;
  const source = sourceText(video.source, video.resolution);
  const height = video.resolution?.split("x")[1];
  const ready = video.status === "ready";

  return (
    <FactList labelWidth={124} className="grid gap-x-10 md:grid-cols-2">
      {ready ? (
        <Fact label="Formats">
          {video.hasVideo ? ["H.264", ...video.codecs.map((codec) => CODEC_LABELS[codec])].join(", ") : "Audio only"}
        </Fact>
      ) : null}
      {height ? <Fact label="Resolution">{`${height}p`}</Fact> : null}
      {ready ? <Fact label="Encryption">{video.encrypted ? "AES-128" : "None"}</Fact> : null}
      {video.aspectRatio ? <Fact label="Shape">{video.aspectRatio}</Fact> : null}
      {source ? <Fact label="Source">{source}</Fact> : null}
      {ladder.length > 0 ? <Fact label={running ? "Ladder" : "Renditions"}>{ladderText(ladder)}</Fact> : null}
      {video.uploadedBy ? <Fact label="Uploaded by">{video.uploadedBy}</Fact> : null}
      {running?.startedAt ? (
        <Fact label="Started">{formatDateTime(running.startedAt, hydrated ? undefined : "UTC")}</Fact>
      ) : null}
      {running?.worker ? (
        <Fact label="Worker">
          <span className="font-mono text-xs">
            {[running.worker, running.ffmpegVersion && `ffmpeg ${running.ffmpegVersion}`].filter(Boolean).join(" · ")}
          </span>
        </Fact>
      ) : null}
    </FactList>
  );
}

interface FilesTabProps {
  video: VideoDetail;
  canManage: boolean;
  onReplace: () => void;
  /** Told while the settings hold unsaved changes. */
  onDirtyChange?: (dirty: boolean) => void;
}

/** Everything about the video's files: downloads, sound tracks, the stored file and how the next one is made. */
export function FilesTab({ video, canManage, onReplace, onDirtyChange }: FilesTabProps) {
  const manage = canManage && !video.deletedAt;
  const replaceable = manage && (video.status === "ready" || video.status === "failed");

  return (
    <div className="flex flex-col gap-8">
      {video.replacement ? (
        <ReplacementNotice videoId={video.id} replacement={video.replacement} canManage={manage} />
      ) : null}
      <Downloads video={video} canManage={manage} />
      <AudioTracks video={video} canManage={manage} />
      <Section
        title="File"
        actions={
          replaceable ? (
            <Button variant="outline" onClick={onReplace}>
              <RefreshCw01 />
              Replace file
            </Button>
          ) : null
        }
      >
        <FileFacts video={video} />
      </Section>
      {manage || (video.canEdit && !video.deletedAt) ? (
        <FileSettings video={video} canManage={manage} onDirtyChange={onDirtyChange} />
      ) : null}
    </div>
  );
}
