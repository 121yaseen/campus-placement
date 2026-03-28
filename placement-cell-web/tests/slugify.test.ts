import { describe, expect, it } from "vitest";

import { slugify } from "@/lib/utils/slugify";

describe("slugify", () => {
  it("normalizes spaces, punctuation, and casing", () => {
    expect(slugify("  Placement Cell @ Alpha College  ")).toBe(
      "placement-cell-alpha-college",
    );
  });

  it("collapses duplicate separators", () => {
    expect(slugify("Data   Science---2026")).toBe("data-science-2026");
  });
});
