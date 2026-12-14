// @vitest-environment jsdom
//
// ActionButtons is the only entry point to withdrawing and reinstating, so which
// buttons appear decides whether an item that was set aside can come back.
import { vi, describe, it, expect, afterEach } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";

import { Ctx } from "./TextTabContext.js";
import {
  ActionButtons,
  Badge,
  CardActions,
  StatusLabel,
  StatusField,
  StatField,
  DeltaBar,
  HistoryRoundBanner,
} from "./TextTabPrimitives.jsx";
import { tooltipText } from "../tooltipTestUtils.js";

afterEach(cleanup);

const labels = (c) =>
  [...c.querySelectorAll("button")].map((b) => b.textContent.trim());
/** The buttons' accessible names, for the icon form, which has no words. */
const names = (c) =>
  [...c.querySelectorAll("button")].map((b) => b.getAttribute("aria-label"));

describe("ActionButtons", () => {
  it("offers withdraw, not reinstate, for an item in play", () => {
    const { container } = render(
      <ActionButtons
        onRevise={() => {}}
        onWithdraw={() => {}}
        onReinstate={null}
      />,
    );
    expect(labels(container)).toEqual(["Revise", "Withdraw"]);
  });

  it("offers reinstate, not withdraw, for one that is out", () => {
    const { container } = render(
      <ActionButtons
        onRevise={() => {}}
        onWithdraw={null}
        onReinstate={() => {}}
      />,
    );
    expect(labels(container)).toEqual(["Revise", "Reinstate"]);
  });

  it("shows revise alone when neither is available", () => {
    const { container } = render(<ActionButtons onRevise={() => {}} />);
    expect(labels(container)).toEqual(["Revise"]);
  });

  it("calls the handler it was given", () => {
    const onReinstate = vi.fn();
    const { container } = render(
      <ActionButtons onRevise={() => {}} onReinstate={onReinstate} />,
    );
    fireEvent.click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent.trim() === "Reinstate",
      ),
    );
    expect(onReinstate).toHaveBeenCalledTimes(1);
  });

  // The text cards' form: icons in circles, in a column of their own. The
  // graph's pinned-node card keeps the words.
  describe("icons", () => {
    const render3 = () =>
      render(
        <ActionButtons
          icons
          onRevise={() => {}}
          onWithdraw={() => {}}
          onReinstate={() => {}}
        />,
      ).container;
    const buttons = (c) => [...c.querySelectorAll("button")];
    const byName = (c, name) =>
      buttons(c).find((b) => b.getAttribute("aria-label") === name);

    it("names every button, there being no words on it", () => {
      expect(names(render3())).toEqual(["Revise", "Withdraw", "Reinstate"]);
      buttons(render3()).forEach((b) => expect(b.textContent).toBe(""));
    });

    it("says the name on hover too", async () => {
      expect(await tooltipText(byName(render3(), "Withdraw"))).toBe("Withdraw");
    });

    it("never drops a button under the 24px target-size floor", () => {
      // jsdom has no layout, so the declaration is what there is to check —
      // which is also the thing a careless edit would remove.
      buttons(render3()).forEach((b) => {
        expect(parseInt(b.style.width, 10)).toBeGreaterThanOrEqual(24);
        expect(parseInt(b.style.height, 10)).toBeGreaterThanOrEqual(24);
        // `.tap-target-square` gives a thumb 36px each way.
        expect(b.className).toContain("tap-target-square");
      });
    });

    it("draws withdraw as quietly as revise, and not as destructive", () => {
      // The icons tell them apart. A louder Withdraw on every card drew the eye
      // to the one action that takes an element out; and a withdrawal is undone
      // by Reinstate, so it is no red fill either, red saying final.
      const c = render3();
      const withdraw = byName(c, "Withdraw");
      const revise = byName(c, "Revise");
      expect(withdraw.style.color).toBe(revise.style.color);
      expect(withdraw.style.border).toBe(revise.style.border);
      expect(withdraw.style.background).toBe("transparent");
    });
  });
});

