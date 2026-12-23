import type { SVGProps } from "react";

/** The accessibility figure. It is not part of the icon set; drawn like it, on 24 with a 2px line. */
export function AccessibilityIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={24}
      height={24}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      <path d="M7.5 9.75 12 11l4.5-1.25M12 11v2.5l-2.75 4.25M12 13.5l2.75 4.25M12 7.25h.01M12 22c5.52 0 10-4.48 10-10S17.52 2 12 2 2 6.48 2 12s4.48 10 10 10Z" />
    </svg>
  );
}
