import type { UsageLimit } from "#app/features/analytics/utils/usage-limits";
import { Section } from "#app/components/section";
import { UsageBar } from "#app/components/usage-bar";

/** The limits the server's administrator set (MKT-20); nothing when there is none. */
export function UsageLimits({ limits }: { limits: readonly UsageLimit[] }) {
  if (limits.length === 0) return null;
  return (
    <Section title="Limits" description="Set by the administrator of this server.">
      <div className="grid gap-4 md:grid-cols-2 md:gap-x-12">
        {limits.map((limit) => (
          <UsageBar key={limit.kind} label={limit.label} value={limit.value} used={limit.used} />
        ))}
      </div>
    </Section>
  );
}
