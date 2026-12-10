// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { FolderBreadcrumbs } from "#app/features/library/components/folder-breadcrumbs";
import { renderInApp } from "#app/test/render";

const ANCESTORS = [
  { id: "fld_courses", name: "Courses", parentId: null },
  { id: "fld_data", name: "Data literacy", parentId: "fld_courses" },
];

describe("FolderBreadcrumbs", () => {
  test("links every folder above the current one, which is the page", async () => {
    await renderInApp(<FolderBreadcrumbs ancestors={ANCESTORS} />);

    expect(screen.getByRole("link", { name: "Library" })).toHaveAttribute("href", "/library");
    expect(screen.getByRole("link", { name: "Courses" })).toHaveAttribute("href", "/library?folder=fld_courses");
    expect(screen.getByText("Data literacy")).toHaveAttribute("aria-current", "page");
  });

  test("keeps each separator beside the items, never inside one: a list item in a list item breaks hydration", async () => {
    await renderInApp(<FolderBreadcrumbs ancestors={ANCESTORS} />);

    const list = screen.getByRole("navigation", { name: "breadcrumb" }).querySelector("ol");
    expect(list?.querySelectorAll("li li")).toHaveLength(0);
    // Library, separator, Courses, separator, Data literacy.
    expect(list?.children).toHaveLength(5);
  });

  test("shows the library itself as the page at the root", async () => {
    await renderInApp(<FolderBreadcrumbs ancestors={[]} />);

    const library = screen.getByText("Library");
    expect(library).toHaveAttribute("aria-current", "page");
    // The current page is a span marked as a disabled link: nothing to follow.
    expect(library.closest("a")).toBeNull();
  });
});
