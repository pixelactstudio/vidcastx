import { LinkExternal01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import { env } from "#app/env";
import { API_REFERENCE_PATH, apiReferenceUrl } from "#app/features/developers/utils/docs-url";

/**
 * The page head's way to the API reference: quiet beside a main button, a button where it stands alone. Without a
 * docs address it says where the pages are. Phones leave it to the sidebar's "Documentation".
 */
export function ApiReferenceLink({ variant = "ghost" }: { variant?: "ghost" | "outline" }) {
  const url = apiReferenceUrl(env.VITE_DOCS_URL);
  if (!url) {
    return (
      <p className="text-muted-foreground text-sm max-md:hidden">
        See the API reference in the docs site under {API_REFERENCE_PATH}
      </p>
    );
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant }), "max-md:hidden")}>
      API reference
      <LinkExternal01 />
    </a>
  );
}
