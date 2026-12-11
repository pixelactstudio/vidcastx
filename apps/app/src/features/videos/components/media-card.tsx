import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { buttonVariants } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Field, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

import type { StaticRendition, VideoDetail } from "#app/features/videos/types";
import { useAppForm } from "#app/components/form/use-app-form";
import { useActiveOrg } from "#app/features/organizations";
import { useUpdateMediaSettings } from "#app/features/videos/api/video-mutations";
import { playbackTokenQueryOptions } from "#app/features/videos/api/video-queries";
import { downloadLabel, mediaSettingsPatch, mediaSettingsValues } from "#app/features/videos/utils/media-settings";
import { MediaSettingsSchema } from "#app/features/videos/validator/media-schema";
import { formatBytes } from "#app/lib/format";

const MP4_SUPPORT_CHOICES = ["", "none", "capped-1080p", "audio-only"] as const;
const RESOLUTION_CHOICES = ["", "720", "1080", "1440", "2160"] as const;

const STATUS_LABELS: Record<StaticRendition["status"], string> = {
  preparing: "Preparing",
  ready: "Ready",
  skipped: "Skipped",
  failed: "Failed",
};

/** A download's link: a signed video's needs a playback token, as the player does. */
function withToken(url: string, token: string | undefined): string {
  if (!token) return url;
  const link = new URL(url);
  link.searchParams.set("token", token);
  return link.toString();
}

function DownloadRow({ rendition, token }: { rendition: StaticRendition; token: string | undefined }) {
  const size = rendition.byteSize === null ? null : formatBytes(rendition.byteSize);
  const dimensions =
    rendition.width !== null && rendition.height !== null
      ? `${String(rendition.width)}×${String(rendition.height)}`
      : null;
  return (
    <li className="flex items-center justify-between gap-2 py-2">
      <div className="flex min-w-0 flex-col">
        <span className="text-sm">{downloadLabel(rendition.name)}</span>
        <span className="text-muted-foreground text-xs">
          {[rendition.name, dimensions, size].filter(Boolean).join(" · ")}
        </span>
      </div>
      {rendition.status === "ready" && rendition.url ? (
        <a
          href={withToken(rendition.url, token)}
          download
          className={buttonVariants({ variant: "outline", size: "sm" })}
          aria-label={`Download ${rendition.name}`}
        >
          <Download />
          Download
        </a>
      ) : (
        <Badge variant={rendition.status === "failed" ? "destructive" : "outline"}>
          {STATUS_LABELS[rendition.status]}
        </Badge>
      )}
    </li>
  );
}

function MediaSettingsForm({ video }: { video: VideoDetail }) {
  const update = useUpdateMediaSettings(video.id);
  const form = useAppForm({
    defaultValues: mediaSettingsValues(video),
    validators: { onSubmit: MediaSettingsSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await update.mutateAsync(mediaSettingsPatch(value));
        formApi.reset(value);
      } catch (error) {
        // The mutation already logged it and showed a toast.
        console.error("media settings save failed", error);
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="mp4Support">
        {(field) => (
          <Field>
            <FieldLabel htmlFor="video-mp4-support">Downloads</FieldLabel>
            <NativeSelect
              id="video-mp4-support"
              className="w-full"
              value={field.state.value}
              onChange={(event) => {
                field.handleChange(MP4_SUPPORT_CHOICES.find((choice) => choice === event.target.value) ?? "");
              }}
            >
              <NativeSelectOption value="">The organization&apos;s default</NativeSelectOption>
              <NativeSelectOption value="none">None</NativeSelectOption>
              <NativeSelectOption value="capped-1080p">MP4 (up to 1080p) and M4A audio</NativeSelectOption>
              <NativeSelectOption value="audio-only">M4A audio only</NativeSelectOption>
            </NativeSelect>
            <FieldDescription>Turning downloads on prepares them now; turning them off deletes them.</FieldDescription>
          </Field>
        )}
      </form.Field>
      <form.Field name="maxResolution">
        {(field) => (
          <Field>
            <FieldLabel htmlFor="video-max-resolution">Highest resolution</FieldLabel>
            <NativeSelect
              id="video-max-resolution"
              className="w-full"
              value={field.state.value}
              onChange={(event) => {
                field.handleChange(RESOLUTION_CHOICES.find((choice) => choice === event.target.value) ?? "");
              }}
            >
              <NativeSelectOption value="">The organization&apos;s default</NativeSelectOption>
              <NativeSelectOption value="720">720p</NativeSelectOption>
              <NativeSelectOption value="1080">1080p</NativeSelectOption>
              <NativeSelectOption value="1440">1440p</NativeSelectOption>
              <NativeSelectOption value="2160">2160p (4K)</NativeSelectOption>
            </NativeSelect>
            <FieldDescription>Never above the source. Applies the next time the file is replaced.</FieldDescription>
          </Field>
        )}
      </form.Field>
      <form.AppField name="posterTime">
        {(field) => (
          <field.TextField
            label="Poster time (seconds)"
            placeholder="Automatic"
            description="The frame the poster is taken from, the next time the file is replaced."
          />
        )}
      </form.AppField>
      <form.AppForm>
        <form.Subscribe selector={(state) => state.isDirty}>
          {(isDirty) => (
            <form.SubmitButton className="self-start" disabled={!isDirty} pendingLabel="Saving...">
              Save media settings
            </form.SubmitButton>
          )}
        </form.Subscribe>
      </form.AppForm>
    </form>
  );
}

function EncodingBadges({ video }: { video: VideoDetail }) {
  const badges = [
    ...(video.hasVideo ? [] : ["Audio only"]),
    "H.264",
    ...video.codecs.map((codec) => (codec === "hevc" ? "HEVC" : "AV1")),
    ...(video.encrypted ? ["AES-128 encrypted"] : []),
  ];
  return (
    <ul className="flex flex-wrap gap-1" aria-label="Encoding">
      {badges.map((badge) => (
        <li key={badge}>
          <Badge variant="secondary">{badge}</Badge>
        </li>
      ))}
    </ul>
  );
}

interface MediaCardProps {
  video: VideoDetail;
  canManage: boolean;
}

/** The video's encoding, downloads and media settings (MKT-07, MKT-08, MKT-04). */
export function MediaCard({ video, canManage }: MediaCardProps) {
  const { id: orgId } = useActiveOrg();
  const hasReadyDownload = video.staticRenditions.some((rendition) => rendition.status === "ready");
  const token = useQuery(
    playbackTokenQueryOptions(orgId, video.id, hasReadyDownload && video.playbackPolicy === "signed"),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Media</CardTitle>
        <CardDescription>How the video is encoded, and the files viewers can download.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {video.status === "ready" ? <EncodingBadges video={video} /> : null}
        {video.staticRenditions.length > 0 ? (
          <ul className="divide-y" aria-label="Downloads">
            {video.staticRenditions.map((rendition) => (
              <DownloadRow key={rendition.name} rendition={rendition} token={token.data?.token} />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">No downloads.</p>
        )}
        {canManage ? <MediaSettingsForm key={video.id} video={video} /> : null}
      </CardContent>
    </Card>
  );
}
