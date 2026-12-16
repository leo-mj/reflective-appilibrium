// What a screen reader hears when the process changes, briefly: it is said
// after every change.
import { describe, it, expect } from "vitest";
import { brief, stepAnnouncement } from "./stepAnnouncement.js";

const entry = (round, findings) => ({
  round,
  findings,
  options: "",
  decision: "",
  changes: "",
});
const at = (round, log = [], extra = {}) => ({
  round,
  elements: [],
  relations: [],
  log,
  ...extra,
});

const S2 = at(2, [
  entry(1, "J1 was added by the user."),
  entry(2, "J2 was added by the user."),
]);
const S3 = at(3, [
  ...S2.log,
  entry(3, "J2 was withdrawn by the user. It no longer fits."),
]);

describe("brief", () => {
  it.each([
    ["J3 was added by the user.", "J3 added"],
    ["J3 was reworded by the user in the text panel.", "J3 reworded"],
    ["J3 was reworded by the user on the graph's element card.", "J3 reworded"],
    ["J3's confidence was changed by the user.", "J3's confidence changed"],
    ["Relation J1 → P1 was added by the user.", "Relation J1 → P1 added"],
    [
      "Argument J1, J2 → J5 was added by the user, with J7, J8.",
      "Argument J1, J2 → J5 added, with J7, J8",
    ],
    ["Argument (a1) withdrawn by the user.", "Argument (a1) withdrawn"],
    ["2 suggestions rejected.", "2 suggestions rejected"],
  ])("says %j as %j", (findings, said) => {
    expect(brief(findings)).toBe(said);
  });

  it("keeps only the first sentence", () => {
    expect(brief("J2 was withdrawn by the user. It no longer fits.")).toBe(
      "J2 withdrawn",
    );
  });
});

describe("a new step", () => {
  it("is its log entry, made brief", () => {
    expect(stepAnnouncement(S2, S3)).toBe("J2 withdrawn");
  });

  it("is the notice's words where the change left one, and no undo hint", () => {
    expect(
      stepAnnouncement(S2, S3, { notice: { text: "J2 withdrawn", step: 3 } }),
    ).toBe("J2 withdrawn");
  });

  it("is not a notice left from another step", () => {
    expect(
      stepAnnouncement(S2, S3, { notice: { text: "J1 reworded", step: 2 } }),
    ).toBe("J2 withdrawn");
  });

  it("says the step where it wrote no log entry", () => {
    expect(stepAnnouncement(S2, at(3, S2.log))).toBe("step 3");
  });
});

describe("undo and redo", () => {
  it("name the step taken away or brought back", () => {
    expect(stepAnnouncement(S3, S2, { verb: "undo" })).toBe(
      "Undone: J2 withdrawn",
    );
    expect(stepAnnouncement(S2, S3, { verb: "redo" })).toBe(
      "Redone: J2 withdrawn",
    );
  });

  it("name it in the words it was said in", () => {
    const said = { 3: "J2: confidence set to High" };
    expect(stepAnnouncement(S3, S2, { verb: "undo", said })).toBe(
      "Undone: J2: confidence set to High",
    );
    expect(stepAnnouncement(S2, S3, { verb: "redo", said })).toBe(
      "Redone: J2: confidence set to High",
    );
  });

  it("name a round closed or reopened, which is no step", () => {
    const closed = { ...S3, roundEnds: [3] };
    expect(stepAnnouncement(closed, S3, { verb: "undo" })).toBe(
      "Undone: round 1 reopened",
    );
    expect(stepAnnouncement(S3, closed, { verb: "redo" })).toBe(
      "Redone: round 1 closed",
    );
  });

  it("say the bare word for what changed no step and no round", () => {
    const grouped = { ...S3, groups: [{ id: "G1" }] };
    expect(stepAnnouncement(grouped, S3, { verb: "undo" })).toBe("Undone");
    expect(stepAnnouncement(S3, grouped, { verb: "redo" })).toBe("Redone");
  });
});

describe("what is not announced", () => {
  it("is the same state, or a jump of more than a step", () => {
    expect(stepAnnouncement(S3, S3)).toBeNull();
    expect(stepAnnouncement(at(0), S3)).toBeNull();
    expect(stepAnnouncement(null, S3)).toBeNull();
  });

  it("is a change that took no step, such as a group made", () => {
    expect(stepAnnouncement(S3, { ...S3, groups: [] })).toBeNull();
  });
});

it("says a round closed by hand or by the workflow", () => {
  expect(stepAnnouncement(S3, { ...S3, roundEnds: [3] })).toBe(
    "Round 1 closed",
  );
});
