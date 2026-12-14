/**
 * @fileoverview The header's way to close a round by hand.
 *
 * A round is a run of steps (stateUtils, "Steps and rounds"). The workflow
 * closes one as each iteration completes; this is for a reader working without
 * it, or who wants to mark a point in the middle of one. In the wide header,
 * the only one it is in, beside Undo and Redo: the three act on the record of
 * the process, closing a round grouping its steps and the other two moving
 * through them. It stood by the heading before, apart from them.
 * @module components/app_header/CloseRoundButton
 */

import { C } from "../../constants/colors.js";
import { Tooltip } from "../Tooltip.jsx";
import { WIDE_CONTROL_HEIGHT } from "./appHeaderStyles.js";

/**
 * @param {Object}   props
 * @param {number}   props.round    - The round open now.
 * @param {boolean}  props.enabled  - Whether it has anything in it to close.
 * @param {Function} props.onClose
 */
export function CloseRoundButton({ round, enabled, onClose }) {
  return (
    // `wrap`: a disabled button fires no mouse events, and "why can't I?" is
    // exactly when the tooltip is wanted.
    <Tooltip
      wrap
      text={
        enabled
          ? `Close round ${round}: the changes since the last close become one round, and the next change starts round ${round + 1}.`
          : `Nothing has changed in round ${round} yet, so there is nothing to close.`
      }
    >
      <button
        onClick={onClose}
        disabled={!enabled}
        style={{
          background: "transparent",
          border: `1px solid ${enabled ? C.supportsText : C.border}`,
          borderRadius: 4,
          color: enabled ? C.supportsText : C.dim,
          cursor: enabled ? "pointer" : "not-allowed",
          fontSize: 11,
          // The wide header's one control height, as every button in its row.
          height: WIDE_CONTROL_HEIGHT,
          boxSizing: "border-box",
          padding: "0 10px",
          whiteSpace: "nowrap",
          flexShrink: 0,
        }}
      >
        Close round
      </button>
    </Tooltip>
  );
}
