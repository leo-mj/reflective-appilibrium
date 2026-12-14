/**
 * @fileoverview Hover tooltip shown above a graph node.
 *
 * Shared between {@link module:components/Graph} and {@link module:components/HistoryTab}.
 * Rendered as an HTML `<div>` (not SVG) so it can overflow the SVG boundary.
 *
 * @module components/NodeTooltip
 */

/** @import { REElement } from '../../types.js' */

import { useRef } from "react";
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
 * @param {{left: number, top: number}|null} [props.place] - Where the reader
 *   has dragged a pinned card to, in window coordinates. Null, it stands by
 *   its node.
 * @param {function}          [props.onPlace] - Given, a pinned card carries a
 *   grip to drag it by; called with the new place, or null to send it back to
 *   its node.
 * @returns {React.ReactElement|null}
 */
export function NodeTooltip({
  tooltip,
  actions = null,
  body = null,
  roundEnds,
  place = null,
  onPlace = null,
}) {
  const boxRef = useRef(null);
  if (!tooltip) return null;
  const { x, y, el } = tooltip;
  const interactive = !!(actions || body);
  // A card is wider than a summary: its stats are laid out in columns.
  const width = body ? PINNED_WIDTH : 300;
  const half = width / 2;
  const placed = body && place ? clampPlace(place, width) : null;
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
  const top = placed ? placed.top : Math.round(y) + 10;
  // A full card can be taller than the room left on its side of the node; it
  // scrolls rather than leaving the window.
  const maxHeight =
    placed || nearTop ? window.innerHeight - top - 8 : Math.round(y) - 8;
  return createPortal(
    <div
      style={{
        position: "fixed",
        left: placed ? placed.left : clampedX - half,
        width,
        ...(placed || nearTop
          ? { top }
          : { bottom: window.innerHeight - Math.round(y) }),
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
        zIndex: 10,
      }}
    >
      <div
        ref={boxRef}
        style={{
          // The panel's ground under a card, as in the panel: the card's
          // actions stand on a fade into that colour.
          background: body ? C.bg : C.panel,
          border: `1px solid ${C.border}`,
          borderRadius: 6,
          padding: body ? 0 : "8px 12px",
          minWidth: 0,
          ...(body && {
            width: "100%",
            boxSizing: "border-box",
            maxHeight,
            // The grip stays put while the card under it scrolls.
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }),
          pointerEvents: interactive ? "auto" : "none",
          boxShadow: interactive ? "0 2px 10px rgba(0,0,0,0.35)" : "none",
        }}
        // The canvas clears the pin on any background click, so a click landing
        // on the card itself must not bubble out to it.
        onPointerDown={interactive ? (e) => e.stopPropagation() : undefined}
        onPointerUp={interactive ? (e) => e.stopPropagation() : undefined}
      >
        {body ? (
          <>
            {onPlace && <MoveGrip boxRef={boxRef} onPlace={onPlace} />}
            <div
              style={{
                padding: onPlace ? "0 10px 8px 6px" : "8px 10px 8px 6px",
                overflowY: "auto",
                minHeight: 0,
              }}
            >
              {body}
            </div>
          </>
        ) : (
          <Summary el={el} actions={actions} roundEnds={roundEnds} />
        )}
      </div>
    </div>,
    document.body,
  );
}

/** The pinned card's width: two columns of the card's stats. */
const PINNED_WIDTH = 360;

/** How far an arrow key moves the card; Shift moves it four times as far. */
const KEY_STEP = 16;

/**
 * A place held inside the window: the whole width on screen, and enough of the
 * top that the grip can always be reached to bring it back.
 */
function clampPlace({ left, top }, width) {
  const margin = 4;
  return {
    left: Math.round(
      Math.max(margin, Math.min(window.innerWidth - width - margin, left)),
    ),
    top: Math.round(Math.max(margin, Math.min(window.innerHeight - 48, top))),
  };
}

/**
 * The strip across a pinned card's top that it is dragged by. A strip of its
 * own rather than the whole card, since a click on the statement rewords it
 * and a drag across the text selects it. Arrow keys move it too, a drag handle
 * no keyboard can reach being a control half the readers do not have, and a
 * double-click sends it back to its node.
 */
function MoveGrip({ boxRef, onPlace }) {
  const start = useRef(null);
  const from = () => {
    const r = boxRef.current?.getBoundingClientRect();
    return r ? { left: r.left, top: r.top } : null;
  };
  return (
    <button
      type="button"
      aria-label="Move card (drag, or arrow keys; double-click to put it back)"
      data-card-grip
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const at = from();
        if (!at) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        start.current = { x: e.clientX, y: e.clientY, ...at };
      }}
      onPointerMove={(e) => {
        // Not out to the canvas, whose own move handler would read it.
        e.stopPropagation();
        const s = start.current;
        if (!s) return;
        onPlace({
          left: s.left + e.clientX - s.x,
          top: s.top + e.clientY - s.y,
        });
      }}
      onPointerUp={() => (start.current = null)}
      onPointerCancel={() => (start.current = null)}
      onDoubleClick={() => onPlace(null)}
      onKeyDown={(e) => {
        const d = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        }[e.key];
        const at = d && from();
        if (!at) return;
        e.preventDefault();
        const step = e.shiftKey ? KEY_STEP * 4 : KEY_STEP;
        onPlace({ left: at.left + d[0] * step, top: at.top + d[1] * step });
      }}
      style={{
        flex: "none",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        height: 14,
        padding: 0,
        border: "none",
        background: "none",
        cursor: "grab",
        // A finger drags it rather than scrolling the page.
        touchAction: "none",
      }}
    >
      <span
        aria-hidden
        style={{
          width: 36,
          height: 4,
          borderRadius: 2,
          background: C.border,
        }}
      />
    </button>
  );
}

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
      {/* Not when it reads as it does now: see `previousWording` in the card. */}
      {el.type !== "group" &&
        el.previousText &&
        el.previousText !== el.text && (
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