// Over a card's top-right corner rather than in a column of their own: the
// statement keeps the card's width, and the actions cover the end of its first
// line only while shown.
describe("CardActions", () => {
  const wrapper = (props = {}) =>
    render(
      <CardActions {...props}>
        <ActionButtons icons onRevise={() => {}} />
      </CardActions>,
    ).container.firstElementChild;

  it("is what the card fades in, as a whole (index.css, .card-actions)", () => {
    // The soft edge behind the icons fades with them: left behind, it would
    // lie over the text of every card.
    const w = wrapper({ fade: true });
    expect(w.classList.contains("card-actions")).toBe(true);
    expect(w.style.background).toContain("linear-gradient");
  });

  it("stands over the card's top-right corner, taking no width", () => {
    const w = wrapper({ top: 2 });
    expect(w.style.position).toBe("absolute");
    expect(w.style.right).toBe("0px");
    expect(w.style.top).toBe("2px");
  });

  it("lays no ground behind the icons unless asked", () => {
    // A relation's first row is badges, often tinted by selection, which a
    // patch of the panel's ground would show up.
    expect(wrapper().style.background).toBe("");
  });
});

describe("Badge", () => {
  const renderBadge = (id, ctx = {}) =>
    render(
      <Ctx.Provider
        value={{
          badgeColor: () => "#888",
          badgeFill: () => "#444",
          badgeTextColor: () => "#ccc",
          selected: null,
          onSelect: () => {},
          ...ctx,
        }}
      >
        <Badge id={id} />
      </Ctx.Provider>,
    );

  it("is a button, not a span with a click handler", () => {
    // Selecting an element from the text is only possible here, so it has to be
    // reachable by keyboard and announce itself as something that can be
    // pressed.
    const { container } = renderBadge("J1");
    const badge = container.querySelector("button");
    expect(badge).toBeTruthy();
    expect(badge.textContent).toBe("J1");
    // A name with a word in it, per the audit in a11y.test.jsx — and one that
    // still contains the visible "J1", so voice control can ask for it by what
    // it says on screen.
    expect(badge.getAttribute("aria-label")).toBe("Select J1");
  });

  it("carries its selected state where a screen reader can find it", () => {
    // Until now selection was visible only as a change of colour.
    const { container } = renderBadge("J1", { selected: "J1" });
    expect(container.querySelector("button").getAttribute("aria-pressed")).toBe(
      "true",
    );

    cleanup();
    const other = renderBadge("J1", { selected: "P2" });
    expect(
      other.container.querySelector("button").getAttribute("aria-pressed"),
    ).toBe("false");
  });

  it("toggles the selection off when it is already selected", () => {
    const onSelect = vi.fn();
    const { container } = renderBadge("J1", { selected: "J1", onSelect });
    fireEvent.click(container.querySelector("button"));

    // Called with an updater, so the assertion is on what the updater does.
    const update = onSelect.mock.calls[0][0];
    expect(update("J1")).toBeNull();
    expect(update("P2")).toBe("J1");
  });
});

describe("StatField", () => {
  it("writes the caption over the value", () => {
    const { container } = render(
      <StatField label="Confidence">Moderate</StatField>,
    );
    const field = container.querySelector("[data-stat]");
    expect(field.firstElementChild.textContent).toBe("Confidence");
    expect(field.lastElementChild.textContent).toBe("Moderate");
    // Upper-cased in CSS, so the DOM keeps the word a test or a copied
    // selection reads.
    expect(field.firstElementChild.style.textTransform).toBe("uppercase");
  });

  it("holds the value to one line, the columns being what lines up", () => {
    const { container } = render(<StatField label="Origin">user</StatField>);
    const value = container.querySelector("[data-stat]").lastElementChild;
    expect(value.style.whiteSpace).toBe("nowrap");
    expect(value.style.textOverflow).toBe("ellipsis");
  });

  it("lets a set of chips wrap instead", () => {
    const { container } = render(
      <StatField label="Covers" wrap>
        <span>J5</span>
      </StatField>,
    );
    const value = container.querySelector("[data-stat]").lastElementChild;
    expect(value.style.flexWrap).toBe("wrap");
    expect(value.style.whiteSpace).toBe("");
  });
});

