// @vitest-environment jsdom
//
// The wide bar and the narrow menu are two views of one set of sub-tabs. When
// they disagree, the loser is whoever is on a phone: the panels are gated on
// the same flags the header filters by, so a tab offered by only one layout
// drops the user on a view that renders nothing and says nothing about why.
// These tests hold the two layouts to the same set.
import { vi, describe, it, expect, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

// Read through a getter so a test can flip the backend on without reloading the
// module graph — re-importing would give this file a second copy of React.
const flags = vi.hoisted(() => ({ backend: false }));
vi.mock("../config.js", async (importOriginal) => ({
  ...(await importOriginal()),
  get BACKEND_ENABLED() {
    return flags.backend;
  },
}));

import { AppHeader } from "./AppHeader.jsx";
import { TAB_LABELS } from "../constants/tabConstants.jsx";
import { TOUR_Z } from "./tour/tourZ.js";
import { EXPORT_SECTIONS } from "../utils/exportMarkdown.js";
import { PASTED_MAP_OPTIONS } from "../utils/argdownPrompt.js";
import { setCardDetails } from "./text_panel/cardDetails.js";

afterEach(() => {
  cleanup();
  flags.backend = false;
});

const noop = () => {};

const PROPS = {
  round: 3,
  topic: "obligations to future generations",
  model: undefined,
  tab: "graph",
  setTab: noop,
  assistSidePanel: "graph",
  setAssistSidePanel: noop,
  onDownload: noop,
  onImportFile: noop,
  hasExistingState: false,
  onHome: noop,
  isWide: true,
  workflowPhase: null,
  workflowLoops: 0,
  onStartWorkflow: noop,
  onStopWorkflow: noop,
  onUndo: noop,
  canUndo: false,
  showTabNav: false,
  setShowTabNav: noop,
  allExpanded: true,
  onExpandAll: noop,
  hideNonEntailsRels: false,
  setHideNonEntailsRels: noop,
  verifyArguments: false,
  setVerifyArguments: noop,
  weights: { account: 0.35, systematicity: 0.55, faithfulness: 0.1 },
  weightsChanged: false,
  onWeightsChange: noop,
  onResetWeights: noop,
  tourActive: false,
  onStartTour: noop,
  onCloseTour: noop,
  hideTabBar: false,
};

/** Tab labels offered by the narrow layout, with the menu opened. */
const narrowTabs = (overrides = {}) => {
  render(<AppHeader {...PROPS} {...overrides} isWide={false} />);
  fireEvent.click(screen.getByText("☰"));
  return offered();
};

/** Tab labels offered by the wide layout for the group `tab` belongs to. */
const wideTabs = (overrides = {}) => {
  render(<AppHeader {...PROPS} {...overrides} isWide />);
  return offered();
};

/**
 * Opens the ☰ menu on the rows the wide ☰ holds: at narrow widths those are one
 * level down, behind the menu's Settings row.
 */
const openSettings = () => {
  fireEvent.click(screen.getAllByText("☰")[0]);
  const settings = screen.queryByText("Settings");
  if (settings) fireEvent.click(settings);
};

/** Every rendered button whose text is a known tab label. */
const offered = () => {
  const known = new Set(Object.values(TAB_LABELS));
  return [...document.querySelectorAll("button")]
    .map((b) => b.textContent.trim())
    .filter((t) => known.has(t));
};

describe("narrow menu tab filtering", () => {
  it("omits the questionnaire outside questionnaire mode", () => {
    expect(narrowTabs()).not.toContain(TAB_LABELS.questionnaire);
  });

  it("offers the questionnaire in questionnaire mode", () => {
    expect(
      narrowTabs({ model: "questionnaire", tab: "questionnaire" }),
    ).toContain(TAB_LABELS.questionnaire);
  });

  it("omits relation suggestions when non-entails relations are hidden", () => {
    expect(narrowTabs()).toContain(TAB_LABELS.suggestRelations);
    cleanup();
    expect(narrowTabs({ hideNonEntailsRels: true })).not.toContain(
      TAB_LABELS.suggestRelations,
    );
  });
});

describe("the wide header", () => {
  // Controls of two heights side by side read as rows that failed to line up:
  // the Text/Graph/Focus switch beside taller tabs was one of the faults that
  // sank an earlier header.
  for (const tab of ["graph", "elicitJudgments"]) {
    it(`gives every control one height (${tab})`, () => {
      render(
        <AppHeader
          {...PROPS}
          tab={tab}
          step={7}
          onCloseRound={noop}
          canCloseRound
        />,
      );
      const heights = new Set(
        [...document.querySelectorAll("button")].map((b) => b.style.height),
      );
      expect([...heights]).toEqual(["30px"]);
    });
  }

  it("keeps Close round with Undo and Redo, all three icons but Close round", () => {
    render(<AppHeader {...PROPS} onCloseRound={noop} canCloseRound />);
    const undo = screen.getByRole("button", { name: "Undo" });
    const redo = screen.getByRole("button", { name: "Redo" });
    const close = screen.getByRole("button", { name: "Close round" });
    // Undo wears no word, as Redo wears none.
    expect(undo.textContent).toBe("↩");
    expect(redo.textContent).toBe("↪");
    // One group, and not by the heading any more.
    expect(undo.parentElement.contains(close)).toBe(true);
    expect(undo.parentElement.contains(redo)).toBe(true);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.parentElement.contains(close)).toBe(false);
  });

  it("is headed by the question, with the round and step beside it", () => {
    render(<AppHeader {...PROPS} step={7} />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toBe(`${PROPS.topic}Round 3 · Step 7`);
    // The tour rings the topic inside it.
    expect(h1.querySelector('[data-tutorial="topic"]').textContent).toBe(
      PROPS.topic,
    );
  });
});

describe("simulation weights", () => {
  // They steer the Simulate tab alone and are set there, beside the result
  // they shape. The ☰ menu held a second way to the same state.
  const openMenu = openSettings;

  for (const isWide of [true, false]) {
    const layout = isWide ? "wide" : "narrow";

    it(`are not in the ${layout} menu, even with a backend`, () => {
      flags.backend = true;
      render(<AppHeader {...PROPS} isWide={isWide} />);
      openMenu();
      expect(screen.queryByText(/weights/i)).toBeNull();
    });
  }
});

describe("export", () => {
  // Export asks what to write before writing anything.
  const openMenu = openSettings;
  const sections = EXPORT_SECTIONS.filter((s) => !s.has);

  for (const isWide of [true, false]) {
    const layout = isWide ? "wide" : "narrow";

    it(`opens the section picker from the ${layout} menu, and downloads on its button`, () => {
      localStorage.clear();
      const onDownload = vi.fn();
      render(
        <AppHeader
          {...PROPS}
          onDownload={onDownload}
          exportSections={sections}
          isWide={isWide}
        />,
      );
      openMenu();
      fireEvent.click(screen.getByRole("button", { name: /Export/ }));
      expect(onDownload).not.toHaveBeenCalled();
      expect(
        screen.getByRole("group", { name: "Sections to export" }),
      ).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Download" }));
      expect(onDownload).toHaveBeenCalledTimes(1);
      expect([...onDownload.mock.calls[0][0]]).toContain("history");
      expect(
        screen.queryByRole("group", { name: "Sections to export" }),
      ).toBeNull();
    });

    it(`downloads the .argdown file from the same dialog (${layout})`, () => {
      const onDownload = vi.fn();
      const onDownloadArgdown = vi.fn();
      render(
        <AppHeader
          {...PROPS}
          onDownload={onDownload}
          onDownloadArgdown={onDownloadArgdown}
          exportSections={sections}
          isWide={isWide}
        />,
      );
      openMenu();
      fireEvent.click(screen.getByRole("button", { name: /Export/ }));
      fireEvent.click(
        screen.getByRole("button", { name: "Download .argdown" }),
      );
      expect(onDownloadArgdown).toHaveBeenCalledTimes(1);
      expect(onDownload).not.toHaveBeenCalled();
      expect(
        screen.queryByRole("group", { name: "Sections to export" }),
      ).toBeNull();
    });
  }
});

describe("merge", () => {
  // Offered only where it can succeed: there has to be a process to merge
  // into, and a questionnaire has no room for a second one.
  const openMenu = openSettings;
  const mergeRow = () => screen.queryByRole("button", { name: /Merge/ });

  for (const isWide of [true, false]) {
    const layout = isWide ? "wide" : "narrow";
    const withState = { hasExistingState: true, onPrepareMerge: noop };

    it(`is offered in the ${layout} menu when there is a process`, () => {
      render(<AppHeader {...PROPS} {...withState} isWide={isWide} />);
      openMenu();
      expect(mergeRow()).not.toBeNull();
    });

    it(`stays out of the ${layout} menu with nothing to merge into`, () => {
      render(<AppHeader {...PROPS} onPrepareMerge={noop} isWide={isWide} />);
      openMenu();
      expect(mergeRow()).toBeNull();
    });

    it(`stays out of the ${layout} menu in questionnaire mode`, () => {
      render(
        <AppHeader
          {...PROPS}
          {...withState}
          model="questionnaire"
          tab="questionnaire"
          isWide={isWide}
        />,
      );
      openMenu();
      expect(mergeRow()).toBeNull();
    });
  }

  for (const isWide of [true, false]) {
    const layout = isWide ? "wide" : "narrow";
    const tagsRow = () => screen.queryByText("Process tags");

    it(`offers the process-tags toggle in the ${layout} menu only after a merge`, () => {
      render(<AppHeader {...PROPS} isWide={isWide} />);
      openMenu();
      expect(tagsRow()).toBeNull();
      cleanup();

      const setShowProcessTags = vi.fn();
      render(
        <AppHeader
          {...PROPS}
          isWide={isWide}
          showProcessTags={true}
          setShowProcessTags={setShowProcessTags}
        />,
      );
      openMenu();
      fireEvent.click(tagsRow());
      expect(setShowProcessTags).toHaveBeenCalledTimes(1);
      expect(setShowProcessTags.mock.calls[0][0](true)).toBe(false);
    });
  }

  const PREPARED = {
    incoming: {},
    label: "other",
    preview: {
      label: "Promises",
      added: 2,
      relationsAdded: 1,
      fused: [{ from: "J1", id: "J3", text: "Lying is wrong." }],
    },
  };
  const chooseMergeFile = (props) => {
    render(<AppHeader {...PROPS} hasExistingState {...props} />);
    const file = new File(["x"], "other.md");
    fireEvent.change(screen.getByTestId("merge-input"), {
      target: { files: [file] },
    });
    return file;
  };

  it("shows what the merge would do, and merges only on confirmation", async () => {
    const onPrepareMerge = vi.fn().mockResolvedValue(PREPARED);
    const onConfirmMerge = vi.fn();
    const file = chooseMergeFile({ onPrepareMerge, onConfirmMerge });

    expect(onPrepareMerge).toHaveBeenCalledWith(file);
    expect(await screen.findByText("Merge “Promises”?")).not.toBeNull();
    expect(screen.getByText("Identical elements: 1")).not.toBeNull();
    expect(screen.queryByText("Replace session?")).toBeNull();
    expect(onConfirmMerge).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    expect(onConfirmMerge).toHaveBeenCalledWith(PREPARED);
    expect(screen.queryByText("Merge “Promises”?")).toBeNull();
  });

  for (const isWide of [true, false]) {
    const layout = isWide ? "wide" : "narrow";
    const demoRow = () => screen.queryByText("Merge (demo)");

    it(`offers the demo merge in the ${layout} menu on the sample process only`, () => {
      render(
        <AppHeader
          {...PROPS}
          hasExistingState
          onPrepareMerge={noop}
          isWide={isWide}
        />,
      );
      openMenu();
      expect(demoRow()).toBeNull();
      cleanup();

      render(
        <AppHeader
          {...PROPS}
          hasExistingState
          isSample
          onPrepareMerge={noop}
          isWide={isWide}
        />,
      );
      openMenu();
      expect(demoRow()).not.toBeNull();
    });
  }

  it("prepares the demo merge from the bundled sample process", async () => {
    const onPrepareMerge = vi.fn().mockResolvedValue(PREPARED);
    render(
      <AppHeader
        {...PROPS}
        hasExistingState
        isSample
        onPrepareMerge={onPrepareMerge}
      />,
    );
    openMenu();
    fireEvent.click(screen.getByText("Merge (demo)"));

    expect(await screen.findByText("Merge “Promises”?")).not.toBeNull();
    const file = onPrepareMerge.mock.calls[0][0];
    expect(file.name).toBe("sample-process-climate-duties.md");
    expect(await file.text()).toContain("```re-state");
  });

  // On a phone merging a process in is also a tile among the Analyze views,
  // offered exactly where the Settings row is.
  it("offers a Merge tile in the narrow menu where it can merge", () => {
    const openViews = () => fireEvent.click(screen.getAllByText("☰")[0]);
    render(
      <AppHeader
        {...PROPS}
        hasExistingState
        onPrepareMerge={noop}
        isWide={false}
      />,
    );
    openViews();
    const tile = screen.getByRole("button", { name: "Merge" });
    expect(
      tile.closest('[data-tutorial="menu-analyze"]'),
      "in the Analyze group",
    ).not.toBeNull();
    cleanup();

    render(<AppHeader {...PROPS} onPrepareMerge={noop} isWide={false} />);
    openViews();
    expect(screen.queryByRole("button", { name: /Merge/ })).toBeNull();
  });

  it("runs the demo merge from that tile on the sample process", async () => {
    const onPrepareMerge = vi.fn().mockResolvedValue(PREPARED);
    render(
      <AppHeader
        {...PROPS}
        hasExistingState
        isSample
        onPrepareMerge={onPrepareMerge}
        isWide={false}
      />,
    );
    fireEvent.click(screen.getAllByText("☰")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    expect(await screen.findByText("Merge “Promises”?")).not.toBeNull();
    expect(onPrepareMerge.mock.calls[0][0].name).toBe(
      "sample-process-climate-duties.md",
    );
  });

  it("merges nothing when cancelled", async () => {
    const onConfirmMerge = vi.fn();
    chooseMergeFile({
      onPrepareMerge: vi.fn().mockResolvedValue(PREPARED),
      onConfirmMerge,
    });
    await screen.findByText("Merge “Promises”?");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onConfirmMerge).not.toHaveBeenCalled();
    expect(screen.queryByText("Merge “Promises”?")).toBeNull();
  });

  it("reports a file it could not merge", async () => {
    const onPrepareMerge = vi
      .fn()
      .mockRejectedValue(new Error("Questionnaire sessions cannot be merged."));
    render(
      <AppHeader {...PROPS} hasExistingState onPrepareMerge={onPrepareMerge} />,
    );
    fireEvent.change(screen.getByTestId("merge-input"), {
      target: { files: [new File(["x"], "q.md")] },
    });
    expect(
      await screen.findByText("Questionnaire sessions cannot be merged."),
    ).not.toBeNull();
  });
});

describe("what closes the menu", () => {
  // A setting flips in place, and its switch is the only evidence of it.
  // Closing the menu fired the change and then hid that evidence.
  const openMenu = openSettings;
  // Home heads the wide ☰ and the narrow one's Settings view; Assist heads the
  // narrow one's navigation. Neither is drawn anywhere else.
  const menuIsOpen = () =>
    document.querySelector(
      '[data-tutorial="btn-home"], [data-tutorial="menu-assist"]',
    ) !== null;

  // Named the same in both layouts: the labels come from one module.
  const SETTINGS = [
    "Section nav bar",
    "Open sections",
    "Card details",
    "All relations",
    "Dark mode",
    "High-contrast",
  ];

  beforeEach(() => {
    // useTheme reads this on mount, so the theme row starts from a known state.
    document.documentElement.removeAttribute("data-theme");
  });

  for (const isWide of [true, false]) {
    const layout = isWide ? "wide" : "narrow";

    for (const label of SETTINGS) {
      it(`stays open for "${label}" (${layout})`, () => {
        render(<AppHeader {...PROPS} isWide={isWide} />);
        openMenu();
        expect(menuIsOpen()).toBe(true);

        fireEvent.click(screen.getByText(label));
        expect(menuIsOpen()).toBe(true);
      });
    }

    it(`still closes on the way somewhere else (${layout})`, () => {
      render(<AppHeader {...PROPS} isWide={isWide} />);
      openMenu();
      fireEvent.click(screen.getByText("Home"));
      expect(menuIsOpen()).toBe(false);
    });
  }

  // The narrow menu is laid over the graph with a backdrop behind it; a tap
  // there is how a finger puts it away.
  it("closes on a tap beside the narrow menu", () => {
    render(<AppHeader {...PROPS} isWide={false} />);
    fireEvent.click(screen.getAllByText("☰")[0]);
    expect(menuIsOpen()).toBe(true);
    fireEvent.click(screen.getByTestId("menu-backdrop"));
    expect(menuIsOpen()).toBe(false);
  });

  it("lays no backdrop over the tour, which has its own dim", () => {
    const { rerender } = render(
      <AppHeader {...PROPS} tourActive isWide={false} />,
    );
    rerender(<AppHeader {...PROPS} tourActive isWide={false} tourMenuOpen />);
    expect(menuIsOpen()).toBe(true);
    expect(screen.queryByTestId("menu-backdrop")).toBeNull();
  });

  it("closes when the narrow menu is used to switch tabs", () => {
    render(<AppHeader {...PROPS} isWide={false} />);
    fireEvent.click(screen.getAllByText("☰")[0]);
    fireEvent.click(screen.getByText(TAB_LABELS.history));
    expect(menuIsOpen()).toBe(false);
  });
});

describe("how a setting reports its state", () => {
  // The rows used to flip their own wording, which left it ambiguous whether a
  // row named the state in force or the change on offer — and the two menus did
  // not even agree with each other. The label is fixed now and the state is on
  // aria-pressed, drawn as the switch beside it.
  const openMenu = openSettings;

  /** Label → the props that put the setting on, and those that put it off. */
  const TOGGLES = {
    "All relations": [
      { hideNonEntailsRels: false },
      { hideNonEntailsRels: true },
    ],
    "Section nav bar": [{ showTabNav: true }, { showTabNav: false }],
    "Open sections": [{ allExpanded: true }, { allExpanded: false }],
  };

  for (const isWide of [true, false]) {
    const layout = isWide ? "wide" : "narrow";

    for (const [label, [on, off]] of Object.entries(TOGGLES)) {
      it(`keeps "${label}" named the same either way (${layout})`, () => {
        for (const [props, pressed] of [
          [on, "true"],
          [off, "false"],
        ]) {
          render(<AppHeader {...PROPS} {...props} isWide={isWide} />);
          openMenu();
          expect(screen.getByText(label).getAttribute("aria-pressed")).toBe(
            pressed,
          );
          cleanup();
        }
      });
    }
  }
});

describe("card details", () => {
  // A setting of how every card is drawn, so it is the menu's, beside the text
  // panel's other two. It was a button in the panel's own bar, among the ways
  // around the list — and hiding that bar took it away.
  afterEach(() => setCardDetails(true));

  for (const isWide of [true, false]) {
    const layout = isWide ? "wide" : "narrow";
    it(`is under Text panel, and folds every card (${layout})`, () => {
      render(<AppHeader {...PROPS} isWide={isWide} />);
      openSettings();
      const row = screen.getByText("Card details");
      expect(row.getAttribute("aria-pressed")).toBe("true");
      fireEvent.click(row);
      expect(row.getAttribute("aria-pressed")).toBe("false");
      fireEvent.click(row);
      expect(row.getAttribute("aria-pressed")).toBe("true");
    });
  }
});

describe("the narrow text button", () => {
  // At this width the text panel is a tab (`tab === "text"` in REState), not
  // the side panel the wide layout shows and hides. The menu used to offer the
  // wide layout's Hide/Show toggle here, which flipped its own label and
  // changed nothing else.
  const openMenu = () => fireEvent.click(screen.getAllByText("☰")[0]);

  it("switches to the text tab", () => {
    const setTab = vi.fn();
    render(<AppHeader {...PROPS} isWide={false} setTab={setTab} />);
    openMenu();

    fireEvent.click(screen.getByText("Text"));
    expect(setTab).toHaveBeenCalledWith("text");
  });

  it("reads the same whichever tab is open", () => {
    for (const tab of ["graph", "text", "elicitJudgments"]) {
      render(<AppHeader {...PROPS} isWide={false} tab={tab} />);
      openMenu();
      expect(screen.getByText("Text")).toBeTruthy();
      cleanup();
    }
  });

  it("sits directly above the graph button", () => {
    render(<AppHeader {...PROPS} isWide={false} />);
    openMenu();

    // The button carries a leading icon glyph, so match on the trailing label.
    const labels = [...document.querySelectorAll("button")].map((b) =>
      b.textContent.trim(),
    );
    const text = labels.findIndex((l) => l.endsWith("Text"));
    expect(text).toBeGreaterThan(-1);
    expect(labels.indexOf(TAB_LABELS.graph)).toBe(text + 1);
  });
});

describe("the guided tour", () => {
  // The tour itself is mounted by REState at either width — it reads the demo
  // graph, so it needs the selection and the framing only that component holds.
  // What the header owns is the ☰ menu the narrow tour walks: opening it when
  // the tour asks, and lifting it over the tour's dim while it does.
  const assistGroup = () =>
    document.querySelector('[data-tutorial="menu-assist"]');

  it("asks the app to start the tour rather than starting one itself", () => {
    const onStartTour = vi.fn();
    render(<AppHeader {...PROPS} onStartTour={onStartTour} isWide />);

    fireEvent.click(screen.getByLabelText("Start the step-by-step tour"));
    expect(onStartTour).toHaveBeenCalled();
  });

  it("can be started from the narrow menu", () => {
    const onStartTour = vi.fn();
    render(<AppHeader {...PROPS} onStartTour={onStartTour} isWide={false} />);

    fireEvent.click(screen.getAllByText("☰")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Guided tour" }));
    expect(onStartTour).toHaveBeenCalled();
  });

  it("renders no tour of its own, at either width", () => {
    // Two tours on screen at once is what this header used to be capable of.
    render(<AppHeader {...PROPS} tourActive isWide={false} />);
    expect(screen.queryByLabelText("Guided tour")).toBeNull();
    cleanup();

    render(<AppHeader {...PROPS} tourActive isWide />);
    expect(screen.queryByLabelText("Guided tour")).toBeNull();
  });

  it("opens the narrow menu when the tour reaches what is inside it", () => {
    const { rerender } = render(
      <AppHeader {...PROPS} tourActive isWide={false} />,
    );
    // Shut until a section asks: the opening chapters are read against the
    // graph, and the menu covers it.
    expect(assistGroup()).toBeNull();

    rerender(<AppHeader {...PROPS} tourActive isWide={false} tourMenuOpen />);
    const section = assistGroup();
    expect(section).not.toBeNull();
    // Lifted over the tour's dim, or the entry being described reads as greyed
    // out as everything else.
    expect(section.closest('[style*="position: absolute"]').style.zIndex).toBe(
      String(TOUR_Z.menu),
    );

    // And shut again when the tour moves past them.
    rerender(
      <AppHeader {...PROPS} tourActive isWide={false} tourMenuOpen={false} />,
    );
    expect(assistGroup()).toBeNull();
  });

  it("leaves a menu the reader opened themselves alone", () => {
    // The tour only touches the menu as it crosses into and out of the sections
    // that walk it. Anything else and opening it mid-tour would snap shut on
    // the next render.
    const { rerender } = render(
      <AppHeader {...PROPS} tourActive isWide={false} />,
    );
    fireEvent.click(screen.getAllByText("☰")[0]);
    expect(assistGroup()).not.toBeNull();

    rerender(<AppHeader {...PROPS} tourActive isWide={false} round={9} />);
    expect(assistGroup()).not.toBeNull();
  });
});

describe("LLM settings", () => {
  // Unlike the simulation weights, this one stays reachable without a backend: the
  // modal explains what BYOK would involve, with its live controls disabled.
  const openMenu = openSettings;

  for (const isWide of [true, false]) {
    it(`is offered in the ${isWide ? "wide" : "narrow"} menu without a backend`, () => {
      render(<AppHeader {...PROPS} isWide={isWide} />);
      openMenu();
      expect(screen.queryByText(/LLM settings/)).not.toBeNull();
    });
  }
});

describe("narrow menu order", () => {
  // The menu is the only navigation at this width, so moving between views is
  // what it is mostly opened for. What the wide ☰ holds is one level down.
  const openMenu = () => fireEvent.click(screen.getAllByText("☰")[0]);
  const labels = () =>
    [...document.querySelectorAll("button")].map((b) => b.textContent.trim());

  it("opens on the views, with the settings behind one row at the top", () => {
    render(<AppHeader {...PROPS} isWide={false} />);
    openMenu();

    const idx = (needle) => labels().findIndex((l) => l.includes(needle));
    // Where the wide header keeps its ☰: first.
    expect(idx("Settings")).toBe(labels().indexOf("☰") + 1);
    for (const t of ["elicitJudgments", "graph", "clusters"]) {
      expect(idx(TAB_LABELS[t])).toBeGreaterThan(idx("Tour"));
    }
    // The workflow heads its section, ahead of the views it runs through.
    expect(idx("Start Workflow")).toBeLessThan(idx(TAB_LABELS.elicitJudgments));
    for (const later of ["Home", "Select Font", "Import", "Export"]) {
      expect(labels().some((l) => l.endsWith(later))).toBe(false);
    }
  });

  it("goes into the settings and back out again", () => {
    render(<AppHeader {...PROPS} isWide={false} />);
    openMenu();
    fireEvent.click(screen.getByText("Settings"));
    expect(screen.queryByText(TAB_LABELS.graph)).toBeNull();
    expect(screen.getByText("Home")).toBeTruthy();
    expect(screen.getByText("Export")).toBeTruthy();

    fireEvent.click(screen.getByText("Back"));
    expect(screen.getByText(TAB_LABELS.graph)).toBeTruthy();
    expect(screen.queryByText("Home")).toBeNull();
  });

  it("comes back on the views after closing", () => {
    render(<AppHeader {...PROPS} isWide={false} />);
    openMenu();
    fireEvent.click(screen.getByText("Settings"));
    openMenu(); // ☰ again closes it
    openMenu();
    expect(screen.getByText(TAB_LABELS.graph)).toBeTruthy();
  });
});

describe("narrow menu layout", () => {
  const openMenu = () => fireEvent.click(screen.getAllByText("☰")[0]);

  // The views are tiles, three or four to a line: as rows at a finger's
  // height the menu ran past the bottom of a phone.
  it("lays the views out as tiles, the current one marked", () => {
    render(<AppHeader {...PROPS} isWide={false} tab="history" />);
    openMenu();
    const grid = screen.getByText(TAB_LABELS.graph).parentElement;
    expect(grid.style.display).toBe("grid");
    expect(
      screen.getByText(TAB_LABELS.history).getAttribute("aria-current"),
    ).toBe("page");
    expect(
      screen.getByText(TAB_LABELS.graph).getAttribute("aria-current"),
    ).toBeNull();
  });

  it("adds the Duplicates view to Assist once there has been a merge", () => {
    render(<AppHeader {...PROPS} isWide={false} />);
    openMenu();
    expect(screen.queryByText("Duplicates")).toBeNull();
    cleanup();

    render(<AppHeader {...PROPS} hasMerged isWide={false} />);
    openMenu();
    // Its tile, named to fit one line: the tab bar's "Merge Elements" broke.
    const tile = screen.getByText("Duplicates");
    expect(tile.closest('[data-tutorial="menu-assist"]')).not.toBeNull();
  });

  // Rows used to carry their symbol three different ways — a bare glyph and a
  // space, a 20px box, or a 24px icon — so the labels started at three
  // different offsets down a single column. The Settings view is still one.
  it("opens every Settings row with the same icon box", () => {
    render(<AppHeader {...PROPS} isWide={false} />);
    openMenu();
    fireEvent.click(screen.getByText("Settings"));
    const rows = [...document.querySelectorAll("button")].filter(
      (b) => b.textContent.trim() !== "☰",
    );
    expect(rows.length).toBeGreaterThan(8);
    for (const row of rows) {
      expect(
        row.firstElementChild?.style.width,
        `"${row.textContent.trim()}" should lead with the shared icon box`,
      ).toBe("20px");
    }
  });
});

describe("the narrow Settings view", () => {
  // It is the wide ☰, row for row: a setting reachable on a desktop and not on
  // a phone is one the phone's reader never finds.
  const menuRows = () =>
    [
      ...document
        .querySelector('[data-tutorial="btn-home"]')
        .parentElement.querySelectorAll("button"),
    ]
      .map((b) => b.textContent.trim())
      .filter((l) => !l.endsWith("Back"));

  for (const backend of [false, true]) {
    it(`offers every row the wide ☰ does (${backend ? "with" : "without"} a backend)`, () => {
      flags.backend = backend;
      const props = {
        ...PROPS,
        hasExistingState: true,
        isSample: true,
        onPrepareMerge: noop,
        showProcessTags: true,
        setShowProcessTags: noop,
        onResetLayout: noop,
      };
      render(<AppHeader {...props} isWide />);
      fireEvent.click(screen.getByLabelText("Settings menu"));
      const wide = menuRows();
      cleanup();

      render(<AppHeader {...props} isWide={false} />);
      openSettings();
      expect(menuRows()).toEqual(wide);
      expect(wide.length).toBeGreaterThan(10);
    });
  }

  it("is where the tour opens the menu when it rings what is in it", () => {
    const at = (menu) => (
      <AppHeader {...PROPS} tourActive isWide={false} tourMenuOpen={menu} />
    );
    const shown = (id) => document.querySelector(`[data-tutorial="${id}"]`);
    const { rerender } = render(at(false));
    rerender(at("settings"));
    expect(shown("btn-llm")).not.toBeNull();
    expect(shown("menu-assist")).toBeNull();
    // And back to the views for a section that rings one of those.
    rerender(at(true));
    expect(shown("menu-assist")).not.toBeNull();
  });
});

describe("the two layouts agree", () => {
  // Compared per group, because the wide bar only ever shows the group the
  // current tab belongs to while the narrow menu lists them all at once.
  const groupOf = {
    analyze: {
      tab: "graph",
      labels: ["graph", "history", "clusters"],
    },
    assist: {
      tab: "elicitJudgments",
      labels: [
        "questionnaire",
        "elicitJudgments",
        "suggestPrinciples",
        "detectArguments",
        "suggestRelations",
      ],
    },
  };

  for (const [name, { tab, labels }] of Object.entries(groupOf)) {
    for (const overrides of [
      {},
      { hideNonEntailsRels: true },
      { model: "questionnaire" },
    ]) {
      it(`on the ${name} tabs for ${JSON.stringify(overrides)}`, () => {
        const inGroup = (offering) =>
          offering.filter((t) => labels.some((l) => TAB_LABELS[l] === t));

        const wide = inGroup(wideTabs({ ...overrides, tab }));
        cleanup();
        const narrow = inGroup(narrowTabs({ ...overrides, tab }));

        expect(narrow).toEqual(wide);
      });
    }
  }
});

describe("Import from text", () => {
  // A pasted map goes the way a picked .argdown file goes, but is read before
  // "replace?" is asked, so a reply that does not parse keeps the paste open.
  const MAP =
    "```argdown\n===\ntitle: Lying\n===\n\n[A]: Never lie. #principle\n```";
  const open = () => {
    fireEvent.click(screen.getByLabelText("Settings menu"));
    fireEvent.click(screen.getByText("Import from text"));
  };
  const paste = (text) =>
    fireEvent.change(screen.getByRole("textbox", { name: /Paste the reply/ }), {
      target: { value: text },
    });

  it("imports straight away when no process is open", async () => {
    const onImportFile = vi.fn(async () => {});
    render(<AppHeader {...PROPS} onImportFile={onImportFile} />);
    open();
    paste(MAP);
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    await vi.waitFor(() => expect(onImportFile).toHaveBeenCalled());
    expect(onImportFile.mock.calls[0][0].name).toBe("Lying.argdown");
    await vi.waitFor(() =>
      expect(screen.queryByText("Import from text")).toBeNull(),
    );
  });

  // The model writing the map, or the text it was handed, does not decide
  // which claims the reader holds, nor pass its claims off as the reader's; a
  // picked file, often their own, is read as it says.
  it("is read as a model's map, on import and on merge alike", async () => {
    const onImportFile = vi.fn(async () => {});
    const { unmount } = render(
      <AppHeader {...PROPS} onImportFile={onImportFile} />,
    );
    open();
    paste(MAP);
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    await vi.waitFor(() => expect(onImportFile).toHaveBeenCalled());
    expect(onImportFile.mock.calls[0][1]).toBe(PASTED_MAP_OPTIONS);
    unmount();

    const onPrepareMerge = vi.fn().mockResolvedValue(null);
    render(
      <AppHeader {...PROPS} hasExistingState onPrepareMerge={onPrepareMerge} />,
    );
    open();
    paste(MAP);
    fireEvent.click(
      screen.getByRole("radio", { name: "Merge into this process" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    await vi.waitFor(() => expect(onPrepareMerge).toHaveBeenCalled());
    expect(onPrepareMerge.mock.calls[0][1]).toBe(PASTED_MAP_OPTIONS);
  });

  it("asks before replacing an open process, and only once the map reads", async () => {
    const onImportFile = vi.fn(async () => {});
    render(
      <AppHeader {...PROPS} hasExistingState onImportFile={onImportFile} />,
    );
    open();
    paste("(1) [b]: Premise\n----\n");
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /syntax error/i,
    );
    expect(screen.queryByText("Replace session?")).toBeNull();

    paste(MAP);
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    fireEvent.click(await screen.findByRole("button", { name: "Replace" }));
    await vi.waitFor(() => expect(onImportFile).toHaveBeenCalled());
    expect(onImportFile.mock.calls[0][1]).toBe(PASTED_MAP_OPTIONS);
  });
});
