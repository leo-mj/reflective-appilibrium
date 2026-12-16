// @vitest-environment jsdom
//
// A card's stats are named fields under the claim — a caption over a value —
// reading left to right as: how firmly it is held, where it came from, when it
// arrived, and what has since happened to it. These tests pin that order, the
// status-dependent styling that goes with it, and the fold that hides the lot.
import { vi, describe, it, expect, afterEach } from "vitest";
import { render, fireEvent, cleanup, act } from "@testing-library/react";

import { useRef } from "react";
import { Ctx } from "./TextTabContext.js";
import { setCardDetails } from "./cardDetails.js";
import { CardFocusCtx, useCardFocus } from "./cardFocus.js";
import { useCardEditing } from "./cardEditing.js";
import { ArgumentCard, ElementCard, RelationCard } from "./TextTabCards.jsx";
import { tooltipText } from "../tooltipTestUtils.js";
import { SCORE_MEASURES } from "../../constants/scoreMeasures.js";

afterEach(cleanup);

const CTX = {
  state: { elements: [], relations: [] },
  selected: null,
  onSelect: () => {},
  selectedRel: null,
  onSelectRel: () => {},
  onEditRequest: () => {},
  onWithdrawRequest: () => {},
  onRejectRequest: () => {},
  onWithdrawRelRequest: () => {},
  onReinstate: () => {},
  onReinstateRel: () => {},
  badgeColor: () => "#888",
  badgeFill: () => "#444",
  badgeTextColor: () => "#ccc",
  pCovers: {},
  search: "",
  withdrawalDeltas: null,
};

/** The context as the panel gives it, with the panel's hold on which
 * card is open as its editor (cardEditing.js). */
function WithCtx({ ctx, children }) {
  const value = { ...CTX, ...ctx };
  const editing = useCardEditing(value.state.relations);
  return (
    <Ctx.Provider value={{ addedCardKey: null, ...editing, ...value }}>
      {children}
    </Ctx.Provider>
  );
}

const renderIn = (ui, ctx = {}) => render(<WithCtx ctx={ctx}>{ui}</WithCtx>);

const el = (overrides = {}) => ({
  id: "J1",
  type: "judgment",
  status: "active",
  confidence: 0.67,
  origin: "user",
  text: "Torturing is wrong.",
  addedRound: 3,
  ...overrides,
});

const rel = (overrides = {}) => ({
  from: "J1",
  to: "P1",
  type: "supports",
  explanation: "Because.",
  origin: "user",
  addedRound: 2,
  status: "active",
  ...overrides,
});

/** Every stat field as `[caption, value]`, in document order. */
const stats = (container) =>
  [...container.querySelectorAll("[data-stat]")].map((f) => [
    f.dataset.stat,
    f.lastElementChild.textContent.trim(),
  ]);

/** One field's value by caption, or undefined if the card has no such field. */
const stat = (container, label) =>
  stats(container).find(([name]) => name === label)?.[1];

/** Just the captions, for order. */
const captions = (container) => stats(container).map(([name]) => name);

// A click into the statement opens it for rewording; the save is one call to
// `onReviseText`, which is what records the step.
describe("ElementCard rewording in place", () => {
  const statement = (container) => container.querySelector(".card-statement");
  const open = (ctx) => {
    const utils = renderIn(<ElementCard e={el()} dim={false} />, ctx);
    fireEvent.click(statement(utils.container));
    return {
      ...utils,
      field: utils.getByRole("textbox", { name: "Reword J1" }),
    };
  };

  it("opens on a click, holding the wording, and saves on Enter", () => {
    const onReviseText = vi.fn();
    const { field, container } = open({ onReviseText });
    expect(field.value).toBe("Torturing is wrong.");
    expect(document.activeElement).toBe(field);
    // The actions stand aside while it is open.
    expect(container.querySelector("[data-editing]")).not.toBeNull();
    fireEvent.change(field, {
      target: { value: "  Torture is always wrong. " },
    });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onReviseText).toHaveBeenCalledTimes(1);
    expect(onReviseText).toHaveBeenCalledWith("J1", "Torture is always wrong.");
    expect(statement(container)).not.toBeNull();
  });

  it("puts the caret where the click landed, a search's marks and all", () => {
    // jsdom lays nothing out, so the browser's answer is stood in for: the
    // click lands between the "i" and the "s" of the marked "is".
    const original = document.caretPositionFromPoint;
    document.caretPositionFromPoint = () => {
      const mark = document.querySelector(".card-statement mark");
      return { offsetNode: mark.firstChild, offset: 1 };
    };
    try {
      const { container, getByRole } = renderIn(
        <ElementCard e={el()} dim={false} />,
        { onReviseText: vi.fn(), search: "is" },
      );
      fireEvent.click(container.querySelector(".card-statement"));
      const field = getByRole("textbox", { name: "Reword J1" });
      // Counted over the whole wording, the mark's run included.
      expect(field.selectionStart).toBe("Torturing i".length);
      expect(field.selectionEnd).toBe(field.selectionStart);
    } finally {
      document.caretPositionFromPoint = original;
    }
  });

  it("puts the caret at the end where the browser cannot say", () => {
    const { field } = open({ onReviseText: vi.fn() });
    expect(field.selectionStart).toBe("Torturing is wrong.".length);
  });

  it("saves on leaving the field", () => {
    const onReviseText = vi.fn();
    const { field } = open({ onReviseText });
    fireEvent.change(field, { target: { value: "Torture is wrong." } });
    fireEvent.blur(field);
    expect(onReviseText).toHaveBeenCalledWith("J1", "Torture is wrong.");
  });

  it("keeps the wording on Escape, and lets the selection alone", () => {
    const onReviseText = vi.fn();
    const onDocEscape = vi.fn();
    document.addEventListener("keydown", onDocEscape);
    const { field, container } = open({ onReviseText });
    fireEvent.change(field, { target: { value: "Something else." } });
    fireEvent.keyDown(field, { key: "Escape" });
    document.removeEventListener("keydown", onDocEscape);
    expect(onReviseText).not.toHaveBeenCalled();
    expect(onDocEscape).not.toHaveBeenCalled();
    expect(statement(container).textContent).toBe("Torturing is wrong.");
  });

  it("records nothing for wording left as it was, or emptied", () => {
    const onReviseText = vi.fn();
    const { field } = open({ onReviseText });
    fireEvent.keyDown(field, { key: "Enter" });
    const again = renderIn(<ElementCard e={el()} dim={false} />, {
      onReviseText,
    });
    fireEvent.click(again.container.querySelector(".card-statement"));
    const second = again.getByRole("textbox", { name: "Reword J1" });
    fireEvent.change(second, { target: { value: "   " } });
    fireEvent.keyDown(second, { key: "Enter" });
    expect(onReviseText).not.toHaveBeenCalled();
  });

  it("starts a new line on Shift+Enter rather than saving", () => {
    const onReviseText = vi.fn();
    const { field } = open({ onReviseText });
    fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
    expect(onReviseText).not.toHaveBeenCalled();
    expect(field.isConnected).toBe(true);
  });

  it("is text only where no handler is given, as on History's past steps", () => {
    const { container, queryByRole } = renderIn(
      <ElementCard e={el()} dim={false} />,
    );
    expect(statement(container).hasAttribute("data-editable")).toBe(false);
    fireEvent.click(statement(container));
    expect(queryByRole("textbox")).toBeNull();
  });
});

