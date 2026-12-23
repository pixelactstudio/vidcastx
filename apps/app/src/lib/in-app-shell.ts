import { createContext } from "react";

/** True inside the shell's content area: a missing, failed or loading page keeps the sidebar and top bar. */
export const InAppShellContext = createContext(false);
