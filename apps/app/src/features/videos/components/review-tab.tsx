import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check } from "@untitledui/icons";

import { Avatar, AvatarFallback } from "@vidcastx/ui/components/avatar";
import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Textarea } from "@vidcastx/ui/components/textarea";
import { cn } from "@vidcastx/ui/lib/utils";

import type { ReviewStatus } from "#app/features/videos/utils/review";
import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { Section } from "#app/components/section";
import { StatusBadge } from "#app/components/status-badge";
import { useActiveOrg, useCanEdit } from "#app/features/organizations";
import { useReviewStep } from "#app/features/videos/api/video-mutations";
import { reviewQueryOptions } from "#app/features/videos/api/video-queries";
import { initialsOf } from "#app/lib/initials";

const ACTION_LABELS = {
  requested: "asked for review",
  approved: "approved",
  changes_requested: "requested changes",
  comment: "commented",
} as const;

function Person({ name }: { name: string }) {
  return (
    <Avatar aria-hidden>
      <AvatarFallback className="text-xs">{initialsOf(name)}</AvatarFallback>
    </Avatar>
  );
}

interface ReviewTabProps {
  videoId: string;
  status: ReviewStatus | null;
  /** The signed-in person, beside the field for their comment. */
  userName: string;
  /** Owners, admins: approve or send back. */
  canDecide: boolean;
}

/** The review before a video goes public, with its history and comments (MKT-19). */
export function ReviewTab({ videoId, status, userName, canDecide }: ReviewTabProps) {
  const { id: orgId } = useActiveOrg();
  // The API refuses viewers: they read the history and nothing else.
  const canTakePart = useCanEdit();
  const review = useQuery(reviewQueryOptions(orgId, videoId));
  const step = useReviewStep(videoId);
  const [comment, setComment] = useState("");
  const [missing, setMissing] = useState(false);
  const hintId = useId();
  const hasComment = comment.trim() !== "";
  // While an answer is awaited the line says how to send it back; a refused press says it too.
  const hinted = canDecide && (status === "pending" || missing);

  const send = (action: "request" | "approve" | "request_changes" | "comment") => {
    const text = comment.trim();
    step.mutate(text === "" ? { action } : { action, comment: text }, {
      onSuccess: () => {
        setComment("");
        void review.refetch();
      },
    });
  };

  return (
    <Section
      title={
        <>
          Review
          {status === "approved" ? <StatusBadge status="Approved" /> : null}
        </>
      }
      description="Someone checks the video before it goes public."
      className="gap-6"
    >
      {review.isPending ? <Skeleton className="h-28 w-full" /> : null}
      {review.isLoadingError ? (
        <ErrorState
          title="The review could not be loaded"
          description="The server did not answer. Nothing is lost."
          error={review.error}
          onRetry={() => {
            void review.refetch();
          }}
        />
      ) : null}
      {review.data?.events.length === 0 ? <p className="text-muted-foreground text-sm">No review yet.</p> : null}
      {review.data && review.data.events.length > 0 ? (
        <ol aria-label="Review history" className="flex flex-col gap-6 text-sm">
          {review.data.events.map((event) => (
            <li key={event.id} className="flex gap-3">
              <Person name={event.actorName ?? "?"} />
              <div className="flex min-w-0 flex-1 flex-col gap-1 pt-1.5 wrap-anywhere">
                <p className="text-muted-foreground">
                  <span className="text-foreground font-medium">{event.actorName ?? "Someone"}</span>{" "}
                  {ACTION_LABELS[event.action]} · <LocalDate value={event.createdAt} />
                </p>
                {event.comment ? (
                  <p className="text-secondary-foreground whitespace-pre-wrap">{event.comment}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      {canTakePart ? (
        <div className="flex gap-3">
          <Person name={userName} />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <Textarea
              aria-label="Review comment"
              aria-describedby={hinted ? hintId : undefined}
              aria-invalid={missing}
              placeholder="Add a comment"
              className="min-h-21"
              value={comment}
              onChange={(event) => {
                setComment(event.target.value);
                setMissing(false);
              }}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              {hinted ? (
                <p
                  id={hintId}
                  aria-live="polite"
                  // What is missing is said under the field, on a line of its own.
                  className={cn("text-xs", missing ? "text-destructive -mt-1.5 w-full" : "text-muted-foreground")}
                >
                  {missing
                    ? "Say what needs to change in a comment"
                    : "To request changes, write what needs to change."}
                </p>
              ) : null}
              <div className="ml-auto flex flex-wrap gap-2 max-md:grid max-md:w-full max-md:grid-cols-2 max-md:*:h-11">
                {status === "pending" ? null : (
                  <Button
                    variant="ghost"
                    disabled={step.isPending}
                    onClick={() => {
                      send("request");
                    }}
                  >
                    Ask for review
                  </Button>
                )}
                {canDecide ? (
                  <Button
                    variant="outline"
                    // Looks unavailable without words, and says why when pressed anyway; then it stands out again.
                    className={cn(!missing && "aria-disabled:opacity-50")}
                    aria-disabled={!hasComment}
                    disabled={step.isPending}
                    onClick={() => {
                      if (hasComment) send("request_changes");
                      else setMissing(true);
                    }}
                  >
                    Request changes
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  disabled={step.isPending || !hasComment}
                  onClick={() => {
                    send("comment");
                  }}
                >
                  Comment
                </Button>
                {canDecide && status !== "approved" ? (
                  <Button
                    variant={status === "pending" ? "default" : "outline"}
                    className="max-md:order-first max-md:col-span-2"
                    disabled={step.isPending}
                    onClick={() => {
                      send("approve");
                    }}
                  >
                    <Check />
                    Approve
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </Section>
  );
}
