import { useRouter } from "@tanstack/react-router";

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
