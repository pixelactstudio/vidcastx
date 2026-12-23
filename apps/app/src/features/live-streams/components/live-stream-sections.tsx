import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { ChevronDown } from "@untitledui/icons";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@vidcastx/ui/components/collapsible";

import type { LiveStreamFormApi } from "#app/features/live-streams/hooks/use-live-stream-form";
import {
  CaptionFields,
  DvrField,
  ExternalFields,
  FolderField,
  LatencyField,
  ModeField,
  NameField,
  ReconnectField,
  RecordingField,
  VisibilityField,
  WebrtcField,
} from "#app/features/live-streams/components/live-stream-fields";
import {
  captionsSummary,
  deliverySummary,
  developerSummary,
  sessionsSummary,
} from "#app/features/live-streams/utils/form-summaries";

/** A group of settings that shows its values while closed, and opens by itself when something in it is wrong. */
function FormSection({
  title,
  summary,
  invalid,
  children,
}: {
  title: string;
  summary: string;
  invalid: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (invalid) setOpen(true);
  }, [invalid]);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="border-t pt-4">
      <CollapsibleTrigger className="group/section focus-visible:ring-ring flex min-h-11 w-full items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-foreground text-sm font-medium">{title}</span>
          {open ? null : <span className="text-muted-foreground truncate text-sm">{summary}</span>}
        </span>
        <ChevronDown aria-hidden className="text-icon size-4 shrink-0 group-data-panel-open/section:rotate-180" />
      </CollapsibleTrigger>
      {/* Stays mounted, so a field keeps its message while its section is closed. */}
      <CollapsibleContent keepMounted className="flex flex-col gap-5 pt-4 data-closed:hidden">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** The whole stream form, for creating and for changing: three fields and four closed sections. */
export function LiveStreamSections({
  form,
  idPrefix,
  dvrMaxMinutes,
}: {
  form: LiveStreamFormApi;
  idPrefix: string;
  dvrMaxMinutes: number;
}) {
  return (
    <>
      <NameField form={form} idPrefix={idPrefix} />
      <FolderField form={form} idPrefix={idPrefix} />
      <VisibilityField form={form} idPrefix={idPrefix} />
      <form.Subscribe
        selector={(state) => {
          const wrong = (name: keyof typeof state.values) => (state.fieldMeta[name]?.errors.length ?? 0) > 0;
          return {
            values: state.values,
            delivery: wrong("mode") || wrong("latency") || wrong("webrtcPlayback"),
            sessions: wrong("reconnectWindowSeconds") || wrong("dvrWindowMinutes") || wrong("recordingEnabled"),
            captions: wrong("liveCaptions") || wrong("liveCaptionsLanguage"),
            developer: wrong("externalId") || wrong("passthrough"),
          };
        }}
      >
        {({ values, delivery, sessions, captions, developer }) => (
          <div className="flex flex-col gap-4">
            <FormSection title="Delivery" summary={deliverySummary(values)} invalid={delivery}>
              <ModeField form={form} idPrefix={idPrefix} />
              <LatencyField form={form} idPrefix={idPrefix} />
              <WebrtcField form={form} idPrefix={idPrefix} />
            </FormSection>
            <FormSection title="Sessions" summary={sessionsSummary(values)} invalid={sessions}>
              <ReconnectField form={form} idPrefix={idPrefix} />
              <DvrField form={form} idPrefix={idPrefix} maxMinutes={dvrMaxMinutes} />
              <RecordingField form={form} idPrefix={idPrefix} />
            </FormSection>
            <FormSection title="Live captions" summary={captionsSummary(values)} invalid={captions}>
              <CaptionFields form={form} idPrefix={idPrefix} />
            </FormSection>
            <FormSection title="Developer fields" summary={developerSummary(values)} invalid={developer}>
              <ExternalFields form={form} idPrefix={idPrefix} />
            </FormSection>
          </div>
        )}
      </form.Subscribe>
    </>
  );
}
