import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";

import { Alert, AlertDescription, AlertTitle } from "@vidcastx/ui/components/alert";
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Progress } from "@vidcastx/ui/components/progress";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Switch } from "@vidcastx/ui/components/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { Textarea } from "@vidcastx/ui/components/textarea";

import type { AiSettings, AiSettingsPatch, AiUsage } from "#app/features/settings/utils/ai-settings";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { PageHeader } from "#app/components/page-header";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import {
  aiSettingsQueryOptions,
  aiUsageQueryOptions,
  useUpdateAiSettings,
} from "#app/features/settings/api/ai-settings";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import {
  extractionPatch,
  extractionValues,
  formatCount,
  formatMinutes,
  formatUsd,
  limitsPatch,
  limitsValues,
  outputsPatch,
  outputsValues,
  percentOf,
  usageStageName,
} from "#app/features/settings/utils/ai-settings";
import {
  AiExtractionSchema,
  AiLimitsSchema,
  AiOutputsSchema,
} from "#app/features/settings/validator/ai-settings-schema";

interface SectionProps {
  settings: AiSettings;
  canEdit: boolean;
}

/** Saves one section's values and resets its form to what the API stored. */
function useSave() {
  const update = useUpdateAiSettings();
  return async (patch: AiSettingsPatch, reset: () => void) => {
    try {
      await update.mutateAsync(patch);
      reset();
    } catch (error) {
      // The mutation already logged it and showed a toast.
      console.error("AI settings save failed", error);
    }
  };
}

/** The footer of an editable section: a hint and the save button, or why it is read-only. */
function Footer({ canEdit, hint, children }: { canEdit: boolean; hint: string; children: ReactNode }) {
  return (
    <>
      <SectionHint>{canEdit ? hint : "Only owners and admins can change these."}</SectionHint>
      {canEdit ? children : null}
    </>
  );
}

function LimitMeter({
  label,
  used,
  limit,
  value,
}: {
  label: string;
  used: string;
  limit: string | null;
  value: number | null;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground tabular-nums">
          {used}
          {limit === null ? " · no limit" : ` of ${limit}`}
        </span>
      </div>
      {value === null ? null : <Progress value={value} aria-label={`${label} used`} />}
    </div>
  );
}

