// @vitest-environment jsdom
import { StrictMode } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useREActions } from "./useREActions.js";
import { textAtRound, isWithdrawnNow } from "../utils/stateUtils.js";
import { makeEmptyState } from "../state.js";

// The real validator stays: the Argdown reader validates what it builds with it.
vi.mock("../utils/importMarkdown.js", async (importOriginal) => ({
  ...(await importOriginal()),
  importStateFromFile: vi.fn(),
}));
import { importStateFromFile } from "../utils/importMarkdown.js";

afterEach(() => vi.clearAllMocks());

// ─── Fixtures ─────────────────────────────────────────────────────────────────

function makeEl(overrides = {}) {
  return {
    id: "J1",
    type: "judgment",
    status: "active",
    confidence: 1.0,
    origin: "user",
    text: "Original text",
    addedRound: 1,
    ...overrides,
  };
}

function makeRel(overrides = {}) {
  return {
    from: "J1",
    to: "P1",
    type: "supports",
    explanation: "J1 supports P1",
    addedRound: 1,
    ...overrides,
  };
}

function baseState(overrides = {}) {
  return {
    topic: "Test topic",
    phase: 1,
    round: 1,
    elements: [makeEl()],
    relations: [makeRel()],
    coherence: { tensions: [], orphans: [], clusters: [] },
    log: [],
    ...overrides,
  };
}

// ─── A new process ────────────────────────────────────────────────────────────

// `round` counts steps, one per change. A process nothing has happened in is
// at step 0, so two additions reach step 2 — it used to start at 1, from when
// the field counted rounds, and read "Step 3".
describe("a new process", () => {
  it("starts at step 0, and its first change is step 1", () => {
    const fresh = makeEmptyState("A topic");
    expect(fresh.round).toBe(0);

    const { result } = renderHook(() => useREActions(fresh));
    for (const text of ["First.", "Second."]) {
      act(() => {
        result.current.handleAddElement({
          type: "judgment",
          text,
          confidence: 0.67,
          origin: "user",
        });
      });
    }
    expect(result.current.state.round).toBe(2);
    expect(result.current.state.elements.map((e) => e.addedRound)).toEqual([
      1, 2,
    ]);
  });
});

// ─── handleAddElement ─────────────────────────────────────────────────────────

describe("handleAddElement", () => {
  it("appends element with generated id, active status, and addedRound", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddElement({
        type: "judgment",
        text: "New judgment",
        confidence: 0.67,
        origin: "user",
      });
    });
    const els = result.current.state.elements;
    expect(els).toHaveLength(2);
    expect(els[1].id).toBe("J2");
    expect(els[1].status).toBe("active");
    expect(els[1].addedRound).toBe(2);
    expect(els[1].text).toBe("New judgment");
  });

  it("increments state.round", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddElement({ type: "judgment", text: "x", confidence: 1.0, origin: "user" });
    });
    expect(result.current.state.round).toBe(2);
  });

  it("appends a log entry with decision 'Added'", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddElement({ type: "judgment", text: "x", confidence: 1.0, origin: "user" });
    });
    expect(result.current.state.log).toHaveLength(1);
    expect(result.current.state.log[0].decision).toBe("Added");
    expect(result.current.state.log[0].round).toBe(2);
  });

  it("sets recentlyAdded to the new element id and clears recentlyAddedRel", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    // Populate recentlyAddedRel first so the clearing assertion is non-vacuous
    act(() => {
      result.current.handleAddRelation({ from: "J1", to: "P1", type: "conflicts", explanation: "" });
    });
    expect(result.current.recentlyAddedRel).not.toBeNull();
    act(() => {
      result.current.handleAddElement({ type: "principle", text: "P", confidence: 1.0, origin: "user" });
    });
    expect(result.current.recentlyAdded).toBe("P1");
    expect(result.current.recentlyAddedRel).toBeNull();
  });

  it("clears selected", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleSelectNode("J1"));
    expect(result.current.selected).toBe("J1");
    act(() => {
      result.current.handleAddElement({ type: "judgment", text: "x", confidence: 1.0, origin: "user" });
    });
    expect(result.current.selected).toBeNull();
  });

  it("clears selectedRel", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    const rel = result.current.state.relations[0];
    act(() => result.current.handleSelectRel(rel));
    expect(result.current.selectedRel).toBe(rel);
    act(() => {
      result.current.handleAddElement({ type: "judgment", text: "x", confidence: 1.0, origin: "user" });
    });
    expect(result.current.selectedRel).toBeNull();
  });

  it("generates IDs independently per type", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })));
    act(() => {
      result.current.handleAddElement({ type: "principle", text: "P", confidence: 1.0, origin: "user" });
    });
    expect(result.current.state.elements[0].id).toBe("P1");
    act(() => {
      result.current.handleAddElement({ type: "theory", text: "T", confidence: 1.0, origin: "user" });
    });
    expect(result.current.state.elements[1].id).toBe("T1");
  });
});

// ─── handleAddNewArgument ─────────────────────────────────────────────────────

describe("handleAddNewArgument", () => {
  const written = (overrides = {}) => ({
    premises: [
      { type: "principle", text: "Lying is wrong.", confidence: 0.67 },
      { type: "judgment", text: "Telling Ann X is lying.", confidence: 0.67 },
    ],
    conclusion: { type: "judgment", text: "Don't tell Ann X.", confidence: 0.67 },
    negated: false,
    explanation: "Modus ponens",
    origin: "Leo",
    ...overrides,
  });

  it("adds the elements and a joint argument between them, as one round", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleAddNewArgument(written()));
    const { elements, relations, round, log } = result.current.state;

    expect(elements.slice(1).map((e) => [e.id, e.text, e.origin])).toEqual([
      ["P1", "Lying is wrong.", "Leo"],
      ["J2", "Telling Ann X is lying.", "Leo"],
      ["J3", "Don't tell Ann X.", "Leo"],
    ]);
    const added = relations.slice(1);
    expect(added.map((r) => [r.from, r.to, r.type])).toEqual([
      ["P1", "J3", "jointly_entails"],
      ["J2", "J3", "jointly_entails"],
    ]);
    expect(added[0].argumentId).toBeTruthy();
    expect(added[0].argumentId).toBe(added[1].argumentId);
    expect(added[0].explanation).toBe("Modus ponens");
    expect(round).toBe(2);
    expect(log).toHaveLength(1);
    expect(result.current.recentlyAddedRel).toBe(added[1]);
  });

  it("is a plain preclusion with one premise, negated", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() =>
      result.current.handleAddNewArgument(
        written({ premises: written().premises.slice(0, 1), negated: true }),
      ),
    );
    expect(result.current.state.relations.at(-1).type).toBe("precludes");
  });

  it("numbers past elements the add bar never sees", () => {
    // `possible` elements are left out of the bar's list, but their ids are
    // taken all the same.
    const { result } = renderHook(() =>
      useREActions(
        baseState({ elements: [makeEl(), makeEl({ id: "J2", status: "possible" })] }),
      ),
    );
    act(() => result.current.handleAddNewArgument(written()));
    expect(result.current.state.elements.slice(2).map((e) => e.id)).toEqual([
      "P1",
      "J3",
      "J4",
    ]);
  });

  it("takes elements already on the board by id, adding only the new ones", () => {
    const { result } = renderHook(() =>
      useREActions(
        baseState({
          elements: [makeEl(), makeEl({ id: "P1", type: "principle" })],
        }),
      ),
    );
    act(() =>
      result.current.handleAddNewArgument(
        written({
          premises: [{ id: "P1" }, written().premises[0]],
          conclusion: { id: "J1" },
        }),
      ),
    );
    const { elements, relations, log } = result.current.state;
    expect(elements.map((e) => e.id)).toEqual(["J1", "P1", "P2"]);
    expect(relations.slice(1).map((r) => [r.from, r.to])).toEqual([
      ["P1", "J1"],
      ["P2", "J1"],
    ]);
    expect(log.at(-1).findings).toContain("with P2");
  });

  it("is undone in one step", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleAddNewArgument(written()));
    act(() => result.current.handleUndo());
    expect(result.current.state.elements).toHaveLength(1);
    expect(result.current.state.relations).toHaveLength(1);
  });
});

// ─── handleAddRelation ────────────────────────────────────────────────────────

