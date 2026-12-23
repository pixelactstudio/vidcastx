import type { SearchResultItem, SearchResultRecord } from "fumadocs-core/search/client";

/**
 * The rows of the search dialog: pages and headings, without the passages of text. A heading is filed under its page,
 * so it is told apart from the same heading elsewhere. The index lists a page's headings right after the page.
 */
export function pagesAndHeadings(items: SearchResultItem[]): SearchResultRecord[] {
  let page: SearchResultRecord | undefined;
  return items.flatMap((item) => {
    if (item.type === "table" || item.type === "text") return [];
    if (item.type === "page") {
      page = item;
      return [item];
    }
    return [{ ...item, breadcrumbs: page ? [...(page.breadcrumbs ?? []), page.content] : [] }];
  });
}