describe("ElementCard metadata order", () => {
  it("names the confidence, origin, added round and status, in that order", () => {
    const { container } = renderIn(
      <ElementCard
        e={el({ status: "revised", revisedRound: 5 })}
        dim={false}
      />,
    );
    expect(captions(container)).toEqual([
      "Confidence",
      "Origin",
      "Added",
      "Status",
    ]);
    expect(stat(container, "Added")).toBe("Round 1 · Step 3");
    expect(stat(container, "Status")).toBe("Revised · Step 5");
  });

  it("dates the status from the element's history", () => {
    const { container } = renderIn(
      <ElementCard
        e={el({
          status: "withdrawn",
          history: [
            { round: 4, type: "withdrawn" },
            { round: 6, type: "reinstated" },
            { round: 8, type: "withdrawn" },
          ],
        })}
        dim={false}
      />,
      { state: { elements: [], relations: [], round: 9 } },
    );
    expect(stat(container, "Status")).toBe("Withdrawn · Step 8");
  });

  it("dates it by the round being viewed in history playback", () => {
    const e = el({
      status: "withdrawn",
      history: [
        { round: 4, type: "withdrawn" },
        { round: 6, type: "reinstated" },
        { round: 8, type: "withdrawn" },
      ],
    });
    const { container } = renderIn(<ElementCard e={e} dim={false} />, {
      state: { elements: [], relations: [], round: 5 },
    });
    expect(stat(container, "Status")).toBe("Withdrawn · Step 4");
  });

  it("marks an element that came back, which its status alone cannot show", () => {
    const { container } = renderIn(
      <ElementCard
        e={el({
          status: "active",
          history: [
            { round: 3, type: "withdrawn", reason: "Too broad" },
            { round: 7, type: "reinstated" },
          ],
        })}
        dim={false}
      />,
      { state: { elements: [], relations: [], round: 9 } },
    );
    expect(stat(container, "Status")).toBe("Reinstated · Step 7");
    // Back in play, so it reads as live text rather than a withdrawal.
    expect(container.textContent).not.toContain("Withdrawn: Too broad");
  });

  it("does the same for a withdrawn element", () => {
    const { container } = renderIn(
      <ElementCard
        e={el({ status: "withdrawn", reason: "Too broad" })}
        dim={false}
      />,
    );
    expect(stat(container, "Status")).toBe("Withdrawn");
  });

  // The step pins the change; the round says where it falls in the method.
  it("names the round and the step it was added at", () => {
    const { container } = renderIn(
      <ElementCard e={el({ addedRound: 5 })} dim={false} />,
      {
        state: { elements: [], relations: [], roundEnds: [2, 4] },
      },
    );
    expect(stat(container, "Added")).toBe("Round 3 · Step 5");
  });

  it("names only the added round for an element in play", () => {
    const { container } = renderIn(<ElementCard e={el()} dim={false} />);
    expect(stat(container, "Added")).toBe("Round 1 · Step 3");
    expect(captions(container)).not.toContain("Status");
    expect(container.textContent).not.toContain("Withdrawn");
    expect(container.textContent).not.toContain("Revised");
  });

  // The panel's heading carries the round, so a `Status: Revised` field beside
  // it would say the same thing twice in one card.
  it("leaves the status to the previous-wording panel after a revision", () => {
    const { container } = renderIn(
      <ElementCard
        e={el({
          status: "revised",
          revisedRound: 5,
          previousText: "Torture is bad.",
        })}
        dim={false}
      />,
    );
    expect(captions(container)).not.toContain("Status");
    expect(container.textContent).toContain("Revised at step 5");
    expect(container.textContent).toContain("Torture is bad.");
  });

  it("still names the status when a revision left no previous wording", () => {
    // Hand-written and imported states both allow it.
    const { container } = renderIn(
      <ElementCard
        e={el({ status: "revised", revisedRound: 5 })}
        dim={false}
      />,
    );
    expect(stat(container, "Status")).toBe("Revised · Step 5");
  });

  it("dates the previous wording by the rewording, not a later revision", () => {
    // Reworded at 5, its confidence revised at 7: the panel keeps step 5's
    // wording and date, and the status field names step 7.
    const { container } = renderIn(
      <ElementCard
        e={el({
          status: "revised",
          revisedRound: 7,
          previousText: "Torture is bad.",
          history: [
            { round: 5, type: "revised", previousText: "Torture is bad." },
            { round: 7, type: "revised" },
          ],
        })}
        dim={false}
      />,
    );
    expect(container.textContent).toContain("Revised at step 5");
    expect(container.textContent).toContain("Torture is bad.");
    expect(stat(container, "Status")).toBe("Revised · Step 7");
  });

  it("shows no previous wording that reads as the current one", () => {
    // Older files: the dialog recorded one for a confidence-only revision.
    const e = el({ status: "revised", revisedRound: 5 });
    const { container } = renderIn(
      <ElementCard e={{ ...e, previousText: e.text }} dim={false} />,
    );
    expect(container.textContent).not.toContain("Previous wording");
    expect(stat(container, "Status")).toBe("Revised · Step 5");
  });

  it("strikes through a withdrawn element and shows its reason", () => {
    const { container } = renderIn(
      <ElementCard
        e={el({ status: "withdrawn", reason: "Too broad" })}
        dim={false}
      />,
    );
    expect(container.textContent).toContain("Withdrawn: Too broad");
    const body = [...container.querySelectorAll("div")].find(
      (d) => d.textContent === "Torturing is wrong.",
    );
    expect(body.style.textDecoration).toBe("line-through");
  });

  it("hides the reason once the element is back in play", () => {
    // `reason` is kept as history after reinstatement, but is not current.
    const { container } = renderIn(
      <ElementCard
        e={el({ status: "active", reason: "Too broad" })}
        dim={false}
      />,
    );
    expect(container.textContent).not.toContain("Withdrawn: Too broad");
  });

  // An element is accepted, withheld (withdrawn) or rejected (held false), as
  // rethon reads it, and its card offers the two states it is not in.
  it.each([
    ["active", ["Revise", "Withhold", "Reject"]],
    ["revised", ["Revise", "Withhold", "Reject"]],
    ["withdrawn", ["Revise", "Accept", "Reject"]],
    ["rejected", ["Revise", "Accept", "Withhold"]],
  ])("offers a %s element its two other states", (status, expected) => {
    const { container } = renderIn(
      <ElementCard e={el({ status })} dim={false} />,
    );
    // Scoped to the action group: the card's id badge is a button too, and it
    // is not one of the actions this is about. The card is a group itself.
    const actions = container.querySelector('[data-card-key] [role="group"]');
    const labels = [...actions.querySelectorAll("button")].map((b) =>
      b.getAttribute("aria-label"),
    );
    expect(labels).toEqual(expected);
  });

  it("sends each state to its handler", () => {
    const onReinstate = vi.fn();
    const onWithdrawRequest = vi.fn();
    const onRejectRequest = vi.fn();
    const handlers = { onReinstate, onWithdrawRequest, onRejectRequest };
    const held = renderIn(<ElementCard e={el()} dim={false} />, handlers);
    fireEvent.click(held.getByRole("button", { name: "Withhold" }));
    fireEvent.click(held.getByRole("button", { name: "Reject" }));
    held.unmount();
    const rejected = renderIn(
      <ElementCard e={el({ status: "rejected" })} dim={false} />,
      handlers,
    );
    fireEvent.click(rejected.getByRole("button", { name: "Accept" }));
    fireEvent.click(rejected.getByRole("button", { name: "Withhold" }));
    expect(onWithdrawRequest.mock.calls).toEqual([["J1"], ["J1"]]);
    expect(onRejectRequest).toHaveBeenCalledWith("J1");
    expect(onReinstate).toHaveBeenCalledWith("J1");
  });

  it("offers no Reject where nothing can reject", () => {
    const { container } = renderIn(<ElementCard e={el()} dim={false} />, {
      onRejectRequest: undefined,
    });
    const actions = container.querySelector('[data-card-key] [role="group"]');
    const labels = [...actions.querySelectorAll("button")].map((b) =>
      b.getAttribute("aria-label"),
    );
    expect(labels).toEqual(["Revise", "Withhold"]);
  });

  it("strikes through a rejected element and shows its reason", () => {
    const { container } = renderIn(
      <ElementCard
        e={el({ status: "rejected", reason: "It proves too much" })}
        dim={false}
      />,
    );
    expect(container.textContent).toContain("Rejected: It proves too much");
  });

  // A revision refines what is denied, and the rejection still stands.
  it("names a rejection still standing after a rewording, beside its previous wording", () => {
    const { container } = renderIn(
      <ElementCard
        e={el({
          status: "rejected",
          reason: "It proves too much",
          previousText: "Torture is bad.",
          revisedRound: 5,
          history: [
            { round: 4, type: "rejected", reason: "It proves too much" },
            { round: 5, type: "revised", previousText: "Torture is bad." },
          ],
        })}
        dim={false}
      />,
    );
    expect(stat(container, "Status")).toBe("Rejected · Step 4");
    expect(container.textContent).toContain("Revised at step 5");
    expect(container.textContent).toContain("Rejected: It proves too much");
  });
});

