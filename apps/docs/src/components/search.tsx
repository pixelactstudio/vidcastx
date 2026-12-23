import type { SearchResultItem, SearchResultRecord } from "fumadocs-core/search/client";
import type { SharedProps } from "fumadocs-ui/contexts/search";
import type { ComponentProps } from "react";
import { ArrowDown, ArrowUp, CornerDownLeft, XClose } from "@untitledui/icons";
import { useStaticSearch } from "fumadocs-core/search/client/orama-static";
import {
  SearchDialog,
  SearchDialogClose,
  SearchDialogContent,
  SearchDialogFooter,
  SearchDialogHeader,
  SearchDialogIcon,
  SearchDialogInput,
  SearchDialogList,
  SearchDialogListItem,
  SearchDialogOverlay,
} from "fumadocs-ui/components/dialog/search";

import { partIcon } from "#docs/lib/layout";
import { pagesAndHeadings } from "#docs/lib/search-results";
import { plainText } from "#docs/lib/seo";

/** Searches the index the build wrote (`routes/api/search[.]json.ts`), in the browser. */
export function StaticSearchDialog(props: SharedProps) {
  const search = useStaticSearch({ from: "/api/search.json" });
  const items: SearchResultItem[] | null = search.data ? pagesAndHeadings(search.data.items) : null;

  return (
    <SearchDialog {...search} {...props}>
      <SearchDialogOverlay />
      <SearchDialogContent className="md:top-24">
        <SearchDialogHeader className="px-4">
          <SearchDialogIcon />
          <SearchDialogInput className="text-base" />
          <SearchDialogClose>
            <XClose className="size-4 sm:hidden" aria-hidden />
            <span className="max-sm:sr-only">Esc</span>
          </SearchDialogClose>
        </SearchDialogHeader>
        <SearchDialogList
          items={items}
          Empty={NoResults}
          Item={({ item, onClick }) => <Result item={item} onClick={onClick} />}
        />
        <SearchDialogFooter className="text-fd-muted-foreground bg-fd-card flex gap-4 px-4 py-2.5 text-xs max-sm:hidden">
          <span className="inline-flex items-center gap-1.5">
            <Key>
              <ArrowUp className="size-3" aria-hidden />
            </Key>
            <Key>
              <ArrowDown className="size-3" aria-hidden />
            </Key>
            Move
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Key>
              <CornerDownLeft className="size-3" aria-hidden />
            </Key>
            Open
          </span>
        </SearchDialogFooter>
      </SearchDialogContent>
    </SearchDialog>
  );
}

function Key({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-flex size-5 items-center justify-center rounded border">{children}</kbd>;
}

function NoResults() {
  return (
    <div role="status" className="px-4 py-10 text-center text-sm">
      <p className="font-semibold">No results found</p>
      <p className="text-fd-muted-foreground mt-1">Try another word, or look through the parts of the documentation.</p>
    </div>
  );
}

function Result({ item, onClick }: Pick<ComponentProps<typeof SearchDialogListItem>, "item" | "onClick">) {
  // The rows are records of the index. Fumadocs' other kinds of row keep their own look.
  if (!("hastContent" in item)) return <SearchDialogListItem item={item} onClick={onClick} />;
  return <PageResult item={item} onClick={onClick} />;
}

/** A page or a heading in it, with the part of the docs it is in. */
function PageResult({ item, onClick }: { item: SearchResultRecord; onClick: ComponentProps<"div">["onClick"] }) {
  const Icon = partIcon(item.url);
  return (
    <SearchDialogListItem item={item} onClick={onClick} className="group flex items-center gap-3 px-3 py-2.5">
      <Icon className="text-fd-muted-foreground size-5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{plainText(item.content)}</span>
        <span className="text-fd-muted-foreground block truncate text-xs">
          {item.breadcrumbs?.map((crumb) => plainText(crumb)).join(" · ")}
        </span>
      </span>
      <CornerDownLeft
        className="text-fd-muted-foreground size-4 shrink-0 opacity-0 group-aria-selected:opacity-100"
        aria-hidden
      />
    </SearchDialogListItem>
  );
}
