/**
 * @fileoverview Non-component render helpers and visual-props factories shared
 * by Graph and HistoryTab.
 *
 * Kept separate from GraphElements.jsx so that file contains only React
 * components (required for react-refresh fast-reload to work correctly).
 *
 * @module utils/graphRender
 */

/** @import { REElement, RERelation, PositionMap } from '../../types.js' */

import { C, TRANSITION } from "../../constants/colors.js";
import {
  boundaryDistance,
  elementRadius,
  computeJunction,
} from "../../utils/graphHelpers.js";
import { isWithdrawnAt } from "../../utils/stateUtils.js";
import {
  GraphEdge,
  GraphGroupNode,
  GraphNode,
  NodeRing,
  PulseRing,
} from "./GraphElements.jsx";

// ─── Tooltip handler factory ──────────────────────────────────────────────────

/**
 * Returns `onMouseEnter` / `onMouseLeave` handlers that update a tooltip state.
 * The handler is a no-op while the user is dragging.
 * On touch devices, tooltips are shown on tap via `useGraphClick` instead.
 *
 * @param {boolean}   isDragging
 * @param {Function}  setTooltip - State setter for `{ x, y, el } | null`.
 * @param {REElement} element
 * @returns {{ onMouseEnter: Function, onMouseLeave: Function }}
 */
export function makeTooltipHandlers(isDragging, setTooltip, element) {
  return {
    onMouseEnter: (ev) => {
      if (isDragging) return;
      setTooltip({ x: ev.clientX, y: ev.clientY - 10, el: element });
    },
    onMouseLeave: () => setTooltip(null),
  };
}

// ─── Edge resolution helper ───────────────────────────────────────────────────

/**
 * Resolves positions and element objects for both endpoints of a relation.
 * Returns `null` when either position is missing (element not yet placed).
 *
 * @param {RERelation}            relation
 * @param {PositionMap}           positions
 * @param {Map<string,REElement>} elementById
 * @returns {{ sourcePos: Object, targetPos: Object, sourceEl: REElement, targetEl: REElement } | null}
 */
export function resolveEdge(relation, positions, elementById) {
  const sourcePos = positions[relation.from];
  const targetPos = positions[relation.to];
  if (!sourcePos || !targetPos) return null;
  const sourceEl = elementById.get(relation.from);
  const targetEl = elementById.get(relation.to);
  return { sourcePos, targetPos, sourceEl, targetEl };
}

// ─── Visual-props factories ───────────────────────────────────────────────────

/**
 * Computes edge visual props for the History tab.
 * Future edges (not yet added at `snappedRound`) are hidden instantly;
 * past edges fade in over 2.2 s.
 *
 * For a joint argument, pass every relation in the group as `groupRels`: the
 * whole argument greys out if the conclusion or ANY premise is withdrawn, since
 * without every premise the conclusion is no longer jointly entailed.
 *
 * @param {RERelation}   relation
 * @param {Set<string>}  wIds         - IDs of withdrawn elements at this round.
 * @param {number}       snappedRound
 * @param {RERelation[]} [groupRels]  - Sibling relations for a joint argument; defaults to `[relation]`.
 * @returns {{ isWithdrawn: boolean, opacity: number, transition: string }}
 */
export function historyEdgeVisuals(
  relation,
  wIds,
  snappedRound,
  groupRels = null,
) {
  const edges = groupRels ?? [relation];
  // Either endpoint being gone takes the edge with it, and the relation can also
  // have been withdrawn on its own while both endpoints stayed in play.
  const isWithdrawn = edges.some(
    (r) => wIds.has(r.from) || wIds.has(r.to) || isWithdrawnAt(r, snappedRound),
  );
  const isFuture = (relation.addedRound || 1) > snappedRound;
  return {
    isWithdrawn,
    opacity: isFuture ? 0 : isWithdrawn ? 0.25 : 0.7,
    transition: isFuture ? "none" : "opacity 2.2s ease-in-out",
  };
}

/**
 * Computes edge visual props for the Graph tab.
 * Applies selection dimming, selectedRel stroke-width boost, and hit area.
 *
 * For a joint argument, pass every relation in the group as `groupRels`: the
 * whole argument greys out if the conclusion or ANY premise is withdrawn, since
 * without every premise the conclusion is no longer jointly entailed.
 *
 * @param {RERelation}                    relation
 * @param {Set<string>}                   wIds
 * @param {function(RERelation): boolean} dimEdge
 * @param {Set<RERelation>|null}          selectedRelGroup - set of relations in the selected argument group
 * @param {RERelation[]}                  [groupRels]      - Sibling relations for a joint argument; defaults to `[relation]`.
 * @returns {{ isWithdrawn: boolean, isRejected: boolean, opacity: number, strokeWidth: number, transition: string, hitArea: boolean }}
 */
