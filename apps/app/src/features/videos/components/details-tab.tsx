import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle, ChevronDown, Pencil01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import type { CaptionTrack, VideoDetail } from "#app/features/videos/types";
import { Fact, FactId, FactList } from "#app/components/facts";
import { LocalDate } from "#app/components/local-date";
import { Section } from "#app/components/section";
import { useActiveOrg, useCanEdit } from "#app/features/organizations";
import { captionsQueryOptions } from "#app/features/videos/api/video-queries";
import { CallsToAction } from "#app/features/videos/components/calls-to-action";
import { VideoDetailsForm } from "#app/features/videos/components/video-details-form";
import { CAPTION_LABELS } from "#app/features/videos/utils/accessibility";
import { metadataToText } from "#app/features/videos/utils/labels";
import { formatDuration } from "#app/lib/format";

const AUDIO_DESCRIPTION = { included: "Included", not_needed: "Not needed" } as const;

/** More than four lines folds away behind "Show more". */
function Description({ text }: { text: string | null }) {
  const id = useId();
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);

  useEffect(() => {
    const node = paragraph.current;
    if (node) setLong(node.scrollHeight > node.clientHeight);
  }, [text]);

  if (!text) return <p className="text-muted-foreground text-sm">No description.</p>;
  return (
    <div className="flex max-w-150 flex-col items-start gap-2">
      <p
        id={id}
        ref={paragraph}
        className={cn("text-secondary-foreground text-sm wrap-anywhere whitespace-pre-line", !open && "line-clamp-4")}
      >
        {text}
      </p>
      {long ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-3.5"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            setOpen(!open);
          }}
        >
          {open ? "Show less" : "Show more"}
          <ChevronDown className={cn(open && "rotate-180")} />
        </Button>
      ) : null}
    </div>
  );
}

/** The caption languages by name; a short word for many, and for few where there is no room. */
function CaptionNames({ tracks }: { tracks: CaptionTrack[] }) {
  const [first] = tracks;
  if (!first) return "None";
  if (tracks.length > 4) return `${String(tracks.length)} languages`;
  const all = tracks.map((track) => track.label).join(", ");
  if (tracks.length === 1) return all;
  return (
    <>
      <span className="md:max-xl:hidden">{all}</span>
      <span className="hidden md:max-xl:inline">
        {first.label} and {tracks.length - 1} more
      </span>
    </>
  );
}

function Accessibility({ accessibility }: { accessibility: VideoDetail["accessibility"] }) {
  if (!accessibility.complete) return CAPTION_LABELS[accessibility.captions];
  return (
    // Inline, so the row lines up on the word and not on the icon.
    <span>
      <CheckCircle aria-hidden className="text-success mr-1.5 inline size-4 align-text-bottom" />
      Accessible
    </span>
  );
}

const NONE = "–";

function dateFact(value: Date) {
  return <LocalDate value={value} />;
}

function Facts({ video }: { video: VideoDetail }) {
  const { id: orgId } = useActiveOrg();
  const captions = useQuery(captionsQueryOptions(orgId, video.id));
  const left: [string, ReactNode][] = [
    ["Duration", video.duration === null ? NONE : formatDuration(video.duration)],
    ["Resolution", video.resolution ?? NONE],
    ["Aspect ratio", video.aspectRatio ?? NONE],
    ["Created", dateFact(video.createdAt)],
    ["Updated", dateFact(video.updatedAt)],
  ];
  const right: [string, ReactNode][] = [
    ["Captions", captions.data ? <CaptionNames tracks={captions.data.captions} /> : NONE],
    ["Audio description", video.audioDescription ? AUDIO_DESCRIPTION[video.audioDescription] : "Not stated"],
    ["Accessibility", <Accessibility key="accessibility" accessibility={video.accessibility} />],
    ["External ID", video.externalId ? <FactId value={video.externalId} label="Copy external ID" /> : NONE],
    ["Video ID", <FactId key="id" value={video.id} label="Copy video ID" />],
  ];

  return (
    <div className="border-border grid gap-x-10 gap-y-3 md:grid-cols-2 md:border-t md:pt-5.5">
      {[left, right].map((facts, column) => (
        <FactList key={column} labelWidth={124}>
          {facts.map(([label, value]) => (
            <Fact key={label} label={label}>
              {value}
            </Fact>
          ))}
        </FactList>
      ))}
    </div>
  );
}

/** What the caller's own app keeps with the video; nothing to show when it keeps nothing. */
function OwnData({ video }: { video: VideoDetail }) {
  const metadata = metadataToText(video.metadata);
  if (!video.passthrough && metadata === "") return null;
  return (
    <Section title="Your own data" description="Comes back in the API and in webhooks. Viewers never see it.">
      <FactList labelWidth={124}>
        {video.passthrough ? (
          <Fact label="Passthrough">
            <code className="font-mono whitespace-pre-wrap">{video.passthrough}</code>
          </Fact>
        ) : null}
        {metadata === "" ? null : (
          <Fact label="Metadata">
            <code className="font-mono whitespace-pre-wrap">{metadata}</code>
          </Fact>
        )}
      </FactList>
    </Section>
  );
}

interface DetailsTabProps {
  video: VideoDetail;
  editable: boolean;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
}

/** What the video is, read first; "Edit details" turns it into a form. */
export function DetailsTab({ video, editable, editing, onEditingChange }: DetailsTabProps) {
  const teammate = useCanEdit();
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(editing);

  useEffect(() => {
    if (wasEditing.current && !editing) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  if (editing && editable) {
    return (
      <VideoDetailsForm
        key={video.id}
        video={video}
        onDone={() => {
          onEditingChange(false);
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <Section
        title="About this video"
        actions={
          editable ? (
            <Button
              ref={editButton}
              variant="outline"
              onClick={() => {
                onEditingChange(true);
              }}
            >
              <Pencil01 />
              Edit details
            </Button>
          ) : null
        }
      >
        <Description text={video.description} />
        {video.tags.length > 0 ? (
          <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
            {video.tags.map((tag) => (
              <li key={tag}>
                <Badge variant="outline" size="md" className="bg-secondary px-2 shadow-none">
                  {tag}
                </Badge>
              </li>
            ))}
          </ul>
        ) : null}
        <Facts video={video} />
      </Section>
      {video.deletedAt ? null : <CallsToAction videoId={video.id} editable={editable} />}
      {teammate ? <OwnData video={video} /> : null}
    </div>
  );
}
