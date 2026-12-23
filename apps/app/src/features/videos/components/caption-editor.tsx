import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { Play, Plus, SearchLg, Trash01, XClose } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Input } from "@vidcastx/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { Textarea } from "@vidcastx/ui/components/textarea";
import { cn } from "@vidcastx/ui/lib/utils";

import type { CaptionTrack } from "#app/features/videos/types";
import type { EditorCue } from "#app/features/videos/utils/cues";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { ErrorState } from "#app/components/error-state";
import { Notice } from "#app/components/notice";
import { TimeInput } from "#app/components/time-input";
import { useSaveCaptionCues } from "#app/features/videos/api/video-mutations";
import { captionCuesQueryOptions } from "#app/features/videos/api/video-queries";
import { activeCueIndex, cueProblem, cuesProblem, nextCue } from "#app/features/videos/utils/cues";
import { panelPlacement } from "#app/features/videos/utils/panel-placement";
import { formatClock } from "#app/lib/clock";

interface CueProps {
  cue: EditorCue;
  index: number;
  playing: boolean;
  onEdit: () => void;
}

/** A cue at rest: its times and words. A click opens it. */
function Cue({ cue, index, playing, onEdit }: CueProps) {
  return (
    <button
      type="button"
      data-playing={playing || undefined}
      className="hover:bg-accent data-playing:bg-brand-subtle focus-visible:ring-ring flex w-full flex-col gap-0.5 rounded-lg px-3 py-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset"
      onClick={onEdit}
    >
      <span className="sr-only">Edit cue {index + 1}: </span>
      <span className="text-muted-foreground tabular-nums">
        {formatClock(cue.start)} – {formatClock(cue.end)}
      </span>
      <span className="text-secondary-foreground wrap-anywhere whitespace-pre-line">{cue.text}</span>
    </button>
  );
}

interface OpenCueProps {
  cue: EditorCue;
  index: number;
  /** Shown once a save has been refused. */
  problem: string | null;
  onChange: (cue: EditorCue) => void;
  onRemove: () => void;
  onSeek: (seconds: number) => void;
}

const CUE_TIME = "w-25 font-sans";

