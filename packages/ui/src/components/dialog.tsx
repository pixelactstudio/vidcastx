import type { VariantProps } from "class-variance-authority";
import * as React from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { XClose } from "@untitledui/icons";
import { cva } from "class-variance-authority";

import { Button } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

/*
 * From 768 up a centred box, 400 (a question), 520 (a form) or 720 (much content) wide; on a phone a sheet from
 * below. Head and buttons stay in view: what scrolls goes into `DialogBody`.
 */
const dialogVariants = cva(
  "bg-raised text-popover-foreground border-border-raised shadow-3xl data-open:animate-in data-closed:animate-out max-md:data-open:slide-in-from-bottom max-md:data-closed:slide-out-to-bottom md:shadow-xl md:data-open:fade-in-0 md:data-open:zoom-in-95 md:data-closed:fade-out-0 md:data-closed:zoom-out-95 before:bg-icon fixed inset-x-0 bottom-0 z-50 flex max-h-[calc(100dvh-2rem)] flex-col gap-5 overflow-y-auto rounded-t-2xl border-t px-4 pt-6 pb-6 text-sm duration-150 outline-none before:absolute before:top-2 before:left-1/2 before:h-1 before:w-9 before:-translate-x-1/2 before:rounded-full motion-reduce:animate-none md:top-1/2 md:right-auto md:bottom-auto md:left-1/2 md:max-h-[calc(100dvh-4rem)] md:max-w-[calc(100%-4rem)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-xl md:border md:px-6 md:pt-5 md:before:hidden [&>form]:flex [&>form]:min-h-0 [&>form]:flex-col [&>form]:gap-5",
  {
    variants: {
      size: { sm: "md:w-100", default: "md:w-130", lg: "md:w-180" },
    },
    defaultVariants: { size: "default" },
  },
);

const overlayClassName =
  "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 fixed inset-0 isolate z-50 bg-overlay/60 duration-150";

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({ className, ...props }: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop data-slot="dialog-overlay" className={cn(overlayClassName, className)} {...props} />
  );
}

function DialogContent({
  className,
  children,
  size,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props &
  VariantProps<typeof dialogVariants> & {
    showCloseButton?: boolean;
  }) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup data-slot="dialog-content" className={cn(dialogVariants({ size }), className)} {...props}>
        {children}
        {showCloseButton && (
          // On a phone the sheet closes by its buttons; the X stays for screen readers.
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="absolute top-4 right-4 max-md:in-[[data-slot=dialog-content]:has([data-slot=dialog-footer])]:sr-only"
              />
            }
          >
            <XClose />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex shrink-0 flex-col gap-1 text-left md:pr-8", className)}
      {...props}
    />
  );
}

/** The part of a long dialog that scrolls, with a hairline where content is hidden. */
function DialogBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-body"
      className={cn("scroll-hairlines -mx-4 -my-1 flex min-h-0 flex-col gap-5 overflow-y-auto px-4 py-1 md:-mx-6 md:px-6", className)}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex shrink-0 flex-col-reverse gap-2 pt-1 max-md:*:h-11 max-md:*:w-full max-md:*:text-base md:flex-row md:justify-end",
        className,
      )}
      {...props}
    />
  );
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-foreground text-lg font-semibold", className)}
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-muted-foreground *:[a]:text-brand-secondary text-sm *:[a]:underline *:[a]:underline-offset-3",
        className,
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
  dialogVariants,
  overlayClassName,
};
