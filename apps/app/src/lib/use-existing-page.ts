import { useEffect } from "react";

interface PagedList {
  page: number;
  size: number;
  /** Everything the list holds on all pages; `undefined` until the API answered for this very page. */
  total: number | undefined;
  onPageChange: (page: number) => void;
}

/** Goes back to the last page when the one shown is past it: its last row was removed, or the address asks for more. */
export function useExistingPage({ page, size, total, onPageChange }: PagedList): void {
  const last = total === undefined ? page : Math.max(1, Math.ceil(total / size));
  useEffect(() => {
    if (page > last) onPageChange(last);
  }, [page, last, onPageChange]);
}
