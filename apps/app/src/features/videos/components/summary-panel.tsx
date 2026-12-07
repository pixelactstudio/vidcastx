import { Badge } from "@vidcastx/ui/components/badge";

import type { VideoInsights } from "#app/features/videos/types";

export function SummaryPanel({ summary }: { summary: VideoInsights["summary"] }) {
  if (!summary) return <p className="text-muted-foreground text-xs">No summary yet.</p>;

  return (
    <div className="flex flex-col gap-4 text-xs/relaxed">
      <p className="font-medium">{summary.short}</p>
      <p className="whitespace-pre-line">{summary.text}</p>
      {summary.keyPoints.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h3 className="font-medium">Key points</h3>
          <ul className="ml-4 list-disc">
            {summary.keyPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {summary.topics.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {summary.topics.map((topic) => (
            <Badge key={topic} variant="outline">
              {topic}
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
}
