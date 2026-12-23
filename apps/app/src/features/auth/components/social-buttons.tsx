import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { cn } from "@vidcastx/ui/lib/utils";

import type { SocialProvider } from "#app/features/auth/utils/social-providers";
import { signInWithProvider } from "#app/features/auth/api/auth-actions";
import { ProviderIcon } from "#app/features/auth/components/provider-icon";

const NAMES: Record<SocialProvider, string> = { google: "Google", github: "GitHub", discord: "Discord" };

function showFailure(provider: SocialProvider, passwordEnabled: boolean) {
  toast.error(`Could not sign in with ${NAMES[provider]}`, {
    id: `sign-in-${provider}`,
    description: passwordEnabled ? "Try again, or use your email and password." : "Try again.",
    duration: Infinity,
  });
}

/** One button per configured provider; `OrDivider` belongs next to it only when `providers` is not empty. */
export function SocialButtons({
  providers,
  redirectTo,
  passwordEnabled,
  failed,
}: {
  providers: SocialProvider[];
  redirectTo?: string;
  /** Whether there is also the password form to fall back on. */
  passwordEnabled: boolean;
  /** The provider that just sent the browser back without a session. */
  failed?: SocialProvider;
}) {
  const [pending, setPending] = useState<SocialProvider | null>(null);

  useEffect(() => {
    if (failed) showFailure(failed, passwordEnabled);
  }, [failed, passwordEnabled]);

  async function start(provider: SocialProvider) {
    setPending(provider);
    const result = await signInWithProvider(provider, redirectTo);
    if (!result.ok) {
      console.error(`could not sign in with ${provider}`, result.message);
      showFailure(provider, passwordEnabled);
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {providers.map((provider) => (
        <Button
          key={provider}
          type="button"
          variant="outline"
          size="lg"
          disabled={pending !== null}
          aria-busy={pending === provider}
          className={cn(pending === provider && "disabled:bg-accent disabled:opacity-100")}
          onClick={() => {
            void start(provider);
          }}
        >
          {pending === provider ? <Spinner /> : <ProviderIcon provider={provider} />}
          Continue with {NAMES[provider]}
        </Button>
      ))}
    </div>
  );
}
