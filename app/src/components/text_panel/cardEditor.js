/**
 * @fileoverview What a card's editor is made of, shared by the argument's
 * (`ArgumentEditor`) and the relation's (`RelationEditor`): its state as a
 * draft with an undo history of its own, its keys, its fields and its footer.
 *
 * **All of an editor is one step**, saved together: a revision of several
 * fields at once is one change to the process, as it was in the dialogs the
 * editors replaced.
 *
 * The keys are the card's own: **Enter** in a field saves (Shift+Enter is a
 * new line), as on every other field a card opens; Ctrl/⌘+Enter saves from
 * anywhere in it; **Escape** drops it. Tab goes from field to field. A picker
 * open keeps its own Enter and Escape.
 *
 * **Ctrl/⌘+Z undoes the editor's last change**, and Ctrl/⌘+Shift+Z or Ctrl+Y
 * redoes it — not the process's: nothing here is a step until it is saved,
 * and undoing a step under an open editor left it showing what the step had
 * taken away. Typing into one field is one change until another field or
 * another kind of change. The focus goes to the line undone.
 *
 * The editor's state is one draft — the form, that history, the line last in
 * — handed to `onDraft` as it changes and taken back as `draft` by the editor
 * drawn next: the panel rebuilds under it, and the card it is on may be a new
 * one after (`cardEditing.js`).
 *
 * Its fields and footer are in `CardEditorParts.jsx`.
 *
 * @module components/text_panel/cardEditor
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { C } from "../../constants/colors.js";

/**
 * An editor's state and behaviour. The component draws the fields; each
 * field's wrapper carries `data-line` (what an undo returns to, and where the
 * focus is put back after a rebuild) and the field itself `data-field`.
 *
 * @param {Object}   opts
 * @param {function(): Object} opts.fresh - The form as the item stands.
 * @param {Object|null} opts.draft - Where an editor drawn before left off;
 *   `focus` is then where to go only if nothing else has the focus.
 * @param {function(Object): void} [opts.onDraft]
 * @param {{ line: string, caret?: number|null }} opts.focus - The field to
 *   start in, the caret where a click landed, or at the end.
 * @param {function(Object): (string|null)} [opts.problemOf] - What stops the
 *   form being saved, as a sentence.
 * @param {function(Object): void} opts.onSave - With the form.
 * @param {function(): void} opts.onCancel
 */
export function useCardEditor({
  fresh,
  draft,
  onDraft,
  focus,
  problemOf = () => null,
  onSave,
  onCancel,
}) {
  const [ed, setEd] = useState(() => {
    if (draft) return draft;
    const initial = fresh();
    return { initial, form: initial, past: [], future: [], typing: null };
  });
  const { initial, form } = ed;

  // The line the focus is in, and the caret there, for an editor drawn after
  // this one to put it back.
  const at = useRef(draft?.at ?? focus);
  const note = (ev) => {
    const line = ev.target.closest?.("[data-line]")?.dataset.line;
    if (!line) return;
    at.current = { line, caret: ev.target.selectionStart ?? null };
    onDraft?.({ ...ed, at: at.current });
  };
  useEffect(() => {
    onDraft?.({ ...ed, at: at.current });
  }, [ed]); // eslint-disable-line react-hooks/exhaustive-deps

  // The field to put the focus in after this render, by its `data-field`:
  // the one asked for on opening, or one an edit or undo goes to. Drawn again
  // over a draft, only where the rebuild dropped the focus.
  const rootRef = useRef(null);
  const wanted = useRef(
    draft ? { ...(draft.at ?? focus), onlyIfDropped: true } : focus,
  );
  useLayoutEffect(() => {
    const want = wanted.current;
    if (!want) return;
    wanted.current = null;
    const active = document.activeElement;
    if (want.onlyIfDropped && active && active !== document.body) return;
    // By the field's name, or the first control in its line — a picker,
    // which takes no attributes of ours.
    const root = rootRef.current;
    const node =
      root?.querySelector(`[data-field="${want.line}"]`) ??
      root?.querySelector(
        ["button", "select", "textarea", "input"]
          .map((tag) => `[data-line="${want.line}"] ${tag}`)
          .join(", "),
      );
    if (!node) return;
    node.focus({ preventScroll: true });
    if (node.setSelectionRange) {
      const end = node.value.length;
      const caret = Math.min(want.caret ?? end, end);
      node.setSelectionRange(caret, caret);
    }
  });

  /**
   * One change to the form, at `line`. Typing (`typing`) into the line typed
   * into last adds to that change rather than making another, so an undo
   * takes back a field's typing, not a letter.
   */
  const change = (line, update, typing = false) =>
    setEd((d) => ({
      ...d,
      form: update(d.form),
      past:
        typing && d.typing === line
          ? d.past
          : [...d.past, { form: d.form, line }],
      future: [],
      typing: typing ? line : null,
    }));
  const travel = (from, to) => {
    const back = ed[from].at(-1);
    if (!back) return;
    setEd((d) => ({
      ...d,
      form: back.form,
      [from]: d[from].slice(0, -1),
      [to]: [...d[to], { form: d.form, line: back.line }],
      typing: null,
    }));
    wanted.current = { line: back.line };
  };

  const problem = problemOf(form);
  const unchanged = JSON.stringify(form) === JSON.stringify(initial);
  const save = () => {
    if (problem) return;
    if (unchanged) onCancel();
    else onSave(form);
  };

  return {
    form,
    initial,
    change,
    problem,
    unchanged,
    save,
    /** After this render, the focus goes to that field. */
    focusNext: (line) => {
      wanted.current = { line };
    },
    rootProps: {
      ref: rootRef,
      onFocus: note,
      onChange: note,
      onKeyDown: (ev) => {
        // A picker's own Enter and Escape have been taken by then.
        if (ev.defaultPrevented || ev.nativeEvent.isComposing) return;
        const key = ev.key.toLowerCase();
        if ((ev.ctrlKey || ev.metaKey) && (key === "z" || key === "y")) {
          // The editor's, never the process's (REState's own Ctrl+Z).
          ev.preventDefault();
          ev.stopPropagation();
          if (key === "z" && !ev.shiftKey) travel("past", "future");
          else travel("future", "past");
          return;
        }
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
      },
    },
  };
}

export const SMALL_BUTTON = {
  background: "transparent",
  border: `1px solid ${C.border}`,
  borderRadius: 4,
  color: C.dim,
  cursor: "pointer",
  fontSize: 12,
  padding: "4px 9px",
  flexShrink: 0,
};

export const NOTE_STYLE = {
  fontSize: 11,
  color: C.dim,
  lineHeight: 1.5,
};
