import { describe, it, expect } from "vitest";
import {
  elementsAtRound,
  nextElementId,
  makeDiff,
  makeLogEntry,
  logDetails,
  sortElementIds,
  argumentPostulateExplanation,
  linkableElements,
  defaultPickerIds,
  historyOf,
  isWithdrawnAt,
  isWithdrawnNow,
  withEvent,
  textAtRound,
  asOfRound,
  statusTag,
  stateAtRound,
  reviewsOf,
  newReviewId,
  reviseElement,
  rewordElement,
  revisedStatus,
  lastRewordingRound,
} from "./stateUtils.js";

describe("a revision that replaced no wording", () => {
  const el = {
    id: "J1",
    type: "judgment",
    status: "active",
    confidence: 1,
    origin: "user",
    text: "First",
    addedRound: 1,
  };
  // Reworded at 2, its confidence revised at 3, reworded again at 4.
  const reworded = reviseElement(el, { text: "Second" }, 2);
  const confident = reviseElement(reworded, { confidence: 0.33 }, 3);
  const again = reviseElement(confident, { text: "Third" }, 4);

  it("is a revision with no previous wording of its own", () => {
    expect(confident.status).toBe("revised");
    expect(confident.revisedRound).toBe(3);
    expect(confident.history.at(-1)).toEqual({ round: 3, type: "revised" });
    expect(confident.previousText).toBe("First");
  });

  it("leaves the wording the earlier rewording replaced in force", () => {
    expect(asOfRound(again, 3).previousText).toBe("First");
    expect(asOfRound(again, 3).text).toBe("Second");
    expect(textAtRound(again, 1)).toBe("First");
    expect(textAtRound(again, 2)).toBe("Second");
    expect(textAtRound(again, 3)).toBe("Second");
    expect(textAtRound(again, 4)).toBe("Third");
  });

  it("does not date the previous wording", () => {
    expect(lastRewordingRound(confident)).toBe(2);
    expect(lastRewordingRound(again)).toBe(4);
    expect(lastRewordingRound(again, 3)).toBe(2);
    expect(lastRewordingRound(el)).toBeUndefined();
  });
});

describe("revising a rejected element", () => {
  const rejected = {
    id: "J1",
    type: "judgment",
    status: "rejected",
    confidence: 0.66,
    origin: "user",
    text: "First",
    addedRound: 1,
    reason: "Too strong",
    history: [{ round: 2, type: "rejected", reason: "Too strong" }],
  };

  it("keeps it rejected, its reason with it, and reinstates nothing", () => {
    // A revision refines what is denied; it takes nothing back.
    const reworded = rewordElement(rejected, "Second", 3);
    expect(reworded).toMatchObject({
      status: "rejected",
      reason: "Too strong",
      previousText: "First",
      revisedRound: 3,
    });
    expect(reworded.history.slice(1)).toEqual([
      { round: 3, type: "revised", previousText: "First" },
    ]);
    const confident = reviseElement(rejected, { confidence: 0.33 }, 3);
    expect(confident.status).toBe("rejected");
    expect(confident.history.map((ev) => ev.type)).toEqual([
      "rejected",
      "revised",
    ]);
  });

  it("folds the same way in playback", () => {
    const reworded = rewordElement(rejected, "Second", 3);
    expect(asOfRound(reworded, 3).status).toBe("rejected");
    expect(asOfRound(reworded, 3).reason).toBe("Too strong");
  });

  it("is labelled by the rejection that still stands", () => {
    const reworded = rewordElement(rejected, "Second", 3);
    expect(statusTag(reworded)).toEqual({ type: "rejected", round: 2 });
  });

  it("leaves a withheld element to be reinstated, as before", () => {
    const withheld = {
      ...rejected,
      status: "withdrawn",
      history: [{ round: 2, type: "withdrawn" }],
    };
    expect(revisedStatus(withheld)).toEqual({
      status: "revised",
      reinstates: true,
    });
    const held = { ...rejected, status: "active", history: [] };
    expect(revisedStatus(held)).toEqual({
      status: "revised",
      reinstates: false,
    });
  });
});

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const j1 = { id: "J1", type: "judgment", status: "active", addedRound: 1 };
const j2 = { id: "J2", type: "judgment", status: "active", addedRound: 2 };
const j3withdrawn = {
  id: "J3",
  type: "judgment",
  status: "withdrawn",
  addedRound: 1,
  withdrawnRound: 3,
};

