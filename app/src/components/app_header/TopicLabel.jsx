/**
 * @fileoverview Topic text with hover/tap tooltip.
 * @module components/app_header/TopicLabel
 */

import { useState } from "react";
import { C } from "../../constants/colors.js";

/**
 * Topic text with hover tooltip (desktop) and tap tooltip (mobile).
 *
 * @param {Object} props
 * @param {string} props.topic
 * @param {import('react').CSSProperties} [props.style]
 * @param {boolean} [props.wrap] - Show the topic in full over several lines.
 *   The tooltip is then redundant, so it is left off.
 */
export function TopicLabel({ topic, style, wrap = false }) {
  const [open, setOpen] = useState(false);
  const hover = wrap
    ? {}
    : {
        onMouseEnter: () => setOpen(true),
        onMouseLeave: () => setOpen(false),
        onPointerUp: (e) => {
          if (e.pointerType === "touch") setOpen((s) => !s);
        },
      };
  // Spans drawn as blocks rather than divs: the wide header puts the topic in
  // its `h1`, which may hold only phrasing content.
  return (
    <span
      style={{ display: "block", position: "relative", minWidth: 0, ...style }}
      {...hover}
    >
      <span
        style={
          wrap
            ? { display: "block", overflowWrap: "anywhere" }
            : {
                display: "block",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }
        }
      >
        {topic}
      </span>
      {open && (
        // The topic again, for the eye only: a screen reader has it whole
        // already, and inside a heading it would be read out twice.
        <span
          aria-hidden="true"
          style={{
            display: "block",
            position: "absolute",
            top: "100%",
            left: 0,
            marginTop: 4,
            zIndex: 200,
            background: C.panel,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            padding: "8px 12px",
            fontSize: 12,
            // Not the heading's weight it sits in.
            fontWeight: "normal",
            color: C.text,
            whiteSpace: "normal",
            maxWidth: 320,
            boxShadow: "0 4px 16px rgba(0,0,0,0.4)",
            pointerEvents: "none",
          }}
        >
          {topic}
        </span>
      )}
    </span>
  );
}
