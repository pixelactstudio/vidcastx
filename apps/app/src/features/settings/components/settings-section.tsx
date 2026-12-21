import type { ReactNode } from "react";

import { Card, CardContent, CardFooter } from "@vidcastx/ui/components/card";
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

/** One block of a settings page: its title and purpose on the left, a panel with the fields on the right. */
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
        <CardFooter className={cn("justify-between gap-3", children ? "border-t" : "border-t-0 pt-0")}>
          {footer}
        </CardFooter>
      ) : null}
    </>
  );

  return (
    <section className="grid gap-4 md:grid-cols-[15rem_minmax(0,1fr)] md:gap-8">
      <div className="flex flex-col gap-1 text-sm">
        <h2 className={cn("font-semibold", danger ? "text-destructive" : "text-foreground")}>{title}</h2>
        <p className="text-muted-foreground">{description}</p>
      </div>
      <Card className={cn("py-5", footer ? "pb-0" : undefined, danger && "border-utility-rose-200")}>
        {onSubmit ? (
          <form
            className="contents"
            noValidate
            onSubmit={(event) => {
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
    </section>
  );
}

/** The muted hint on the left of a section's footer. */
export function SectionHint({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground text-xs">{children}</p>;
}
