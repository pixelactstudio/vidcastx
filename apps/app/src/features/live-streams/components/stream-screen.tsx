import { Clock, Eye, Signal01, SlashCircle01 } from "@untitledui/icons";
import type { Icon } from "@vidcastx/ui/lib/icon";
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";

import type { LiveSession, LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { LivePreview } from "#app/features/live-streams/components/live-preview";
import { isLiveStatus } from "#app/features/live-streams/utils/live-status";
import { viewerCount } from "#app/features/live-streams/utils/stream-labels";

/** How long after a session ends the page still says so, instead of waiting for the next one. */
const JUST_ENDED_MS = 10 * 60 * 1000;

function Panel({ icon: Icon, title, children }: { icon: Icon; title: string; children: ReactNode }) {
  return (
    <div className="bg-code text-code-foreground flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl p-6 text-center">
      <Icon aria-hidden className="size-6" />
      <p className="text-lg font-semibold">{title}</p>
      <div className="text-code-foreground/70 flex max-w-md flex-col items-center gap-3 text-sm">{children}</div>
    </div>
  );
}

function EndedPanel({ session, recordingEnabled }: { session: LiveSession; recordingEnabled: boolean }) {
  return (
    <Panel icon={Clock} title="The session ended">
      <p>
        {recordingEnabled
          ? "The recording is processed and saved as a video in a few minutes."
          : "This session was not recorded."}
      </p>
      {session.recordingVideoId ? (
        <Link
          to="/videos/$videoId"
          params={{ videoId: session.recordingVideoId }}
          className="text-code-foreground underline underline-offset-4"
        >
          Open the recording
        </Link>
      ) : null}
    </Panel>
  );
}

/** The top of the stream page: the player while live, else what the stream is waiting for. */
export function StreamScreen({ stream, now }: { stream: LiveStream; now: number }) {
  if (isLiveStatus(stream.status)) {
    return (
      <div className="relative overflow-hidden rounded-xl">
        <LivePreview stream={stream} />
        {stream.viewers === null ? null : (
          <span className="bg-media-chip text-media-fg pointer-events-none absolute top-2 right-2 flex items-center gap-1.5 rounded-md px-2 py-1 text-xs">
            <Eye aria-hidden className="size-3.5" />
            {viewerCount(stream.viewers)}
          </span>
        )}
      </div>
    );
  }
  if (stream.status === "disabled") {
    return (
      <Panel icon={SlashCircle01} title="This stream is disabled">
        <p>Encoders are refused until the stream is enabled again.</p>
      </Panel>
    );
  }
  const last = stream.lastSession;
  if (last?.endedAt && now - new Date(last.endedAt).getTime() < JUST_ENDED_MS) {
    return <EndedPanel session={last} recordingEnabled={stream.recordingEnabled} />;
  }
  return (
    <Panel icon={Signal01} title="Waiting for your encoder">
      <p>Start streaming to the server below with this stream's key. This page goes live by itself.</p>
    </Panel>
  );
}