export function graphEdgeVisuals(
  relation,
  wIds,
  dimEdge,
  selectedRelGroup,
  groupRels = null,
) {
  const edges = groupRels ?? [relation];
  const isWithdrawn = edges.some(
    (r) => wIds.has(r.from) || wIds.has(r.to) || r.status === "withdrawn",
  );
  const isRejected = relation.status === "rejected";
  const baseOpacity = isWithdrawn ? 0.25 : isRejected ? 0.35 : 0.7;
  return {
    isWithdrawn,
    isRejected,
    opacity: dimEdge(relation) ? baseOpacity * 0.12 : baseOpacity,
    strokeWidth: selectedRelGroup?.has(relation)
      ? 3.5
      : dimEdge(relation)
        ? 1.5
        : 2,
    transition: TRANSITION,
    hitArea: true,
  };
}

/**
 * Computes node visual props for the History tab.
 * Future nodes are hidden instantly; past nodes fade in over 2.2 s.
 * Newly-added nodes receive a `<PulseRing>` child.
 *
 * @param {REElement}   element
 * @param {Set<string>} wIds
 * @param {Set<string>} newIds       - IDs added exactly at `snappedRound`.
 * @param {number}      snappedRound
 * @returns {{ isWithdrawn: boolean, opacity: number, fade: number, transition: string, children: React.ReactNode }}
 *   A statement card takes its withdrawal as `fade`, on its badge and outline,
 *   and keeps its wording readable — as `graphNodeVisuals` has it.
 */
export function historyNodeVisuals(element, wIds, newIds, snappedRound) {
  const isFuture = (element.addedRound || 1) > snappedRound;
  const isWithdrawn = wIds.has(element.id);
  const isNew = newIds.has(element.id);
  const isCard = !!element.card;
  return {
    isWithdrawn,
    opacity: isFuture ? 0 : isWithdrawn && !isCard ? 0.25 : 1,
    fade: isCard && isWithdrawn ? 0.25 : 1,
    transition: isFuture ? "none" : "opacity 2.2s ease-in-out",
    children:
      isNew && !isWithdrawn ? (
        <PulseRing
          type={element.type}
          radius={elementRadius(element)}
          card={element.card}
        />
      ) : null,
  };
}

/**
 * Computes node visual props for the Graph tab.
 * Applies selection dimming and a selection-ring child for the focused node.
 *
 * @param {REElement}                  element
 * @param {Set<string>}                wIds
 * @param {function(string): boolean}  dimNode
 * @param {string|null}                selected   - ID of the selected element, or null.
 * @param {string|null}                [ctrlFirst] - ID of the ctrl-click first node, or null.
 * @param {string|null}                [recentlyAdded]
 * @param {{withdrawn?: Set<string>, takenUp?: Set<string>}|null} [preview] -
 *   What the simulated position would withdraw and take up again: an orange
 *   dashed ring on the one, a teal one on the other, the colours the text
 *   panel's withdrawal bars use for "costs" and "earns".
 * @returns {{ isWithdrawn: boolean, isRejected: boolean, opacity: number, fade: number, transition: string, children: React.ReactNode }}
 *   For a statement card, `opacity` carries only the dimming a selection
 *   elsewhere applies, and `fade` the withdrawn or rejected state, which the
 *   card applies to its badge and outline and not to its wording.
 */
