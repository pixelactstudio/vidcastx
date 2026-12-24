import type { Icon } from "@vidcastx/ui/lib/icon";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { AlertCircle, AlertTriangle, Clock, Film01, Lock01, RefreshCw01, User01, Users01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import type { PlaybackFailure } from "#app/features/watch/utils/playback-load";
import { ViewerMessage } from "#app/components/viewer-message";
import { FAILURE_COPY } from "#app/features/watch/utils/playback-load";

const ICONS: Record<PlaybackFailure, Icon> = {
  "not-found": Film01,
  "needs-token": Lock01,
  "bad-token": Clock,
  "not-ready": Clock,
  failed: AlertTriangle,
  unavailable: AlertCircle,
  password: Lock01,
  "sign-in": User01,
  "members-only": Users01,
};

/** The failures that asking again can get past. */
const RETRYABLE: ReadonlySet<PlaybackFailure> = new Set(["not-found", "not-ready", "unavailable"]);

function TryAgain() {
  const router = useRouter();
  return (
    <Button
      variant="outline"
      className="h-10 max-md:h-11 max-md:w-full max-md:text-base"
      onClick={() => {
        void router.invalidate();
      }}
    >
      <RefreshCw01 />
      Try again
    </Button>
  );
}

/** Signs the viewer out and on to sign-in, which then brings them back to the video. */
function OtherAccount({ returnTo }: { returnTo: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const signInAgain = async () => {
    // Loaded on the click: a viewer's page carries no sign-in code.
    const { signOut } = await import("#app/features/auth");
    const result = await signOut();
    if (!result.ok) console.error("could not sign out before signing in again", result.message);
    // The next person must not see what this one was shown.
    queryClient.clear();
    await navigate({ to: "/sign-in", search: { redirect: returnTo } });
  };
  return (
    <Button
      variant="outline"
      className="h-10 max-md:h-11 max-md:w-full max-md:text-base"
      onClick={() => {
        signInAgain().catch((error: unknown) => {
          console.error("could not change accounts", error);
        });
      }}
    >
      Sign in with another account
    </Button>
  );
}

interface PlaybackUnavailableProps {
  failure: PlaybackFailure;
  /** The watch page's own path, to come back to after signing in again. */
  returnTo?: string;
  /** Inside an embed, which can sign nobody in or out. */
  framed?: boolean;
}

/** Why a public page or embed has nothing to play. */
export function PlaybackUnavailable({ failure, returnTo, framed = false }: PlaybackUnavailableProps) {
  const { title, description } = FAILURE_COPY[failure];
  let action = RETRYABLE.has(failure) ? <TryAgain /> : null;
  if (failure === "members-only" && !framed && returnTo !== undefined) action = <OtherAccount returnTo={returnTo} />;
  return (
    <ViewerMessage icon={ICONS[failure]} title={title} description={description} framed={framed}>
      {action}
    </ViewerMessage>
  );
}
