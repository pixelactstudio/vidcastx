import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertCircle, LinkExternal01, Lock01, User01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { Field, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { cn } from "@vidcastx/ui/lib/utils";

import type { GateFailure } from "#app/features/watch/utils/playback-load";
import { useAppForm } from "#app/components/form/use-app-form";
import { ViewerMessage } from "#app/components/viewer-message";
import { unlockPlayback } from "#app/features/watch/api/unlock";
import { FAILURE_COPY } from "#app/features/watch/utils/playback-load";
import { UnlockSchema } from "#app/features/watch/validator/unlock-schema";
import { ApiError } from "#app/lib/api-error";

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

// An embed is as small as its host draws it: a phone's taller targets only fit a touch screen.
const FRAMED_HEIGHT = "h-10 pointer-coarse:h-11 [@media(max-height:359px)]:h-9";

function unlockError(error: unknown): string {
  if (error instanceof ApiError && error.status === 403) return "Wrong password";
  if (error instanceof ApiError && error.status === 429) return "Too many tries. Try again later.";
  return "Could not check the password. Try again.";
}

function PasswordForm({
  playbackId,
  onUnlock,
  framed,
}: Pick<ViewerGateProps, "playbackId" | "onUnlock"> & { framed: boolean }) {
  // Not a field error of the form: the form would then refuse to send the same password again.
  const [refusal, setRefusal] = useState<string | null>(null);
  const form = useAppForm({
    defaultValues: { password: "" },
    validators: { onSubmit: UnlockSchema },
    onSubmit: async ({ value }) => {
      setRefusal(null);
      try {
        onUnlock(await unlockPlayback(playbackId, value.password));
      } catch (error) {
        console.error(`unlocking ${playbackId} failed`, error);
        setRefusal(unlockError(error));
      }
    },
  });

  return (
    <form
      className={cn(
        "flex w-full flex-col gap-4 text-left",
        // A low embed has room for one row: the field and the button.
        framed &&
          "[@media(max-height:359px)]:flex-row [@media(max-height:359px)]:items-start [@media(max-height:359px)]:gap-2",
      )}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="password">
        {(field) => {
          const invalid = refusal !== null || (field.state.meta.isTouched && !field.state.meta.isValid);
          return (
            <Field data-invalid={invalid} className="min-w-0 flex-1">
              <FieldLabel htmlFor="viewer-password" className={cn(framed && "[@media(max-height:359px)]:sr-only")}>
                Password
              </FieldLabel>
              <div className="relative">
                <Input
                  id="viewer-password"
                  type="password"
                  autoComplete="off"
                  autoFocus
                  // A low frame hides the label: the field then says what it is for.
                  placeholder={framed ? "Password" : undefined}
                  value={field.state.value}
                  aria-invalid={invalid}
                  aria-describedby={invalid ? "viewer-password-error" : undefined}
                  className={cn(
                    framed
                      ? [FRAMED_HEIGHT, "[@media(min-height:360px)]:placeholder:text-transparent"]
                      : "h-11 md:h-10",
                    invalid && "pr-10",
                  )}
                  onBlur={field.handleBlur}
                  onChange={(event) => {
                    setRefusal(null);
                    field.handleChange(event.target.value);
                  }}
                />
                {invalid ? (
                  <AlertCircle
                    aria-hidden
                    className="text-destructive pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
                  />
                ) : null}
              </div>
              {invalid ? (
                <FieldError
                  id="viewer-password-error"
                  errors={refusal === null ? field.state.meta.errors : [{ message: refusal }]}
                  className={cn("text-sm", framed && "[@media(max-height:359px)]:text-xs")}
                />
              ) : null}
            </Field>
          );
        }}
      </form.Field>
      <form.AppForm>
        <form.SubmitButton
          pendingLabel="Checking..."
          className={cn(
            framed ? [FRAMED_HEIGHT, "[@media(min-height:360px)]:w-full"] : "h-11 max-md:text-base md:h-10",
          )}
        >
          Watch
        </form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

/** What a protected video shows instead of the player: its password form, or a way to sign in. */
export function ViewerGate({ failure, playbackId, returnTo, onUnlock, framed = false }: ViewerGateProps) {
  const { title, description } = FAILURE_COPY[failure];
  const password = failure === "password";
  return (
    <ViewerMessage icon={password ? Lock01 : User01} title={title} description={description} framed={framed}>
      {password ? (
        <PasswordForm playbackId={playbackId} onUnlock={onUnlock} framed={framed} />
      ) : (
        <Link
          to="/sign-in"
          search={{ redirect: returnTo }}
          target={framed ? "_blank" : undefined}
          rel={framed ? "noopener" : undefined}
          className={cn(buttonVariants(), framed ? FRAMED_HEIGHT : "h-10 max-md:h-11 max-md:w-full max-md:text-base")}
        >
          Sign in
          {framed ? <LinkExternal01 aria-label="(opens in a new tab)" /> : null}
        </Link>
      )}
    </ViewerMessage>
  );
}
