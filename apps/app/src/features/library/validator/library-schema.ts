import { z } from "zod";

import { validateUploadFile } from "#app/features/uploads";

export const FolderNameSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(60, "Use at most 60 characters"),
});

/** Fields a new video may carry besides its file or link; the API checks the same limits. */
const VideoExtrasSchema = z.object({
  title: z.string().trim().max(200, "Use at most 200 characters"),
  folderId: z.string().nullable(),
  visibility: z.enum(["private", "public"]),
  description: z.string().max(5000, "Use at most 5000 characters"),
  externalId: z.string().trim().max(128, "Use at most 128 characters"),
  passthrough: z.string().max(1000, "Use at most 1000 characters"),
});

/** Whether `value` is an absolute http(s) link, the only kind the API fetches. */
function isHttpUrl(value: string): boolean {
  return URL.canParse(value) && ["http:", "https:"].includes(new URL(value).protocol);
}

function checkFiles(files: File[], context: z.RefinementCtx) {
  if (files.length === 0) {
    context.addIssue({ code: "custom", path: ["files"], message: "Choose a video file" });
    return;
  }
  for (const file of files) {
    const problem = validateUploadFile(file);
    if (problem) context.addIssue({ code: "custom", path: ["files"], message: `${file.name}: ${problem}` });
  }
}

function urlProblem(link: string): string | null {
  if (link === "") return "Paste the link to a video file";
  if (link.length > 2048) return "Use a link of at most 2048 characters";
  return isHttpUrl(link) ? null : "Use a link that starts with http:// or https://";
}

function checkUrl(url: string, context: z.RefinementCtx) {
  const message = urlProblem(url.trim());
  if (message) context.addIssue({ code: "custom", path: ["url"], message });
}

/** The upload dialog: files from this computer, or one link the API fetches. Only the chosen source is checked. */
export const UploadFormSchema = VideoExtrasSchema.extend({
  source: z.enum(["file", "url"]),
  files: z.array(z.custom<File>()),
  url: z.string(),
}).superRefine((value, context) => {
  if (value.source === "file") checkFiles(value.files, context);
  else checkUrl(value.url, context);
});
export type UploadFormValues = z.infer<typeof UploadFormSchema>;
export type UploadSource = UploadFormValues["source"];

/** Colors a folder can wear; the API takes any hex color, the studio offers these. */
export const FOLDER_COLORS = [
  { value: "#64748b", label: "Slate" },
  { value: "#ef4444", label: "Red" },
  { value: "#f97316", label: "Orange" },
  { value: "#eab308", label: "Yellow" },
  { value: "#10b981", label: "Green" },
  { value: "#0ea5e9", label: "Blue" },
  { value: "#6366f1", label: "Indigo" },
  { value: "#ec4899", label: "Pink" },
] as const;

export const FolderSettingsSchema = FolderNameSchema.extend({
  description: z.string().max(280, "Use at most 280 characters"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a color"),
  visibility: z.enum(["private", "public"]),
  defaultVideoPrivate: z.boolean(),
  pinned: z.boolean(),
});
export type FolderSettingsValues = z.infer<typeof FolderSettingsSchema>;
