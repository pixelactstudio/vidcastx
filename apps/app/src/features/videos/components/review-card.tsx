import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Textarea } from "@vidcastx/ui/components/textarea";

import { LocalDate } from "#app/components/local-date";
import { useReviewStep } from "#app/features/videos/api/video-mutations";
import { reviewQueryOptions } from "#app/features/videos/api/video-queries";

type ReviewStatus = "pending" | "approved" | "changes_requested";

export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  pending: "Waiting for review",
  approved: "Approved",
  changes_requested: "Changes requested",
};

const ACTION_LABELS = {
  requested: "asked for review",
  approved: "approved",
  changes_requested: "requested changes",
  comment: "commented",
} as const;

interface ReviewCardProps {
  orgId: string;
  videoId: string;
  status: ReviewStatus | null;
  /** Owners, admins: approve or send back. */
  canDecide: boolean;
  /** Whoever may edit the video: ask for review. */
  canRequest: boolean;
}

/** The review before a video goes public, with its history and comments (MKT-19). */
export function ReviewCard({ orgId, videoId, status, canDecide, canRequest }: ReviewCardProps) {
  const review = useQuery(reviewQueryOptions(orgId, videoId));
  const step = useReviewStep(videoId);
  const [comment, setComment] = useState("");
  const send = (action: "request" | "approve" | "request_changes" | "comment") => {
    const text = comment.trim();
    step.mutate(text === "" ? { action } : { action, comment: text }, {
      onSuccess: () => {
        setComment("");
        void review.refetch();
      },
    });
  };
  const hasComment = comment.trim() !== "";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Review
          {status ? (
            <Badge variant={status === "approved" ? "default" : "outline"}>{REVIEW_STATUS_LABELS[status]}</Badge>
          ) : null}
        </CardTitle>
        <CardDescription>Ask a teammate to check the video before it goes public.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {review.data && review.data.events.length > 0 ? (
          <ol className="flex flex-col gap-2 text-xs">
            {review.data.events.map((event) => (
              <li key={event.id} className="flex flex-col gap-0.5">
                <span>
                  <span className="font-medium">{event.actorName ?? "Someone"}</span> {ACTION_LABELS[event.action]}
                  <span className="text-muted-foreground">
                    {" "}
                    · <LocalDate value={event.createdAt} />
                  </span>
                </span>
                {event.comment ? (
                  <span className="text-muted-foreground whitespace-pre-wrap">{event.comment}</span>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-muted-foreground text-xs">No review yet.</p>
        )}
        <Textarea
          aria-label="Review comment"
          placeholder="Add a comment"
          className="min-h-14 text-xs"
          value={comment}
          onChange={(event) => {
            setComment(event.target.value);
          }}
        />
        <div className="flex flex-wrap gap-2">
          {canRequest && status !== "pending" ? (
            <Button
              size="sm"
              variant="outline"
              disabled={step.isPending}
              onClick={() => {
                send("request");
              }}
            >
              Ask for review
            </Button>
          ) : null}
          {canDecide ? (
            <>
              <Button
                size="sm"
                disabled={step.isPending || status === "approved"}
                onClick={() => {
                  send("approve");
                }}
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={step.isPending || !hasComment}
                onClick={() => {
                  send("request_changes");
                }}
              >
                Request changes
              </Button>
            </>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            disabled={step.isPending || !hasComment}
            onClick={() => {
              send("comment");
            }}
          >
            Comment
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
