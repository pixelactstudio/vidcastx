import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import type { Column } from "#app/components/data-table";
import type { VideoCallToAction } from "#app/features/videos/types";
import { DataTable } from "#app/components/data-table";
import { DialogCancel } from "#app/components/dialog-parts";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { ListRow } from "#app/components/list-row";
import { RadioCards } from "#app/components/radio-cards";
import { Section } from "#app/components/section";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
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

function shown(cta: VideoCallToAction): string {
  if (cta.placement === "end") return "End screen";
  const start = formatDuration(cta.startSeconds ?? 0);
  return cta.endSeconds === null ? `From ${start}` : `${start} to ${formatDuration(cta.endSeconds)}`;
}

function opens(cta: VideoCallToAction): string {
  return cta.url.replace(/^https?:\/\//, "");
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
      const kept = existing.map((cta) => (cta.id === editing?.id ? { ...next, id: cta.id } : callToActionInput(cta)));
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
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="placement">
        {(field) => (
          <RadioCards
            id="cta-placement"
            label="Where"
            className="md:grid-cols-2"
            value={field.state.value}
            onChange={field.handleChange}
            options={[
              { value: "overlay", label: "Over the video", hint: "At a time you choose." },
              {
                value: "end",
                label: "On the end screen",
                hint: hasEnd ? "This video already has one." : "When the video is over.",
                disabled: hasEnd,
              },
            ]}
          />
        )}
      </form.Field>
      <form.AppField name="text">{(field) => <field.TextField label="Message" />}</form.AppField>
      <div className="grid gap-5 md:grid-cols-2 md:gap-4">
        <form.AppField name="buttonLabel">
          {(field) => <field.TextField label="Button" placeholder="Enroll" />}
        </form.AppField>
        <form.AppField name="url">
          {(field) => <field.TextField label="Opens" placeholder="https://example.com/course" />}
        </form.AppField>
      </div>
      <form.Subscribe selector={(state) => state.values.placement}>
        {(placement) =>
          placement === "overlay" ? (
            <div className="grid gap-5 md:grid-cols-2 md:gap-4">
              <form.AppField name="start">
                {(field) => <field.TextField label="Appears at" placeholder="0:30" />}
              </form.AppField>
              <form.AppField name="end">
                {(field) => (
                  <field.TextField
                    label="Goes away at (optional)"
                    placeholder="2:00"
                    description="Empty: it stays to the end."
                  />
                )}
              </form.AppField>
            </div>
          ) : null
        }
      </form.Subscribe>
      <DialogFooter>
        <DialogCancel />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Saving…">{editing ? "Save" : "Add"}</form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}

/** Buttons the player shows over the video or on its end screen, linking to a page of yours. */
export function CallsToAction({ videoId, editable }: { videoId: string; editable: boolean }) {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage() && editable;
  const settings = useQuery(viewerSettingsQueryOptions(orgId, videoId));
  const remove = useUpdateViewerSettings(videoId, "Call to action removed");
  // Which form is open: a new one, or one of the list.
  const [form, setForm] = useState<VideoCallToAction | "new" | null>(null);
  const ctas = settings.data?.callsToAction ?? [];
  const editing = form === "new" ? null : form;

  const trash = (cta: VideoCallToAction) =>
    canManage ? (
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="pointer-coarse:size-11"
        aria-label={`Remove ${cta.buttonLabel}`}
        disabled={remove.isPending}
        onClick={() => {
          remove.mutate({
            callsToAction: ctas.filter((other) => other.id !== cta.id).map((other) => callToActionInput(other)),
          });
        }}
      >
        <Trash01 />
      </Button>
    ) : null;

  const name = (cta: VideoCallToAction) =>
    canManage ? (
      <button
        type="button"
        className="focus-visible:ring-ring max-w-full truncate rounded-xs text-left font-medium outline-none hover:underline focus-visible:ring-2"
        aria-label={`Edit ${cta.buttonLabel}`}
        onClick={() => {
          setForm(cta);
        }}
      >
        {cta.buttonLabel}
      </button>
    ) : (
      cta.buttonLabel
    );

  const columns: Column<VideoCallToAction>[] = [
    {
      key: "button",
      header: "Button",
      className: "w-full max-w-0",
      cell: (cta) => (
        <span className="flex min-w-0 flex-col">
          <span className="text-foreground truncate font-medium">{name(cta)}</span>
          {cta.text ? <span className="text-muted-foreground truncate">{cta.text}</span> : null}
        </span>
      ),
    },
    { key: "shown", header: "Shown", className: "whitespace-nowrap", cell: shown },
    { key: "opens", header: "Opens", className: "max-w-56 truncate", cell: opens },
    { key: "remove", header: <span className="sr-only">Remove</span>, className: "text-right", cell: trash },
  ];

  return (
    <Section
      title="Calls to action"
      description={<span className="max-md:hidden">Buttons the player shows over the film or on its end screen.</span>}
      actions={
        canManage && settings.data && ctas.length < MAX_CALLS_TO_ACTION ? (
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
        ) : null
      }
    >
      {settings.isLoadingError ? (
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
      {settings.isPending || ctas.length > 0 ? (
        <DataTable
          label="Calls to action"
          columns={columns}
          rows={ctas}
          rowKey={(cta) => cta.id}
          loading={settings.isPending ? 2 : undefined}
          phone={(cta) => (
            <ListRow key={cta.id} title={name(cta)} description={`${shown(cta)} · ${opens(cta)}`} end={trash(cta)} />
          )}
        />
      ) : null}
      <Dialog
        open={form !== null}
        onOpenChange={(open) => {
          if (!open) setForm(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit call to action" : "Add a call to action"}</DialogTitle>
            <DialogDescription>A button the player shows to viewers.</DialogDescription>
          </DialogHeader>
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
    </Section>
  );
}