describe("handleAddRelation", () => {
  it("appends relation with addedRound set to next round", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddRelation({ from: "J1", to: "P1", type: "conflicts", explanation: "They conflict" });
    });
    const rels = result.current.state.relations;
    expect(rels).toHaveLength(2);
    expect(rels[1].type).toBe("conflicts");
    expect(rels[1].addedRound).toBe(2);
  });

  it("groups an argument type under a generated argumentId", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddRelation({ from: "J1", to: "P1", type: "entails", explanation: "" });
    });
    expect(result.current.state.relations.at(-1).argumentId).toMatch(/^arg-/);
  });

  it("leaves a dialectical type ungrouped", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddRelation({ from: "J1", to: "P1", type: "undermines", explanation: "" });
    });
    expect(result.current.state.relations.at(-1).argumentId).toBeUndefined();
  });

  it("keeps a caller-supplied argumentId so joint premises stay together", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddRelation({
        from: "J1", to: "P1", type: "jointly_entails", argumentId: "arg-fixed", explanation: "",
      });
    });
    expect(result.current.state.relations.at(-1).argumentId).toBe("arg-fixed");
  });

  it("pins the new relation without selecting it when pinRecent is set", () => {
    // How the argument panels add the last premise: highlight it, but leave the
    // user's current selection alone.
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleSelectNode("J1"));
    act(() => {
      result.current.handleAddRelation(
        { from: "J1", to: "P1", type: "undermines", explanation: "" },
        { select: false, pinRecent: true },
      );
    });
    expect(result.current.recentlyAddedRel).toMatchObject({ from: "J1", to: "P1" });
    expect(result.current.recentlyAdded).toBeNull();
    expect(result.current.selected).toBe("J1");
  });

  it("leaves a withdrawn endpoint withdrawn", () => {
    // An argument may rest on a premise that was withdrawn later; recording it
    // must not quietly bring that premise back into the position.
    const withdrawn = makeEl({ id: "J2", status: "withdrawn", withdrawnRound: 1 });
    const { result } = renderHook(() =>
      useREActions(baseState({ elements: [makeEl(), withdrawn] })),
    );
    act(() => {
      result.current.handleAddRelation({ from: "J2", to: "P1", type: "entails", explanation: "" });
    });
    expect(result.current.state.elements.find((e) => e.id === "J2")).toEqual(withdrawn);
  });

  it("increments state.round and appends a log entry", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddRelation({ from: "J1", to: "P1", type: "undermines", explanation: "" });
    });
    expect(result.current.state.round).toBe(2);
    expect(result.current.state.log).toHaveLength(1);
    expect(result.current.state.log[0].decision).toBe("Added");
  });

  it("sets recentlyAddedRel and clears selected when select=true (default)", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleSelectNode("J1"));
    expect(result.current.selected).toBe("J1");
    act(() => {
      result.current.handleAddRelation({ from: "J1", to: "P1", type: "undermines", explanation: "" });
    });
    expect(result.current.recentlyAddedRel).toMatchObject({ from: "J1", to: "P1", type: "undermines", addedRound: 2 });
    expect(result.current.selected).toBeNull();
  });

  it("clears recentlyAdded when select=true (default)", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    // Populate recentlyAdded via an element add, then add a relation and assert it's cleared
    act(() => {
      result.current.handleAddElement({ type: "judgment", text: "x", confidence: 1.0, origin: "user" });
    });
    expect(result.current.recentlyAdded).toBe("J2");
    act(() => {
      result.current.handleAddRelation({ from: "J1", to: "P1", type: "undermines", explanation: "" });
    });
    expect(result.current.recentlyAdded).toBeNull();
  });

  it("does not update recentlyAddedRel when select=false", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    // Set recentlyAddedRel to a known value first
    act(() => {
      result.current.handleAddRelation({ from: "J1", to: "P1", type: "conflicts", explanation: "" });
    });
    const firstRel = result.current.recentlyAddedRel;
    expect(firstRel).not.toBeNull();
    // Adding with select=false should leave recentlyAddedRel unchanged
    act(() => {
      result.current.handleAddRelation(
        { from: "J1", to: "P1", type: "undermines", explanation: "" },
        { select: false },
      );
    });
    expect(result.current.recentlyAddedRel).toBe(firstRel);
  });

  // A copy of a held relation was a step, a second edge and "Covers: J1, J1"
  // in the export (audit L5).
  it("adds nothing when the same relation is already held", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddRelation({ from: "J1", to: "P1", type: "supports", explanation: "Again" });
    });
    expect(result.current.state.relations).toHaveLength(1);
    expect(result.current.state.round).toBe(1);
    expect(result.current.state.log).toHaveLength(0);
  });

  it("adds it again once the held one is withdrawn", () => {
    const withdrawn = makeRel({ status: "withdrawn", history: [{ round: 1, type: "withdrawn" }] });
    const { result } = renderHook(() => useREActions(baseState({ relations: [withdrawn] })));
    act(() => {
      result.current.handleAddRelation({ from: "J1", to: "P1", type: "supports", explanation: "" });
    });
    expect(result.current.state.relations).toHaveLength(2);
  });
});

// ─── handleEditSave ───────────────────────────────────────────────────────────

describe("handleEditSave", () => {
  it("updates element text and sets status to 'revised'", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleEditRequest("J1"));
    act(() => {
      result.current.handleEditSave({ text: "Updated text", confidence: 1.0, type: "judgment", origin: "user" });
    });
    const el = result.current.state.elements[0];
    expect(el.text).toBe("Updated text");
    expect(el.status).toBe("revised");
  });

  it("logs whose wording changed, not only how", () => {
    // History's log box shows `changes` alone, which used to read
    // "text: … → …" with no element in it.
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleEditRequest("J1"));
    act(() => {
      result.current.handleEditSave({ text: "New text", confidence: 1.0, type: "judgment", origin: "user" });
    });
    expect(result.current.state.log.at(-1).changes).toBe(
      "J1 — text: Original text → New text",
    );
  });

  it("stores original text in previousText and sets revisedRound", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleEditRequest("J1"));
    act(() => {
      result.current.handleEditSave({ text: "New text", confidence: 1.0, type: "judgment", origin: "user" });
    });
    const el = result.current.state.elements[0];
    expect(el.previousText).toBe("Original text");
    expect(el.revisedRound).toBe(2);
  });

  it("revises on confidence alone, recording no previous wording", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleEditRequest("J1"));
    act(() => {
      result.current.handleEditSave({ text: "Original text", confidence: 0.33, type: "judgment", origin: "user" });
    });
    const el = result.current.state.elements[0];
    expect(el.status).toBe("revised");
    expect(el.revisedRound).toBe(2);
    expect(el.previousText).toBeUndefined();
    expect(el.history.at(-1)).toEqual({ round: 2, type: "revised" });
  });

  it("strips withdrawnRound and reason from the revised element", () => {
    const elWithWithdrawn = makeEl({ withdrawnRound: 1, reason: "old reason" });
    const { result } = renderHook(() => useREActions(baseState({ elements: [elWithWithdrawn] })));
    act(() => result.current.handleEditRequest("J1"));
    act(() => {
      result.current.handleEditSave({ text: "New text", confidence: 1.0, type: "judgment", origin: "user" });
    });
    const el = result.current.state.elements[0];
    expect(el.withdrawnRound).toBeUndefined();
    expect(el.reason).toBeUndefined();
  });

  it("keeps a rejected element rejected, and its reason", () => {
    const rejected = makeEl({
      status: "rejected",
      reason: "Too strong",
      history: [{ round: 1, type: "rejected", reason: "Too strong" }],
    });
    const { result } = renderHook(() =>
      useREActions(baseState({ elements: [rejected] })),
    );
    act(() => result.current.handleEditRequest("J1"));
    act(() => {
      result.current.handleEditSave({
        text: "Narrower",
        confidence: 1.0,
        type: "judgment",
        origin: "user",
      });
    });
    const el = result.current.state.elements[0];
    expect(el).toMatchObject({
      status: "rejected",
      reason: "Too strong",
      text: "Narrower",
    });
    expect(el.history.slice(1)).toEqual([
      { round: 2, type: "revised", previousText: "Original text" },
    ]);
  });

  it("increments state.round", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleEditRequest("J1"));
    act(() => {
      result.current.handleEditSave({ text: "x", confidence: 1.0, type: "judgment", origin: "user" });
    });
    expect(result.current.state.round).toBe(2);
  });

  it("appends log entry with diff string when fields changed", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleEditRequest("J1"));
    act(() => {
      result.current.handleEditSave({ text: "New text", confidence: 0.33, type: "judgment", origin: "user" });
    });
    const { changes } = result.current.state.log[0];
    expect(changes).toContain("text:");
    expect(changes).toContain("confidence:");
  });

  // This used to advance the round, mark the element revised and log "No
  // fields changed": a revision that did not happen, in the history, the log and
  // what the process review reads.
  it("changes nothing when nothing differs, and closes the dialog", () => {
    const initial = baseState();
    const { result } = renderHook(() => useREActions(initial));
    act(() => result.current.handleEditRequest("J1"));
    act(() => {
      result.current.handleEditSave({
        text: "Original text",
        confidence: 1.0,
        type: "judgment",
        origin: "user",
      });
    });
    expect(result.current.state).toBe(initial);
    expect(result.current.editingEl).toBeNull();
    expect(result.current.canUndo).toBe(false);
  });

  it("leaves a withdrawn element withdrawn when nothing differs", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleWithdrawConfirm("J1", "Too broad"));
    const before = result.current.state;
    act(() => result.current.handleEditRequest("J1"));
    act(() => {
      result.current.handleEditSave({
        text: "Original text",
        confidence: 1.0,
        type: "judgment",
        origin: "user",
      });
    });
    expect(result.current.state).toBe(before);
    expect(isWithdrawnNow(result.current.state.elements[0])).toBe(true);
  });

  it("logs only the fields the dialog changed", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleEditRequest("J1"));
    act(() => {
      result.current.handleEditSave({ text: "New text", confidence: 1.0, type: "judgment", origin: "user" });
    });
    // The dialog has no status field; comparing one logged "status: active → undefined".
    expect(result.current.state.log[0].changes).toBe("J1 — text: Original text → New text");
  });

  it("clears editingEl after save", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleEditRequest("J1"));
    expect(result.current.editingEl).not.toBeNull();
    act(() => {
      result.current.handleEditSave({ text: "x", confidence: 1.0, type: "judgment", origin: "user" });
    });
    expect(result.current.editingEl).toBeNull();
  });
});

// ─── handleReviseElementText ──────────────────────────────────────────────────
//
// Used by Detect Arguments when the user rewords an existing premise so the
// reconstruction goes through. Must record the same revision bookkeeping as the
// edit modal, and must not fire when the text is unchanged.

