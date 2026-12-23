import type { ReactNode } from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PlayCircle, SlashCircle01, Trash01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import type { ConfirmableAction } from "#app/features/live-streams/utils/live-status";
import { useLiveStreamAction, useUpdateLiveStream } from "#app/features/live-streams/api/live-stream-mutations";
import { liveLimitsQueryOptions } from "#app/features/live-streams/api/live-stream-queries";
import {
  CaptionFields,
  DvrField,
  ExternalFields,
  FolderField,
  LatencyField,
  ModeField,
  NameField,
  ReconnectField,
  RecordingField,
  VisibilityField,
  WebrtcField,
} from "#app/features/live-streams/components/live-stream-fields";
import { StreamConfirmDialog } from "#app/features/live-streams/components/stream-confirm-dialog";
import { useLiveStreamForm } from "#app/features/live-streams/hooks/use-live-stream-form";
import { formatDvrWindow } from "#app/features/live-streams/utils/dvr-window";
import {
  CAPTION_LANGUAGES,
  DVR_CEILING_SECONDS,
  formFromStream,
  toUpdateBody,
} from "#app/features/live-streams/validator/live-stream-schema";
import { useActiveOrg, useCanManage } from "#app/features/organizations";

const ID_PREFIX = "live-settings";

function captionsLabel(stream: LiveStream): string {
  if (!stream.liveCaptions) return "Off";
  const language = CAPTION_LANGUAGES.find((option) => option.code === stream.liveCaptionsLanguage);
  return `On (${language?.label ?? stream.liveCaptionsLanguage})`;
}

/** One row of the settings page: what the group is about beside its fields. */
function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-4 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)] md:gap-8">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4">{children}</CardContent>
      </Card>
    </section>
  );
}

