/**
 * @fileoverview The fields and footer every card editor draws
 * (`cardEditor.js`).
 *
 * @module components/text_panel/CardEditorParts
 */

import { useLayoutEffect, useRef } from "react";
import { C } from "../../constants/colors.js";
import { INPUT_STYLE } from "../../constants/modalConstants.js";
import { CONTENT_FONT_SIZE } from "../../constants/textTabStyles.js";
import { NOTE_STYLE, SMALL_BUTTON } from "./cardEditor.js";

/** A textarea as tall as its wording, so a line reads as the card's did. */
export function GrowingText({
  name,
  value,
  onChange,
  label,
  placeholder,
  style,
}) {
  const own = useRef(null);
  useLayoutEffect(() => {
    const field = own.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight + 2}px`;
  }, [value]);
  return (
    <textarea
      ref={own}
      data-field={name}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      rows={1}
      style={{
        ...INPUT_STYLE,
        fontSize: CONTENT_FONT_SIZE,
        lineHeight: 1.5,
        padding: "3px 6px",
        resize: "none",
        overflow: "hidden",
        fontFamily: "inherit",
        ...style,
      }}
    />
  );
}

/**
 * Under an editor: what stops it being saved, or what saving does, and its
 * Cancel and Save.
 *
 * @param {Object} props
 * @param {{ problem: string|null, unchanged: boolean, save: function }} props.editor
 * @param {string} props.saves - What saving does, said once there is a change.
 * @param {function(): void} props.onCancel
 */
export function EditorFooter({ editor, saves, onCancel }) {
  const { problem, unchanged, save } = editor;
  const off = unchanged || Boolean(problem);
  return (
    <div
      style={{
        gridColumn: "1 / -1",
        display: "flex",
        alignItems: "center",
        gap: 8,
        flexWrap: "wrap",
      }}
    >
      <span role="status" style={{ ...NOTE_STYLE, flex: 1, minWidth: 0 }}>
        {problem ?? (unchanged ? "Enter saves · Escape cancels" : saves)}
      </span>
      <button type="button" onClick={onCancel} style={SMALL_BUTTON}>
        Cancel
      </button>
      <button
        type="button"
        onClick={save}
        disabled={off}
        style={{
          ...SMALL_BUTTON,
          border: "none",
          background: off ? C.border : C.supports,
          color: C.onFill,
          fontWeight: "bold",
          cursor: off ? "default" : "pointer",
        }}
      >
        Save
      </button>
    </div>
  );
}
