/**
 * @fileoverview Scrollable text panel showing the full RE state in readable form.
 * @module components/TextTab
 */

import { useState, useRef, useEffect, useMemo } from "react";
import { scorePerRound } from "../utils/simulateRethonClient.js";
import { useWithdrawalDeltas } from "../hooks/useWithdrawalDeltas.js";
import { RoundScoresChart } from "./graphs_shared/RoundScoresChart.jsx";
import {
  ARGUMENT_RELATION_TYPES,
  linkableElements,
} from "../utils/stateUtils.js";
import { BACKEND_ENABLED } from "../config.js";
import { C } from "../constants/colors.js";
import { groupsOf } from "../utils/groupUtils.js";
import { useTextTabData } from "../hooks/useTextTabData.js";
import { useActiveSection } from "../hooks/useActiveSection.js";
import { Ctx } from "./text_panel/TextTabContext.js";
import { linkCardKey, useCardEditing } from "./text_panel/cardEditing.js";
import {
  CardFocusCtx,
  cardKey,
  cardsIn,
  useCardFocus,
} from "./text_panel/cardFocus.js";
import {
  ArgumentCard,
  ElementCard,
  RelationCard,
  SectionHeader,
} from "./text_panel/TextTabCards.jsx";
import {
  HighlightedSection,
  SectionListing,
} from "./text_panel/TextTabSections.jsx";
import { GroupSection } from "./text_panel/TextTabGroupSection.jsx";
import { NavBar } from "./text_panel/TextTabNavBar.jsx";
import { HistoryRoundBanner } from "./text_panel/TextTabPrimitives.jsx";
import { CoherenceSection } from "./text_panel/CoherenceSection.jsx";
import { LogSection } from "./text_panel/LogSection.jsx";
import { MobileAddButton } from "./text_panel/MobileAddButton.jsx";
import { EmptyProcessGuide } from "./EmptyProcessGuide.jsx";
import { roundStops } from "../utils/stateUtils.js";

/**
 * The per-step scores the server returns, as History's slider counts them: as
 * they are by step, or one point per round — the score at its last step —
 * numbered by round (stateUtils, "Steps and rounds").
 *
 * @returns {{ roundScores: Array, snappedRound: number, unitLabel: string }}
 */
function chartInUnit(stepScores, process, step, unit) {
  if (unit !== "round")
    return { roundScores: stepScores, snappedRound: step, unitLabel: "Step" };
  const stops = roundStops(process);
  const byStep = new Map(stepScores.map((s) => [s.round, s.scores]));
  let snapped = 0;
  stops.forEach((stop, i) => {
    if (stop <= step) snapped = i;
  });
  return {
    roundScores: stops
      .slice(1)
      .map((stop, i) => ({ round: i + 1, scores: byStep.get(stop) ?? null })),
    snappedRound: snapped,
    unitLabel: "Round",
  };
}

// ─── Module-level constants ───────────────────────────────────────────────────
/**
 * Bottom padding on the scrolling list, in px.
 *
 * The "↑ Top" button floats over the list at `bottom: 10` and stands about 26px
 * tall, so this has to exceed 36 for a card never to be laid out under it.
 */
const TOP_BUTTON_CLEARANCE = 48;

/** How far down the list must be scrolled before "↑ Top" has anything to do. */
const TOP_BUTTON_AT = 200;

const DEFAULT_COLLAPSED_SECTIONS = {
  judgments: false,
  principles: true,
  theories: true,
  arguments: true,
  relations: true,
  groups: true,
  coherence: true,
  log: true,
};

/**
 * Static nav config: keys and labels only. Counts/visibility computed at
 * runtime. `name` spells out the abbreviated labels for the accessible name —
 * "J" reads as the letter, which says nothing about where the pill goes.
 *
 * Letters for the three element types only, being the prefixes of the ids the
 * reader sees on every node and card. Every other section is a word: "G", "C"
 * and "L" explained themselves only in a hover tooltip, and a finger has no
 * hover. The pills are drawn at wide widths only, where the words fit.
 */
const NAV_SECTIONS = [
  { key: "judgments", label: "J", name: "judgments" },
  { key: "principles", label: "P", name: "principles" },
  { key: "theories", label: "T", name: "theories" },
  // Cut to fit the bar; the name keeps the word for a screen reader.
  { key: "arguments", label: "Args", name: "arguments" },
  { key: "relations", label: "Relations", name: "relations" },
  // The user's own filing, before the analysis of it.
  { key: "groups", label: "Groups", name: "groups" },
  // One pill, because it is one section: tensions, orphans and clusters are
  // all answers to how the commitments hang together. It used to be two — "!"
  // for the findings and "C" for the clusters — which split the question.
  { key: "coherence", label: "Coherence", name: "coherence" },
  { key: "log", label: "Log", name: "log" },
];

