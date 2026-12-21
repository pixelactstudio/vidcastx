import { useState } from "react";
import { Languages } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@vidcastx/ui/components/dialog";
import { cn } from "@vidcastx/ui/lib/utils";

import type { CaptionTrack } from "#app/features/videos/types";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { useTranslateCaptions } from "#app/features/videos/api/video-mutations";
import { languageName } from "#app/features/videos/utils/ai-status";
import { CaptionTranslateSchema, parseLanguageList } from "#app/features/videos/validator/caption-schema";
import { errorMessage } from "#app/lib/api-error";

/** One press away; any other language is typed. */
const SUGGESTED = ["es", "fr", "de", "pt", "ja", "hi"] as const;

function TranslateCaptionsForm({
  videoId,
  tracks,
  onDone,
}: {
  videoId: string;
  tracks: CaptionTrack[];
  onDone: () => void;
}) {
  const translate = useTranslateCaptions(videoId);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const uploaded = tracks.filter((track) => track.source === "uploaded").map((track) => track.language);

  const form = useAppForm({
    defaultValues: { languages: "" },
    validators: { onSubmit: CaptionTranslateSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      try {
        await translate.mutateAsync(parseLanguageList(value.languages));
        onDone();
      } catch (error) {
        // useTranslateCaptions already logged and toasted; keep the message next to the form too.
        setSubmitError(errorMessage(error, "Could not start the translation"));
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
      <form.AppField name="languages">
        {(field) => {
          const chosen = parseLanguageList(field.state.value);
          return (
            <>
              <field.TextField
                label="Translate into"
                placeholder="es, fr"
                description="Language codes, separated by commas. Every cue keeps its timing; uploaded tracks are never replaced."
              />
              <div className="flex flex-wrap gap-2" role="group" aria-label="Common languages">
                {SUGGESTED.map((language) => {
                  const on = chosen.includes(language);
                  return (
                    <button
                      key={language}
                      type="button"
                      aria-pressed={on}
                      className={cn(
                        "focus-visible:ring-ring/40 rounded-full border px-2.5 py-0.5 text-xs font-medium outline-none focus-visible:ring-4",
                        on
                          ? "border-primary bg-brand-subtle text-brand-secondary"
                          : "text-secondary-foreground hover:bg-secondary",
                      )}
                      onClick={() => {
                        const next = on ? chosen.filter((other) => other !== language) : [...chosen, language];
                        field.handleChange(next.join(", "));
                      }}
                    >
                      {languageName(language)} · {language}
                    </button>
                  );
                })}
              </div>
              {chosen.some((language) => uploaded.includes(language)) ? (
                <p className="bg-secondary text-muted-foreground rounded-lg border p-3 text-sm">
                  {chosen
                    .filter((language) => uploaded.includes(language))
                    .map((language) => languageName(language))
                    .join(" and ")}{" "}
                  already has an uploaded track, which stays as it is.
                </p>
              ) : null}
            </>
          );
        }}
      </form.AppField>
      <FormError message={submitError} />
      <DialogFooter>
        <DialogCancel />
        <form.AppForm>
          <form.Subscribe selector={(state) => parseLanguageList(state.values.languages).length}>
            {(count) => (
              <form.SubmitButton pendingLabel="Queuing...">
                <Languages />
                {count > 1 ? `Translate ${String(count)} languages` : "Translate"}
              </form.SubmitButton>
            )}
          </form.Subscribe>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}

interface TranslateCaptionsDialogProps {
  videoId: string;
  tracks: CaptionTrack[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Ask the AI to translate the captions into one or more languages. */
export function TranslateCaptionsDialog({ videoId, tracks, open, onOpenChange }: TranslateCaptionsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogIconHeader icon={Languages}>
          <DialogTitle>Translate captions</DialogTitle>
          <DialogDescription>
            From the video&apos;s transcript. Runs on your AI provider and counts toward this month&apos;s limit.
          </DialogDescription>
        </DialogIconHeader>
        <TranslateCaptionsForm
          videoId={videoId}
          tracks={tracks}
          onDone={() => {
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
