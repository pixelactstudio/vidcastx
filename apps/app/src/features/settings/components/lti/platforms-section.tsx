import { useState } from "react";
import { GraduationHat01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { LtiPlatform } from "#app/features/settings/api/lti-platforms";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { IconTile } from "#app/components/icon-tile";
import { ListRow } from "#app/components/list-row";
import { RelativeDate } from "#app/components/relative-date";
import { SettingsSection } from "#app/components/settings-section";
import { useRemoveLtiPlatform } from "#app/features/settings/api/lti-platforms";
import { formatDate } from "#app/lib/format";

function PlatformRow({ platform, onRemove }: { platform: LtiPlatform; onRemove: () => void }) {
  return (
    <ListRow
      wrap
      lead={<IconTile icon={GraduationHat01} small className="max-md:hidden" />}
      title={platform.name}
      description={
        <>
          <span className="block">{platform.issuer}</span>
          <span className="block">
            Client {platform.clientId} ·{" "}
            {platform.deploymentId ? `Deployment ${platform.deploymentId}` : "Every deployment"} · Added{" "}
            {formatDate(platform.createdAt)}
          </span>
          <span className="block">
            {platform.lastLaunchAt ? (
              <>
                Last launch <RelativeDate value={platform.lastLaunchAt} />
              </>
            ) : (
              "No launch yet"
            )}
          </span>
        </>
      }
      end={
        <Button variant="outline" size="sm" aria-label={`Remove ${platform.name}`} onClick={onRemove}>
          Remove
        </Button>
      }
    />
  );
}

const ABOUT = "Course links from these platforms open their videos.";

/** The list before the server answered. */
export function PlatformsPending() {
  return (
    <SettingsSection title="Platforms" description={ABOUT}>
      {[0, 1].map((row) => (
        <div key={row} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-72 max-w-full" />
        </div>
      ))}
    </SettingsSection>
  );
}

/** The registered platforms, each removable after a question. */
export function PlatformsSection({ orgId, platforms }: { orgId: string; platforms: readonly LtiPlatform[] }) {
  const remove = useRemoveLtiPlatform(orgId);
  const [removing, setRemoving] = useState<LtiPlatform | null>(null);
  return (
    <SettingsSection title="Platforms" description={ABOUT}>
      {platforms.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No platform is registered yet. Enter the tool details below in the platform first. It then shows you a client
          ID and its addresses: register it here with them.
        </p>
      ) : (
        <ul aria-label="Learning platforms" className="flex flex-col">
          {platforms.map((platform) => (
            <PlatformRow
              key={platform.id}
              platform={platform}
              onRemove={() => {
                setRemoving(platform);
              }}
            />
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={`Remove ${removing?.name ?? "this platform"}?`}
        description="Its course links stop opening at once. To bring them back, register it again and give the platform the new key."
        confirmLabel="Remove platform"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (!removing) return;
          remove.mutate(removing.id, {
            onSuccess: () => {
              setRemoving(null);
            },
          });
        }}
      />
    </SettingsSection>
  );
}
