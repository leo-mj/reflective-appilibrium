import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { C } from "../constants/colors.js";
import { LLM_ENABLED } from "../config.js";
import { useStablePositions } from "../hooks/useStablePositions.js";
import { useIsWide, useWindowSize } from "../hooks/useWindowSize.js";
import { useCoarseDims } from "../hooks/useCoarseDims.js";
import { useSplitRatio } from "../hooks/useSplitRatio.js";
import {
  stateAtRound,
  linkableElements,
  currentRound,
  roundOfStep,
  withoutSuperseded,
  argumentRelationsOf,
  sortElementIds,
} from "../utils/stateUtils.js";
import { confidenceLabel } from "../utils/confidenceLabel.js";
import { pinsOf } from "../utils/pinUtils.js";
import { useREActions } from "../hooks/useREActions.js";
import { useAutosaveDraft } from "../hooks/useAutosaveDraft.js";
import {
  ADD_BAR_PRESETS,
  ASSIST_TABS,
  SIMULATE_TABS,
} from "../constants/tabConstants.jsx";
import {
  downloadMarkdown,
  exportSectionsFor,
} from "../utils/exportMarkdown.js";
import { downloadArgdown } from "../utils/exportArgdown.js";
import { statementViewOn } from "../utils/statementViewSetting.js";
import {
  completesIteration,
  nextPhaseEnabled,
  nextWorkflowPhase,
} from "../utils/workflowUtils.js";
import { AppHeader } from "./AppHeader.jsx";
import { TextPanel } from "./TextPanel.jsx";
import { GraphPanel } from "./GraphPanel.jsx";
import { GuidedTour } from "./tour/GuidedTour.jsx";
import { restoreAfterTour } from "./tour/tourHelpers.js";
import { sheetHeight } from "./tour/tourZ.js";
import { useTourResizing, useTourWidth } from "./tour/tourWidth.js";
import { EditModals } from "./user_edits/EditModals.jsx";
import { GroupModal } from "./user_edits/GroupModal.jsx";
import { AddBar } from "./user_edits/AddBar.jsx";
import { ModalShell } from "./user_edits/ModalShell.jsx";
import { UndoNotice } from "./UndoNotice.jsx";
import { LiveRegion } from "./LiveRegion.jsx";
import { useStepAnnouncer } from "../hooks/useStepAnnouncer.js";
import { DEFAULT_WEIGHTS } from "../constants/simulationWeights.js";

/**
 * What becomes of the process on screen when the tour leaves it for the demo,
 * said as it is. A reader's own process is autosaved as it is left, and the
 * demo that replaces it never is, so it is still offered back on the home page
 * — only its undo history goes. The demo and a questionnaire are never saved:
 * what was done in them is lost.
 */
function tourLeavesBehind(state, isSample) {
  if (state.model === "questionnaire") return "Your answers here are not kept.";
  if (isSample)
    return "Your changes to the demo are not kept: the tour starts it afresh.";
  const topic = state.topic || "Untitled";
  if (!state.elements.length)
    return `“${topic}” has nothing in it yet, so nothing of is saved.`;
  return `“${topic}” is kept in this browser: “Continue where you left off” on the home page brings it back, though not its undo history.`;
}
/**
 * @param {Object}   props
 * @param {Function} [props.onStartDemoTour] - Leaves this process for a fresh
 *   demo with the tour open, as the home page's "Guided tour" does.
 */