// ─── elementsAtRound ──────────────────────────────────────────────────────────

describe("elementsAtRound", () => {
  it("includes elements added by the given round", () => {
    const { active } = elementsAtRound([j1, j2], 1);
    expect(active.map((e) => e.id)).toEqual(["J1"]);
  });

  it("includes elements added in exactly that round", () => {
    const { active } = elementsAtRound([j1, j2], 2);
    expect(active.map((e) => e.id)).toContain("J2");
  });

  it("excludes elements added after the given round", () => {
    const { active } = elementsAtRound([j1, j2], 1);
    expect(active.map((e) => e.id)).not.toContain("J2");
  });

  it("moves withdrawn elements to the withdrawn list", () => {
    const { active, withdrawn } = elementsAtRound([j1, j3withdrawn], 4);
    expect(active.map((e) => e.id)).not.toContain("J3");
    expect(withdrawn.map((e) => e.id)).toContain("J3");
  });

  it("keeps withdrawn element active before its withdrawnRound", () => {
    const { active, withdrawn } = elementsAtRound([j3withdrawn], 2);
    expect(active.map((e) => e.id)).toContain("J3");
    expect(withdrawn).toHaveLength(0);
  });

  it("reflects every withdraw/reinstate cycle", () => {
    const j4 = {
      id: "J4",
      type: "judgment",
      status: "withdrawn",
      addedRound: 1,
      withdrawals: [
        { from: 3, to: 6 },
        { from: 8 },
      ],
    };
    const gone = (round) =>
      elementsAtRound([j4], round).withdrawn.map((e) => e.id);
    expect(gone(2)).toEqual([]);
    expect(gone(3)).toEqual(["J4"]);
    expect(gone(5)).toEqual(["J4"]);
    expect(gone(6)).toEqual([]); // back
    expect(gone(7)).toEqual([]);
    expect(gone(8)).toEqual(["J4"]); // gone again
    expect(gone(99)).toEqual(["J4"]); // still gone
  });

  it("returns empty lists when no elements are added yet", () => {
    const { active, withdrawn } = elementsAtRound([j2], 1);
    expect(active).toHaveLength(0);
    expect(withdrawn).toHaveLength(0);
  });
});

// ─── Item history ─────────────────────────────────────────────────────────────

describe("historyOf", () => {
  it("returns a stored list as-is", () => {
    const events = [{ round: 2, type: "withdrawn" }];
    expect(historyOf({ history: events })).toBe(events);
  });

  it("rebuilds events from the legacy scalar fields, in order", () => {
    expect(
      historyOf({
        withdrawnRound: 6,
        reinstatedRound: 8,
        reason: "Too broad",
        revisedRound: 3,
        previousText: "Older wording",
      }),
    ).toEqual([
      { round: 3, type: "revised", previousText: "Older wording" },
      { round: 6, type: "withdrawn", reason: "Too broad" },
      { round: 8, type: "reinstated" },
    ]);
  });

  it("rebuilds events from the interim withdrawals list", () => {
    expect(
      historyOf({ withdrawals: [{ from: 2, to: 4 }, { from: 7 }], reason: "Why" }),
    ).toEqual([
      { round: 2, type: "withdrawn" },
      { round: 4, type: "reinstated" },
      // `reason` described the latest withdrawal, so it lands there only.
      { round: 7, type: "withdrawn", reason: "Why" },
    ]);
  });

  it("returns nothing for an untouched item", () => {
    expect(historyOf({ id: "J1" })).toEqual([]);
    expect(historyOf(undefined)).toEqual([]);
  });
});

