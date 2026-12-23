import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { LtiPlatformList } from "#app/features/settings/api/lti-platforms";
import { CopyField } from "#app/components/copy-field";
import { SettingsSection } from "#app/components/settings-section";
import { env } from "#app/env";

/** The tool's own addresses, to enter in the platform; grey blocks until they are known. */
export function ToolSection({ tool }: { tool?: LtiPlatformList["tool"] }) {
  return (
    <SettingsSection
      title="Tool details"
      description={
        <>
          <span className="max-md:hidden">
            Enter these in the platform when you add {env.VITE_PRODUCT_NAME} as an LTI 1.3 tool: a developer key in
            Canvas, an external tool in Moodle.
          </span>
          <span className="md:hidden">Enter these in the platform to add {env.VITE_PRODUCT_NAME} as a tool.</span>
        </>
      }
    >
      {tool ? (
        <>
          <CopyField id="lti-login-url" label="OIDC login URL" value={tool.loginUrl} wrap />
          <CopyField id="lti-launch-url" label="Target link URI and redirect URI" value={tool.launchUrl} wrap />
          <CopyField id="lti-deep-linking-url" label="Deep Linking URL" value={tool.deepLinkingUrl} wrap />
          <CopyField id="lti-jwks-url" label="Public JWK set URL" value={tool.jwksUrl} wrap />
        </>
      ) : (
        Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-10 w-full" />)
      )}
    </SettingsSection>
  );
}
