// What a screen reader hears when the process changes, briefly: it is said
// after every change.
import { describe, it, expect } from "vitest";
import { brief, stepAnnouncement } from "./stepAnnouncement.js";

const entry = (round, changes) => ({
  round,
  findings: "",
  decision: "",
  changes,
});
const at = (round, log = [], extra = {}) => ({
  round,
  elements: [],
  relations: [],
  log,
  ...extra,
});

const S2 = at(2, [entry(1, "J1 added"), entry(2, "J2 added")]);
const S3 = at(3, [...S2.log, entry(3, "J2 withdrawn")]);

describe("brief", () => {
  it.each([
    ["J3 added", "J3 added"],
    ["J3 withdrawn", "J3 withdrawn"],
    ["J1 → P1 (supports) added", "J1 → P1 (supports) added"],
    [
      "J7, J8 added; J1, J2 → J5 (entails) added",
      "J7, J8 added; J1, J2 → J5 (entails) added",
    ],
    ["Argument J1, J2 → J5 reinstated", "Argument J1, J2 → J5 reinstated"],
  ])("says %j as itself", (changes, said) => {
    expect(brief(changes)).toBe(said);
  });

  it("says a revision by what was revised, not the wording it replaced", () => {
    expect(brief("J3 — text: Lying is wrong. → Lying is mostly wrong.")).toBe(
      "J3 revised",
    );
    expect(
      brief(
        "Argument J1, J2 → J5 — type: entails → precludes; explanation: a → b",
      ),
    ).toBe("Argument J1, J2 → J5 revised");
  });

  it("says suggestions taken in without their wording, whatever it holds", () => {
    expect(brief("J4 added as withheld: A; B. J9 added as x: y")).toBe(
      "J4 added as withheld",
    );
    expect(brief("J4 added as rejected: A.; J5 added as rejected: B.")).toBe(
      "J4, J5 added as rejected",
    );
  });

  it("says a line written before the log was worded so", () => {
    expect(brief("J2: status → withdrawn")).toBe("J2 withdrawn");
    expect(brief("J1 → P1: status → active")).toBe("J1 → P1 reinstated");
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
