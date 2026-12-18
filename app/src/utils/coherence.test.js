import { describe, it, expect } from "vitest";
import { coherenceFindings, computeCoherence } from "./coherence.js";

const el = (id, overrides = {}) => ({
  id,
  type: id.startsWith("P") ? "principle" : id.startsWith("T") ? "theory" : "judgment",
  status: "active",
  confidence: 1,
  origin: "user",
  text: `Text for ${id}`,
  addedRound: 1,
  ...overrides,
});

const rel = (from, to, type = "supports", overrides = {}) => ({
  from,
  to,
  type,
  explanation: "",
  addedRound: 1,
  ...overrides,
});

// ─── Tensions ─────────────────────────────────────────────────────────────────

describe("tensions", () => {
  it("reports a conflict between two held elements", () => {
    const { tensions } = computeCoherence(
      [el("J1"), el("P1")],
      [rel("J1", "P1", "conflicts")],
    );
    expect(tensions).toEqual(["J1 conflicts P1"]);
  });

  it("reports an undermining", () => {
    const { tensions } = computeCoherence(
      [el("J1"), el("P1")],
      [rel("J1", "P1", "undermines")],
    );
    expect(tensions).toEqual(["J1 undermines P1"]);
  });

  it("ignores relation types that are not tensions", () => {
    const elements = [el("J1"), el("P1")];
    for (const type of ["supports", "entails", "jointly_entails"]) {
      expect(computeCoherence(elements, [rel("J1", "P1", type)]).tensions).toEqual(
        [],
      );
    }
  });

  it("keeps a conflict and an undermining between the same pair apart", () => {
    // They are different observations about the same pair, not a duplicate.
    const { tensions } = computeCoherence(
      [el("J1"), el("P1")],
      [rel("J1", "P1", "conflicts"), rel("J1", "P1", "undermines")],
    );
    expect(tensions).toHaveLength(2);
  });

  it("does not repeat an identical relation recorded twice", () => {
    const { tensions } = computeCoherence(
      [el("J1"), el("P1")],
      [rel("J1", "P1", "conflicts"), rel("J1", "P1", "conflicts")],
    );
    expect(tensions).toEqual(["J1 conflicts P1"]);
  });

  it("treats the two directions as separate tensions", () => {
    const { tensions } = computeCoherence(
      [el("J1"), el("P1")],
      [rel("J1", "P1", "conflicts"), rel("P1", "J1", "conflicts")],
    );
    expect(tensions).toEqual(["J1 conflicts P1", "P1 conflicts J1"]);
  });
});

// ─── What counts as held ──────────────────────────────────────────────────────

