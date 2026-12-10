import { useState } from "react";
import { Link } from "@tanstack/react-router";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";

import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { useCreateClip } from "#app/features/videos/api/video-mutations";
import { ClipSchema } from "#app/features/videos/validator/media-schema";
import { errorMessage } from "#app/lib/api-error";

interface ClipCardProps {
  videoId: string;
  /** Seconds; the end field starts here. */
  duration: number | null;
}

/** Make a new video from part of this one, cut on the server from its kept source (MKT-28). */
export function ClipCard({ videoId, duration }: ClipCardProps) {
  const create = useCreateClip();
  const [created, setCreated] = useState<{ id: string; title: string } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: {
      clipStart: "0",
      clipEnd: duration === null ? "" : String(Math.floor(duration)),
      clipTitle: "",
    },
    validators: { onSubmit: ClipSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      setCreated(null);
      try {
        const clip = await create.mutateAsync({
          videoId,
          start: Number(value.clipStart),
          end: Number(value.clipEnd),
          title: value.clipTitle.trim(),
        });
        setCreated({ id: clip.id, title: clip.title });
      } catch (error) {
        // useCreateClip already logged and toasted; keep the message next to the form too.
        setSubmitError(errorMessage(error, "Could not create the clip"));
      }
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Make a clip</CardTitle>
        <CardDescription>
          A new video from part of this one, cut from its original file and processed like an upload.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-3"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <form.AppField name="clipStart">
              {(field) => <field.TextField label="Start (seconds)" />}
            </form.AppField>
            <form.AppField name="clipEnd">
              {(field) => <field.TextField label="End (seconds)" />}
            </form.AppField>
          </div>
          <form.AppField name="clipTitle">
            {(field) => <field.TextField label="Title (optional)" placeholder="This video's title, with (clip)" />}
          </form.AppField>
          <FormError message={submitError} />
          {created ? (
            <p className="text-sm" role="status">
              Clip queued:{" "}
              <Link to="/videos/$videoId" params={{ videoId: created.id }} className="underline">
                {created.title}
              </Link>
            </p>
          ) : null}
          <form.AppForm>
            <form.SubmitButton className="self-start" pendingLabel="Creating...">
              Create clip
            </form.SubmitButton>
          </form.AppForm>
        </form>
      </CardContent>
    </Card>
  );
}
