import { useRef } from "react";
import { Upload01 } from "@untitledui/icons";

import { Avatar, AvatarFallback, AvatarImage } from "@vidcastx/ui/components/avatar";
import { Button } from "@vidcastx/ui/components/button";

import { useAppForm } from "#app/components/form/use-app-form";
import { SettingsSection } from "#app/components/settings-section";
import { useRemovePhoto, useUpdateProfile, useUploadPhoto } from "#app/features/settings/api/account-mutations";
import { SavePart } from "#app/features/settings/components/shared/save-part";
import { SectionForm } from "#app/features/settings/components/shared/section-form";
import { formSave, formStatus } from "#app/features/settings/utils/save-form";
import { ProfileSchema } from "#app/features/settings/validator/settings-schema";
import { initialsOf } from "#app/lib/initials";

function Photo({ name, image }: { name: string; image: string | null }) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadPhoto();
  const remove = useRemovePhoto();
  const busy = upload.isPending || remove.isPending;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Avatar className="size-12">
        {image ? <AvatarImage src={image} alt="" /> : null}
        <AvatarFallback>{initialsOf(name)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="text-foreground text-sm font-medium">Photo</p>
        <p className="text-muted-foreground text-xs">PNG, JPG or WebP, up to 5 MB. A square one looks best.</p>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        aria-label="Photo file"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) upload.mutate(file);
          // Picking the same file again must fire once more.
          event.target.value = "";
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="xs"
        disabled={busy}
        onClick={() => {
          input.current?.click();
        }}
      >
        <Upload01 />
        Upload
      </Button>
      {image ? (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          disabled={busy}
          onClick={() => {
            remove.mutate();
          }}
        >
          Remove
        </Button>
      ) : null}
    </div>
  );
}

function NameForm({ name }: { name: string }) {
  const update = useUpdateProfile();
  const form = useAppForm({
    defaultValues: { name },
    validators: { onSubmit: ProfileSchema },
    onSubmit: async ({ value, formApi }) => {
      const next = value.name.trim();
      try {
        await update.mutateAsync(next);
        formApi.reset({ name: next });
      } catch (error) {
        // The mutation already logged it and showed a toast; the typed name stays.
        console.error("profile save failed", error);
      }
    },
  });
  return (
    <SectionForm>
      <form.AppField name="name">
        {(field) => (
          <field.TextField label="Name" autoComplete="name" description="Shown to the members of your organizations." />
        )}
      </form.AppField>
      <form.Subscribe selector={formStatus}>
        {(status) => <SavePart name="Profile" {...status} {...formSave(form)} />}
      </form.Subscribe>
    </SectionForm>
  );
}

export function ProfileSection({ name, image }: { name: string; image: string | null }) {
  return (
    <SettingsSection title="Profile">
      <NameForm name={name} />
      <Photo name={name} image={image} />
    </SettingsSection>
  );
}
