/**
 * @fileoverview An argument card turned into its own editor, in place: the
 * Revise argument dialog's form, laid out on the card the reader was already
 * looking at. Each premise and the conclusion is a line — its source picker in
 * the id column, its wording beside it — and a premise can be taken out and
 * more added; between them, what the premises establish of the conclusion;
 * under them, the explanation. See `user_edits/argumentForm.js` for what a
 * line can be.
 *
 * **All of it is one step**, saved together, as the dialog did and as every
 * other revision of several fields at once is: taking out or swapping a
 * premise replaces the argument, and saving field by field would replace it
 * once per field, each a version History shows.
 *
 * The keys are the card's own: **Enter** in a field saves (Shift+Enter is a
 * new line), as on every other field a card opens; Ctrl/⌘+Enter saves from
 * anywhere in it; **Escape** drops it. Tab goes from field to field. A picker
 * open keeps its own Enter and Escape.
 *
 * @module components/text_panel/ArgumentEditor
 */

/** @import { REElement, RERelation } from '../../types.js' */

import { useLayoutEffect, useRef, useState } from "react";
import { C } from "../../constants/colors.js";
import { INPUT_STYLE } from "../../constants/modalConstants.js";
import { CONTENT_FONT_SIZE } from "../../constants/textTabStyles.js";
import { argumentRelationType } from "../../utils/stateUtils.js";
import { Dropdown } from "../user_edits/Dropdown.jsx";
import { pickerWidth, slotSource } from "../user_edits/addPanelShared.js";
import {
  argumentFormProblem,
  initialArgumentForm,
  sourceOptions,
  sourcePatch,
  trimmedForm,
} from "../user_edits/argumentForm.js";

