/**
 * @fileoverview An element's three states, as rethon reads them — accepted
 * (active or revised), withheld (withdrawn: held neither way) and rejected
 * (held false, its negation held) — and the ways from one to another that a
 * card offers.
 * @module components/text_panel/elementStates
 */

/**
 * The ways out of an element's state, from its status: what its card offers
 * and what each line naming it offers — the two states it is not in. A
 * handler left out is a way not offered here.
 *
 * @param {string} status
 * @param {{ accept?: function, withhold?: function, reject?: function }} ways
 * @returns {{ onAccept: function|null, onWithhold: function|null, onReject: function|null }}
 */
export function stateActionsFor(status, { accept, withhold, reject }) {
  const setAside = status === "withdrawn" || status === "rejected";
  return {
    onAccept: setAside ? (accept ?? null) : null,
    onWithhold: status !== "withdrawn" ? (withhold ?? null) : null,
    onReject: status !== "rejected" ? (reject ?? null) : null,
  };
}

/**
 * What the keys on an element's card — or on its id on a line — do: Delete
 * toggles accepted and withheld, as it did withdrawn and reinstated, and R
 * toggles rejected. A rejected element is accepted by either, Delete having
 * always brought a set-aside element back.
 *
 * @param {string} status
 * @param {{ accept: function, withhold: function, reject?: function }} ways
 * @returns {{ onRemove: function, onReject: function|null }}
 */
export function stateKeysFor(status, { accept, withhold, reject }) {
  const setAside = status === "withdrawn" || status === "rejected";
  return {
    onRemove: setAside ? accept : withhold,
    onReject: status === "rejected" ? accept : (reject ?? null),
  };
}
