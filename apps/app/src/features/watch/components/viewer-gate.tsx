import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { LockKeyhole, Users } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";

import type { GateFailure } from "#app/features/watch/utils/playback-load";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { unlockPlayback } from "#app/features/watch/api/unlock";
import { FAILURE_COPY } from "#app/features/watch/utils/playback-load";
import { UnlockSchema } from "#app/features/watch/validator/unlock-schema";
import { ApiError, errorMessage } from "#app/lib/api-error";

interface ViewerGateProps {
  failure: GateFailure;
  playbackId: string;
  /** The organization's name, for the card's copy. */
  organization: string;
  /** Where to come back to after signing in: the watch page's own path. */
  returnTo: string;
  /** Called with the token the password bought; the page reloads with it. */
  onUnlock: (token: string) => void;
  /** The embed: sign-in opens in a new tab, because the session cookie never reaches a framed page. */
  framed?: boolean;
}

function PasswordForm({ playbackId, onUnlock }: Pick<ViewerGateProps, "playbackId" | "onUnlock">) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useAppForm({
    defaultValues: { password: "" },
    validators: { onSubmit: UnlockSchema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      try {
        onUnlock(await unlockPlayback(playbackId, value.password));
      } catch (error) {
        console.error(`unlocking ${playbackId} failed`, error);
        setSubmitError(
          error instanceof ApiError && error.status === 403
            ? "That password isn’t right. Try again."
            : errorMessage(error, "Could not check the password. Try again."),
        );
      }
    },
  });

  return (
    <form
      className="flex w-full flex-col gap-3 text-left"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.AppField name="password">
        {(field) => <field.TextField label="Password" type="password" autoComplete="off" autoFocus />}
      </form.AppField>
      <FormError message={submitError} />
      <form.AppForm>
        <form.SubmitButton pendingLabel="Checking...">Watch video</form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

/** What a protected video shows instead of the player: its password form, or a way to sign in. */
export function ViewerGate({
  failure,
  playbackId,
  organization,
  returnTo,
  onUnlock,
  framed = false,
}: ViewerGateProps) {
  const { title } = FAILURE_COPY[failure];
  const password = failure === "password";
  const Icon = password ? LockKeyhole : Users;
  return (
    <section
      className="bg-card m-auto flex w-full max-w-md flex-col items-center gap-5 rounded-2xl border p-6 text-center sm:p-8"
      aria-label={title}
    >
      <span aria-hidden className="flex size-12 items-center justify-center rounded-lg border shadow-xs">
        <Icon className="size-6" />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-muted-foreground text-sm">
          {password
            ? `Enter the password ${organization} gave you to watch.`
            : `This video is only for members of ${organization}.`}
        </p>
      </div>
      {password ? (
        <PasswordForm playbackId={playbackId} onUnlock={onUnlock} />
      ) : (
        <Button
          className="w-full"
          render={
            <Link
              to="/sign-in"
              search={{ redirect: returnTo }}
              target={framed ? "_blank" : undefined}
              rel={framed ? "noopener" : undefined}
            />
          }
        >
          Sign in
        </Button>
      )}
      <p className="text-muted-foreground text-sm">
        {password
          ? "Wrong password? Ask the person who shared this link."
          : `Already signed in? Ask an ${organization} admin to add you.`}
      </p>
    </section>
  );
}