// ─── The keys between the three states ────────────────────────────────────────

describe("an element card's keys", () => {
  function press(status, key) {
    const handlers = {
      onReinstate: vi.fn(),
      onWithdrawRequest: vi.fn(),
      onRejectRequest: vi.fn(),
    };
    const { container } = renderIn(
      <ElementCard e={el({ status })} dim={false} />,
      handlers,
    );
    fireEvent.keyDown(container.querySelector('[data-card-key="el:J1"]'), {
      key,
    });
    return handlers;
  }

  it.each([
    ["active", "Delete", "onWithdrawRequest"],
    ["withdrawn", "Delete", "onReinstate"],
    ["rejected", "Delete", "onReinstate"],
    ["active", "r", "onRejectRequest"],
    ["withdrawn", "R", "onRejectRequest"],
    ["rejected", "r", "onReinstate"],
  ])("on a %s element, %s calls %s", (status, key, called) => {
    const handlers = press(status, key);
    for (const [name, fn] of Object.entries(handlers)) {
      if (name === called) expect(fn).toHaveBeenCalledWith("J1");
      else expect(fn).not.toHaveBeenCalled();
    }
  });

  it("leaves Ctrl/⌘+R to the browser", () => {
    const handlers = {
      onReinstate: vi.fn(),
      onWithdrawRequest: vi.fn(),
      onRejectRequest: vi.fn(),
    };
    const { container } = renderIn(
      <ElementCard e={el()} dim={false} />,
      handlers,
    );
    const card = container.querySelector('[data-card-key="el:J1"]');
    fireEvent.keyDown(card, { key: "r", ctrlKey: true });
    fireEvent.keyDown(card, { key: "r", metaKey: true });
    expect(handlers.onRejectRequest).not.toHaveBeenCalled();
  });
});

describe("RelationCard metadata order", () => {
  it("names its stats in the same order an element card does", () => {
    const { container } = renderIn(
      <RelationCard r={rel({ status: "withdrawn" })} dim={false} />,
    );
    expect(captions(container)).toEqual(["Origin", "Added", "Status"]);
    expect(stat(container, "Added")).toBe("Round 1 · Step 2");
    expect(stat(container, "Status")).toBe("Withdrawn");
  });

  it("renders the relation type between its endpoints", () => {
    const { container } = renderIn(<RelationCard r={rel()} dim={false} />);
    expect(container.textContent).toContain("supports");
  });
});

// ─── Group membership ─────────────────────────────────────────────────────────

describe("an element that belongs to a group", () => {
  const GROUPS = [
    { id: "G1", label: "Duties", members: ["J1"], collapsed: true },
  ];

  it("says so, since a collapsed group is why it is not on the canvas", () => {
    const { container } = renderIn(<ElementCard e={el()} />, {
      groups: GROUPS,
    });
    expect(stat(container, "Group")).toBe("Duties");
  });

  it("says nothing when it belongs to none", () => {
    const { container } = renderIn(<ElementCard e={el()} />, { groups: [] });
    expect(captions(container)).not.toContain("Group");
  });

  it("survives a state written before groups existed", () => {
    const { container } = renderIn(<ElementCard e={el()} />);
    expect(captions(container)).not.toContain("Group");
  });

  it("selects the group from the tag", () => {
    const onSelect = vi.fn();
    const { container } = renderIn(<ElementCard e={el()} />, {
      groups: GROUPS,
      onSelect,
    });
    fireEvent.click(
      container.querySelector('[aria-label="Select group Duties"]'),
    );
    expect(onSelect.mock.calls[0][0](null)).toBe("G1");
  });
});

// ─── The details fold ─────────────────────────────────────────────────────────

describe("an element card's details", () => {
  const regions = (container) => [
    ...container.querySelectorAll("[data-card-details]"),
  ];

  // The store outlives a render, being the panel's preference rather than a
  // card's own state, so each test has to put it back.
  afterEach(() => setCardDetails(true));

  it("opens showing them, the stats being most of what a card says", () => {
    const { container } = renderIn(<ElementCard e={el()} dim={false} />);
    expect(regions(container)[0].style.display).toBe("block");
  });

  // The fold is the panel bar's, one switch for every card; a button on each
  // card was the same switch two dozen times.
  it("carries no toggle of its own", () => {
    const { container } = renderIn(<ElementCard e={el()} dim={false} />);
    expect(container.querySelector("[aria-expanded]")).toBeNull();
  });

  it("folds every card at once, leaving the claim and the buttons", () => {
    const { container } = renderIn(
      <>
        <ElementCard e={el()} dim={false} />
        <ElementCard e={el({ id: "J2" })} dim={false} />
      </>,
    );
    act(() => setCardDetails(false));
    // Folded with `display`, so the regions are still in the tree.
    expect(regions(container).map((r) => r.style.display)).toEqual([
      "none",
      "none",
    ]);
    expect(container.textContent).toContain("Torturing is wrong.");
    expect(container.querySelector('[aria-label="Revise"]')).toBeTruthy();
  });

  it("stays open on the selected card while the rest are folded", () => {
    // Selecting a card is picking it out to look at.
    setCardDetails(false);
    const { container } = renderIn(
      <>
        <ElementCard e={el()} dim={false} />
        <ElementCard e={el({ id: "J2" })} dim={false} />
      </>,
      { selected: "J2" },
    );
    expect(regions(container).map((r) => r.style.display)).toEqual([
      "none",
      "block",
    ]);
  });

  it("is still folded for a card rendered afterwards", () => {
    // It outlives the panel: leaving the text tab and coming back is not an
    // instruction to unfold everything again.
    setCardDetails(false);
    const { container } = renderIn(<ElementCard e={el()} dim={false} />);
    expect(regions(container)[0].style.display).toBe("none");
  });
});

