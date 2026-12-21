import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, Send } from "lucide-react";

import { Avatar, AvatarFallback } from "@vidcastx/ui/components/avatar";
import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Textarea } from "@vidcastx/ui/components/textarea";

import type { ReviewStatus } from "#app/features/videos/utils/review";
import { LocalDate } from "#app/components/local-date";
import { useReviewStep } from "#app/features/videos/api/video-mutations";
import { reviewQueryOptions } from "#app/features/videos/api/video-queries";
import { REVIEW_STATUS_LABELS } from "#app/features/videos/utils/review";
import { initialsOf } from "#app/lib/initials";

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
            <Badge variant={status === "approved" ? "success" : "outline"}>{REVIEW_STATUS_LABELS[status]}</Badge>
          ) : null}
        </CardTitle>
        <CardDescription>Ask a teammate to check the video before it goes public.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {review.data && review.data.events.length > 0 ? (
          <ol aria-label="Review history" className="flex flex-col gap-3 text-sm">
            {review.data.events.map((event) => (
              <li key={event.id} className="flex flex-col gap-2">
                <div className="bg-secondary flex items-center gap-2.5 rounded-lg border px-3 py-2">
                  <Avatar size="sm">
                    <AvatarFallback>{initialsOf(event.actorName ?? "?")}</AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{event.actorName ?? "Someone"}</span> {ACTION_LABELS[event.action]} ·{" "}
                    <LocalDate value={event.createdAt} />
                  </span>
                  {event.action === "approved" ? (
                    <CircleCheck aria-hidden className="text-success size-4 shrink-0" />
                  ) : null}
                </div>
                {event.comment ? (
                  <p className="text-muted-foreground whitespace-pre-wrap">{event.comment}</p>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-muted-foreground text-sm">No review yet.</p>
        )}
        <Textarea
          aria-label="Review comment"
          placeholder="Add a comment"
          className="min-h-14 text-sm"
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
              <Send />
              {status ? "Request another review" : "Ask for review"}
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