function UsageTable({ usage }: { usage: AiUsage }) {
  if (usage.byStage.length === 0) {
    return <p className="text-muted-foreground text-xs">No AI runs this month.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Stage</TableHead>
          <TableHead className="text-right">Runs</TableHead>
          <TableHead className="text-right">Audio</TableHead>
          <TableHead className="text-right">Tokens</TableHead>
          <TableHead className="text-right">Estimated cost</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {usage.byStage.map((row) => (
          <TableRow key={row.stage}>
            <TableCell>{usageStageName(row.stage)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatCount(row.runs)}</TableCell>
            <TableCell className="text-right tabular-nums">
              {row.audioSeconds > 0 ? formatMinutes(row.audioSeconds) : "–"}
            </TableCell>
            <TableCell className="text-right tabular-nums">{formatCount(row.inputTokens + row.outputTokens)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatUsd(row.estimatedCostUsd)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function monthLabel(month: string): string {
  const [year, number] = month.split("-");
  const date = new Date(Date.UTC(Number(year), Number(number) - 1, 1));
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

function UsageSection() {
  const { id: orgId } = useActiveOrg();
  const usage = useQuery(aiUsageQueryOptions(orgId));

  return (
    <SettingsSection
      title={usage.data ? `Usage in ${monthLabel(usage.data.month)}` : "Usage this month"}
      description="What AI processing spent this calendar month (UTC). Costs are estimates from the unit prices set on this server."
    >
      {usage.isPending ? <Skeleton className="h-24 w-full" /> : null}
      {usage.isError ? (
        <ErrorState
          title="Could not load the AI usage"
          error={usage.error}
          onRetry={() => {
            void usage.refetch();
          }}
        />
      ) : null}
      {usage.data ? <UsageBody usage={usage.data} /> : null}
    </SettingsSection>
  );
}

function UsageBody({ usage }: { usage: AiUsage }) {
  const { limits } = usage;
  const unpriced = !usage.priced.stt && !usage.priced.llm && !usage.priced.embeddings;
  return (
    <div className="flex flex-col gap-4">
      {usage.limitReached ? (
        <Alert variant="destructive">
          <AlertTitle>Monthly AI limit reached</AlertTitle>
          <AlertDescription>
            New AI runs are refused until {new Date(usage.periodEnd).toLocaleDateString("en-US", { timeZone: "UTC" })}.
            Raise the limit below to resume sooner.
          </AlertDescription>
        </Alert>
      ) : null}
      <LimitMeter
        label="Audio transcribed"
        used={formatMinutes(usage.audioSeconds)}
        limit={limits.monthlyMinutes === null ? null : `${formatCount(limits.monthlyMinutes)} min`}
        value={percentOf(usage.audioSeconds / 60, limits.monthlyMinutes)}
      />
      <LimitMeter
        label="Estimated cost"
        used={formatUsd(usage.estimatedCostUsd)}
        limit={limits.monthlyCostUsd === null ? null : formatUsd(limits.monthlyCostUsd)}
        value={percentOf(usage.estimatedCostUsd, limits.monthlyCostUsd)}
      />
      <p className="text-muted-foreground text-xs">
        {formatCount(usage.runs)} stage runs, {formatCount(usage.inputTokens)} tokens read and{" "}
        {formatCount(usage.outputTokens)} written.
        {unpriced ? " No unit prices are set on this server, so every cost shows as $0." : null}
      </p>
      <UsageTable usage={usage} />
    </div>
  );
}

function LimitsSection({ settings, canEdit }: SectionProps) {
  const save = useSave();
  const form = useAppForm({
    defaultValues: limitsValues(settings),
    validators: { onSubmit: AiLimitsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(limitsPatch(value), () => {
        formApi.reset(value);
      });
    },
  });
  const server = settings.serverLimits;

  return (
    <SettingsSection
      title="Monthly limits"
      description="Once a calendar month (UTC) reaches a limit, new AI runs are refused until the next month. Runs already going finish."
      onSubmit={() => {
        void form.handleSubmit();
      }}
      footer={
        <Footer canEdit={canEdit} hint="Leave a field empty for no limit of your own.">
          <form.AppForm>
            <form.Subscribe selector={(state) => state.isDirty}>
              {(isDirty) => (
                <form.SubmitButton disabled={!isDirty} pendingLabel="Saving...">
                  Save
                </form.SubmitButton>
              )}
            </form.Subscribe>
          </form.AppForm>
        </Footer>
      }
    >
      <fieldset disabled={!canEdit} className="flex flex-col gap-4">
        <form.AppField name="monthlyMinutesLimit">
          {(field) => (
            <field.TextField
              label="Audio minutes per month"
              placeholder="No limit"
              description={
                server.monthlyMinutes === null
                  ? "Minutes of audio sent to speech-to-text."
                  : `Minutes of audio sent to speech-to-text. This server allows at most ${formatCount(server.monthlyMinutes)}.`
              }
            />
          )}
        </form.AppField>
        <form.AppField name="monthlyCostLimitUsd">
          {(field) => (
            <field.TextField
              label="Estimated cost per month (US dollars)"
              placeholder="No limit"
              description={
                server.monthlyCostUsd === null
                  ? "From the unit prices set on this server."
                  : `From the unit prices set on this server. This server allows at most ${formatUsd(server.monthlyCostUsd)}.`
              }
            />
          )}
        </form.AppField>
      </fieldset>
    </SettingsSection>
  );
}

function OutputsSection({ settings, canEdit }: SectionProps) {
  const save = useSave();
  const form = useAppForm({
    defaultValues: outputsValues(settings),
    validators: { onSubmit: AiOutputsSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(outputsPatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      title="Tags and instructions"
      description="Keywords for every video, and how chapters, summaries and tags should be written."
      onSubmit={() => {
        void form.handleSubmit();
      }}
      footer={
        <Footer canEdit={canEdit} hint="Applies to the next AI run of each video.">
          <form.AppForm>
            <form.Subscribe selector={(state) => state.isDirty}>
              {(isDirty) => (
                <form.SubmitButton disabled={!isDirty} pendingLabel="Saving...">
                  Save
                </form.SubmitButton>
              )}
            </form.Subscribe>
          </form.AppForm>
        </Footer>
      }
    >
      <fieldset disabled={!canEdit} className="flex flex-col gap-4">
        <form.Field name="tagsEnabled">
          {(field) => (
            <Field orientation="horizontal">
              <Switch
                id="ai-tags"
                checked={field.state.value}
                disabled={!canEdit || !settings.available.tags}
                onCheckedChange={field.handleChange}
              />
              <FieldContent>
                <FieldLabel htmlFor="ai-tags">AI tags</FieldLabel>
                <FieldDescription>
                  {settings.available.tags
                    ? "Up to 10 keywords per video, chosen from its transcript. One more LLM call per run."
                    : "Needs an LLM configured on this server."}
                </FieldDescription>
              </FieldContent>
            </Field>
          )}
        </form.Field>
        <form.AppField name="instructions">
          {(field) => (
            <field.TextField
              label="Instructions"
              multiline
              placeholder="Write for engineers. Call the product Acme Cloud."
              description="Added to the prompts for chapters, summaries and tags. The video's own content can never override the built-in rules."
            />
          )}
        </form.AppField>
      </fieldset>
    </SettingsSection>
  );
}

const SCHEMA_EXAMPLE = `{
  "type": "object",
  "properties": {
    "speakers": { "type": "array", "items": { "type": "string" } },
    "sentiment": { "type": "string", "enum": ["positive", "neutral", "negative"] }
  }
}`;

function ExtractionSection({ settings, canEdit }: SectionProps) {
  const save = useSave();
  const form = useAppForm({
    defaultValues: extractionValues(settings),
    validators: { onSubmit: AiExtractionSchema },
    onSubmit: async ({ value, formApi }) => {
      await save(extractionPatch(value), () => {
        formApi.reset(value);
      });
    },
  });

  return (
    <SettingsSection
      title="Structured extraction"
      description="Ask the same question of every video and get the answer as JSON in the shape you define, on the video page, in the API and through MCP."
      onSubmit={() => {
        void form.handleSubmit();
      }}
      footer={
        <Footer
          canEdit={canEdit}
          hint={
            settings.available.extraction
              ? "Leave the prompt empty to turn extraction off."
              : "Needs an LLM configured on this server."
          }
        >
          <form.AppForm>
            <form.Subscribe selector={(state) => state.isDirty}>
              {(isDirty) => (
                <form.SubmitButton disabled={!isDirty} pendingLabel="Saving...">
                  Save
                </form.SubmitButton>
              )}
            </form.Subscribe>
          </form.AppForm>
        </Footer>
      }
    >
      <fieldset disabled={!canEdit} className="flex flex-col gap-4">
        <form.AppField name="extractionPrompt">
          {(field) => (
            <field.TextField
              label="What to extract"
              multiline
              placeholder="List the people who speak and the overall sentiment."
            />
          )}
        </form.AppField>
        <form.Field name="extractionSchema">
          {(field) => {
            const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
            return (
              <Field data-invalid={invalid}>
                <FieldLabel htmlFor="extraction-schema">Result schema (JSON Schema)</FieldLabel>
                <Textarea
                  id="extraction-schema"
                  className="min-h-40 font-mono text-xs"
                  placeholder={SCHEMA_EXAMPLE}
                  value={field.state.value}
                  aria-invalid={invalid}
                  onBlur={field.handleBlur}
                  onChange={(event) => {
                    field.handleChange(event.target.value);
                  }}
                />
                <FieldDescription>
                  Objects, arrays, strings (with an optional enum), numbers, integers and booleans. Every property is
                  always present. Empty: one free-text <code>answer</code>.
                </FieldDescription>
                {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
              </Field>
            );
          }}
        </form.Field>
      </fieldset>
    </SettingsSection>
  );
}

/** The organization's AI: what it spent this month, its limits, tags, instructions and extraction. */
export function AiSettingsPage() {
  const { id: orgId } = useActiveOrg();
  const canEdit = useCanManage();
  const settings = useQuery(aiSettingsQueryOptions(orgId));
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        title="AI"
        description="Usage, monthly limits and what the AI pipeline makes for this organization's videos. Turn stages on or off under Defaults."
      />
      <UsageSection />
      {settings.isPending ? <Skeleton className="h-48 w-full" /> : null}
      {settings.isError ? (
        <ErrorState
          title="Could not load the AI settings"
          error={settings.error}
          onRetry={() => {
            void settings.refetch();
          }}
        />
      ) : null}
      {settings.data ? (
        <div className="flex flex-col gap-6">
          <LimitsSection settings={settings.data} canEdit={canEdit} />
          <OutputsSection settings={settings.data} canEdit={canEdit} />
          <ExtractionSection settings={settings.data} canEdit={canEdit} />
        </div>
      ) : null}
    </div>
  );
}