describe("handleReviseElementText", () => {
  it("updates text and records the revision like handleEditSave does", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleReviseElementText("J1", "Reworded text"));
    const el = result.current.state.elements[0];
    expect(el.text).toBe("Reworded text");
    expect(el.status).toBe("revised");
    expect(el.previousText).toBe("Original text");
    expect(el.revisedRound).toBe(2);
    expect(result.current.state.round).toBe(2);
  });

  it("marks an LLM-authored element as user-edited", () => {
    const { result } = renderHook(() =>
      useREActions(baseState({ elements: [makeEl({ origin: "gpt-4o" })] })),
    );
    act(() => result.current.handleReviseElementText("J1", "Reworded text"));
    expect(result.current.state.elements[0].origin).toBe("gpt-4o & user");
  });

  it("leaves a user-authored origin unchanged", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleReviseElementText("J1", "Reworded text"));
    expect(result.current.state.elements[0].origin).toBe("user");
  });

  it("is a no-op when the text is unchanged", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleReviseElementText("J1", "Original text"));
    expect(result.current.state.elements[0].status).toBe("active");
    expect(result.current.state.round).toBe(1);
    expect(result.current.state.log).toHaveLength(0);
  });

  it("is a no-op for an unknown element id", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleReviseElementText("J99", "Reworded text"));
    expect(result.current.state.elements[0].text).toBe("Original text");
    expect(result.current.state.round).toBe(1);
  });

  it("leaves other elements untouched", () => {
    const { result } = renderHook(() =>
      useREActions(
        baseState({
          elements: [makeEl(), makeEl({ id: "P1", type: "principle" })],
        }),
      ),
    );
    act(() => result.current.handleReviseElementText("J1", "Reworded text"));
    const p1 = result.current.state.elements[1];
    expect(p1.text).toBe("Original text");
    expect(p1.status).toBe("active");
  });

  // The text panel's click-to-reword: one step, logged as made there, and
  // undone in one.
  it("logs the wording it is given, as one undoable step", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() =>
      result.current.handleReviseElementText(
        "J1",
        "Reworded text",
        "J1 was reworded by the user in the text panel.",
      ),
    );
    expect(result.current.state.log).toHaveLength(1);
    expect(result.current.state.log[0].findings).toBe(
      "J1 was reworded by the user in the text panel.",
    );
    act(() => result.current.handleUndo());
    expect(result.current.state.elements[0].text).toBe("Original text");
    expect(result.current.state.round).toBe(1);
  });
});

// ─── handleRelationRevise ─────────────────────────────────────────────────────

describe("handleRelationRevise", () => {
  it("updates relation type and explanation and sets status to 'revised'", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleRelationRevise(result.current.state.relations[0], { type: "conflicts", explanation: "Actually conflicts" });
    });
    const rel = result.current.state.relations[0];
    expect(rel.type).toBe("conflicts");
    expect(rel.explanation).toBe("Actually conflicts");
    expect(rel.status).toBe("revised");
  });

  it("sets revisedRound to the new round", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleRelationRevise(result.current.state.relations[0], { type: "conflicts", explanation: "x" });
    });
    expect(result.current.state.relations[0].revisedRound).toBe(2);
  });

  it("increments state.round and appends a log entry", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleRelationRevise(result.current.state.relations[0], { type: "conflicts", explanation: "x" });
    });
    expect(result.current.state.round).toBe(2);
    expect(result.current.state.log).toHaveLength(1);
  });

  // A joint argument: two premises, one relation each, one argumentId.
  const jointArgument = () =>
    baseState({
      elements: [makeEl(), makeEl({ id: "J2" }), makeEl({ id: "P1", type: "principle" })],
      relations: [
        makeRel({ type: "jointly_entails", argumentId: "a1", explanation: "Together" }),
        makeRel({ from: "J2", type: "jointly_entails", argumentId: "a1", explanation: "Together" }),
      ],
    });

  it("revises every premise of an argument, not only the row pressed", () => {
    const { result } = renderHook(() => useREActions(jointArgument()));
    act(() => {
      result.current.handleRelationRevise(result.current.state.relations[1], { type: "jointly_precludes", explanation: "Rather not" });
    });
    for (const rel of result.current.state.relations) {
      expect(rel.type).toBe("jointly_precludes");
      expect(rel.explanation).toBe("Rather not");
      expect(rel.argumentId).toBe("a1");
      expect(rel.status).toBe("revised");
    }
    expect(result.current.state.log.at(-1).findings).toBe(
      "Argument J1, J2 → P1 was revised by the user.",
    );
  });

  it("changes nothing when a relation's fields are unchanged", () => {
    const initial = baseState();
    const { result } = renderHook(() => useREActions(initial));
    act(() => {
      result.current.handleRelationRevise(result.current.state.relations[0], { type: "supports", explanation: "J1 supports P1" });
    });
    expect(result.current.state).toBe(initial);
  });

  // Every premise is revised with the argument, so a no-op save here used to
  // mark them all revised.
  it("changes nothing when an argument's fields are unchanged", () => {
    const initial = jointArgument();
    const { result } = renderHook(() => useREActions(initial));
    act(() => {
      result.current.handleRelationRevise(result.current.state.relations[1], { type: "jointly_entails", explanation: "Together" });
    });
    expect(result.current.state).toBe(initial);
    expect(result.current.state.relations.map((r) => r.status)).toEqual([undefined, undefined]);
  });

  it("gives a relation turned into entails an argument of its own", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleRelationRevise(result.current.state.relations[0], { type: "entails", explanation: "x" });
    });
    expect(result.current.state.relations[0].argumentId).toBeTruthy();
  });

  // The card follows the relation to its argument's card, by this id.
  it("returns the argument the relation is after", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    let after;
    act(() => {
      after = result.current.handleRelationRevise(
        result.current.state.relations[0],
        { type: "entails", explanation: "x" },
      );
    });
    expect(after.argumentId).toBe(result.current.state.relations[0].argumentId);
    let unchanged;
    act(() => {
      unchanged = result.current.handleRelationRevise(
        result.current.state.relations[0],
        { type: "entails", explanation: "x" },
      );
    });
    expect(unchanged.argumentId).toBe(after.argumentId);
  });
});

// ─── Revision history ─────────────────────────────────────────────────────────

describe("revision history", () => {
  it("keeps every wording, not just the last", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleReviseElementText("J1", "Second wording"));
    act(() => result.current.handleReviseElementText("J1", "Third wording"));

    const el = result.current.state.elements[0];
    expect(el.text).toBe("Third wording");
    expect(el.history).toEqual([
      { round: 2, type: "revised", previousText: "Original text" },
      { round: 3, type: "revised", previousText: "Second wording" },
    ]);
    // The first wording used to be unrecoverable after the second edit.
    expect(textAtRound(el, 1)).toBe("Original text");
    expect(textAtRound(el, 2)).toBe("Second wording");
    expect(textAtRound(el, 3)).toBe("Third wording");
  });

  it("brings a withdrawn element back when reworded on argument accept", () => {
    // Withdrawn premises are selectable when reconstructing an argument, so a
    // rewording can land on one; leaving the withdrawal open would contradict
    // the "revised" status it gets.
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleWithdrawConfirm("J1", "Too broad"));
    act(() => result.current.handleReviseElementText("J1", "Reworded"));

    const el = result.current.state.elements[0];
    expect(el.status).toBe("revised");
    expect(el.history.map((h) => [h.round, h.type])).toEqual([
      [2, "withdrawn"],
      [3, "reinstated"],
      [3, "revised"],
    ]);
    expect(isWithdrawnNow(el)).toBe(false);
  });

  it("records a relation's previous explanation", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() =>
      result.current.handleRelationRevise(result.current.state.relations[0], {
        type: "supports",
        explanation: "Reworded",
      }),
    );
    expect(result.current.state.relations[0].history).toEqual([
      { round: 2, type: "revised", previousText: "J1 supports P1" },
    ]);
  });

  it("records reinstatement when a withdrawn element is revised", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleWithdrawConfirm("J1", "Too broad"));
    act(() => result.current.handleEditRequest("J1"));
    act(() =>
      result.current.handleEditSave({
        type: "judgment",
        confidence: 1.0,
        origin: "user",
        text: "Reworded",
      }),
    );
    const el = result.current.state.elements[0];
    expect(el.status).toBe("revised");
    expect(el.history.map((h) => [h.round, h.type])).toEqual([
      [2, "withdrawn"],
      [3, "reinstated"],
      [3, "revised"],
    ]);
  });
});

// ─── handleApplyRethonEquilibrium ─────────────────────────────────────────────

describe("handleApplyRethonEquilibrium", () => {
  const state = () =>
    baseState({
      elements: [
        makeEl({ id: "J1" }),
        makeEl({ id: "J2" }),
        makeEl({ id: "J3", status: "withdrawn", withdrawnRound: 1 }),
        makeEl({ id: "J4", status: "rejected", rejectedRound: 1 }),
      ],
    });
  const byId = (result, id) =>
    result.current.state.elements.find((e) => e.id === id);

  const changes = (overrides = {}) => ({
    withdraw: [],
    takeUp: [],
    reject: [],
    ...overrides,
  });

  it("withdraws what it is told to, and nothing else", () => {
    const { result } = renderHook(() => useREActions(state()));
    act(() =>
      result.current.handleApplyRethonEquilibrium(changes({ withdraw: ["J2"] })),
    );
    expect(byId(result, "J1").status).toBe("active");
    expect(byId(result, "J2").status).toBe("withdrawn");
    expect(byId(result, "J2").reason).toMatch(/rethon/i);
  });

  it("records the withdrawal as an event", () => {
    const { result } = renderHook(() => useREActions(state()));
    act(() =>
      result.current.handleApplyRethonEquilibrium(changes({ withdraw: ["J2"] })),
    );
    expect(byId(result, "J2").history).toEqual([
      { round: 2, type: "withdrawn", reason: expect.stringMatching(/rethon/i) },
    ]);
  });

  it("takes up again what the equilibrium holds, from withdrawn or rejected", () => {
    // It used to skip both: an element the equilibrium held was listed as
    // retained and stayed withdrawn.
    const { result } = renderHook(() => useREActions(state()));
    act(() =>
      result.current.handleApplyRethonEquilibrium(
        changes({ takeUp: ["J3", "J4"] }),
      ),
    );
    for (const id of ["J3", "J4"]) {
      expect(byId(result, id).status).toBe("active");
      expect(byId(result, id).history.at(-1)).toEqual({
        round: 2,
        type: "reinstated",
      });
    }
  });

  it("rejects what the equilibrium holds the negation of", () => {
    const { result } = renderHook(() => useREActions(state()));
    act(() =>
      result.current.handleApplyRethonEquilibrium(changes({ reject: ["J1"] })),
    );
    expect(byId(result, "J1").status).toBe("rejected");
    expect(byId(result, "J1").history.at(-1).type).toBe("rejected");
  });

  it("is one step, logged with what changed", () => {
    const { result } = renderHook(() => useREActions(state()));
    act(() =>
      result.current.handleApplyRethonEquilibrium(
        changes({ withdraw: ["J2"], takeUp: ["J3"] }),
      ),
    );
    expect(result.current.state.round).toBe(2);
    const { changes: logged } = result.current.state.log.at(-1);
    expect(logged).toContain("Withdrawn: J2");
    expect(logged).toContain("Taken up again: J3");
  });

  it("records the run, so it can be reproduced from the log", () => {
    const { result } = renderHook(() => useREActions(state()));
    act(() =>
      result.current.handleApplyRethonEquilibrium(
        changes({
          withdraw: ["J2"],
          run: {
            depth: 2,
            weights: { account: 0.35, systematicity: 0.55, faithfulness: 0.1 },
            from: 0.683,
            to: 0.954,
          },
        }),
      ),
    );
    expect(result.current.state.log.at(-1).findings).toBe(
      "Rethon simulation applied (depth 2; weights: account 0.35, systematicity 0.55, faithfulness 0.10; achievement 0.683 → 0.954).",
    );
  });

  it("takes no step when nothing would change", () => {
    const before = state();
    const { result } = renderHook(() => useREActions(before));
    act(() => result.current.handleApplyRethonEquilibrium(changes()));
    expect(result.current.state.round).toBe(before.round);
  });
});

