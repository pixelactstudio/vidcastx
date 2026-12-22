import { useRef, useState } from "react";
import { ImagePlus } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { VideoDetail } from "#app/features/videos/types";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { useSetPoster } from "#app/features/videos/api/video-editing";
import { useUpdateMediaSettings } from "#app/features/videos/api/video-mutations";
import { PosterTimeSchema } from "#app/features/videos/validator/media-schema";
import { formatClock, parseClock } from "#app/lib/clock";
import { formatDuration } from "#app/lib/format";

/** The API's limit for a poster image. */
const MAX_POSTER_BYTES = 5 * 1024 * 1024;
const POSTER_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** The picture before playback: a frame of the video, or an image of your own. */
export function PosterCard({ video }: { video: VideoDetail }) {
  const setPoster = useSetPoster(video.id);
  const update = useUpdateMediaSettings(video.id);
  const picker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: { posterTime: video.posterTime === null ? "" : formatClock(video.posterTime) },
    validators: { onSubmit: PosterTimeSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await update.mutateAsync({ posterTime: value.posterTime.trim() === "" ? null : parseClock(value.posterTime) });
        formApi.reset(value);
      } catch (error_) {
        // The mutation already logged it and showed a toast.
        console.error("poster time save failed", error_);
      }
    },
  });

  function upload(image: File) {
    let refusal: string | null = null;
    if (!POSTER_TYPES.includes(image.type)) refusal = "Choose a JPEG, PNG or WebP image";
    else if (image.size > MAX_POSTER_BYTES) refusal = "The image is larger than 5 MB";
    setError(refusal);
    if (!refusal) setPoster.mutate(image);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Poster</CardTitle>
        <CardDescription>The frame shown before playback and in link previews.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="bg-media-placeholder relative aspect-video overflow-hidden rounded-lg">
          {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt="Poster" className="size-full object-cover" /> : null}
          {video.customPoster || video.posterTime === null ? null : (
            <span className="bg-media-chip text-media-fg absolute bottom-2 left-2 rounded-sm px-1.5 py-0.5 font-mono text-xs">
              {formatDuration(video.posterTime)}
            </span>
          )}
        </div>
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
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="flex-1"
            disabled={setPoster.isPending}
            onClick={() => {
              picker.current?.click();
            }}
          >
            {setPoster.isPending ? <Spinner /> : <ImagePlus />}
            Upload image
          </Button>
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
        </div>
        <FormError message={error} />
        <form
          className="flex flex-col gap-3"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="posterTime">
            {(field) => (
              <field.TextField
                label="Poster time"
                placeholder="Automatic"
                description={
                  video.customPoster
                    ? "Your own image is used; a frame is taken again when you remove it and replace the file."
                    : "The frame is taken the next time the file is replaced."
                }
              />
            )}
          </form.AppField>
          <form.AppForm>
            <form.Subscribe selector={(state) => state.isDirty}>
              {(isDirty) =>
                isDirty ? (
                  <form.SubmitButton size="sm" variant="outline" className="self-start" pendingLabel="Saving...">
                    Save poster time
                  </form.SubmitButton>
                ) : null
              }
            </form.Subscribe>
          </form.AppForm>
        </form>
      </CardContent>
    </Card>
  );
}
