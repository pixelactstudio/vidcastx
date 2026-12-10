import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Play, Plus, Trash2, X } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Input } from "@vidcastx/ui/components/input";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Textarea } from "@vidcastx/ui/components/textarea";

import type { EditorCue } from "#app/features/videos/utils/cues";
import { ErrorState } from "#app/components/error-state";
import { FormError } from "#app/components/form/form-error";
import { useSaveCaptionCues } from "#app/features/videos/api/video-mutations";
import { captionCuesQueryOptions } from "#app/features/videos/api/video-queries";
import {
  activeCueIndex,
  cuesProblem,
  formatCueClock,
  nextCue,
  parseCueClock,
} from "#app/features/videos/utils/cues";
import { errorMessage } from "#app/lib/api-error";

interface CaptionEditorProps {
  orgId: string;
  videoId: string;
  language: string;
  /** Where the player is, in seconds: the cue playing now is highlighted and kept in view. */
  currentTime: number;
  onSeek: (seconds: number) => void;
  onClose: () => void;
}

/** A time field that accepts `m:ss.mmm` or seconds and commits on blur. */
function CueTimeInput({ label, value, onChange }: { label: string; value: number; onChange: (next: number) => void }) {
  const [text, setText] = useState(formatCueClock(value));
  useEffect(() => {
    setText(formatCueClock(value));
  }, [value]);
  return (
    <Input
      aria-label={label}
      className="h-7 w-24 font-mono text-xs tabular-nums"
      value={text}
      onChange={(event) => {
        setText(event.target.value);
      }}
      onBlur={() => {
        const parsed = parseCueClock(text);
        if (parsed === null) setText(formatCueClock(value));
        else onChange(parsed);
      }}
    />
  );
}

interface CueRowProps {
  cue: EditorCue;
  index: number;
  active: boolean;
  onChange: (cue: EditorCue) => void;
  onRemove: () => void;
  onSeek: (seconds: number) => void;
}

function CueRow({ cue, index, active, onChange, onRemove, onSeek }: CueRowProps) {
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (active) row.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  const which = `cue ${String(index + 1)}`;
  return (
    <li
      ref={row}
      data-active={active || undefined}
      className="data-active:bg-muted flex flex-col gap-1.5 border-b px-2 py-2 last:border-b-0"
    >
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={`Play from ${which}`}
          onClick={() => {
            onSeek(cue.start);
          }}
        >
          <Play />
        </Button>
        <CueTimeInput
          label={`Start of ${which}`}
          value={cue.start}
          onChange={(start) => {
            onChange({ ...cue, start });
          }}
        />
        <span className="text-muted-foreground text-xs">→</span>
        <CueTimeInput
          label={`End of ${which}`}
          value={cue.end}
          onChange={(end) => {
            onChange({ ...cue, end });
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="ml-auto"
          aria-label={`Delete ${which}`}
          onClick={onRemove}
        >
          <Trash2 />
        </Button>
      </div>
      <Textarea
        aria-label={`Text of ${which}`}
        className="min-h-12 text-xs"
        value={cue.text}
        onChange={(event) => {
          onChange({ ...cue, text: event.target.value });
        }}
      />
    </li>
  );
}

function CueList({
  videoId,
  language,
  initial,
  currentTime,
  onSeek,
  onClose,
}: Omit<CaptionEditorProps, "orgId"> & { initial: EditorCue[] }) {
  const [cues, setCues] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const save = useSaveCaptionCues(videoId);
  const active = activeCueIndex(cues, currentTime);
  const dirty = cues !== initial;

  const replace = (index: number, cue: EditorCue) => {
    setCues((current) => current.map((existing, at) => (at === index ? cue : existing)));
  };

  return (
    <div className="flex flex-col gap-3">
      <ol className="max-h-[28rem] overflow-y-auto border" aria-label="Cues">
        {cues.map((cue, index) => (
          <CueRow
            // Cues have no ID; the position is the identity while editing.
            key={index}
            cue={cue}
            index={index}
            active={index === active}
            onSeek={onSeek}
            onChange={(next) => {
              replace(index, next);
            }}
            onRemove={() => {
              setCues((current) => current.filter((_, at) => at !== index));
            }}
          />
        ))}
      </ol>
      <FormError message={error} />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setCues((current) => [...current, nextCue(current, currentTime)]);
          }}
        >
          <Plus />
          Add cue
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!dirty || save.isPending}
          onClick={() => {
            const problem = cuesProblem(cues);
            setError(problem);
            if (problem) return;
            save.mutate(
              { language, cues: cues.map((cue) => ({ ...cue, text: cue.text.trim() })) },
              {
                onSuccess: onClose,
                onError: (failure) => {
                  setError(errorMessage(failure, "Could not save the captions"));
                },
              },
            );
          }}
        >
          {save.isPending ? "Saving..." : "Save captions"}
        </Button>
        <span className="text-muted-foreground text-[11px]">Saved captions count as reviewed.</span>
      </div>
    </div>
  );
}

/** Edits one caption track's cues next to the player: the cue playing now is highlighted (MKT-10). */
export function CaptionEditor(props: CaptionEditorProps) {
  const { orgId, videoId, language, onClose } = props;
  const cues = useQuery(captionCuesQueryOptions(orgId, videoId, language));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Edit captions{cues.data ? `: ${cues.data.label}` : ""}</CardTitle>
        <CardDescription>Times are minutes:seconds. Play a cue to check it against the video.</CardDescription>
        <CardAction>
          <Button variant="ghost" size="icon-sm" aria-label="Close the caption editor" onClick={onClose}>
            <X />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {cues.isPending ? <Skeleton className="h-40 w-full" /> : null}
        {cues.isError ? (
          <ErrorState
            title="Could not load the captions"
            error={cues.error}
            onRetry={() => {
              void cues.refetch();
            }}
          />
        ) : null}
        {cues.data ? <CueList {...props} initial={cues.data.cues} /> : null}
      </CardContent>
    </Card>
  );
}