// ─── handleDeleteRelationsByArgId ─────────────────────────────────────────────

describe("handleDeleteRelationsByArgId", () => {
  const argRels = () => [
    makeRel({ from: "J1", type: "jointly_entails", argumentId: "arg-1" }),
    makeRel({ from: "J2", type: "jointly_entails", argumentId: "arg-1" }),
    makeRel({ from: "J3", type: "supports", argumentId: "arg-1" }),
    makeRel({ from: "J4", type: "jointly_entails", argumentId: "arg-2" }),
  ];

  it("removes only the argument relations of that argument", () => {
    const { result } = renderHook(() =>
      useREActions(baseState({ relations: argRels() })),
    );
    act(() => result.current.handleDeleteRelationsByArgId("arg-1"));
    expect(result.current.state.relations.map((r) => r.from)).toEqual([
      // The `supports` relation shares the id but is not part of the argument.
      "J3",
      "J4",
    ]);
  });

  it("clears the selection when the deleted argument was selected", () => {
    const { result } = renderHook(() =>
      useREActions(baseState({ relations: argRels() })),
    );
    act(() => result.current.handleSelectRel(result.current.state.relations[0]));
    expect(result.current.selectedRel).not.toBeNull();
    act(() => result.current.handleDeleteRelationsByArgId("arg-1"));
    expect(result.current.selectedRel).toBeNull();
  });

  it("does not bump the round — deletion is not a revision", () => {
    const { result } = renderHook(() =>
      useREActions(baseState({ relations: argRels() })),
    );
    act(() => result.current.handleDeleteRelationsByArgId("arg-1"));
    expect(result.current.state.round).toBe(1);
  });
});

// ─── handleReinstateElement ───────────────────────────────────────────────────

describe("handleReinstateElement", () => {
  const withdrawn = () =>
    makeEl({ id: "J1", status: "withdrawn", withdrawnRound: 2, reason: "Too broad" });
  const rejected = () =>
    makeEl({ id: "J1", status: "rejected", rejectedRound: 2 });

  it("returns a withdrawn element to active and records the event", () => {
    const { result } = renderHook(() =>
      useREActions(baseState({ round: 4, elements: [withdrawn()] })),
    );
    act(() => result.current.handleReinstateElement("J1"));
    const el = result.current.state.elements[0];
    expect(el.status).toBe("active");
    // The legacy round is migrated into the list, so history is kept.
    expect(el.history).toEqual([
      { round: 2, type: "withdrawn", reason: "Too broad" },
      { round: 5, type: "reinstated" },
    ]);
  });

  it("returns a rejected element to active, keeping the rejection in history", () => {
    const { result } = renderHook(() =>
      useREActions(baseState({ round: 4, elements: [rejected()] })),
    );
    act(() => result.current.handleReinstateElement("J1"));
    const el = result.current.state.elements[0];
    expect(el.status).toBe("active");
    expect(el.history).toEqual([
      { round: 2, type: "rejected" },
      { round: 5, type: "reinstated" },
    ]);
  });

  it("increments the round and logs the decision", () => {
    const { result } = renderHook(() =>
      useREActions(baseState({ round: 4, elements: [withdrawn()] })),
    );
    act(() => result.current.handleReinstateElement("J1"));
    expect(result.current.state.round).toBe(5);
    expect(result.current.state.log.at(-1).decision).toBe("Reinstated");
  });

  it("ignores elements that are already in play", () => {
    const { result } = renderHook(() => useREActions(baseState({ round: 4 })));
    act(() => result.current.handleReinstateElement("J1"));
    expect(result.current.state.round).toBe(4);
    expect(result.current.state.log).toHaveLength(0);
  });

  it("ignores an unknown id", () => {
    const { result } = renderHook(() => useREActions(baseState({ round: 4 })));
    act(() => result.current.handleReinstateElement("J99"));
    expect(result.current.state.round).toBe(4);
  });

  it("records every withdraw/reinstate cycle", () => {
    const { result } = renderHook(() =>
      useREActions(baseState({ round: 4, elements: [withdrawn()] })),
    );
    act(() => result.current.handleReinstateElement("J1"));
    act(() => result.current.handleWithdrawConfirm("J1", "changed my mind"));
    act(() => result.current.handleReinstateElement("J1"));
    const el = result.current.state.elements[0];
    expect(el.status).toBe("active");
    expect(el.history.map((h) => [h.round, h.type])).toEqual([
      [2, "withdrawn"],
      [5, "reinstated"],
      [6, "withdrawn"],
      [7, "reinstated"],
    ]);
  });

  it("does not reopen a closed period when reinstated twice", () => {
    const { result } = renderHook(() =>
      useREActions(baseState({ round: 4, elements: [withdrawn()] })),
    );
    act(() => result.current.handleReinstateElement("J1"));
    const after = result.current.state.elements[0].history;
    act(() => result.current.handleReinstateElement("J1"));
    expect(result.current.state.elements[0].history).toEqual(after);
  });
});

// ─── handleWithdrawConfirm ────────────────────────────────────────────────────

describe("handleWithdrawConfirm", () => {
  it("sets element status to 'withdrawn' with an event and reason", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleWithdrawConfirm("J1", "No longer relevant"));
    const el = result.current.state.elements[0];
    expect(el.status).toBe("withdrawn");
    expect(el.history).toEqual([{ round: 2, type: "withdrawn", reason: "No longer relevant" }]);
    expect(el.reason).toBe("No longer relevant");
  });

  it("defaults reason to empty string when undefined", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleWithdrawConfirm("J1", undefined));
    expect(result.current.state.elements[0].reason).toBe("");
  });

  it("clears previousText and revisedRound from the withdrawn element", () => {
    const elRevised = makeEl({ previousText: "old text", revisedRound: 1 });
    const { result } = renderHook(() => useREActions(baseState({ elements: [elRevised] })));
    act(() => result.current.handleWithdrawConfirm("J1", "done"));
    const el = result.current.state.elements[0];
    expect(el.previousText).toBeUndefined();
    expect(el.revisedRound).toBeUndefined();
  });

  it("increments state.round and appends a log entry with decision 'Withdrawn'", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleWithdrawConfirm("J1", "reason"));
    expect(result.current.state.round).toBe(2);
    expect(result.current.state.log).toHaveLength(1);
    expect(result.current.state.log[0].decision).toBe("Withdrawn");
  });

  it("clears withdrawingId after confirm", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleWithdrawRequest("J1"));
    expect(result.current.withdrawingId).toBe("J1");
    act(() => result.current.handleWithdrawConfirm("J1", "reason"));
    expect(result.current.withdrawingId).toBeNull();
  });

  it("clears selected when the withdrawn element was selected", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleSelectNode("J1"));
    act(() => result.current.handleWithdrawConfirm("J1", "reason"));
    expect(result.current.selected).toBeNull();
  });

  it("does not clear selected when a different element is selected", () => {
    const state = baseState({ elements: [makeEl({ id: "J1" }), makeEl({ id: "J2" })] });
    const { result } = renderHook(() => useREActions(state));
    act(() => result.current.handleSelectNode("J2"));
    act(() => result.current.handleWithdrawConfirm("J1", "reason"));
    expect(result.current.selected).toBe("J2");
  });
});

// ─── handleRejectConfirm ──────────────────────────────────────────────────────

// Rejecting an element on the board holds it false — its negation is what the
// simulation and the scores read — and asks for a reason, as withholding does.
describe("handleRejectConfirm", () => {
  it("rejects the element, as one step, with an event and reason", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleRejectRequest("J1"));
    expect(result.current.rejectingId).toBe("J1");
    act(() => result.current.handleRejectConfirm("J1", "It proves too much"));
    const el = result.current.state.elements[0];
    expect(el.status).toBe("rejected");
    expect(el.reason).toBe("It proves too much");
    expect(el.history).toEqual([
      { round: 2, type: "rejected", reason: "It proves too much" },
    ]);
    expect(result.current.state.round).toBe(2);
    expect(result.current.state.log[0]).toMatchObject({
      round: 2,
      findings: "J1 was rejected by the user.",
      decision: "Rejected",
    });
    expect(result.current.rejectingId).toBeNull();
  });

  it("goes from withheld to rejected, and back to withheld", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleWithdrawConfirm("J1", ""));
    act(() => result.current.handleRejectConfirm("J1", ""));
    expect(result.current.state.elements[0].status).toBe("rejected");
    act(() => result.current.handleWithdrawConfirm("J1", ""));
    const el = result.current.state.elements[0];
    expect(el.status).toBe("withdrawn");
    expect(el.history.map((e) => e.type)).toEqual([
      "withdrawn",
      "rejected",
      "withdrawn",
    ]);
  });

  it("is accepted again by reinstating it", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleRejectConfirm("J1", ""));
    act(() => result.current.handleReinstateElement("J1"));
    expect(result.current.state.elements[0].status).toBe("active");
    expect(result.current.state.log[1].findings).toBe(
      "J1 was rejected earlier and has been reinstated by the user.",
    );
  });

  it("is undone in one step", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleRejectConfirm("J1", ""));
    act(() => result.current.handleUndo());
    expect(result.current.state.elements[0].status).toBe("active");
    expect(result.current.state.round).toBe(1);
  });
});

