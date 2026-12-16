// @vitest-environment jsdom
//
// What a visitor sees on arrival. The app used to open on the Assist panel,
// whose controls are gated on a backend — so in a demo build every visitor
// landed on a screen of dead buttons with no explanation.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
  act,
  within,
} from "@testing-library/react";

import REState from "./REState.jsx";
import { SAMPLE_STATE, makeQuestionnaireState } from "../state.js";
import { resetTourWidth } from "./tour/tourWidth.js";

beforeEach(() => {
  const NoopObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  vi.stubGlobal("ResizeObserver", NoopObserver);
  vi.stubGlobal("IntersectionObserver", NoopObserver);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  // jsdom has no scrolling to do, and does not implement the call the tour's
  // Back and Next make.
  Element.prototype.scrollTo = () => {};
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = (state = SAMPLE_STATE) =>
  render(
    <REState
      initialState={state}
      isSample
      onHome={() => {}}
      onReady={() => {}}
    />,
  );

/** The graph's own add-buttons overlay, present wherever the graph is drawn. */
const graphShown = () => screen.queryByLabelText("Add argument, Arg") !== null;
/**
 * The Text/Graph/Focus side-panel toggle, which the header renders only on an
 * assist or simulate tab — so its absence means we are on an analyze tab.
 */
const onAssistTab = () => screen.queryByText("Focus") !== null;

describe("the view a visitor lands on", () => {
  it("is the graph, which works without a backend", () => {
    open();
    expect(graphShown()).toBe(true);
    expect(onAssistTab()).toBe(false);
  });

  it("is not the elicit panel", () => {
    open();
    expect(screen.queryByText(/Elicit Judgments/)).toBeNull();
  });

  // It opens showing arguments only, which titles the relations section
  // "Arguments": its pill is the arguments' own, cut to fit the bar. It once
  // stayed "Arguments" when the other became "Args", and the e2e counts,
  // which read the short form, came up empty.
  it("labels the section pills, arguments as Args", () => {
    open();
    const labels = screen
      .getAllByRole("button", { name: /^Jump to / })
      .map((b) => b.textContent.replace(/\s*\(\d+\)$/, ""));
    expect(labels).toEqual([
      "J",
      "P",
      "T",
      "Args",
      "Groups",
      "Coherence",
      "Log",
    ]);
  });

  it("shows the text panel's search without a trip to the menu", () => {
    const { container } = open();
    expect(container.querySelector('input[type="search"]')).toBeTruthy();
  });
});

describe("the graph's full-screen toggle", () => {
  // It replaces a "Hide text" entry that sat in the burger menu, which is not
  // where anyone squinting at a half-width graph would look — and was also the
  // only way back once the text was gone.
  const textPanelShown = (container) =>
    container.querySelector('input[type="search"]') !== null;

  it("folds the text panel away and brings it back", () => {
    const { container } = open();
    expect(textPanelShown(container)).toBe(true);

    fireEvent.click(screen.getByLabelText("Full screen"));
    expect(textPanelShown(container)).toBe(false);

    // The way out has to be on the graph too, or full screen is a trap.
    fireEvent.click(screen.getByLabelText("Exit full screen"));
    expect(textPanelShown(container)).toBe(true);
  });

  it("lets the graph show what the panel's search finds, while the panel is there", async () => {
    // Frames that run: the layout simulation ticks on them, and without it no
    // node has a position to be drawn at.
    vi.stubGlobal("requestAnimationFrame", (cb) =>
      setTimeout(() => cb(performance.now()), 0),
    );
    const { container } = open();
    const nodeOpacity = (id) =>
      [
        ...container.querySelectorAll(
          'svg > g[transform*="scale"] g[transform^="translate("]',
        ),
      ].find((g) => g.querySelector(":scope > text")?.textContent === id)?.style
        .opacity;
    await waitFor(() => expect(nodeOpacity("P1")).toBeDefined());
    fireEvent.change(container.querySelector('input[type="search"]'), {
      target: { value: "J1" },
    });
    expect(nodeOpacity("J1")).toBe("1");
    expect(nodeOpacity("P1")).toBe("0.12");

    // Full screen hides the search box, and with it the search: a graph still
    // filtered by a query nobody can see or clear would look broken.
    fireEvent.click(screen.getByLabelText("Full screen"));
    expect(nodeOpacity("P1")).toBe("1");
    fireEvent.click(screen.getByLabelText("Exit full screen"));
    expect(nodeOpacity("P1")).toBe("0.12");
  });

  it("stays away when narrow, where the text is a tab of its own", () => {
    const { innerWidth } = window;
    window.innerWidth = 420;
    try {
      open();
      expect(screen.queryByLabelText(/full screen/i)).toBeNull();
    } finally {
      window.innerWidth = innerWidth;
    }
  });

  it("also folds the assist panel away from the graph beside it", async () => {
    open();
    // Assist mode opens with the graph as its side panel, at half width. The
    // workflow panel it shares the row with is lazily imported — and a chunk
    // that has to be transformed before it can load takes longer than the
    // default one-second wait whenever the whole suite is running at once,
    // which is what made this the flakiest test in the file.
    fireEvent.click(screen.getByText("Assist"));
    expect(onAssistTab()).toBe(true);
    await screen.findByText(/Elicit Judgments/, {}, { timeout: 5_000 });

    fireEvent.click(screen.getByLabelText("Full screen"));
    expect(screen.queryByText(/Elicit Judgments/)).toBeNull();
    expect(graphShown()).toBe(true);
    // Graph stays the lit choice in the header's Text/Graph/Focus switch, so
    // there are two ways back rather than a state nothing accounts for.
    expect(screen.getByText("Graph").style.background).not.toBe("transparent");

    fireEvent.click(screen.getByLabelText("Exit full screen"));
    await screen.findByText(/Elicit Judgments/, {}, { timeout: 5_000 });
  });
});

describe("the guided tour", () => {
  // The tour lives here rather than in the header because the wide one is not
  // a walk round the header at all: it reads the demo graph, so it needs the
  // selection and the framing that only this component holds.
  const tourShown = () => screen.queryByLabelText("Guided tour") !== null;
  /** The meta-tab buttons, which are the tab bar the tour hides at first. */
  const tabBarShown = () => screen.queryByText("Analyze") !== null;

  afterEach(() => sessionStorage.removeItem("startTour"));

  it("opens on the demo the home page loaded for it", () => {
    // The home page's "Guided tour" sets this flag and then loads the sample,
    // so the tour opens on the state it is about to describe.
    sessionStorage.setItem("startTour", "1");
    open();
    expect(tourShown()).toBe(true);
    expect(screen.getByText("Reflective equilibrium")).toBeTruthy();
  });

  it("holds the tab bar back until the tour introduces it, and the graph stays up", () => {
    sessionStorage.setItem("startTour", "1");
    open();
    expect(tabBarShown()).toBe(false);
    // The opening chapters are read against the graph, so it had better be there.
    expect(graphShown()).toBe(true);

    fireEvent.click(screen.getByText("Next ↓"));
    fireEvent.click(screen.getByText("Next ↓"));
    expect(tabBarShown()).toBe(false);
  });

  it("puts the tab bar back on the way out", () => {
    sessionStorage.setItem("startTour", "1");
    open();
    fireEvent.click(screen.getByText("Close tour"));
    expect(tourShown()).toBe(false);
    expect(tabBarShown()).toBe(true);
  });

  it("makes room for the column at whatever width the reader dragged it to", () => {
    // Two numbers that must never disagree: the tour draws itself at the width
    // and the app pads itself by it, so a wider tour that the app did not make
    // room for would sit over the controls it is pointing at.
    sessionStorage.setItem("startTour", "1");
    const { container } = open();
    const app = container.querySelector("main");
    const before = parseInt(app.style.paddingLeft, 10);

    fireEvent.keyDown(
      screen.getByRole("separator", { name: "Resize tour column" }),
      { key: "ArrowRight" },
    );
    expect(parseInt(app.style.paddingLeft, 10)).toBe(before + 16);
    resetTourWidth();
  });

  it("can be replayed from the header's ? button", () => {
    open();
    expect(tourShown()).toBe(false);
    fireEvent.click(screen.getByLabelText("Start the step-by-step tour"));
    expect(tourShown()).toBe(true);
  });

  it("closes from the ? button too, putting the chrome back", () => {
    sessionStorage.setItem("startTour", "1");
    open();
    expect(tourShown()).toBe(true);
    expect(tabBarShown()).toBe(false);
    fireEvent.click(screen.getByLabelText("Close the tour"));
    expect(tourShown()).toBe(false);
    expect(tabBarShown()).toBe(true);
    expect(screen.getByLabelText("Start the step-by-step tour")).toBeTruthy();
  });

  /** Presses Next until the tour is reading the section matching `title`. */
  const walkTourTo = (title) => {
    for (let i = 0; i < 40; i++) {
      const current = document.querySelector('[aria-current="step"]');
      if (title.test(current?.textContent ?? "")) return;
      const button = screen.queryByText("Next ↓");
      if (!button) break;
      fireEvent.click(button);
    }
    throw new Error(`the tour never reached ${title}`);
  };

  it("opens the ☰ menu for the sections that walk it, and shuts it after", () => {
    // Those sections ring entries that are not in the DOM until the menu is
    // open, so the tour drives the header's own menu as it goes.
    sessionStorage.setItem("startTour", "1");
    open();
    const filesEntry = () =>
      document.querySelector('[data-tutorial="menu-files"]');
    expect(filesEntry()).toBeNull();

    walkTourTo(/Saving your progress/);
    expect(filesEntry()).not.toBeNull();

    fireEvent.click(screen.getByText("Close tour"));
    expect(filesEntry()).toBeNull();
  });

  it("brings the text panel back for the section that points at it", () => {
    // It goes away with the rest of the chrome while the tour is reading the
    // graph, and comes back on its own for the section saying you are not
    // limited to the graph — the tab bar stays away for that one.
    sessionStorage.setItem("startTour", "1");
    open();
    const textPanel = () =>
      document.querySelector('[data-tutorial="text-panel"]');
    expect(textPanel()).toBeNull();

    walkTourTo(/The text panel/);
    expect(textPanel()).not.toBeNull();
    expect(tabBarShown()).toBe(false);
  });

  it("points at both ways of adding when it gets to making a position", () => {
    // The two targets that are neither in the header nor in its menu: the
    // graph's own overlay, and the add bar — which is hidden with the rest of
    // the chrome until this section asks for it back.
    sessionStorage.setItem("startTour", "1");
    open();
    const addBar = () => document.querySelector('[data-tutorial="add-bar"]');
    expect(addBar()).toBeNull();

    walkTourTo(/Adding to the graph/);
    expect(
      document.querySelector('[data-tutorial="graph-add"]'),
    ).not.toBeNull();
    expect(addBar()).not.toBeNull();
  });
});

describe("the guided tour on a narrow screen", () => {
  // Same tour, laid along the bottom edge because there is no room for a column
  // beside the graph. What this component owns is the other half of that deal:
  // keeping the app clear of the sheet, and driving the ☰ menu the sections
  // walk in place of the tab bar this width does not have.
  const narrowViewport = () => {
    window.innerWidth = 420;
    window.innerHeight = 800;
  };

  beforeEach(narrowViewport);
  afterEach(() => {
    window.innerWidth = 1024;
    window.innerHeight = 768;
    sessionStorage.removeItem("startTour");
  });

  const workspace = () =>
    screen.getByLabelText("Reflective equilibrium workspace").closest("main");

  it("runs the tour here too, rather than a card stack of its own", () => {
    sessionStorage.setItem("startTour", "1");
    open();
    expect(screen.queryByLabelText("Guided tour")).not.toBeNull();
    // The method, which the phone's old tour never mentioned.
    expect(screen.getByText("Reflective equilibrium")).toBeTruthy();
  });

  it("keeps the app clear of the sheet, and gives the space back after", () => {
    // The graph is read against the tour at this width just as at any other, so
    // it has to be above the sheet rather than behind it.
    sessionStorage.setItem("startTour", "1");
    open();
    const padded = parseInt(workspace().style.paddingBottom, 10);
    expect(padded).toBeGreaterThan(16);

    fireEvent.click(screen.getByText("Close tour"));
    expect(workspace().style.paddingBottom).toBe("16px");
  });

  it("gives more of it away when the reader expands the sheet", () => {
    sessionStorage.setItem("startTour", "1");
    open();
    const before = parseInt(workspace().style.paddingBottom, 10);

    fireEvent.click(screen.getByLabelText("Expand the tour"));
    expect(parseInt(workspace().style.paddingBottom, 10)).toBeGreaterThan(
      before,
    );
  });

  it("opens the ☰ menu for the sections that walk it", () => {
    // Those entries stand in for the tab bar and the header buttons the wide
    // tour rings, and none of them are in the DOM until the menu is open.
    sessionStorage.setItem("startTour", "1");
    open();
    const filesEntry = () =>
      document.querySelector('[data-tutorial="menu-files"]');
    expect(filesEntry()).toBeNull();

    for (let i = 0; i < 40 && !filesEntry(); i++) {
      const button = screen.queryByText("Next ↓");
      if (!button) break;
      fireEvent.click(button);
    }
    expect(filesEntry()).not.toBeNull();
  });
});

describe("questionnaire mode", () => {
  it("still opens on its own tab, which is the whole point of that mode", () => {
    const spec = {
      id: "test",
      name: "Test",
      card: { title: "T", description: "d", buttonLabel: "b" },
      suggestions: [],
      participantArguments: [],
      furtherArguments: [],
    };
    open(makeQuestionnaireState(spec));
    expect(onAssistTab()).toBe(true);
  });
});

describe("the central divider", () => {
  afterEach(() => localStorage.removeItem("workspaceSplit"));

  const divider = () =>
    screen.queryByRole("separator", { name: "Resize panels" });
  const textPanel = (container) =>
    container.querySelector('[data-tutorial="text-panel"]');

  it("stands between the two panels of the wide layout", () => {
    open();
    expect(divider()).toBeTruthy();
  });

  it("goes away with the panel on the far side of it", () => {
    // A boundary with nothing beyond it is a line the reader cannot move.
    open();
    fireEvent.click(screen.getByLabelText("Full screen"));
    expect(divider()).toBeNull();
  });

  it("is absent when narrow, where the panels are tabs rather than halves", () => {
    const { innerWidth } = window;
    window.innerWidth = 420;
    try {
      open();
      expect(divider()).toBeNull();
    } finally {
      window.innerWidth = innerWidth;
    }
  });

  it("opens the panels at the split the reader last dragged them to", () => {
    localStorage.setItem("workspaceSplit", "0.65");
    const { container } = open();
    // Written as "65.000%" — the three places keep a float from arriving as
    // 65.00000000000001% — and normalised by the CSS parser on the way in.
    expect(textPanel(container).style.width).toBe("65%");
  });

  it("gives the text what the line leaves it, and the graph the rest", () => {
    const { container } = open();
    fireEvent.keyDown(divider(), { key: "ArrowRight" });
    expect(textPanel(container).style.width).toBe("51%");
  });
});

describe("merged-process tags", () => {
  const merged = {
    ...SAMPLE_STATE,
    processes: [
      {
        id: "A",
        label: "First",
        members: SAMPLE_STATE.elements.map((e) => e.id),
        round: 1,
      },
    ],
  };
  // The text cards' process fields — "Process A", captioned by the letter, with
  // the process's own name as the value. Found by the stat's name rather than by
  // a `title`, which is now the app's own Tooltip and so opens only on hover.
  const chips = () => document.querySelectorAll('[data-stat^="Process "]');
  const key = () => screen.queryAllByTestId("legend-process");

  it("has no toggle before a merge", () => {
    open();
    fireEvent.click(screen.getAllByText("☰")[0]);
    expect(screen.queryByText("Process tags")).toBeNull();
  });

  it("shows the tags after a merge, and the toggle hides them everywhere", () => {
    open(merged);
    expect(chips().length).toBeGreaterThan(0);
    expect(key()).toHaveLength(1);

    fireEvent.click(screen.getAllByText("☰")[0]);
    fireEvent.click(screen.getByText("Process tags"));
    expect(chips()).toHaveLength(0);
    expect(key()).toHaveLength(0);

    fireEvent.click(screen.getByText("Process tags"));
    expect(chips().length).toBeGreaterThan(0);
  });
});

describe("changing between analyze and assist", () => {
  it("keeps the one graph canvas, rather than drawing it afresh", async () => {
    // Two canvases, one per mode, remounted the graph on every such change:
    // pan and zoom reset and the view re-fitted, which flashed.
    const { container } = open();
    // The canvas, not the first icon: it is the svg the view is drawn under.
    const canvas = container
      .querySelector('svg > g[transform*="scale"]')
      .closest("svg");
    fireEvent.click(screen.getByText("Assist"));
    await screen.findByText(/Elicit Judgments/, {}, { timeout: 5_000 });
    expect(canvas.isConnected).toBe(true);
    fireEvent.click(screen.getByText("Analyze"));
    expect(canvas.isConnected).toBe(true);
  });

  it("draws the divider line at the same place in both", async () => {
    // The left panel carries the split's width in both modes, and the line
    // sits on the divider's left edge — the split itself. Fixing the right
    // panel on an assist tab put the line a few pixels off.
    localStorage.setItem("workspaceSplit", "0.4");
    try {
      open();
      const check = () => {
        const divider = screen.getByRole("separator", {
          name: "Resize panels",
        });
        expect(divider.previousElementSibling.style.width).toBe("40%");
        expect(divider.style.justifyContent).toBe("flex-start");
      };
      check();
      fireEvent.click(screen.getByText("Assist"));
      await screen.findByText(/Elicit Judgments/, {}, { timeout: 5_000 });
      check();
    } finally {
      localStorage.removeItem("workspaceSplit");
    }
  });
});

describe("Escape", () => {
  // J1's id badge, which is how the text panel selects it.
  const j1Badge = () => screen.getAllByRole("button", { name: "Select J1" })[0];

  it("lets go of the selection", () => {
    open();
    fireEvent.click(j1Badge());
    expect(j1Badge().getAttribute("aria-pressed")).toBe("true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(j1Badge().getAttribute("aria-pressed")).toBe("false");
  });

  it("leaves it alone while a field is being typed in", () => {
    const { container } = open();
    fireEvent.click(j1Badge());
    fireEvent.keyDown(container.querySelector('input[type="search"]'), {
      key: "Escape",
    });
    expect(j1Badge().getAttribute("aria-pressed")).toBe("true");
  });

  it("leaves it alone when a dialog takes the Escape for itself", () => {
    open();
    fireEvent.click(j1Badge());
    fireEvent.click(screen.getAllByRole("button", { name: "Revise" })[0]);
    const dialog = screen.getByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(j1Badge().getAttribute("aria-pressed")).toBe("true");
  });
});

// One polite live region, mounted empty from the start, says each change.
describe("what a screen reader hears", () => {
  const region = () => document.body.querySelector("[data-live-region]");
  const j1Card = () =>
    screen
      .getAllByRole("button", { name: "Select J1" })[0]
      .closest('[data-card="element"]');
  const reword = (text) => {
    fireEvent.click(j1Card().querySelector(".card-statement"));
    const field = screen.getByRole("textbox", { name: "Reword J1" });
    fireEvent.change(field, { target: { value: text } });
    fireEvent.keyDown(field, { key: "Enter" });
  };

  it("is a live region there before anything is said", () => {
    open();
    expect(region().getAttribute("role")).toBe("status");
    expect(region().getAttribute("aria-live")).toBe("polite");
    expect(region().textContent).toBe("");
  });

  it("says a change made in place in the notice's words, and nothing more", () => {
    open();
    reword("J1, reworded.");
    expect(region().textContent).toBe("J1 reworded");
    // Said once: the notice itself is no live region.
    expect(
      document.body.querySelector("[data-undo-notice]").getAttribute("role"),
    ).toBeNull();
  });

  it("says what Ctrl+Z took away and what redo brought back, in the same words", () => {
    open();
    // The notice's words, "J1: confidence set to …", are not the log entry's
    // ("J1's confidence was changed by the user."): undo and redo say the
    // ones the change was said in.
    fireEvent.click(
      within(j1Card()).getByRole("button", { name: /^Confidence of J1:/ }),
    );
    const preset = within(
      screen.getByRole("group", { name: "Confidence of J1" }),
    )
      .getAllByRole("button")
      .find((b) => b.getAttribute("aria-pressed") === "false");
    fireEvent.click(preset);
    const said = region().textContent;
    expect(said).toMatch(/^J1: confidence set to /);
    fireEvent.keyDown(document, { key: "z", ctrlKey: true });
    expect(region().textContent).toBe(`Undone: ${said}`);
    fireEvent.keyDown(document, { key: "z", ctrlKey: true, shiftKey: true });
    expect(region().textContent).toBe(`Redone: ${said}`);
  });

  // Reject on a card asks for a reason, as Withhold does, and holds the
  // element false; the notice and the screen reader say so in a word.
  it("says an element rejected from its card, after its reason", () => {
    open();
    fireEvent.click(within(j1Card()).getByRole("button", { name: "Reject" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("Reject J1?");
    expect(dialog.textContent).toContain("held false");
    fireEvent.change(within(dialog).getByRole("textbox"), {
      target: { value: "It proves too much." },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Reject" }));
    expect(region().textContent).toBe("J1 rejected");
    expect(
      screen.getByRole("button", { name: "Undo: J1 rejected" }),
    ).toBeTruthy();
    const card = j1Card();
    expect(card.textContent).toContain("Rejected: It proves too much.");
    expect(within(card).getByRole("button", { name: "Accept" })).toBeTruthy();
  });

  it("says a change with no notice as its log entry, made brief", () => {
    open();
    // The Revise dialog's save leaves no notice: "J1 was edited by the user."
    const reviseInDialog = (text) => {
      fireEvent.click(within(j1Card()).getByRole("button", { name: "Revise" }));
      const dialog = screen.getByRole("dialog");
      fireEvent.change(dialog.querySelector("textarea"), {
        target: { value: text },
      });
      fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    };
    reviseInDialog("J1, revised.");
    expect(region().textContent).toBe("J1 edited");

    // A step undone, and another made at its number, is a different change:
    // its undoing is not told in the words of the one before.
    reword("J1, reworded.");
    fireEvent.keyDown(document, { key: "z", ctrlKey: true });
    reviseInDialog("J1, revised again.");
    fireEvent.keyDown(document, { key: "z", ctrlKey: true });
    expect(region().textContent).toBe("Undone: J1 edited");
  });

  it("says nothing when there is nothing to undo", () => {
    open();
    fireEvent.keyDown(document, { key: "z", ctrlKey: true });
    expect(region().textContent).toBe("");
    // Nor does the press linger to make the next change read as an undo.
    reword("J1, reworded.");
    expect(region().textContent).toBe("J1 reworded");
  });
});

describe("Ctrl/⌘+F", () => {
  const j1Badge = () => screen.getAllByRole("button", { name: "Select J1" })[0];
  const box = (container) => container.querySelector("[data-panel-search]");
  // jsdom lays nothing out, so every box has no rects: say which is drawn.
  const drawn = (el, shown = true) => {
    el.getClientRects = () => (shown ? [{}] : []);
    return el;
  };
  const press = (target, init = { ctrlKey: true }) => {
    const ev = new KeyboardEvent("keydown", {
      key: "f",
      bubbles: true,
      cancelable: true,
      ...init,
    });
    act(() => {
      target.dispatchEvent(ev);
    });
    return ev;
  };

  it.each([{ ctrlKey: true }, { metaKey: true }])(
    "goes to the search once nothing is selected (%o)",
    (mods) => {
      const { container } = open();
      drawn(box(container));
      const ev = press(document.body, mods);
      expect(ev.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(box(container));
    },
  );

  it("is the browser's find while a card is selected, until Escape", () => {
    const { container } = open();
    drawn(box(container));
    fireEvent.click(j1Badge());
    const ev = press(document.body);
    expect(ev.defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(box(container));

    fireEvent.keyDown(document, { key: "Escape" });
    expect(press(document.body).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(box(container));
  });

  it("is the browser's find where the search is not on screen", () => {
    const { container } = open();
    drawn(box(container), false);
    expect(press(document.body).defaultPrevented).toBe(false);
  });

  it("is the browser's find from inside a field", () => {
    const { container } = open();
    drawn(box(container));
    fireEvent.click(j1Badge());
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(
      screen
        .getAllByRole("button", { name: "Select J1" })[0]
        .closest('[data-card="element"]')
        .querySelector(".card-statement"),
    );
    const field = screen.getByRole("textbox", { name: "Reword J1" });
    expect(press(field).defaultPrevented).toBe(false);
  });

  it("comes back out: ↓ to what it found, Escape to where the reader was", () => {
    const { container } = open();
    drawn(box(container));
    const j1Card = j1Badge().closest("[data-card-key]");
    act(() => j1Card.focus());
    press(j1Card);
    expect(document.activeElement).toBe(box(container));

    // Nothing typed: Escape goes straight back to J1's card.
    fireEvent.keyDown(box(container), { key: "Escape" });
    expect(document.activeElement).toBe(j1Card);

    press(j1Card);
    fireEvent.change(box(container), { target: { value: "J1" } });
    fireEvent.keyDown(box(container), { key: "ArrowDown" });
    const first = container.querySelector("[data-card-key]");
    expect(document.activeElement).toBe(first);
  });

  it("leaves Ctrl+Shift+F alone", () => {
    const { container } = open();
    drawn(box(container));
    expect(
      press(document.body, { ctrlKey: true, shiftKey: true }).defaultPrevented,
    ).toBe(false);
  });
});

describe("the undo notice", () => {
  const J1_TEXT = SAMPLE_STATE.elements.find((e) => e.id === "J1").text;
  const j1Card = () =>
    screen
      .getAllByRole("button", { name: "Select J1" })[0]
      .closest('[data-card="element"]');
  const reword = (text) => {
    fireEvent.click(j1Card().querySelector(".card-statement"));
    const field = screen.getByRole("textbox", { name: "Reword J1" });
    fireEvent.change(field, { target: { value: text } });
    fireEvent.keyDown(field, { key: "Enter" });
  };
  const notice = () => document.body.querySelector("[data-undo-notice]");

  it("follows an edit made in place, and its Undo takes the edit back", () => {
    open();
    reword("J1, reworded.");
    expect(j1Card().textContent).toContain("J1, reworded.");
    expect(notice().textContent).toContain("J1 reworded");
    fireEvent.click(screen.getByRole("button", { name: "Undo: J1 reworded" }));
    expect(j1Card().textContent).toContain(J1_TEXT);
    expect(notice()).toBeNull();
  });

  it("does not follow an edit that changed nothing", () => {
    open();
    reword(J1_TEXT);
    expect(notice()).toBeNull();
  });

  it("goes once the process is at another step", () => {
    open();
    reword("J1, reworded.");
    expect(notice()).not.toBeNull();
    // The header's undo, by the keyboard: the notice's step is gone.
    fireEvent.keyDown(document, { key: "z", ctrlKey: true });
    expect(notice()).toBeNull();
  });
});
