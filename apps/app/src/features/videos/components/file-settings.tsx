import { useRef, useState } from "react";
import { useSelector } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@vidcastx/ui/components/button";
import { FieldError } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { cn } from "@vidcastx/ui/lib/utils";

import type { VideoDetail } from "#app/features/videos/types";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { MarkedInput } from "#app/components/invalid-mark";
import { SaveBar } from "#app/components/save-bar";
import { Section } from "#app/components/section";
import { SettingRow } from "#app/components/setting-row";
import { organizationSettingsQueryOptions, useActiveOrg } from "#app/features/organizations";
import { useSetPoster } from "#app/features/videos/api/video-editing";
import { useGenerateStoryboard, useUpdateMediaSettings } from "#app/features/videos/api/video-mutations";
import { useReportDirty } from "#app/features/videos/hooks/use-report-dirty";
import { useStoryboard } from "#app/features/videos/hooks/use-storyboard";
import { mediaSettingsPatch, mediaSettingsValues } from "#app/features/videos/utils/media-settings";
import { MediaSettingsSchema } from "#app/features/videos/validator/media-schema";

/** The API's limit for a poster image. */
const MAX_POSTER_BYTES = 5 * 1024 * 1024;
const POSTER_TYPES = ["image/jpeg", "image/png", "image/webp"];

const DOWNLOAD_OPTIONS = [
  { value: "none", label: "None" },
  { value: "video-only", label: "MP4" },
  { value: "audio-only", label: "M4A" },
  { value: "capped-1080p", label: "MP4 and M4A" },
] as const;

const RESOLUTIONS = [
  { value: "720", label: "720p" },
  { value: "1080", label: "1080p" },
  { value: "1440", label: "1440p" },
  { value: "2160", label: "2160p" },
] as const;

const PRESETS = [
  { value: "economy", label: "Economy (smaller files)" },
  { value: "standard", label: "Standard" },
  { value: "high", label: "High (larger files)" },
] as const;

const ROW = "max-md:flex-col max-md:items-stretch max-md:gap-2";
const CONTROL = "w-60 max-md:w-full";

interface ChoiceRowProps<Value extends string> {
  id: string;
  title: string;
  description: string;
  value: Value | "";
  options: readonly { value: Value; label: string }[];
  /** What the organization chose, named beside "Default". */
  fallback: string | undefined;
  onChange: (value: Value | "") => void;
}

