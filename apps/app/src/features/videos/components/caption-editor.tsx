import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DotsHorizontal, Download01, Play, Plus, SearchLg, Trash01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Card } from "@vidcastx/ui/components/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Input } from "@vidcastx/ui/components/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@vidcastx/ui/components/input-group";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { cn } from "@vidcastx/ui/lib/utils";

import type { CaptionTrack } from "#app/features/videos/types";
import type { EditorCue } from "#app/features/videos/utils/cues";
import { ErrorState } from "#app/components/error-state";
import { FormError } from "#app/components/form/form-error";
import { RelativeDate } from "#app/components/relative-date";
import { TimeInput } from "#app/components/time-input";
import { useDownloadCaptions, useSaveCaptionCues } from "#app/features/videos/api/video-mutations";
import { captionCuesQueryOptions } from "#app/features/videos/api/video-queries";
import { activeCueIndex, cuesProblem, nextCue } from "#app/features/videos/utils/cues";
import { errorMessage } from "#app/lib/api-error";

interface CueRowProps {
  cue: EditorCue;
  index: number;
  active: boolean;
  onChange: (cue: EditorCue) => void;
  onRemove: () => void;
  onAddAfter: () => void;
  onSeek: (seconds: number) => void;
}

const CUE_TIME = "h-5 w-28 rounded-xs border-transparent bg-transparent px-1 text-xs shadow-none dark:bg-transparent";