describe("elements no longer held", () => {
  // P1 and J1 jointly preclude J2, so P1's own link read alone said P1
  // precludes J2 once J1 was given up: a tension nobody had drawn (audit L9).
  it.each(["withdrawn", "rejected", "possible"])(
    "drops a joint preclusion one of whose premises is %s",
    (status) => {
      const { tensions } = computeCoherence(
        [el("P1"), el("J1", { status }), el("J2")],
        [
          rel("P1", "J2", "jointly_precludes", { argumentId: "a" }),
          rel("J1", "J2", "jointly_precludes", { argumentId: "a" }),
        ],
      );
      expect(tensions).toEqual([]);
    },
  );

  it("keeps a joint preclusion whose premises are all held", () => {
    const { tensions } = computeCoherence(
      [el("P1"), el("J1"), el("J2")],
      [
        rel("P1", "J2", "jointly_precludes", { argumentId: "a" }),
        rel("J1", "J2", "jointly_precludes", { argumentId: "a" }),
      ],
    );
    expect(tensions).toEqual([
      "P1 jointly precludes J2",
      "J1 jointly precludes J2",
    ]);
  });

  it.each(["withdrawn", "rejected", "possible"])(
    "drops a conflict with a %s element",
    (status) => {
      // A conflict with a commitment you have given up is not a tension you
      // still have; with one you reject, it speaks for what you hold.
      const { tensions } = computeCoherence(
        [el("J1"), el("P1", { status })],
        [rel("J1", "P1", "conflicts")],
      );
      expect(tensions).toEqual([]);
    },
  );

  it.each(["withdrawn", "rejected", "possible"])(
    "does not list a %s element as an orphan",
    (status) => {
      const { orphans } = computeCoherence([el("J1", { status })], []);
      expect(orphans).toEqual([]);
    },
  );

  it("counts a revised element as held", () => {
    const { orphans } = computeCoherence([el("J1", { status: "revised" })], []);
    expect(orphans).toHaveLength(1);
  });

  it("ignores a withdrawn relation", () => {
    const { tensions } = computeCoherence(
      [el("J1"), el("P1")],
      [rel("J1", "P1", "conflicts", { status: "withdrawn" })],
    );
    expect(tensions).toEqual([]);
  });

  it("reads a relation's withdrawal from its history", () => {
    const { tensions } = computeCoherence(
      [el("J1"), el("P1")],
      [
        rel("J1", "P1", "conflicts", {
          history: [{ round: 2, type: "withdrawn" }],
        }),
      ],
    );
    expect(tensions).toEqual([]);
  });

  it("counts a relation that was withdrawn and reinstated", () => {
    const { tensions } = computeCoherence(
      [el("J1"), el("P1")],
      [
        rel("J1", "P1", "conflicts", {
          history: [
            { round: 2, type: "withdrawn" },
            { round: 3, type: "reinstated" },
          ],
        }),
      ],
    );
    expect(tensions).toEqual(["J1 conflicts P1"]);
  });
});

// ─── A rejected element is held false ─────────────────────────────────────────

// As rethon reads it: rejecting R is holding not-R. So what speaks for R from
// a held element pulls against the position, and what speaks against R, or
// comes from R, does not.
describe("a rejected element, read as its negation", () => {
  const rejected = (id) => el(id, { status: "rejected" });

  it.each(["entails", "supports"])(
    "reports a held element that %s a rejected one",
    (type) => {
      const { tensions } = computeCoherence(
        [el("P1"), rejected("J1")],
        [rel("P1", "J1", type)],
      );
      expect(tensions).toEqual([`P1 ${type} J1 (rejected)`]);
    },
  );

  it.each(["conflicts", "undermines", "precludes", "jointly_precludes"])(
    "finds no tension where a held element %s a rejected one",
    (type) => {
      // It speaks for the negation, which is what is held.
      const { tensions } = computeCoherence(
        [el("P1"), rejected("J1")],
        [rel("P1", "J1", type)],
      );
      expect(tensions).toEqual([]);
    },
  );

  it.each(["entails", "supports", "conflicts", "precludes"])(
    "finds nothing in a rejected element's own %s",
    (type) => {
      // Not-R implies none of what R does.
      const { tensions, possibleSupport } = computeCoherence(
        [rejected("J1"), el("P1")],
        [rel("J1", "P1", type)],
      );
      expect(tensions).toEqual([]);
      expect(possibleSupport).toEqual([]);
    },
  );

  it("reports a joint argument for it whose premises are all held", () => {
    const joint = (from) =>
      rel(from, "J1", "jointly_entails", { argumentId: "arg-1" });
    const { tensions } = computeCoherence(
      [el("P1"), el("T1"), rejected("J1")],
      [joint("P1"), joint("T1")],
    );
    expect(tensions).toEqual([
      "P1 jointly entails J1 (rejected)",
      "T1 jointly entails J1 (rejected)",
    ]);
  });

  it("does not report a joint argument with a premise not held", () => {
    // P1 alone does not entail J1, so denying J1 is consistent with it.
    const joint = (from) =>
      rel(from, "J1", "jointly_entails", { argumentId: "arg-1" });
    for (const status of ["withdrawn", "rejected"]) {
      const { tensions } = computeCoherence(
        [el("P1"), el("T1", { status }), rejected("J1")],
        [joint("P1"), joint("T1")],
      );
      expect(tensions).toEqual([]);
    }
  });

  it("ignores a withdrawn argument against it", () => {
    const { tensions } = computeCoherence(
      [el("P1"), rejected("J1")],
      [rel("P1", "J1", "entails", { status: "withdrawn" })],
    );
    expect(tensions).toEqual([]);
  });

  it("finds nothing between two rejected elements", () => {
    const { tensions } = computeCoherence(
      [rejected("P1"), rejected("J1")],
      [rel("P1", "J1", "entails")],
    );
    expect(tensions).toEqual([]);
  });

  it("follows arguments-only mode", () => {
    const elements = [el("P1"), rejected("J1")];
    const relations = [rel("P1", "J1", "supports")];
    const argsOnly = { showRelations: false };
    expect(computeCoherence(elements, relations, argsOnly).tensions).toEqual(
      [],
    );
  });

  it("connects what speaks to it, not what it speaks to", () => {
    // P1 bears on what is held, not-J1; J1's own support for T1 says nothing
    // about T1 once J1 is denied.
    const { orphans } = computeCoherence(
      [el("P1"), rejected("J1"), el("T1")],
      [rel("P1", "J1", "conflicts"), rel("J1", "T1", "supports")],
    );
    expect(orphans).toEqual(["T1 — not related to anything else"]);
  });
});

