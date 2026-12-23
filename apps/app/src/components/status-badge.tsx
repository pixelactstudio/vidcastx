import type { Icon } from "@vidcastx/ui/lib/icon";
import type { ReactNode } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle,
  Clock,
  Edit03,
  Globe01,
  InfoCircle,
  Loading01,
  Lock01,
  SlashCircle01,
  Trash01,
} from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { cn } from "@vidcastx/ui/lib/utils";

type Tone = "neutral" | "success" | "warning" | "error";

interface StatusStyle {
  tone: Tone;
  icon?: Icon;
  /** The normal state: plain text in a table, where only what needs a look gets a badge. */
  normal?: boolean;
}

/** Every state the product names, with its colour and icon. */
const STATUSES = {
  Draft: { tone: "neutral" },
  Uploaded: { tone: "neutral", icon: Clock },
  Queued: { tone: "neutral", icon: Clock },
  Starting: { tone: "neutral", icon: Loading01 },
  Processing: { tone: "neutral", icon: Loading01 },
  Ready: { tone: "success", icon: CheckCircle, normal: true },
  Failed: { tone: "error", icon: AlertCircle },
  Failing: { tone: "error", icon: AlertCircle },
  Idle: { tone: "neutral", normal: true },
  Connecting: { tone: "neutral", icon: Loading01 },
  Reconnecting: { tone: "warning", icon: Loading01 },
  Retrying: { tone: "warning", icon: Loading01 },
  Disabled: { tone: "neutral", icon: SlashCircle01 },
  Enabled: { tone: "success", icon: CheckCircle, normal: true },
  "Waiting for review": { tone: "warning", icon: Clock },
  Approved: { tone: "success", icon: CheckCircle, normal: true },
  "Changes requested": { tone: "warning", icon: Edit03 },
  Waiting: { tone: "neutral", icon: Clock },
  Preparing: { tone: "neutral", icon: Loading01 },
  Pending: { tone: "neutral", icon: Clock },
  Delivered: { tone: "success", icon: CheckCircle, normal: true },
  Completed: { tone: "success", icon: CheckCircle, normal: true },
  Cancelled: { tone: "neutral", icon: SlashCircle01 },
  "Timed out": { tone: "warning", icon: Clock },
  Errored: { tone: "error", icon: AlertCircle },
  Skipped: { tone: "neutral", icon: SlashCircle01 },
  Active: { tone: "success", icon: CheckCircle, normal: true },
  Expired: { tone: "warning", icon: Clock },
  Revoked: { tone: "neutral", icon: SlashCircle01 },
  Unverified: { tone: "warning", icon: AlertCircle },
  Suspended: { tone: "error", icon: SlashCircle01 },
  Deleted: { tone: "neutral", icon: Trash01 },
  Open: { tone: "warning", icon: AlertCircle },
  Actioned: { tone: "success", icon: CheckCircle },
  Dismissed: { tone: "neutral", icon: SlashCircle01 },
  "Taken down": { tone: "error", icon: SlashCircle01 },
  Reviewed: { tone: "success", icon: CheckCircle, normal: true },
  "Not reviewed": { tone: "warning", icon: AlertCircle },
  "No captions": { tone: "neutral", icon: SlashCircle01 },
  Accessible: { tone: "success", icon: CheckCircle, normal: true },
  "Not yet accessible": { tone: "warning", icon: AlertCircle },
  "On hold": { tone: "warning", icon: Lock01 },
  "Quota reached": { tone: "error", icon: AlertCircle },
  Up: { tone: "success", icon: CheckCircle, normal: true },
  Down: { tone: "error", icon: AlertCircle },
  Warning: { tone: "warning", icon: AlertTriangle },
  Note: { tone: "neutral", icon: InfoCircle },
  Public: { tone: "neutral", icon: Globe01, normal: true },
  Private: { tone: "neutral", icon: Lock01, normal: true },
  Live: { tone: "error" },
} as const satisfies Record<string, StatusStyle>;

export type Status = keyof typeof STATUSES;

const VARIANTS = { neutral: "secondary", success: "success", warning: "warning", error: "destructive" } as const;

interface StatusBadgeProps {
  status: Status;
  /** In tables: a normal state is plain text. */
  quiet?: boolean;
  size?: "default" | "md";
  /** Words other than the state's name, e.g. "Processing 64%". */
  children?: ReactNode;
  className?: string;
  /** The state as the API names it, which the system suite waits on. */
  "data-status"?: string;
}

/** The one badge for the state of anything. */
export function StatusBadge({ status, quiet = false, size, children, className, ...data }: StatusBadgeProps) {
  const style: StatusStyle = STATUSES[status];
  const label = children ?? status;
  if (status === "Live") {
    return (
      <span
        {...data}
        className={cn(
          "bg-destructive-solid inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-primary-foreground text-xs font-medium",
          className,
        )}
      >
        <span aria-hidden className="size-1.5 rounded-full bg-current" />
        {label}
      </span>
    );
  }
  if (quiet && style.normal) {
    return (
      <span {...data} className={className}>
        {label}
      </span>
    );
  }
  const Icon = style.icon;
  return (
    <Badge {...data} variant={VARIANTS[style.tone]} size={size} className={className}>
      {Icon ? <Icon className={cn(Icon === Loading01 && "motion-safe:animate-spin")} /> : null}
      {label}
    </Badge>
  );
}
