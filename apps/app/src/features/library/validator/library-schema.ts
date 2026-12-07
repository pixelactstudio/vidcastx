import { z } from "zod";

import { validateUploadFile } from "#app/features/uploads";

export const FolderNameSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(60, "Use at most 60 characters"),
});

export const UploadFormSchema = z.object({
  file: z.custom<File | null>().superRefine((file, context) => {
    if (!file) {
      context.addIssue({ code: "custom", message: "Choose a video file" });
      return;
    }
    const problem = validateUploadFile(file);
    if (problem) context.addIssue({ code: "custom", message: problem });
  }),
  title: z.string().trim().max(200, "Use at most 200 characters"),
  folderId: z.string().nullable(),
  visibility: z.enum(["private", "public"]),
});
