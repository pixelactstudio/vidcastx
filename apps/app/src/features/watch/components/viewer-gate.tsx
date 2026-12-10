import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { LockKeyhole } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";

import type { PlaybackFailure } from "#app/features/watch/utils/playback-load";
import { FormError } from "#app/components/form/form-error";
import { useAppForm } from "#app/components/form/use-app-form";
import { unlockPlayback } from "#app/features/watch/api/unlock";
import { FAILURE_COPY } from "#app/features/watch/utils/playback-load";
import { UnlockSchema } from "#app/features/watch/validator/unlock-schema";
import { errorMessage } from "#app/lib/api-error";

/** The failures a viewer can get past: a password, or signing in as a member. */
export type GateFailure = Extract<PlaybackFailure, "password" | "sign-in">;

export function isGateFailure(failure: PlaybackFailure): failure is GateFailure {
  return failure === "password" || failure === "sign-in";
}

interface ViewerGateProps {
  failure: GateFailure;
  playbackId: string;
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
        setSubmitError(errorMessage(error, "Could not check the password. Try again."));
      }
    },
  });

  return (
    <form
      className="flex w-full max-w-xs flex-col gap-3 text-left"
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
        <form.SubmitButton pendingLabel="Checking...">Watch</form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

/** What a protected video shows instead of the player: its password form, or a way to sign in. */
export function ViewerGate({ failure, playbackId, returnTo, onUnlock, framed = false }: ViewerGateProps) {
  const { title, description } = FAILURE_COPY[failure];
  return (
    <section className="flex flex-col items-center gap-4 px-4 py-10 text-center" aria-label={title}>
      <LockKeyhole className="text-muted-foreground size-8" aria-hidden />
      <div className="flex flex-col gap-1">
        <h1 className="text-base font-semibold">{title}</h1>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
      {failure === "password" ? (
        <PasswordForm playbackId={playbackId} onUnlock={onUnlock} />
      ) : (
        <Button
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
    </section>
  );
}