function CueRow({ cue, index, active, onChange, onRemove, onAddAfter, onSeek }: CueRowProps) {
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (active) row.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  const which = `cue ${String(index + 1)}`;
  return (
    <li
      ref={row}
      data-active={active || undefined}
      className="data-active:bg-brand-subtle flex items-center gap-3 border-b px-5 py-2.5 [contain-intrinsic-size:auto_3.75rem] [content-visibility:auto] last:border-b-0"
    >
      <span className="text-quaternary w-7 shrink-0 font-mono text-xs tabular-nums">{index + 1}</span>
      <div className="flex shrink-0 flex-col">
        <TimeInput
          label={`Start of ${which}`}
          value={cue.start}
          className={cn(CUE_TIME, active && "text-brand-secondary")}
          onChange={(start) => {
            onChange({ ...cue, start });
          }}
        />
        <TimeInput
          label={`End of ${which}`}
          value={cue.end}
          className={cn(CUE_TIME, "text-muted-foreground")}
          onChange={(end) => {
            onChange({ ...cue, end });
          }}
        />
      </div>
      {/* A cue can break its line on purpose; a one-line box would drop the break. */}
      {cue.text.includes("\n") ? (
        <textarea
          aria-label={`Text of ${which}`}
          rows={cue.text.split("\n").length}
          className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/20 min-w-0 flex-1 resize-none rounded-md border px-3 py-1.5 text-sm shadow-xs outline-none focus-visible:ring-4"
          value={cue.text}
          onChange={(event) => {
            onChange({ ...cue, text: event.target.value });
          }}
        />
      ) : (
        <Input
          aria-label={`Text of ${which}`}
          className={cn("min-w-0 flex-1", active && "border-primary")}
          value={cue.text}
          onChange={(event) => {
            onChange({ ...cue, text: event.target.value });
          }}
        />
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-quaternary"
              aria-label={`Actions for ${which}`}
            />
          }
        >
          <DotsHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={() => {
              onSeek(cue.start);
            }}
          >
            <Play />
            Play from here
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onAddAfter}>
            <Plus />
            Add a cue after
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={onRemove}>
            <Trash01 />
            Delete cue
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

interface CaptionEditorProps {
  orgId: string;
  videoId: string;
  tracks: CaptionTrack[];
  /** The track on screen. */
  language: string;
  onLanguageChange: (language: string) => void;
  /** Where the player is, in seconds: the cue playing now is highlighted and kept in view. */
  currentTime: number;
  onSeek: (seconds: number) => void;
}

function CueEditor({
  videoId,
  tracks,
  language,
  onLanguageChange,
  initial,
  currentTime,
  onSeek,
}: Omit<CaptionEditorProps, "orgId"> & { initial: EditorCue[] }) {
  const [saved, setSaved] = useState(initial);
  const [cues, setCues] = useState(initial);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = useSaveCaptionCues(videoId);
  const download = useDownloadCaptions(videoId);
  const active = activeCueIndex(cues, currentTime);
  const dirty = cues !== saved;
  const track = tracks.find((item) => item.language === language);
  const needle = query.trim().toLowerCase();
  const shown = cues.flatMap((cue, index) =>
    needle === "" || cue.text.toLowerCase().includes(needle) ? [{ cue, index }] : [],
  );

  function submit() {
    const problem = cuesProblem(cues);
    setError(problem);
    if (problem) return;
    const next = cues.map((cue) => ({ ...cue, text: cue.text.trim() }));
    save.mutate(
      { language, cues: next },
      {
        onSuccess: () => {
          setSaved(next);
          setCues(next);
        },
        onError: (failure) => {
          setError(errorMessage(failure, "Could not save the captions"));
        },
      },
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
        <NativeSelect
          aria-label="Caption track"
          className="min-w-40 flex-1"
          value={language}
          // Another track would drop what was typed: save or discard first.
          disabled={dirty}
          onChange={(event) => {
            onLanguageChange(event.target.value);
          }}
        >
          {tracks.map((item) => (
            <NativeSelectOption key={item.language} value={item.language}>
              {[item.label, item.source === "generated" && "auto", item.default && "default"]
                .filter(Boolean)
                .join(" · ")}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <InputGroup className="w-44">
          <InputGroupAddon>
            <SearchLg />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Find in captions"
            placeholder="Find in captions"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
        </InputGroup>
        {dirty ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setCues(saved);
              setError(null);
            }}
          >
            Discard
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            disabled={download.isPending}
            onClick={() => {
              download.mutate({ language, format: "vtt" });
            }}
          >
            <Download01 />
            Download .vtt
          </Button>
        )}
        <Button type="button" disabled={!dirty || save.isPending} onClick={submit}>
          {save.isPending ? <Spinner /> : null}
          Save captions
        </Button>
      </div>
      {error ? (
        <div className="border-b px-5 py-3">
          <FormError message={error} />
        </div>
      ) : null}
      {shown.length === 0 ? (
        <p className="text-muted-foreground px-5 py-6 text-sm">
          {cues.length === 0 ? "No cues yet. Add the first one." : `No cue contains "${query.trim()}".`}
        </p>
      ) : (
        <ol className="max-h-[26rem] overflow-y-auto" aria-label="Cues">
          {shown.map(({ cue, index }) => (
            <CueRow
              // Cues have no ID; the position is the identity while editing.
              key={index}
              cue={cue}
              index={index}
              active={index === active}
              onSeek={onSeek}
              onChange={(next) => {
                setCues((current) => current.map((existing, at) => (at === index ? next : existing)));
              }}
              onRemove={() => {
                setCues((current) => current.filter((_, at) => at !== index));
              }}
              onAddAfter={() => {
                setCues((current) => current.toSpliced(index + 1, 0, nextCue(current.slice(0, index + 1), 0)));
              }}
            />
          ))}
        </ol>
      )}
      <div className="flex items-center justify-between gap-3 border-t px-5 py-2.5">
        <span className="text-muted-foreground text-xs">
          {cues.length} {cues.length === 1 ? "cue" : "cues"}
          {track ? (
            <>
              {" "}
              · edited <RelativeDate value={track.updatedAt} />
            </>
          ) : null}{" "}
          · saved captions count as reviewed
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setQuery("");
            setCues((current) => [...current, nextCue(current, currentTime)]);
          }}
        >
          <Plus />
          Add cue
        </Button>
      </div>
    </>
  );
}

/** Edits one caption track's cues under the player: the cue playing now is highlighted (MKT-10). */
export function CaptionEditor({ orgId, ...props }: CaptionEditorProps) {
  const cues = useQuery(captionCuesQueryOptions(orgId, props.videoId, props.language));

  return (
    <Card className="gap-0 py-0">
      {cues.isPending ? <Skeleton className="m-5 h-40" /> : null}
      {cues.isError ? (
        <ErrorState
          title="Could not load the captions"
          error={cues.error}
          onRetry={() => {
            void cues.refetch();
          }}
        />
      ) : null}
      {cues.data ? <CueEditor key={props.language} {...props} initial={cues.data.cues} /> : null}
    </Card>
  );
}
