import { absoluteUrl, SITE_NAME, SITE_URL } from "#docs/lib/shared";

export interface PageSeo {
  url: string;
  title: string;
  description: string;
  imageUrl: string;
  /** The page's place in the navigation, the page itself last. */
  breadcrumb: { name: string; url: string }[];
}

/** A description as plain text: API descriptions are Markdown, and search results show code marks literally. */
export function plainText(markdown: string): string {
  return markdown
    .replaceAll(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replaceAll(/[`*_]/g, "")
    .replaceAll(/\s+/g, " ")
    .trim();
}

/** Escapes `<` so the JSON can never close the script element it sits in. */
function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", String.raw`\u003c`);
}

function structuredData(page: PageSeo, url: string, image: string) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "TechArticle",
        headline: page.title,
        description: page.description,
        url,
        image,
        inLanguage: "en",
        isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: page.breadcrumb.map((item, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: item.name,
          item: absoluteUrl(item.url),
        })),
      },
    ],
  };
}

/** The `<head>` of a docs page: title, description, canonical URL, social cards and structured data. */
export function docsHead(seo: PageSeo) {
  const page = { ...seo, description: plainText(seo.description) };
  const url = absoluteUrl(page.url);
  const image = absoluteUrl(page.imageUrl);
  return {
    meta: [
      { title: `${page.title} | ${SITE_NAME}` },
      { name: "description", content: page.description },
      { property: "og:type", content: "article" },
      { property: "og:title", content: page.title },
      { property: "og:description", content: page.description },
      { property: "og:url", content: url },
      { property: "og:image", content: image },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: page.title },
      { name: "twitter:description", content: page.description },
      { name: "twitter:image", content: image },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [{ type: "application/ld+json", children: jsonForScript(structuredData(page, url, image)) }],
  };
}
