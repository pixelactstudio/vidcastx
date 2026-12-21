import { useQuery } from "@tanstack/react-query";
import { Clock, Download } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { buttonVariants } from "@vidcastx/ui/components/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@vidcastx/ui/components/card";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

import type { StaticRendition, VideoDetail } from "#app/features/videos/types";
import { useAppForm } from "#app/components/form/use-app-form";
import { RadioCards } from "#app/components/radio-cards";
import { useActiveOrg } from "#app/features/organizations";
import { useUpdateMediaSettings } from "#app/features/videos/api/video-mutations";
import { playbackTokenQueryOptions } from "#app/features/videos/api/video-queries";
import { downloadLabel, mediaSettingsPatch, mediaSettingsValues } from "#app/features/videos/utils/media-settings";
import { MediaSettingsSchema } from "#app/features/videos/validator/media-schema";
import { formatBytes } from "#app/lib/format";

const DOWNLOAD_OPTIONS = [
  { value: "", label: "Organization default", hint: "Whatever Defaults says" },
  { value: "none", label: "No downloads", hint: "Streaming only" },
  { value: "capped-1080p", label: "MP4 and M4A", hint: "Up to 1080p" },
  { value: "audio-only", label: "M4A audio only", hint: "For podcasts" },
] as const;

const RESOLUTIONS = [
  { value: "", label: "Organization default" },
  { value: "720", label: "720p" },
  { value: "1080", label: "1080p" },
  { value: "1440", label: "1440p" },
  { value: "2160", label: "2160p (4K)" },
] as const;

const PRESETS = [
  { value: "", label: "Organization default" },
  { value: "economy", label: "Economy (smaller files)" },
  { value: "standard", label: "Standard" },
  { value: "high", label: "High (larger files)" },
] as const;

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
    <li className="flex items-center justify-between gap-2 py-2.5">
      <div className="flex min-w-0 flex-col">
        <span className="text-sm font-medium">{downloadLabel(rendition.name)}</span>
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

/** How the video is encoded, and the files viewers can download (MKT-07, MKT-08, MKT-04). */
export function MediaCard({ video }: { video: VideoDetail }) {
  const { id: orgId } = useActiveOrg();
  const update = useUpdateMediaSettings(video.id);
  const hasReadyDownload = video.staticRenditions.some((rendition) => rendition.status === "ready");
  const token = useQuery(
    playbackTokenQueryOptions(orgId, video.id, hasReadyDownload && video.playbackPolicy === "signed"),
  );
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
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle>Media &amp; downloads</CardTitle>
          <CardDescription>How the video is encoded, and the files viewers can download.</CardDescription>
          <CardAction>
            <form.AppForm>
              <form.Subscribe selector={(state) => state.isDirty}>
                {(isDirty) => (
                  <form.SubmitButton
                    variant="outline"
                    aria-label="Save media settings"
                    disabled={!isDirty}
                    pendingLabel="Saving..."
                  >
                    Save
                  </form.SubmitButton>
                )}
              </form.Subscribe>
            </form.AppForm>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {video.status === "ready" ? <EncodingBadges video={video} /> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <form.Field name="encodingPreset">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor="video-encoding-preset">Encoding</FieldLabel>
                  <NativeSelect
                    id="video-encoding-preset"
                    className="w-full"
                    value={field.state.value}
                    onChange={(event) => {
                      field.handleChange(PRESETS.find((item) => item.value === event.target.value)?.value ?? "");
                    }}
                  >
                    {PRESETS.map((item) => (
                      <NativeSelectOption key={item.value} value={item.value}>
                        {item.label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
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
                      field.handleChange(RESOLUTIONS.find((item) => item.value === event.target.value)?.value ?? "");
                    }}
                  >
                    {RESOLUTIONS.map((item) => (
                      <NativeSelectOption key={item.value} value={item.value}>
                        {item.label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
              )}
            </form.Field>
          </div>
          <p className="text-muted-foreground text-sm">
            Never above the source. Both apply the next time the file is replaced.
          </p>
          <form.Field name="mp4Support">
            {(field) => (
              <RadioCards
                id="video-mp4-support"
                label="Downloads"
                className="sm:grid-cols-2"
                value={field.state.value}
                options={DOWNLOAD_OPTIONS}
                onChange={field.handleChange}
              />
            )}
          </form.Field>
          <p className="bg-secondary text-muted-foreground flex items-center gap-2 rounded-lg border p-3 text-sm">
            <Clock aria-hidden className="size-4 shrink-0" />
            Turning downloads on prepares them now; turning them off deletes them.
          </p>
          {video.staticRenditions.length > 0 ? (
            <ul className="divide-y" aria-label="Downloads">
              {video.staticRenditions.map((rendition) => (
                <DownloadRow key={rendition.name} rendition={rendition} token={token.data?.token} />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">No downloads.</p>
          )}
        </CardContent>
      </Card>
    </form>
  );
}
