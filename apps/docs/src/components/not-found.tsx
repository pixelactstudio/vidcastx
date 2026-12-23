import { Link } from "@tanstack/react-router";
import { Compass03, SearchSm } from "@untitledui/icons";
import { useSearchContext } from "fumadocs-ui/contexts/search";
import { HomeLayout } from "fumadocs-ui/layouts/home";

import { homeOptions } from "#docs/lib/layout";

export function NotFound() {
  return (
    <HomeLayout {...homeOptions()}>
      <Message />
    </HomeLayout>
  );
}

function Message() {
  const { setOpenSearch } = useSearchContext();

  return (
    <main className="flex flex-col items-center px-6 pt-24 pb-16 text-center md:pt-50">
      <span className="bg-raised border-input flex size-12 items-center justify-center rounded-lg border shadow-xs">
        <Compass03 className="size-6" aria-hidden />
      </span>
      <h1 className="mt-6 text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="text-fd-muted-foreground mt-2 max-w-sm text-balance">
        That page does not exist or was moved. Search the documentation, or start from the home page.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3 text-sm font-semibold">
        <button
          type="button"
          onClick={() => {
            setOpenSearch(true);
          }}
          className="bg-raised border-input hover:bg-fd-accent inline-flex h-10 items-center gap-1.5 rounded-lg border px-3.5 shadow-xs transition-colors"
        >
          <SearchSm className="text-fd-muted-foreground size-5" aria-hidden />
          Search
        </button>
        <Link
          to="/"
          className="bg-fd-primary text-fd-primary-foreground hover:bg-solid-hover inline-flex h-10 items-center rounded-lg px-4 shadow-xs transition-colors"
        >
          Back to home
        </Link>
      </div>
    </main>
  );
}