export default function REState({
  initialState,
  isSample,
  onHome,
  onReady,
  onStartDemoTour,
}) {
  // Graph, not the Assist panel: assist controls are gated on a backend, so in
  // a demo build the old default landed every visitor on dead buttons.
  const [tab, setTab] = useState(
    initialState.model === "questionnaire" ? "questionnaire" : "graph",
  );
  const [hiddenLegendKeys, setHiddenLegendKeys] = useState(new Set());
  const [showText, setShowText] = useState(true);
  // On by default: it carries the text panel's search, and hiding it behind a
  // menu item meant most people never found it.
  const [showTabNav, setShowTabNav] = useState(true);
  const [expandAllKey, setExpandAllKey] = useState(0);
  const [allExpanded, setAllExpanded] = useState(true);
  const [assistSidePanel, setAssistSidePanel] = useState("graph");
  const [historyRound, setHistoryRound] = useState(0);
  // What History's slider moves by. Held here because the text panel's Z-score
  // chart beside it follows the same choice.
  const [historyUnit, setHistoryUnit] = useState("step");
  const [workflowPhase, setWorkflowPhase] = useState(null);
  const [addBarCtrlChain, setAddBarCtrlChain] = useState(null);
  const [workflowLoops, setWorkflowLoops] = useState(0);
  const [hideNonEntailsRels, setHideNonEntailsRels] = useState(true);
  const [verifyArguments, setVerifyArguments] = useState(true);
  // On by default: a merge is asked for, and being able to tell the processes
  // apart afterwards is the point of the tags.
  const [showProcessTags, setShowProcessTags] = useState(true);
  // The home page's "Guided tour" sets this flag and then loads the demo,
  // so the tour opens on the state it describes rather than on the landing page.
  const [tourActive, setTourActive] = useState(() => {
    if (sessionStorage.getItem("startTour") === "1") {
      sessionStorage.removeItem("startTour");
      return true;
    }
    return false;
  });
  // What the wide tour wants on screen: its opening chapters read against a
  // bare graph, and bring the tab bar, the text panel and the ☰ menu back as
  // each becomes what the reader is being shown.
  const [tourChrome, setTourChrome] = useState({ chrome: true, text: true });
  // Whether the narrow tour's sheet is at its taller height, which is how much
  // of the bottom edge the app has to keep clear of it.
  const [tourExpanded, setTourExpanded] = useState(false);
  const [graphFocus, setGraphFocus] = useState(null);
  const focusSeq = useRef(0);
  // A new key on every call, so scrolling back to a section re-frames it even
  // though it names the same elements as last time.
  const focusGraph = useCallback((ids) => {
    focusSeq.current += 1;
    setGraphFocus({ key: focusSeq.current, ids });
  }, []);
  // The Simulate tab's preview of the position at the step being played:
  // `{ withdrawn, takenUp }` sets of ids, or null.
  const [equilibriumPreview, setEquilibriumPreview] = useState(null);
  const [weights, setWeights] = useState(DEFAULT_WEIGHTS);
  const weightsChanged =
    weights.account !== DEFAULT_WEIGHTS.account ||
    weights.systematicity !== DEFAULT_WEIGHTS.systematicity ||
    weights.faithfulness !== DEFAULT_WEIGHTS.faithfulness;
  // Pass null when weights are default so backend uses its own defaults.
  const effectiveWeights = weightsChanged ? weights : null;

  const {
    state,
    selected,
    selectedRel,
    recentlyAdded,
    recentlyAddedRel,
    handleSelectNode,
    handleSelectRel,
    editingEl,
    setEditingEl,
    handleEditSave,
    handleEditRequest,
    handleWithdrawRequest,
    handleWithdrawConfirm,
    handleRejectRequest,
    handleRejectConfirm,
    handleReinstateElement,
    withdrawingId,
    setWithdrawingId,
    rejectingId,
    setRejectingId,
    handleWithdrawRelRequest,
    handleReinstateRelation,
    handleDeleteRelationsByArgId,
    handleAddElement,
    handleReviseElementText,
    handleSetConfidence,
    handleRelationRevise,
    handleAddRelation,
    handleAddNewArgument,
    handleArgumentRevise,
    handleQuestionnaireSelectAnswer,
    handleRejectElements,
    handleWithholdElements,
    handleRejectRelations,
    handleSaveReview,
    handleDiscardReview,
    handleApplyRethonEquilibrium,
    handleImportFile,
    handlePrepareMerge,
    handleConfirmMerge,
    handleMergeElements,
    handleCreateGroup,
    handleToggleGroup,
    handleUngroup,
    handleRemoveFromGroup,
    handleSaveGroup,
    handleEditGroupRequest,
    editingGroup,
    setEditingGroup,
    handleUndo,
    canUndo,
    handleRedo,
    canRedo,
    handlePinNodes,
    handleResetLayout,
    handleCloseRound,
    canCloseRound,
  } = useREActions(initialState);

  // ── The undo notice ──────────────────────────────────────────────────────
  // A change made in place — on a card, or by a single press — announces
  // itself with an Undo (`UndoNotice`). It belongs to the step it made: at
  // any other step it goes, so its Undo cannot reach past it, and an edit that
  // changed nothing, making no step, never shows one.
  const [notice, setNotice] = useState(null);
  const noticeCount = useRef(0);
  const announce = (text) => {
    // Measured as it is raised: it stands across the top of the workspace.
    const r = rowRef.current?.getBoundingClientRect();
    setNotice({
      text,
      step: state.round + 1,
      key: ++noticeCount.current,
      anchor: r ? { top: r.top, left: r.left, width: r.width } : null,
    });
  };
  // Dropped in render rather than in an effect, as a stale pin is in Graph.
  if (notice && state.round !== notice.step) setNotice(null);
  // Every change said to a screen reader (`LiveRegion`), the notice's words
  // where there is one. Undo and redo say which they are as they are pressed,
  // and only when there is something to undo or redo, or the next change
  // would be told as one.
  const announcer = useStepAnnouncer(state, notice);
  const markStep = announcer.mark;
  const undo = useCallback(() => {
    if (!canUndo) return;
    markStep("undo");
    handleUndo();
  }, [canUndo, markStep, handleUndo]);
  const redo = useCallback(() => {
    if (!canRedo) return;
    markStep("redo");
    handleRedo();
  }, [canRedo, markStep, handleRedo]);
  /** How a notice names a relation: an argument by its premises. */
  const relationName = (rel) => {
    const argument = argumentRelationsOf(state.relations, rel);
    return argument
      ? `Argument ${argument
          .map((r) => r.from)
          .sort(sortElementIds)
          .join(", ")} → ${rel.to}`
      : `${rel.from} → ${rel.to}`;
  };
  const reviseText = (where, id, text) => {
    handleReviseElementText(id, text, `${id} was reworded by the user ${where}.`);
    announce(`${id} reworded`);
  };
  const setConfidence = (id, value) => {
    handleSetConfidence(id, value);
    announce(`${id}: confidence set to ${confidenceLabel(value).text}`);
  };
  /** An argument revised in its card's editor: one step, one notice. */
  const reviseArgument = (rel, form) => {
    const name = relationName(rel);
    const after = handleArgumentRevise(form, rel);
    announce(`${name} revised`);
    return after;
  };
  /** A relation revised in its card's editor: one step, one notice. */
  const reviseRelation = (rel, form) => {
    const after = handleRelationRevise(rel, form);
    announce(`${relationName(rel)} revised`);
    return after;
  };
  // An element's three states, in its card's words: Accept, Withhold, Reject.
  const withdrawElement = (id, reason) => {
    handleWithdrawConfirm(id, reason);
    announce(`${id} withheld`);
  };
  const rejectElement = (id, reason) => {
    handleRejectConfirm(id, reason);
    announce(`${id} rejected`);
  };
  const reinstateElement = (id) => {
    handleReinstateElement(id);
    announce(`${id} accepted`);
  };
  const withdrawRelation = (rel) => {
    handleWithdrawRelRequest(rel);
    announce(`${relationName(rel)} withdrawn`);
  };
  const reinstateRelation = (rel) => {
    handleReinstateRelation(rel);
    announce(`${relationName(rel)} reinstated`);
  };

  // Not the sample: it is a fixed demonstration anyone can reload from the home
  // page, and autosaving it would bury the visitor's own work under it. It can
  // still be edited, though, so the first edit brings up a notice that the
  // edits are not kept. Said once: the next change, or its close button, puts
  // it away for as long as the sample stays open. The state only changes by an
  // action, so being a different object is the test for a change. A
  // questionnaire is loaded as a sample too, and is left out: the notice speaks
  // of the demo.
  useAutosaveDraft(state, !isSample);
  // null until the first edit; then the state it appeared on; then "done".
  const [sampleNotice, setSampleNotice] = useState(null);
  if (isSample && state.model !== "questionnaire" && sampleNotice !== "done") {
    if (sampleNotice === null && state !== initialState) setSampleNotice(state);
    else if (sampleNotice !== null && state !== sampleNotice)
      setSampleNotice("done");
  }
  const showSampleNotice = sampleNotice !== "done" && sampleNotice === state;

  // The tour is written about the demo process and reads it off whatever is
  // on screen, so opened anywhere else it narrated the reader's own process as
  // "the demo". It runs in place only on the demo as it opened; from anywhere
  // else it leaves for a fresh demo, as from the home page — after saying what
  // becomes of the process left behind.
  const tourInPlace =
    isSample && state.model !== "questionnaire" && state === initialState;
  const [tourLeaving, setTourLeaving] = useState(false);
  // The header's ? opens the tour and, pressed while it runs, closes it — the
  // way its own Close does, putting back what it had moved.
  const requestTour = () => {
    if (tourActive) {
      restoreAfterTour({
        onSelectNode: handleSelectNode,
        onSetChrome: setTourChrome,
        onFocusGraph: focusGraph,
      });
      setTourActive(false);
    } else if (tourInPlace || !onStartDemoTour) setTourActive(true);
    else setTourLeaving(true);
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      // Never while typing: in a textarea these are the editor's own undo.
      if (e.target.tagName === "TEXTAREA" || e.target.tagName === "INPUT")
        return;

      // Escape lets go of the selection — an element, a relation, a group, and
      // with it any ctrl+click chain, which is only kept for the selection it
      // started from. Only an Escape nothing else wanted: a dialog or an open
      // dropdown stops its own, and the tour closes on it.
      if (e.key === "Escape" && !e.defaultPrevented && !tourActive) {
        handleSelectNode(() => null);
        return;
      }

      // Nor where something has answered the keys already: a card's editor
      // undoes its own changes, none of them a step yet.
      if (!(e.ctrlKey || e.metaKey) || e.defaultPrevented) return;

      // Ctrl/⌘+F goes to the text panel's search once nothing is selected:
      // Escape lets go of the selection first, which the reader asked for, so
      // the shortcut never pulls them out of the card they picked. Selected,
      // or with the search not on screen, it is the browser's find again.
      if (e.key.toLowerCase() === "f" && !e.shiftKey && !e.altKey) {
        const box = document.querySelector("[data-panel-search]");
        if (!selected && !selectedRel && box?.getClientRects().length) {
          e.preventDefault();
          box.focus();
          box.select();
        }
        return;
      }

      // Ctrl/Cmd+Shift+Z, and Ctrl+Y for the Windows habit.
      const isRedo =
        (e.key === "z" && e.shiftKey) || (e.key === "y" && !e.shiftKey);
      const isUndo = e.key === "z" && !e.shiftKey;

      if (isRedo) {
        e.preventDefault();
        redo();
      } else if (isUndo) {
        e.preventDefault();
        undo();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [undo, redo, handleSelectNode, tourActive, selected, selectedRel]);

  const dims = useWindowSize();
  // Through the hook rather than a comparison written out here: it is the app's
  // one definition of the wide layout, and what decides both whether the strip
  // is drawn and whether an assist tab carries the narrow layout's + instead.
  const isWide = useIsWide();
  // The same tour either way; what differs is where the screen has room for it.
  // Wide reads it down a column beside the graph, narrow along a sheet under
  // it, and the app pads itself by whichever edge it has given away.
  const wideTour = isWide && tourActive;
  const narrowTour = !isWide && tourActive;
  const tourSheetH = narrowTour ? sheetHeight(dims.h, tourExpanded) : 0;
  // Both from the tour's own store, so the room made for the column and the
  // column itself can never disagree — see the sheet's height above, which is
  // the same arrangement worked out from one function instead.
  const tourWidth = useTourWidth();
  const tourResizing = useTourResizing();
  const tourHidesChrome = wideTour && !tourChrome.chrome;
  // The add bar goes away with the rest of the chrome for the chapters that are
  // about reading the graph — except for the one section that is about adding
  // to it, which asks for it back and rings it.
  const showAddBar = !tourHidesChrome || tourChrome.addBar;
  const isAssistTab = ASSIST_TABS.includes(tab);
  const isSimulateTab = SIMULATE_TABS.includes(tab);
  const usesSidePanel = isAssistTab || isSimulateTab;
  // "graphFull" is "graph" with the workflow panel folded away, so the graph
  // takes the whole row. It is reached from the graph's own full-screen button
  // rather than the header's Text/Graph/Focus switch, which still reads "Graph".
  const sideGraphIsFull = usesSidePanel && assistSidePanel === "graphFull";
  const showingSideGraph =
    usesSidePanel && (assistSidePanel === "graph" || sideGraphIsFull);
  const hasSidePanel =
    isWide &&
    (usesSidePanel
      ? assistSidePanel !== "none" && assistSidePanel !== "focus"
      : showText);
  // Where the central divider sits, and how wide that leaves the panel left of
  // it. The left panel is the fixed one in every mode — the text in analyze
  // mode, the workflow panel on an assist tab — and whatever is right of the
  // line takes the rest. Fixing the right one on an assist tab put the line at
  // `100% − (1 − r)` there and at `r` in analyze mode: the same place on
  // paper, and a pixel apart once each was rounded and drawn.
  const {
    rowRef,
    ratio: splitRatio,
    panelWidth,
    dividerProps,
  } = useSplitRatio("left");

  /** The workspace row, inside the app's own 16px padding. */
  const rowW = dims.w - 32;
  // graphW must match the actual rendered width of the graph SVG so the force
  // simulation centres nodes in the visible area — hence the divider's own
  // width off the end, and the reader's split rather than an even one.
  // Focus mode keeps the same graphW as graph mode so switching between the two
  // doesn't restart the simulation and scramble node positions.
  const graphW = sideGraphIsFull
    ? rowW
    : hasSidePanel || (usesSidePanel && assistSidePanel === "focus")
      ? (1 - splitRatio) * rowW - 12
      : rowW;
  // Coarsened first: a phone's viewport height changes on its own, when the URL
  // bar collapses on a scroll or the keyboard comes up, and every one of those
  // would otherwise restart the simulation and drift the nodes under a view
  // that stays put. Rotations and panel toggles are far bigger and still land.
  const simDims = useCoarseDims({ w: graphW, h: dims.h * 0.8 });
  // Where the reader drops a node is kept on the state, so the export carries
  // it: see utils/pinUtils.js.
  const {
    positions,
    ready,
    drag: nodeDrag,
  } = useStablePositions(state, simDims, handlePinNodes);
  useEffect(() => {
    if (ready) onReady?.();
  }, [ready, onReady]);

  const startWorkflow = () => {
    setWorkflowPhase("elicitJudgments");
    setWorkflowLoops(0);
    setTab("elicitJudgments");
  };
  const stopWorkflow = () => {
    setWorkflowPhase(null);
    setWorkflowLoops(0);
  };
  const NON_ENTAILS_TYPES = ["supports", "conflicts", "undermines"];
  const effectiveHiddenKeys = hideNonEntailsRels
    ? new Set([...hiddenLegendKeys, ...NON_ENTAILS_TYPES])
    : hiddenLegendKeys;

  // Where pressing on goes, computed here and handed down rather than worked out
  // again in the button: the label and the destination have to be the same thing.
  const workflowNextPhase = nextWorkflowPhase(workflowPhase, {
    loops: workflowLoops,
    hideNonEntailsRels,
  });
  const advanceWorkflow = () => {
    // Counted on leaving the iteration's last phase, not on arriving at its
    // first — the review sits between the two, and an iteration the workflow
    // pauses to read must still count as one that happened.
    // It is also where a round closes: a round is an iteration of the method
    // (stateUtils, "Steps and rounds"), and this is the one place the app knows
    // an iteration is over.
    if (completesIteration(workflowPhase, hideNonEntailsRels)) {
      setWorkflowLoops((n) => n + 1);
      handleCloseRound();
    }
    setWorkflowPhase(workflowNextPhase);
    setTab(workflowNextPhase);
  };
  const workflowNextPhaseEnabled = nextPhaseEnabled(workflowPhase, state);

  const clusterSectionRef = useRef(null);
  const [scrollToRelationsKey, setScrollToRelationsKey] = useState(0);
  const scrollToRelations = () => {
    if (isWide) {
      if (usesSidePanel) setAssistSidePanel("text");
      else setShowText(true);
    } else setTab("text");
    setScrollToRelationsKey((k) => k + 1);
  };

  const handleSetTab = (t) => {
    setTab(t);
    if (t === "clusters" && isWide) {
      setShowText(true);
      requestAnimationFrame(() =>
        clusterSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        }),
      );
    }
  };

  // What the graphs and the text panel are drawn from. Hiding the merge tags
  // hides the record they are drawn from — every surface reads it through
  // `processesOf`, so they all go together — while edits, the autosave and the
  // export keep working from `state` itself, where the record stays intact.
  const viewState = useMemo(() => {
    if (showProcessTags || !state.processes) return state;
    const { processes: _hidden, ...rest } = state;
    return rest;
  }, [state, showProcessTags]);
  const hasMerged = (state.processes?.length ?? 0) > 0;

  // Without the premise links revisions of arguments replaced: they are the
  // record, not the position. History keeps them — `viewState` — and hides
  // each from the step it was replaced (stateUtils, isSupersededAt).
  const presentState = useMemo(() => withoutSuperseded(viewState), [viewState]);

  const textState =
    tab === "history" ? stateAtRound(viewState, historyRound) : presentState;
  // The text panel's search, held here so the graph can show what it finds.
  const [search, setSearch] = useState("");

  // Props shared by both the assist-side and analyze-mode TextPanel instances.
  // While the tour is running it says whether the text panel belongs on screen.
  // It overrides what is rendered rather than `showText` itself: `showText`
  // feeds `graphW`, and moving that would restart the force simulation — the
  // graph would re-settle under the reader at every second section.
  const showingTextPanel = isWide
    ? usesSidePanel
      ? assistSidePanel === "text"
      : wideTour
        ? tourChrome.text
        : showText
    : tab === "text";
  const textPanelProps = {
    search,
    onSearch: setSearch,
    // What History's round-by-round scores are worked out over: every round,
    // whichever one the panel is showing.
    wholeProcess: viewState,
    isWide,
    clusterSectionRef,
    scrollToRelationsKey,
    state: textState,
    hiddenLegendKeys: effectiveHiddenKeys,
    hideNonEntailsRels,
    weights: effectiveWeights,
    selected,
    onSelect: handleSelectNode,
    selectedRel,
    onSelectRel: handleSelectRel,
    onEditRequest: handleEditRequest,
    // A statement reworded by clicking into it. Not on the History tab, whose
    // panel is a past step: the wording on screen is not the element's own.
    onReviseText:
      tab === "history"
        ? null
        : (id, text) => reviseText("in the text panel", id, text),
    onSetConfidence: tab === "history" ? null : setConfidence,
    // Relations and arguments are revised on their own cards. Not on
    // History, as above.
    onReviseRelation: tab === "history" ? null : reviseRelation,
    onReviseArgument: tab === "history" ? null : reviseArgument,
    onWithdrawRequest: handleWithdrawRequest,
    onRejectRequest: handleRejectRequest,
    onReinstate: reinstateElement,
    onWithdrawRelRequest: withdrawRelation,
    onReinstateRel: reinstateRelation,
    onAddElement: handleAddElement,
    onAddRelation: handleAddRelation,
    onAddNewArgument: handleAddNewArgument,
    // The panel is where a collapsed group's members are still spelled out, so
    // it gets the same handles the canvas chips have.
    onToggleGroup: handleToggleGroup,
    onEditGroupRequest: handleEditGroupRequest,
    onUngroup: handleUngroup,
    onRemoveFromGroup: handleRemoveFromGroup,
    recentlyAdded,
    recentlyAddedRel,
    showTabNav,
    expandAllKey,
    allExpanded,
    showZScores: tab === "history",
    // Present only while the history slider is driving the panel, so the text
    // makes clear it is a past round rather than the live state.
    historyView:
      tab === "history"
        ? {
            round: historyRound,
            maxRound: state.round,
            inRound: roundOfStep(state, historyRound),
            unit: historyUnit,
          }
        : null,
  };

  const graphPanelCommonProps = {
    // What the text panel's search finds lights up on the graph — only while
    // the panel is there to show the query and clear it. Full screen, a graph
    // still filtered by a search nobody can see is a graph that looks broken.
    search: showingTextPanel ? search : "",
    state: presentState,
    // History's own: every link, each shown until the step it was replaced.
    historyState: viewState,
    // From the state itself: the Merge tab needs the process record whether or
    // not the tags drawn from it are showing.
    processes: state.processes ?? [],
    onMergeElements: handleMergeElements,
    positions,
    nodeDrag,
    hiddenLegendKeys: effectiveHiddenKeys,
    setHiddenLegendKeys,
    selected,
    onSelect: handleSelectNode,
    selectedRel,
    onSelectRel: handleSelectRel,
    onAddElement: handleAddElement,
    onReviseElementText: handleReviseElementText,
    onReviseCardText: (id, text) =>
      reviseText("on the graph's element card", id, text),
    onSetConfidence: setConfidence,
    // Let the graph offer the same per-element actions as the text tab.
    onEditRequest: handleEditRequest,
    onWithdrawRequest: handleWithdrawRequest,
    onRejectRequest: handleRejectRequest,
    onReinstate: reinstateElement,
    onAddRelation: handleAddRelation,
    onAddNewArgument: handleAddNewArgument,
    onDeleteRelationsByArgId: handleDeleteRelationsByArgId,
    onQuestionnaireSelectAnswer: handleQuestionnaireSelectAnswer,
    recentlyAdded,
    onScrollToRelations: scrollToRelations,
    onRejectElements: handleRejectElements,
    onWithholdElements: handleWithholdElements,
    onRejectRelations: handleRejectRelations,
    onSaveReview: handleSaveReview,
    onDiscardReview: handleDiscardReview,
    onApplyRethonEquilibrium: handleApplyRethonEquilibrium,
    weights: effectiveWeights,
    // Set in the Simulate tab alone, beside the result they steer. They used
    // to be in the ☰ menu too, as a second way to the same state.
    weightControl: {
      weights,
      weightsChanged,
      onWeightsChange: setWeights,
      onResetWeights: () => setWeights(DEFAULT_WEIGHTS),
    },
    equilibriumPreview: tab === "simulateRethon" ? equilibriumPreview : null,
    onSetEquilibriumPreview: setEquilibriumPreview,
    onRoundChange: setHistoryRound,
    historyUnit,
    onHistoryUnitChange: setHistoryUnit,
    focus: graphFocus,
    isWide,
    onCtrlChainSelect: setAddBarCtrlChain,
    onCreateGroup: handleCreateGroup,
    onToggleGroup: handleToggleGroup,
    onUngroup: handleUngroup,
    onEditGroupRequest: handleEditGroupRequest,
    ready,
    isSample,
    hideNonEntailsRels,
    verifyArguments,
    // What an empty graph says: the whole guide, unless the text panel is
    // beside it carrying that already — a second copy side by side would only
    // be the same paragraph twice. See EmptyProcessGuide.
    emptyGuide: showingTextPanel ? "brief" : "full",
  };

  // The panel the tab is about: the graph, history or cluster view in analyze
  // mode, the workflow panel on an assist or simulate tab.
  const mainShown = usesSidePanel ? !sideGraphIsFull : isWide || tab !== "text";

  // Only ever between two panels: a boundary with nothing on the far side of it
  // is a line the reader cannot move and should not be looking for.
  const showDivider =
    isWide && mainShown && (showingSideGraph || showingTextPanel);

  // The workflow panel, left of the divider on an assist or simulate tab —
  // at the divider's width when there is one, the whole row when not.
  const workflowPanel = usesSidePanel && mainShown && (
    <div
      style={{
        minWidth: 0,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        ...(showDivider ? { width: panelWidth, flexShrink: 0 } : { flex: 1 }),
      }}
    >
      <GraphPanel
        {...graphPanelCommonProps}
        tab={tab}
        workflowPhase={workflowPhase}
        workflowNextPhase={workflowNextPhase}
        onAdvanceWorkflow={advanceWorkflow}
        nextPhaseIsEnabled={workflowNextPhaseEnabled}
        isFullscreen={!showingTextPanel}
        onToggleFullscreen={null}
        fullscreenHides="text panel"
      />
    </div>
  );

  // The graph, right of the divider in both modes: the analyze tab's own view,
  // or an assist tab's companion. **One element for both**, in one place in
  // the tree, so that changing between an analyze and an assist tab keeps the
  // same canvas mounted — pan, zoom, framing and all. Two elements, one per
  // mode, remounted the graph at every such change, and it flashed as it
  // re-fitted a view nobody had asked to move. Its box is the same in both,
  // too — what the divider leaves — so the canvas does not move either.
  const graphShown = usesSidePanel ? isWide && showingSideGraph : mainShown;
  const graphPanel = graphShown && (
    <div
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
      }}
    >
      {usesSidePanel ? (
        <GraphPanel
          {...graphPanelCommonProps}
          tab="graph"
          workflowPhase={null}
          workflowNextPhase={null}
          onAdvanceWorkflow={null}
          nextPhaseIsEnabled={false}
          isFullscreen={sideGraphIsFull}
          onToggleFullscreen={() =>
            setAssistSidePanel(sideGraphIsFull ? "graph" : "graphFull")
          }
          fullscreenHides={isSimulateTab ? "simulation panel" : "assist panel"}
        />
      ) : (
        <GraphPanel
          {...graphPanelCommonProps}
          tab={tab}
          workflowPhase={workflowPhase}
          workflowNextPhase={workflowNextPhase}
          onAdvanceWorkflow={advanceWorkflow}
          nextPhaseIsEnabled={workflowNextPhaseEnabled}
          isFullscreen={!showingTextPanel}
          // Here it is the text panel that folds away. When narrow the text is
          // a tab of its own, with nothing beside it to reclaim.
          onToggleFullscreen={isWide ? () => setShowText((s) => !s) : null}
          fullscreenHides="text panel"
          // A node clicked shows its element in the text panel, brought back
          // beside the graph if it was folded away. Not when narrow, where the
          // panel would replace the graph: the graph pins its card instead.
          // Nor during the tour, which decides itself whether the panel is on
          // screen — a click there would bring out nothing.
          onShowInText={isWide && !wideTour ? () => setShowText(true) : null}
        />
      )}
    </div>
  );

  // It carries the boundary itself, which is why neither panel draws one on the
  // edge they share: two lines twelve pixels apart read as a gutter with
  // something wrong in it. The span inside is the line; the box around it is
  // what the pointer has to hit. See {@link module:hooks/useSplitRatio}.
  const divider = showDivider && (
    <div {...dividerProps}>
      <span className="split-divider-line" />
    </div>
  );

  return (
    // <main>, not <div>: this is the app's one main landmark, which lets
    // assistive tech skip straight to it. Purely semantic — a block container
    // either way, so nothing about the layout changes.
    <main
      style={{
        background: C.bg,
        color: C.text,
        // dvh, not vh: on a phone `100vh` means the viewport with the URL bar
        // hidden, so the app is drawn 60–90px taller than the screen and its
        // bottom edge — the add bar, the foot of the graph — sits underneath
        // the browser's own chrome. dvh is whatever is actually visible.
        height: "100dvh",
        // Nothing in the app is read by scrolling sideways — the graph is
        // panned inside its own canvas, which is a transform rather than a
        // scroll — so a horizontal scrollbar on the page is always a row that
        // has failed to wrap, and it takes the whole layout with it: everything
        // else shifts left while the reader chases it. Wrapping is the fix
        // wherever one turns up; this is the backstop, and it says out loud
        // that the axis is not one the app offers.
        //
        // `hidden` rather than the `clip` that says it better — `clip` is not a
        // scroll port, which is exactly what is wanted here — because an engine
        // that does not know `clip` drops the declaration and leaves the axis
        // scrolling, which is the one outcome this line exists to prevent. The
        // cost is that the block axis blockifies to `auto` and this becomes a
        // scroll container: nothing to scroll while the layout holds, since the
        // workspace gives up its height to whatever else needs it and the add
        // bar is capped, and an internal scrollbar rather than a displaced page
        // if it ever does not. Fixed elements — the pickers' portalled lists,
        // the tour — are not clipped by either.
        overflowX: "hidden",
        display: "flex",
        flexDirection: "column",
        padding: 16,
        // The tour is fixed to one edge — the left on a wide screen, the bottom
        // on a narrow one. Padding the app by what it takes keeps everything it
        // points at, and the graph it is read against, out from under it.
        paddingLeft: wideTour ? tourWidth + 16 : 16,
        paddingBottom: narrowTour ? tourSheetH + 16 : 16,
        opacity: ready ? 1 : 0,
        // The eased padding is for the tour appearing and going away. It is
        // wrong for one being dragged: the column would follow the pointer with
        // the app trailing a third of a second behind it, which reads as the
        // two having come apart.
        transition: tourResizing
          ? "opacity 0.6s ease"
          : "opacity 0.6s ease, padding-left 0.35s ease, padding-bottom 0.3s ease",
      }}
    >
      {!LLM_ENABLED && (
        <div
          style={{
            background: C.panel,
            borderBottom: `1px solid ${C.border}`,
            color: C.dim,
            fontSize: 11,
            textAlign: "center",
            padding: "6px 16px",
            margin: "-16px -16px 12px -16px",
          }}
        >
          {isSample
            ? "No LLM API connection — pre-set examples shown in the Assist Tabs"
            : "No LLM API connection — AI-assistance is disabled, but you can still manually use the app"}
        </div>
      )}
      <AppHeader
        round={currentRound(state)}
        step={state.round}
        onCloseRound={handleCloseRound}
        canCloseRound={canCloseRound}
        topic={state.topic}
        model={state.model}
        tab={tab}
        setTab={handleSetTab}
        assistSidePanel={assistSidePanel}
        setAssistSidePanel={setAssistSidePanel}
        onDownload={(sections) =>
          downloadMarkdown(state, positions, sections, {
            // The graph section follows the Graph tab's statement view.
            statements: statementViewOn(),
          })
        }
        exportSections={exportSectionsFor(state)}
        onDownloadArgdown={() => downloadArgdown(state)}
        onImportFile={handleImportFile}
        onPrepareMerge={handlePrepareMerge}
        onConfirmMerge={handleConfirmMerge}
        isSample={isSample}
        showSampleNotice={showSampleNotice}
        onDismissSampleNotice={() => setSampleNotice("done")}
        hasExistingState={state.elements.length > 0}
        onHome={onHome}
        isWide={isWide}
        workflowPhase={workflowPhase}
        workflowLoops={workflowLoops}
        onStartWorkflow={startWorkflow}
        onStopWorkflow={stopWorkflow}
        onUndo={undo}
        canUndo={canUndo}
        onRedo={redo}
        canRedo={canRedo}
        showTabNav={showTabNav}
        setShowTabNav={setShowTabNav}
        allExpanded={allExpanded}
        onExpandAll={() => {
          setAllExpanded((v) => !v);
          setExpandAllKey((k) => k + 1);
        }}
        hideNonEntailsRels={hideNonEntailsRels}
        setHideNonEntailsRels={setHideNonEntailsRels}
        showProcessTags={hasMerged ? showProcessTags : null}
        setShowProcessTags={setShowProcessTags}
        onResetLayout={
          Object.keys(pinsOf(state)).length ? handleResetLayout : null
        }
        hasMerged={hasMerged}
        verifyArguments={verifyArguments}
        setVerifyArguments={setVerifyArguments}
        tourActive={tourActive}
        onStartTour={requestTour}
        hideTabBar={tourHidesChrome}
        tourMenuOpen={tourActive ? (tourChrome.menu ?? false) : false}
      />

      <section
        ref={rowRef}
        aria-label="Reflective equilibrium workspace"
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: isWide ? "row" : "column",
          // The divider stands in for the gap rather than sitting inside one:
          // an easier target to hit must not cost the panels any width, and a
          // draggable line with dead space either side of it is a line the
          // pointer keeps missing.
          gap: showDivider ? 0 : 12,
        }}
      >
        {/* Order matters. Analyze reads left to right — the text beside the
            graph. An assist or simulate tab is the thing being worked in, so it
            is anchored to the left edge and whatever accompanies it, graph or
            text, sits to its right; that keeps the tab still while the header's
            Graph/Text switch changes what is beside it. The graph is right of
            the divider either way, which is what lets it be one slot here that
            both modes share — see `graphPanel`. The text panel takes a slot on
            each side instead, so the order a keyboard reaches things in is the
            order they are drawn in. */}
        {showingTextPanel && !usesSidePanel && (
          <TextPanel {...textPanelProps} side="left" width={panelWidth} />
        )}
        {workflowPanel}
        {divider}
        {graphPanel}
        {showingTextPanel && usesSidePanel && (
          <TextPanel {...textPanelProps} side="right" />
        )}
      </section>

      {/* Under every tab, not only the analyze ones. The assist tabs used to
          carry a cut-down panel each, so the way in by hand changed shape — and
          moved — at every step of the workflow; one strip that stays put across
          a tab change is both tidier and the fuller form. What the panels knew
          and the strip did not is which kind of thing their tab was about, and
          that is what the preset carries. Simulate is handed none: like the
          analyze tabs it has no view on what is about to be added, so the bar
          keeps whatever it was left on. */}
      {isWide && showAddBar && (
        <AddBar
          elements={linkableElements(state.elements)}
          relations={state.relations}
          onAddElement={handleAddElement}
          onAddRelation={handleAddRelation}
          onAddNewArgument={handleAddNewArgument}
          selected={selected}
          ctrlChain={addBarCtrlChain}
          hideNonEntailsRels={hideNonEntailsRels}
          preset={ADD_BAR_PRESETS[tab] ?? null}
        />
      )}

      {/* After the header, so the tour's own headings never come before the
          page's h1 in the reading order. */}
      <GuidedTour
        active={tourActive}
        state={state}
        isSample={isSample}
        hideNonEntailsRels={hideNonEntailsRels}
        onClose={() => setTourActive(false)}
        onSetTab={handleSetTab}
        onSelectNode={handleSelectNode}
        onSelectRel={handleSelectRel}
        onSetChrome={setTourChrome}
        onFocusGraph={focusGraph}
        layout={isWide ? "column" : "sheet"}
        onExpandChange={setTourExpanded}
      />

      {tourLeaving && (
        <ModalShell
          title="Open the tour on the demo?"
          subtitle="The tour walks through the demo process, so it leaves this one."
          onCancel={() => setTourLeaving(false)}
          onSave={onStartDemoTour}
          saveLabel="Open the tour"
        >
          <p
            style={{
              fontSize: 12,
              lineHeight: 1.6,
              color: C.text,
              margin: "0 0 20px",
            }}
          >
            {tourLeavesBehind(state, isSample)}
          </p>
        </ModalShell>
      )}

      {editingGroup && (
        <GroupModal
          group={editingGroup === "new" ? null : editingGroup}
          elements={linkableElements(state.elements)}
          groups={state.groups ?? []}
          onSave={handleSaveGroup}
          onCancel={() => setEditingGroup(null)}
        />
      )}

      <EditModals
        editingEl={editingEl}
        setEditingEl={setEditingEl}
        onEditSave={handleEditSave}
        round={state.round}
        withdrawingId={withdrawingId}
        onWithdrawConfirm={withdrawElement}
        onWithdrawCancel={() => setWithdrawingId(null)}
        rejectingId={rejectingId}
        onRejectConfirm={rejectElement}
        onRejectCancel={() => setRejectingId(null)}
      />

      {notice && state.round === notice.step && (
        <UndoNotice
          notice={notice}
          anchor={notice.anchor}
          onUndo={() => {
            setNotice(null);
            undo();
          }}
          onClose={() => setNotice(null)}
        />
      )}
      <LiveRegion message={announcer.message} />
    </main>
  );
}