// ─── Orphans ──────────────────────────────────────────────────────────────────

describe("orphans", () => {
  it("lists an element with no relations at all", () => {
    const { orphans } = computeCoherence([el("J1")], []);
    expect(orphans).toEqual(["J1 — not related to anything else"]);
  });

  it("does not list an element that is related in either direction", () => {
    const elements = [el("J1"), el("P1")];
    expect(computeCoherence(elements, [rel("J1", "P1")]).orphans).toEqual([]);
    expect(computeCoherence(elements, [rel("P1", "J1")]).orphans).toEqual([]);
  });

  it("counts a tension as a connection", () => {
    // Being in conflict with something is still being attached to it.
    const { orphans } = computeCoherence(
      [el("J1"), el("P1")],
      [rel("J1", "P1", "conflicts")],
    );
    expect(orphans).toEqual([]);
  });

  it("lists an element whose only relation points at a withdrawn one", () => {
    // It is an orphan in fact, even though a relation exists on paper.
    const { orphans } = computeCoherence(
      [el("J1"), el("P1", { status: "withdrawn" })],
      [rel("J1", "P1")],
    );
    expect(orphans).toEqual(["J1 — not related to anything else"]);
  });

  it("lists several orphans in element order", () => {
    const { orphans } = computeCoherence([el("J1"), el("P1"), el("T1")], []);
    expect(orphans.map((o) => o.split(" ")[0])).toEqual(["J1", "P1", "T1"]);
  });
});

// ─── Following what the graph is drawing ──────────────────────────────────────

// With arguments-only mode on — the default — plain relations are not on
// screen. Counting them here described a graph the reader could not see:
// tensions with no edge behind them, and elements that looked stranded going
// unlisted because of a relation that was being hidden.
describe("arguments-only mode", () => {
  const argsOnly = { showRelations: false };

  it("drops a tension carried by a plain relation", () => {
    const { tensions } = computeCoherence(
      [el("J1"), el("P1")],
      [rel("J1", "P1", "undermines")],
      argsOnly,
    );
    expect(tensions).toEqual([]);
  });

  it("keeps a tension carried by an argument relation", () => {
    // Precluding says the premises entail the negation of the conclusion, and
    // it is drawn in the graph either way.
    const { tensions } = computeCoherence(
      [el("J1"), el("P1")],
      [rel("J1", "P1", "precludes")],
      argsOnly,
    );
    expect(tensions).toEqual(["J1 precludes P1"]);
  });

  it("reads jointly_precludes without the underscore", () => {
    const { tensions } = computeCoherence(
      [el("J1"), el("P1")],
      [rel("J1", "P1", "jointly_precludes")],
      argsOnly,
    );
    expect(tensions).toEqual(["J1 jointly precludes P1"]);
  });

  it("calls an element with only plain relations an orphan", () => {
    // It is drawn with no edges, so the section has to agree.
    const { orphans } = computeCoherence(
      [el("J1"), el("P1")],
      [rel("J1", "P1", "supports")],
      argsOnly,
    );
    expect(orphans).toHaveLength(2);
  });

  it("does not call an element in an argument an orphan", () => {
    const { orphans } = computeCoherence(
      [el("J1"), el("P1")],
      [rel("J1", "P1", "entails")],
      argsOnly,
    );
    expect(orphans).toEqual([]);
  });

  it("counts plain relations again once they are shown", () => {
    const elements = [el("J1"), el("P1")];
    const relations = [rel("J1", "P1", "undermines")];
    expect(computeCoherence(elements, relations, argsOnly)).toEqual({
      tensions: [],
      orphans: [
        "J1 — not related to anything else",
        "P1 — not related to anything else",
      ],
      possibleSupport: [],
    });
    expect(computeCoherence(elements, relations, { showRelations: true })).toEqual({
      tensions: ["J1 undermines P1"],
      orphans: [],
      possibleSupport: [],
    });
  });

  it("defaults to showing relations", () => {
    const { tensions } = computeCoherence(
      [el("J1"), el("P1")],
      [rel("J1", "P1", "conflicts")],
    );
    expect(tensions).toEqual(["J1 conflicts P1"]);
  });
});

