import { env } from "#app/env";

/** A route's `head`: the page's name, then the server's product name. */
export function pageHead(title: string) {
  return { meta: [{ title: `${title} · ${env.VITE_PRODUCT_NAME}` }] };
}
