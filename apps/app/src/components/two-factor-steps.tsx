import type { ReactNode } from "react";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import { BackupCodes, DownloadBackupCodes } from "#app/components/backup-codes";
import { CopyButton } from "#app/components/copy-button";
import { QrCode } from "#app/components/qr-code";
import { TEXT_LINK } from "#app/components/signed-out-page";
import { env } from "#app/env";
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
  className,
}: {
  totpURI: string;
  backupCodes: readonly string[];
  children: ReactNode;
  className?: string;
}) {
  const secret = totpSecret(totpURI);
  return (
    <div className={cn("divide-border flex flex-col divide-y *:py-5 *:first:pt-0 *:last:pb-0", className)}>
      <section className="flex flex-col gap-3">
        <h3 className="text-foreground text-sm font-semibold">1. Add {env.VITE_PRODUCT_NAME} to your app</h3>
        <p className="text-muted-foreground text-sm">
          Scan this with an authenticator app such as 1Password, Google Authenticator or Authy. Or type the key.
        </p>
        <div className="flex flex-wrap items-start gap-5 max-md:gap-4">
          <QrCode value={totpURI} label="QR code of the setup key" />
          <div className="flex min-w-36 flex-1 flex-col items-start gap-2">
            <p className="text-secondary-foreground text-sm">Setup key</p>
            <p className="text-foreground font-mono text-sm">{secret}</p>
            <CopyButton value={secret.replaceAll(" ", "")} label="Copy key" />
            <a href={totpURI} className={cn(TEXT_LINK, "max-md:hidden")}>
              Open in the app on this device
            </a>
          </div>
        </div>
        {/* On a phone nobody can scan the screen they hold, so this is a button of its own. */}
        <a href={totpURI} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "md:hidden")}>
          Open in the app on this device
        </a>
      </section>
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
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