// ─── handleReinstateRelation ──────────────────────────────────────────────────

describe("handleReinstateRelation", () => {
  it("returns a withdrawn relation to active and records the event", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleWithdrawRelRequest(result.current.state.relations[0]));
    act(() => result.current.handleReinstateRelation(result.current.state.relations[0]));
    const rel = result.current.state.relations[0];
    expect(rel.status).toBe("active");
    expect(rel.history).toEqual([
      { round: 2, type: "withdrawn" },
      { round: 3, type: "reinstated" },
    ]);
  });

  it("ignores a relation that is not withdrawn", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleReinstateRelation(result.current.state.relations[0]));
    expect(result.current.state.round).toBe(1);
    expect(result.current.state.log).toHaveLength(0);
  });

  it("reinstates every relation of an argument together", () => {
    const argRels = [
      makeRel({ from: "J1", to: "P1", type: "jointly_entails", argumentId: "arg-1" }),
      makeRel({ from: "J2", to: "P1", type: "jointly_entails", argumentId: "arg-1" }),
    ];
    const { result } = renderHook(() =>
      useREActions(baseState({ relations: argRels })),
    );
    act(() => result.current.handleWithdrawRelRequest(result.current.state.relations[0]));
    expect(result.current.state.relations.every((r) => r.status === "withdrawn")).toBe(true);

    act(() => result.current.handleReinstateRelation(result.current.state.relations[0]));
    expect(result.current.state.relations.every((r) => r.status === "active")).toBe(true);
    for (const r of result.current.state.relations) {
      expect(r.history).toEqual([
        { round: 2, type: "withdrawn" },
        { round: 3, type: "reinstated" },
      ]);
    }
  });

  it("logs the decision", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleWithdrawRelRequest(result.current.state.relations[0]));
    act(() => result.current.handleReinstateRelation(result.current.state.relations[0]));
    expect(result.current.state.log.at(-1).decision).toBe("Reinstated");
  });
});

// ─── handleWithdrawRelRequest ─────────────────────────────────────────────────

describe("handleWithdrawRelRequest", () => {
  it("sets relation status to 'withdrawn' and records the event", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    const rel = result.current.state.relations[0];
    act(() => result.current.handleWithdrawRelRequest(rel));
    const updated = result.current.state.relations[0];
    expect(updated.status).toBe("withdrawn");
    expect(updated.history).toEqual([{ round: 2, type: "withdrawn" }]);
  });

  it("increments state.round and appends a log entry with decision 'Withdrawn'", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    const rel = result.current.state.relations[0];
    act(() => result.current.handleWithdrawRelRequest(rel));
    expect(result.current.state.round).toBe(2);
    expect(result.current.state.log[0].decision).toBe("Withdrawn");
  });

  it("clears selectedRel when the withdrawn relation was selected", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    const rel = result.current.state.relations[0];
    act(() => result.current.handleSelectRel(rel));
    act(() => result.current.handleWithdrawRelRequest(rel));
    expect(result.current.selectedRel).toBeNull();
  });

  it("does not clear selectedRel when a different relation is selected", () => {
    const rel1 = makeRel({ from: "J1", to: "P1" });
    const rel2 = makeRel({ from: "P1", to: "J1", type: "undermines" });
    const state = baseState({ relations: [rel1, rel2] });
    const { result } = renderHook(() => useREActions(state));
    act(() => result.current.handleSelectRel(result.current.state.relations[1]));
    act(() => result.current.handleWithdrawRelRequest(result.current.state.relations[0]));
    expect(result.current.selectedRel).not.toBeNull();
  });
});

// ─── handleRejectElements ─────────────────────────────────────────────────────

describe("handleRejectElements", () => {
  it("appends rejected elements with correct status and rejectedRound", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleRejectElements([
        { type: "judgment", text: "Rejected J", confidence: 0.33, origin: "assistant" },
      ]);
    });
    const el = result.current.state.elements[1];
    expect(el.status).toBe("rejected");
    expect(el.rejectedRound).toBe(2);
    expect(el.addedRound).toBe(2);
    expect(el.history).toEqual([{ round: 2, type: "rejected" }]);
  });

  // Rejecting holds the suggestion false, which the simulation and the scores
  // read: a change of position, so a step of its own, with its own log entry.
  // It took none when "rejected" only recorded a suggestion declined.
  it("takes one step, with one log entry for it", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleRejectElements([{ type: "judgment", text: "x", confidence: 0.33, origin: "assistant" }]);
    });
    expect(result.current.state.round).toBe(2);
    expect(result.current.state.log).toHaveLength(1);
    expect(result.current.state.log[0].round).toBe(2);
  });

  it("assigns sequential IDs within the same type in one batch", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleRejectElements([
        { type: "judgment", text: "A", confidence: 0.33, origin: "assistant" },
        { type: "judgment", text: "B", confidence: 0.33, origin: "assistant" },
      ]);
    });
    const els = result.current.state.elements;
    expect(els[1].id).toBe("J2");
    expect(els[2].id).toBe("J3");
  });

  it("assigns IDs independently per type in one batch", () => {
    const state = baseState({ elements: [makeEl({ id: "J1" }), makeEl({ id: "P1", type: "principle" })] });
    const { result } = renderHook(() => useREActions(state));
    act(() => {
      result.current.handleRejectElements([
        { type: "judgment", text: "x", confidence: 0.33, origin: "assistant" },
        { type: "principle", text: "y", confidence: 0.33, origin: "assistant" },
      ]);
    });
    const els = result.current.state.elements;
    expect(els[2].id).toBe("J2");
    expect(els[3].id).toBe("P2");
  });

  it("names what it rejected in the log, as an element added", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleRejectElements([{ type: "judgment", text: "a", confidence: 0.33, origin: "assistant" }]);
    });
    const entry = result.current.state.log[0];
    expect(entry.findings).toBe("J2 was rejected by the user.");
    expect(entry.changes).toBe("J2 added, its negation held: a");
  });

  it("names several at once in one entry", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleRejectElements([
        { type: "judgment", text: "a", confidence: 0.33, origin: "assistant" },
        { type: "judgment", text: "b", confidence: 0.33, origin: "assistant" },
      ]);
    });
    expect(result.current.state.log[0].findings).toBe("J2, J3 were rejected by the user.");
  });
});

// ─── handleWithholdElements ───────────────────────────────────────────────────

// The third answer to a suggestion: on the board, committed neither way —
// which is what a withdrawn element is to rethon, the scores and coherence.
describe("handleWithholdElements", () => {
  it("adds the suggestion withdrawn, as one step", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleWithholdElements([
        { type: "principle", text: "Undecided", confidence: 0.66, origin: "assistant" },
      ]);
    });
    const el = result.current.state.elements[1];
    expect(el).toMatchObject({
      id: "P1",
      status: "withdrawn",
      addedRound: 2,
      text: "Undecided",
      history: [{ round: 2, type: "withdrawn" }],
    });
    expect(el.rejectedRound).toBeUndefined();
    expect(result.current.state.round).toBe(2);
  });

  it("logs it as withheld, which the screen reader hears briefly", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleWithholdElements([{ type: "judgment", text: "a", confidence: 0.33, origin: "assistant" }]);
    });
    const entry = result.current.state.log[0];
    expect(entry.findings).toBe("J2 was withheld by the user.");
    expect(entry.decision).toBe("Withheld");
    expect(entry.changes).toBe("J2 added, uncommitted: a");
  });

  it("is undone in one step", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleWithholdElements([{ type: "judgment", text: "a", confidence: 0.33, origin: "assistant" }]);
    });
    act(() => result.current.handleUndo());
    expect(result.current.state.elements).toHaveLength(1);
    expect(result.current.state.round).toBe(1);
  });

  it("adds nothing, and takes no step, for an empty list", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleWithholdElements([]));
    expect(result.current.state.round).toBe(1);
    expect(result.current.state.log).toHaveLength(0);
  });
});

// ─── handleRejectRelations ────────────────────────────────────────────────────

describe("handleRejectRelations", () => {
  it("appends rejected relations with status and rejectedRound", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleRejectRelations([{ from: "J1", to: "P1", type: "conflicts", explanation: "x" }]);
    });
    const rel = result.current.state.relations[1];
    expect(rel.status).toBe("rejected");
    expect(rel.rejectedRound).toBe(1);
  });

  it("does not increment state.round", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleRejectRelations([{ from: "J1", to: "P1", type: "conflicts", explanation: "x" }]);
    });
    expect(result.current.state.round).toBe(1);
  });

  it("uses correct singular/plural in log entry", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleRejectRelations([
        { from: "J1", to: "P1", type: "conflicts", explanation: "x" },
        { from: "P1", to: "J1", type: "undermines", explanation: "y" },
      ]);
    });
    expect(result.current.state.log[0].findings).toContain("2 relation suggestions rejected");
    const { result: result2 } = renderHook(() => useREActions(baseState()));
    act(() => {
      result2.current.handleRejectRelations([{ from: "J1", to: "P1", type: "conflicts", explanation: "x" }]);
    });
    expect(result2.current.state.log[0].findings).toContain("1 relation suggestion rejected");
  });
});

// ─── handleUndo / canUndo ─────────────────────────────────────────────────────

