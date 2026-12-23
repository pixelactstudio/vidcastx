import { useQuery } from "@tanstack/react-query";
import { Monitor01, Phone01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";

import { IconTile } from "#app/components/icon-tile";
import { ListRow } from "#app/components/list-row";
import { SettingsSection } from "#app/components/settings-section";
import { useRevokeOtherSessions, useRevokeSession } from "#app/features/settings/api/account-mutations";
import { sessionsQueryOptions } from "#app/features/settings/api/account-queries";
import { LoadError } from "#app/features/settings/components/shared/load-error";
import { RowsSkeleton } from "#app/features/settings/components/shared/rows-skeleton";
import { describeUserAgent } from "#app/features/settings/utils/user-agent";
import { formatDate } from "#app/lib/format";

const COUNTRY_NAMES = new Intl.DisplayNames(["en"], { type: "region" });
const PHONE = /iPhone|Android/;

/** Every device signed in as this user, the current one first, each with a way to sign it out. */
export function DevicesSection({ userId, currentSessionId }: { userId: string; currentSessionId: string }) {
  const sessions = useQuery(sessionsQueryOptions(userId));
  const revoke = useRevokeSession(userId);
  const revokeOthers = useRevokeOtherSessions(userId);
  const list = (sessions.data ?? []).toSorted(
    (a, b) => Number(b.id === currentSessionId) - Number(a.id === currentSessionId),
  );
  const others = list.some((session) => session.id !== currentSessionId);

  return (
    <SettingsSection title="Signed-in devices" description="Sign out any you do not recognize.">
      {sessions.isPending ? <RowsSkeleton rows={2} /> : null}
      {sessions.isLoadingError ? (
        <LoadError
          title="The devices could not be loaded"
          error={sessions.error}
          onRetry={() => {
            void sessions.refetch();
          }}
        />
      ) : null}
      {list.length > 0 ? (
        <ul aria-label="Signed-in devices" className="flex flex-col">
          {list.map((session) => {
            const current = session.id === currentSessionId;
            const device = describeUserAgent(session.userAgent);
            const details = [
              session.country ? COUNTRY_NAMES.of(session.country) : null,
              session.ipAddress,
              `Signed in ${formatDate(session.createdAt)}`,
            ];
            return (
              <ListRow
                key={session.id}
                wrap
                lead={<IconTile small icon={PHONE.test(session.userAgent ?? "") ? Phone01 : Monitor01} />}
                title={device}
                badges={current ? <Badge variant="secondary">This device</Badge> : null}
                description={details.filter(Boolean).join(" · ")}
                end={
                  current ? null : (
                    <Button
                      variant="outline"
                      size="xs"
                      aria-label={`Sign out ${device}`}
                      disabled={revoke.isPending}
                      onClick={() => {
                        revoke.mutate(session.token);
                      }}
                    >
                      Sign out
                    </Button>
                  )
                }
              />
            );
          })}
        </ul>
      ) : null}
      {sessions.data ? (
        <Button
          variant="outline"
          className="self-start"
          disabled={!others || revokeOthers.isPending}
          onClick={() => {
            revokeOthers.mutate();
          }}
        >
          Sign out other devices
        </Button>
      ) : null}
    </SettingsSection>
  );
}
