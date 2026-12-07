import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";

import type { SocialProvider } from "#app/features/auth/api/auth-actions";
import { signInWithProvider } from "#app/features/auth/api/auth-actions";

const PROVIDERS: { id: SocialProvider; label: string }[] = [
  { id: "github", label: "Continue with GitHub" },
  { id: "discord", label: "Continue with Discord" },
];

export function SocialButtons({ redirectTo }: { redirectTo?: string }) {
  const [pending, setPending] = useState<SocialProvider | null>(null);

  async function start(provider: SocialProvider) {
    setPending(provider);
    const result = await signInWithProvider(provider, redirectTo);
    if (!result.ok) {
      toast.error(result.message);
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {PROVIDERS.map((provider) => (
        <Button
          key={provider.id}
          type="button"
          variant="outline"
          disabled={pending !== null}
          onClick={() => {
            void start(provider.id);
          }}
        >
          {provider.label}
        </Button>
      ))}
    </div>
  );
}