/** The arguments' pill, which the relations section takes when it holds the
 * arguments alone. */
const ARGUMENTS_PILL = NAV_SECTIONS.find((s) => s.key === "arguments").label;

// ─── TextTab ──────────────────────────────────────────────────────────────────

/** Scrollable text panel rendering the full RE state as structured prose. */
export function TextTab({
  state,
  hiddenLegendKeys,
  selected,
  onSelect,
  selectedRel,
  onSelectRel,
  onEditRequest,
  onReviseText = null,
  onSetConfidence = null,
  onReviseRelation = null,
  onReviseArgument = null,
  onWithdrawRequest,
  onRejectRequest,
  onWithdrawRelRequest,
  onReinstate,
  onReinstateRel,
  onAddElement,
  onAddRelation,
  onAddNewArgument,
  onToggleGroup,
  onEditGroupRequest,
  onUngroup,
  onRemoveFromGroup,
  isWide,
  clusterSectionRef,
  scrollToRelationsKey,
  showTabNav,
  recentlyAdded,
  recentlyAddedRel,
  expandAllKey,
  allExpanded,
  hideNonEntailsRels,
  weights,
  showZScores = false,
  historyView = null,
  search: searchProp,
  onSearch,
  wholeProcess = null,
}) {
  // ── Refs ────────────────────────────────────────────────────────────────
  /** Whether the list is far enough down for "↑ Top" to be worth showing. */
  const [scrolledDown, setScrolledDown] = useState(false);
  const scrollRef = useRef(null);
  const refJudgments = useRef(null);
  const refPrinciples = useRef(null);
  const refTheories = useRef(null);
  const refArguments = useRef(null);
  const refRelations = useRef(null);
  const refGroups = useRef(null);
  const refLog = useRef(null);

  // ── State ───────────────────────────────────────────────────────────────
  // Held by `REState` when it gives one, so the graph beside the panel can
  // light up what the search finds; held here otherwise.
  const [ownSearch, setOwnSearch] = useState("");
  const search = searchProp ?? ownSearch;
  const setSearch = onSearch ?? setOwnSearch;
  const [collapsed, setCollapsed] = useState(DEFAULT_COLLAPSED_SECTIONS);
  // The scores under each card's "If withdrawn", shared with the card a click
  // on a node pins over the graph.
  const {
    deltas: withdrawalDeltas,
    scale: deltaScale,
    updating: withdrawalUpdating,
  } = useWithdrawalDeltas(state, weights);

  const [roundScores, setRoundScores] = useState(null);
  const [roundScoresLoading, setRoundScoresLoading] = useState(false);

  const loadRoundScores = () => {
    if (!BACKEND_ENABLED || roundScoresLoading) return;
    setRoundScoresLoading(true);
    // The whole process, not the round being played: `state` is History's
    // projection, which on arrival is round 0 with nothing in it — a request
    // the server refuses — and later holds only the rounds up to the one on
    // screen. The chart marks that round itself, and dims the ones after it.
    scorePerRound(wholeProcess ?? state)
      .then((data) => setRoundScores(data.round_scores))
      .catch(() => {})
      .finally(() => setRoundScoresLoading(false));
  };

  const toggle = (key) =>
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  const isCollapsed = (key) => (search ? false : !!collapsed[key]);

  useEffect(() => {
    if (expandAllKey > 0)
      requestAnimationFrame(() =>
        setCollapsed(
          Object.fromEntries(
            Object.keys(DEFAULT_COLLAPSED_SECTIONS).map((k) => [
              k,
              !allExpanded,
            ]),
          ),
        ),
      );
  }, [expandAllKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Derived data ─────────────────────────────────────────────────────────
  const {
    pCovers,
    badgeColor,
    badgeFill,
    badgeTextColor,
    displayEls,
    displayRels,
    highlightedIds,
    selectedEls,
    selectedGroup,
    neighbourEls,
    restEls,
    hlRels,
    restRels,
    coherence,
    hasCoherence,
    clusters,
    clusterCount,
    pinnedEl,
    pinnedRel,
    pinnedArgRels,
  } = useTextTabData({
    state,
    hiddenLegendKeys,
    selected,
    selectedRel,
    recentlyAdded,
    recentlyAddedRel,
    search,
    hideNonEntailsRels,
  });

  const groups = groupsOf(state);

  // ── Navigation ───────────────────────────────────────────────────────────
  // Stable, so useActiveSection can key its scroll listener on it.
  const sectionRefs = useMemo(
    () => ({
      judgments: refJudgments,
      principles: refPrinciples,
      theories: refTheories,
      arguments: refArguments,
      relations: refRelations,
      groups: refGroups,
      // The merged section is what the Clusters tab scrolls to, so it keeps
      // the ref that used to be the clusters section's.
      coherence: clusterSectionRef,
      log: refLog,
    }),
    [clusterSectionRef],
  );

  const navigateTo = (key) => {
    setCollapsed((prev) => ({ ...prev, [key]: false }));
    requestAnimationFrame(() =>
      sectionRefs[key].current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      }),
    );
  };

  useEffect(() => {
    if (scrollToRelationsKey > 0)
      requestAnimationFrame(() => navigateTo("relations"));
  }, [scrollToRelationsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // A selection rebuilds the list with what was selected at the top — the
  // card, its neighbours, its relations — but the list kept its scroll, so a
  // card picked well down the panel left the reader looking at the faded "All
  // elements" instead. So the panel goes to the top whenever the selection
  // changes, and on letting go comes back to where the reader had scrolled,
  // since the list they were reading is what returns.
  const scrollBeforeSelection = useRef(null);
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const behavior = window.matchMedia?.("(prefers-reduced-motion: reduce)")
      ?.matches
      ? "auto"
      : "smooth";
    if (selected || selectedRel) {
      if (scrollBeforeSelection.current === null)
        scrollBeforeSelection.current = box.scrollTop;
      box.scrollTo({ top: 0, behavior });
    } else if (scrollBeforeSelection.current !== null) {
      const top = scrollBeforeSelection.current;
      scrollBeforeSelection.current = null;
      // After the list is back, or there is nothing yet to scroll to.
      requestAnimationFrame(() => box.scrollTo({ top, behavior: "auto" }));
    }
  }, [selected, selectedRel]);

  const activeSection = useActiveSection(sectionRefs, scrollRef);

  // Which card is open as its editor, held here so the editor outlives the
  // card a rebuild replaces (cardEditing.js).
  const cardEditing = useCardEditing(state.relations);
  // The card "Just added" shows, while it is shown: a second card for its
  // item, which the editor stays off unless it was opened there.
  const addedCardKey =
    !highlightedIds && pinnedRel ? linkCardKey(pinnedRel) : null;

  // The cards as one list for the keyboard: one Tab stop, the arrows between
  // cards, and the focus kept on a card that selecting moves (cardFocus.js).
  // Until the reader has been on a card, the stop is the selection's.
  const listRef = useRef(null);
  const cardFocus = useCardFocus(
    listRef,
    selected
      ? cardKey.element(selected)
      : selectedRel
        ? linkCardKey(selectedRel)
        : null,
    // An arrow that reaches a folded section opens it.
    (key) => setCollapsed((prev) => ({ ...prev, [key]: false })),
  );

  // ── Nav bar items ─────────────────────────────────────────────────────────
  // Split relations into argument groups (entails/precludes with a shared
  // argumentId) and plain relations, so each gets its own section + count.
  const argIds = new Set();
  let plainRelCount = 0;
  for (const r of displayRels) {
    if (ARGUMENT_RELATION_TYPES.has(r.type) && r.argumentId)
      argIds.add(r.argumentId);
    else plainRelCount++;
  }
  const argumentCount = argIds.size;
  const sectionMeta = {
    judgments: {
      count: displayEls.filter((e) => e.type === "judgment").length,
      show: !highlightedIds,
    },
    principles: {
      count: displayEls.filter((e) => e.type === "principle").length,
      show: !highlightedIds,
    },
    theories: {
      count: displayEls.filter((e) => e.type === "theory").length,
      show: !highlightedIds,
    },
    // In "hide non-entails" mode the single relations section is relabeled
    // "Arguments"; the dedicated arguments nav entry only appears when all
    // relations are shown.
    arguments: {
      count: argumentCount,
      show: !highlightedIds && !hideNonEntailsRels && argumentCount > 0,
    },
    relations: {
      count: hideNonEntailsRels ? argumentCount + plainRelCount : plainRelCount,
      show:
        !highlightedIds &&
        (hideNonEntailsRels ? displayRels.length > 0 : plainRelCount > 0),
    },
    // Shown even at zero, unlike every other pill: the section's "+" is the
    // panel's answer to "how do I make a group", and a pill that appears only
    // once you have one is no help to anyone who has not.
    groups: { count: groups.length || null, show: !highlightedIds },
    coherence: {
      count: clusterCount || null,
      show: !highlightedIds && (hasCoherence || clusterCount > 0),
    },
    log: { count: state.log.length || null, show: state.log.length > 0 },
  };
  const navItems = NAV_SECTIONS.map(({ key, label, name }) => {
    // In "hide non-entails" mode the relations section holds the arguments and
    // is titled as such, so its pill and tooltip have to follow. Its label is
    // the arguments' own pill's: written out here, it stayed "Arguments" when
    // that one became "Args", in the view the app opens in.
    const asArguments = key === "relations" && hideNonEntailsRels;
    return {
      key,
      label: asArguments ? ARGUMENTS_PILL : label,
      name: asArguments ? "arguments" : name,
      ...sectionMeta[key],
    };
  }).filter((i) => i.show);

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <Ctx.Provider
      value={{
        state,
        selected,
        onSelect: isWide ? onSelect : () => {},
        selectedRel,
        onSelectRel: isWide ? onSelectRel : () => {},
        onEditRequest,
        // Absent, a card's statement is text only (History's past steps).
        onReviseText,
        onSetConfidence,
        // Absent, a relation's or argument's card is read only.
        onReviseRelation,
        onReviseArgument,
        // Offer only argument steps where the view hides the rest.
        argumentsOnly: hideNonEntailsRels,
        ...cardEditing,
        addedCardKey,
        onWithdrawRequest,
        onRejectRequest,
        onWithdrawRelRequest,
        onReinstate,
        onReinstateRel,
        badgeColor,
        badgeFill,
        badgeTextColor,
        pCovers,
        search,
        withdrawalDeltas,
        // One scale for every card, so the bars can be read down the list.
        withdrawalScale: deltaScale,
        withdrawalUpdating,
        groups,
        onToggleGroup,
        onEditGroupRequest,
        onUngroup,
        onRemoveFromGroup,
        // Cards lay their headers out differently once there is no room to put
        // the chips and the action buttons on the same line.
        isWide,
      }}
    >
      <div
        style={{
          position: "relative",
          height: "100%",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {showTabNav && (
          <NavBar
            navItems={navItems}
            activeSection={activeSection}
            isCollapsed={isCollapsed}
            search={search}
            onSearch={setSearch}
            // From the search to the cards: the first of what it found, or
            // the card the list's Tab stop is on.
            onLeave={(where) => {
              const cards = cardsIn(listRef.current);
              const card =
                where === "first"
                  ? cards[0]
                  : (cards.find((c) => c.tabIndex === 0) ?? cards[0]);
              card?.focus();
              return Boolean(card);
            }}
            onNavigate={navigateTo}
            isWide={isWide}
          />
        )}

        <div style={{ position: "relative", flex: 1, minHeight: 0 }}>
          <div
            ref={scrollRef}
            // Thin, and faded until the pointer is over the list (index.css).
            className="text-panel-scroll"
            onScroll={(e) =>
              setScrolledDown(e.currentTarget.scrollTop > TOP_BUTTON_AT)
            }
            style={{
              overflowY: "auto",
              height: "100%",
              // The bottom padding clears the floating "↑ Top" button, which is
              // painted over this box rather than laid out beside it. Without
              // it the button covers whichever card is scrolled underneath.
              padding: `0 4px ${TOP_BUTTON_CLEARANCE}px`,
              background: C.bg,
              color: C.text,
              // The scrollbar on the left, where the cards' badges are and away
              // from the divider the graph begins at. A browser puts it on the
              // side a box's text starts from, so the box runs right to left
              // and its content is put back to left to right just inside.
              direction: "rtl",
            }}
          >
            <div
              ref={listRef}
              style={{ direction: "ltr" }}
              onKeyDown={cardFocus.onKeyDown}
              onFocus={cardFocus.onFocus}
            >
              <CardFocusCtx.Provider value={cardFocus.context}>
                <HistoryRoundBanner historyView={historyView} />

                {/* A new process, not History's round 0: that is a projection of
                one that has elements, and says so in the banner above. */}
                {!historyView && state.elements.length === 0 && (
                  <div style={{ padding: "12px 8px 4px" }}>
                    <EmptyProcessGuide isWide={isWide} />
                  </div>
                )}

                {highlightedIds && (
                  <HighlightedSection
                    selectedRel={selectedRel}
                    selected={selected}
                    selectedEls={selectedEls}
                    selectedGroup={selectedGroup}
                    neighbourEls={neighbourEls}
                    hlRels={hlRels}
                    restEls={restEls}
                    restRels={restRels}
                  />
                )}

                {!highlightedIds && (pinnedEl || pinnedRel) && (
                  <>
                    <div data-card-section="added">
                      <SectionHeader title="Just added" />
                      {pinnedEl && <ElementCard e={pinnedEl} />}
                      {pinnedRel &&
                        (pinnedArgRels ? (
                          <ArgumentCard rels={pinnedArgRels} added />
                        ) : (
                          <RelationCard
                            key={`${pinnedRel.from}-${pinnedRel.to}-${pinnedRel.type}-${pinnedRel.addedRound ?? 1}`}
                            r={pinnedRel}
                            added
                          />
                        ))}
                    </div>
                    <div
                      style={{
                        borderTop: `1px solid ${C.border}`,
                        margin: "4px 0 8px",
                      }}
                    />
                  </>
                )}

                {!highlightedIds && (
                  <SectionListing
                    refJudgments={refJudgments}
                    refPrinciples={refPrinciples}
                    refTheories={refTheories}
                    refArguments={refArguments}
                    refRelations={refRelations}
                    displayEls={displayEls}
                    displayRels={displayRels}
                    isCollapsed={isCollapsed}
                    toggle={toggle}
                    showRelations={!hideNonEntailsRels}
                  />
                )}

                {/* The user's own filing comes before the analysis of it. */}
                {!highlightedIds && (
                  <GroupSection
                    state={state}
                    groups={groups}
                    sectionRef={refGroups}
                    collapsed={isCollapsed("groups")}
                    onToggle={() => toggle("groups")}
                  />
                )}

                {(hasCoherence || clusterCount > 0) && (
                  <CoherenceSection
                    coherence={coherence}
                    state={state}
                    clusters={clusters}
                    sectionRef={clusterSectionRef}
                    isCollapsed={isCollapsed("coherence")}
                    onToggle={() => toggle("coherence")}
                  />
                )}

                {state.log.length > 0 && (
                  <LogSection
                    log={state.log}
                    sectionRef={refLog}
                    isCollapsed={isCollapsed("log")}
                    onToggle={() => toggle("log")}
                    search={search}
                  />
                )}
              </CardFocusCtx.Provider>
            </div>
          </div>

          {/* Only once there is something to scroll back from: on a short or
              empty list it would be a control that does nothing. */}
          {scrolledDown && (
            <button
              onClick={() =>
                scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" })
              }
              style={{
                zIndex: 99,
                position: "absolute",
                bottom: 10,
                // Clear of the scrollbar, which is on this side.
                left: 22,
                background: C.panel,
                border: `1px solid ${C.border}`,
                borderRadius: 6,
                color: C.dim,
                cursor: "pointer",
                fontSize: 16,
                padding: "3px 8px",
              }}
            >
              ↑ Top
            </button>
          )}
        </div>

        {!isWide && (
          <MobileAddButton
            onAddElement={onAddElement}
            onAddRelation={onAddRelation}
            onAddNewArgument={onAddNewArgument}
            elements={linkableElements(state.elements)}
            relations={state.relations}
            hideNonEntailsRels={hideNonEntailsRels}
          />
        )}

        {showZScores && (
          <div
            style={{
              borderTop: `1px solid ${C.border}`,
              padding: "6px 4px 2px",
              flexShrink: 0,
            }}
          >
            {roundScores ? (
              <RoundScoresChart
                {...chartInUnit(
                  roundScores,
                  wholeProcess ?? state,
                  state.round,
                  historyView?.unit,
                )}
              />
            ) : (
              <button
                onClick={loadRoundScores}
                disabled={roundScoresLoading}
                style={{
                  background: "transparent",
                  border: `1px solid ${C.border}`,
                  color: roundScoresLoading ? C.dim : C.text,
                  borderRadius: 6,
                  padding: "4px 10px",
                  fontSize: 11,
                  cursor: roundScoresLoading ? "not-allowed" : "pointer",
                  width: "100%",
                }}
              >
                {roundScoresLoading
                  ? "Calculating…"
                  : "Calculate achievement (Z)"}
              </button>
            )}
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}
