import { ArrowUpRight, Code01 } from "@untitledui/icons";
import type { Icon } from "@vidcastx/ui/lib/icon";

import { Button } from "@vidcastx/ui/components/button";

import { env } from "#app/env";
import { API_REFERENCE_PATH, apiReferenceUrl } from "#app/features/developers/utils/docs-url";

interface DocsNoteProps {
  icon: Icon;
  text: string;
  linkLabel: string;
  path?: string;
}

/** The note above a list, with the docs page to read: a link when the docs address is set, its path otherwise. */
export function DocsNote({ icon: Icon, text, linkLabel, path = API_REFERENCE_PATH }: DocsNoteProps) {
  const url = apiReferenceUrl(env.VITE_DOCS_URL, path);
  return (
    <div className="bg-secondary text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-3 text-sm">
      <Icon className="text-quaternary size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 basis-64">{text}</p>
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="text-brand-secondary inline-flex items-center gap-1.5 font-semibold hover:underline"
        >
          {linkLabel}
          <ArrowUpRight className="size-4" aria-hidden />
        </a>
      ) : (
        <span>
          {linkLabel}: <code className="bg-muted rounded-md px-1 py-0.5">{path}</code>
        </span>
      )}
    </div>
  );
}

/** A page header's link to the API reference; nothing when the docs address is not set. */
export function ApiReferenceButton() {
  const url = apiReferenceUrl(env.VITE_DOCS_URL);
  if (!url) return null;
  return (
    <Button variant="outline" nativeButton={false} render={<a href={url} target="_blank" rel="noreferrer" />}>
      <Code01 />
      API reference
    </Button>
  );
}
