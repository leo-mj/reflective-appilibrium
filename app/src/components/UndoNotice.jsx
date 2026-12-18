/**
 * @fileoverview The notice a change made in place leaves behind: what it did,
 * and an Undo for it.
 *
 * A statement reworded in place is saved on leaving the field, so a reader can
 * save one without meaning to; a withdrawal or a confidence picked from a card
 * is one press. The notice says the change went in as a step, and offers to
 * take it back without a trip to the header's Undo.
 *
 * It belongs to the step it announces (`step`): `REState` drops it as soon as
 * the process is at any other step — a later change, an undo, an edit that
 * changed nothing — so its Undo can only ever undo the change it names.
 *
 * @module components/UndoNotice
 */

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { C } from "../constants/colors.js";

/** How long a notice stands before it goes of its own accord. */
export const NOTICE_MS = 5000;

/**
 * @param {Object}   props
 * @param {{ text: string, key: number }} props.notice
 * @param {{ top: number, left: number, width: number }|null} props.anchor -
 *   The workspace's box: the notice stands centred across its top.
 * @param {function} props.onUndo
 * @param {function} props.onClose
 */
export function UndoNotice({ notice, anchor, onUndo, onClose }) {
  // Not while the reader is on it: a notice that went from under the pointer
  // reaching for Undo would be worse than none.
  const held = useRef(false);
  const timer = useRef(null);
  const start = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => !held.current && onClose(), NOTICE_MS);
  };
  useEffect(() => {
    start();
    return () => clearTimeout(timer.current);
    // A new notice starts the clock again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notice.key]);
  const hold = () => (held.current = true);
  const release = () => {
    held.current = false;
    start();
  };

  return createPortal(
    <div
      style={{
        position: "fixed",
        top: (anchor?.top ?? 0) + 8,
        left: anchor?.left ?? 0,
        width: anchor?.width ?? "100%",
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
        zIndex: 30,
      }}
    >
      <div
        // No live region of its own: it arrives already holding its text,
        // which most screen readers never announce, and its buttons were read
        // out with it. `LiveRegion` says the change, with the shortcut that
        // undoes it.
        data-undo-notice
        onPointerEnter={hold}
        onPointerLeave={release}
        onFocus={hold}
        onBlur={release}
        style={{
          pointerEvents: "auto",
          display: "flex",
          alignItems: "center",
          gap: 10,
          maxWidth: "calc(100% - 24px)",
          padding: "6px 8px 6px 12px",
          background: C.panel,
          color: C.text,
          border: `1px solid ${C.border}`,
          borderRadius: 6,
          boxShadow: "0 2px 10px rgba(0,0,0,0.35)",
          fontSize: 12,
        }}
      >
        <span
          style={{
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {notice.text}
        </span>
        <button
          type="button"
          onClick={onUndo}
          // Named for what it undoes: the header has an "Undo" of its own, and
          // two controls of one name leave a screen reader guessing. It starts
          // with the word on it, so a voice saying "Undo" still finds it.
          aria-label={`Undo: ${notice.text}`}
          style={{
            flex: "none",
            padding: "3px 10px",
            fontSize: 12,
            fontWeight: "bold",
            color: C.text,
            background: "transparent",
            border: `1px solid ${C.border}`,
            borderRadius: 4,
            cursor: "pointer",
          }}
        >
          Undo
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss"
          style={{
            flex: "none",
            padding: "0 4px",
            fontSize: 14,
            lineHeight: 1,
            color: C.dim,
            background: "none",
            border: "none",
            cursor: "pointer",
          }}
        >
          ×
        </button>
      </div>
    </div>,
    document.body,
  );
}
