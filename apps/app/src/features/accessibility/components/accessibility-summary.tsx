import { useId } from "react";

import { Progress, ProgressLabel, ProgressValue } from "@vidcastx/ui/components/progress";

import type { AccessibilityReport } from "#app/features/accessibility/api/accessibility-queries";

const ofTotal = (count: number, total: number) =>
  `${count.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`;

function Share({ label, count, total }: { label: string; count: number; total: number }) {
  const text = ofTotal(count, total);
  return (
    <Progress value={count} max={total} getAriaValueText={() => text} className="content-start gap-2">
      <ProgressLabel>{label}</ProgressLabel>
      <ProgressValue>{() => text}</ProgressValue>
    </Progress>
  );
}

/** How many ready videos are accessible, and how far each of the three things they need has come. */
export function AccessibilitySummary({ report }: { report: AccessibilityReport }) {
  const id = useId();
  const { total, complete } = report;
  const share = ofTotal(complete, total);
  return (
    <section aria-labelledby={id} className="border-border flex flex-col gap-4 rounded-xl border p-4 md:p-6">
      <h2 id={id} className="text-foreground text-2xl font-semibold tabular-nums">
        {share} ready {total === 1 ? "video is" : "videos are"} accessible
      </h2>
      <Progress aria-labelledby={id} value={complete} max={total} getAriaValueText={() => share} />
      <p className="text-muted-foreground text-sm">
        Accessible means captions a person reviewed and a stated audio description: what WCAG 2.2 AA asks of recorded
        video.
      </p>
      <div className="border-border grid gap-4 border-t pt-4 lg:grid-cols-3 lg:gap-8">
        <Share label="Reviewed captions" count={report.captions.reviewed} total={total} />
        <Share label="Transcript" count={report.transcript} total={total} />
        <Share label="Audio description stated" count={report.audioDescriptionStated} total={total} />
      </div>
    </section>
  );
}