// ─── Possible support ─────────────────────────────────────────────────────────

// The one place a withheld element is worth naming: something you hold neither
// way may still support, or be supported by, what you now hold — a reason to
// look at it again rather than a defect to fix.
describe("possible support", () => {
  const withdrawn = (id) => el(id, { status: "withdrawn" });
  const rejected = (id) => el(id, { status: "rejected" });

  it("finds a held element supporting a withdrawn one", () => {
    const { possibleSupport } = computeCoherence(
      [el("J1"), withdrawn("P1")],
      [rel("J1", "P1", "supports")],
    );
    expect(possibleSupport).toEqual(["J1 supports P1 (withdrawn)"]);
  });

  it("finds a withdrawn element supporting a held one", () => {
    const { possibleSupport } = computeCoherence(
      [withdrawn("J1"), el("P1")],
      [rel("J1", "P1", "supports")],
    );
    expect(possibleSupport).toEqual(["J1 (withdrawn) supports P1"]);
  });

  it("lists support for a rejected element as a tension instead", () => {
    // Rejected is held false: support for it pulls against the position.
    const { possibleSupport, tensions } = computeCoherence(
      [el("J1"), rejected("P1")],
      [rel("J1", "P1", "supports")],
    );
    expect(possibleSupport).toEqual([]);
    expect(tensions).toEqual(["J1 supports P1 (rejected)"]);
  });

  it.each(["entails", "jointly_entails"])("counts %s", (type) => {
    const { possibleSupport } = computeCoherence(
      [el("J1"), withdrawn("P1")],
      [rel("J1", "P1", type)],
    );
    expect(possibleSupport).toHaveLength(1);
  });

  it("reads jointly_entails without the underscore", () => {
    const { possibleSupport } = computeCoherence(
      [el("J1"), withdrawn("P1")],
      [rel("J1", "P1", "jointly_entails")],
    );
    expect(possibleSupport).toEqual(["J1 jointly entails P1 (withdrawn)"]);
  });

  it.each(["conflicts", "undermines", "precludes"])(
    "ignores %s, which is not support",
    (type) => {
      const { possibleSupport } = computeCoherence(
        [el("J1"), withdrawn("P1")],
        [rel("J1", "P1", type)],
      );
      expect(possibleSupport).toEqual([]);
    },
  );

  it("ignores a pair that is entirely held", () => {
    const { possibleSupport } = computeCoherence(
      [el("J1"), el("P1")],
      [rel("J1", "P1", "supports")],
    );
    expect(possibleSupport).toEqual([]);
  });

  it("ignores a pair that is entirely set aside", () => {
    // Neither end is a current commitment, so there is nothing to reconsider
    // it against.
    const { possibleSupport } = computeCoherence(
      [withdrawn("J1"), rejected("P1")],
      [rel("J1", "P1", "supports")],
    );
    expect(possibleSupport).toEqual([]);
  });

  it("ignores a withdrawn relation", () => {
    // Withdrawing the relation retracts the claim; that is not a reason to
    // reconsider the element.
    const { possibleSupport } = computeCoherence(
      [el("J1"), withdrawn("P1")],
      [rel("J1", "P1", "supports", { status: "withdrawn" })],
    );
    expect(possibleSupport).toEqual([]);
  });

  it("ignores a 'possible' element, which nobody has ruled on", () => {
    const { possibleSupport } = computeCoherence(
      [el("J1"), el("P1", { status: "possible" })],
      [rel("J1", "P1", "supports")],
    );
    expect(possibleSupport).toEqual([]);
  });

  it("does not repeat an identical relation recorded twice", () => {
    const { possibleSupport } = computeCoherence(
      [el("J1"), withdrawn("P1")],
      [rel("J1", "P1", "supports"), rel("J1", "P1", "supports")],
    );
    expect(possibleSupport).toHaveLength(1);
  });

  it("does not make the held side an orphan", () => {
    // The relation is real, so J1 is attached — just to something set aside.
    // Orphans only count relations between held elements, so it is listed.
    const { orphans, possibleSupport } = computeCoherence(
      [el("J1"), withdrawn("P1")],
      [rel("J1", "P1", "supports")],
    );
    expect(possibleSupport).toHaveLength(1);
    expect(orphans).toEqual(["J1 — not related to anything else"]);
  });

  it("drops a plain supports edge in arguments-only mode", () => {
    const elements = [el("J1"), withdrawn("P1")];
    const relations = [rel("J1", "P1", "supports")];
    expect(
      computeCoherence(elements, relations, { showRelations: false })
        .possibleSupport,
    ).toEqual([]);
    expect(
      computeCoherence(elements, relations, { showRelations: true })
        .possibleSupport,
    ).toHaveLength(1);
  });

  it("keeps an entails edge in arguments-only mode", () => {
    const { possibleSupport } = computeCoherence(
      [el("J1"), withdrawn("P1")],
      [rel("J1", "P1", "entails")],
      { showRelations: false },
    );
    expect(possibleSupport).toHaveLength(1);
  });
});

