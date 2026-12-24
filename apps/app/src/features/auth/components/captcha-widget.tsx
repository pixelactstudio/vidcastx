import { useEffect, useRef, useState } from "react";

import type { CaptchaConfig } from "#app/features/auth/utils/auth-config";
import { Notice } from "#app/components/notice";
import { CAPTCHA_SCRIPTS } from "#app/features/auth/utils/captcha";

/** The part of the Turnstile and hCaptcha browser APIs this widget uses; both share it. */
interface CaptchaApi {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      theme: "light" | "dark";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: CaptchaApi;
    hcaptcha?: CaptchaApi;
  }
}

const loading = new Map<string, Promise<void>>();

/** Adds the provider's script once per page and resolves when it has run. */
function loadScript(src: string): Promise<void> {
  const existing = loading.get(src);
  if (existing) return existing;
  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.addEventListener("load", () => {
      resolve();
    });
    script.addEventListener("error", () => {
      loading.delete(src);
      reject(new Error(`Could not load ${src}`));
    });
    document.head.append(script);
  });
  loading.set(src, promise);
  return promise;
}

function captchaApi(provider: CaptchaConfig["provider"]): CaptchaApi | undefined {
  return provider === "turnstile" ? window.turnstile : window.hcaptcha;
}

/**
 * The server's captcha challenge. `onToken` gets the answer, or `null` once it expires. An answer works
 * once: remount the widget (change its `key`) after each attempt to get a fresh challenge. `onToken`
 * must keep its identity across renders (a state setter does), or the challenge is drawn again.
 */
export function CaptchaWidget({
  captcha,
  onToken,
}: {
  captcha: CaptchaConfig;
  onToken: (token: string | null) => void;
}) {
  const { provider, siteKey } = captcha;
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let widgetId: string | undefined;
    let cancelled = false;

    async function mount() {
      try {
        await loadScript(CAPTCHA_SCRIPTS[provider]);
      } catch (error) {
        console.error("captcha: the script did not load", error);
        setFailed(true);
        return;
      }
      const api = captchaApi(provider);
      if (cancelled || !api || !container.current) return;
      widgetId = api.render(container.current, {
        sitekey: siteKey,
        theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
        callback: (token) => {
          onToken(token);
        },
        "expired-callback": () => {
          onToken(null);
        },
        "error-callback": () => {
          onToken(null);
        },
      });
    }

    void mount();
    return () => {
      cancelled = true;
      if (widgetId !== undefined) captchaApi(provider)?.remove(widgetId);
    };
  }, [provider, siteKey, onToken]);

  if (failed) {
    return (
      <Notice kind="error" title="The anti-bot check did not load">
        Allow it in your browser or reload the page.
      </Notice>
    );
  }
  return <div ref={container} className="min-h-16" />;
}