/** The cue being edited. */
function OpenCue({ cue, index, problem, onChange, onRemove, onSeek }: OpenCueProps) {
  const which = `cue ${String(index + 1)}`;
  return (
    <div className="bg-secondary border-border flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex items-center gap-2">
        <TimeInput
          label={`Start of ${which}`}
          value={cue.start}
          className={CUE_TIME}
          onChange={(start) => {
            onChange({ ...cue, start });
          }}
        />
        <span aria-hidden className="text-muted-foreground">
          –
        </span>
        <TimeInput
          label={`End of ${which}`}
          value={cue.end}
          className={CUE_TIME}
          onChange={(end) => {
            onChange({ ...cue, end });
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="ml-auto pointer-coarse:size-11"
          aria-label={`Play from ${which}`}
          onClick={() => {
            onSeek(cue.start);
          }}
        >
          <Play />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="pointer-coarse:size-11"
          aria-label={`Delete ${which}`}
          onClick={onRemove}
        >
          <Trash01 />
        </Button>
      </div>
      <Textarea
        aria-label={`Text of ${which}`}
        aria-invalid={problem !== null}
        className="min-h-15.5"
        value={cue.text}
        onChange={(event) => {
          onChange({ ...cue, text: event.target.value });
        }}
      />
      {problem === null ? null : <p className="text-destructive text-sm">This cue {problem}.</p>}
    </div>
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
  onClose: () => void;
  className?: string;
}

function CueEditor({
  videoId,
  language,
  initial,
  currentTime,
  onSeek,
  query,
  onDirtyChange,
  reviewed,
}: Pick<CaptionEditorProps, "videoId" | "language" | "currentTime" | "onSeek"> & {
  initial: EditorCue[];
  query: string;
  onDirtyChange: (dirty: boolean) => void;
  /** Whether a person has checked the track: saving it unchanged says so too. */
  reviewed: boolean;
}) {
  const [saved, setSaved] = useState(initial);
  const [cues, setCues] = useState(initial);
  const playing = activeCueIndex(cues, currentTime);
  // Opens on the line being spoken, which is the one someone came to correct.
  const [open, setOpen] = useState(() => (playing === -1 ? null : playing));
  const [refused, setRefused] = useState<string | null>(null);
  const save = useSaveCaptionCues(videoId);
  const list = useRef<HTMLOListElement>(null);
  const dirty = cues !== saved;
  const needle = query.trim().toLocaleLowerCase();
  const shown = cues.flatMap((cue, index) =>
    needle === "" || index === open || cue.text.toLocaleLowerCase().includes(needle) ? [{ cue, index }] : [],
  );

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    const box = list.current;
    // Not while someone types in it.
    if (!box || box.contains(document.activeElement)) return;
    box.querySelector('[data-playing="true"]')?.scrollIntoView({ block: "nearest" });
  }, [playing]);

  function change(next: EditorCue[]) {
    setCues(next);
    if (refused !== null) setRefused(cuesProblem(next));
  }

  function submit() {
    const problem = cuesProblem(cues);
    setRefused(problem);
    if (problem) {
      const wrong = cues.findIndex((cue) => cueProblem(cue) !== null);
      if (wrong !== -1) setOpen(wrong);
      return;
    }
    const next = cues.map((cue) => ({ ...cue, text: cue.text.trim() }));
    save.mutate(
      { language, cues: next },
      {
        onSuccess: () => {
          setSaved(next);
          // What was typed while the save was on its way stays, and is still to be saved.
          setCues((current) => (current === cues ? next : current));
        },
      },
    );
  }

  return (
    <>
      {refused === null ? null : (
        <div className="px-3 pt-3">
          <Notice kind="error" title={refused} />
        </div>
      )}
      {shown.length === 0 ? (
        <p className="text-muted-foreground flex-1 px-6 py-6 text-sm">
          {cues.length === 0 ? "No cues yet. Add the first one." : `No cue has “${query.trim()}”.`}
        </p>
      ) : (
        <ol ref={list} aria-label="Cues" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-3">
          {shown.map(({ cue, index }) => (
            // Cues have no ID; the position is the identity while editing.
            <li key={index} className="[contain-intrinsic-size:auto_5rem] [content-visibility:auto]">
              {index === open ? (
                <OpenCue
                  cue={cue}
                  index={index}
                  problem={refused === null ? null : cueProblem(cue)}
                  onSeek={onSeek}
                  onChange={(next) => {
                    change(cues.map((existing, at) => (at === index ? next : existing)));
                  }}
                  onRemove={() => {
                    setOpen(null);
                    change(cues.filter((_, at) => at !== index));
                  }}
                />
              ) : (
                <Cue
                  cue={cue}
                  index={index}
                  playing={index === playing}
                  onEdit={() => {
                    setOpen(index);
                  }}
                />
              )}
            </li>
          ))}
        </ol>
      )}
      <div className="border-border flex flex-col gap-2 border-t p-3">
        <p className="text-muted-foreground text-xs">Saved captions count as reviewed.</p>
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            className="pointer-coarse:h-11"
            onClick={() => {
              // After the open cue, else at the end.
              const at = open ?? cues.length - 1;
              const added = nextCue(cues.slice(0, at + 1), open === null ? currentTime : 0);
              change(cues.toSpliced(at + 1, 0, added));
              setOpen(at + 1);
            }}
          >
            <Plus />
            Add cue
          </Button>
          <Button
            type="button"
            className="pointer-coarse:h-11"
            disabled={(!dirty && reviewed) || save.isPending}
            onClick={submit}
          >
            {save.isPending ? <Spinner /> : null}
            Save captions
          </Button>
        </div>
      </div>
    </>
  );
}

/** Edits one caption track's cues in the panel beside the player (MKT-10). */
export function CaptionEditor({
  orgId,
  videoId,
  tracks,
  language,
  onLanguageChange,
  currentTime,
  onSeek,
  onClose,
  className,
}: CaptionEditorProps) {
  const cues = useQuery(captionCuesQueryOptions(orgId, videoId, language));
  const [dirty, setDirty] = useState(false);
  const [closing, setClosing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  // Changing the page's tab keeps the editor; only leaving the page would drop what was typed.
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => dirty && current.pathname !== next.pathname,
    enableBeforeUnload: () => dirty,
    disabled: !dirty,
    withResolver: true,
  });

  const panel = useRef<HTMLElement>(null);

  // It takes the place of what opened it, so focus comes here and not to the top of the page.
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section
      ref={panel}
      tabIndex={-1}
      aria-label="Edit captions"
      className={cn(panelPlacement(true), "border-border rounded-xl border outline-none", className)}
    >
      <div className="border-border flex flex-col gap-2 border-b p-3">
        <div className="flex items-center gap-1 pl-3">
          <h2 className="text-foreground min-w-0 flex-1 text-base font-semibold">Edit captions</h2>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="pointer-coarse:size-11"
            aria-label="Find in captions"
            aria-pressed={searching}
            onClick={() => {
              setSearching(!searching);
              setQuery("");
            }}
          >
            <SearchLg />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="pointer-coarse:size-11"
            aria-label="Close the caption editor"
            onClick={() => {
              if (dirty) setClosing(true);
              else onClose();
            }}
          >
            <XClose />
          </Button>
        </div>
        <NativeSelect
          aria-label="Caption track"
          className="w-full"
          value={language}
          // Another track would drop what was typed: save or close first.
          disabled={dirty}
          onChange={(event) => {
            onLanguageChange(event.target.value);
          }}
        >
          {tracks.map((item) => (
            <NativeSelectOption key={item.language} value={item.language}>
              {item.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {searching ? (
          <Input
            autoFocus
            type="search"
            aria-label="Words to find"
            placeholder="Find in captions"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
        ) : null}
      </div>
      {cues.isPending ? <Skeleton className="m-3 h-40" /> : null}
      {cues.isLoadingError ? (
        <ErrorState
          title="The captions could not be loaded"
          error={cues.error}
          onRetry={() => {
            void cues.refetch();
          }}
        />
      ) : null}
      {cues.data ? (
        <CueEditor
          key={language}
          videoId={videoId}
          language={language}
          initial={cues.data.cues}
          currentTime={currentTime}
          onSeek={onSeek}
          query={query}
          onDirtyChange={setDirty}
          reviewed={tracks.find((item) => item.language === language)?.reviewed ?? false}
        />
      ) : null}
      <ConfirmDialog
        open={closing || blocker.status === "blocked"}
        onOpenChange={(next) => {
          if (next) return;
          setClosing(false);
          blocker.reset?.();
        }}
        title="Leave without saving?"
        description="Your changes to this video are lost."
        cancelLabel="Keep editing"
        confirmLabel="Leave"
        destructive
        onConfirm={() => {
          if (closing) {
            setDirty(false);
            onClose();
          }
          blocker.proceed?.();
        }}
      />
    </section>
  );
}
