import { useRouter } from "@tanstack/react-router";

import { TEXT_LINK } from "#app/components/signed-out-page";
import { signOut } from "#app/features/auth/api/auth-actions";
import { failureToast } from "#app/lib/error-notice";

/** Signs out, then opens the sign-in page, or with `stay` shows this page as a visitor sees it. */
export function useSignOut() {
  const router = useRouter();
  return async ({ stay = false }: { stay?: boolean } = {}) => {
    const result = await signOut();
    if (!result.ok) {
      failureToast("Could not sign out", result.message);
      return;
    }
    await router.invalidate();
    if (!stay) router.history.push("/sign-in");
  };
}

/** Who is signed in, and the way out when it is the wrong account. */
export function SignedInAs({ email, stay = false }: { email: string; stay?: boolean }) {
  const leave = useSignOut();
  return (
    <span className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
      <span className="min-w-0">Signed in as {email}</span>
      <button
        type="button"
        className={TEXT_LINK}
        onClick={() => {
          void leave({ stay });
        }}
      >
        Sign out
      </button>
    </span>
  );
}
