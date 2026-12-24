import { useState } from "react";

import { useDebouncedValue } from "#app/lib/use-debounced-value";

/** The search and the page of an admin list; a new search starts at the first page. */
export function useAdminPaging() {
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const searched = useDebouncedValue(search, 300);
  return {
    search,
    searched,
    offset,
    setOffset,
    setSearch: (value: string) => {
      setSearch(value);
      setOffset(0);
    },
  };
}

export type AdminPaging = ReturnType<typeof useAdminPaging>;
