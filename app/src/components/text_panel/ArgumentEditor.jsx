/**
 * @fileoverview An argument card turned into its own editor, in place: the
 * Revise argument dialog's form, laid out on the card the reader was already
 * looking at. Each premise and the conclusion is a line — its source picker in
 * the id column, its wording beside it — and a premise can be taken out and
 * more added; between them, what the premises establish of the conclusion;
 * under them, the explanation. See `user_edits/argumentForm.js` for what a
 * line can be.
 *
 * Saving is one step for all of it, as every other revision of several fields
 * at once is: taking out or swapping a premise replaces the argument, and
 * saving field by field would replace it once per field, each a version
 * History shows. Its keys, its own undo and its draft, which outlives the
 * card, are every card editor's (`cardEditor.js`). Here a premise taken
 * out, added or swapped, or the inference turned, is one change each.
 *
 * @module components/text_panel/ArgumentEditor
 */

/** @import { REElement, RERelation } from '../../types.js' */

import { C } from "../../constants/colors.js";
import { INPUT_STYLE } from "../../constants/modalConstants.js";
import { argumentRelationType } from "../../utils/stateUtils.js";
import { Dropdown } from "../user_edits/Dropdown.jsx";
import { pickerWidth, slotSource } from "../user_edits/addPanelShared.js";
import {
  argumentFormProblem,
  initialArgumentForm,
  narrowedTo,
  sourceOptions,
  sourcePatch,
  trimmedForm,
} from "../user_edits/argumentForm.js";
import { NOTE_STYLE, SMALL_BUTTON, useCardEditor } from "./cardEditor.js";
import { EditorFooter, GrowingText } from "./CardEditorParts.jsx";

/**
 * @param {Object} props
 * @param {RERelation[]} props.argument - Every link of the argument.
 * @param {REElement[]} props.elements - What a line may be taken from.
 * @param {{ line: string, caret?: number|null }} props.focus - The field to
 *   start in: `premise-<i>`, `conclusion` or `explanation`, the caret where a
 *   click landed, or at the end.
 * @param {function(Object): void} props.onSave - With the form, trimmed.
 * @param {function(): void} props.onCancel
 * @param {Object|null} [props.draft] - Where an editor drawn before this one
 *   left off (`useCardEditor`).
 * @param {function(Object): void} [props.onDraft] - The draft, as it changes.
 */
export function ArgumentEditor({
  argument,
  elements,
  focus,
  onSave,
  onCancel,
  draft = null,
  onDraft,
}) {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const editor = useCardEditor({
    fresh: () => initialArgumentForm(argument, elements),
    draft,
    onDraft,
    focus,
    problemOf: argumentFormProblem,
    onSave: (form) => onSave(trimmedForm(form)),
    onCancel,
  });
  const { form, initial, change, focusNext } = editor;
  const { premises, conclusion } = form;
  const options = sourceOptions(elements);
  const type = argumentRelationType(premises.length, form.negated);

  const setPremise = (i, patch, typing) =>
    change(
      `premise-${i}`,
      (f) => ({
        ...f,
        premises: f.premises.map((p, j) => (j === i ? { ...p, ...patch } : p)),
      }),
      typing,
    );
  const setConclusion = (patch, typing) =>
    change(
      "conclusion",
      (f) => ({ ...f, conclusion: { ...f.conclusion, ...patch } }),
      typing,
    );
  const removePremise = (i) => {
    change(`premise-${i}`, (f) => ({
      ...f,
      premises: f.premises.filter((_, j) => j !== i),
    }));
    // The premise that moves up into its place, or the button under the last.
    focusNext(i < premises.length - 1 ? `premise-${i}` : "add-premise");
  };
  const addPremise = () => {
    change("add-premise", (f) => ({
      ...f,
      premises: [...f.premises, { type: "principle", text: "" }],
    }));
    focusNext(`premise-${premises.length}`);
  };

  const narrowed = narrowedTo(initial, form);

  /**
   * One line: where its statement comes from, the statement, and — for a
   * premise — the ✕ that takes it out. A note under it when its wording has
   * been changed, since that revises the element everywhere.
   */
  const line = ({ key, name, slot, onEdit, remove }) => {
    const picked = slot.id ? byId.get(slot.id) : null;
    const reworded = picked && slot.text.trim() !== picked.text;
    return [
      <div key={`${key}-source`} data-line={key}>
        <Dropdown
          label={`${name} source`}
          value={slotSource(slot)}
          onChange={(v) => onEdit(sourcePatch(v, byId))}
          options={options}
          style={{ ...INPUT_STYLE, padding: "4px 8px" }}
          // 13 for "New principle", the longest label either group offers.
          layout={pickerWidth(13)}
        />
      </div>,
      <div key={`${key}-text`} data-line={key} style={{ minWidth: 0 }}>
        <GrowingText
          name={key}
          label={name}
          value={slot.text}
          onChange={(text) => onEdit({ text }, true)}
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
      {...editor.rootProps}
      role="group"
      aria-label="Revise argument"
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
          onEdit: (patch, typing) => setPremise(i, patch, typing),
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
        data-line="add-premise"
        onClick={addPremise}
        style={{ ...SMALL_BUTTON, gridColumn: 2, justifySelf: "start" }}
      >
        + premise
      </button>
      {/* What the premises establish of the conclusion, on the line between
          them, where an argument written out puts its inference. */}
      <select
        aria-label="Relation to conclusion"
        data-field="relation"
        data-line="relation"
        value={form.negated ? "precludes" : "entails"}
        onChange={(e) => {
          const negated = e.target.value === "precludes";
          change("relation", (f) => ({ ...f, negated }));
        }}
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
      {narrowed && (
        // Where the inference is chosen, which is where it changed. Not a
        // problem that stops the save — one premise can be all an argument
        // needs — but a claim the reader may not mean to make. Plain ink:
        // the amber of `undermines` is unreadable on the light panel.
        <div
          aria-live="polite"
          style={{ ...NOTE_STYLE, color: C.text, gridColumn: "1 / -1" }}
        >
          <b>One premise left:</b> {narrowed}
        </div>
      )}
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
      <div data-line="explanation" style={{ minWidth: 0 }}>
        <GrowingText
          name="explanation"
          label="Explanation"
          value={form.explanation}
          onChange={(explanation) =>
            change("explanation", (f) => ({ ...f, explanation }), true)
          }
          placeholder="Why the premises bear on the conclusion…"
          style={{ fontStyle: "italic", color: C.dim }}
        />
      </div>
      <span />
      <EditorFooter
        editor={editor}
        saves={`Saves as ${type.replace("_", " ")}, one step for all of it.`}
        onCancel={onCancel}
      />
    </div>
  );
}
