import type { ReactNode } from "react";

import { BackupCodes, DownloadBackupCodes } from "#app/components/backup-codes";
import { CopyButton } from "#app/components/copy-button";
import { QrCode } from "#app/components/qr-code";
import { totpSecret } from "#app/lib/totp";

/**
 * The first two steps of turning on two-factor sign-in, in the settings dialog and on the page an organization
 * sends a member to: add the key to an authenticator app, keep the backup codes. `children` is the third step,
 * the code that proves the key was added.
 */
export function TwoFactorSteps({
  totpURI,
  backupCodes,
  children,
}: {
  totpURI: string;
  backupCodes: readonly string[];
  children: ReactNode;
}) {
  const secret = totpSecret(totpURI);
  return (
    <div className="divide-border flex flex-col divide-y *:py-5 *:first:pt-0 *:last:pb-0">
      <section className="flex flex-col gap-3">
        <h3 className="text-foreground text-sm font-semibold">1. Add Vidcastx to your app</h3>
        <p className="text-muted-foreground text-sm">
          Scan this with an authenticator app such as 1Password, Google Authenticator or Authy. Or type the key.
        </p>
        <div className="flex flex-wrap items-start gap-5 max-md:gap-4">
          <QrCode value={totpURI} label="QR code of the setup key" />
          <div className="flex min-w-36 flex-1 flex-col items-start gap-2">
            <p className="text-secondary-foreground text-sm">Setup key</p>
            <p className="text-foreground font-mono text-sm">{secret}</p>
            <CopyButton value={secret.replaceAll(" ", "")} label="Copy key" />
            <a
              href={totpURI}
              className="text-brand-secondary focus-visible:ring-ring rounded-xs text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-2"
            >
              Open in the app<span className="max-md:hidden"> on this device</span>
            </a>
          </div>
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-foreground text-sm font-semibold">2. Keep your backup codes</h3>
          <div className="flex gap-3">
            <CopyButton value={backupCodes.join("\n")} label="Copy codes" variant="link" />
            <DownloadBackupCodes codes={backupCodes} />
          </div>
        </div>
        <BackupCodes codes={backupCodes} />
        <p className="text-muted-foreground text-sm">
          Keep them somewhere safe. Each works once, and they are not shown again.
        </p>
      </section>
      {children}
    </div>
  );
}