describe("StatusField", () => {
  it("names and dates the last event", () => {
    const { container } = render(
      <StatusField tag={{ type: "withdrawn", round: 5 }} />,
    );
    expect(container.querySelector("[data-stat]").dataset.stat).toBe("Status");
    expect(container.textContent).toBe("StatusWithdrawn · Step 5");
  });

  it("omits the round when nothing recorded it", () => {
    const { container } = render(<StatusField tag={{ type: "revised" }} />);
    expect(container.textContent).toBe("StatusRevised");
  });

  it("renders nothing for an item nothing has happened to", () => {
    for (const tag of [null, undefined, { type: "teleported" }]) {
      const { container } = render(<StatusField tag={tag} />);
      expect(container.textContent).toBe("");
      cleanup();
    }
  });
});

describe("DeltaBar", () => {
  const width = (container) =>
    container.querySelector('[aria-hidden="true"]').firstElementChild.style
      .width;

  it("draws the magnitude against the scale it is given", () => {
    const { container } = render(
      <DeltaBar
        label="Account"
        value={-0.048}
        text="-0.048"
        scale={0.2}
        color="#000"
      />,
    );
    expect(container.textContent).toBe("Account-0.048");
    expect(width(container)).toBe("24%");
  });

  it("caps a value past the top of the scale rather than overflowing", () => {
    const { container } = render(
      <DeltaBar
        label="Account"
        value={-2.5}
        text="-2.500"
        scale={0.2}
        color="#000"
      />,
    );
    expect(width(container)).toBe("100%");
  });

  it("defines the measure on its name, and reads the change on the bar and number", () => {
    const { container, getByText } = render(
      <DeltaBar
        label="Account"
        labelTitle="What account is"
        value={-0.048}
        text="-0.048"
        scale={0.2}
        color="#000"
        title="What this change means"
      />,
    );
    expect(tooltipText(getByText("Account"))).toBe("What account is");
    expect(tooltipText(getByText("-0.048"))).toBe("What this change means");
    expect(tooltipText(container.querySelector('[aria-hidden="true"]'))).toBe(
      "What this change means",
    );
  });
});

describe("HistoryRoundBanner", () => {
  it("renders nothing outside history mode", () => {
    const { container } = render(<HistoryRoundBanner historyView={null} />);
    expect(container.textContent).toBe("");
  });

  it("names the round being viewed and the total", () => {
    const { container } = render(
      <HistoryRoundBanner historyView={{ round: 3, maxRound: 9 }} />,
    );
    expect(container.textContent).toBe("Step 3 of 9");
  });

  it("marks the last round as current", () => {
    const { container } = render(
      <HistoryRoundBanner historyView={{ round: 9, maxRound: 9 }} />,
    );
    expect(container.textContent).toContain("current");
  });

  it("explains the empty round 0", () => {
    const { container } = render(
      <HistoryRoundBanner historyView={{ round: 0, maxRound: 9 }} />,
    );
    expect(container.textContent).toContain("before anything was recorded");
  });
});

describe("StatusLabel", () => {
  it("labels every event type, including reinstatement", () => {
    for (const type of ["withdrawn", "rejected", "revised", "reinstated"]) {
      const { container } = render(<StatusLabel tag={{ type }} />);
      expect(container.textContent).toBe(type);
      cleanup();
    }
  });

  it("ignores an event type it has no colour for", () => {
    const { container } = render(<StatusLabel tag={{ type: "teleported" }} />);
    expect(container.textContent).toBe("");
  });

  it("renders nothing for an active element", () => {
    const { container } = render(<StatusLabel tag={null} />);
    expect(container.textContent).toBe("");
  });

  it("dates the status when the round is known", () => {
    const { container } = render(
      <StatusLabel tag={{ type: "withdrawn", round: 5 }} />,
    );
    expect(container.textContent).toBe("withdrawn · Step 5");
  });

  it("omits the round when nothing recorded it", () => {
    const { container } = render(<StatusLabel tag={{ type: "revised" }} />);
    expect(container.textContent).toBe("revised");
  });
});
