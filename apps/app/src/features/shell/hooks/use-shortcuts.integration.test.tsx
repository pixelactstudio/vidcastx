// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { ConfirmDialog } from "#app/components/confirm-dialog";
import { SecretDialog } from "#app/components/secret-dialog";
import { useShortcuts } from "#app/features/shell/hooks/use-shortcuts";
import { renderInApp } from "#app/test/render";

function Page({ onShortcut, dialog }: { onShortcut: (id: string) => void; dialog?: "secret" | "confirm" }) {
  useShortcuts(onShortcut, vi.fn());
  return (
    <>
      <button type="button">On the page</button>
      <SecretDialog open={dialog === "secret"} title="Your new key" description="Shown once." onClose={vi.fn()}>
        <button type="button">Copy</button>
      </SecretDialog>
      <ConfirmDialog
        open={dialog === "confirm"}
        onOpenChange={vi.fn()}
        title="Delete it?"
        description="It is gone for good."
        confirmLabel="Delete"
        onConfirm={vi.fn()}
      />
    </>
  );
}

describe("useShortcuts", () => {
  test("runs a shortcut from anywhere on the page", async () => {
    const onShortcut = vi.fn();
    const { user } = await renderInApp(<Page onShortcut={onShortcut} />);

    await user.click(screen.getByRole("button", { name: "On the page" }));
    await user.keyboard("l");

    expect(onShortcut).toHaveBeenCalledExactlyOnceWith("live");
  });

  test.each([
    ["secret", "Copy"],
    ["confirm", "Delete"],
  ] as const)("does nothing while a %s dialog has the focus", async (dialog, button) => {
    const onShortcut = vi.fn();
    const { user } = await renderInApp(<Page onShortcut={onShortcut} dialog={dialog} />);

    (await screen.findByRole("button", { name: button })).focus();
    await user.keyboard("lu");

    expect(screen.getByRole("alertdialog")).toBeVisible();
    expect(onShortcut).not.toHaveBeenCalled();
  });
});
