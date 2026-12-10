import type { ReactNode } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";

import { BrandMark } from "#app/components/brand-mark";

interface AuthLayoutProps {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}

/** Centered card used by every signed-out screen. */
export function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
  return (
    <main className="bg-muted/40 flex min-h-svh flex-col items-center justify-center gap-6 p-6">
      <div className="flex flex-col items-center gap-2 text-center">
        <BrandMark />
        <p className="text-muted-foreground text-xs">Open-source video infrastructure you host yourself.</p>
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader className="border-b">
          <CardTitle className="text-base">{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </CardHeader>
        <CardContent className="flex flex-col gap-5">{children}</CardContent>
      </Card>
      {footer ? <div className="text-muted-foreground text-xs">{footer}</div> : null}
    </main>
  );
}
