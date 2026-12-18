/**
 * @fileoverview What a screen reader is told when the process changes.
 *
 * A change made with the keyboard happens somewhere the reader is not: a
 * card withdrawn by Delete hands the focus to its neighbour, a step undone by
 * Ctrl+Z changes a graph and a list that are not where the focus is. Seen,
 * the change is its own news; heard, it is nothing unless something says it.
 * So every step the process takes is said through one live region
 * (`LiveRegion`) — **briefly**, since it is said after every change, and a
 * sentence heard a hundred times is one a reader stops listening to.
 *
 * **The words are the undo notice's, where the change left one** ("J3
 * withdrawn"), and otherwise the step's log line made brief (`brief`): a
 * revision by what was revised, a suggestion taken in without its wording.
 * Undo and redo say the step in the words it was said in (`said`), so a
 * change and its undoing sound alike.
 *
 * **No undo hint.** The notice's words were said with "Undo with Command+Z"
 * at first; every change said it again, and Ctrl/⌘+Z is the one shortcut a
 * screen reader user can be counted on to know.
 *
 * @module utils/stepAnnouncement
 */

/** @import { REState } from '../types.js' */

import { roundEndsOf } from "./stateUtils.js";

/**
 * A log entry's line, as few words as say it: a revision as "J3 revised",
 * not the wording it replaced; suggestions taken in as "J4, J5 added as
 * withheld", not their wording; and a line from before the log was worded so,
 * "J3: status → withdrawn", as "J3 withdrawn".
 *
 * @param {string} changes
 * @returns {string}
 */
export function brief(changes) {
  const line = changes.trim();
  const revised = line.match(/^(.+?) — /);
  if (revised) return `${revised[1]} revised`;
  const taken = [...line.matchAll(/(?:^|; )([JPT]\d+) added as (\w+): /g)];
  if (taken.length && line.startsWith(taken[0][1]))
    return `${taken.map((m) => m[1]).join(", ")} added as ${taken[0][2]}`;
  return line
    .split("; ")
    .map((clause) =>
      clause.replace(
        /^(.+?): status → (\w+)$/,
        (_, what, status) =>
          `${what} ${status === "active" ? "reinstated" : status}`,
      ),
    )
    .join("; ");
}

/** What step `step` of `state` is called: the words it was said in, else its
 * log line made brief, else its number. */
function stepName(state, step, said) {
  if (said?.[step]) return said[step];
  const changes = state.log?.findLast((e) => e.round === step)?.changes;
  return changes?.trim() ? brief(changes) : `step ${step}`;
}

/**
 * What to say about the change from `prev` to `next`, or null for nothing.
 *
 * - **Undone** or **redone** — `verb`, set by the press — names the step it
 *   took away or brought back. One that was no step — a round closed, a
 *   group made — is said as the round, or as the bare word.
 * - **A new step**, exactly one past the last, is its notice's words where it
 *   left one, else its log line made brief. **A round closed**, which takes
 *   no step, is said as such.
 * - Anything else — a file imported, the same state — is not news to
 *   announce: a new process is announced by its own page.
 *
 * @param {REState} prev
 * @param {REState} next
 * @param {Object}  [context]
 * @param {"undo"|"redo"|null} [context.verb]
 * @param {{ text: string, step: number }|null} [context.notice] - The undo
 *   notice raised by the change, if it raised one.
 * @param {Object<number, string>} [context.said] - The notice's words each
 *   step was said in, by step.
 * @returns {string|null}
 */
export function stepAnnouncement(
  prev,
  next,
  { verb = null, notice = null, said = {} } = {},
) {
  if (!prev || !next || prev === next) return null;
  const roundsBefore = roundEndsOf(prev).length;
  const roundsAfter = roundEndsOf(next).length;
  if (verb === "undo") {
    if (next.round < prev.round)
      return `Undone: ${stepName(prev, prev.round, said)}`;
    if (roundsAfter < roundsBefore)
      return `Undone: round ${roundsBefore} reopened`;
    return "Undone";
  }
  if (verb === "redo") {
    if (next.round > prev.round)
      return `Redone: ${stepName(next, next.round, said)}`;
    if (roundsAfter > roundsBefore)
      return `Redone: round ${roundsAfter} closed`;
    return "Redone";
  }
  // Closing a round takes no step: said as what it is.
  if (next.round === prev.round && roundsAfter === roundsBefore + 1)
    return `Round ${roundsAfter} closed`;
  if (next.round !== prev.round + 1) return null;
  if (notice?.step === next.round) return notice.text;
  return stepName(next, next.round);
}
