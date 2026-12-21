import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MousePointerClick, Pencil, Plus, Trash2 } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@vidcastx/ui/components/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { VideoCallToAction } from "#app/features/videos/types";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { useUpdateViewerSettings } from "#app/features/videos/api/video-mutations";
import { viewerSettingsQueryOptions } from "#app/features/videos/api/video-queries";
import {
  callToActionInput,
  callToActionValues,
  EMPTY_CALL_TO_ACTION,
  newCallToAction,
} from "#app/features/videos/utils/viewer-settings";
import { CallToActionSchema } from "#app/features/videos/validator/viewer-settings-schema";
import { formatDuration } from "#app/lib/format";

/** The API keeps at most this many per video. */
const MAX_CALLS_TO_ACTION = 10;

function when(cta: VideoCallToAction): string {
  if (cta.placement === "end") return "End screen";
  const start = formatDuration(cta.startSeconds ?? 0);
  return cta.endSeconds === null
    ? `Over the video · from ${start}`
    : `Over the video · ${start} – ${formatDuration(cta.endSeconds)}`;
}

interface CallToActionFormProps {
  videoId: string;
  existing: VideoCallToAction[];
  /** The one being changed; none when adding. */
  editing: VideoCallToAction | null;
  onDone: () => void;
}

function CallToActionForm({ videoId, existing, editing, onDone }: CallToActionFormProps) {
  const update = useUpdateViewerSettings(videoId, editing ? "Call to action saved" : "Call to action added");
  const hasEnd = existing.some((cta) => cta.placement === "end" && cta.id !== editing?.id);
  const form = useAppForm({
    defaultValues: editing ? callToActionValues(editing) : EMPTY_CALL_TO_ACTION,
    validators: { onSubmit: CallToActionSchema },
    onSubmit: async ({ value }) => {
      const next = newCallToAction(value);
      const kept = existing.map((cta) =>
        cta.id === editing?.id ? { ...next, id: cta.id } : callToActionInput(cta),
      );
      try {
        await update.mutateAsync({ callsToAction: editing ? kept : [...kept, next] });
        onDone();
      } catch (error) {
        // The mutation already logged it and showed a toast; keep the form open to fix it.
        console.error("saving a call to action failed", error);
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-4"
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
      <DialogFooter>
        <DialogCancel />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Saving...">{editing ? "Save" : "Add"}</form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}

function CallToActionRow({
  cta,
  canManage,
  removing,
  onEdit,
  onRemove,
}: {
  cta: VideoCallToAction;
  canManage: boolean;
  removing: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <li className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
      <span
        aria-hidden
        className="bg-code text-code-foreground hidden h-8 w-36 shrink-0 items-center justify-between gap-2 rounded-md pr-1 pl-2.5 text-xs sm:flex"
      >
        <span className="truncate">{cta.text}</span>
        <span className="bg-primary-solid max-w-20 shrink-0 truncate rounded-sm px-2 py-0.5 font-semibold text-white">
          {cta.buttonLabel}
        </span>
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">
          {cta.text ? `${cta.text} → ` : ""}
          <span>{cta.buttonLabel}</span>
        </span>
        <span className="text-muted-foreground truncate text-xs">
          {when(cta)} · {cta.url.replace(/^https?:\/\//, "")}
        </span>
      </div>
      {canManage ? (
        <div className="flex shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-quaternary"
            aria-label={`Edit ${cta.buttonLabel}`}
            onClick={onEdit}
          >
            <Pencil />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-quaternary"
            aria-label={`Remove ${cta.buttonLabel}`}
            disabled={removing}
            onClick={onRemove}
          >
            <Trash2 />
          </Button>
        </div>
      ) : null}
    </li>
  );
}

interface CallsToActionCardProps {
  orgId: string;
  videoId: string;
  canManage: boolean;
}

/** Buttons the player shows over the video or on its end screen, linking to a page of yours. */
export function CallsToActionCard({ orgId, videoId, canManage }: CallsToActionCardProps) {
  const settings = useQuery(viewerSettingsQueryOptions(orgId, videoId));
  const remove = useUpdateViewerSettings(videoId, "Call to action removed");
  // Which form is open: a new one, or one of the list.
  const [form, setForm] = useState<VideoCallToAction | "new" | null>(null);
  const ctas = settings.data?.callsToAction ?? [];
  const editing = form === "new" ? null : form;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Calls to action</CardTitle>
        <CardDescription>Buttons the player shows over the video or on its end screen.</CardDescription>
        {canManage && settings.data && ctas.length < MAX_CALLS_TO_ACTION ? (
          <CardAction>
            <Button
              variant="outline"
              aria-label="Add call to action"
              onClick={() => {
                setForm("new");
              }}
            >
              <Plus />
              Add
            </Button>
          </CardAction>
        ) : null}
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
        {settings.data && ctas.length === 0 ? (
          <p className="text-muted-foreground text-sm">No calls to action yet.</p>
        ) : null}
        {ctas.length > 0 ? (
          <ul aria-label="Calls to action" className="divide-y">
            {ctas.map((cta) => (
              <CallToActionRow
                key={cta.id}
                cta={cta}
                canManage={canManage}
                removing={remove.isPending}
                onEdit={() => {
                  setForm(cta);
                }}
                onRemove={() => {
                  remove.mutate({
                    callsToAction: ctas.filter((other) => other.id !== cta.id).map((other) => callToActionInput(other)),
                  });
                }}
              />
            ))}
          </ul>
        ) : null}
      </CardContent>
      <Dialog
        open={form !== null}
        onOpenChange={(open) => {
          if (!open) setForm(null);
        }}
      >
        <DialogContent>
          <DialogIconHeader icon={MousePointerClick}>
            <DialogTitle>{editing ? "Edit call to action" : "Add a call to action"}</DialogTitle>
            <DialogDescription>A message and a button that opens a page of yours.</DialogDescription>
          </DialogIconHeader>
          <CallToActionForm
            key={editing?.id ?? "new"}
            videoId={videoId}
            existing={ctas}
            editing={editing}
            onDone={() => {
              setForm(null);
            }}
          />
        </DialogContent>
      </Dialog>
    </Card>
  );
}
