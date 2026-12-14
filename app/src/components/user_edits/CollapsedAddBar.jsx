/**
 * @fileoverview The add bar folded away: it gives its height back to whatever
 * is above it and keeps one line, which is the whole way back.
 *
 * @module components/user_edits/CollapsedAddBar
 */

import { C } from "../../constants/colors.js";
import { Tooltip } from "../Tooltip.jsx";

/**
 * The chevron alone shows. It used to read "Show add bar · element" beside it,
 * which said in words what the ▴ in the corner already says.
 *
 * Two things about the shape of it. **The chevron stays in the corner it was
 * pressed in**: a control that moves to the far side of the bar when used is
 * one the reader has to find again, and the pair reads as one switch only
 * while it holds still. And **the line is the button** rather than a button on
 * a line — a strip this wide holding a 24px chevron is a target to aim at —
 * with the chevron inside it, wearing the same box the minimise button wears
 * so that the corner looks the same too.
 *
 * With no words on it, the name is an `aria-label`, and it still says which
 * tab is folded — as the strip's tooltip does — since what the bar was left
 * holding is still in there: minimising hides the bar, it does not clear it.
 *
 * @param {Object}   props
 * @param {Object}   props.barRef     - The bar's own, which sizes it.
 * @param {string}   props.tab        - The tab it is folded on.
 * @param {function} props.onExpand
 * @param {Object}   props.ghostStyle - The minimise button's box.
 */
export function CollapsedAddBar({ barRef, tab, onExpand, ghostStyle }) {
  return (
    <div
      ref={barRef}
      data-tutorial="add-bar"
      data-collapsed="true"
      style={{
        flexShrink: 0,
        borderTop: `1px solid ${C.border}`,
        background: C.panel,
        display: "flex",
      }}
    >
      {/* The whole strip's, the whole strip being the button. It opens where
          the pointer is along it (`atPointer`): centred, it stood over the
          middle of the window, most of a screen from the pointer. And above
          it, there being no room under the window's foot. */}
      <Tooltip text={`Show the add bar (${tab})`} atPointer>
        <button
          onClick={onExpand}
          aria-expanded={false}
          aria-label={`Show add bar · ${tab}`}
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            gap: 8,
            // The strip's own row, padded to the bar's own left and right
            // edges so the chevron lands where the minimise button stood.
            padding: "4px 16px",
            minHeight: 32,
            background: "transparent",
            border: "none",
            color: C.dim,
            font: "inherit",
            fontSize: 12,
            textAlign: "left",
            cursor: "pointer",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              ...ghostStyle,
              padding: "3px 8px",
              // Out to the corner the ▾ was in. Decoration inside the button
              // rather than a button of its own: the whole line already answers
              // a click, and a second target inside the first would only be a
              // smaller way of doing the same thing.
              marginLeft: "auto",
              flexShrink: 0,
              cursor: "inherit",
            }}
          >
            ▴
          </span>
        </button>
      </Tooltip>
    </div>
  );
}