describe("handleUndo / canUndo", () => {
  it("canUndo is false initially", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    expect(result.current.canUndo).toBe(false);
  });

  it("canUndo is true after a mutation", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddElement({ type: "judgment", text: "x", confidence: 1.0, origin: "user" });
    });
    expect(result.current.canUndo).toBe(true);
  });

  it("reverts state to before the last mutation", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddElement({ type: "judgment", text: "x", confidence: 1.0, origin: "user" });
    });
    expect(result.current.state.elements).toHaveLength(2);
    act(() => result.current.handleUndo());
    expect(result.current.state.elements).toHaveLength(1);
    expect(result.current.state.round).toBe(1);
  });

  it("supports multiple sequential undos", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })));
    act(() => {
      result.current.handleAddElement({ type: "judgment", text: "A", confidence: 1.0, origin: "user" });
    });
    act(() => {
      result.current.handleAddElement({ type: "judgment", text: "B", confidence: 1.0, origin: "user" });
    });
    expect(result.current.state.elements).toHaveLength(2);
    act(() => result.current.handleUndo());
    expect(result.current.state.elements).toHaveLength(1);
    act(() => result.current.handleUndo());
    expect(result.current.state.elements).toHaveLength(0);
  });

  it("canUndo is false after undoing all mutations", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddElement({ type: "judgment", text: "x", confidence: 1.0, origin: "user" });
    });
    act(() => result.current.handleUndo());
    expect(result.current.canUndo).toBe(false);
  });

  it("does nothing when the undo stack is empty", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleUndo());
    expect(result.current.state.elements).toHaveLength(1);
  });

  it("clears selected when the selected element no longer exists after undo", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })));
    act(() => {
      result.current.handleAddElement({ type: "judgment", text: "x", confidence: 1.0, origin: "user" });
    });
    act(() => result.current.handleSelectNode("J1"));
    expect(result.current.selected).toBe("J1");
    act(() => result.current.handleUndo());
    expect(result.current.selected).toBeNull();
  });

  it("drops oldest states once stack reaches MAX_UNDO (20)", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })));
    // 21 mutations: the state before mutation 1 (0 elements) will be dropped
    act(() => {
      for (let i = 0; i < 21; i++) {
        result.current.handleAddElement({ type: "judgment", text: `x${i}`, confidence: 1.0, origin: "user" });
      }
    });
    expect(result.current.state.elements).toHaveLength(21);
    // Undo 20 times — reaches state after mutation 1, not state before mutation 1
    for (let i = 0; i < 20; i++) {
      act(() => result.current.handleUndo());
    }
    expect(result.current.state.elements).toHaveLength(1);
    // 21st undo is a no-op (stack is empty)
    act(() => result.current.handleUndo());
    expect(result.current.state.elements).toHaveLength(1);
  });
});

// ─── handleRedo / canRedo ────────────────────────────────────────────────────

describe("handleRedo / canRedo", () => {
  const addEl = (result, text) =>
    act(() =>
      result.current.handleAddElement({
        type: "judgment",
        text,
        confidence: 1.0,
        origin: "user",
      }),
    );

  it("canRedo is false until something has been undone", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })));
    expect(result.current.canRedo).toBe(false);
    addEl(result, "a");
    expect(result.current.canRedo).toBe(false);
  });

  it("canRedo is true after an undo", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })));
    addEl(result, "a");
    act(() => result.current.handleUndo());
    expect(result.current.canRedo).toBe(true);
  });

  it("restores the state the undo took away", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })));
    addEl(result, "a");
    act(() => result.current.handleUndo());
    expect(result.current.state.elements).toHaveLength(0);
    act(() => result.current.handleRedo());
    expect(result.current.state.elements).toHaveLength(1);
    expect(result.current.state.elements[0].text).toBe("a");
  });

  it("walks back and forth over several edits", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })));
    addEl(result, "a");
    addEl(result, "b");
    addEl(result, "c");

    act(() => result.current.handleUndo());
    act(() => result.current.handleUndo());
    expect(result.current.state.elements).toHaveLength(1);

    act(() => result.current.handleRedo());
    act(() => result.current.handleRedo());
    expect(result.current.state.elements).toHaveLength(3);
    expect(result.current.canRedo).toBe(false);
  });

  it("does nothing when there is nothing to redo", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })));
    addEl(result, "a");
    act(() => result.current.handleRedo());
    expect(result.current.state.elements).toHaveLength(1);
  });

  it("a new edit abandons the redo branch", () => {
    // The undone states describe a future that no longer follows from here.
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })));
    addEl(result, "a");
    addEl(result, "b");
    act(() => result.current.handleUndo());
    expect(result.current.canRedo).toBe(true);

    addEl(result, "c");
    expect(result.current.canRedo).toBe(false);
    act(() => result.current.handleRedo());
    expect(result.current.state.elements.map((e) => e.text)).toEqual(["a", "c"]);
  });

  it("redo is still available after an undo that followed a redo", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })));
    addEl(result, "a");
    act(() => result.current.handleUndo());
    act(() => result.current.handleRedo());
    act(() => result.current.handleUndo());
    expect(result.current.canRedo).toBe(true);
    expect(result.current.state.elements).toHaveLength(0);
  });

  it("importing a file clears both directions", () => {
    // A new process is not a step in this one.
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })));
    addEl(result, "a");
    act(() => result.current.handleUndo());
    expect(result.current.canRedo).toBe(true);

    importStateFromFile.mockResolvedValue(baseState({ elements: [] }));
    return act(() => result.current.handleImportFile(new Blob())).then(() => {
      expect(result.current.canRedo).toBe(false);
      expect(result.current.canUndo).toBe(false);
    });
  });

  it("clears a selection the redone state does not contain", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })));
    addEl(result, "a");
    act(() => result.current.handleUndo());
    act(() => result.current.handleSelectNode("J1"));
    // J1 exists again after the redo, so the selection should survive it.
    act(() => result.current.handleRedo());
    expect(result.current.selected).toBe("J1");
  });

  it("works under StrictMode", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })), {
      wrapper: StrictMode,
    });
    addEl(result, "a");
    addEl(result, "b");
    act(() => result.current.handleUndo());
    act(() => result.current.handleUndo());
    act(() => result.current.handleRedo());
    act(() => result.current.handleRedo());
    expect(result.current.state.elements).toHaveLength(2);
  });
});

// ─── handleUndo under updater re-invocation ──────────────────────────────────

// main.jsx renders the app inside StrictMode, which deliberately runs state
// updaters twice; concurrent React may also re-run one when it discards an
// in-progress render. Anything the update does besides computing the next state
// therefore happens more often than the edit did. The undo stack used to be a
// ref pushed to from inside the updater, so each edit recorded two entries while
// the counter recorded one, and an edit could survive being undone.
//
// The rest of this file renders without a wrapper, which is exactly the
// condition under which that bug is invisible — hence a StrictMode pass here.
describe("handleUndo / canUndo under StrictMode", () => {
  const addN = (result, n) => {
    for (let i = 0; i < n; i++) {
      act(() =>
        result.current.handleAddElement({
          type: "judgment",
          text: `x${i}`,
          confidence: 1.0,
          origin: "user",
        }),
      );
    }
  };

  it("records one undo step per edit, not one per updater call", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })), {
      wrapper: StrictMode,
    });
    addN(result, 3);
    expect(result.current.state.elements).toHaveLength(3);

    act(() => result.current.handleUndo());
    act(() => result.current.handleUndo());
    act(() => result.current.handleUndo());

    expect(result.current.state.elements).toHaveLength(0);
    expect(result.current.canUndo).toBe(false);
  });

  it("still reverts exactly one edit per undo", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })), {
      wrapper: StrictMode,
    });
    addN(result, 2);
    act(() => result.current.handleUndo());
    expect(result.current.state.elements).toHaveLength(1);
  });

  it("still caps the stack at MAX_UNDO (20)", () => {
    const { result } = renderHook(() => useREActions(baseState({ elements: [] })), {
      wrapper: StrictMode,
    });
    addN(result, 21);
    for (let i = 0; i < 20; i++) act(() => result.current.handleUndo());
    expect(result.current.state.elements).toHaveLength(1);
    act(() => result.current.handleUndo());
    expect(result.current.state.elements).toHaveLength(1);
  });
});

// ─── handleSelectNode / handleSelectRel ──────────────────────────────────────

describe("handleSelectNode", () => {
  it("sets selected and clears recentlyAdded", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddElement({ type: "judgment", text: "x", confidence: 1.0, origin: "user" });
    });
    expect(result.current.recentlyAdded).toBe("J2");
    act(() => result.current.handleSelectNode("J1"));
    expect(result.current.selected).toBe("J1");
    expect(result.current.recentlyAdded).toBeNull();
  });

  it("clears selectedRel", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    const rel = result.current.state.relations[0];
    act(() => result.current.handleSelectRel(rel));
    expect(result.current.selectedRel).toBe(rel);
    act(() => result.current.handleSelectNode("J1"));
    expect(result.current.selectedRel).toBeNull();
  });

  it("clears recentlyAddedRel", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddRelation({ from: "J1", to: "P1", type: "conflicts", explanation: "" });
    });
    expect(result.current.recentlyAddedRel).not.toBeNull();
    act(() => result.current.handleSelectNode("J1"));
    expect(result.current.recentlyAddedRel).toBeNull();
  });
});

describe("handleSelectRel", () => {
  it("sets selectedRel and clears selected", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleSelectNode("J1"));
    expect(result.current.selected).toBe("J1");
    const rel = result.current.state.relations[0];
    act(() => result.current.handleSelectRel(rel));
    expect(result.current.selectedRel).toBe(rel);
    expect(result.current.selected).toBeNull();
  });

  it("clears recentlyAdded", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddElement({ type: "judgment", text: "x", confidence: 1.0, origin: "user" });
    });
    expect(result.current.recentlyAdded).toBe("J2");
    const rel = result.current.state.relations[0];
    act(() => result.current.handleSelectRel(rel));
    expect(result.current.recentlyAdded).toBeNull();
  });

  it("clears recentlyAddedRel", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => {
      result.current.handleAddRelation({ from: "J1", to: "P1", type: "conflicts", explanation: "" });
    });
    expect(result.current.recentlyAddedRel).not.toBeNull();
    const origRel = result.current.state.relations[0];
    act(() => result.current.handleSelectRel(origRel));
    expect(result.current.recentlyAddedRel).toBeNull();
  });
});

