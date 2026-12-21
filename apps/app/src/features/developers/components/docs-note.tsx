import { env } from "#app/env";
import { API_REFERENCE_PATH, apiReferenceUrl } from "#app/features/developers/utils/docs-url";

/** Points at the API reference: a link when the docs site address is configured, its path otherwise. */
export function DocsNote() {
  const url = apiReferenceUrl(env.VITE_DOCS_URL);
  return (
    <p className="text-muted-foreground text-sm">
      {url ? (
        <>
          See the{" "}
          <a href={url} target="_blank" rel="noreferrer" className="underline underline-offset-4">
            API reference
          </a>{" "}
          in the docs.
        </>
      ) : (
        <>
          See the API reference in the docs site under{" "}
          <code className="bg-muted px-1 py-0.5 rounded-md">{API_REFERENCE_PATH}</code>.
        </>
      )}
    </p>
  );
}
