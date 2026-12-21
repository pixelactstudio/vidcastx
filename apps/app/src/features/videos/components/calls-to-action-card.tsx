import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { VideoCallToAction, VideoViewerSettings } from "#app/features/videos/types";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { useUpdateViewerSettings } from "#app/features/videos/api/video-mutations";
import { viewerSettingsQueryOptions } from "#app/features/videos/api/video-queries";
import { callToActionInput, EMPTY_CALL_TO_ACTION, newCallToAction } from "#app/features/videos/utils/viewer-settings";
import { CallToActionSchema } from "#app/features/videos/validator/viewer-settings-schema";
import { formatDuration } from "#app/lib/format";

/** The API keeps at most this many per video. */
const MAX_CALLS_TO_ACTION = 10;

interface CallsToActionCardProps {
  orgId: string;
  videoId: string;
  canManage: boolean;
}

function when(cta: VideoCallToAction): string {
  if (cta.placement === "end") return "End screen";
  const start = formatDuration(cta.startSeconds ?? 0);
  return cta.endSeconds === null ? `From ${start}` : `${start} to ${formatDuration(cta.endSeconds)}`;
}

function AddCallToActionForm({
  videoId,
  existing,
  onDone,
}: {
  videoId: string;
  existing: VideoCallToAction[];
  onDone: () => void;
}) {
  const update = useUpdateViewerSettings(videoId, "Call to action added");
  const hasEnd = existing.some((cta) => cta.placement === "end");
  const form = useAppForm({
    defaultValues: EMPTY_CALL_TO_ACTION,
    validators: { onSubmit: CallToActionSchema },
    onSubmit: async ({ value }) => {
      try {
        await update.mutateAsync({
          callsToAction: [...existing.map((cta) => callToActionInput(cta)), newCallToAction(value)],
        });
        onDone();
      } catch (error) {
        // The mutation already logged it and showed a toast; keep the form open to fix it.
        console.error("adding a call to action failed", error);
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-3 border-t pt-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="placement">
        {(field) => (
          <Field>
            <FieldLabel htmlFor="cta-placement">Where</FieldLabel>
            <NativeSelect
              id="cta-placement"
              className="w-full"
              value={field.state.value}
              onChange={(event) => {
                field.handleChange(event.target.value === "end" ? "end" : "overlay");
              }}
            >
              <NativeSelectOption value="overlay">Over the video, for a while</NativeSelectOption>
              <NativeSelectOption value="end" disabled={hasEnd}>
                On the end screen{hasEnd ? " (already has one)" : ""}
              </NativeSelectOption>
            </NativeSelect>
          </Field>
        )}
      </form.Field>
      <form.AppField name="text">
        {(field) => <field.TextField label="Message" placeholder="Get the full course" />}
      </form.AppField>
      <form.AppField name="buttonLabel">
        {(field) => <field.TextField label="Button label" placeholder="Enroll" />}
      </form.AppField>
      <form.AppField name="url">
        {(field) => <field.TextField label="Link" placeholder="https://example.com/course" />}
      </form.AppField>
      <form.Subscribe selector={(state) => state.values.placement}>
        {(placement) =>
          placement === "overlay" ? (
            <div className="grid grid-cols-2 gap-3">
              <form.AppField name="start">
                {(field) => <field.TextField label="Appears at" placeholder="0:30" />}
              </form.AppField>
              <form.AppField name="end">
                {(field) => <field.TextField label="Goes away at" placeholder="1:00" description="Empty: the end." />}
              </form.AppField>
            </div>
          ) : null
        }
      </form.Subscribe>
      <div className="flex gap-2">
        <form.AppForm>
          <form.SubmitButton pendingLabel="Adding...">Add</form.SubmitButton>
        </form.AppForm>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function CallsToActionList({
  videoId,
  settings,
  canManage,
}: {
  videoId: string;
  settings: VideoViewerSettings;
  canManage: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const remove = useUpdateViewerSettings(videoId, "Call to action removed");
  const ctas = settings.callsToAction;

  return (
    <div className="flex flex-col gap-3">
      {ctas.length === 0 ? <p className="text-muted-foreground text-sm">No calls to action yet.</p> : null}
      <ul className="flex flex-col gap-2">
        {ctas.map((cta) => (
          <li key={cta.id} className="flex items-start justify-between gap-2 border p-2 text-sm rounded-lg">
            <div className="flex min-w-0 flex-col">
              <span className="font-medium">{cta.buttonLabel}</span>
              {cta.text ? <span className="text-muted-foreground truncate text-sm">{cta.text}</span> : null}
              <span className="text-muted-foreground truncate text-sm">
                {when(cta)} · {cta.url}
              </span>
            </div>
            {canManage ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${cta.buttonLabel}`}
                disabled={remove.isPending}
                onClick={() => {
                  remove.mutate({
                    callsToAction: ctas.filter((other) => other.id !== cta.id).map((other) => callToActionInput(other)),
                  });
                }}
              >
                <Trash2 />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {canManage && adding ? (
        <AddCallToActionForm
          videoId={videoId}
          existing={ctas}
          onDone={() => {
            setAdding(false);
          }}
        />
      ) : null}
      {canManage && !adding && ctas.length < MAX_CALLS_TO_ACTION ? (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => {
            setAdding(true);
          }}
        >
          <Plus />
          Add call to action
        </Button>
      ) : null}
    </div>
  );
}

/** Buttons the player shows over the video or on its end screen, linking to a page of yours. */
export function CallsToActionCard({ orgId, videoId, canManage }: CallsToActionCardProps) {
  const settings = useQuery(viewerSettingsQueryOptions(orgId, videoId));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Calls to action</CardTitle>
        <CardDescription>Buttons the player shows over the video or on its end screen.</CardDescription>
      </CardHeader>
      <CardContent>
        {settings.isPending ? <Skeleton className="h-16 w-full" /> : null}
        {settings.isError ? (
          <ErrorState
            title="Could not load the calls to action"
            error={settings.error}
            onRetry={() => {
              void settings.refetch();
            }}
          />
        ) : null}
        {settings.data ? <CallsToActionList videoId={videoId} settings={settings.data} canManage={canManage} /> : null}
      </CardContent>
    </Card>
  );
}