export function graphNodeVisuals(
  element,
  wIds,
  dimNode,
  selected,
  ctrlFirst,
  recentlyAdded,
  preview,
) {
  const isWithdrawn = wIds.has(element.id);
  const isPreviewTakenUp = preview?.takenUp?.has(element.id) ?? false;
  // Taken up from rejected too, so the rejected fade goes with it.
  const isRejected = element.status === "rejected" && !isPreviewTakenUp;
  const isSelected = element.id === selected;
  const isCtrlFirst = element.id === ctrlFirst;
  const isRecentlyAdded = element.id === recentlyAdded;
  const isPreviewWithdrawn = preview?.withdrawn?.has(element.id) ?? false;
  // In the theory at the step being played: a ring of its own, since a theory
  // step mostly moves elements already held, which the other rings miss.
  const isPreviewTheory = preview?.theory?.has(element.id) ?? false;
  const isDimmed = dimNode(element.id);
  // Opacity is now only ever about *state* — dimmed by a selection elsewhere,
  // withdrawn, rejected. Confidence used to fade the node too, which washed the
  // id out along with the disc and capped label contrast at ~3.8:1 however the
  // ink was chosen; it lives in the fill colour now (see constants/colors.js).
  const r = elementRadius(element);
  // What the element's state does to it: withdrawn (or about to be, in the
  // equilibrium preview) fades further than rejected.
  const fade = isWithdrawn || isPreviewWithdrawn ? 0.25 : isRejected ? 0.35 : 1;
  return {
    isWithdrawn: isWithdrawn || isPreviewWithdrawn,
    isRejected,
    // A node fades whole. A card does not: faded whole, its wording was all
    // but unreadable, and reading it is what the statement view is for. So
    // it takes the state as `fade`, on its badge and outline only.
    opacity: isDimmed ? 0.12 : element.card ? 1 : fade,
    fade: element.card ? fade : 1,
    transition: TRANSITION,
    children: (
      <>
        {nodeRing()}
        {isPreviewTheory && (
          <NodeRing
            element={element}
            r={r}
            pad={3}
            stroke={C.principle.accent}
            strokeWidth={2}
            opacity={0.9}
          />
        )}
      </>
    ),
  };

  /** The one outer ring a node wears: selection first, then the preview's. */
  function nodeRing() {
    return isSelected ? (
      <NodeRing
        element={element}
        r={r}
        pad={8}
        // Theme-aware: a white ring on the light ground measures 1.05:1.
        stroke={C.text}
        strokeWidth={2}
        opacity={0.6}
      />
    ) : isPreviewWithdrawn ? (
      <NodeRing
        element={element}
        r={r}
        pad={6}
        stroke={C.conflicts}
        strokeWidth={1.5}
        strokeDasharray="4 3"
        opacity={0.7}
      />
    ) : isPreviewTakenUp ? (
      <NodeRing
        element={element}
        r={r}
        pad={6}
        stroke={C.supports}
        strokeWidth={1.5}
        strokeDasharray="4 3"
        opacity={0.8}
      />
    ) : isCtrlFirst || isRecentlyAdded ? (
      <PulseRing type={element.type} radius={r} card={element.card} />
    ) : null;
  }
}

// ─── Shared render functions ──────────────────────────────────────────────────

/**
 * Renders a multi-premise joint argument as converging lines → junction dot → conclusion arrow.
 *
 * All relations in `rels` share the same `argumentId` and conclusion (`to`).
 * Returns `null` when any required position is missing.
 *
 * @param {RERelation[]}        rels
 * @param {PositionMap}         positions
 * @param {Map<string,REElement>} elementById
 * @param {Object}              visuals  - Output of `graphEdgeVisuals` for the group.
 * @param {import('../../constants/palettes.js').Palette} palette - Passed rather
 *   than hooked: this is a plain function, and its caller already holds one.
 * @returns {React.ReactElement|null}
 */
export function renderJointArgument(
  rels,
  positions,
  elementById,
  visuals,
  palette,
) {
  const conclusionId = rels[0].to;
  const conclusionEl = elementById.get(conclusionId);
  const conclusionPos = positions[conclusionId];
  if (!conclusionPos || !conclusionEl) return null;

  const { isWithdrawn, opacity, strokeWidth = 2, transition } = visuals;
  const color = isWithdrawn ? C.withdrawn : palette.edges[rels[0].type];

  const premises = rels
    .map((r) => ({ r, el: elementById.get(r.from), pos: positions[r.from] }))
    .filter((d) => d.el && d.pos);
  if (premises.length === 0) return null;

  const centX = premises.reduce((s, d) => s + d.pos.x, 0) / premises.length;
  const centY = premises.reduce((s, d) => s + d.pos.y, 0) / premises.length;
  const { jx, jy } = computeJunction(
    centX,
    centY,
    conclusionPos,
    boundaryDistance(
      conclusionEl,
      centX - conclusionPos.x,
      centY - conclusionPos.y,
    ),
  );
  // Where the conclusion's border lies on the way in from the junction.
  const tr = boundaryDistance(
    conclusionEl,
    jx - conclusionPos.x,
    jy - conclusionPos.y,
  );

  // Conclusion arrow geometry
  const adx = conclusionPos.x - jx,
    ady = conclusionPos.y - jy;
  const adist = Math.hypot(adx, ady) || 1;
  const aux = adx / adist,
    auy = ady / adist;
  const tipX = conclusionPos.x - aux * tr;
  const tipY = conclusionPos.y - auy * tr;
  const bx = tipX - aux * 10,
    by = tipY - auy * 10;
  const aperpX = -auy,
    aperpY = aux;

  return (
    <g opacity={opacity} style={{ transition }}>
      {premises.map(({ r, el, pos }) => {
        const dx = jx - pos.x,
          dy = jy - pos.y;
        const sr = boundaryDistance(el, dx, dy);
        const dist = Math.hypot(dx, dy) || 1;
        return (
          <line
            key={r.from}
            x1={pos.x + (dx / dist) * sr}
            y1={pos.y + (dy / dist) * sr}
            x2={jx}
            y2={jy}
            stroke={color}
            strokeWidth={strokeWidth}
          />
        );
      })}
      <circle cx={jx} cy={jy} r={4} fill={color} />
      <line
        x1={jx}
        y1={jy}
        x2={bx}
        y2={by}
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <polygon
        points={`${tipX},${tipY} ${bx + aperpX * 5},${by + aperpY * 5} ${bx - aperpX * 5},${by - aperpY * 5}`}
        fill={color}
      />
    </g>
  );
}

