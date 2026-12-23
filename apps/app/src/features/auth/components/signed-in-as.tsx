import { TEXT_LINK } from "#app/components/signed-out-page";
import { useSignOut } from "#app/features/auth/hooks/use-sign-out";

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