// ─── Edges ────────────────────────────────────────────────────────────────────

describe("degenerate inputs", () => {
  it("handles an empty process", () => {
    expect(computeCoherence([], [])).toEqual({
      tensions: [],
      orphans: [],
      possibleSupport: [],
    });
  });

  it("ignores a relation naming an element that does not exist", () => {
    const { tensions, orphans } = computeCoherence(
      [el("J1")],
      [rel("J1", "GONE", "conflicts")],
    );
    expect(tensions).toEqual([]);
    expect(orphans).toEqual(["J1 — not related to anything else"]);
  });
});

// ─── What each line is about ──────────────────────────────────────────────────

// The text panel selects a finding's subject from the keyboard, so each line
// carries it: the relation as held, which selection compares by identity.
describe("coherenceFindings", () => {
  it("carries each line's relation or element beside its text", () => {
    const conflict = rel("J1", "P1", "conflicts");
    const support = rel("J2", "P1", "supports");
    const { tensions, orphans, possibleSupport } = coherenceFindings(
      [el("J1"), el("P1"), el("J2", { status: "withdrawn" }), el("J3")],
      [conflict, support],
    );
    expect(tensions).toEqual([{ text: "J1 conflicts P1", relation: conflict }]);
    expect(tensions[0].relation).toBe(conflict);
    expect(orphans).toEqual([
      { text: "J3 — not related to anything else", element: "J3" },
    ]);
    expect(possibleSupport[0].relation).toBe(support);
  });

  it("is computeCoherence's lines, word for word", () => {
    const elements = [el("J1"), el("P1"), el("J3")];
    const relations = [rel("J1", "P1", "conflicts")];
    const findings = coherenceFindings(elements, relations);
    const texts = computeCoherence(elements, relations);
    for (const kind of ["tensions", "orphans", "possibleSupport"])
      expect(findings[kind].map((f) => f.text)).toEqual(texts[kind]);
  });
});
