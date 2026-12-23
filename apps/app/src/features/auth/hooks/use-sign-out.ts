import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";

import { signOut } from "#app/features/auth/api/auth-actions";

/** Signs out and forgets what this person was allowed to see, then opens the sign-in page, or with `stay` shows this page as a visitor sees it. */
export function useSignOut() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return async ({ stay = false }: { stay?: boolean } = {}) => {
    const result = await signOut();
    if (!result.ok) {
      toast.error(result.message, { duration: Infinity });
      return;
    }
    queryClient.clear();
    await router.invalidate();
    if (!stay) router.history.push("/sign-in");
  };
}
