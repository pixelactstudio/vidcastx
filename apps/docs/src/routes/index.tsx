import type { ComponentType, ReactNode, SVGProps } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { HomeLayout } from "fumadocs-ui/layouts/home";

import {
  ArrowRightIcon,
  BookIcon,
  BracesIcon,
  CompassIcon,
  GithubIcon,
  GitPullRequestIcon,
  LayersIcon,
  RadioIcon,
  ServerIcon,
  ShieldIcon,
  SparklesIcon,
  UploadIcon,
  WebhookIcon,
} from "#docs/components/icons";
import { BrandMark } from "#docs/components/brand-mark";
import { homeOptions } from "#docs/lib/layout";
import { absoluteUrl, GITHUB_URL, SITE_DESCRIPTION, SITE_URL } from "#docs/lib/shared";

const TITLE = "Vidcastx: open-source video infrastructure you host yourself";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: SITE_DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:url", content: SITE_URL },
    ],
    links: [{ rel: "canonical", href: absoluteUrl("/") }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: "Vidcastx",
          applicationCategory: "DeveloperApplication",
          operatingSystem: "Linux, macOS, Windows (Docker)",
          license: "https://opensource.org/license/mit",
          url: SITE_URL,
          codeRepository: GITHUB_URL,
          description: SITE_DESCRIPTION,
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        }),
      },
    ],
  }),
  component: Home,
});

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const FEATURES: { icon: Icon; title: string; body: string; href: string }[] = [
  {
    icon: UploadIcon,
    title: "Resumable uploads",
    body: "Files go from the browser straight to your bucket in parts. A dropped connection resumes where it stopped.",
    href: "/docs/video/uploads",
  },
  {
    icon: LayersIcon,
    title: "HLS transcoding",
    body: "An FFmpeg worker builds an adaptive ladder up to 1080p, a poster, a hover preview and a speech track.",
    href: "/docs/video/transcoding",
  },
  {
    icon: ShieldIcon,
    title: "Private playback",
    body: "The bucket stays private. The API rewrites playlists and presigns segments, with signed tokens when you need them.",
    href: "/docs/video/playback",
  },
  {
    icon: RadioIcon,
    title: "Live streaming",
    body: "Publish over RTMP, SRT or WHIP from OBS or a browser. Low-latency HLS, live captions and a recording when it ends.",
    href: "/docs/live",
  },
  {
    icon: SparklesIcon,
    title: "Optional AI",
    body: "Transcripts, captions, chapters, a summary and semantic search, with the model provider you choose.",
    href: "/docs/video/ai",
  },
  {
    icon: WebhookIcon,
    title: "API and webhooks",
    body: "A REST API with organization API keys, and signed webhooks for every change, with a delivery log and retries.",
    href: "/docs/api-reference",
  },
];

const SECTIONS: { icon: Icon; title: string; body: string; href: string }[] = [
  {
    icon: BookIcon,
    title: "Documentation",
    body: "Concepts, video, live streaming, integrations and the dashboard.",
    href: "/docs",
  },
  {
    icon: ServerIcon,
    title: "Self-hosting",
    body: "Install with Docker Compose, configure every variable, upgrade and back up.",
    href: "/docs/self-hosting",
  },
  {
    icon: BracesIcon,
    title: "API reference",
    body: "Every endpoint with its parameters, responses and code samples.",
    href: "/docs/api-reference",
  },
  {
    icon: CompassIcon,
    title: "Guides",
    body: "Step-by-step recipes: upload from your backend, protect videos, go live.",
    href: "/docs/guides",
  },
  {
    icon: LayersIcon,
    title: "Architecture",
    body: "The services, the video pipeline, storage layout and the live worker.",
    href: "/docs/architecture/overview",
  },
  {
    icon: GitPullRequestIcon,
    title: "Contributing",
    body: "Set up the repository, run it, test it and send a pull request.",
    href: "/docs/contributing",
  },
];

interface FooterLink {
  label: string;
  href: string;
}

const FOOTER_COLUMNS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Documentation",
    links: [
      { label: "Quickstart", href: "/docs/quickstart" },
      { label: "Self-hosting", href: "/docs/self-hosting" },
      { label: "API reference", href: "/docs/api-reference" },
      { label: "Guides", href: "/docs/guides" },
    ],
  },
  {
    title: "Open source",
    links: [
      { label: "Source", href: GITHUB_URL },
      { label: "Issues", href: `${GITHUB_URL}/issues` },
      { label: "Contributing", href: "/docs/contributing" },
      { label: "MIT license", href: `${GITHUB_URL}/blob/main/LICENSE` },
    ],
  },
  {
    title: "Damn Labs",
    links: [
      { label: "Damn Labs", href: "https://damnlabs.com" },
      { label: "Commitscape", href: "https://commitscape.com" },
      { label: "Hexlode", href: "https://hexlode.damnlabs.com" },
      { label: "EnvSift", href: "https://envsift.damnlabs.com" },
      { label: "Pixelact Studio", href: "https://pixelactstudio.com" },
    ],
  },
];