/** A textarea as tall as its wording, so a line reads as the card's did. */
function GrowingText({ name, value, onChange, label, placeholder, style }) {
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
 * @param {Object} props
 * @param {RERelation[]} props.argument - Every link of the argument.
 * @param {REElement[]} props.elements - What a line may be taken from.
 * @param {{ line: string, caret?: number|null }} props.focus - The field to
 *   start in: `premise-<i>`, `conclusion` or `explanation`, the caret where a
 *   click landed, or at the end.
 * @param {function(Object): void} props.onSave - With the form, trimmed.
 * @param {function(): void} props.onCancel
 */
export function ArgumentEditor({
  argument,
  elements,
  focus,
  onSave,
  onCancel,
}) {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const [initial] = useState(() => initialArgumentForm(argument, elements));
  const [form, setForm] = useState(initial);
  const { premises, conclusion } = form;
  const options = sourceOptions(elements);

  // The field to put the focus in after this render, by its `data-field`:
  // the one asked for on opening, a premise just added, or what follows one
  // just taken out.
  const rootRef = useRef(null);
  const wanted = useRef(focus);
  useLayoutEffect(() => {
    const want = wanted.current;
    if (!want) return;
    wanted.current = null;
    const node = rootRef.current?.querySelector(`[data-field="${want.line}"]`);
    if (!node) return;
    node.focus({ preventScroll: true });
    if (node.setSelectionRange) {
      const at = Math.min(want.caret ?? node.value.length, node.value.length);
      node.setSelectionRange(at, at);
    }
  });

  const setPremise = (i, patch) =>
    setForm((f) => ({
      ...f,
      premises: f.premises.map((p, j) => (j === i ? { ...p, ...patch } : p)),
    }));
  const setConclusion = (patch) =>
    setForm((f) => ({ ...f, conclusion: { ...f.conclusion, ...patch } }));
  const removePremise = (i) => {
    setForm((f) => ({ ...f, premises: f.premises.filter((_, j) => j !== i) }));
    // The premise that moves up into its place, or the button under the last.
    wanted.current = {
      line: i < premises.length - 1 ? `premise-${i}` : "add-premise",
    };
  };
  const addPremise = () => {
    setForm((f) => ({
      ...f,
      premises: [...f.premises, { type: "principle", text: "" }],
    }));
    wanted.current = { line: `premise-${premises.length}` };
  };

  const problem = argumentFormProblem(form);
  const unchanged = JSON.stringify(form) === JSON.stringify(initial);
  const type = argumentRelationType(premises.length, form.negated);
  const save = () => {
    if (problem) return;
    if (unchanged) onCancel();
    else onSave(trimmedForm(form));
  };

  /**
   * One line: where its statement comes from, the statement, and — for a
   * premise — the ✕ that takes it out. A note under it when its wording has
   * been changed, since that revises the element everywhere.
   */
  const line = ({ key, name, slot, onEdit, remove }) => {
    const picked = slot.id ? byId.get(slot.id) : null;
    const reworded = picked && slot.text.trim() !== picked.text;
    return [
      <Dropdown
        key={`${key}-source`}
        label={`${name} source`}
        value={slotSource(slot)}
        onChange={(v) => onEdit(sourcePatch(v, byId))}
        options={options}
        style={{ ...INPUT_STYLE, padding: "4px 8px" }}
        // 13 for "New principle", the longest label either group offers.
        layout={pickerWidth(13)}
      />,
      <div key={`${key}-text`} style={{ minWidth: 0 }}>
        <GrowingText
          name={key}
          label={name}
          value={slot.text}
          onChange={(text) => onEdit({ text })}
          placeholder={`${name}…`}
        />
      </div>,
      <div key={`${key}-remove`}>{remove}</div>,
      // Said where it is done: the element is one statement, and every
      // argument and relation it is in reads the new words.
      reworded && (
        <div
          key={`${key}-note`}
          style={{ ...NOTE_STYLE, gridColumn: "2 / -1" }}
        >
          Rewording revises {slot.id} everywhere it appears.
        </div>
      ),
    ];
  };

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label="Revise argument"
      onKeyDown={(ev) => {
        // A picker's own Enter and Escape have been taken by then.
        if (ev.defaultPrevented || ev.nativeEvent.isComposing) return;
        if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopPropagation();
          onCancel();
        } else if (
          ev.key === "Enter" &&
          ((ev.target.tagName === "TEXTAREA" && !ev.shiftKey) ||
            ev.metaKey ||
            ev.ctrlKey)
        ) {
          ev.preventDefault();
          save();
        }
      }}
      style={{
        display: "grid",
        gridTemplateColumns: "auto minmax(0, 1fr) auto",
        columnGap: 8,
        rowGap: 6,
        alignItems: "start",
        marginBottom: 6,
      }}
    >
      {premises.flatMap((p, i) =>
        line({
          key: `premise-${i}`,
          name: `Premise ${i + 1}`,
          slot: p,
          onEdit: (patch) => setPremise(i, patch),
          remove: premises.length > 1 && (
            <button
              type="button"
              onClick={() => removePremise(i)}
              aria-label={`Remove premise ${i + 1}`}
              title={`Take premise ${i + 1} out of the argument`}
              style={SMALL_BUTTON}
            >
              ✕
            </button>
          ),
        }),
      )}
      <button
        type="button"
        data-field="add-premise"
        onClick={addPremise}
        style={{ ...SMALL_BUTTON, gridColumn: 2, justifySelf: "start" }}
      >
        + premise
      </button>
      {/* What the premises establish of the conclusion, on the line between
          them, where an argument written out puts its inference. */}
      <select
        aria-label="Relation to conclusion"
        value={form.negated ? "precludes" : "entails"}
        onChange={(e) =>
          setForm((f) => ({ ...f, negated: e.target.value === "precludes" }))
        }
        style={{
          ...INPUT_STYLE,
          gridColumn: "1 / -1",
          justifySelf: "start",
          width: "auto",
          padding: "4px 8px",
          fontWeight: "bold",
          color: C[type] ?? C.text,
        }}
      >
        <option value="entails">
          {premises.length > 1 ? "Jointly entail" : "Entails"}
        </option>
        <option value="precludes">
          {premises.length > 1 ? "Jointly preclude" : "Precludes"}
        </option>
      </select>
      {/* Swapped or reworded like a premise, never taken out: without a
          conclusion there is no argument left to revise. */}
      {line({
        key: "conclusion",
        name: "Conclusion",
        slot: conclusion,
        onEdit: setConclusion,
        remove: null,
      })}
      <span style={{ ...NOTE_STYLE, marginTop: 6 }}>Explanation</span>
      <GrowingText
        name="explanation"
        label="Explanation"
        value={form.explanation}
        onChange={(explanation) => setForm((f) => ({ ...f, explanation }))}
        placeholder="Why the premises bear on the conclusion…"
        style={{ fontStyle: "italic", color: C.dim }}
      />
      <span />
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
          {problem ??
            (unchanged
              ? "Enter saves · Escape cancels"
              : `Saves as ${type.replace("_", " ")}, one step for all of it.`)}
        </span>
        <button type="button" onClick={onCancel} style={SMALL_BUTTON}>
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          disabled={unchanged || Boolean(problem)}
          style={{
            ...SMALL_BUTTON,
            border: "none",
            background: unchanged || problem ? C.border : C.supports,
            color: C.onFill,
            fontWeight: "bold",
            cursor: unchanged || problem ? "default" : "pointer",
          }}
        >
          Save
        </button>
      </div>
    </div>
  );
}

const SMALL_BUTTON = {
  background: "transparent",
  border: `1px solid ${C.border}`,
  borderRadius: 4,
  color: C.dim,
  cursor: "pointer",
  fontSize: 12,
  padding: "4px 9px",
  flexShrink: 0,
};

const NOTE_STYLE = {
  fontSize: 11,
  color: C.dim,
  lineHeight: 1.5,
};
