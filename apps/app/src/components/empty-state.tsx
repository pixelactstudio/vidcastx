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
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** No border around it: inside a card or a panel that has one. */
  bare?: boolean;
}

export function EmptyState({ icon: Icon, title, description, children, bare = false }: EmptyStateProps) {
  return (
    <Empty className={cn(bare && "border-0")}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {description ? <EmptyDescription>{description}</EmptyDescription> : null}
      </EmptyHeader>
      {children ? <EmptyContent>{children}</EmptyContent> : null}
    </Empty>
  );
}