describe("isWithdrawnAt", () => {
  const item = {
    history: [
      { round: 3, type: "withdrawn" },
      { round: 6, type: "reinstated" },
      { round: 8, type: "withdrawn" },
    ],
  };

  it("applies an event from its own round onward", () => {
    expect(isWithdrawnAt(item, 2)).toBe(false);
    expect(isWithdrawnAt(item, 3)).toBe(true); // withdrawal takes effect
    expect(isWithdrawnAt(item, 5)).toBe(true);
    expect(isWithdrawnAt(item, 6)).toBe(false); // reinstatement takes effect
  });

  it("runs the latest withdrawal forward indefinitely", () => {
    expect(isWithdrawnAt(item, 8)).toBe(true);
    expect(isWithdrawnAt(item, 1000)).toBe(true);
  });
});

describe("isWithdrawnNow", () => {
  it("is true only when the latest presence event is a withdrawal", () => {
    expect(isWithdrawnNow({ history: [{ round: 3, type: "withdrawn" }] })).toBe(true);
    expect(
      isWithdrawnNow({
        history: [
          { round: 3, type: "withdrawn" },
          { round: 6, type: "reinstated" },
        ],
      }),
    ).toBe(false);
    expect(isWithdrawnNow({})).toBe(false);
  });

  it("ignores revisions after a withdrawal", () => {
    expect(
      isWithdrawnNow({
        history: [
          { round: 3, type: "withdrawn" },
          { round: 5, type: "revised", previousText: "x" },
        ],
      }),
    ).toBe(true);
  });
});

describe("withEvent", () => {
  it("appends, migrating legacy fields into the list first", () => {
    expect(
      withEvent({ withdrawnRound: 2, reinstatedRound: 4 }, {
        round: 7,
        type: "withdrawn",
      }),
    ).toEqual([
      { round: 2, type: "withdrawn" },
      { round: 4, type: "reinstated" },
      { round: 7, type: "withdrawn" },
    ]);
  });
});

describe("textAtRound", () => {
  const item = {
    text: "Third wording",
    history: [
      { round: 3, type: "revised", previousText: "First wording" },
      { round: 7, type: "revised", previousText: "Second wording" },
    ],
  };

  it("returns the wording in force at that round", () => {
    expect(textAtRound(item, 2)).toBe("First wording");
    expect(textAtRound(item, 5)).toBe("Second wording");
    expect(textAtRound(item, 9)).toBe("Third wording");
  });

  it("falls back to a relation's explanation", () => {
    const rel = { explanation: "Because", history: [] };
    expect(textAtRound(rel, 4)).toBe("Because");
  });
});

describe("statusTag", () => {
  const cycled = {
    status: "withdrawn",
    history: [
      { round: 2, type: "withdrawn" },
      { round: 4, type: "reinstated" },
      { round: 6, type: "withdrawn" },
    ],
  };

  it("reports the last thing that happened", () => {
    expect(statusTag(cycled)).toEqual({ type: "withdrawn", round: 6 });
  });

  it("reports a reinstatement, which no status records", () => {
    // An element back in play is plain `active`, so without this the fact that
    // it ever returned would be invisible.
    const back = {
      status: "active",
      history: [
        { round: 2, type: "withdrawn" },
        { round: 5, type: "reinstated" },
      ],
    };
    expect(statusTag(back)).toEqual({ type: "reinstated", round: 5 });
  });

  it("uses the event in force at the viewed round, not a later one", () => {
    expect(statusTag(cycled, 3)).toEqual({ type: "withdrawn", round: 2 });
    expect(statusTag(cycled, 5)).toEqual({ type: "reinstated", round: 4 });
    expect(statusTag(cycled, 6)).toEqual({ type: "withdrawn", round: 6 });
  });

  it("keeps a standing rejection through a revision, not past an acceptance", () => {
    const history = [
      { round: 2, type: "rejected" },
      { round: 4, type: "revised" },
    ];
    expect(statusTag({ status: "rejected", history })).toEqual({
      type: "rejected",
      round: 2,
    });
    const accepted = [
      ...history,
      { round: 5, type: "reinstated" },
      { round: 6, type: "revised" },
    ];
    expect(statusTag({ status: "revised", history: accepted })).toEqual({
      type: "revised",
      round: 6,
    });
  });

  it("reads the legacy scalar fields", () => {
    expect(statusTag({ status: "withdrawn", withdrawnRound: 7 })).toEqual({
      type: "withdrawn",
      round: 7,
    });
    expect(statusTag({ status: "revised", revisedRound: 2 })).toEqual({
      type: "revised",
      round: 2,
    });
  });

  it("returns nothing for an item nothing has happened to", () => {
    expect(statusTag({ status: "active", history: [] })).toBeNull();
    expect(statusTag({ status: "active" })).toBeNull();
    expect(statusTag(undefined)).toBeNull();
  });

  it("falls back to an undated status when no round was recorded", () => {
    // Hand-written and sample states may set a status with no rounds at all.
    expect(statusTag({ status: "withdrawn" })).toEqual({ type: "withdrawn" });
    expect(statusTag({ status: "revised", history: [] })).toEqual({
      type: "revised",
    });
  });
});

