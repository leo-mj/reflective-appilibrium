// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { useRef, useState } from "react";
import {
  CardFocusCtx,
  applyRovingFocus,
  cardClick,
  cardKeyDown,
  useCardFocus,
  useCardFocusList,
} from "./cardFocus.js";

afterEach(cleanup);

// Wrapped: the list hears the focus land, and updates.
const focusOn = (el) => act(() => el.focus());

/** A card as the panel's are: keyed, a select button, an action. */
function Card({ id, selected, onSelect, onEdit, onRemove }) {
  const list = useCardFocusList();
  const key = `el:${id}`;
  return (
    <div
      data-card-key={key}
      data-selected={selected || undefined}
      onKeyDown={(ev) =>
        cardKeyDown(ev, { cardKey: key, list, onSelect, onEdit, onRemove })
      }
      onClick={(ev) => cardClick(ev, { cardKey: key, list })}
    >
      <button data-card-select onClick={onSelect}>
        Select {id}
      </button>
      {id}
      <button>Revise {id}</button>
    </div>
  );
}

/** The list; selecting a card moves it to the top under a new parent, so the
 * card that had the focus is unmounted, as the panel's highlighted view does. */
function List({ ids = ["J1", "J2", "J3"], onEdit = () => {} }) {
  const listRef = useRef(null);
  const [selected, setSelected] = useState(null);
  const focus = useCardFocus(listRef, selected && `el:${selected}`);
  const card = (id) => (
    <Card
      key={id}
      id={id}
      selected={selected === id}
      onSelect={() => setSelected((s) => (s === id ? null : id))}
      onEdit={() => onEdit(id)}
    />
  );
  return (
    <div ref={listRef} onKeyDown={focus.onKeyDown} onFocus={focus.onFocus}>
      <CardFocusCtx.Provider value={focus.context}>
        {selected ? (
          <section>
            {card(selected)}
            {ids.filter((id) => id !== selected).map(card)}
          </section>
        ) : (
          <div>{ids.map(card)}</div>
        )}
      </CardFocusCtx.Provider>
    </div>
  );
}

const cardOf = (c, id) => c.querySelector(`[data-card-key="el:${id}"]`);
const tabbable = (c) =>
  [...c.querySelectorAll("[data-card-key], button")]
    .filter((el) => el.tabIndex >= 0)
    .map((el) => el.dataset.cardKey ?? el.textContent);