/**
 * Renders a single edge given pre-computed visual props.
 * Returns `null` when either endpoint position is missing.
 *
 * @param {RERelation}  relation
 * @param {PositionMap} positions
 * @param {Map<string,REElement>} elementById
 * @param {Object}      visuals   - Output of `historyEdgeVisuals` or `graphEdgeVisuals`.
 * @returns {React.ReactElement|null}
 */
export function renderEdge(
  relation,
  positions,
  elementById,
  visuals,
  parallelOffset = 0,
) {
  const resolved = resolveEdge(relation, positions, elementById);
  if (!resolved) return null;
  const { sourcePos, targetPos, sourceEl, targetEl } = resolved;
  return (
    <GraphEdge
      // The source endpoints, not the drawn ones: two members of one
      // collapsed group holding the same relation type against the same
      // outside element are re-pointed to the same pair, and would otherwise
      // collide on this key.
      key={`${relation.sourceFrom ?? relation.from}-${relation.sourceTo ?? relation.to}-${relation.type}-${relation.addedRound ?? 1}`}
      relation={relation}
      sourcePos={sourcePos}
      targetPos={targetPos}
      sourceEl={sourceEl}
      targetEl={targetEl}
      parallelOffset={parallelOffset}
      {...visuals}
    />
  );
}

/**
 * Renders a single node given pre-computed visual props.
 * Returns `null` when the element has no position yet.
 *
 * @param {REElement}   element
 * @param {PositionMap} positions
 * @param {Object}      visuals   - Output of `historyNodeVisuals` or `graphNodeVisuals`.
 * @param {boolean}     isDragging
 * @param {Function}    setTooltip
 * @param {{ onMouseEnter: Function, onMouseLeave: Function }} [hover] - In
 *   place of the tooltip's handlers, for a node whose hover does something
 *   else — a statement card, which grows.
 * @returns {React.ReactElement|null}
 */
export function renderNode(
  element,
  positions,
  visuals,
  isDragging,
  setTooltip,
  hover,
) {
  const position = positions[element.id];
  if (!position) return null;
  const { children = null, ...nodeProps } = visuals;
  // `key` is deliberately *not* in here. React 19 warns when a key arrives
  // through a spread, because a spread key is indistinguishable from a data
  // prop at the call site; it is passed explicitly on each element below.
  const shared = {
    element,
    position,
    cursor: isDragging ? "grabbing" : "pointer",
    ...(hover ?? makeTooltipHandlers(isDragging, setTooltip, element)),
  };
  // A collapsed group is a node in every way the canvas cares about — it is
  // hit-tested, selected, hovered and drawn at a position like any other — but
  // it has no type ramp and no confidence, so it gets its own shape rather than
  // a branch inside `NodeShape`.
  if (element.type === "group") {
    // Named rather than spread: `isWithdrawn` and `isRejected` are the rest of
    // what the factory returns, and neither is a state a group can be in.
    return (
      <GraphGroupNode
        key={element.id}
        {...shared}
        radius={elementRadius(element)}
        opacity={nodeProps.opacity}
        transition={nodeProps.transition}
      >
        {children}
      </GraphGroupNode>
    );
  }
  return (
    <GraphNode key={element.id} {...shared} {...nodeProps}>
      {children}
    </GraphNode>
  );
}
