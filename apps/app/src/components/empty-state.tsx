import type { Icon } from "@vidcastx/ui/lib/icon";
import type { ReactNode } from "react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vidcastx/ui/components/empty";
import { cn } from "@vidcastx/ui/lib/utils";

interface EmptyStateProps {
  icon: Icon;
  /** An `h1` when the box is all there is on the page. */
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** No border around it: inside a card or a panel that has one. */
  bare?: boolean;
  /** A red icon: what was asked for is not there. */
  destructive?: boolean;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  children,
  bare = false,
  destructive = false,
}: EmptyStateProps) {
  return (
    <Empty className={cn(bare && "border-0")}>
      <EmptyHeader>
        <EmptyMedia variant="icon" className={cn(destructive && "text-destructive")}>
          <Icon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {description ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
      {children ? <EmptyContent>{children}</EmptyContent> : null}
    </Empty>
  );
}