function DangerZone({ stream }: { stream: LiveStream }) {
  const enable = useLiveStreamAction(stream.id, "enable");
  const [confirming, setConfirming] = useState<ConfirmableAction | null>(null);
  return (
    <section aria-label="Danger zone" className="grid gap-4 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)] md:gap-8">
      <h2 className="text-destructive text-sm font-semibold">Danger zone</h2>
      <Card className="border-utility-red-200">
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <p className="text-sm font-medium">
                {stream.status === "disabled" ? "Enable this stream" : "Disable this stream"}
              </p>
              <p className="text-muted-foreground text-sm">
                {stream.status === "disabled"
                  ? "Encoders can connect again."
                  : "The encoder can't connect until you enable it again."}
              </p>
            </div>
            {stream.status === "disabled" ? (
              <Button
                variant="outline"
                disabled={enable.isPending}
                onClick={() => {
                  enable.mutate();
                }}
              >
                {enable.isPending ? <Spinner /> : <PlayCircle />}
                Enable
              </Button>
            ) : (
              <Button
                variant="outline"
                className="text-destructive"
                onClick={() => {
                  setConfirming("disable");
                }}
              >
                <SlashCircle01 />
                Disable
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <div className="flex flex-col gap-0.5">
              <p className="text-sm font-medium">Delete this stream</p>
              <p className="text-muted-foreground text-sm">
                Its stream key stops working. Saved recordings stay in your library.
              </p>
            </div>
            <Button
              variant="outline"
              className="text-destructive"
              onClick={() => {
                setConfirming("delete");
              }}
            >
              <Trash01 />
              Delete stream
            </Button>
          </div>
        </CardContent>
      </Card>
      <StreamConfirmDialog
        stream={stream}
        action={confirming}
        onClose={() => {
          setConfirming(null);
        }}
      />
    </section>
  );
}

function SettingsForm({ stream }: { stream: LiveStream }) {
  const { id: orgId } = useActiveOrg();
  const limits = useQuery(liveLimitsQueryOptions(orgId, true));
  const dvrMaxSeconds = limits.data?.dvrMaxSeconds ?? DVR_CEILING_SECONDS;
  const update = useUpdateLiveStream(stream.id);
  const form = useLiveStreamForm(formFromStream(stream), dvrMaxSeconds, async (value) => {
    const patch = toUpdateBody(stream, value);
    if (Object.keys(patch).length === 0) return;
    try {
      await update.mutateAsync(patch);
    } catch (error) {
      // The mutation already logged the failure and showed a toast; the edits stay in the form.
      console.error("live stream settings submit failed", error);
    }
  });

  return (
    <form
      aria-label="Live stream settings"
      className="flex flex-col gap-8"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <Section title="Basics" description="How this stream shows up in Vidcastx and in your app.">
        <NameField form={form} idPrefix={ID_PREFIX} />
        <ExternalFields form={form} idPrefix={ID_PREFIX} />
      </Section>
      <Section title="Visibility and playback" description="Private streams play only with a signed token.">
        <VisibilityField form={form} idPrefix={ID_PREFIX} />
        <p className="text-muted-foreground text-sm">
          Playback ID: <code className="font-mono">{stream.playbackId}</code>
        </p>
      </Section>
      <Section
        title="Delivery"
        description="Latency and quality, from the next session. Lower latency costs more on the live worker."
      >
        <ModeField form={form} idPrefix={ID_PREFIX} />
        <LatencyField form={form} idPrefix={ID_PREFIX} />
        <WebrtcField form={form} idPrefix={ID_PREFIX} />
        <DvrField form={form} idPrefix={ID_PREFIX} maxMinutes={Math.floor(dvrMaxSeconds / 60)} />
        <ReconnectField form={form} idPrefix={ID_PREFIX} />
      </Section>
      <Section title="Recording" description="Each session's recording is saved as a video, after the session.">
        <RecordingField form={form} idPrefix={ID_PREFIX} />
        <FolderField form={form} idPrefix={ID_PREFIX} />
      </Section>
      <Section title="Live captions" description="Caption the stream as it happens. Needs AI configured.">
        <CaptionFields form={form} idPrefix={ID_PREFIX} />
      </Section>
      <div className="flex justify-end gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            form.reset();
          }}
        >
          Cancel
        </Button>
        <form.AppForm>
          <form.SubmitButton pendingLabel="Saving...">Save settings</form.SubmitButton>
        </form.AppForm>
      </div>
    </form>
  );
}

/** What members see: the settings, without an editor. */
function SettingsSummary({ stream }: { stream: LiveStream }) {
  const rows = [
    { label: "Mode", value: stream.mode === "passthrough" ? "Passthrough" : "Standard (quality ladder)" },
    { label: "Latency", value: stream.latency === "low" ? "Low (LL-HLS)" : "Standard" },
    { label: "Playback", value: stream.playbackPolicy === "signed" ? "Signed (private)" : "Public" },
    { label: "Playback ID", value: stream.playbackId },
    { label: "WebRTC playback", value: stream.webrtcPlayback ? "On" : "Off" },
    { label: "Reconnect window", value: `${String(stream.reconnectWindowSeconds)} s` },
    { label: "DVR window", value: formatDvrWindow(stream.dvrWindowSeconds) },
    { label: "Recording", value: stream.recordingEnabled ? "Each session becomes a video" : "Off" },
    { label: "Live captions", value: captionsLabel(stream) },
    ...(stream.externalId ? [{ label: "External ID", value: stream.externalId }] : []),
  ];
  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Settings</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-2 text-sm">
          {rows.map((row) => (
            <div key={row.label} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd className="truncate font-medium">{row.value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

/** The Settings tab: a form and the danger zone for owners and admins, the values for everyone else. */
export function LiveStreamSettings({ stream }: { stream: LiveStream }) {
  const canManage = useCanManage();
  if (!canManage) return <SettingsSummary stream={stream} />;
  return (
    <div className="flex flex-col gap-8">
      <SettingsForm stream={stream} />
      <DangerZone stream={stream} />
    </div>
  );
}
