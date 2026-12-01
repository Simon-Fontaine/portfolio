import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buttonVariants, cn } from "@portfolio/ui";

describe("packages/ui cn() with custom design tokens", () => {
  test("merges conflicting custom spacing, text, weight, and radius tokens", () => {
    assert.equal(cn("px-btn-x py-2", "px-3"), "py-2 px-3");
    assert.equal(cn("text-subhead", "text-2xl"), "text-2xl");
    assert.equal(cn("text-meta", "text-sm"), "text-sm");
    assert.equal(cn("font-semi", "font-normal"), "font-normal");
    assert.equal(cn("rounded-control", "rounded-tile"), "rounded-tile");
    assert.equal(cn("bg-surface", "bg-accent"), "bg-accent");
    assert.equal(cn("p-panel", "p-4"), "p-4");
  });

  test("preserves non-conflicting custom color and typography tokens", () => {
    const merged = cn("text-meta", "text-muted-foreground", "font-semi");
    assert.equal(merged, "text-meta text-muted-foreground font-semi");
  });

  test("buttonVariants lets consumer className override horizontal padding cleanly", () => {
    const classes = buttonVariants({ variant: "ghost", className: "px-3" });
    assert.ok(classes.includes("px-3"));
    assert.ok(!classes.includes("px-btn-x"));
  });
});