describe("the text panel's cards as one list", () => {
  it("is one Tab stop, with only that card's controls in the Tab order", () => {
    const { container } = render(<List />);
    expect(tabbable(container)).toEqual(["el:J1", "Select J1", "Revise J1"]);
  });

  it("moves the stop to the card the focus goes to, and gives back its controls", () => {
    const { container } = render(<List />);
    focusOn(cardOf(container, "J2"));
    expect(tabbable(container)).toEqual(["el:J2", "Select J2", "Revise J2"]);
    // A control's own tabindex is put back as it was, not invented.
    expect(
      cardOf(container, "J2").querySelector("button").hasAttribute("tabindex"),
    ).toBe(false);
  });

  it("goes from card to card with the arrows, Home and End", () => {
    const { container } = render(<List />);
    focusOn(cardOf(container, "J1"));
    fireEvent.keyDown(document.activeElement, { key: "ArrowDown" });
    expect(document.activeElement).toBe(cardOf(container, "J2"));
    fireEvent.keyDown(document.activeElement, { key: "End" });
    expect(document.activeElement).toBe(cardOf(container, "J3"));
    fireEvent.keyDown(document.activeElement, { key: "ArrowDown" });
    expect(document.activeElement).toBe(cardOf(container, "J3"));
    fireEvent.keyDown(document.activeElement, { key: "Home" });
    expect(document.activeElement).toBe(cardOf(container, "J1"));
    fireEvent.keyDown(document.activeElement, { key: "ArrowUp" });
    expect(document.activeElement).toBe(cardOf(container, "J1"));
  });

  it("takes ← and → as ↑ and ↓", () => {
    const { container } = render(<List />);
    focusOn(cardOf(container, "J1"));
    fireEvent.keyDown(document.activeElement, { key: "ArrowRight" });
    fireEvent.keyDown(document.activeElement, { key: "ArrowRight" });
    expect(document.activeElement).toBe(cardOf(container, "J3"));
    fireEvent.keyDown(document.activeElement, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(cardOf(container, "J2"));
  });

  it("leaves the arrows alone inside a card's controls", () => {
    const { container } = render(<List />);
    const select = cardOf(container, "J1").querySelector("button");
    focusOn(select);
    fireEvent.keyDown(select, { key: "ArrowDown" });
    expect(document.activeElement).toBe(select);
  });

  it("selects on Space and keeps the focus on the card through the rebuild", () => {
    const { container } = render(<List />);
    focusOn(cardOf(container, "J3"));
    fireEvent.keyDown(document.activeElement, { key: " " });
    const card = cardOf(container, "J3");
    expect(card.hasAttribute("data-selected")).toBe(true);
    // Rebuilt: a new node, under the new parent, and the focus on it.
    expect(card.parentElement.tagName).toBe("SECTION");
    expect(document.activeElement).toBe(card);
    expect(tabbable(container)[0]).toBe("el:J3");
  });

  it("brings the focus back to the card after its select button is pressed", () => {
    const { container } = render(<List />);
    const select = cardOf(container, "J2").querySelector("button");
    focusOn(select);
    fireEvent.keyDown(select, { key: "Enter" });
    fireEvent.click(select);
    expect(document.activeElement).toBe(cardOf(container, "J2"));
  });

  it("hands the focus to the card a click on its badge selects, for Enter to reword", () => {
    const onEdit = vi.fn();
    const { container } = render(<List onEdit={onEdit} />);
    // A pointer press, the focus nowhere in the list: as a browser that does
    // not focus a clicked button leaves it.
    fireEvent.click(cardOf(container, "J2").querySelector("button"));
    const card = cardOf(container, "J2");
    expect(card.hasAttribute("data-selected")).toBe(true);
    expect(document.activeElement).toBe(card);
    fireEvent.keyDown(card, { key: "Enter" });
    expect(onEdit).toHaveBeenCalledWith("J2");
    // Still selected: Enter reworded rather than pressing the badge again.
    expect(cardOf(container, "J2").hasAttribute("data-selected")).toBe(true);
  });

  it("leaves the focus alone on a click elsewhere in a card", () => {
    const { container } = render(<List />);
    fireEvent.click(cardOf(container, "J2").querySelectorAll("button")[1]);
    expect(document.activeElement).toBe(document.body);
  });

  it("opens the card's text on Enter and F2, but not from a control in it", () => {
    const onEdit = vi.fn();
    const { container } = render(<List onEdit={onEdit} />);
    focusOn(cardOf(container, "J2"));
    fireEvent.keyDown(document.activeElement, { key: "Enter" });
    fireEvent.keyDown(document.activeElement, { key: "F2" });
    expect(onEdit.mock.calls).toEqual([["J2"], ["J2"]]);
    fireEvent.keyDown(cardOf(container, "J2").querySelectorAll("button")[1], {
      key: "Enter",
    });
    expect(onEdit).toHaveBeenCalledTimes(2);
  });
});

/** Sections as the panel's are: each keyed, folded ones holding no cards. */
function Sections({ folded: initially = {}, empty = false, onList }) {
  const listRef = useRef(null);
  const [folded, setFolded] = useState(initially);
  const focus = useCardFocus(listRef, null, (key) =>
    setFolded((f) => ({ ...f, [key]: false })),
  );
  onList?.(focus.context);
  const sections = {
    j: ["J1", "J2"],
    // A section with nothing in it, as a type with no elements is.
    ...(empty && { e: [] }),
    p: ["P1", "P2"],
    t: ["T1", "T2"],
  };
  return (
    <div ref={listRef} onKeyDown={focus.onKeyDown} onFocus={focus.onFocus}>
      <CardFocusCtx.Provider value={focus.context}>
        {Object.entries(sections).map(([key, ids]) => (
          <div
            key={key}
            data-card-section={key}
            data-folded={folded[key] || undefined}
          >
            {!folded[key] &&
              ids.map((id) => (
                <Card key={id} id={id} onSelect={() => {}} onEdit={() => {}} />
              ))}
          </div>
        ))}
      </CardFocusCtx.Provider>
    </div>
  );
}

describe("an arrow that reaches a folded section", () => {
  const down = () =>
    fireEvent.keyDown(document.activeElement, { key: "ArrowDown" });
  const up = () =>
    fireEvent.keyDown(document.activeElement, { key: "ArrowUp" });

  it("opens it going down, and goes to its first card", () => {
    const { container } = render(<Sections folded={{ p: true, t: true }} />);
    focusOn(cardOf(container, "J2"));
    down();
    expect(document.activeElement).toBe(cardOf(container, "P1"));
    // The one after stays folded until the arrows reach it.
    expect(cardOf(container, "T1")).toBeNull();
    down();
    down();
    expect(document.activeElement).toBe(cardOf(container, "T1"));
  });

  it("opens one between two open sections rather than skipping it", () => {
    const { container } = render(<Sections folded={{ p: true }} />);
    focusOn(cardOf(container, "J2"));
    down();
    expect(document.activeElement).toBe(cardOf(container, "P1"));
  });

  it("opens it going up, and goes to its last card", () => {
    const { container } = render(<Sections folded={{ p: true }} />);
    focusOn(cardOf(container, "T1"));
    up();
    expect(document.activeElement).toBe(cardOf(container, "P2"));
  });

  it("moves within a section as before", () => {
    const { container } = render(<Sections folded={{ p: true }} />);
    focusOn(cardOf(container, "J1"));
    down();
    expect(document.activeElement).toBe(cardOf(container, "J2"));
    expect(cardOf(container, "P1")).toBeNull();
  });
});

// The arrows alone took dozens of presses to get from the judgments to the
// arguments; Page Down and Page Up go a section at a time.
describe("Page Down and Page Up", () => {
  const page = (key) => fireEvent.keyDown(document.activeElement, { key });

  it("go to the next section's first card, and back to each one's start", () => {
    const { container } = render(<Sections />);
    focusOn(cardOf(container, "J2"));
    page("PageDown");
    expect(document.activeElement).toBe(cardOf(container, "P1"));
    page("PageDown");
    expect(document.activeElement).toBe(cardOf(container, "T1"));
    // Past the last section, the last card; then nowhere further.
    page("PageDown");
    expect(document.activeElement).toBe(cardOf(container, "T2"));
    page("PageDown");
    expect(document.activeElement).toBe(cardOf(container, "T2"));
    // Up: the start of this section first, then the one before.
    page("PageUp");
    expect(document.activeElement).toBe(cardOf(container, "T1"));
    page("PageUp");
    expect(document.activeElement).toBe(cardOf(container, "P1"));
    page("PageUp");
    expect(document.activeElement).toBe(cardOf(container, "J1"));
    page("PageUp");
    expect(document.activeElement).toBe(cardOf(container, "J1"));
  });

  it("open a folded section they reach, and go to its first card", () => {
    const { container } = render(<Sections folded={{ p: true, t: true }} />);
    focusOn(cardOf(container, "J1"));
    page("PageDown");
    expect(document.activeElement).toBe(cardOf(container, "P1"));
    expect(cardOf(container, "T1")).toBeNull();
  });

  it("open a folded section going up too, at its first card", () => {
    const { container } = render(<Sections folded={{ p: true }} />);
    focusOn(cardOf(container, "T1"));
    page("PageUp");
    expect(document.activeElement).toBe(cardOf(container, "P1"));
  });

  it("pass over a section with nothing in it", () => {
    const { container } = render(<Sections empty />);
    focusOn(cardOf(container, "J1"));
    page("PageDown");
    expect(document.activeElement).toBe(cardOf(container, "P1"));
    page("PageUp");
    page("PageUp");
    expect(document.activeElement).toBe(cardOf(container, "J1"));
  });

  it("bring the section's heading to the top, not just its card into view", () => {
    const scrolled = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (options) {
      scrolled.push([this.dataset.cardSection, options]);
    };
    try {
      const { container } = render(<Sections />);
      focusOn(cardOf(container, "J1"));
      page("PageDown");
      expect(scrolled).toEqual([["p", { block: "start" }]]);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it("stay off a key pressed in a control inside a card", () => {
    const { container, getByRole } = render(<Sections />);
    const button = getByRole("button", { name: "Revise J1" });
    focusOn(button);
    page("PageDown");
    expect(document.activeElement).toBe(button);
    expect(cardOf(container, "J1")).toBeTruthy();
  });
});

/**
 * A list whose cards Delete takes out — at once, as a relation is withdrawn
 * where withdrawn ones are hidden, or (`asking`) after a dialog confirms it,
 * as an element's withdrawal asks for a reason.
 */
function Removable({ asking = false, onRemove = () => {} }) {
  const listRef = useRef(null);
  const [ids, setIds] = useState(["J1", "J2", "J3"]);
  const [confirming, setConfirming] = useState(null);
  const focus = useCardFocus(listRef, null);
  const remove = (id) => setIds((all) => all.filter((x) => x !== id));
  return (
    <>
      <div ref={listRef} onKeyDown={focus.onKeyDown} onFocus={focus.onFocus}>
        <CardFocusCtx.Provider value={focus.context}>
          {ids.map((id) => (
            <Card
              key={id}
              id={id}
              onSelect={() => {}}
              onRemove={() => {
                onRemove(id);
                if (asking) setConfirming(id);
                else remove(id);
              }}
            />
          ))}
        </CardFocusCtx.Provider>
      </div>
      {confirming && (
        <div role="dialog">
          <button
            autoFocus
            onClick={() => {
              remove(confirming);
              setConfirming(null);
            }}
          >
            Withdraw
          </button>
        </div>
      )}
    </>
  );
}

// Delete or Backspace on a card does what its Withdraw or Reinstate button
// does; where that takes the card out of the list, the focus goes to the card
// next to it rather than to the page.
describe("Delete on a card", () => {
  it("withdraws or reinstates it, by Delete or a Mac's Backspace", () => {
    const onRemove = vi.fn();
    const { container } = render(<Removable onRemove={onRemove} />);
    focusOn(cardOf(container, "J1"));
    fireEvent.keyDown(document.activeElement, { key: "Delete" });
    expect(onRemove).toHaveBeenLastCalledWith("J1");
    focusOn(cardOf(container, "J2"));
    fireEvent.keyDown(document.activeElement, { key: "Backspace" });
    expect(onRemove).toHaveBeenLastCalledWith("J2");
  });

  it("leaves a key pressed in a control inside the card alone", () => {
    const onRemove = vi.fn();
    const { getByRole } = render(<Removable onRemove={onRemove} />);
    focusOn(getByRole("button", { name: "Revise J1" }));
    fireEvent.keyDown(document.activeElement, { key: "Delete" });
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("puts the focus on the next card when the card leaves the list", () => {
    const { container } = render(<Removable />);
    focusOn(cardOf(container, "J2"));
    fireEvent.keyDown(document.activeElement, { key: "Delete" });
    expect(cardOf(container, "J2")).toBeNull();
    expect(document.activeElement).toBe(cardOf(container, "J3"));
    // The last card has no next: the one before it.
    fireEvent.keyDown(document.activeElement, { key: "Delete" });
    expect(document.activeElement).toBe(cardOf(container, "J1"));
  });

  it("waits for a dialog that asks first, then does the same", () => {
    const { container, getByRole } = render(<Removable asking />);
    focusOn(cardOf(container, "J1"));
    fireEvent.keyDown(document.activeElement, { key: "Delete" });
    const confirm = getByRole("button", { name: "Withdraw" });
    focusOn(confirm);
    fireEvent.click(confirm);
    expect(cardOf(container, "J1")).toBeNull();
    expect(document.activeElement).toBe(cardOf(container, "J2"));
  });
});

/**
 * A group's card and a cluster's, as the panel draws them: selecting the
 * group leaves its members' cards in its place, its own gone; a member's
 * badge on the cluster's card selects the member, whose card goes to the
 * top, while the cluster's card stays where it was.
 */
function Filed() {
  const listRef = useRef(null);
  const [selected, setSelected] = useState(null);
  const focus = useCardFocus(listRef, null);
  const element = (id) => (
    <Card key={id} id={id} onSelect={() => setSelected(id)} />
  );
  return (
    <div ref={listRef} onKeyDown={focus.onKeyDown} onFocus={focus.onFocus}>
      <CardFocusCtx.Provider value={focus.context}>
        {selected === "G1" ? (
          ["J1", "J2"].map(element)
        ) : (
          <>
            {selected && element(selected)}
            {["J1", "J2", "J3"].filter((id) => id !== selected).map(element)}
            <div
              data-card-key="grp:G1"
              onKeyDown={(ev) =>
                cardKeyDown(ev, {
                  cardKey: "grp:G1",
                  list: focus.context,
                  onSelect: () => setSelected("G1"),
                })
              }
            >
              Group
            </div>
          </>
        )}
        <ClusterCard onPick={(id) => setSelected(id)} />
      </CardFocusCtx.Provider>
    </div>
  );
}

function ClusterCard({ onPick }) {
  const list = useCardFocusList();
  return (
    <div data-card-key="cluster:J3">
      <button
        onClick={() => {
          list.keep("el:J3", { move: true });
          onPick("J3");
        }}
      >
        Member J3
      </button>
    </div>
  );
}

describe("a card that selecting takes away", () => {
  it("hands the focus to the list's stop: a group's to its first member", () => {
    const { container } = render(<Filed />);
    const group = container.querySelector('[data-card-key="grp:G1"]');
    focusOn(group);
    fireEvent.keyDown(group, { key: " " });
    expect(container.querySelector('[data-card-key="grp:G1"]')).toBeNull();
    expect(document.activeElement).toBe(cardOf(container, "J1"));
  });
});

describe("keep with move", () => {
  it("takes the focus from a card that stays to the card selected", () => {
    const { container, getByRole } = render(<Filed />);
    const badge = getByRole("button", { name: "Member J3" });
    focusOn(badge);
    fireEvent.click(badge);
    // J3 now heads the list; the cluster's card, and the badge, are still there.
    expect(container.querySelector("[data-card-key]")).toBe(
      cardOf(container, "J3"),
    );
    expect(document.activeElement).toBe(cardOf(container, "J3"));
  });
});

// A premise's id on an argument's card goes to the premise's own card.
describe("goTo", () => {
  it("focuses the card of that key, in the middle of the panel", () => {
    let list;
    const scrolled = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (options) {
      scrolled.push([this.dataset.cardKey, options]);
    };
    try {
      const { container } = render(<Sections onList={(l) => (list = l)} />);
      let found;
      act(() => {
        found = list.goTo("el:P2");
      });
      expect(found).toBe(true);
      expect(document.activeElement).toBe(cardOf(container, "P2"));
      expect(scrolled).toEqual([["el:P2", { block: "center" }]]);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it("opens the section folded over it, and goes to it there", () => {
    let list;
    const { container } = render(
      <Sections folded={{ p: true }} onList={(l) => (list = l)} />,
    );
    act(() => {
      list.goTo("el:P2", { section: "p" });
    });
    expect(document.activeElement).toBe(cardOf(container, "P2"));
  });

  it("says so where the card is in neither", () => {
    let list;
    render(<Sections onList={(l) => (list = l)} />);
    let found;
    act(() => {
      found = list.goTo("el:X9", { section: "p" });
    });
    expect(found).toBe(false);
  });
});

describe("applyRovingFocus", () => {
  it("makes the first card the stop when none has the key, and copes with no list", () => {
    const { container } = render(
      <div>
        <div data-card-key="a" />
        <div data-card-key="b" />
      </div>,
    );
    expect(applyRovingFocus(container, "missing")).toBe("a");
    expect(applyRovingFocus(null, "a")).toBe(null);
  });

  it("keeps a control's own tabindex aside and puts it back", () => {
    const { container } = render(
      <div>
        <div data-card-key="a" />
        <div data-card-key="b">
          <span tabIndex={0}>x</span>
        </div>
      </div>,
    );
    const span = container.querySelector("span");
    applyRovingFocus(container, "a");
    expect(span.tabIndex).toBe(-1);
    applyRovingFocus(container, "a");
    applyRovingFocus(container, "b");
    expect(span.getAttribute("tabindex")).toBe("0");
  });
});
