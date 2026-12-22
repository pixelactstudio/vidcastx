import type { ComponentType, ReactNode, SVGProps } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpen01,
  Brackets,
  Code02,
  Compass,
  GitPullRequest,
  LayersThree01,
  Server01,
  ShieldTick,
  Signal01,
  Stars02,
  UploadCloud01,
} from "@untitledui/icons";
import { HomeLayout } from "fumadocs-ui/layouts/home";

import { BrandMark } from "#docs/components/brand-mark";
import { GithubIcon } from "#docs/components/icons";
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
    icon: UploadCloud01,
    title: "Resumable uploads",
    body: "Files go from the browser straight to your bucket in parts. A dropped connection resumes where it stopped.",
    href: "/docs/video/uploads",
  },
  {
    icon: LayersThree01,
    title: "HLS transcoding",
    body: "An FFmpeg worker builds an adaptive ladder, up to 1080p unless you raise it, a poster, a hover preview and a speech track.",
    href: "/docs/video/transcoding",
  },
  {
    icon: ShieldTick,
    title: "Private playback",
    body: "The bucket stays private. The API rewrites playlists and presigns segments, with signed tokens when you need them.",
    href: "/docs/video/playback",
  },
  {
    icon: Signal01,
    title: "Live streaming",
    body: "Publish over RTMP, SRT or WHIP from OBS or a browser. Low-latency HLS, live captions and a recording when it ends.",
    href: "/docs/live",
  },
  {
    icon: Stars02,
    title: "Optional AI",
    body: "Transcripts, captions, chapters, a summary and semantic search, with the model provider you choose.",
    href: "/docs/video/ai",
  },
  {
    icon: Code02,
    title: "API and webhooks",
    body: "A REST API with organization API keys, and signed webhooks for every change, with a delivery log and retries.",
    href: "/docs/api-reference",
  },
];