describe("the withdrawal scores", () => {
  const DELTAS = { J1: { delta_account: -0.048, delta_systematicity: -0.132 } };

  const widths = (container) =>
    [...container.querySelectorAll('[aria-hidden="true"]')]
      .filter((b) => b.firstElementChild?.style.width)
      .map((b) => b.firstElementChild.style.width);

  it("writes each one out beside a bar of its magnitude", () => {
    const { container } = renderIn(<ElementCard e={el()} dim={false} />, {
      withdrawalDeltas: DELTAS,
      withdrawalScale: 0.2,
    });
    expect(container.textContent).toContain("If withdrawn");
    expect(container.textContent).toContain("-0.048");
    expect(container.textContent).toContain("-0.132");
    // The bars are decorative: the numbers are what a reader acts on, and a
    // screen reader would otherwise meet two unlabelled boxes.
    expect(widths(container)).toEqual(["24%", "66%"]);
  });

  // A withdrawal moves account by (2D ± 1)/N², so on a 0–1 axis every bar in
  // the panel was a two-pixel sliver — and the smaller for the larger process.
  it("draws them against the panel's scale, not 0–1", () => {
    const { container } = renderIn(<ElementCard e={el()} dim={false} />, {
      withdrawalDeltas: DELTAS,
      withdrawalScale: 0.05,
    });
    // Past the scale's own maximum it fills the track rather than overflowing.
    expect(widths(container)).toEqual(["96%", "100%"]);
  });

  it("names the scale on hover, and which way is good news", () => {
    const { getByText } = renderIn(<ElementCard e={el()} dim={false} />, {
      withdrawalDeltas: DELTAS,
      withdrawalScale: 0.2,
    });
    // On the bar and number. A negative account change: withdrawing it would
    // cost the position, which the colour alone does not say.
    expect(tooltipText(getByText("-0.048"))).toBe(
      "Account change if withdrawn: it is earning its place (bar drawn to ±0.2)",
    );
  });

  it("defines each measure on its name", () => {
    const { getByText } = renderIn(<ElementCard e={el()} dim={false} />, {
      withdrawalDeltas: DELTAS,
      withdrawalScale: 0.2,
    });
    expect(tooltipText(getByText("Account"))).toBe(
      SCORE_MEASURES.account.tooltip,
    );
    expect(tooltipText(getByText("Systematicity"))).toBe(
      SCORE_MEASURES.systematicity.tooltip,
    );
  });

  it("derives a scale when its host hands it none", () => {
    // The cards must not draw a bar to `undefined` in a surface that has the
    // deltas but not the panel's own memo.
    const { container } = renderIn(<ElementCard e={el()} dim={false} />, {
      withdrawalDeltas: DELTAS,
    });
    expect(widths(container)).toEqual(["24%", "66%"]);
  });

  it("says nothing about withdrawing an element already out of play", () => {
    const { container } = renderIn(
      <ElementCard e={el({ status: "withdrawn" })} dim={false} />,
      { withdrawalDeltas: DELTAS },
    );
    expect(container.textContent).not.toContain("If withdrawn");
  });
});

describe("ElementCard sources", () => {
  const aBook = (over = {}) => ({
    type: "book",
    authors: ["Parfit, D."],
    year: "1984",
    title: "Reasons and persons",
    container: "",
    editors: [],
    publisher: "Oxford University Press",
    volume: "",
    issue: "",
    pages: "",
    doi: "",
    ...over,
  });

  it("shows the reference an accepted theory was attributed to", () => {
    // Without this the citation is invisible between accepting a suggestion and
    // exporting it, which is most of the time the user spends with it.
    const { container } = renderIn(
      <ElementCard
        e={el({ type: "theory", sources: [aBook()] })}
        dim={false}
      />,
    );
    expect(container.textContent).toContain(
      "Parfit, D. (1984). Reasons and persons. Oxford University Press.",
    );
  });

  it("labels them as AI-generated, with the caveat on hover", () => {
    const { getByText } = renderIn(
      <ElementCard
        e={el({ type: "theory", sources: [aBook()] })}
        dim={false}
      />,
    );
    const label = getByText("Sources (AI-generated):");
    // A Crossref match establishes that a work exists, never that it says what
    // the element claims — the gap where a confident-looking error hides.
    expect(tooltipText(label)).toMatch(/not checked/i);
  });

  it("links a confirmed reference to its DOI", () => {
    const { getByRole } = renderIn(
      <ElementCard
        e={el({ type: "theory", sources: [aBook({ doi: "10.1234/abc" })] })}
        dim={false}
      />,
    );
    expect(getByRole("link").getAttribute("href")).toBe(
      "https://doi.org/10.1234/abc",
    );
  });

  it("renders nothing for an element with no sources", () => {
    const { container } = renderIn(<ElementCard e={el()} dim={false} />);
    expect(container.textContent).not.toContain("Sources");
  });

  it("renders nothing for an element written before the field existed", () => {
    const { container } = renderIn(
      <ElementCard e={el({ sources: undefined })} dim={false} />,
    );
    expect(container.textContent).not.toContain("Sources");
  });
});

// A card's actions are faded out until it is worked on: under the pointer,
// holding the focus, or selected. The first two are CSS (index.css,
// `.text-card`), which jsdom does not apply; what it can check is that every
// card carries the hooks, and that selection is said on the right one.
describe("which cards show their actions", () => {
  const cardOf = (container) => container.querySelector(".text-card");

  it("marks the selected element's card, and only it", () => {
    const { container } = renderIn(
      <>
        <ElementCard e={el()} />
        <ElementCard e={el({ id: "J2" })} />
      </>,
      { selected: "J2" },
    );
    const cards = [...container.querySelectorAll(".text-card")];
    expect(cards.map((c) => c.hasAttribute("data-selected"))).toEqual([
      false,
      true,
    ]);
  });

  it("marks a selected relation's card", () => {
    const r = rel();
    const { container } = renderIn(<RelationCard r={r} />, {
      selectedRel: r,
    });
    expect(cardOf(container).hasAttribute("data-selected")).toBe(true);
  });

  it("marks a selected argument's card", () => {
    const rels = [rel({ type: "entails", argumentId: "a1" })];
    const { container } = renderIn(<ArgumentCard rels={rels} />, {
      selectedRel: rels[0],
    });
    expect(cardOf(container).hasAttribute("data-selected")).toBe(true);
  });

  it("leaves an unselected card to the pointer and the focus", () => {
    const { container } = renderIn(<RelationCard r={rel()} />);
    expect(cardOf(container).hasAttribute("data-selected")).toBe(false);
    // The group the stylesheet fades is inside the card it keys on.
    expect(cardOf(container).querySelector(".card-actions")).toBeTruthy();
  });
});

