/**
 * @fileoverview Which card is open as its editor — an argument's or a
 * relation's — held by the text panel rather than by the card, so the editor
 * outlives the card.
 *
 * The panel rebuilds whenever the selection changes — a node clicked on the
 * graph, say — and a card moves between the highlighted part and the rest of
 * the list, which is a new card. An editor held by the card went with it,
 * unsaved changes and all. So the panel holds which card is open, by its key
 * (`cardKey`), and the card of that key draws the editor; and it holds the
 * editor's draft — the form, its own undo history, where the caret was — for
 * the editor that draws it next to start from (`useCardEditor`).
 *
 * The draft is kept off React state (`keepDraft`, `takeDraft`): it changes on
 * every key, and as state it would redraw every card in the panel each time.
 * Only opening and closing are state.
 *
 * An item can be on two cards at once: the "Just added" one and its own in
 * the list. The editor stays on the one it was opened on (`added`), and moves
 * to the other only when that one is gone.
 *
 * @module components/text_panel/cardEditing
 */

/** @import { RERelation } from '../../types.js' */

import { useRef, useState } from "react";
import { ARGUMENT_RELATION_TYPES } from "../../utils/stateUtils.js";
import { cardKey } from "./cardFocus.js";

/** The key of the card a relation is drawn on: its argument's, or its own. */
export function linkCardKey(r) {
  return r.argumentId && ARGUMENT_RELATION_TYPES.has(r.type)
    ? cardKey.argument([r])
    : cardKey.relation(r);
}

/**
 * @param {RERelation[]} relations - The panel's, to close an editor whose
 *   item is no longer there (an undo took it away).
 * @returns {{
 *   openCard: { key: string, added: boolean,
 *     focus: { line: string, caret?: number|null } }|null,
 *   setOpenCard: function,
 *   keepDraft: function(Object|null): void,
 *   takeDraft: function(): Object|null,
 * }}
 */
export function useCardEditing(relations) {
  const [open, setOpen] = useState(null);
  const draft = useRef(null);
  const there = open && relations.some((r) => linkCardKey(r) === open.key);
  return {
    openCard: there ? open : null,
    // Opening or closing starts the draft afresh.
    setOpenCard: (next) => {
      draft.current = null;
      setOpen(next);
    },
    keepDraft: (next) => {
      draft.current = next;
    },
    takeDraft: () => draft.current,
  };
}

/**
 * Whether this card is the one to draw the open editor.
 *
 * @param {Object} editing - `useCardEditing`'s, with `addedCardKey`: the key
 *   of the card "Just added" shows, while it is shown.
 * @param {string} key - The card's.
 * @param {boolean} added - Whether the card is the "Just added" one.
 */
export function drawsEditor({ openCard, addedCardKey }, key, added) {
  if (openCard?.key !== key) return false;
  // Only one card for it: that one.
  if (addedCardKey !== key) return true;
  return openCard.added === added;
}
