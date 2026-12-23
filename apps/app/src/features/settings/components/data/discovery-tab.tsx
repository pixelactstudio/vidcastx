import { useState } from "react";
import { FileSearch02, SearchLg } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@vidcastx/ui/components/input-group";

import { EmptyState } from "#app/components/empty-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { InvalidMark } from "#app/components/invalid-mark";
import { DiscoveryResults } from "#app/features/settings/components/data/discovery-results";
import { DiscoverySchema } from "#app/features/settings/validator/data-settings-schema";

/** Find every video that mentions something, trash included, to hold or export them (MKT-18). */
export function DiscoveryTab({ orgId }: { orgId: string }) {
  const [query, setQuery] = useState("");
  const form = useAppForm({
    defaultValues: { query: "" },
    validators: { onSubmit: DiscoverySchema },
    onSubmit: ({ value }) => {
      setQuery(value.query.trim());
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <form
        role="search"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.Field name="query">
          {(field) => {
            const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
            return (
              <Field data-invalid={invalid}>
                <FieldLabel htmlFor="discovery-query" className="sr-only">
                  Words to look for
                </FieldLabel>
                <div className="flex gap-2">
                  <InputGroup className="max-w-140">
                    <InputGroupAddon>
                      <SearchLg />
                    </InputGroupAddon>
                    <InputGroupInput
                      id="discovery-query"
                      type="search"
                      enterKeyHint="search"
                      placeholder="Words to look for"
                      aria-invalid={invalid}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) => {
                        field.handleChange(event.target.value);
                      }}
                    />
                    {invalid ? (
                      <InputGroupAddon align="inline-end">
                        <InvalidMark />
                      </InputGroupAddon>
                    ) : null}
                  </InputGroup>
                  <Button type="submit" variant={query === "" ? "default" : "outline"} className="max-md:sr-only">
                    Search
                  </Button>
                </div>
                {invalid ? (
                  <FieldError errors={field.state.meta.errors} />
                ) : (
                  <FieldDescription>{'Works as in a web search: "exact phrase", -without, or'}</FieldDescription>
                )}
              </Field>
            );
          }}
        </form.Field>
      </form>
      {query === "" ? (
        <EmptyState
          icon={FileSearch02}
          title="Find every video that mentions something"
          description="Looks in titles, descriptions and transcripts, also in the trash. Then hold or export what you find."
        />
      ) : (
        <DiscoveryResults
          orgId={orgId}
          query={query}
          onClear={() => {
            setQuery("");
            form.reset();
          }}
        />
      )}
    </div>
  );
}