// ─── handleEditRequest ────────────────────────────────────────────────────────

describe("handleEditRequest", () => {
  it("sets editingEl to the matching element", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleEditRequest("J1"));
    expect(result.current.editingEl).toEqual(result.current.state.elements[0]);
  });

  it("leaves the selection alone", () => {
    // Selection follows the user's pointer only — a click on a node or a text
    // card. Revising is not a click on the element.
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleEditRequest("J1"));
    expect(result.current.selected).toBeNull();
  });

  it("does not deselect whatever the user had selected", () => {
    // `handleSelectNode` is the one path selection comes from — it is what
    // `onSelect` is wired to on both the graph and the text panel.
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleSelectNode("J1"));
    act(() => result.current.handleEditRequest("J1"));
    expect(result.current.selected).toBe("J1");
  });

  it("resets editingEl to null when element id is not found", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleEditRequest("J1"));
    expect(result.current.editingEl).not.toBeNull();
    act(() => result.current.handleEditRequest("X99"));
    expect(result.current.editingEl).toBeNull();
  });
});

// ─── handleImportFile ─────────────────────────────────────────────────────────

describe("handleImportFile", () => {
  it("replaces state with imported state and resets undo stack and selection", async () => {
    const imported = baseState({ topic: "Imported topic", elements: [] });
    importStateFromFile.mockResolvedValue(imported);
    const { result } = renderHook(() => useREActions(baseState()));
    // Populate undo stack, node selection, and relation selection
    act(() => {
      result.current.handleAddElement({ type: "judgment", text: "x", confidence: 1.0, origin: "user" });
    });
    act(() => result.current.handleSelectNode("J1"));
    expect(result.current.selected).toBe("J1");
    act(() => result.current.handleSelectRel(result.current.state.relations[0]));
    expect(result.current.selectedRel).not.toBeNull();
    expect(result.current.canUndo).toBe(true);
    await act(async () => {
      await result.current.handleImportFile(new File([], "test.md"));
    });
    expect(result.current.state.topic).toBe("Imported topic");
    expect(result.current.state.elements).toHaveLength(0);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.selected).toBeNull();
    expect(result.current.selectedRel).toBeNull();
  });

  it("reads an .argdown file as an argument map, not as an exported state", async () => {
    importStateFromFile.mockClear();
    const { result } = renderHook(() => useREActions(baseState()));
    const map =
      "[a]: Lying is wrong. #principle\n  -> [b]\n\n[b]: This lie is fine.\n";
    await act(async () => {
      await result.current.handleImportFile(new File([map], "paper.argdown"));
    });
    expect(importStateFromFile).not.toHaveBeenCalled();
    expect(result.current.state.topic).toBe("paper");
    expect(result.current.state.elements.map((e) => e.id)).toEqual([
      "P1",
      "J1",
    ]);
    expect(result.current.state.relations).toMatchObject([
      { from: "P1", to: "J1", type: "conflicts" },
    ]);
  });
  it("prepares an Argdown map for merging, labelled without its extension", async () => {
    const { result } = renderHook(() => useREActions(baseState()));
    let prepared;
    await act(async () => {
      prepared = await result.current.handlePrepareMerge(
        new File(["[a]: A claim from my paper."], "my-paper.argdown"),
      );
    });
    expect(prepared.label).toBe("my-paper");
    expect(prepared.incoming.elements).toHaveLength(1);
  });
});

// ─── Groups ───────────────────────────────────────────────────────────────────

describe("review actions", () => {
  const aReview = (overrides = {}) => ({
    headline: "The centre moved.",
    arc: "How it moved.",
    surprises: "What turned.",
    missed: "What was left.",
    method: "How it was done.",
    model: "gpt-4o",
    origin: "gpt-4o",
    ...overrides,
  });

  it("stamps a saved review with an id and the current round", () => {
    const { result } = renderHook(() => useREActions(baseState({ round: 5 })));
    act(() => result.current.handleSaveReview(aReview()));

    expect(result.current.state.reviews).toHaveLength(1);
    expect(result.current.state.reviews[0]).toMatchObject({
      round: 5,
      headline: "The centre moved.",
      origin: "gpt-4o",
    });
    expect(result.current.state.reviews[0].id).toMatch(/^rev-/);
  });

  it("appends rather than replaces", () => {
    // The series is the feature: a later review is given the earlier ones and
    // asked what has moved since, so replacing on accept would cut the thread
    // every time it was used.
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleSaveReview(aReview({ headline: "First." })));
    act(() => result.current.handleSaveReview(aReview({ headline: "Second." })));

    expect(result.current.state.reviews.map((r) => r.headline)).toEqual([
      "First.",
      "Second.",
    ]);
  });

  it("works on a state written before reviews existed", () => {
    const before = baseState();
    delete before.reviews;
    const { result } = renderHook(() => useREActions(before));
    act(() => result.current.handleSaveReview(aReview()));

    expect(result.current.state.reviews).toHaveLength(1);
  });

  it("discards by id, leaving the rest of the series", () => {
    // Keyed on id, not round: two reviews can share a round, since nothing stops
    // a second run before the next change.
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleSaveReview(aReview({ headline: "First." })));
    act(() => result.current.handleSaveReview(aReview({ headline: "Second." })));
    const firstId = result.current.state.reviews[0].id;
    act(() => result.current.handleDiscardReview(firstId));

    expect(result.current.state.reviews.map((r) => r.headline)).toEqual(["Second."]);
  });

  it("does not advance the round or write to the log", () => {
    // A review is a reading *of* the process. Logging one as a change would
    // alter the record it describes, and would then reach the next review's
    // timeline as though it were a move in the argument. Not bumping the round
    // is also what makes running a review mid-process safe.
    const { result } = renderHook(() => useREActions(baseState({ round: 3 })));
    act(() => result.current.handleSaveReview(aReview()));
    const id = result.current.state.reviews[0].id;
    act(() => result.current.handleDiscardReview(id));

    expect(result.current.state.round).toBe(3);
    expect(result.current.state.log).toEqual([]);
  });

  it("leaves the elements and relations untouched", () => {
    const before = baseState();
    const { result } = renderHook(() => useREActions(before));
    act(() => result.current.handleSaveReview(aReview()));

    expect(result.current.state.elements).toEqual(before.elements);
    expect(result.current.state.relations).toEqual(before.relations);
  });

  it("is undoable", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleSaveReview(aReview()));
    expect(result.current.canUndo).toBe(true);
    act(() => result.current.handleUndo());
    expect(result.current.state.reviews ?? []).toEqual([]);
  });
});

