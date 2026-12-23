import { useQuery } from "@tanstack/react-query";
import { Clock } from "@untitledui/icons";

import { Field, FieldContent, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Switch } from "@vidcastx/ui/components/switch";

import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { retentionQueryOptions, useUpdateRetention } from "#app/features/settings/api/retention";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { VideoRetentionSchema } from "#app/features/settings/validator/data-settings-schema";
import { formatDate } from "#app/lib/format";

interface Retention {
  videoRetentionDays: number | null;
  legalHold: boolean;
  legalHoldSince: Date | string | null;
}

function RetentionForm({ orgId, retention }: { orgId: string; retention: Retention }) {
  const update = useUpdateRetention(orgId);
  const form = useAppForm({
    defaultValues: {
      videoRetentionDays: retention.videoRetentionDays === null ? "" : String(retention.videoRetentionDays),
    },
    validators: { onSubmit: VideoRetentionSchema },
    onSubmit: async ({ value, formApi }) => {
      const days = value.videoRetentionDays.trim();
      try {
        await update.mutateAsync({ videoRetentionDays: days === "" ? null : Number(days) });
        formApi.reset(value);
      } catch (error) {
        // The mutation already logged it and showed a toast.
        console.error("retention save failed", error);
      }
    },
  });

  return (
    <SettingsSection
      title="Retention"
      description="Move videos to the trash once they reach an age. The trash then deletes them after its own retention, set under Defaults."
      onSubmit={() => {
        void form.handleSubmit();
      }}
      footer={
        <>
          <span />
          <form.AppForm>
            <form.Subscribe selector={(state) => state.isDirty}>
              {(isDirty) => (
                <form.SubmitButton disabled={!isDirty} pendingLabel="Saving...">
                  Save
                </form.SubmitButton>
              )}
            </form.Subscribe>
          </form.AppForm>
        </>
      }
    >
      <form.AppField name="videoRetentionDays">
        {(field) => (
          <field.TextField
            label="Keep videos for (days)"
            placeholder="Forever"
            description="1 to 3650, counted from the upload. Empty: keep videos until someone deletes them."
          />
        )}
      </form.AppField>
      <p className="bg-secondary text-muted-foreground flex items-start gap-2 rounded-lg border p-3 text-sm">
        <Clock aria-hidden className="mt-0.5 size-4 shrink-0" />
        Checked every hour. Drafts and videos under a legal hold are never moved.
      </p>
    </SettingsSection>
  );
}

function LegalHoldSwitch({ orgId, retention, isOwner }: { orgId: string; retention: Retention; isOwner: boolean }) {
  const update = useUpdateRetention(orgId);
  // Anyone who manages may put a hold on; only an owner may lift it.
  const locked = retention.legalHold && !isOwner;
  return (
    <SettingsSection
      title="Legal hold"
      description="While on, nothing in the organization is deleted for good: not by the trash, the retention above, Delete permanently, or deleting the organization."
      footer={
        <SectionHint>
          {retention.legalHold && retention.legalHoldSince
            ? `On since ${formatDate(retention.legalHoldSince)}.${locked ? " Only an owner can lift it." : ""}`
            : "Put single videos on hold from Discovery below."}
        </SectionHint>
      }
    >
      <Field orientation="horizontal">
        <Switch
          id="legal-hold"
          checked={retention.legalHold}
          disabled={locked || update.isPending}
          onCheckedChange={(checked) => {
            update.mutate({ legalHold: checked });
          }}
        />
        <FieldContent>
          <FieldLabel htmlFor="legal-hold">Hold everything in this organization</FieldLabel>
          <FieldDescription>
            Videos can still be moved to the trash and restored, but never deleted for good.
          </FieldDescription>
        </FieldContent>
      </Field>
    </SettingsSection>
  );
}

/** The video retention policy and the organization's legal hold (MKT-18). */
export function RetentionSection({ orgId, isOwner }: { orgId: string; isOwner: boolean }) {
  const retention = useQuery(retentionQueryOptions(orgId));
  if (retention.isPending) return <Skeleton className="h-40 w-full" />;
  if (retention.isError) {
    return (
      <ErrorState
        title="Could not load the retention settings"
        error={retention.error}
        onRetry={() => {
          void retention.refetch();
        }}
      />
    );
  }
  return (
    <>
      <RetentionForm orgId={orgId} retention={retention.data} />
      <LegalHoldSwitch orgId={orgId} retention={retention.data} isOwner={isOwner} />
    </>
  );
}