describe("asOfRound", () => {
  const item = {
    id: "J1",
    text: "Now",
    status: "withdrawn",
    reason: "Superseded",
    previousText: "Before",
    history: [
      { round: 3, type: "revised", previousText: "Before" },
      { round: 5, type: "withdrawn", reason: "Superseded" },
    ],
  };

  it("projects status, wording and reason back", () => {
    const at2 = asOfRound(item, 2);
    expect(at2.status).toBe("active");
    expect(at2.text).toBe("Before");
    expect(at2.reason).toBeUndefined();
    expect(at2.previousText).toBeUndefined();
  });

  it("keeps a revision visible once it has happened", () => {
    const at4 = asOfRound(item, 4);
    expect(at4.status).toBe("revised");
    expect(at4.text).toBe("Now");
    expect(at4.previousText).toBe("Before");
  });

  it("returns the same object when nothing differs", () => {
    expect(asOfRound(item, 9)).toBe(item);
  });

  it("shows the reason belonging to the withdrawal in force", () => {
    const twice = {
      id: "J4",
      text: "x",
      status: "withdrawn",
      reason: "Second reason",
      history: [
        { round: 2, type: "withdrawn", reason: "First reason" },
        { round: 4, type: "reinstated" },
        { round: 6, type: "withdrawn", reason: "Second reason" },
      ],
    };
    expect(asOfRound(twice, 3).reason).toBe("First reason");
    expect(asOfRound(twice, 5).reason).toBeUndefined();
    expect(asOfRound(twice, 7).reason).toBe("Second reason");
  });

  it("leaves an item with no recorded history untouched", () => {
    const bare = { id: "J2", status: "possible", text: "x" };
    expect(asOfRound(bare, 4)).toBe(bare);
  });

  it("reports a rejection that was later reinstated", () => {
    const el = {
      id: "J3",
      text: "x",
      status: "active",
      history: [
        { round: 2, type: "rejected" },
        { round: 6, type: "reinstated" },
      ],
    };
    expect(asOfRound(el, 3).status).toBe("rejected");
    expect(asOfRound(el, 6).status).toBe("active");
  });

  // Rejected from its card, an element carries a reason as a withdrawal does,
  // and playback shows it while the rejection stands.
  it("shows a rejection's reason while it stands", () => {
    const el = {
      id: "J3",
      text: "x",
      status: "withdrawn",
      reason: "unsure",
      history: [
        { round: 2, type: "rejected", reason: "proves too much" },
        { round: 5, type: "withdrawn", reason: "unsure" },
      ],
    };
    expect(asOfRound(el, 3)).toMatchObject({
      status: "rejected",
      reason: "proves too much",
    });
    expect(asOfRound(el, 5)).toBe(el);
  });
});

// ─── linkableElements ─────────────────────────────────────────────────────────

describe("linkableElements", () => {
  const byStatus = (status) => ({ id: `J${status.length}`, status });

  it("keeps withdrawn and rejected elements available", () => {
    const els = ["active", "revised", "withdrawn", "rejected"].map(byStatus);
    expect(linkableElements(els)).toEqual(els);
  });

  it("excludes elements the user has not affirmed yet", () => {
    const possible = byStatus("possible");
    expect(linkableElements([j1, possible])).toEqual([j1]);
  });

  it("keeps elements with no status set", () => {
    const bare = { id: "J9" };
    expect(linkableElements([bare])).toEqual([bare]);
  });
});

// ─── defaultPickerIds ─────────────────────────────────────────────────────────

