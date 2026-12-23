/*
 * The kit's Menu, shared by dropdown menus, context menus and selects: a surface 4px around rows of 36px. On a phone it
 * is a sheet from below with rows of 44px.
 */

/** Pins a positioned menu to the foot of a phone screen; the positioner's inline styles have to lose. */
export const menuPositioner =
  "isolate z-50 outline-none max-md:fixed! max-md:inset-x-0! max-md:top-auto! max-md:bottom-0! max-md:transform-none!";

export const menuBackdrop = "fixed inset-0 z-50 bg-overlay/60 md:hidden";

export const menuPopup =
  "bg-raised text-popover-foreground border-border-raised shadow-lg data-[side=bottom]:md:slide-in-from-top-2 data-[side=left]:md:slide-in-from-right-2 data-[side=right]:md:slide-in-from-left-2 data-[side=top]:md:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 md:data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 md:data-closed:zoom-out-95 max-md:data-open:slide-in-from-bottom max-md:data-closed:slide-out-to-bottom motion-reduce:animate-none origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg border p-1 duration-100 outline-none data-closed:overflow-hidden md:max-h-(--available-height) max-md:before:bg-icon max-md:before:mx-auto max-md:before:mt-1 max-md:before:mb-2 max-md:before:block max-md:before:h-1 max-md:before:w-9 max-md:before:rounded-full max-md:max-h-[calc(100dvh-4rem)] max-md:w-full! max-md:max-w-none! max-md:min-w-0! max-md:rounded-t-2xl max-md:rounded-b-none max-md:border-x-0 max-md:border-b-0 max-md:px-2 max-md:pb-6 max-md:shadow-3xl";

export const menuItem =
  "group/menu-item text-secondary-foreground data-highlighted:bg-accent data-highlighted:text-foreground data-popup-open:bg-accent data-popup-open:text-foreground data-checked:text-foreground data-selected:text-foreground data-[variant=destructive]:text-destructive data-[variant=destructive]:data-highlighted:bg-utility-red-50 data-[variant=destructive]:data-highlighted:text-destructive relative flex min-h-9 cursor-default items-center gap-2 rounded-sm px-2 py-2 text-sm font-medium outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-60 has-data-[slot=menu-item-text]:items-start max-md:min-h-11 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-icon data-[variant=destructive]:[&_svg]:text-destructive has-data-[slot=menu-item-text]:[&>svg]:mt-0.5";

export const menuLabel = "text-quaternary px-2 pt-2 pb-1 text-xs font-medium";

export const menuSeparator = "bg-border my-1 h-px";

export const menuShortcut = "text-muted-foreground ml-auto pl-2 text-sm font-normal max-md:hidden";

// Important: the row greys its icons with a stronger selector than this one.
export const menuCheck =
  "text-primary ml-auto flex size-4 shrink-0 items-center justify-center pl-0 [&_svg]:text-primary!";
