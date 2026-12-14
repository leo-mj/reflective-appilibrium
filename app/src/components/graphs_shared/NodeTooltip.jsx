/**
 * @fileoverview Hover tooltip shown above a graph node.
 *
 * Shared between {@link module:components/Graph} and {@link module:components/HistoryTab}.
 * Rendered as an HTML `<div>` (not SVG) so it can overflow the SVG boundary.
 *
 * @module components/NodeTooltip
 */

/** @import { REElement } from '../../types.js' */

import { createPortal } from "react-dom";
import { C } from "../../constants/colors.js";
import { confidenceDetail } from "../../utils/confidenceLabel.js";
import { stepLabel } from "../../utils/stateUtils.js";

/**
 * @typedef {Object} TooltipState
 * @property {number}    x  - Horizontal position in the SVG container (px).
 * @property {number}    y  - Vertical position in the SVG container (px).
 * @property {REElement} el - The element being hovered.
 */

/**
 * Absolutely-positioned tooltip card rendered above a hovered graph node.
 * Returns `null` when `tooltip` is `null`.
 *
 * Also serves the pseudo-element a collapsed group is drawn as, which has a
 * member list where an element has a statement, and no confidence, origin or
 * round of its own.
 *
 * Pinned by a click, an element is shown by `body` instead — the text panel's
 * own card for it ({@link module:components/graphs_shared/PinnedElementCard}),
 * so a selection shows the same thing on the canvas as in the panel. This box's
 * own summary is the hover's: a glance, not a selection.
 *
 * @param {Object}            props
 * @param {TooltipState|null} props.tooltip - Current tooltip data, or `null` to hide.
 * @param {React.ReactNode}   [props.actions] - Buttons for a pinned tooltip. Their
 *   presence is what makes the card interactive; a hover tooltip stays
 *   click-through so it never swallows a click meant for the canvas.
 * @param {React.ReactNode}   [props.body] - Shown in place of the summary and
 *   the actions, and interactive likewise.
 * @param {number[]}          [props.roundEnds] - For naming the round a step
 *   was in; absent reads as one round, as it does everywhere.
 * @returns {React.ReactElement|null}
 */
export function NodeTooltip({
  tooltip,
  actions = null,
  body = null,
  roundEnds,
}) {
  if (!tooltip) return null;
  const { x, y, el } = tooltip;
  const interactive = !!(actions || body);
  // A card is wider than a summary: its stats are laid out in columns.
  const width = body ? PINNED_WIDTH : 300;
  const half = width / 2;
  // Clamp x so the tooltip stays within the viewport.
  const clampedX = Math.round(
    Math.max(half, Math.min(window.innerWidth - half, x)),
  );
  // If near the top edge, show below the cursor instead of above.
  const nearTop = y < 120;
  // Placed by layout rather than `translate(-50%, -100%)`: the card's height is
  // fractional (12px type at a line height of 1.4), and a transform by a
  // fraction of a pixel drew all of its text blurred. The slot is a fixed
  // width centred on the point, which centres the card in it, and the card
  // hangs from its top or stands on its bottom edge, both whole pixels.
  const top = Math.round(y) + 10;
  return createPortal(
    <div
      style={{
        position: "fixed",
        left: clampedX - half,
        width,
        ...(nearTop ? { top } : { bottom: window.innerHeight - Math.round(y) }),
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
        zIndex: 10,
      }}
    >
      <div
        style={{
          // The panel's ground under a card, as in the panel: the card's
          // actions stand on a fade into that colour.
          background: body ? C.bg : C.panel,
          border: `1px solid ${C.border}`,
          borderRadius: 6,
          padding: body ? "8px 10px 8px 6px" : "8px 12px",
          minWidth: 0,
          ...(body && {
            width: "100%",
            boxSizing: "border-box",
            // A full card can be taller than the room left on its side of the
            // node; it scrolls rather than leaving the window.
            maxHeight: nearTop
              ? window.innerHeight - top - 8
              : Math.round(y) - 8,
            overflowY: "auto",
          }),
          pointerEvents: interactive ? "auto" : "none",
          boxShadow: interactive ? "0 2px 10px rgba(0,0,0,0.35)" : "none",
        }}
        // The canvas clears the pin on any background click, so a click landing
        // on the card itself must not bubble out to it.
        onPointerDown={interactive ? (e) => e.stopPropagation() : undefined}
        onPointerUp={interactive ? (e) => e.stopPropagation() : undefined}
      >
        {body ?? <Summary el={el} actions={actions} roundEnds={roundEnds} />}
      </div>
    </div>,
    document.body,
  );
}

/** The pinned card's width: two columns of the card's stats. */
const PINNED_WIDTH = 360;

/** What a hover shows: who the node is, in a line or two. */
function Summary({ el, actions, roundEnds }) {
  return (
    <>
      <div
        style={{
          color: C.text,
          fontSize: 12,
          fontWeight: "bold",
          marginBottom: 4,
        }}
      >
        {el.type === "group"
          ? `${el.label} — group of ${el.memberIds.length}`
          : `${el.id} (${el.type}) — ${el.status}`}
      </div>
      {el.type === "group" ? (
        // What the disc is standing in for. A collapsed group hides its members
        // but keeps every relation they hold against the rest of the graph, so
        // the one thing the card has to answer is which elements those are.
        <div style={{ color: C.dim, fontSize: 12, lineHeight: 1.5 }}>
          {el.members.map((m) => (
            <div key={m.id}>
              <span style={{ color: C.text }}>{m.id}</span> {m.text}
            </div>
          ))}
        </div>
      ) : el.card ? null : (
        // Not for a statement card (`card`, the statement view's display copy):
        // its wording is the card, one hover away from whole, and this box
        // repeating it beside the card was the clutter. What is left here —
        // status, earlier wording, reason, confidence, origin, the actions —
        // is what the card does not show.
        <div style={{ color: C.dim, fontSize: 12, lineHeight: 1.4 }}>
          {el.text}
        </div>
      )}
      {el.type !== "group" && el.previousText && (
        <div
          style={{
            color: C.revised,
            fontSize: 10,
            marginTop: 4,
            fontStyle: "italic",
          }}
        >
          Previously: {el.previousText}
        </div>
      )}
      {el.type !== "group" && el.reason && (
        <div
          style={{
            color: C.withdrawnMark,
            fontSize: 10,
            marginTop: 4,
            fontStyle: "italic",
          }}
        >
          Withdrawn: {el.reason}
        </div>
      )}
      {el.type !== "group" && (
        <div style={{ color: C.dim, fontSize: 10, marginTop: 4 }}>
          {/* Already a hover surface, so the exact value goes inline rather than
              behind a title nobody could reach. */}
          Confidence: {confidenceDetail(el.confidence)} · Origin: {el.origin}
          {el.addedRound &&
            ` · Added: ${stepLabel({ roundEnds }, el.addedRound)}`}
        </div>
      )}
      {actions && (
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            marginTop: 8,
            paddingTop: 6,
            borderTop: `1px solid ${C.border}`,
          }}
        >
          {actions}
        </div>
      )}
    </>
  );
}