describe("defaultPickerIds", () => {
  it("seeds from elements that are in play", () => {
    const els = [
      { id: "J1", status: "withdrawn" },
      { id: "J2", status: "active" },
      { id: "P1", status: "rejected" },
      { id: "P2", status: "revised" },
    ];
    expect(defaultPickerIds(els)).toEqual(["J2", "P2"]);
  });

  it("falls back to the whole pool when nothing is in play", () => {
    const els = [
      { id: "J2", status: "withdrawn" },
      { id: "J1", status: "rejected" },
    ];
    expect(defaultPickerIds(els)).toEqual(["J1", "J2"]);
  });

  it("returns an empty list for no elements", () => {
    expect(defaultPickerIds([])).toEqual([]);
  });
});

// ─── stateAtRound ─────────────────────────────────────────────────────────────

describe("stateAtRound", () => {
  const state = {
    topic: "t",
    round: 9,
    elements: [
      { id: "J1", type: "judgment", status: "active", addedRound: 1 },
      {
        id: "P1",
        type: "principle",
        status: "withdrawn",
        addedRound: 1,
        withdrawals: [{ from: 3, to: 6 }, { from: 8 }],
      },
    ],
    relations: [
      {
        from: "J1",
        to: "P1",
        type: "supports",
        addedRound: 2,
        status: "withdrawn",
        withdrawals: [{ from: 4 }],
      },
    ],
    log: [],
  };
  const statusOf = (round, id) =>
    stateAtRound(state, round).elements.find((e) => e.id === id).status;

  it("rewrites element status to what it was that round", () => {
    expect(statusOf(2, "P1")).toBe("active");
    expect(statusOf(4, "P1")).toBe("withdrawn");
    expect(statusOf(7, "P1")).toBe("active");
    expect(statusOf(8, "P1")).toBe("withdrawn");
  });

  it("rewrites relation status the same way", () => {
    const relAt = (round) => stateAtRound(state, round).relations[0];
    expect(relAt(3).status).toBe("active");
    expect(relAt(5).status).toBe("withdrawn");
  });

  it("still excludes relations added after the round", () => {
    expect(stateAtRound(state, 1).relations).toHaveLength(0);
  });
});

// ─── nextElementId ────────────────────────────────────────────────────────────

describe("nextElementId", () => {
  it("returns J1 when no judgments exist", () => {
    expect(nextElementId([], "judgment")).toBe("J1");
  });

  it("returns the next sequential ID", () => {
    expect(nextElementId([j1, j2], "judgment")).toBe("J3");
  });

  it("skips gaps and uses max+1", () => {
    const elements = [
      { id: "J1", type: "judgment" },
      { id: "J5", type: "judgment" },
    ];
    expect(nextElementId(elements, "judgment")).toBe("J6");
  });

  it("scopes by type prefix (P independent of J)", () => {
    expect(nextElementId([j1, j2], "principle")).toBe("P1");
  });

  it("handles theory type", () => {
    const t1 = { id: "T1", type: "theory" };
    expect(nextElementId([t1], "theory")).toBe("T2");
  });
});

// ─── makeDiff ─────────────────────────────────────────────────────────────────

describe("makeDiff", () => {
  it("returns empty array when nothing changed", () => {
    expect(
      makeDiff(["status"], { status: "active" }, { status: "active" }),
    ).toEqual([]);
  });

  it("returns changed fields formatted as 'field: old → new'", () => {
    const result = makeDiff(
      ["status", "confidence"],
      { status: "active", confidence: 1.0 },
      { status: "revised", confidence: 1.0 },
    );
    expect(result).toEqual(["status: active → revised"]);
  });

  it("reports multiple changed fields", () => {
    const result = makeDiff(
      ["status", "confidence"],
      { status: "active", confidence: 1.0 },
      { status: "revised", confidence: 0.33 },
    );
    expect(result).toHaveLength(2);
  });

  it("ignores fields not in the fields list", () => {
    const result = makeDiff(
      ["status"],
      { status: "active", text: "old" },
      { status: "active", text: "new" },
    );
    expect(result).toHaveLength(0);
  });
});

// ─── makeLogEntry ─────────────────────────────────────────────────────────────