// Revising or withdrawing any premise acts on the whole argument, so a joint
// argument offers those actions once, in its header — buttons on every premise
// row read as though one premise could be revised or withdrawn alone.
describe("ArgumentCard actions", () => {
  const joint = (over = {}) => [
    rel({
      from: "J7",
      to: "J10",
      type: "jointly_entails",
      argumentId: "a1",
      ...over,
    }),
    rel({
      from: "P6",
      to: "J10",
      type: "jointly_entails",
      argumentId: "a1",
      ...over,
    }),
  ];
  const named = (container, name) =>
    [...container.querySelectorAll("button")].filter(
      (b) => b.getAttribute("aria-label") === name,
    );

  it("gives a joint argument one Revise and one Withdraw, for the whole of it", () => {
    const onWithdrawRelRequest = vi.fn();
    const rels = joint();
    const { container, getByRole } = renderIn(<ArgumentCard rels={rels} />, {
      state: { elements: [], relations: rels },
      onReviseArgument: () => {},
      onWithdrawRelRequest,
    });
    expect(named(container, "Revise")).toHaveLength(1);
    expect(named(container, "Withdraw")).toHaveLength(1);
    expect(
      getByRole("group", { name: "Argument actions: J7, P6 to J10" }),
    ).toBeTruthy();

    fireEvent.click(named(container, "Withdraw")[0]);
    expect(onWithdrawRelRequest).toHaveBeenCalledWith(rels[0]);
    // Revise opens the whole argument on its card.
    fireEvent.click(named(container, "Revise")[0]);
    expect(getByRole("group", { name: "Revise argument" })).toBeTruthy();
  });

  it("offers no Revise where the argument cannot be revised", () => {
    const { container } = renderIn(<ArgumentCard rels={joint()} />);
    expect(named(container, "Revise")).toHaveLength(0);
    expect(named(container, "Withdraw")).toHaveLength(1);
  });

  it("offers one Reinstate for a withdrawn joint argument", () => {
    const { container } = renderIn(
      <ArgumentCard rels={joint({ status: "withdrawn" })} />,
    );
    expect(named(container, "Reinstate")).toHaveLength(1);
    expect(named(container, "Withdraw")).toHaveLength(0);
  });

  // The keyboard's mark on a card is a ring on its one select button
  // (index.css, `[data-card-select]`): two would mark the card twice.
  it("gives every card one select button, in its own colour", () => {
    for (const ui of [
      <ElementCard key="e" e={el()} dim={false} />,
      <RelationCard key="r" r={rel()} dim={false} />,
      <ArgumentCard key="a" rels={joint()} />,
    ]) {
      const { container, unmount } = renderIn(ui);
      const selects = container.querySelectorAll("[data-card-select]");
      expect(selects).toHaveLength(1);
      expect(selects[0].style.getPropertyValue("--select-ring")).not.toBe("");
      unmount();
    }
  });

  it("names a joint argument in one row, its premises together", () => {
    // Stored P6 first, to show the row sorts them.
    const { container } = renderIn(<ArgumentCard rels={joint().reverse()} />);
    const selects = [...container.querySelectorAll("button")].filter((b) =>
      b.getAttribute("aria-label")?.startsWith("Select argument"),
    );
    expect(selects.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Select argument: J7, P6 jointly entail J10",
    ]);
    const row = selects[0].parentElement;
    expect(row.textContent).toBe("J7∧P6jointly entailJ10");
  });

  it("says a joint preclusion in the plural too", () => {
    const { container } = renderIn(
      <ArgumentCard
        rels={joint({ type: "jointly_precludes", status: "active" })}
      />,
      {
        state: {
          ...CTX.state,
          elements: [el({ id: "J10", text: "The conclusion." })],
        },
      },
    );
    const pill = container.querySelector("[data-card-select]");
    expect(pill.textContent).toBe("jointly preclude");
    expect(container.textContent).toContain("Therefore not: The conclusion.");
  });

  it("sets each sentence beside its id, the conclusion after Therefore", () => {
    const { container } = renderIn(<ArgumentCard rels={joint()} />, {
      state: {
        ...CTX.state,
        elements: [
          el({ id: "J7", text: "Premise one." }),
          el({ id: "P6", type: "principle", text: "Premise two." }),
          el({ id: "J10", text: "The conclusion." }),
        ],
      },
    });
    const sentences =
      container.querySelector("[data-card-row]").nextElementSibling;
    const cells = [...sentences.children].map((c) => c.textContent);
    expect(cells).toEqual([
      "J7",
      "Premise one.",
      "P6",
      "Premise two.",
      "J10",
      "Therefore: The conclusion.",
    ]);
  });

  it("names its origin, step and status among the details, as a relation does", () => {
    const { container } = renderIn(
      <ArgumentCard rels={joint({ status: "withdrawn" })} />,
    );
    expect(captions(container)).toEqual(["Origin", "Added", "Status"]);
    expect(stat(container, "Status")).toBe("Withdrawn");
    // Not a chip in the header row as well.
    expect(container.querySelector("[data-card-row]").textContent).not.toMatch(
      /withdrawn/i,
    );
  });

  it("folds its details with an element card's, except while selected", () => {
    setCardDetails(false);
    try {
      const rels = joint();
      const shown = (ui, ctx) =>
        renderIn(ui, ctx).container.querySelector("[data-card-details]").style
          .display;
      expect(shown(<ArgumentCard rels={rels} />)).toBe("none");
      expect(shown(<RelationCard r={rel()} />)).toBe("none");
      expect(
        shown(<ArgumentCard rels={rels} />, { selectedRel: rels[0] }),
      ).toBe("block");
    } finally {
      setCardDetails(true);
    }
  });

  it("gives a one-premise argument its actions without a header", () => {
    const { container } = renderIn(
      <ArgumentCard rels={[rel({ type: "entails", argumentId: "a2" })]} />,
      { onReviseArgument: () => {} },
    );
    expect(named(container, "Revise")).toHaveLength(1);
    expect(container.textContent).not.toContain("premises");
  });
});

describe("ElementCard confidence, set on the card", () => {
  const value = (container) =>
    container.querySelector('[data-stat="Confidence"]').lastElementChild;

  it("opens the three presets on a click, and sets the one picked", () => {
    const onSetConfidence = vi.fn();
    const { container, getByRole } = renderIn(
      <ElementCard e={el()} dim={false} />,
      { onSetConfidence },
    );
    fireEvent.click(
      getByRole("button", { name: "Confidence of J1: Moderate. Change" }),
    );
    // Arrives on the preset in force.
    expect(document.activeElement).toBe(
      getByRole("button", { name: "Moderate confidence" }),
    );
    fireEvent.click(getByRole("button", { name: "High confidence" }));
    expect(onSetConfidence).toHaveBeenCalledWith("J1", 1.0);
    // Closed again on the value.
    expect(value(container).textContent).toBe("Moderate");
  });

  it("closes unchanged on Escape, without letting go of the selection", () => {
    const onSetConfidence = vi.fn();
    const onDocKey = vi.fn();
    document.addEventListener("keydown", onDocKey);
    const { getByRole, queryByRole } = renderIn(
      <ElementCard e={el()} dim={false} />,
      { onSetConfidence },
    );
    fireEvent.click(getByRole("button", { name: /Confidence of J1/ }));
    fireEvent.keyDown(getByRole("button", { name: "Low confidence" }), {
      key: "Escape",
    });
    document.removeEventListener("keydown", onDocKey);
    expect(queryByRole("button", { name: "Low confidence" })).toBeNull();
    expect(onSetConfidence).not.toHaveBeenCalled();
    expect(onDocKey).not.toHaveBeenCalled();
  });

  it("is a value only where no handler is given", () => {
    const { container, queryByRole } = renderIn(
      <ElementCard e={el()} dim={false} />,
    );
    expect(queryByRole("button", { name: /Confidence of/ })).toBeNull();
    expect(value(container).textContent).toBe("Moderate");
  });
});

describe("explanations, reworded on the card", () => {
  const STATE_WITH = {
    elements: [
      el(),
      el({ id: "P1", type: "principle", text: "A principle." }),
      el({ id: "P2", type: "principle", text: "Another." }),
    ],
    relations: [],
    round: 4,
  };

  it("rewords a relation's explanation in its editor, and can take it away", () => {
    const onReviseRelation = vi.fn(() => ({}));
    const r = rel();
    const { getByText, getByRole } = renderIn(
      <RelationCard r={r} dim={false} />,
      { state: { ...STATE_WITH, relations: [r] }, onReviseRelation },
    );
    fireEvent.click(getByText("Because."));
    const field = getByRole("textbox", { name: "Explanation" });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "Because of X." } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onReviseRelation).toHaveBeenLastCalledWith(r, {
      type: "supports",
      explanation: "Because of X.",
    });
    fireEvent.click(getByText("Because."));
    const again = getByRole("textbox", { name: "Explanation" });
    fireEvent.change(again, { target: { value: "" } });
    fireEvent.keyDown(again, { key: "Enter" });
    // An explanation may be removed, where a statement may not be emptied.
    expect(onReviseRelation).toHaveBeenLastCalledWith(r, {
      type: "supports",
      explanation: "",
    });
  });

  it("offers to add one to an argument that has none, in its editor", () => {
    const onReviseArgument = vi.fn();
    const rels = ["P1", "P2"].map((from) =>
      rel({
        from,
        to: "J1",
        type: "jointly_entails",
        argumentId: "A1",
        explanation: "",
      }),
    );
    const { getByText, getByRole } = renderIn(
      <ArgumentCard rels={rels} dim={false} />,
      { state: { ...STATE_WITH, relations: rels }, onReviseArgument },
    );
    // Marked empty, which is what keeps it out of sight until the card is
    // hovered or selected (index.css).
    expect(
      getByText("Add an explanation").closest(".card-statement").dataset.empty,
    ).toBe("true");
    fireEvent.click(getByText("Add an explanation"));
    const field = getByRole("textbox", { name: "Explanation" });
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe("");
    fireEvent.change(field, { target: { value: "Together they do." } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onReviseArgument).toHaveBeenCalledWith(
      rels[0],
      expect.objectContaining({ explanation: "Together they do." }),
    );
  });

  it("offers nothing to add where no handler is given", () => {
    const rels = [
      rel({ to: "J1", type: "entails", argumentId: "A1", explanation: "" }),
    ];
    const { queryByText } = renderIn(<ArgumentCard rels={rels} dim={false} />, {
      state: STATE_WITH,
    });
    expect(queryByText("Add an explanation")).toBeNull();
  });
});

