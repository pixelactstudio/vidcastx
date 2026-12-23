import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";

import { ViewerTheme } from "#app/components/viewer-theme";
import { env } from "#app/env";
import { initialsOf } from "#app/lib/initials";

interface PublicShellProps {
  /** The organization's brand name; without one the install's product name heads the page. */
  brandName?: string | null | undefined;
  logoUrl?: string | null | undefined;
  accentColor?: string | null | undefined;
  playerColor?: string | null | undefined;
  children: ReactNode;
}

/** The organization's logo, or its initials where there is none or it does not load. */
function BrandMark({ brandName, logoUrl }: Pick<PublicShellProps, "brandName" | "logoUrl">) {
  const [broken, setBroken] = useState<string | null>(null);
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    // It may have failed before React was listening: asking again reports the failure again.
    if (logoUrl && image.current?.complete && image.current.naturalWidth === 0) image.current.src = logoUrl;
  }, [logoUrl]);

  if (logoUrl && broken !== logoUrl) {
    return (
      <img
        ref={image}
        src={logoUrl}
        alt=""
        className="h-8 w-auto max-w-32 object-contain"
        referrerPolicy="no-referrer"
        onError={() => {
          setBroken(logoUrl);
        }}
      />
    );
  }
  if (!brandName) return null;
  return (
    <span
      aria-hidden
      className="bg-primary text-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-md text-xs font-semibold"
    >
      {initialsOf(brandName)}
    </span>
  );
}

/** The frame of the watch page and the public playlist: the organization's header and nothing of ours. */
export function PublicShell({ brandName, logoUrl, accentColor, playerColor, children }: PublicShellProps) {
  return (
    <div data-viewer-page className="bg-background text-foreground flex min-h-dvh flex-col">
      <ViewerTheme primary={accentColor} player={playerColor} />
      <header className="flex h-14 shrink-0 items-center gap-3 border-b px-4 md:h-16 md:px-8">
        <BrandMark brandName={brandName} logoUrl={logoUrl} />
        <p className="truncate text-base font-semibold">{brandName ?? env.VITE_PRODUCT_NAME}</p>
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  );
}
