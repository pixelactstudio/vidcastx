import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

import { BrandMark } from "#app/components/brand-mark";
import { env } from "#app/env";
import { AuthHero } from "#app/features/auth/components/auth-hero";

const ICON_TONES = {
  brand: "bg-utility-brand-50 text-brand-secondary ring-utility-brand-50/60",
  warning: "bg-utility-yellow-50 text-utility-yellow-700 ring-utility-yellow-50/60",
} as const;

interface AuthLayoutProps {
  title: string;
  description?: string | undefined;
  icon?: LucideIcon;
  tone?: keyof typeof ICON_TONES;
  /** What sits above the title instead of an icon, e.g. an organization's avatar. */
  media?: ReactNode;
  /** Puts the content in a raised card: for a decision about one thing, like an invitation. */
  boxed?: boolean;
  children?: ReactNode;
  footer?: ReactNode;
}

/** Every signed-out (or not yet in the app) screen: the form on the left, the product on the right. */
export function AuthLayout({
  title,
  description,
  icon: Icon,
  tone = "brand",
  media,
  boxed = false,
  children,
  footer,
}: AuthLayoutProps) {
  return (
    <div className="bg-background grid min-h-svh lg:grid-cols-2 lg:p-4">
      <main className="flex min-h-svh flex-col px-4 py-6 sm:px-8 lg:min-h-0 lg:py-4">
        <BrandMark />
        <div className="flex flex-1 flex-col items-center justify-center py-12">
          <div className={cn("flex w-full flex-col gap-6", boxed ? "max-w-100" : "max-w-90")}>
            <div className={cn("flex flex-col gap-6", boxed && "bg-card rounded-2xl border p-6 shadow-lg")}>
              <div className="flex flex-col gap-2">
                {media ? <div className="mb-3">{media}</div> : null}
                {Icon ? (
                  <span
                    className={cn(
                      "mb-3 ml-1.5 flex size-9 items-center justify-center rounded-full ring-6",
                      ICON_TONES[tone],
                    )}
                  >
                    <Icon className="size-5" aria-hidden />
                  </span>
                ) : null}
                <h1
                  className={cn(
                    "text-foreground font-semibold tracking-[-0.02em] text-balance",
                    boxed ? "text-2xl" : "text-3xl",
                  )}
                >
                  {title}
                </h1>
                {description ? <p className="text-muted-foreground text-base">{description}</p> : null}
              </div>
              {children}
            </div>
            {footer ? <div className="text-muted-foreground text-center text-sm">{footer}</div> : null}
          </div>
        </div>
        <footer className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-2 font-mono text-xs">
            <span aria-hidden className="bg-status-ready size-1.5 rounded-full" />
            {new URL(env.VITE_APP_URL).host}
          </span>
          <span>Powered by Vidcastx</span>
        </footer>
      </main>
      <AuthHero />
    </div>
  );
}