function Home() {
  return (
    <HomeLayout {...homeOptions()}>
      <main className="flex flex-1 flex-col">
        <Hero />
        <NoHostedApp />
        <Features />
        <Sections />
        <Footer />
      </main>
    </HomeLayout>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden border-b">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[720px] [background:radial-gradient(55%_55%_at_50%_0%,color-mix(in_oklab,var(--color-brand)_20%,transparent),transparent_75%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 [background-image:linear-gradient(to_right,var(--color-fd-border)_1px,transparent_1px),linear-gradient(to_bottom,var(--color-fd-border)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_top,black_15%,transparent_60%)] [background-size:56px_56px]"
      />
      <div className="relative mx-auto flex w-full max-w-6xl flex-col items-center px-6 pt-20 text-center md:pt-28">
        <a
          href={GITHUB_URL}
          className="bg-fd-card/80 text-fd-muted-foreground hover:text-fd-foreground inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium backdrop-blur transition-colors"
        >
          <span className="bg-brand size-1.5 rounded-full" />
          Open source · MIT licensed · Self-hosted
          <ArrowRightIcon className="size-3" />
        </a>
        <h1 className="mt-6 max-w-4xl text-5xl font-semibold tracking-tighter text-balance sm:text-6xl md:text-7xl">
          Video infrastructure <span className="text-brand">you own</span>
        </h1>
        <p className="text-fd-muted-foreground mt-6 max-w-2xl text-lg text-pretty md:text-xl">
          Uploads, HLS transcoding, private playback, live streaming and AI captions behind one REST API. It runs on your
          servers and keeps every file in your own bucket.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            to="/docs/$"
            params={{ _splat: "quickstart" }}
            className="bg-fd-primary text-fd-primary-foreground inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium shadow-sm transition-opacity hover:opacity-90"
          >
            Get started
            <ArrowRightIcon className="size-4" />
          </Link>
          <a
            href={GITHUB_URL}
            className="bg-fd-card hover:bg-fd-accent inline-flex items-center gap-2 rounded-lg border px-5 py-2.5 text-sm font-medium transition-colors"
          >
            <GithubIcon className="size-4" />
            Source on GitHub
          </a>
        </div>
        <p className="text-fd-muted-foreground mt-5 font-mono text-xs">
          docker compose up · PostgreSQL · Redis · any S3 storage
        </p>
        <ProductShot />
      </div>
    </section>
  );
}

/** The dashboard in a browser frame, with the API call that reads the same video on top. */
function ProductShot() {
  return (
    <div className="relative mt-16 w-full max-w-5xl [mask-image:linear-gradient(to_bottom,black_75%,transparent)] md:mt-20">
      <div
        aria-hidden
        className="bg-brand/25 absolute inset-x-16 top-10 -z-10 h-2/3 rounded-full blur-3xl"
      />
      <div className="bg-fd-card overflow-hidden rounded-t-xl border border-b-0 shadow-2xl">
        <div className="flex items-center gap-1.5 border-b px-4 py-2.5">
          <span className="bg-fd-muted-foreground/30 size-2.5 rounded-full" />
          <span className="bg-fd-muted-foreground/30 size-2.5 rounded-full" />
          <span className="bg-fd-muted-foreground/30 size-2.5 rounded-full" />
          <span className="bg-fd-background text-fd-muted-foreground mx-auto rounded-md border px-3 py-0.5 font-mono text-[11px]">
            localhost:4000/library
          </span>
        </div>
        <img
          src="/images/dashboard/library-grid.webp"
          alt="The Vidcastx library: folders, and videos with their thumbnails, durations and view counts"
          width={1920}
          height={1200}
          fetchPriority="high"
          className="block h-auto w-full"
        />
      </div>
      <ApiCard />
    </div>
  );
}

function ApiCard() {
  return (
    <div className="bg-fd-background/95 absolute right-4 bottom-16 hidden w-[400px] overflow-hidden rounded-xl border text-left shadow-2xl backdrop-blur lg:block">
      <div className="flex items-center justify-between border-b px-4 py-2.5 font-mono text-xs">
        <span>
          <span className="text-brand font-semibold">GET</span> /api/v1/videos/vid_8fK2mQx7
        </span>
        <span className="text-fd-muted-foreground">200</span>
      </div>
      <pre className="p-4 font-mono text-[12.5px] leading-relaxed">
        <span className="text-fd-muted-foreground">{"{"}</span>
        {"\n"}
        <JsonLine name="title" value={'"Town hall — December"'} />
        <JsonLine name="status" value={'"ready"'} highlight />
        <JsonLine name="resolution" value={'"1080p"'} />
        <JsonLine name="visibility" value={'"private"'} />
        <JsonLine name="playbackUrl" value={'".../pb_Vt3nX8qL/master.m3u8"'} last />
        <span className="text-fd-muted-foreground">{"}"}</span>
      </pre>
    </div>
  );
}

