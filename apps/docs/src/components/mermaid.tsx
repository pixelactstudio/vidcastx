import { useEffect, useId, useState, useSyncExternalStore } from "react";

/** The diagram's colours, from the site's tokens. Mermaid works out its shades itself, so it needs plain values. */
function themeColors(): Record<string, string> {
  const style = getComputedStyle(document.documentElement);
  const token = (name: string) => style.getPropertyValue(`--color-${name}`).trim();
  return {
    background: token("fd-background"),
    primaryColor: token("fd-card"),
    primaryBorderColor: token("input"),
    primaryTextColor: token("fd-foreground"),
    secondaryColor: token("fd-muted"),
    tertiaryColor: token("fd-card"),
    lineColor: token("fd-muted-foreground"),
    textColor: token("fd-foreground"),
  };
}

/** Fumadocs marks dark mode with the `dark` class on `<html>`; redraw when it changes. */
function subscribeToTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => {
    observer.disconnect();
  };
}

function useDarkMode(): boolean {
  return useSyncExternalStore(
    subscribeToTheme,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
}

/**
 * A Mermaid diagram, drawn in the browser. Mermaid is large, so it loads only on pages that have a diagram.
 * The source stays in the page as text until then, which also keeps it readable to search engines.
 */
export function Mermaid({ chart }: { chart: string }) {
  const id = useId().replaceAll(":", "");
  const dark = useDarkMode();
  const [svg, setSvg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function render() {
      const { default: mermaid } = await import("mermaid");
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        fontFamily: "inherit",
        theme: "base",
        themeVariables: { ...themeColors(), darkMode: dark },
      });
      const { svg: drawn } = await mermaid.render(`mermaid-${id}`, chart.trim());
      if (!cancelled) setSvg(drawn);
    }
    render().catch((error: unknown) => {
      console.error("mermaid: could not draw the diagram", error);
    });
    return () => {
      cancelled = true;
    };
  }, [chart, id, dark]);

  if (svg === null) {
    return (
      <pre className="mermaid-diagram bg-fd-card text-fd-muted-foreground my-6 overflow-x-auto rounded-xl border p-4 text-xs">
        {chart.trim()}
      </pre>
    );
  }
  // Mermaid's own output, sanitised (`securityLevel: "strict"`), from diagram source written in this repository.
  return (
    <div
      className="mermaid-diagram my-6 flex justify-center rounded-lg border p-4"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
