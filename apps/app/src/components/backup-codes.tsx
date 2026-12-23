import { buttonVariants } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

/** The one-time codes, shown once: each signs in once when the phone is not at hand. */
export function BackupCodes({ codes }: { codes: readonly string[] }) {
  return (
    <ul
      // Numbered down the first column, then down the second.
      className="bg-secondary border-border text-foreground grid grid-flow-col grid-cols-2 gap-x-6 gap-y-2 rounded-md border px-4 py-3 font-mono text-sm"
      style={{ gridTemplateRows: `repeat(${String(Math.ceil(codes.length / 2))}, auto)` }}
      aria-label="Backup codes"
    >
      {codes.map((code) => (
        <li key={code}>{code}</li>
      ))}
    </ul>
  );
}

/** Saves the codes as a text file. */
export function DownloadBackupCodes({ codes, className }: { codes: readonly string[]; className?: string }) {
  return (
    <a
      href={`data:text/plain;charset=utf-8,${encodeURIComponent(`${codes.join("\n")}\n`)}`}
      download="vidcastx-backup-codes.txt"
      className={cn(buttonVariants({ variant: "link" }), className)}
    >
      Download
    </a>
  );
}
