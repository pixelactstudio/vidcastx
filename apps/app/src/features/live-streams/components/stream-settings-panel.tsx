import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Edit01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { CopyField } from "#app/components/copy-field";
import { Fact, FactList } from "#app/components/facts";
import { Section } from "#app/components/section";
import { FIELD_ROW } from "#app/features/live-streams/components/field-row";
import { LiveStreamSettingsDialog } from "#app/features/live-streams/components/live-stream-settings-dialog";
import { formatDvrWindow } from "#app/features/live-streams/utils/dvr-window";
import { captionLanguageLabel } from "#app/features/live-streams/utils/form-summaries";
import { visibilityLabel } from "#app/features/live-streams/utils/stream-labels";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { folderQueryOptions } from "#app/lib/folder-query";

function RecordingFolder({ folderId }: { folderId: string | null }) {
  const { id: orgId } = useActiveOrg();
  const folder = useQuery(folderQueryOptions(orgId, folderId ?? "", folderId !== null));
  return folderId === null ? "Library" : (folder.data?.name ?? "…");
}

function settingRows(stream: LiveStream) {
  return [
    { label: "Mode", value: stream.mode === "passthrough" ? "Passthrough" : "Standard (quality ladder)" },
    { label: "Latency", value: stream.latency === "low" ? "Low, 2 to 4 s behind" : "Standard, 6 to 10 s behind" },
    { label: "Playback", value: visibilityLabel(stream.visibility) },
    { label: "WebRTC playback", value: stream.webrtcPlayback ? "On" : "Off" },
    { label: "DVR window", value: formatDvrWindow(stream.dvrWindowSeconds) },
    { label: "Reconnect window", value: `${String(stream.reconnectWindowSeconds)} s` },
    { label: "Recording", value: stream.recordingEnabled ? "Each session becomes a video" : "Off" },
    ...(stream.recordingEnabled
      ? [{ label: "Recordings go to", value: <RecordingFolder folderId={stream.folderId} /> }]
      : []),
    {
      label: "Live captions",
      value: stream.liveCaptions ? `On (${captionLanguageLabel(stream.liveCaptionsLanguage)})` : "Off",
    },
    ...(stream.externalId ? [{ label: "External ID", value: stream.externalId }] : []),
  ];
}

/** How the stream is set up, and the way to change it for owners and admins. */
export function StreamSettingsPanel({ stream }: { stream: LiveStream }) {
  const canManage = useCanManage();
  const [editing, setEditing] = useState(false);
  return (
    <Section
      title="Settings"
      description="Name and visibility change at once. The rest applies from the next session."
      actions={
        canManage ? (
          <Button
            variant="outline"
            className="pointer-coarse:h-11"
            onClick={() => {
              setEditing(true);
            }}
          >
            <Edit01 />
            Edit
          </Button>
        ) : null
      }
    >
      {/* Two columns of five from a tablet up, one ruled list on a phone. */}
      <FactList
        labelWidth={132}
        className="max-md:divide-border max-md:border-border max-md:divide-y max-md:border-y md:grid md:grid-flow-col md:grid-cols-2 md:grid-rows-5 md:gap-x-8"
      >
        {settingRows(stream).map((row) => (
          <Fact key={row.label} label={row.label}>
            {row.value}
          </Fact>
        ))}
      </FactList>
      <CopyField id="playback-id" label="Playback ID" value={stream.playbackId} className={FIELD_ROW} />
      <LiveStreamSettingsDialog stream={stream} open={editing} onOpenChange={setEditing} />
    </Section>
  );
}
