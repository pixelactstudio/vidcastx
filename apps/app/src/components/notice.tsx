import type { ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle, InfoCircle, XClose } from "@untitledui/icons";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@vidcastx/ui/components/alert";
import { Button } from "@vidcastx/ui/components/button";

const KINDS = {
  info: { variant: "default", icon: InfoCircle },
  success: { variant: "success", icon: CheckCircle },
  warning: { variant: "warning", icon: AlertTriangle },
  error: { variant: "destructive", icon: AlertCircle },
} as const;

interface NoticeProps {
  kind?: keyof typeof KINDS;
  title?: ReactNode;
  children?: ReactNode;
  /** One `xs` outline button. */
  action?: ReactNode;
  /** Adds a close button. */
  onClose?: () => void;
  /** Across the page under the top bar, for something about the whole page. */
  bar?: boolean;
  className?: string;
}

/** Something is the case: an icon by kind, a title, a sentence and at most one action. */
export function Notice({ kind = "info", title, children, action, onClose, bar = false, className }: NoticeProps) {
  const { variant, icon: Icon } = KINDS[kind];
  return (
    <Alert variant={variant} shape={bar ? "bar" : "block"} className={className}>
      <Icon />
      {title ? <AlertTitle>{title}</AlertTitle> : null}
      {children ? <AlertDescription>{children}</AlertDescription> : null}
      {action || onClose ? (
        <AlertAction>
          {action}
          {onClose ? (
            <Button variant="ghost" size="icon-xs" aria-label="Dismiss" onClick={onClose}>
              <XClose />
            </Button>
          ) : null}
        </AlertAction>
      ) : null}
    </Alert>
  );
}
