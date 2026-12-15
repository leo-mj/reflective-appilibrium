/**
 * @fileoverview Where in a card's text a click landed, for a field opened by
 * that click to put its caret there: the element card's statement, and the
 * argument card's sentences and explanation.
 *
 * @module components/text_panel/caretOffset
 */

/**
 * How many characters into `box`'s text the point `(x, y)` falls, or null
 * where the browser cannot say (jsdom; a point outside the box). Counted over
 * the box's text, which is the statement's wording whole — a search's marks
 * split it into runs but add nothing to it.
 *
 * @param {HTMLElement|null} box
 * @param {number} x
 * @param {number} y
 * @returns {number|null}
 */
export function offsetAtPoint(box, x, y) {
  if (!box) return null;
  let node = null;
  let offset = 0;
  if (document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(x, y);
    if (pos) ({ offsetNode: node, offset } = pos);
  } else if (document.caretRangeFromPoint) {
    const range = document.caretRangeFromPoint(x, y);
    if (range) ({ startContainer: node, startOffset: offset } = range);
  }
  if (!node || !box.contains(node)) return null;
  const before = document.createRange();
  before.setStart(box, 0);
  before.setEnd(node, offset);
  return before.toString().length;
}

/**
 * Where a click into `box` puts the caret of the field it opens: an offset, or
 * null where the browser cannot say — and undefined where the click opens
 * nothing, having ended a drag that selected some of the text. That is a
 * reader copying it.
 *
 * @param {MouseEvent} ev
 * @param {HTMLElement|null} box
 * @returns {number|null|undefined}
 */
export function clickCaret(ev, box) {
  const sel = window.getSelection?.();
  if (sel && !sel.isCollapsed && box?.contains(sel.anchorNode))
    return undefined;
  return offsetAtPoint(box, ev.clientX, ev.clientY);
}
