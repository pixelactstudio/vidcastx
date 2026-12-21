import { useState } from "react";

import { Button } from "@vidcastx/ui/components/button";

import type { VideoInsights } from "#app/features/videos/types";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { useSaveSummary } from "#app/features/videos/api/video-editing";
import { SummarySchema } from "#app/features/videos/validator/summary-schema";
import { errorMessage } from "#app/lib/api-error";

interface SummaryEditorProps {
  videoId: string;
  summary: VideoInsights["summary"];
  onDone: () => void;
}

/** Rewrites the summary: its one-liner, its text and its key points, one per line. */
export function SummaryEditor({ videoId, summary, onDone }: SummaryEditorProps) {
  const save = useSaveSummary(videoId);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useAppForm({
    defaultValues: {
      short: summary?.short ?? "",
      text: summary?.text ?? "",
      keyPoints: summary?.keyPoints.join("\n") ?? "",
    },
    validators: { onSubmit: SummarySchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      try {
        await save.mutateAsync({
          short: value.short.trim(),
          text: value.text.trim(),
          keyPoints: value.keyPoints
            .split("\n")
            .map((point) => point.trim())
            .filter(Boolean),
        });
        onDone();
      } catch (error) {
        // useSaveSummary already logged and toasted; keep the message next to the form too.
        setSubmitError(errorMessage(error, "Could not save the summary"));
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-4 p-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.AppField name="short">{(field) => <field.TextField label="In one sentence" />}</form.AppField>
      <form.AppField name="text">{(field) => <field.TextField label="Summary" multiline />}</form.AppField>
      <form.AppField name="keyPoints">
        {(field) => <field.TextField label="Key points" multiline description="One per line." />}
      </form.AppField>
      <FormError message={submitError} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <form.AppForm>
          <form.SubmitButton size="sm" pendingLabel="Saving...">
            Save summary
          </form.SubmitButton>
        </form.AppForm>
      </div>
    </form>
  );
}