function JsonLine({ name, value, highlight = false, last = false }: { name: string; value: string; highlight?: boolean; last?: boolean }) {
  return (
    <>
      {"  "}
      <span className="text-fd-muted-foreground">&quot;{name}&quot;: </span>
      <span className={highlight ? "text-brand" : undefined}>{value}</span>
      {last ? "" : ","}
      {"\n"}
    </>
  );
}

function NoHostedApp() {
  return (
    <section className="border-b">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-6 py-8 md:flex-row md:items-center md:gap-6">
        <p className="text-sm font-medium whitespace-nowrap">There is no hosted Vidcastx.</p>
        <p className="text-fd-muted-foreground text-sm">
          This site documents the software. We do not run a hosted service, on purpose: you install Vidcastx on your own
          machines and keep your videos in your own bucket, so there is no account to create here and nothing to pay
          for.
        </p>
      </div>
    </section>
  );
}

function Features() {
  return (
    <section className="mx-auto w-full max-w-6xl px-6 py-20">
      <SectionHeading
        title="What it does"
        body="One API server, a transcoder and an optional live worker, backed by PostgreSQL, Redis and any S3-compatible storage."
      />
      <div className="mt-10 grid gap-px overflow-hidden rounded-xl border bg-(--color-fd-border) sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((feature) => (
          <Tile key={feature.title} {...feature} />
        ))}
      </div>
    </section>
  );
}

function Sections() {
  return (
    <section className="bg-fd-card/50 border-y">
      <div className="mx-auto w-full max-w-6xl px-6 py-20">
        <SectionHeading title="Find your way around" body="Six parts, each with its own tab in the documentation." />
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SECTIONS.map((section) => (
            <a
              key={section.title}
              href={section.href}
              className="group bg-fd-background hover:border-fd-primary/50 flex flex-col gap-3 rounded-xl border p-5 transition-colors"
            >
              <section.icon className="text-fd-primary size-5" />
              <div className="flex items-center gap-1.5 font-medium">
                {section.title}
                <ArrowRightIcon className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
              </div>
              <p className="text-fd-muted-foreground text-sm">{section.body}</p>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

function Tile({ icon: Icon, title, body, href }: { icon: Icon; title: string; body: string; href: string }) {
  return (
    <a href={href} className="bg-fd-background hover:bg-fd-card flex flex-col gap-3 p-6 transition-colors">
      <span className="bg-brand-soft text-fd-primary inline-flex size-9 items-center justify-center rounded-lg">
        <Icon className="size-4.5" />
      </span>
      <h3 className="font-medium">{title}</h3>
      <p className="text-fd-muted-foreground text-sm leading-relaxed">{body}</p>
    </a>
  );
}

function SectionHeading({ title, body }: { title: string; body: ReactNode }) {
  return (
    <div className="flex max-w-2xl flex-col gap-2">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      <p className="text-fd-muted-foreground">{body}</p>
    </div>
  );
}

function Footer() {
  return (
    <footer className="mx-auto w-full max-w-6xl px-6 pt-16 pb-10 text-sm">
      <div className="grid gap-12 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="flex max-w-xs flex-col gap-4">
          <a href="/" className="w-fit">
            <BrandMark />
          </a>
          <p className="text-fd-muted-foreground leading-relaxed">
            Open-source video infrastructure you host yourself. There is no hosted Vidcastx: this site documents the
            software.
          </p>
          <p className="text-fd-muted-foreground leading-relaxed">
            Built by{" "}
            <a href="https://damnlabs.com" className="text-fd-foreground underline underline-offset-4">
              Damn Labs
            </a>
            , a{" "}
            <a href="https://pixelactstudio.com" className="text-fd-foreground underline underline-offset-4">
              Pixelact Studio
            </a>{" "}
            product.
          </p>
        </div>
        {FOOTER_COLUMNS.map((column) => (
          <div key={column.title} className="flex flex-col gap-3">
            <p className="font-medium">{column.title}</p>
            <ul className="flex flex-col gap-2">
              {column.links.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="text-fd-muted-foreground hover:text-fd-foreground transition-colors"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="text-fd-muted-foreground mt-14 flex flex-col gap-2 border-t pt-6 text-xs sm:flex-row sm:justify-between">
        <p>© 2026 Pixelact Studio</p>
        <p>Vidcastx is released under the MIT license.</p>
      </div>
    </footer>
  );
}
