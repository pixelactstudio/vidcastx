import { useCallback, useState } from "react";

/**
 * The answer to the server's captcha, kept across renders. An answer works once, so `renew` forgets it
 * and bumps `attempt`: pass `attempt` as the widget's `key` to draw a fresh challenge.
 */
export function useCaptchaAnswer() {
  const [token, setToken] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const renew = useCallback(() => {
    setToken(null);
    setAttempt((value) => value + 1);
  }, []);
  return { token, setToken, attempt, renew };
}
