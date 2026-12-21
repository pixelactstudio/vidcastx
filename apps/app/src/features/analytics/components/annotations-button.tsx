import { useState } from "react";
import { MessageSquarePlus, Trash2 } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Field, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";

import type { AnalyticsReport } from "#app/features/analytics/api/analytics";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { useAddAnnotation, useDeleteAnnotation } from "#app/features/analytics/api/annotation-mutations";
import { dayKey, formatDay } from "#app/features/analytics/utils/analytics-format";
import { AnnotationSchema } from "#app/features/analytics/validator/annotation-schema";

interface AnnotationsButtonProps {
  annotations: AnalyticsReport["annotations"];
  /** The video the notes are about; without it they show on every chart. */
  videoId?: string;
  /** Today by the report's calendar, `YYYY-MM-DD`: the day most notes are about. */
  today: string;
}

/** Writes down what happened on a day, so a bump in the chart explains itself later. */
export function AnnotationsButton({ annotations, videoId, today }: AnnotationsButtonProps) {
  const [open, setOpen] = useState(false);
  const add = useAddAnnotation();
  const remove = useDeleteAnnotation();
  // Organization-wide notes show here too, but are taken out where they were made.
  const own = annotations.filter((note) => note.videoId === (videoId ?? null));

  const form = useAppForm({
    defaultValues: { day: today, label: "" },
    validators: { onSubmit: AnnotationSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await add.mutateAsync({ day: value.day, label: value.label.trim(), ...(videoId ? { videoId } : {}) });
        formApi.reset();
        setOpen(false);
      } catch (error) {
        // The mutation already logged it and showed a toast; keep the form open to fix it.
        console.error("annotation submit failed", error);
      }
    },
  });

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setOpen(true);
        }}
      >
        <MessageSquarePlus />
        Add note
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogIconHeader icon={MessageSquarePlus}>
            <DialogTitle>Note on the chart</DialogTitle>
            <DialogDescription>
              {videoId
                ? "Say what happened on a day, such as a newsletter. It shows on this video's chart."
                : "Say what happened on a day, such as a newsletter. It shows on every chart of the organization."}
            </DialogDescription>
          </DialogIconHeader>
          <form
            className="flex flex-col gap-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <form.Field name="day">
              {(field) => {
                const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
                return (
                  <Field data-invalid={invalid}>
                    <FieldLabel htmlFor="annotation-day">Day</FieldLabel>
                    <Input
                      id="annotation-day"
                      type="date"
                      max={today}
                      aria-invalid={invalid}
                      value={field.state.value}
                      onChange={(event) => {
                        field.handleChange(event.target.value);
                      }}
                    />
                    {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
                  </Field>
                );
              }}
            </form.Field>
            <form.AppField name="label">
              {(field) => <field.TextField label="What happened" placeholder="Newsletter send" />}
            </form.AppField>
            {own.length > 0 ? (
              <ul aria-label="Notes" className="divide-y text-sm">
                {own.map((note) => (
                  <li key={note.id} className="flex items-center gap-3 py-2">
                    <span className="text-muted-foreground w-16 shrink-0">{formatDay(dayKey(note.day))}</span>
                    <span className="min-w-0 flex-1 truncate">{note.label}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="text-quaternary"
                      aria-label={`Delete ${note.label}`}
                      disabled={remove.isPending}
                      onClick={() => {
                        remove.mutate(note.id);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <DialogFooter>
              <DialogCancel />
              <form.AppForm>
                <form.SubmitButton pendingLabel="Adding...">Add note</form.SubmitButton>
              </form.AppForm>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
