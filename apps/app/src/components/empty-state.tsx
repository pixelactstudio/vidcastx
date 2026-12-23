import type { LucideIcon } from "lucide-react";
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
  icon: LucideIcon;
  title: string;
  description?: string;
  children?: ReactNode;
  /** No panel around it: for a state that fills the page, like a restricted one. */
  bare?: boolean;
}

export function EmptyState({ icon: Icon, title, description, children, bare = false }: EmptyStateProps) {
  return (
    <Empty className={cn("py-12", !bare && "bg-card rounded-xl border border-solid shadow-xs")}>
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
