import type { CSSProperties, ReactNode } from "react";

import { env } from "#app/env";
import { initialsOf } from "#app/lib/initials";

interface PublicShellProps {
  /** The organization's brand name; without one the install's product name heads the page. */
  brandName: string | null | undefined;
  logoUrl?: string | null;
  style?: CSSProperties;
  /** Buttons at the end of the header. */
  actions?: ReactNode;
  children: ReactNode;
}

function BrandTile({ brandName, logoUrl }: { brandName: string | null | undefined; logoUrl?: string | null }) {
  if (logoUrl) {
    return <img src={logoUrl} alt="" className="h-8 w-auto max-w-32 object-contain" referrerPolicy="no-referrer" />;
  }
  if (!brandName) return <img src="/favicon.svg" alt="" className="size-8" />;
  return (
    <span
      aria-hidden
      className="bg-primary text-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-md text-xs font-semibold"
    >
      {initialsOf(brandName)}
    </span>
  );
}

/**
 * The frame of a public page: the organization's header and footer. `data-public-page` makes the
 * page dark whatever the viewer's theme (`globals.css`), from the server's first paint.
 */
export function PublicShell({ brandName, logoUrl, style, actions, children }: PublicShellProps) {
  const name = brandName ?? env.VITE_PRODUCT_NAME;
  return (
    <div data-public-page className="bg-background text-foreground flex min-h-dvh flex-col" style={style}>
      <header className="flex min-h-17 items-center justify-between gap-3 border-b px-4 py-3 sm:px-10">
        <div className="flex min-w-0 items-center gap-3">
          <BrandTile brandName={brandName} logoUrl={logoUrl} />
          <p className="truncate text-base font-semibold">{name}</p>
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2 sm:gap-3">{actions}</div> : null}
      </header>
      <main className="mx-auto flex w-full max-w-[90rem] flex-1 flex-col px-4 py-4 sm:px-10 sm:py-8">{children}</main>
      <footer className="text-muted-foreground flex flex-col-reverse items-center gap-1 border-t px-4 py-4 text-sm sm:flex-row sm:justify-between sm:px-10">
        <p>{brandName ? `© ${String(new Date().getFullYear())} ${brandName}` : null}</p>
        <p className="flex items-center gap-2">
          <img src="/favicon.svg" alt="" className="size-5" />
          Powered by {env.VITE_PRODUCT_NAME}
        </p>
      </footer>
    </div>
  );
}
