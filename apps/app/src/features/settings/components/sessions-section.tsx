import { useQuery } from "@tanstack/react-query";
import { Laptop, LogOut, Smartphone } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { ErrorState } from "#app/components/error-state";
import { useRevokeOtherSessions, useRevokeSession } from "#app/features/settings/api/account-mutations";
import { sessionsQueryOptions } from "#app/features/settings/api/account-queries";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { describeUserAgent } from "#app/features/settings/utils/user-agent";
import { formatDate } from "#app/lib/format";

const COUNTRY_NAMES = new Intl.DisplayNames(["en"], { type: "region" });
const PHONE = /iPhone|Android/;

/** Every device signed in as this user, the current one first, each with a way to sign it out. */
export function SessionsSection({ userId, currentSessionId }: { userId: string; currentSessionId: string }) {
  const sessions = useQuery(sessionsQueryOptions(userId));
  const revoke = useRevokeSession(userId);
  const revokeOthers = useRevokeOtherSessions(userId);
  const list = (sessions.data ?? []).toSorted(
    (a, b) => Number(b.id === currentSessionId) - Number(a.id === currentSessionId),
  );
  const others = list.filter((session) => session.id !== currentSessionId).length;

  return (
    <SettingsSection
      title="Sessions"
      description="The devices signed in to your account. Sign out any you do not recognise."
      footer={
        <>
          <SectionHint>
            {others === 0
              ? "No other device is signed in."
              : `${String(others)} other ${others === 1 ? "device" : "devices"} signed in.`}
          </SectionHint>
          <Button
            variant="outline"
            size="sm"
            disabled={others === 0 || revokeOthers.isPending}
            onClick={() => {
              revokeOthers.mutate();
            }}
          >
            <LogOut />
            Sign out other devices
          </Button>
        </>
      }
    >
      {sessions.isPending ? <Skeleton className="h-24 w-full" /> : null}
      {sessions.isError ? (
        <ErrorState
          title="Could not load the sessions"
          error={sessions.error}
          onRetry={() => {
            void sessions.refetch();
          }}
        />
      ) : null}
      {list.length > 0 ? (
        <ul aria-label="Sessions" className="flex flex-col divide-y rounded-lg border">
          {list.map((session) => {
            const current = session.id === currentSessionId;
            const Device = PHONE.test(session.userAgent ?? "") ? Smartphone : Laptop;
            const details = [
              session.country ? COUNTRY_NAMES.of(session.country) : null,
              session.ipAddress,
              current ? "active now" : `signed in ${formatDate(session.createdAt)}`,
            ];
            return (
              <li key={session.id} className="flex items-center gap-3 px-3 py-2.5">
                <Device aria-hidden className="text-muted-foreground size-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {describeUserAgent(session.userAgent)}
                    {current ? <Badge variant="secondary">This device</Badge> : null}
                  </p>
                  <p className="text-muted-foreground truncate text-xs">
                    {details.filter(Boolean).join(" · ")}
                  </p>
                </div>
                {current ? null : (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={revoke.isPending}
                    onClick={() => {
                      revoke.mutate(session.token);
                    }}
                  >
                    Sign out
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </SettingsSection>
  );
}
