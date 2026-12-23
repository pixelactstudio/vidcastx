import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import { DialogCancel } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { Notice } from "#app/components/notice";
import { useRegisterLtiPlatform } from "#app/features/settings/api/lti-platforms";
import { LtiPlatformSchema } from "#app/features/settings/validator/lti-platform-schema";
import { errorMessage } from "#app/lib/api-error";

const EMPTY = { name: "", issuer: "", clientId: "", deploymentId: "", authLoginUrl: "", jwksUrl: "" };

function RegisterForm({ orgId, onDone }: { orgId: string; onDone: () => void }) {
  const register = useRegisterLtiPlatform(orgId);
  const form = useAppForm({
    defaultValues: EMPTY,
    validators: { onSubmit: LtiPlatformSchema },
    onSubmit: async ({ value }) => {
      const deploymentId = value.deploymentId.trim();
      try {
        await register.mutateAsync({
          name: value.name.trim(),
          issuer: value.issuer.trim(),
          clientId: value.clientId.trim(),
          deploymentId: deploymentId === "" ? null : deploymentId,
          authLoginUrl: value.authLoginUrl.trim(),
          jwksUrl: value.jwksUrl.trim(),
        });
        onDone();
      } catch (error) {
        // The mutation logged it; the notice above the buttons says why.
        console.error("learning platform registration failed", error);
      }
    },
  });
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.AppField name="name">{(field) => <field.TextField label="Name" placeholder="Canvas" />}</form.AppField>
      <form.AppField name="issuer">
        {(field) => (
          <field.TextField
            label="Issuer"
            placeholder="https://canvas.instructure.com"
            description="The platform's own address, called issuer or iss."
          />
        )}
      </form.AppField>
      <form.AppField name="clientId">{(field) => <field.TextField label="Client ID" />}</form.AppField>
      <form.AppField name="deploymentId">
        {(field) => (
          <field.TextField label="Deployment ID, optional" description="Empty means every deployment of this client." />
        )}
      </form.AppField>
      <form.AppField name="authLoginUrl">
        {(field) => <field.TextField label="Authentication request URL" placeholder="https://…/authorize" />}
      </form.AppField>
      <form.AppField name="jwksUrl">
        {(field) => <field.TextField label="Platform JWK set URL" placeholder="https://…/jwks" />}
      </form.AppField>
      {register.isError ? (
        <Notice kind="error" title="Not registered">
          {errorMessage(register.error, "The server did not answer.")}
        </Notice>
      ) : null}
      <DialogFooter>
        <DialogCancel />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Registering...">Register</form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}

/** Takes the values a platform gives once it has the tool's addresses. */
export function RegisterDialog({
  orgId,
  open,
  onOpenChange,
}: {
  orgId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Register a platform</DialogTitle>
          <DialogDescription>
            Copy these values from the platform. The tool gets a key pair of its own for it.
          </DialogDescription>
        </DialogHeader>
        <RegisterForm
          orgId={orgId}
          onDone={() => {
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
