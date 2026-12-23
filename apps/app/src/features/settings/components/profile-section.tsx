import { useRef } from "react";
import { Upload01 } from "@untitledui/icons";

import { Avatar, AvatarFallback, AvatarImage } from "@vidcastx/ui/components/avatar";
import { Button } from "@vidcastx/ui/components/button";

import { useAppForm } from "#app/components/form/use-app-form";
import { useRemovePhoto, useUpdateProfile, useUploadPhoto } from "#app/features/settings/api/account-mutations";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { ProfileSchema } from "#app/features/settings/validator/settings-schema";
import { initialsOf } from "#app/lib/initials";

function PhotoRow({ name, image }: { name: string; image: string | null }) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadPhoto();
  const remove = useRemovePhoto();
  const busy = upload.isPending || remove.isPending;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Avatar className="size-13">
        {image ? <AvatarImage src={image} alt="" /> : null}
        <AvatarFallback>{initialsOf(name)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium">Photo</p>
        <p className="text-muted-foreground text-xs">PNG, JPG or WebP, square looks best, up to 5 MB.</p>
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
        size="sm"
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
          size="sm"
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

export function ProfileSection({ name, image }: { name: string; image: string | null }) {
  const update = useUpdateProfile();
  const form = useAppForm({
    defaultValues: { name },
    validators: { onSubmit: ProfileSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await update.mutateAsync(value.name.trim());
        formApi.reset({ name: value.name.trim() });
      } catch (error) {
        // The mutation already logged it and showed a toast; keep the typed name to retry.
        console.error("profile save failed", error);
      }
    },
  });

  return (
    <SettingsSection
      title="Profile"
      description="How you appear to the people in your organizations."
      onSubmit={() => {
        void form.handleSubmit();
      }}
      footer={
        <>
          <SectionHint>Your name shows in member lists and invitations.</SectionHint>
          <form.AppForm>
            <form.Subscribe selector={(state) => state.isDirty}>
              {(isDirty) => (
                <form.SubmitButton disabled={!isDirty} pendingLabel="Saving...">
                  Save profile
                </form.SubmitButton>
              )}
            </form.Subscribe>
          </form.AppForm>
        </>
      }
    >
      <PhotoRow name={name} image={image} />
      <form.AppField name="name">{(field) => <field.TextField label="Name" autoComplete="name" />}</form.AppField>
    </SettingsSection>
  );
}