describe("makeLogEntry", () => {
  it("returns a log entry with the given fields, and no options", () => {
    const entry = makeLogEntry(3, "Merged", "J4 added", "Fused J2 with J9.");
    expect(entry).toEqual({
      round: 3,
      findings: "Fused J2 with J9.",
      decision: "Merged",
      changes: "J4 added",
    });
  });

  it("writes no findings for an ordinary edit", () => {
    expect(makeLogEntry(1, "Added", "J1 added").findings).toBe("");
  });
});

// ─── sortElementIds ───────────────────────────────────────────────────────────

describe("sortElementIds", () => {
  it("sorts J before P before T", () => {
    const ids = ["T1", "P1", "J1"];
    expect(ids.sort(sortElementIds)).toEqual(["J1", "P1", "T1"]);
  });

  it("sorts numerically within the same type", () => {
    const ids = ["J10", "J2", "J1"];
    expect(ids.sort(sortElementIds)).toEqual(["J1", "J2", "J10"]);
  });

  it("sorts J13 before T1", () => {
    const ids = ["T1", "J13", "J1", "P2"];
    expect(ids.sort(sortElementIds)).toEqual(["J1", "J13", "P2", "T1"]);
  });

  it("returns 0 for identical IDs", () => {
    expect(sortElementIds("J1", "J1")).toBe(0);
  });
});

// ─── argumentPostulateExplanation ─────────────────────────────────────────────

describe("argumentPostulateExplanation", () => {
  it("returns empty string for no postulates", () => {
    expect(argumentPostulateExplanation([])).toBe("");
    expect(argumentPostulateExplanation(undefined)).toBe("");
    expect(argumentPostulateExplanation(null)).toBe("");
  });

  it("prefixes a single postulate with 'Valid given: '", () => {
    expect(argumentPostulateExplanation(["A entails B."])).toBe(
      "Valid given: A entails B.",
    );
  });

  it("joins multiple postulates with a space after the prefix", () => {
    expect(argumentPostulateExplanation(["First bridge.", "Second bridge."])).toBe(
      "Valid given: First bridge. Second bridge.",
    );
  });
});

// ─── reviewsOf / newReviewId ──────────────────────────────────────────────────

describe("reviewsOf", () => {
  it("returns an empty list for a state written before reviews existed", () => {
    // Every saved state predating the feature lacks the key entirely, which is
    // why nothing reads `state.reviews` directly.
    expect(reviewsOf({ round: 1, elements: [] })).toEqual([]);
  });

  it("tolerates a missing state", () => {
    expect(reviewsOf(undefined)).toEqual([]);
    expect(reviewsOf(null)).toEqual([]);
  });

  it("returns the reviews in the order they were accepted", () => {
    const reviews = [{ id: "a", round: 2 }, { id: "b", round: 5 }];
    expect(reviewsOf({ reviews })).toBe(reviews);
  });
});

describe("newReviewId", () => {
  it("is unique across calls in the same millisecond", () => {
    // Two reviews can share a round — nothing stops a second run before the next
    // change — so the round cannot be the identifier and this has to collide-proof
    // itself rather than lean on the clock.
    const ids = new Set(Array.from({ length: 200 }, () => newReviewId()));
    expect(ids.size).toBeGreaterThan(150);
  });

  it("is prefixed so it cannot be mistaken for an element or argument id", () => {
    expect(newReviewId()).toMatch(/^rev-/);
  });
});

describe("logDetails", () => {
  it("gives the findings of an import, a merge or a simulation", () => {
    for (const decision of [
      "Imported",
      "Merged",
      "Merged elements",
      "Applied rethon equilibrium",
    ])
      expect(logDetails(makeLogEntry(1, decision, "c", " Said more. "))).toBe(
        "Said more.",
      );
  });

  it("gives nothing for an entry whose findings restate its change", () => {
    // As every entry from before findings were kept for what the change does
    // not say.
    const old = { round: 1, findings: "J1 was added by the user.", decision: "Added", changes: "J1 added" };
    expect(logDetails(old)).toBeNull();
    expect(logDetails(makeLogEntry(1, "Added", "J1 added"))).toBeNull();
    expect(logDetails(makeLogEntry(1, "Merged", "c"))).toBeNull();
  });
});
