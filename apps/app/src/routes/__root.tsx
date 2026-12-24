import type { QueryClient } from "@tanstack/react-query";
import geistCss from "@fontsource-variable/geist?url";
import geistMonoCss from "@fontsource-variable/geist-mono?url";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { createRootRouteWithContext, HeadContent, Scripts } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";

import { Toaster } from "@vidcastx/ui/components/sonner";
import { TooltipProvider } from "@vidcastx/ui/components/tooltip";

import { env, publicEnvScript } from "#app/env";
import TanStackQueryDevtools from "#app/integrations/tanstack-query/devtools";
import TanStackQueryProvider from "#app/integrations/tanstack-query/root-provider";
import { useTheme } from "#app/lib/use-theme";
import appCss from "#app/styles.css?url";

interface RouterContext {
  queryClient: QueryClient;
}

const THEME_INIT_SCRIPT = `(function(){try{var stored=window.localStorage.getItem('theme');var mode=(stored==='light'||stored==='dark'||stored==='auto')?stored:'dark';var prefersDark=window.matchMedia('(prefers-color-scheme: dark)').matches;var resolved=mode==='auto'?(prefersDark?'dark':'light'):mode;var root=document.documentElement;root.classList.remove('light','dark');root.classList.add(resolved);if(mode==='auto'){root.removeAttribute('data-theme')}else{root.setAttribute('data-theme',mode)}root.style.colorScheme=resolved;}catch(e){}})();`;

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: "utf8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: env.VITE_PRODUCT_NAME },
      { name: "theme-color", content: "#ff4d00" },
    ],
    links: [
      { rel: "stylesheet", href: geistCss },
      { rel: "stylesheet", href: geistMonoCss },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.json" },
    ],
  }),
  shellComponent: RootDocument,
});

function RootDocument({ children }: { children: React.ReactNode }) {
  const { queryClient } = Route.useRouteContext();
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* The public addresses, read from the container's environment: they must exist before any module runs. */}
        <script dangerouslySetInnerHTML={{ __html: publicEnvScript() }} />
        <HeadContent />
      </head>
      <body className="bg-background text-foreground font-sans [overflow-wrap:anywhere] antialiased">
        <TanStackQueryProvider client={queryClient}>
          <TooltipProvider>{children}</TooltipProvider>
          <AppToaster />
          <TanStackDevtools
            config={{ position: "bottom-right" }}
            plugins={[{ name: "TanStack Router", render: <TanStackRouterDevtoolsPanel /> }, TanStackQueryDevtools]}
          />
        </TanStackQueryProvider>
        <Scripts />
      </body>
    </html>
  );
}

function AppToaster() {
  const { mode } = useTheme();
  return <Toaster position="bottom-right" theme={mode === "auto" ? "system" : mode} />;
}