// An argument is revised on its card, never in a dialog: the pencil, Enter or
// F2 on the card, or a click into one of its lines opens the card's editor
// (`ArgumentEditor`) there, and the focus comes back to the card when it
// closes.
describe("ArgumentCard, revised in place", () => {
  const STATE = {
    elements: [
      el({ id: "J7", text: "Parents owe their own children more." }),
      el({
        id: "P6",
        type: "principle",
        text: "Strength of an obligation is not its existence.",
      }),
      el({ id: "J10", text: "Distance does not discount obligations." }),
    ],
    round: 4,
  };
  const RELS = ["J7", "P6"].map((from) =>
    rel({
      from,
      to: "J10",
      type: "jointly_entails",
      argumentId: "a1",
      explanation: "Together.",
    }),
  );

  /** The card in a list, as the panel holds it, so the focus can come back. */
  function InList(props) {
    const listRef = useRef(null);
    const focus = useCardFocus(listRef, null);
    return (
      <div ref={listRef} onKeyDown={focus.onKeyDown} onFocus={focus.onFocus}>
        <CardFocusCtx.Provider value={focus.context}>
          <ArgumentCard rels={RELS} {...props} />
        </CardFocusCtx.Provider>
      </div>
    );
  }
  const show = (ctx = {}) => {
    const onReviseArgument = vi.fn(() => ({ argumentId: "a1" }));
    const utils = renderIn(<InList />, {
      state: { ...STATE, relations: RELS },
      onReviseArgument,
      ...ctx,
    });
    const card = utils.container.querySelector('[data-card-key="arg:a1"]');
    return { ...utils, card, onReviseArgument };
  };
  const editor = (utils) =>
    utils.queryByRole("group", { name: "Revise argument" });

  it("opens on Enter, in the first premise, and on F2", () => {
    const utils = show();
    act(() => utils.card.focus());
    fireEvent.keyDown(utils.card, { key: "Enter" });
    expect(editor(utils)).toBeTruthy();
    expect(document.activeElement).toBe(
      utils.getByRole("textbox", { name: "Premise 1" }),
    );
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    act(() => utils.card.focus());
    fireEvent.keyDown(utils.card, { key: "F2" });
    expect(editor(utils)).toBeTruthy();
  });

  it("opens at the line clicked", () => {
    const utils = show();
    fireEvent.click(utils.getByText("Distance does not discount obligations."));
    expect(document.activeElement).toBe(
      utils.getByRole("textbox", { name: "Conclusion" }),
    );
  });

  it("opens at the explanation clicked", () => {
    const utils = show();
    fireEvent.click(utils.getByText("Together."));
    expect(document.activeElement).toBe(
      utils.getByRole("textbox", { name: "Explanation" }),
    );
  });

  it("stands the actions aside and the row still while it is open", () => {
    const utils = show();
    fireEvent.click(utils.getByRole("button", { name: "Revise" }));
    expect(utils.card.dataset.editing).toBe("");
    expect(utils.card.querySelector("[data-card-row]")).toBeNull();
    expect(utils.card.querySelector("[data-card-select]")).toBeNull();
    // The sentences give way to the editor's lines.
    expect(utils.card.querySelector("[data-wording]")).toBeNull();
  });

  it("saves every change as one revision, and gives the card the focus back", () => {
    const utils = show();
    act(() => utils.card.focus());
    fireEvent.keyDown(utils.card, { key: "Enter" });
    fireEvent.click(utils.getByRole("button", { name: "Remove premise 2" }));
    fireEvent.change(utils.getByRole("textbox", { name: "Explanation" }), {
      target: { value: "Alone." },
    });
    fireEvent.keyDown(utils.getByRole("textbox", { name: "Explanation" }), {
      key: "Enter",
    });
    expect(utils.onReviseArgument).toHaveBeenCalledTimes(1);
    expect(utils.onReviseArgument).toHaveBeenCalledWith(
      RELS[0],
      expect.objectContaining({
        premises: [{ id: "J7", text: "Parents owe their own children more." }],
        explanation: "Alone.",
      }),
    );
    expect(editor(utils)).toBeNull();
    expect(document.activeElement).toBe(utils.card);
  });

  it("drops the changes on Escape, and gives the card the focus back", () => {
    const utils = show();
    act(() => utils.card.focus());
    fireEvent.keyDown(utils.card, { key: "Enter" });
    fireEvent.change(utils.getByRole("textbox", { name: "Premise 1" }), {
      target: { value: "Reworded." },
    });
    fireEvent.keyDown(utils.getByRole("textbox", { name: "Premise 1" }), {
      key: "Escape",
    });
    expect(utils.onReviseArgument).not.toHaveBeenCalled();
    expect(editor(utils)).toBeNull();
    expect(document.activeElement).toBe(utils.card);
  });

  it("opens nothing where the argument cannot be revised", () => {
    const utils = show({ onReviseArgument: null });
    act(() => utils.card.focus());
    fireEvent.keyDown(utils.card, { key: "Enter" });
    fireEvent.click(utils.getByText("Together."));
    expect(editor(utils)).toBeNull();
    expect(utils.card.querySelector("[data-editable]")).toBeNull();
  });
});

