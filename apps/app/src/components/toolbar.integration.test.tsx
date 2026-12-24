// @vitest-environment jsdom
import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";

import { FilterMenu } from "#app/components/toolbar";

function StatusFilter() {
  const [value, setValue] = useState<"failed">();
  return (
    <FilterMenu
      label="Status"
      anyLabel="Any status"
      value={value}
      options={[{ value: "failed", label: "Failed" }]}
      onValueChange={setValue}
    />
  );
}

describe("FilterMenu", () => {
  test("closes on a choice and gives the focus back to its button", async () => {
    const user = userEvent.setup();
    render(<StatusFilter />);
    await user.click(screen.getByRole("button", { name: "Status: Any status" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Failed" }));

    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Status: Failed" })).toHaveFocus();
    });
  });
});
