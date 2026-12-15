/**
 * @fileoverview Revising an argument, as a form: its premises, its conclusion,
 * what the one establishes of the other, and why. The argument card's editor
 * (`text_panel/ArgumentEditor.jsx`) is built on it; it was the Revise
 * argument dialog's, which the editor replaced.
 *
 * Each premise, and the conclusion, is a line that can be:
 *
 * - **swapped** for another element on the board, or for a new statement;
 * - **reworded** in place, which revises that element itself — everywhere it
 *   appears;
 *
 * and a premise can be **taken out**, and more added. The conclusion cannot be
 * taken out: an argument without one is not an argument.
 *
 * Saving is `handleArgumentRevise` (useRelationActions): one step for all of
 * it. A changed set of premises, or another conclusion, replaces the argument,
 * so History can show it as it was.
 *
 * @module components/user_edits/argumentForm
 */

/** @import { REElement, RERelation } from '../../types.js' */

import { sortElementIds } from "../../utils/stateUtils.js";
import { elementOptions } from "./ElementOptions.jsx";

const NEW_GROUP = "New";
const BOARD_GROUP = "On the board";
const NEW_OPTIONS = [
  { value: "new:judgment", label: "New judgment", group: NEW_GROUP },
  { value: "new:principle", label: "New principle", group: NEW_GROUP },
  { value: "new:theory", label: "New theory", group: NEW_GROUP },
];
const NEGATING = new Set(["precludes", "jointly_precludes"]);

/**
 * The form as the argument stands: premises sorted as its card draws them.
 *
 * @param {RERelation[]} argument - Every link of the argument.
 * @param {REElement[]} elements
 */
export function initialArgumentForm(argument, elements) {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const first = argument[0];
  return {
    premises: argument
      .map((r) => r.from)
      .sort(sortElementIds)
      .map((id) => ({ id, text: byId.get(id)?.text ?? "" })),
    conclusion: { id: first.to, text: byId.get(first.to)?.text ?? "" },
    negated: NEGATING.has(first.type),
    explanation: first.explanation ?? "",
  };
}

/**
 * What stops the form being saved, as one sentence, or null. Checked before
 * whether anything changed, since an unsaveable form says why.
 *
 * @param {{ premises: Array<{ id?: string, text: string }>,
 *   conclusion: { id?: string, text: string } }} form
 * @returns {string|null}
 */
export function argumentFormProblem({ premises, conclusion }) {
  if (!premises.length) return "An argument needs at least one premise.";
  const blank = premises.findIndex((p) => !p.text.trim());
  if (blank >= 0) return `Premise ${blank + 1} needs a statement.`;
  if (!conclusion.text.trim()) return "The conclusion needs a statement.";
  const ids = premises.map((p) => p.id).filter(Boolean);
  const twice = ids.find((id, i) => ids.indexOf(id) !== i);
  if (twice) return `${twice} is a premise twice.`;
  if (conclusion.id && ids.includes(conclusion.id))
    return `${conclusion.id} is the conclusion, so it cannot also be a premise.`;
  return null;
}

/**
 * What a line's source picker offers: a new statement of each type, then every
 * element on the board. What a line may not take — the conclusion as a
 * premise, a premise twice — is refused with a reason rather than hidden, so a
 * swap between two lines can be made one line at a time.
 *
 * @param {REElement[]} elements
 */
export function sourceOptions(elements) {
  return [
    ...NEW_OPTIONS,
    ...elementOptions(elements.filter((e) => e.status !== "possible")).map(
      (o) => ({ ...o, group: BOARD_GROUP }),
    ),
  ];
}

/**
 * The change a line takes when its source is picked. Choosing an element fills
 * the line with its words; going back to "New" keeps whatever the line says, so
 * changing one's mind costs nothing.
 *
 * @param {string} value - An element id, or `new:<type>`.
 * @param {Map<string, REElement>} byId
 */
export function sourcePatch(value, byId) {
  return value.startsWith("new:")
    ? { id: undefined, type: value.slice(4) }
    : { id: value, type: undefined, text: byId.get(value)?.text ?? "" };
}

/** The form as it is saved: every line's wording trimmed. */
export function trimmedForm(form) {
  const trimmed = (line) => ({ ...line, text: line.text.trim() });
  return {
    premises: form.premises.map(trimmed),
    conclusion: trimmed(form.conclusion),
    negated: form.negated,
    explanation: form.explanation,
  };
}

/**
 * What a joint argument cut down to one premise now claims, or null where it
 * was not: the one premise has to establish the conclusion on its own, which
 * is a stronger claim than the premises made together, and easy to make
 * without meaning to by taking out the others.
 *
 * @param {Object} initial - The form as the argument stood.
 * @param {Object} form - As it would be saved.
 * @returns {string|null}
 */
export function narrowedTo(initial, form) {
  if (initial.premises.length < 2 || form.premises.length !== 1) return null;
  const name = (slot, fallback) => slot.id ?? fallback;
  const premise = name(form.premises[0], "the new premise");
  const conclusion = name(form.conclusion, "the conclusion");
  const together = initial.premises.map((p) => p.id ?? "a new premise");
  const verb = form.negated ? "preclude" : "entail";
  return `${premise} alone would have to ${verb} ${conclusion}, a stronger claim than ${joinAnd(together)} made together.`;
}

/** "J7", "J7 and P6", "J7, P6 and J4". */
function joinAnd(items) {
  return items.length < 2
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}
