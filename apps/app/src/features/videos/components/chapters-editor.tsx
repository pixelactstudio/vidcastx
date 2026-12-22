import { useState } from "react";
import { Plus, XClose } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Input } from "@vidcastx/ui/components/input";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { ChapterInput } from "#app/features/videos/api/video-editing";
import { FormError } from "#app/components/form/form-error";
import { TimeInput } from "#app/components/time-input";
import { useSaveChapters } from "#app/features/videos/api/video-editing";
import { chaptersProblem, sortedChapters } from "#app/features/videos/utils/chapters";
import { errorMessage } from "#app/lib/api-error";

interface ChaptersEditorProps {
  videoId: string;
  chapters: readonly ChapterInput[];
  duration: number | null;
  /** A new chapter starts where the player is. */
  currentTime: number;
  onDone: () => void;
}

/** Renames, moves, adds and removes chapters. Saving sorts them by their start. */
export function ChaptersEditor({ videoId, chapters, duration, currentTime, onDone }: ChaptersEditorProps) {
  const save = useSaveChapters(videoId);
  const [rows, setRows] = useState<ChapterInput[]>(() => chapters.map(({ start, title }) => ({ start, title })));
  const [error, setError] = useState<string | null>(null);

  const change = (index: number, patch: Partial<ChapterInput>) => {
    setRows((current) => current.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  };

  return (
    <form
      className="flex flex-col gap-3 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        const next = sortedChapters(rows);
        const problem = chaptersProblem(next, duration);
        setError(problem);
        if (problem) return;
        save.mutate(next, {
          onSuccess: onDone,
          onError: (failure) => {
            setError(errorMessage(failure, "Could not save the chapters"));
          },
        });
      }}
    >
      <ol aria-label="Chapters" className="flex max-h-80 flex-col gap-2 overflow-y-auto p-1">
        {rows.map((row, index) => {
          const which = `chapter ${String(index + 1)}`;
          return (
            // Chapters have no ID; the position is the identity while editing.
            <li key={index} className="flex items-center gap-2">
              <TimeInput
                label={`Start of ${which}`}
                className="w-24 px-2 text-xs"
                value={row.start}
                onChange={(start) => {
                  change(index, { start });
                }}
              />
              <Input
                aria-label={`Title of ${which}`}
                className="min-w-0 flex-1"
                value={row.title}
                onChange={(event) => {
                  change(index, { title: event.target.value });
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-quaternary"
                aria-label={`Remove ${which}`}
                onClick={() => {
                  setRows((current) => current.filter((_, at) => at !== index));
                }}
              >
                <XClose />
              </Button>
            </li>
          );
        })}
      </ol>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="self-start"
        onClick={() => {
          setRows((current) => [...current, { start: current.length === 0 ? 0 : currentTime, title: "" }]);
        }}
      >
        <Plus />
        Add a chapter here
      </Button>
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={save.isPending}>
          {save.isPending ? <Spinner /> : null}
          Save chapters
        </Button>
      </div>
    </form>
  );
}
