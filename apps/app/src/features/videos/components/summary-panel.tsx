import { Badge } from "@vidcastx/ui/components/badge";

import type { VideoInsights } from "#app/features/videos/types";
import { extractionEntries } from "#app/features/videos/utils/extraction";

interface SummaryPanelProps {
  summary: VideoInsights["summary"];
  aiTags: VideoInsights["aiTags"];
  extraction: VideoInsights["extraction"];
}

function AiTags({ tags }: { tags: string[] }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="font-medium">AI tags</h3>
      <div className="flex flex-wrap gap-1">
        {tags.map((tag) => (
          <Badge key={tag} variant="secondary">
            {tag}
          </Badge>
        ))}
      </div>
    </div>
  );
}

function Extraction({ extraction }: { extraction: Record<string, unknown> }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="font-medium">Extraction</h3>
      <dl className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-x-3 gap-y-1">
        {extractionEntries(extraction).map((entry) => (
          <div key={entry.key} className="contents">
            <dt className="text-muted-foreground truncate">{entry.key}</dt>
            <dd className="min-w-0">
              {entry.kind === "text" ? (
                <span className="whitespace-pre-line">{entry.text}</span>
              ) : (
                <pre className="bg-muted overflow-x-auto rounded p-2 font-mono text-[11px]">{entry.text}</pre>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function SummaryPanel({ summary, aiTags, extraction }: SummaryPanelProps) {
  const hasExtras = aiTags.length > 0 || extraction !== null;
  if (!summary && !hasExtras) return <p className="text-muted-foreground text-xs">No summary yet.</p>;

  return (
    <div className="flex flex-col gap-4 text-xs/relaxed">
      {summary ? (
        <>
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
        </>
      ) : (
        <p className="text-muted-foreground">No summary yet.</p>
      )}
      {aiTags.length > 0 ? <AiTags tags={aiTags} /> : null}
      {extraction ? <Extraction extraction={extraction} /> : null}
    </div>
  );
}
