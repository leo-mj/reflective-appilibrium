import { describe, it, expect } from "vitest";
import { narrowedTo } from "./argumentForm.js";

const form = (premises, conclusion = { id: "J10" }, negated = false) => ({
  premises,
  conclusion,
  negated,
  explanation: "",
});

describe("narrowedTo", () => {
  const before = form([{ id: "J7" }, { id: "P6" }, { id: "J4" }]);

  it("names the premise left, the conclusion and the premises it replaces", () => {
    expect(narrowedTo(before, form([{ id: "P6" }]))).toBe(
      "P6 alone would have to entail J10, a stronger claim than J7, P6 and J4 made together.",
    );
  });

  it("speaks of a new premise or conclusion, which has no id yet", () => {
    expect(
      narrowedTo(before, form([{ text: "New." }], { text: "Also new." })),
    ).toMatch(/^the new premise alone would have to entail the conclusion/);
  });

  it("says nothing of an argument that had one premise, or still has two", () => {
    expect(narrowedTo(form([{ id: "J7" }]), form([{ id: "J4" }]))).toBeNull();
    expect(narrowedTo(before, form([{ id: "J7" }, { id: "P6" }]))).toBeNull();
  });
});
