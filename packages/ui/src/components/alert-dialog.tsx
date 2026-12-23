"use client";

import * as React from "react";
import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog";
import { XClose } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { dialogVariants, overlayClassName } from "@vidcastx/ui/components/dialog";
import { cn } from "@vidcastx/ui/lib/utils";

/* A question that needs an answer: 400 wide, and a click outside does not close it. */

function AlertDialog({ ...props }: AlertDialogPrimitive.Root.Props) {
  return <AlertDialogPrimitive.Root data-slot="alert-dialog" {...props} />;
}

function AlertDialogContent({
  className,
  children,
  size = "sm",
  showCloseButton = true,
  ...props
}: AlertDialogPrimitive.Popup.Props & { size?: "sm" | "default"; showCloseButton?: boolean }) {
  return (
    <AlertDialogPrimitive.Portal>
      <AlertDialogPrimitive.Backdrop data-slot="alert-dialog-overlay" className={overlayClassName} />
      <AlertDialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(dialogVariants({ size }), className)}
        {...props}
      >
        {children}
        {showCloseButton ? (
          <AlertDialogPrimitive.Close
            render={<Button variant="ghost" size="icon-sm" className="absolute top-4 right-4 max-md:sr-only" />}
          >
            <XClose />
            <span className="sr-only">Close</span>
          </AlertDialogPrimitive.Close>
        ) : null}
      </AlertDialogPrimitive.Popup>
    </AlertDialogPrimitive.Portal>
  );
}

function AlertDialogTitle({ className, ...props }: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return (
    <AlertDialogPrimitive.Title
      data-slot="alert-dialog-title"
      className={cn("text-foreground text-lg font-semibold", className)}
      {...props}
    />
  );
}

function AlertDialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Description>) {
  return (
    <AlertDialogPrimitive.Description
      data-slot="alert-dialog-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  );
}

function AlertDialogAction({ ...props }: React.ComponentProps<typeof Button>) {
  return <Button data-slot="alert-dialog-action" {...props} />;
}

function AlertDialogCancel({
  variant = "outline",
  size = "default",
  ...props
}: AlertDialogPrimitive.Close.Props & Pick<React.ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <AlertDialogPrimitive.Close
      data-slot="alert-dialog-cancel"
      render={<Button variant={variant} size={size} />}
      {...props}
    />
  );
}

export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
};
export { DialogFooter as AlertDialogFooter, DialogHeader as AlertDialogHeader } from "@vidcastx/ui/components/dialog";
