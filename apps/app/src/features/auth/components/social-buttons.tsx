import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";

import type { SocialProvider } from "#app/features/auth/utils/social-providers";
import { signInWithProvider } from "#app/features/auth/api/auth-actions";
import { ProviderIcon } from "#app/features/auth/components/provider-icon";

const LABELS: Record<SocialProvider, string> = {
  google: "Continue with Google",
  github: "Continue with GitHub",
  discord: "Continue with Discord",
};

/** One button per configured provider; `OrDivider` belongs next to it only when `providers` is not empty. */
export function SocialButtons({ providers, redirectTo }: { providers: SocialProvider[]; redirectTo?: string }) {
  const [pending, setPending] = useState<SocialProvider | null>(null);

  async function start(provider: SocialProvider) {
    setPending(provider);
    const result = await signInWithProvider(provider, redirectTo);
    if (!result.ok) {
      toast.error(result.message, { duration: Infinity });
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
          onClick={() => {
            void start(provider);
          }}
        >
          <ProviderIcon provider={provider} />
          {LABELS[provider]}
        </Button>
      ))}
    </div>
  );
}
