import type { Icon } from "@vidcastx/ui/lib/icon";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Code02, Key01, LinkExternal01, UploadCloud01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";

import { env } from "#app/env";
import { apiKeysQueryOptions, webhooksQueryOptions } from "#app/features/developers";
import { useActiveOrg, useCanManage } from "#app/features/organizations";

/** The first call to make, with its parts in the code block's colors. */
function Example() {
  return (
    <pre className="bg-code text-code-foreground border-code-border min-w-0 flex-1 self-start overflow-x-auto rounded-lg border p-4 font-mono text-xs leading-[1.125rem]">
      <code>
        <span className="text-code-accent">curl -X</span> POST{" "}
        <span className="text-code-key">{`${env.VITE_API_URL.replace(/\/+$/, "")}/api/v1/videos`}</span> \{"\n"}
        {"  "}
        <span className="text-code-accent">-H</span>{" "}
        <span className="text-code-string">&quot;Authorization: Bearer $VIDCASTX_API_KEY&quot;</span> \{"\n"}
        {"  "}
        <span className="text-code-accent">-H</span>{" "}
        <span className="text-code-string">&quot;Content-Type: application/json&quot;</span> \{"\n"}
        {"  "}
        <span className="text-code-accent">-d</span> &apos;{"{ "}
        <span className="text-code-string">&quot;title&quot;</span>:{" "}
        <span className="text-code-string">&quot;Lesson 1&quot;</span>,{" "}
        <span className="text-code-string">&quot;filename&quot;</span>:{" "}
        <span className="text-code-string">&quot;lesson-1.mp4&quot;</span>
        {" }"}&apos;
      </code>
    </pre>
  );
}

interface QuickLinkProps {
  icon: Icon;
  to: "/developers/api-keys" | "/developers/webhooks" | "/developers/uploads";
  label: string;
  hint: string;
}

function QuickLink({ icon: Icon, to, label, hint }: QuickLinkProps) {
  return (
    <div className="hover:bg-secondary relative flex items-center gap-3 rounded-lg border p-3 transition-colors">
      <Icon aria-hidden className="text-secondary-foreground size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <Link to={to} className="text-sm font-medium after:absolute after:inset-0">
          {label}
        </Link>
        <p className="text-muted-foreground truncate text-xs">{hint}</p>
      </div>
      <ChevronRight aria-hidden className="text-quaternary size-4 shrink-0" />
    </div>
  );
}

/** How to start with the API: one call to copy, and the pages with keys, webhooks and direct uploads. */
export function ApiCard() {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const keys = useQuery({ ...apiKeysQueryOptions(orgId), enabled: canManage });
  const hooks = useQuery({ ...webhooksQueryOptions(orgId), enabled: canManage });
  const active = keys.data?.filter((key) => key.revokedAt === null).length;
  const endpoints = hooks.data?.length;
  const docsUrl = env.VITE_DOCS_URL;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Build with the API</CardTitle>
        <CardDescription>Upload from your server, get a signed webhook when the video is ready.</CardDescription>
        {docsUrl ? (
          <CardAction>
            <a
              href={docsUrl}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              <LinkExternal01 />
              API reference
            </a>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4 xl:flex-row">
        <Example />
        <div className="flex shrink-0 flex-col gap-2 xl:w-56">
          <QuickLink
            icon={Key01}
            to="/developers/api-keys"
            label="API keys"
            hint={
              active === undefined
                ? "Authenticate your servers"
                : active === 0
                  ? "None yet"
                  : `${String(active)} active`
            }
          />
          <QuickLink
            icon={Code02}
            to="/developers/webhooks"
            label="Webhooks"
            hint={
              endpoints === undefined
                ? "Hear when videos are ready"
                : endpoints === 0
                  ? "No endpoints yet"
                  : `${String(endpoints)} ${endpoints === 1 ? "endpoint" : "endpoints"}`
            }
          />
          <QuickLink icon={UploadCloud01} to="/developers/uploads" label="Direct uploads" hint="Browser to bucket" />
        </div>
      </CardContent>
    </Card>
  );
}