describe("group actions", () => {
  const twoElements = () =>
    baseState({
      elements: [makeEl(), makeEl({ id: "J2" }), makeEl({ id: "J3" })],
      relations: [],
    });

  it("groups the elements it is given", () => {
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));

    expect(result.current.state.groups).toEqual([
      { id: "G1", label: "Group 1", members: ["J1", "J2"], collapsed: true },
    ]);
  });

  it("does not advance the round or write to the log", () => {
    // Grouping is a view device. The log is the record of the RE process —
    // what was accepted, revised, withdrawn, and why — and tidying the canvas
    // is none of those.
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));
    act(() => result.current.handleToggleGroup("G1"));
    act(() =>
      result.current.handleSaveGroup({
        id: "G1",
        label: "Duties",
        members: ["J1", "J2"],
      }),
    );

    expect(result.current.state.round).toBe(1);
    expect(result.current.state.log).toEqual([]);
  });

  it("leaves the elements themselves untouched", () => {
    const before = twoElements();
    const { result } = renderHook(() => useREActions(before));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));
    act(() => result.current.handleToggleGroup("G1"));

    expect(result.current.state.elements).toEqual(before.elements);
  });

  it("ignores a selection of fewer than two elements", () => {
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleCreateGroup(["J1"]));
    expect(result.current.state.groups ?? []).toEqual([]);
    expect(result.current.canUndo).toBe(false);
  });

  it("expands, renames and dissolves", () => {
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));
    expect(result.current.state.groups[0].collapsed).toBe(true);

    act(() => result.current.handleToggleGroup("G1"));
    expect(result.current.state.groups[0].collapsed).toBe(false);

    act(() =>
      result.current.handleSaveGroup({
        id: "G1",
        label: "Duties",
        members: ["J1", "J2"],
      }),
    );
    expect(result.current.state.groups[0].label).toBe("Duties");
    // Editing does not re-collapse what the user just expanded.
    expect(result.current.state.groups[0].collapsed).toBe(false);
    expect(result.current.editingGroup).toBeNull();

    act(() => result.current.handleUngroup("G1"));
    expect(result.current.state.groups).toEqual([]);
    // Dissolving the group leaves its members exactly where they were.
    expect(result.current.state.elements).toHaveLength(3);
  });

  it("changes membership from the dialog, moving elements between groups", () => {
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));

    // An exact list, unlike a canvas selection: J3 joins and J1 leaves.
    act(() =>
      result.current.handleSaveGroup({
        id: "G1",
        label: "Duties",
        members: ["J2", "J3"],
      }),
    );
    expect(result.current.state.groups[0].members).toEqual(["J2", "J3"]);
  });

  it("keeps hold of the group it just saved", () => {
    // The chip is drawn only for the selection, so dropping it here took the
    // handles away from under the hand that had opened the dialog.
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));
    act(() =>
      result.current.handleSaveGroup({
        id: "G1",
        label: "Duties",
        members: ["J1", "J2", "J3"],
      }),
    );
    expect(result.current.selected).toBe("G1");
  });

  it("selects a group created from the dialog", () => {
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() =>
      result.current.handleSaveGroup({
        id: null,
        label: "Duties",
        members: ["J1", "J2"],
      }),
    );
    expect(result.current.selected).toBe("G1");
  });

  it("has nothing to hold on to when the save dissolves the group", () => {
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));
    act(() => result.current.handleSelectNode(() => "G1"));
    act(() =>
      result.current.handleSaveGroup({
        id: "G1",
        label: "Duties",
        members: ["J1"],
      }),
    );
    expect(result.current.selected).toBeNull();
  });

  it("creates a group from the dialog when it is given no id", () => {
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() =>
      result.current.handleSaveGroup({
        id: null,
        label: "Duties",
        members: ["J1", "J3"],
      }),
    );
    expect(result.current.state.groups).toEqual([
      { id: "G1", label: "Duties", members: ["J1", "J3"], collapsed: true },
    ]);
  });

  it("dissolves a group saved with fewer than two members", () => {
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));
    act(() =>
      result.current.handleSaveGroup({
        id: "G1",
        label: "Duties",
        members: ["J1"],
      }),
    );
    expect(result.current.state.groups).toEqual([]);
  });

  it("takes one element out from the panel's member list", () => {
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleCreateGroup(["J1", "J2", "J3"]));
    act(() => result.current.handleRemoveFromGroup("J2"));
    expect(result.current.state.groups[0].members).toEqual(["J1", "J3"]);
  });

  it("opens the dialog on a group, or on nothing to make one", () => {
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleEditGroupRequest());
    expect(result.current.editingGroup).toBe("new");

    act(() => result.current.setEditingGroup(null));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));
    act(() => result.current.handleEditGroupRequest("G1"));
    expect(result.current.editingGroup).toMatchObject({ id: "G1" });
  });

  it("is undoable like any other edit", () => {
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));
    expect(result.current.canUndo).toBe(true);

    act(() => result.current.handleUndo());
    expect(result.current.state.groups ?? []).toEqual([]);
  });

  it("keeps hold of a group while it is being opened", () => {
    // Expanding replaces the group's node with its members, but the group is
    // still what the user has hold of — dropping it here would take the handle
    // to close it again off the canvas at the moment of reaching for it.
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));
    act(() => result.current.handleSelectNode(() => "G1"));

    act(() => result.current.handleToggleGroup("G1"));
    expect(result.current.state.groups[0].collapsed).toBe(false);
    expect(result.current.selected).toBe("G1");
  });

  it("lets go of a group as it is closed", () => {
    // Closing one is putting it away. Its handles are drawn for the selection,
    // and leaving them up over a tidied-away group is the clutter that
    // collapsing was asked to remove.
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));
    act(() => result.current.handleToggleGroup("G1", false));
    act(() => result.current.handleSelectNode(() => "G1"));

    act(() => result.current.handleToggleGroup("G1"));
    expect(result.current.state.groups[0].collapsed).toBe(true);
    expect(result.current.selected).toBeNull();
  });

  it("leaves another selection alone when a group closes", () => {
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));
    act(() => result.current.handleToggleGroup("G1", false));
    act(() => result.current.handleSelectNode(() => "J3"));

    act(() => result.current.handleToggleGroup("G1"));
    expect(result.current.selected).toBe("J3");
  });

  it("drops a selection pointing at a group that is going away", () => {
    // Selection dims everything it is not connected to, so it must never be
    // left on something the canvas has stopped drawing at all.
    const { result } = renderHook(() => useREActions(twoElements()));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));
    act(() => result.current.handleSelectNode(() => "G1"));

    act(() => result.current.handleUngroup("G1"));
    expect(result.current.selected).toBeNull();
  });
});

// ─── Pins ─────────────────────────────────────────────────────────────────────

describe("pin actions", () => {
  const threeElements = () =>
    baseState({
      elements: [makeEl(), makeEl({ id: "J2" }), makeEl({ id: "J3" })],
      relations: [],
    });

  it("pins where a node was dropped, without a round, a log entry or an undo step", () => {
    const { result } = renderHook(() => useREActions(threeElements()));
    act(() => result.current.handlePinNodes({ J1: { x: 10, y: -20 } }));

    expect(result.current.state.pins).toEqual({ J1: { x: 10, y: -20 } });
    expect(result.current.state.round).toBe(1);
    expect(result.current.state.log).toEqual([]);
    expect(result.current.canUndo).toBe(false);
  });

  it("keeps a drag through the undo of an edit made before it", () => {
    const { result } = renderHook(() => useREActions(threeElements()));
    act(() =>
      result.current.handleAddElement({
        type: "judgment",
        text: "New",
        confidence: 1,
        origin: "user",
      }),
    );
    act(() => result.current.handlePinNodes({ J1: { x: 5, y: 5 } }));
    act(() => result.current.handleUndo());

    expect(result.current.state.elements).toHaveLength(3);
    expect(result.current.state.pins).toEqual({ J1: { x: 5, y: 5 } });
  });

  it("keeps a drag through a redo too", () => {
    const { result } = renderHook(() => useREActions(threeElements()));
    act(() =>
      result.current.handleAddElement({
        type: "judgment",
        text: "New",
        confidence: 1,
        origin: "user",
      }),
    );
    act(() => result.current.handleUndo());
    act(() => result.current.handlePinNodes({ J2: { x: 1, y: 1 } }));
    act(() => result.current.handleRedo());

    expect(result.current.state.elements).toHaveLength(4);
    expect(result.current.state.pins).toEqual({ J2: { x: 1, y: 1 } });
  });

  it("resets the layout as one undo step, which undo takes back", () => {
    const { result } = renderHook(() => useREActions(threeElements()));
    act(() =>
      result.current.handlePinNodes({ J1: { x: 1, y: 1 }, J2: { x: 2, y: 2 } }),
    );
    act(() => result.current.handleResetLayout());
    expect(result.current.state.pins).toEqual({});
    expect(result.current.canUndo).toBe(true);

    act(() => result.current.handleUndo());
    expect(result.current.state.pins).toEqual({
      J1: { x: 1, y: 1 },
      J2: { x: 2, y: 2 },
    });

    act(() => result.current.handleRedo());
    expect(result.current.state.pins).toEqual({});
  });

  it("lets go of a group's members' pins as the group closes", () => {
    // Collapsed, they have to gather on the group's disc; pins would hold open
    // the ground collapsing is there to reclaim.
    const { result } = renderHook(() => useREActions(threeElements()));
    act(() =>
      result.current.handlePinNodes({
        J1: { x: 1, y: 1 },
        J2: { x: 2, y: 2 },
        J3: { x: 3, y: 3 },
      }),
    );
    // A new group arrives collapsed.
    act(() => result.current.handleCreateGroup(["J1", "J2"]));
    expect(result.current.state.pins).toEqual({ J3: { x: 3, y: 3 } });
  });

  it("does not touch pins when an already-closed group changes", () => {
    const { result } = renderHook(() => useREActions(threeElements()));
    act(() => result.current.handleCreateGroup(["J1", "J2"]));
    // Dragging the closed group pins its members, together.
    act(() =>
      result.current.handlePinNodes({ J1: { x: 1, y: 1 }, J2: { x: 1, y: 2 } }),
    );
    act(() =>
      result.current.handleSaveGroup({
        id: "G1",
        label: "Renamed",
        members: ["J1", "J2"],
      }),
    );
    expect(result.current.state.pins).toEqual({
      J1: { x: 1, y: 1 },
      J2: { x: 1, y: 2 },
    });
  });
});

// ─── In-place edits from the cards ────────────────────────────────────────────

describe("handleSetConfidence", () => {
  it("sets it as one logged, undoable step, revising the element", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleSetConfidence("J1", 0.33));
    const el = result.current.state.elements[0];
    expect(el.confidence).toBe(0.33);
    // A revision, as in the dialog — but no wording was replaced.
    expect(el.status).toBe("revised");
    expect(el.revisedRound).toBe(2);
    expect(el.previousText).toBeUndefined();
    expect(el.history).toEqual([{ round: 2, type: "revised" }]);
    expect(result.current.state.round).toBe(2);
    expect(result.current.state.log).toHaveLength(1);
    expect(result.current.state.log[0].changes).toContain("confidence: 1 → 0.33");
    act(() => result.current.handleUndo());
    expect(result.current.state.elements[0].confidence).toBe(1.0);
    expect(result.current.state.elements[0].status).toBe("active");
  });

  it("keeps the wording an earlier rewording replaced", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleReviseElementText("J1", "Reworded"));
    act(() => result.current.handleSetConfidence("J1", 0.33));
    const el = result.current.state.elements[0];
    expect(el.previousText).toBe("Original text");
    expect(el.history.map((ev) => ev.previousText)).toEqual([
      "Original text",
      undefined,
    ]);
  });

  it("reinstates a withdrawn element, as any revision does", () => {
    const { result } = renderHook(() =>
      useREActions(
        baseState({
          elements: [
            makeEl({
              status: "withdrawn",
              history: [{ round: 1, type: "withdrawn", reason: "" }],
            }),
          ],
        }),
      ),
    );
    act(() => result.current.handleSetConfidence("J1", 0.33));
    const el = result.current.state.elements[0];
    expect(el.status).toBe("revised");
    expect(el.history.slice(1)).toEqual([
      { round: 2, type: "reinstated" },
      { round: 2, type: "revised" },
    ]);
  });

  it("keeps a rejected element rejected", () => {
    const { result } = renderHook(() =>
      useREActions(
        baseState({
          elements: [
            makeEl({
              status: "rejected",
              reason: "Too strong",
              history: [{ round: 1, type: "rejected", reason: "Too strong" }],
            }),
          ],
        }),
      ),
    );
    act(() => result.current.handleSetConfidence("J1", 0.33));
    const el = result.current.state.elements[0];
    expect(el.status).toBe("rejected");
    expect(el.reason).toBe("Too strong");
    expect(el.history.slice(1)).toEqual([{ round: 2, type: "revised" }]);
  });

  it("records nothing for the confidence it already has", () => {
    const { result } = renderHook(() => useREActions(baseState()));
    act(() => result.current.handleSetConfidence("J1", 1.0));
    expect(result.current.state.round).toBe(1);
    expect(result.current.state.log).toHaveLength(0);
  });
});
