import { useQuery } from "@tanstack/react-query";

import { SettingsSection } from "#app/components/settings-section";
import {
  notificationPreferencesQueryOptions,
  useUpdateNotificationPreferences,
} from "#app/features/settings/api/notification-preferences";
import { LoadError } from "#app/features/settings/components/shared/load-error";
import { RowsSkeleton } from "#app/features/settings/components/shared/rows-skeleton";
import { SwitchRow } from "#app/features/settings/components/shared/switch-row";

const EMAILS = [
  {
    key: "videoFailed",
    label: "A video I uploaded failed",
    description: "With the reason, and a link to try it again.",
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
  { key: "reviewRequests", label: "Someone asks me to review a video", description: "With a link to the video." },
  { key: "weeklySummary", label: "Weekly summary of views", description: "What was watched in the past week." },
];

/** The product emails the signed-in person gets (CFGO-11). Each switch saves at once. */
export function NotificationsSection({ userId, email }: { userId: string; email: string }) {
  const preferences = useQuery(notificationPreferencesQueryOptions(userId));
  const update = useUpdateNotificationPreferences(userId);
  // Only the emails this server's API offers get a switch.
  const values: Partial<Record<string, boolean>> | undefined = preferences.data;

  return (
    <SettingsSection
      id="notifications"
      title="Email notifications"
      description={`They go to ${email}, for every organization you belong to. A switch counts at once.`}
    >
      {preferences.isPending ? <RowsSkeleton rows={4} /> : null}
      {preferences.isLoadingError ? (
        <LoadError
          title="Your notifications could not be loaded"
          note="Emails go out as before."
          error={preferences.error}
          onRetry={() => {
            void preferences.refetch();
          }}
        />
      ) : null}
      {values
        ? EMAILS.filter(({ key }) => values[key] !== undefined).map(({ key, label, description }) => (
            <SwitchRow
              key={key}
              title={label}
              description={description}
              checked={values[key] === true}
              disabled={update.isPending}
              onChange={(checked) => {
                update.mutate({ [key]: checked });
              }}
            />
          ))
        : null}
    </SettingsSection>
  );
}