// The panel rebuilds under an open editor — selecting moves an argument's
// card between the highlighted part and the rest — and the editor, held by
// the panel rather than the card, comes through it (cardEditing.js).
describe("ArgumentCard editor, through a rebuild", () => {
  const STATE = {
    elements: [
      el({ id: "J7", text: "Parents owe their own children more." }),
      el({ id: "P6", type: "principle", text: "Strength is not existence." }),
      el({ id: "J10", text: "Distance does not discount obligations." }),
    ],
    round: 4,
  };
  const RELS = ["J7", "P6"].map((from) =>
    rel({ from, to: "J10", type: "jointly_entails", argumentId: "a1" }),
  );
  const ctx = {
    state: { ...STATE, relations: RELS },
    onReviseArgument: vi.fn(),
  };

  it("keeps the editor, its changes and its focus when the card is replaced", () => {
    // A card under another parent is a new card, as a selection makes one.
    const Panel = ({ moved }) =>
      moved ? (
        <section>
          <ArgumentCard rels={RELS} />
        </section>
      ) : (
        <div>
          <ArgumentCard rels={RELS} />
        </div>
      );
    const { getByRole, rerender, container } = renderIn(<Panel />, ctx);
    fireEvent.click(getByRole("button", { name: "Revise" }));
    fireEvent.change(getByRole("textbox", { name: "Premise 1" }), {
      target: { value: "Reworded." },
    });
    rerender(
      <WithCtx ctx={ctx}>
        <Panel moved />
      </WithCtx>,
    );
    expect(
      container.querySelector(
        "section [role=group][aria-label='Revise argument']",
      ),
    ).toBeTruthy();
    expect(getByRole("textbox", { name: "Premise 1" }).value).toBe("Reworded.");
    expect(document.activeElement).toBe(
      getByRole("textbox", { name: "Premise 1" }),
    );
  });

  it("stays on the copy it was opened on, while there are two", () => {
    const { getAllByRole, queryAllByRole, rerender, container } = renderIn(
      <>
        <ArgumentCard rels={RELS} added />
        <ArgumentCard rels={RELS} />
      </>,
      { ...ctx, addedCardKey: "arg:a1" },
    );
    const [, listCopy] = container.querySelectorAll("[data-card-key='arg:a1']");
    fireEvent.click(getAllByRole("button", { name: "Revise" })[1]);
    expect(queryAllByRole("group", { name: "Revise argument" })).toHaveLength(
      1,
    );
    expect(
      listCopy.querySelector("[aria-label='Revise argument']"),
    ).toBeTruthy();
    // The "Just added" copy gone, as selecting takes it away: still one.
    rerender(
      <WithCtx ctx={ctx}>
        <ArgumentCard rels={RELS} />
      </WithCtx>,
    );
    expect(queryAllByRole("group", { name: "Revise argument" })).toHaveLength(
      1,
    );
  });

  it("moves to the remaining copy when the one it was on goes", () => {
    const { getAllByRole, queryAllByRole, rerender } = renderIn(
      <>
        <ArgumentCard rels={RELS} added />
        <ArgumentCard rels={RELS} />
      </>,
      { ...ctx, addedCardKey: "arg:a1" },
    );
    fireEvent.click(getAllByRole("button", { name: "Revise" })[0]);
    expect(queryAllByRole("group", { name: "Revise argument" })).toHaveLength(
      1,
    );
    rerender(
      <WithCtx ctx={ctx}>
        <ArgumentCard rels={RELS} />
      </WithCtx>,
    );
    expect(queryAllByRole("group", { name: "Revise argument" })).toHaveLength(
      1,
    );
  });

  it("closes when its argument is no longer there", () => {
    const { getByRole, queryByRole, rerender } = renderIn(
      <ArgumentCard rels={RELS} />,
      ctx,
    );
    fireEvent.click(getByRole("button", { name: "Revise" }));
    // An undo took the argument away; its card, drawn from a stale list,
    // would otherwise open on it again.
    rerender(
      <WithCtx ctx={{ ...ctx, state: { ...STATE, relations: [] } }}>
        <ArgumentCard rels={RELS} />
      </WithCtx>,
    );
    expect(queryByRole("group", { name: "Revise argument" })).toBeNull();
  });
});

