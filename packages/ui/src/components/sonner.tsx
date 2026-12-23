"use client";

import type { ToasterProps } from "sonner";
import * as React from "react";
import { AlertCircle, AlertTriangle, CheckCircle, InfoCircle, Loading01 } from "@untitledui/icons";
import { useTheme } from "next-themes";
import { Toaster as Sonner } from "sonner";

/** Toasts, bottom right: something has just happened. Errors stay until they are closed. */
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      closeButton
      // Above the save bar and the upload tray, which publish their heights.
      offset={{ bottom: "calc(var(--save-bar-height, 0px) + var(--tray-height, 0px) + 24px)", right: 24 }}
      mobileOffset={{ bottom: "calc(var(--save-bar-height, 0px) + var(--tray-height, 0px) + 16px)", right: 16, left: 16 }}
      // Custom properties are not part of CSSProperties.
      style={{ "--width": "360px" } as React.CSSProperties}
      icons={{
        success: <CheckCircle className="text-success size-5" />,
        info: <InfoCircle className="text-icon size-5" />,
        warning: <AlertTriangle className="text-warning size-5" />,
        error: <AlertCircle className="text-destructive size-5" />,
        loading: <Loading01 className="text-icon size-5 animate-spin" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "bg-raised border-border-raised shadow-lg text-foreground font-sans flex w-(--width) max-w-full flex-wrap items-start gap-x-3 gap-y-0.5 rounded-lg border py-2.75 pr-11 pl-3.75",
          content: "flex min-w-0 flex-1 flex-col gap-0.5",
          icon: "flex size-5 shrink-0 items-center justify-center",
          title: "text-sm font-semibold",
          description: "text-secondary-foreground text-sm",
          // Under the title, in line with it.
          actionButton: "text-brand-secondary order-last w-full cursor-pointer pl-8 text-left text-sm font-semibold hover:underline",
          cancelButton: "text-muted-foreground order-last w-full cursor-pointer pl-8 text-left text-sm font-semibold hover:underline",
          closeButton:
            "text-icon hover:bg-accent hover:text-muted-foreground focus-visible:ring-ring absolute top-2 right-2 flex size-7 cursor-pointer items-center justify-center rounded-sm outline-none focus-visible:ring-2",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
