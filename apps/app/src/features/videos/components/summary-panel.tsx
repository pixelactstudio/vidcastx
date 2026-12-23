import type { ReactNode } from "react";

import { Badge } from "@vidcastx/ui/components/badge";

import type { VideoInsights } from "#app/features/videos/types";
import { CodeBlock } from "#app/components/code-block";
import { Fact, FactList } from "#app/components/facts";
import { extractionEntries } from "#app/features/videos/utils/extraction";

interface SummaryPanelProps {
  summary: VideoInsights["summary"];
  aiTags: VideoInsights["aiTags"];
  extraction: VideoInsights["extraction"];
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-foreground text-sm font-semibold">{title}</h3>
      {children}
    </div>
  );
}

function Tags({ tags }: { tags: string[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {tags.map((tag) => (
        <Badge key={tag} variant="outline" size="md">
          {tag}
        </Badge>
      ))}
    </div>
  );
}

/** The answers to the organization's own question, field by field; nested ones as JSON. */
function Answers({ extraction }: { extraction: Record<string, unknown> }) {
  const entries = extractionEntries(extraction);
  const nested = entries.filter((entry) => entry.kind === "json");
  return (
    <Part title="Answers to your question">
      <FactList labelWidth={96}>
        {entries
          .filter((entry) => entry.kind === "text")
          .map((entry) => (
            <Fact key={entry.key} label={entry.label}>
              <span className="whitespace-pre-line">{entry.text}</span>
            </Fact>
          ))}
      </FactList>
      {nested.map((entry) => (
        <CodeBlock key={entry.key} header={entry.label} code={entry.text} />
      ))}
    </Part>
  );
}

export function SummaryPanel({ summary, aiTags, extraction }: SummaryPanelProps) {
  return (
    <div className="text-secondary-foreground flex flex-col gap-6 text-sm">
      {summary ? (
        <>
          <div className="flex flex-col gap-2">
            <p className="text-foreground font-medium">{summary.short}</p>
            <p className="whitespace-pre-line">{summary.text}</p>
          </div>
          {summary.keyPoints.length > 0 ? (
            <Part title="Key points">
              <ul className="marker:text-quaternary ml-4 flex list-disc flex-col gap-2">
                {summary.keyPoints.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </Part>
          ) : null}
          {summary.topics.length > 0 ? (
            <Part title="Topics">
              <Tags tags={summary.topics} />
            </Part>
          ) : null}
        </>
      ) : null}
      {aiTags.length > 0 ? (
        <Part title="Tags from the AI">
          <Tags tags={aiTags} />
        </Part>
      ) : null}
      {extraction ? <Answers extraction={extraction} /> : null}
    </div>
  );
}