// A relation is revised on its card as an argument is: no dialog, the editor
// held by the panel through a rebuild, the focus back on the card after.
describe("RelationCard, revised in place", () => {
  const STATE = {
    elements: [el(), el({ id: "P1", type: "principle", text: "A principle." })],
    round: 4,
  };
  const R = rel();

  function InList(props) {
    const listRef = useRef(null);
    const focus = useCardFocus(listRef, null);
    return (
      <div ref={listRef} onKeyDown={focus.onKeyDown} onFocus={focus.onFocus}>
        <CardFocusCtx.Provider value={focus.context}>
          <RelationCard r={R} dim={false} {...props} />
        </CardFocusCtx.Provider>
      </div>
    );
  }
  const show = (ctx = {}) => {
    const onReviseRelation = vi.fn(() => ({}));
    const utils = renderIn(<InList />, {
      state: { ...STATE, relations: [R] },
      onReviseRelation,
      ...ctx,
    });
    const card = utils.container.querySelector("[data-card-key^='rel:']");
    return { ...utils, card, onReviseRelation };
  };
  const editor = (utils) =>
    utils.queryByRole("group", { name: "Revise relation" });

  it("opens on Enter at the explanation, and gives the card the focus back on Escape", () => {
    const utils = show();
    act(() => utils.card.focus());
    fireEvent.keyDown(utils.card, { key: "Enter" });
    const field = utils.getByRole("textbox", { name: "Explanation" });
    expect(document.activeElement).toBe(field);
    fireEvent.keyDown(field, { key: "Escape" });
    expect(editor(utils)).toBeNull();
    expect(utils.onReviseRelation).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(utils.card);
  });

  it("opens from the pencil, the row still and the actions aside", () => {
    const utils = show();
    fireEvent.click(utils.getByRole("button", { name: "Revise" }));
    expect(editor(utils)).toBeTruthy();
    expect(utils.card.dataset.editing).toBe("");
    expect(utils.card.querySelector("[data-card-row]")).toBeNull();
    expect(utils.card.querySelector("[data-card-select]")).toBeNull();
  });

  it("saves the type and explanation as one revision", () => {
    const utils = show();
    fireEvent.click(utils.getByRole("button", { name: "Revise" }));
    fireEvent.click(utils.getByRole("combobox", { name: "Relation type" }));
    fireEvent.click(
      utils
        .getAllByRole("option")
        .find((o) => o.getAttribute("data-value") === "conflicts"),
    );
    const field = utils.getByRole("textbox", { name: "Explanation" });
    fireEvent.change(field, { target: { value: "They clash." } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(utils.onReviseRelation).toHaveBeenCalledTimes(1);
    expect(utils.onReviseRelation).toHaveBeenCalledWith(R, {
      type: "conflicts",
      explanation: "They clash.",
    });
    expect(editor(utils)).toBeNull();
  });

  it("is read only where the relation cannot be revised", () => {
    const utils = show({ onReviseRelation: null });
    act(() => utils.card.focus());
    fireEvent.keyDown(utils.card, { key: "Enter" });
    fireEvent.click(utils.getByText("Because."));
    expect(editor(utils)).toBeNull();
    expect(utils.queryByRole("button", { name: "Revise" })).toBeNull();
  });

  it("keeps the editor and its changes when the card is replaced", () => {
    const ctx = {
      state: { ...STATE, relations: [R] },
      onReviseRelation: vi.fn(),
    };
    const Panel = ({ moved }) =>
      moved ? (
        <section>
          <RelationCard r={R} />
        </section>
      ) : (
        <div>
          <RelationCard r={R} />
        </div>
      );
    const { getByRole, rerender } = renderIn(<Panel />, ctx);
    fireEvent.click(getByRole("button", { name: "Revise" }));
    fireEvent.change(getByRole("textbox", { name: "Explanation" }), {
      target: { value: "Kept." },
    });
    rerender(
      <WithCtx ctx={ctx}>
        <Panel moved />
      </WithCtx>,
    );
    expect(getByRole("textbox", { name: "Explanation" }).value).toBe("Kept.");
  });

  it('stays on the copy it was opened on, while "Just added" shows it too', () => {
    const ctx = {
      state: { ...STATE, relations: [R] },
      onReviseRelation: vi.fn(),
      addedCardKey: "rel:J1>P1:supports:2",
    };
    const { getAllByRole, queryAllByRole, container } = renderIn(
      <>
        <RelationCard r={R} added />
        <RelationCard r={R} />
      </>,
      ctx,
    );
    fireEvent.click(getAllByRole("button", { name: "Revise" })[1]);
    expect(queryAllByRole("group", { name: "Revise relation" })).toHaveLength(
      1,
    );
    const [, listCopy] = container.querySelectorAll("[data-card-key^='rel:']");
    expect(
      listCopy.querySelector("[aria-label='Revise relation']"),
    ).toBeTruthy();
  });
});

// Delete or Backspace on a card is its Withdraw or Reinstate button.
describe("Delete on a card", () => {
  const press = (container, key = "Delete") => {
    const card = container.querySelector("[data-card-key]");
    fireEvent.keyDown(card, { key });
  };

  it("asks to withdraw an element, as its button does, and reinstates a withdrawn or rejected one", () => {
    const onWithdrawRequest = vi.fn();
    const onReinstate = vi.fn();
    const ctx = { onWithdrawRequest, onReinstate };
    const active = renderIn(<ElementCard e={el()} dim={false} />, ctx);
    press(active.container);
    expect(onWithdrawRequest).toHaveBeenCalledWith("J1");
    active.unmount();
    for (const status of ["withdrawn", "rejected"]) {
      const { container, unmount } = renderIn(
        <ElementCard e={el({ status })} dim={false} />,
        ctx,
      );
      press(container, "Backspace");
      unmount();
    }
    expect(onReinstate).toHaveBeenCalledTimes(2);
    expect(onWithdrawRequest).toHaveBeenCalledTimes(1);
  });

  it("withdraws or reinstates a relation", () => {
    const onWithdrawRelRequest = vi.fn();
    const onReinstateRel = vi.fn();
    const ctx = { onWithdrawRelRequest, onReinstateRel };
    const r = rel();
    const one = renderIn(<RelationCard r={r} dim={false} />, ctx);
    press(one.container);
    expect(onWithdrawRelRequest).toHaveBeenCalledWith(r);
    one.unmount();
    const w = rel({ status: "withdrawn" });
    const two = renderIn(<RelationCard r={w} dim={false} />, ctx);
    press(two.container);
    expect(onReinstateRel).toHaveBeenCalledWith(w);
  });

  it("withdraws or reinstates the whole argument", () => {
    const onWithdrawRelRequest = vi.fn();
    const onReinstateRel = vi.fn();
    const ctx = { onWithdrawRelRequest, onReinstateRel };
    const joint = (status) =>
      ["J7", "P6"].map((from) =>
        rel({
          from,
          to: "J10",
          type: "jointly_entails",
          argumentId: "a1",
          status,
        }),
      );
    const rels = joint("active");
    const one = renderIn(<ArgumentCard rels={rels} />, ctx);
    press(one.container);
    expect(onWithdrawRelRequest).toHaveBeenCalledWith(rels[0]);
    one.unmount();
    const gone = joint("withdrawn");
    const two = renderIn(<ArgumentCard rels={gone} />, ctx);
    press(two.container);
    expect(onReinstateRel).toHaveBeenCalledWith(gone[0]);
  });
});

// A sentence's id on an argument's or relation's card goes to that element's
// card, and each line carries the element's own Withdraw or Reinstate.
describe("an argument card's lines", () => {
  const ELEMENTS = [
    el({ id: "J7", text: "Parents owe their own children more." }),
    el({
      id: "P6",
      type: "principle",
      text: "Strength is not existence.",
      status: "withdrawn",
    }),
    el({ id: "J10", text: "Distance does not discount obligations." }),
  ];
  const RELS = ["J7", "P6"].map((from) =>
    rel({ from, to: "J10", type: "jointly_entails", argumentId: "a1" }),
  );

  /** The argument card above the element cards, in one list. */
  function Panel() {
    const listRef = useRef(null);
    const focus = useCardFocus(listRef, null);
    return (
      <div ref={listRef} onKeyDown={focus.onKeyDown} onFocus={focus.onFocus}>
        <CardFocusCtx.Provider value={focus.context}>
          <ArgumentCard rels={RELS} />
          {ELEMENTS.map((e) => (
            <ElementCard key={e.id} e={e} dim={false} />
          ))}
        </CardFocusCtx.Provider>
      </div>
    );
  }
  const show = (ctx = {}) =>
    renderIn(<Panel />, {
      state: { elements: ELEMENTS, relations: RELS, round: 4 },
      ...ctx,
    });

  it("goes from a premise's id to the premise's own card", () => {
    const { getByRole, container } = show();
    fireEvent.click(getByRole("button", { name: "Go to J7" }));
    expect(document.activeElement).toBe(
      container.querySelector('[data-card-key="el:J7"]'),
    );
  });

  it("selects an element whose card is not in the list, to bring it there", () => {
    const onSelect = vi.fn();
    const { getByRole } = renderIn(<ArgumentCard rels={RELS} />, {
      state: { elements: ELEMENTS, relations: RELS, round: 4 },
      onSelect,
    });
    fireEvent.click(getByRole("button", { name: "Go to J10" }));
    expect(onSelect.mock.calls[0][0]()).toBe("J10");
  });

  it("moves one element between its states from its line, not the argument", () => {
    const onWithdrawRequest = vi.fn();
    const onRejectRequest = vi.fn();
    const onReinstate = vi.fn();
    const onWithdrawRelRequest = vi.fn();
    const { getByRole, queryByRole } = show({
      onWithdrawRequest,
      onRejectRequest,
      onReinstate,
      onWithdrawRelRequest,
    });
    fireEvent.click(getByRole("button", { name: "Withhold J7" }));
    expect(onWithdrawRequest).toHaveBeenCalledWith("J7");
    fireEvent.click(getByRole("button", { name: "Reject J7" }));
    expect(onRejectRequest).toHaveBeenCalledWith("J7");
    expect(queryByRole("button", { name: "Accept J7" })).toBeNull();
    // P6 is withheld: its line offers the other two.
    expect(queryByRole("button", { name: "Withhold P6" })).toBeNull();
    fireEvent.click(getByRole("button", { name: "Accept P6" }));
    expect(onReinstate).toHaveBeenCalledWith("P6");
    expect(getByRole("button", { name: "Reject P6" })).toBeTruthy();
    expect(onWithdrawRelRequest).not.toHaveBeenCalled();
  });

  it("takes R on an id for that element", () => {
    const onRejectRequest = vi.fn();
    const onWithdrawRelRequest = vi.fn();
    const { getByRole } = show({ onRejectRequest, onWithdrawRelRequest });
    fireEvent.keyDown(getByRole("button", { name: "Go to J7" }), { key: "r" });
    expect(onRejectRequest).toHaveBeenCalledWith("J7");
    expect(onWithdrawRelRequest).not.toHaveBeenCalled();
  });

  it("takes Delete on an id for that element, and not for the argument", () => {
    const onWithdrawRequest = vi.fn();
    const onReinstate = vi.fn();
    const onWithdrawRelRequest = vi.fn();
    const { getByRole } = show({
      onWithdrawRequest,
      onReinstate,
      onWithdrawRelRequest,
    });
    fireEvent.keyDown(getByRole("button", { name: "Go to J7" }), {
      key: "Delete",
    });
    fireEvent.keyDown(getByRole("button", { name: "Go to P6" }), {
      key: "Backspace",
    });
    expect(onWithdrawRequest).toHaveBeenCalledWith("J7");
    expect(onReinstate).toHaveBeenCalledWith("P6");
    expect(onWithdrawRelRequest).not.toHaveBeenCalled();
  });

  it("gives a relation card the same lines", () => {
    const onWithdrawRequest = vi.fn();
    const r = rel({ from: "J7", to: "J10" });
    const { getByRole } = renderIn(<RelationCard r={r} dim={false} />, {
      state: { elements: ELEMENTS, relations: [r], round: 4 },
      onWithdrawRequest,
    });
    expect(getByRole("button", { name: "Go to J10" })).toBeTruthy();
    fireEvent.click(getByRole("button", { name: "Withhold J10" }));
    expect(onWithdrawRequest).toHaveBeenCalledWith("J10");
  });
});
