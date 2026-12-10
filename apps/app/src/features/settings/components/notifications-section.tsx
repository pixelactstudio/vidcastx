import { useQuery } from "@tanstack/react-query";

import { Field, FieldContent, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Switch } from "@vidcastx/ui/components/switch";

import type { NotificationPreferences } from "#app/features/settings/api/notification-preferences";
import { ErrorState } from "#app/components/error-state";
import {
  notificationPreferencesQueryOptions,
  useUpdateNotificationPreferences,
} from "#app/features/settings/api/notification-preferences";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";

const EMAILS: { key: keyof NotificationPreferences; label: string; description: string }[] = [
  {
    key: "videoFailed",
    label: "A video I uploaded failed",
    description: "With the reason, and a link to retry it.",
  },
  { key: "videoReady", label: "A video I uploaded is ready", description: "Once it has finished processing." },
  {
    key: "recordingReady",
    label: "The recording of my live stream is ready",
    description: "Or that it could not be saved.",
  },
  {
    key: "memberJoined",
    label: "Someone joined my organization",
    description: "Only for organizations you own or administer.",
  },
];

/** The product emails the signed-in person gets (CFGO-11). Each switch saves at once. */
export function NotificationsSection({ userId, email }: { userId: string; email: string }) {
  const preferences = useQuery(notificationPreferencesQueryOptions(userId));
  const update = useUpdateNotificationPreferences(userId);

  return (
    <div id="notifications">
      <SettingsSection
        title="Email notifications"
        description="Emails about your videos, live recordings and organizations."
        footer={<SectionHint>They go to {email}, in every organization you belong to.</SectionHint>}
      >
        {preferences.isPending ? <Skeleton className="h-32 w-full" /> : null}
        {preferences.isError ? (
          <ErrorState
            title="Could not load your notification settings"
            error={preferences.error}
            onRetry={() => {
              void preferences.refetch();
            }}
          />
        ) : null}
        {preferences.data
          ? EMAILS.map(({ key, label, description }) => (
              <Field key={key} orientation="horizontal">
                <Switch
                  id={`notify-${key}`}
                  checked={preferences.data[key]}
                  disabled={update.isPending}
                  onCheckedChange={(checked) => {
                    update.mutate({ [key]: checked });
                  }}
                />
                <FieldContent>
                  <FieldLabel htmlFor={`notify-${key}`}>{label}</FieldLabel>
                  <FieldDescription>{description}</FieldDescription>
                </FieldContent>
              </Field>
            ))
          : null}
      </SettingsSection>
    </div>
  );
}