function ChoiceRow<Value extends string>(props: ChoiceRowProps<Value>) {
  const { id, title, description, value, options, fallback, onChange } = props;
  return (
    <SettingRow title={title} description={description} htmlFor={id} className={ROW}>
      <NativeSelect
        id={id}
        className={CONTROL}
        value={value}
        onChange={(event) => {
          onChange(options.find((option) => option.value === event.target.value)?.value ?? "");
        }}
      >
        <NativeSelectOption value="">{fallback ? `Default (${fallback})` : "Default"}</NativeSelectOption>
        {options.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </SettingRow>
  );
}

/** An image of your own instead of a frame of the video. Saved as soon as it is chosen. */
function PosterImageRow({ video }: { video: VideoDetail }) {
  const setPoster = useSetPoster(video.id);
  const picker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  function upload(image: File) {
    let refusal: string | null = null;
    if (!POSTER_TYPES.includes(image.type)) refusal = "Choose a JPEG, PNG or WebP image";
    else if (image.size > MAX_POSTER_BYTES) refusal = "The image is larger than 5 MB";
    setError(refusal);
    if (!refusal) setPoster.mutate(image);
  }

  return (
    <div className="flex flex-col gap-2">
      <SettingRow title="Poster image" description="An image of your own instead of a frame." className={ROW}>
        {video.thumbnailUrl ? (
          <img
            src={video.thumbnailUrl}
            alt="Poster"
            className="bg-media-placeholder h-9 w-16 rounded-md object-cover"
          />
        ) : null}
        <input
          ref={picker}
          type="file"
          accept={POSTER_TYPES.join(",")}
          aria-label="Poster image"
          className="hidden"
          onChange={(event) => {
            const [image] = event.target.files ?? [];
            event.target.value = "";
            if (image) upload(image);
          }}
        />
        {video.customPoster ? (
          <Button
            variant="ghost"
            disabled={setPoster.isPending}
            onClick={() => {
              setPoster.mutate(null);
            }}
          >
            Use a frame
          </Button>
        ) : null}
        <Button
          variant="outline"
          disabled={setPoster.isPending}
          onClick={() => {
            picker.current?.click();
          }}
        >
          {setPoster.isPending ? <Spinner /> : null}
          Upload image
        </Button>
      </SettingRow>
      <FormError message={error} />
    </div>
  );
}

/** Videos made before the timeline had previews get them from the kept source. */
function PreviewsRow({ video }: { video: VideoDetail }) {
  const generate = useGenerateStoryboard(video.id);
  const frames = useStoryboard(video);
  if (frames === undefined || frames.length > 0 || video.sourceDeletedAt || !video.hasVideo) return null;
  return (
    <SettingRow
      title="Previews on the timeline"
      description="For older videos without them. The video keeps playing."
      className={ROW}
    >
      <Button
        variant="outline"
        disabled={generate.isPending}
        onClick={() => {
          generate.mutate();
        }}
      >
        {generate.isPending ? <Spinner /> : null}
        Make previews
      </Button>
    </SettingRow>
  );
}

interface FileSettingsProps {
  video: VideoDetail;
  canManage: boolean;
  /** Told while there are unsaved changes. */
  onDirtyChange?: (dirty: boolean) => void;
}

/**
 * How the next file is made and which files viewers get (MKT-04, MKT-07, MKT-08). Owners and admins change all
 * of it; someone who may only edit this video chooses its poster.
 */
export function FileSettings({ video, canManage, onDirtyChange }: FileSettingsProps) {
  const { id: orgId } = useActiveOrg();
  const organization = useQuery(organizationSettingsQueryOptions(orgId)).data;
  const update = useUpdateMediaSettings(video.id);
  const initial = mediaSettingsValues(video);

  const form = useAppForm({
    defaultValues: initial,
    validators: { onSubmit: MediaSettingsSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await update.mutateAsync(mediaSettingsPatch(value, initial));
        formApi.reset(value);
      } catch (error) {
        // The mutation already logged it and showed a toast.
        console.error("file settings save failed", error);
      }
    },
  });

  useReportDirty(
    useSelector(form.store, (state) => !state.isDefaultValue),
    onDirtyChange,
  );

  const downloadDefault = DOWNLOAD_OPTIONS.find(
    (option) => option.value === (organization?.defaultMp4Support ?? "none"),
  )?.label;
  const presetDefault = PRESETS.find((option) => option.value === (organization?.encodingPreset ?? "standard"))?.label;

  return (
    <Section title="Settings">
      <form
        id="file-settings"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        {canManage ? (
          <>
            <form.Field name="mp4Support">
              {(field) => (
                <ChoiceRow
                  id="video-downloads"
                  title="Files to download"
                  description="Turning them on makes them now. Turning them off deletes them."
                  value={field.state.value}
                  options={DOWNLOAD_OPTIONS}
                  fallback={organization ? downloadDefault : undefined}
                  onChange={field.handleChange}
                />
              )}
            </form.Field>
            {video.hasVideo ? (
              <form.Field name="maxResolution">
                {(field) => (
                  <ChoiceRow
                    id="video-max-resolution"
                    title="Highest resolution"
                    description="Never above the source. Counts from the next file on."
                    value={field.state.value}
                    options={RESOLUTIONS}
                    fallback={organization?.maxResolution ? `${String(organization.maxResolution)}p` : undefined}
                    onChange={field.handleChange}
                  />
                )}
              </form.Field>
            ) : null}
          </>
        ) : null}
        {video.hasVideo ? (
          <form.Field name="posterTime">
            {(field) => {
              const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <SettingRow
                  title="Poster"
                  description={
                    video.customPoster
                      ? "Your own image is used; a frame is taken again when you remove it and replace the file."
                      : "The second the picture is taken from. Counts from the next file on."
                  }
                  htmlFor="video-poster-time"
                  className={ROW}
                >
                  <div className={cn("flex flex-col gap-1.5", CONTROL)}>
                    <MarkedInput
                      id="video-poster-time"
                      placeholder="Automatic"
                      className="tabular-nums"
                      aria-invalid={invalid}
                      value={field.state.value}
                      onChange={(event) => {
                        field.handleChange(event.target.value);
                      }}
                      onBlur={field.handleBlur}
                    />
                    {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
                  </div>
                </SettingRow>
              );
            }}
          </form.Field>
        ) : null}
        <PosterImageRow video={video} />
        {canManage ? (
          <>
            {video.status === "ready" && !video.takenDownAt ? <PreviewsRow video={video} /> : null}
            {video.hasVideo ? (
              <form.Field name="encodingPreset">
                {(field) => (
                  <ChoiceRow
                    id="video-encoding-preset"
                    title="Encoding"
                    description="Smaller files or a finer picture. Counts from the next file on."
                    value={field.state.value}
                    options={PRESETS}
                    fallback={organization ? presetDefault : undefined}
                    onChange={field.handleChange}
                  />
                )}
              </form.Field>
            ) : null}
          </>
        ) : null}
      </form>
      <form.Subscribe
        selector={(state) => ({
          dirty: !state.isDefaultValue,
          saving: state.isSubmitting,
          invalid: Object.values(state.fieldMeta).filter((meta) => meta.errors.length > 0).length,
        })}
      >
        {({ dirty, saving, invalid }) => (
          <SaveBar
            dirty={dirty}
            saving={saving}
            form="file-settings"
            invalid={invalid}
            lost="Your changes to this video are lost."
            onDiscard={() => {
              form.reset();
            }}
          />
        )}
      </form.Subscribe>
    </Section>
  );
}
