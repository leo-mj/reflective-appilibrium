/**
 * @fileoverview A relation card turned into its own editor, in place: what
 * the Revise relation dialog offered — the relation's type and explanation —
 * laid out on the card. The two statements keep their places, the type picker
 * between them where the relation is read, the explanation under them.
 *
 * The statements are not edited here: which two elements a relation joins is
 * what it is, and each statement is reworded on its own card. Saving is one
 * step for the type and the explanation together. Its keys, its own undo and
 * its draft, which outlives the card, are every card editor's
 * (`cardEditor.js`).
 *
 * @module components/text_panel/RelationEditor
 */

/** @import { REElement, RERelation } from '../../types.js' */

import { Fragment } from "react";
import { C } from "../../constants/colors.js";
import { INPUT_STYLE } from "../../constants/modalConstants.js";
import { CONTENT_FONT_SIZE } from "../../constants/textTabStyles.js";
import { ARGUMENT_RELATION_TYPES } from "../../utils/stateUtils.js";
import { Dropdown } from "../user_edits/Dropdown.jsx";
import { relationTypeOptions } from "../user_edits/RelationTypeOptions.jsx";
import { NOTE_STYLE, useCardEditor } from "./cardEditor.js";
import { EditorFooter, GrowingText } from "./CardEditorParts.jsx";

const RELATION_OPTIONS = relationTypeOptions({ capitalized: true });
const ARGUMENT_OPTIONS = RELATION_OPTIONS.filter((o) => o.group === "Argument");

/**
 * What the type picker offers. The relation's own type stays selectable even
 * where it is not offered — a joint step saved without the argument it
 * belonged to, or a dialectical relation reached while those are hidden — so
 * the editor opens on it.
 *
 * @param {string} current
 * @param {boolean} argumentsOnly - The view is hiding relations that are not
 *   argument steps; offering one would save a relation the view then hides.
 */
function relationOptions(current, argumentsOnly) {
  const offered = argumentsOnly ? ARGUMENT_OPTIONS : RELATION_OPTIONS;
  if (offered.some((o) => o.value === current)) return offered;
  return [
    ...offered,
    RELATION_OPTIONS.find((o) => o.value === current) ?? {
      value: current,
      label: current,
    },
  ];
}

/**
 * @param {Object} props
 * @param {RERelation} props.relation
 * @param {REElement[]} props.elements - For the two statements.
 * @param {function(string): string} [props.idColor] - An id's colour, as the
 *   card draws it.
 * @param {boolean} [props.argumentsOnly]
 * @param {{ line: string, caret?: number|null }} props.focus - `type` or
 *   `explanation`, the caret where a click landed, or at the end.
 * @param {function({ type: string, explanation: string }): void} props.onSave
 * @param {function(): void} props.onCancel
 * @param {Object|null} [props.draft]
 * @param {function(Object): void} [props.onDraft]
 */
export function RelationEditor({
  relation,
  elements,
  idColor = () => C.text,
  argumentsOnly = false,
  focus,
  onSave,
  onCancel,
  draft = null,
  onDraft,
}) {
  const editor = useCardEditor({
    fresh: () => ({
      type: relation.type,
      explanation: relation.explanation ?? "",
    }),
    draft,
    onDraft,
    focus,
    onSave: (form) =>
      onSave({ type: form.type, explanation: form.explanation.trim() }),
    onCancel,
  });
  const { form, change } = editor;
  const options = relationOptions(relation.type, argumentsOnly);
  const label = options.find((o) => o.value === form.type)?.label ?? form.type;
  const statement = (id) => (
    <Fragment key={id}>
      <span style={{ color: idColor(id), fontWeight: "bold" }}>{id}</span>
      <span style={{ fontSize: CONTENT_FONT_SIZE, lineHeight: 1.5 }}>
        {elements.find((e) => e.id === id)?.text}
      </span>
    </Fragment>
  );

  return (
    <div
      {...editor.rootProps}
      role="group"
      aria-label="Revise relation"
      style={{
        display: "grid",
        gridTemplateColumns: "max-content minmax(0, 1fr)",
        columnGap: 8,
        rowGap: 6,
        alignItems: "start",
        marginBottom: 6,
        color: C.text,
      }}
    >
      {statement(relation.from)}
      {/* Between the two, where "J1 supports P1" is read. */}
      <div data-line="type" style={{ gridColumn: 2, justifySelf: "start" }}>
        <Dropdown
          label="Relation type"
          value={form.type}
          onChange={(type) => change("type", (f) => ({ ...f, type }))}
          options={options}
          style={{
            ...INPUT_STYLE,
            padding: "4px 8px",
            fontWeight: "bold",
            color: C[form.type] ?? C.text,
          }}
        />
      </div>
      {statement(relation.to)}
      <span style={{ ...NOTE_STYLE, marginTop: 6 }}>Explanation</span>
      <div data-line="explanation" style={{ minWidth: 0 }}>
        <GrowingText
          name="explanation"
          label="Explanation"
          value={form.explanation}
          onChange={(explanation) =>
            change("explanation", (f) => ({ ...f, explanation }), true)
          }
          placeholder={`Why ${relation.from} bears on ${relation.to}…`}
          style={{ fontStyle: "italic", color: C.dim }}
        />
      </div>
      <EditorFooter
        editor={editor}
        saves={
          ARGUMENT_RELATION_TYPES.has(form.type) &&
          !ARGUMENT_RELATION_TYPES.has(relation.type)
            ? `Saves as ${label.toLowerCase()}, an argument from then on.`
            : `Saves as ${label.toLowerCase()}, one step.`
        }
        onCancel={onCancel}
      />
    </div>
  );
}