const SECTIONS: { icon: Icon; title: string; body: string; href: string }[] = [
  {
    icon: BookOpen01,
    title: "Documentation",
    body: "Concepts, video, live streaming, integrations and the dashboard.",
    href: "/docs",
  },
  {
    icon: Server01,
    title: "Self-hosting",
    body: "Install with Docker Compose, configure every variable, upgrade and back up.",
    href: "/docs/self-hosting",
  },
  {
    icon: Brackets,
    title: "API reference",
    body: "Every endpoint with its parameters, responses and code samples.",
    href: "/docs/api-reference",
  },
  {
    icon: Compass,
    title: "Guides",
    body: "Step-by-step recipes: upload from your backend, protect videos, go live.",
    href: "/docs/guides",
  },
  {
    icon: LayersThree01,
    title: "Architecture",
    body: "The services, the video pipeline, storage layout and the live worker.",
    href: "/docs/architecture/overview",
  },
  {
    icon: GitPullRequest,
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

/** The column every part of the page lines up with: 1152 wide inside its side padding. */
const COLUMN = "mx-auto w-full max-w-300 px-6";

function Hero() {
  return (
    <section className="overflow-hidden border-b">
      <div className={`${COLUMN} flex flex-col items-center pt-12 text-center md:pt-20`}>
        <a
          href={GITHUB_URL}
          className="text-fd-secondary-foreground hover:bg-fd-accent inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-medium transition-colors"
        >
          Open source · MIT licensed · Self-hosted
          <ArrowRight className="text-fd-muted-foreground size-4" aria-hidden />
        </a>
        <h1 className="mt-6 max-w-190 text-3xl font-semibold tracking-tight text-balance md:text-5xl md:leading-15">
          Video infrastructure you own
        </h1>
        <p className="text-fd-muted-foreground mt-4 max-w-190 text-lg text-pretty">
          Uploads, HLS transcoding, private playback, live streaming and AI captions behind one REST API. It runs on
          your servers and keeps every file in your own bucket.
        </p>
        <div className="mt-6 flex w-full flex-col justify-center gap-3 font-semibold sm:w-auto sm:flex-row">
          <Link
            to="/docs/$"
            params={{ _splat: "quickstart" }}
            className="bg-fd-primary text-fd-primary-foreground hover:bg-solid-hover inline-flex h-11 items-center justify-center gap-2 rounded-lg px-4 shadow-xs transition-colors"
          >
            Get started
            <ArrowRight className="size-5" aria-hidden />
          </Link>
          <a
            href={GITHUB_URL}
            className="bg-raised border-input hover:bg-fd-accent inline-flex h-11 items-center justify-center gap-2 rounded-lg border px-4 shadow-xs transition-colors"
          >
            <GithubIcon className="size-5" />
            Source on GitHub
          </a>
        </div>
        <p className="text-fd-muted-foreground mt-6 font-mono text-xs">
          docker compose up · PostgreSQL · Redis · any S3 storage
        </p>
        <ProductShot />
      </div>
    </section>
  );
}

/** The dashboard in a window, with the API call that reads one of its videos on top. */
function ProductShot() {
  return (
    <div className="relative mt-10 w-full md:mt-14">
      {/* The window runs out of the bottom of the section. */}
      <div className="bg-fd-background max-h-160 overflow-hidden rounded-t-xl border border-b-0">
        <div className="bg-fd-card flex h-10 items-center justify-center border-b">
          <span className="bg-fd-background text-fd-muted-foreground rounded-md border px-3 py-0.5 font-mono text-xs">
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
      <ApiAnswer />
    </div>
  );
}

const ANSWER: [name: string, value: string][] = [
  ["id", "vid_8fK2mQx7"],
  ["title", "Town hall, December"],
  ["status", "ready"],
  ["resolution", "1080p"],
  ["visibility", "private"],
];

function ApiAnswer() {
  return (
    <div className="bg-fd-background border-input relative mx-2 -mt-20 mb-6 overflow-hidden rounded-lg border text-left shadow-lg lg:absolute lg:right-8 lg:bottom-6 lg:m-0 lg:w-105">
      <div className="flex h-10 items-center gap-2 border-b px-4 font-mono text-xs">
        <span className="bg-fd-muted text-success rounded px-1.5 py-0.5 font-medium">GET</span>
        <span className="text-fd-secondary-foreground min-w-0 flex-1 truncate">/api/v1/videos/{ANSWER[0]?.[1]}</span>
        <span className="text-success font-medium">200</span>
      </div>
      <pre className="bg-fd-card overflow-x-auto p-4 font-mono text-sm leading-5">
        {"{\n"}
        {ANSWER.map(([name, value], index) => (
          <span key={name}>
            {"  "}&quot;{name}&quot;: <span className="text-success">&quot;{value}&quot;</span>
            {index < ANSWER.length - 1 ? "," : ""}
            {"\n"}
          </span>
        ))}
        {"}"}
      </pre>
    </div>
  );
}

function NoHostedApp() {
  return (
    <section className="border-b">
      <div className={`${COLUMN} flex flex-col gap-2 py-8 md:flex-row md:gap-12`}>
        <p className="font-semibold whitespace-nowrap">There is no hosted Vidcastx.</p>
        <p className="text-fd-muted-foreground">
          This site documents the software. You install Vidcastx on your own machines and keep your videos in your own
          bucket, so there is no account to create here and nothing to pay for.
        </p>
      </div>
    </section>
  );
}

function Features() {
  return (
    <section className={`${COLUMN} py-12 md:py-20`}>
      <SectionHeading
        title="What it does"
        body="One API server, a transcoder and an optional live worker, backed by PostgreSQL, Redis and any S3-compatible storage."
      />
      <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3 lg:gap-10">
        {FEATURES.map((feature) => (
          <Feature key={feature.title} {...feature} />
        ))}
      </div>
    </section>
  );
}

function Sections() {
  return (
    <section className="bg-fd-card border-y">
      <div className={`${COLUMN} py-12 md:py-20`}>
        <SectionHeading title="Find your way around" body="Six parts, each with its own tab in the documentation." />
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
          {SECTIONS.map((section) => (
            <a
              key={section.title}
              href={section.href}
              className="bg-raised hover:border-input flex gap-4 rounded-lg border p-5 transition-colors"
            >
              <section.icon className="text-fd-muted-foreground size-5 shrink-0" aria-hidden />
              <span className="flex-1 text-sm">
                <span className="block font-semibold">{section.title}</span>
                <span className="text-fd-muted-foreground mt-1 block">{section.body}</span>
              </span>
              <ArrowRight className="text-fd-muted-foreground size-4 shrink-0" aria-hidden />
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

function Feature({ icon: Icon, title, body, href }: { icon: Icon; title: string; body: string; href: string }) {
  return (
    <a href={href} className="group flex flex-col gap-3">
      <Icon className="text-fd-muted-foreground size-6" aria-hidden />
      <h3 className="font-semibold group-hover:underline">{title}</h3>
      <p className="text-fd-muted-foreground -mt-2 text-sm">{body}</p>
    </a>
  );
}

function SectionHeading({ title, body }: { title: string; body: ReactNode }) {
  return (
    <div className="flex max-w-190 flex-col gap-2">
      <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h2>
      <p className="text-fd-muted-foreground">{body}</p>
    </div>
  );
}

function Footer() {
  return (
    <footer className={`${COLUMN} pt-16 pb-10 text-sm`}>
      <div className="grid gap-8 md:grid-cols-[1fr_repeat(3,12.5rem)] md:gap-12">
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
            <p className="font-semibold">{column.title}</p>
            <ul className="flex flex-col gap-3">
              {column.links.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className="text-fd-muted-foreground hover:text-fd-foreground transition-colors">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="text-fd-muted-foreground mt-10 flex flex-col gap-2 border-t pt-6 text-xs sm:flex-row sm:justify-between">
        <p>© 2026 Pixelact Studio</p>
        <p>Vidcastx is released under the MIT license.</p>
      </div>
    </footer>
  );
}
