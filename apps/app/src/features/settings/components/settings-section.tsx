import type { FormEvent, ReactNode } from "react";

import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { cn } from "@vidcastx/ui/lib/utils";

interface SettingsSectionProps {
  title: string;
  description: string;
  children?: ReactNode;
  /** The bar under the section: a hint on the left, the action on the right. */
  footer?: ReactNode;
  /** Makes the section a form, so Enter submits it. */
  onSubmit?: () => void;
  danger?: boolean;
}

/** One block of a settings page: a card with a title, its fields and a footer with the action. */
export function SettingsSection({
  title,
  description,
  children,
  footer,
  onSubmit,
  danger = false,
}: SettingsSectionProps) {
  const body = (
    <>
      {children ? <CardContent className="flex flex-col gap-4">{children}</CardContent> : null}
      {footer ? (
        <CardFooter className={cn("justify-between gap-3 py-3", danger ? "bg-destructive/5" : "bg-muted/40")}>
          {footer}
        </CardFooter>
      ) : null}
    </>
  );

  return (
    <Card className={danger ? "ring-destructive/30" : undefined}>
      <CardHeader>
        <CardTitle className={danger ? "text-destructive" : undefined}>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      {onSubmit ? (
        <form
          className="contents"
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          {body}
        </form>
      ) : (
        body
      )}
    </Card>
  );
}

/** The muted hint on the left of a section's footer. */
export function SectionHint({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground text-xs">{children}</p>;
}
