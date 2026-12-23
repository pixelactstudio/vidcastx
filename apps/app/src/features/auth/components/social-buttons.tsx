import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { cn } from "@vidcastx/ui/lib/utils";

import type { SocialProvider } from "#app/features/auth/utils/social-providers";
import { signInWithProvider } from "#app/features/auth/api/auth-actions";
import { ProviderIcon } from "#app/features/auth/components/provider-icon";

const NAMES: Record<SocialProvider, string> = { google: "Google", github: "GitHub", discord: "Discord" };

/** One button per configured provider; `OrDivider` belongs next to it only when `providers` is not empty. */
export function SocialButtons({
  providers,
  redirectTo,
  passwordEnabled,
}: {
  providers: SocialProvider[];
  redirectTo?: string;
  /** Whether there is also the password form to fall back on. */
  passwordEnabled: boolean;
}) {
  const [pending, setPending] = useState<SocialProvider | null>(null);

  async function start(provider: SocialProvider) {
    setPending(provider);
    const result = await signInWithProvider(provider, redirectTo);
    if (!result.ok) {
      console.error(`could not sign in with ${provider}`, result.message);
      toast.error(`Could not sign in with ${NAMES[provider]}`, {
        description: passwordEnabled ? "Try again, or use your email and password." : "Try again.",
        duration: Infinity,
      });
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
