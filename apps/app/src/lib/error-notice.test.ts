import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";

import { errorNotice, failureToast } from "./error-notice";

describe("errorNotice", () => {
  it("words the refusals the server names", () => {
    expect(
      errorNotice({ code: "SIGN_UP_INVITE_ONLY", message: "Sign-up on this server is by invitation only." }),
    ).toEqual({
      title: "This address was not invited",
      text: "Use the link in your invitation email.",
    });
    expect(errorNotice({ code: "INVALID_BACKUP_CODE", message: "Invalid backup code" }).title).toBe(
      "That backup code did not work",
    );
  });

  it("keeps the server's sentence for everything else", () => {
    expect(errorNotice({ code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" })).toEqual({
      title: "Invalid email or password",
    });
    expect(errorNotice({ code: null, message: "Could not sign in" })).toEqual({ title: "Could not sign in" });
    // A code that is also the name of something on an object.
    expect(errorNotice({ code: "constructor", message: "Odd" })).toEqual({ title: "Odd" });
  });
});

describe("failureToast", () => {
  it("says what failed and why, without saying the same thing twice", () => {
    const error = vi.spyOn(toast, "error").mockReturnValue("id");
    failureToast("Could not save the video", "The title is too long");
    failureToast("Could not sign out", "Could not sign out");
    expect(error.mock.calls).toEqual([
      ["Could not save the video", { description: "The title is too long", duration: Infinity }],
      ["Could not sign out", { description: undefined, duration: Infinity }],
    ]);
    error.mockRestore();
  });
});
