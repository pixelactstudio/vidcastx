import type { Icon } from "@vidcastx/ui/lib/icon";
import type { ReactNode } from "react";

import type { ErrorNotice } from "#app/lib/error-notice";
import { BrandMark } from "#app/components/brand-mark";
import { Notice } from "#app/components/notice";

/** A link under or inside the forms before sign-in. */
export const TEXT_LINK =
  "text-brand-secondary focus-visible:ring-ring rounded-xs text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-2";

/** A link of less weight, beside or under the main action. */
export const QUIET_LINK =
  "text-muted-foreground focus-visible:ring-ring relative rounded-xs text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-2 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-3";

interface SignedOutPageProps {
  /** Left out only while the page does not know yet what it will say. */
  title?: string;
  description?: ReactNode;
  /** Above the title, when the page is a message rather than a form. */
  icon?: Icon;
  /** In the place of the icon, such as an organization's initial. */
  media?: ReactNode;
  children?: ReactNode;
  /** The strip at the foot of the card: the other way out. */
  foot?: ReactNode;
}

/**
 * Every page outside the app, before sign-in and on the way in: the logo at a fixed height and one card under
 * it. On a phone there is no card.
 */
export function SignedOutPage({ title, description, icon: Icon, media, children, foot }: SignedOutPageProps) {
  return (
    <div className="bg-background md:bg-secondary flex min-h-svh flex-col items-center p-6 md:pt-30 md:pb-16">
      <div className="flex w-full max-w-110 flex-col gap-4 md:gap-6">
        <BrandMark />
        <main className="md:bg-raised md:rounded-xl md:border">
          <div className="flex flex-col gap-6 py-6 md:p-8">
            {title ? (
              <header className="flex flex-col gap-5">
                {media}
                {Icon ? (
                  <span
                    aria-hidden
                    className="bg-background border-input text-secondary-foreground flex size-12 items-center justify-center rounded-lg border shadow-xs"
                  >
                    <Icon className="size-6" />
                  </span>
                ) : null}
                <div className="flex flex-col gap-1">
                  <h1 className="text-foreground text-2xl font-semibold">{title}</h1>
                  {description ? <p className="text-muted-foreground text-sm">{description}</p> : null}
                </div>
              </header>
            ) : null}
            {children}
          </div>
          {foot ? (
            <div className="text-muted-foreground border-t py-4 text-center text-sm/6 md:px-8">{foot}</div>
          ) : null}
        </main>
      </div>
    </div>
  );
}

/** Between two ways of doing the same thing. */
export function OrDivider() {
  return (
    <div className="text-muted-foreground flex items-center gap-3 text-sm">
      <span className="bg-border h-px flex-1" />
      or
      <span className="bg-border h-px flex-1" />
    </div>
  );
}

/** Why the form was refused, above its button. */
export function FormNotice({ notice }: { notice: ErrorNotice | null }) {
  if (!notice) return null;
  return (
    <Notice kind="error" title={notice.title}>
      {notice.text}
    </Notice>
  );
}
