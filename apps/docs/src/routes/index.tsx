import type { ComponentType, ReactNode, SVGProps } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { HomeLayout } from "fumadocs-ui/layouts/home";

import {
  ArrowRightIcon,
  BookIcon,
  BracesIcon,
  CompassIcon,
  GitPullRequestIcon,
  LayersIcon,
  PlayIcon,
  RadioIcon,
  ServerIcon,
  ShieldIcon,
  SparklesIcon,
  UploadIcon,
  WebhookIcon,
} from "#docs/components/icons";
import { homeOptions } from "#docs/lib/layout";
import { absoluteUrl, GITHUB_URL, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "#docs/lib/shared";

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

const QUICKSTART = [
  { prompt: true, text: "git clone https://github.com/pixelactstudio/vidcastx" },
  { prompt: true, text: "cd vidcastx && cp prod.env.example prod.env" },
  { prompt: false, text: "# set your domain, secrets and storage in prod.env" },
  { prompt: true, text: "docker compose -f docker-compose.prod.yml --env-file prod.env up -d" },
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
        className="pointer-events-none absolute inset-0 [background-image:linear-gradient(to_right,var(--color-fd-border)_1px,transparent_1px),linear-gradient(to_bottom,var(--color-fd-border)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)] [background-size:48px_48px]"
      />
      <div className="relative mx-auto grid w-full max-w-6xl gap-12 px-6 py-20 md:py-28 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div className="flex flex-col items-start gap-6">
          <span className="bg-fd-card text-fd-muted-foreground inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium">
            <span className="bg-fd-primary size-1.5 rounded-full" />
            Open source, MIT licensed
          </span>
          <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-5xl">
            Video infrastructure you run on your own servers
          </h1>
          <p className="text-fd-muted-foreground max-w-xl text-lg text-pretty">
            Vidcastx uploads, transcodes and streams video from your own storage. It covers what a hosted video API
            does, from resumable uploads to live streaming, and you deploy it with Docker Compose.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/docs/$"
              params={{ _splat: "quickstart" }}
              className="bg-fd-primary text-fd-primary-foreground inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-opacity hover:opacity-90"
            >
              Get started
              <ArrowRightIcon className="size-4" />
            </Link>
            <Link
              to="/docs/$"
              params={{ _splat: "api-reference" }}
              className="bg-fd-card hover:bg-fd-accent inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors"
            >
              API reference
            </Link>
          </div>
        </div>
        <Terminal />
      </div>
    </section>
  );
}

function Terminal() {
  return (
    <div className="bg-fd-card overflow-hidden rounded-xl border shadow-sm">
      <div className="flex items-center gap-1.5 border-b px-4 py-3">
        <span className="bg-fd-muted-foreground/30 size-2.5 rounded-full" />
        <span className="bg-fd-muted-foreground/30 size-2.5 rounded-full" />
        <span className="bg-fd-muted-foreground/30 size-2.5 rounded-full" />
        <span className="text-fd-muted-foreground ms-2 font-mono text-xs">install.sh</span>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed">
        {QUICKSTART.map((line) => (
          <div key={line.text} className={line.prompt ? undefined : "text-fd-muted-foreground"}>
            {line.prompt ? <span className="text-fd-primary select-none">$ </span> : null}
            {line.text}
          </div>
        ))}
      </pre>
    </div>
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
    <footer className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-6 py-10 text-sm sm:flex-row sm:items-center sm:justify-between">
      <p className="text-fd-muted-foreground flex items-center gap-2">
        <PlayIcon className="size-4" />
        {SITE_NAME}. Vidcastx is released under the MIT license.
      </p>
      <a href={GITHUB_URL} className="text-fd-muted-foreground hover:text-fd-foreground transition-colors">
        Source on GitHub
      </a>
    </footer>
  );
}
