/**
 * @fileoverview Pure state-manipulation helpers shared across components.
 *
 * All functions are stateless and have no React dependencies.
 *
 * @module utils/stateUtils
 */

/** @import { REElement, RERelation, RELogEntry, REHistoryEvent, REState, REReview } from '../types.js' */

// ─── Item history ─────────────────────────────────────────────────────────────
//
// Everything that has happened to an element or relation lives in one
// chronological `history` list. The fields alongside it — `status`, `text`,
// `previousText`, `reason` — are that list projected onto "now"; `asOfRound`
// projects it onto any earlier round, which is what history playback needs.

/** The wording payload field, holding element text or relation explanation. */
const WORDING = "previousText";

/**
 * Rebuilds a history list from the scalar fields older states used: a single
 * `withdrawnRound`/`reinstatedRound`, `revisedRound` with one `previousText`,
 * `rejectedRound`, and the short-lived `withdrawals` interval list.
 *
 * @param {REElement|RERelation} item
 * @returns {REHistoryEvent[]}
 */
function legacyHistory(item) {
  const events = [];
  if (item.revisedRound) {
    events.push({
      round: item.revisedRound,
      type: "revised",
      ...(item.previousText != null && { [WORDING]: item.previousText }),
    });
  }
  if (item.rejectedRound)
    events.push({ round: item.rejectedRound, type: "rejected" });

  const periods = Array.isArray(item.withdrawals)
    ? item.withdrawals
    : item.withdrawnRound
      ? [{ from: item.withdrawnRound, to: item.reinstatedRound }]
      : [];
  periods.forEach((p, i) => {
    // `reason` described the most recent withdrawal only, so it belongs there.
    const isLast = i === periods.length - 1;
    events.push({
      round: p.from,
      type: "withdrawn",
      ...(isLast && item.reason ? { reason: item.reason } : {}),
    });
    if (p.to != null) events.push({ round: p.to, type: "reinstated" });
  });

  return events.sort((a, b) => a.round - b.round);
}

/**
 * An item's history, migrating older shapes on read so saved states keep working.
 *
 * @param {REElement|RERelation} item
 * @returns {REHistoryEvent[]}
 */
export function historyOf(item) {
  if (Array.isArray(item?.history)) return item.history;
  return item ? legacyHistory(item) : [];
}

/**
 * The item's history with `event` appended. Every action bumps the round first,
 * so appending keeps the list ordered.
 *
 * @param {REElement|RERelation} item
 * @param {REHistoryEvent} event
 * @returns {REHistoryEvent[]}
 */
export function withEvent(item, event) {
  return [...historyOf(item), event];
}

/**
 * Folds history up to and including `round` into the fields it determines.
 * Events are half-open in effect: an item withdrawn in round 3 and reinstated in
 * round 6 was absent for 3, 4 and 5, and present again from 6.
 *
 * @param {REElement|RERelation} item
 * @param {number} round
 * @returns {{ status: string, previousText: string|undefined, reason: string|undefined, pendingWording: string|undefined }}
 */
function foldHistory(item, round) {
  let status = "active";
  let revised = false;
  let previousText;
  let reason;
  // The wording restored by the first revision *after* `round` — i.e. what the
  // item actually read at `round`.
  let pendingWording;

  for (const ev of historyOf(item)) {
    if (ev.round > round) {
      if (pendingWording === undefined && ev.type === "revised")
        pendingWording = ev[WORDING];
      continue;
    }
    switch (ev.type) {
      case "withdrawn":
        status = "withdrawn";
        reason = ev.reason;
        break;
      case "rejected":
        // Rejected from its card carries a reason, as a withdrawal does; a
        // suggestion rejected as it was offered carries none.
        status = "rejected";
        reason = ev.reason;
        break;
      case "reinstated":
        status = revised ? "revised" : "active";
        reason = undefined;
        break;
      case "revised":
        revised = true;
        // A revision that left the wording alone — confidence, say — has no
        // previous wording, and the one before it is still the one replaced.
        if (ev[WORDING] !== undefined) previousText = ev[WORDING];
        if (status === "active") status = "revised";
        break;
    }
  }
  return { status, previousText, reason, pendingWording };
}

/**
 * Whether the item was withdrawn as of `round`.
 *
 * @param {REElement|RERelation} item
 * @param {number} round
 * @returns {boolean}
 */
export function isWithdrawnAt(item, round) {
  return foldHistory(item, round).status === "withdrawn";
}

/**
 * Whether the item is withdrawn right now.
 *
 * @param {REElement|RERelation} item
 * @returns {boolean}
 */
export function isWithdrawnNow(item) {
  const events = historyOf(item).filter(
    (e) => e.type === "withdrawn" || e.type === "reinstated",
  );
  return events.at(-1)?.type === "withdrawn";
}

/**
 * The item's wording as of `round` — its text, or a relation's explanation.
 * Each revision stores the wording it replaced, so the text at some earlier
 * round is the `previousText` of the first revision after it.
 *
 * @param {REElement|RERelation} item
 * @param {number} round
 * @returns {string}
 */
export function textAtRound(item, round) {
  const { pendingWording } = foldHistory(item, round);
  const current = item.text ?? item.explanation;
  return pendingWording ?? current;
}

/** Statuses that name an event, and so can stand in as a tag on their own. */
const DATED_STATUSES = new Set(["withdrawn", "rejected", "revised"]);

/**
 * The last thing that happened to the item, for labelling it in the UI.
 *
 * Read from history rather than from `status`, because `reinstated` is worth
 * showing and is an event, not a status — an element back in play is plain
 * `active`, which would otherwise leave no trace of its having returned.
 *
 * Bounded by `round` so history playback labels an item by the event in force
 * then, not by a later one: withdrawn in round 2, reinstated in 4 and withdrawn
 * again in 6 reads as withdrawn since 2 when viewing round 3.
 *
 * A rejection still standing keeps the label through a later revision, which
 * refines what is denied without accepting it ({@link revisedStatus}): the
 * revision is on the card's previous-wording panel.
 *
 * @param {REElement|RERelation} item
 * @param {number} [round] - The round being viewed. Defaults to the whole history.
 * @returns {{ type: string, round: number }|null} Null for an untouched item.
 */
export function statusTag(item, round = Infinity) {
  let last = null;
  let rejection = null;
  for (const ev of historyOf(item)) {
    if (ev.round > round) break;
    last = ev;
    if (ev.type === "rejected") rejection = ev;
    else if (ev.type !== "revised") rejection = null;
  }
  if (rejection) return { type: "rejected", round: rejection.round };
  if (last) return { type: last.type, round: last.round };
  // Nothing recorded. A hand-written state may still carry a status that names
  // an event, so label it — just without a round to date it by. In playback the
  // status has already been projected back, so this cannot report a future one.
  return DATED_STATUSES.has(item?.status) ? { type: item.status } : null;
}

/**
 * The item as it stood at `round`: status, wording, and the withdrawal reason
 * and previous wording that were showing then. Returns the same object when
 * nothing differs, so React sees no spurious change.
 *
 * @template {REElement|RERelation} T
 * @param {T} item
 * @param {number} round
 * @returns {T}
 */
export function asOfRound(item, round) {
  const events = historyOf(item);
  // Nothing recorded — `possible` and never-touched items keep what they have.
  if (!events.length) return item;

  const { status, previousText, reason, pendingWording } = foldHistory(
    item,
    round,
  );
  const wordingField = item.text !== undefined ? "text" : "explanation";
  const wording = pendingWording ?? item[wordingField];

  if (
    status === item.status &&
    wording === item[wordingField] &&
    previousText === item.previousText &&
    reason === item.reason
  )
    return item;

  const next = { ...item, status, [wordingField]: wording };
  if (previousText === undefined) delete next.previousText;
  else next.previousText = previousText;
  if (reason === undefined) delete next.reason;
  else next.reason = reason;
  return next;
}

// ─── Round filtering ──────────────────────────────────────────────────────────

/**
 * Returns the elements visible at a given round, split into active and withdrawn.
 *
 * An element is **active** at `round` if it was added by that round and not yet
 * withdrawn.  An element is **withdrawn** at `round` if it was added and then
 * withdrawn by that round.  Elements not yet added are excluded from both lists.
 *
 * Used by both {@link module:components/HistoryTab} and the `textState` computation
 * in {@link module:components/REState}.
 *
 * @param {REElement[]} elements - All elements across all rounds.
 * @param {number}      round    - The round to filter to.
 * @returns {{ active: REElement[], withdrawn: REElement[] }}
 */
export function elementsAtRound(elements, round) {
  const addedBy = (e) => (e.addedRound || 1) <= round;

  const active = elements.filter((e) => addedBy(e) && !isWithdrawnAt(e, round));
  const withdrawn = elements.filter((e) => addedBy(e) && isWithdrawnAt(e, round));
  return { active, withdrawn };
}

// ─── Element ID generation ────────────────────────────────────────────────────

/** Maps element type to its ID prefix character. */
const TYPE_PREFIX = { judgment: "J", principle: "P", theory: "T" };

/**
 * Generates the next available ID for a new element of the given type.
 *
 * Scans existing element IDs for the matching prefix and returns
 * `"<prefix><max + 1>"`, or `"<prefix>1"` if none exist yet.
 *
 * @param {REElement[]} elements - All existing elements.
 * @param {string}      type     - Element type ('judgment' | 'principle' | 'theory').
 * @returns {string} New element ID, e.g. `"J13"`.
 */
export function nextElementId(elements, type) {
  const prefix = TYPE_PREFIX[type] ?? "J";
  const nums = elements
    .filter((e) => e.id.startsWith(prefix))
    .map((e) => parseInt(e.id.slice(prefix.length)))
    .filter((n) => !isNaN(n));
  return `${prefix}${nums.length > 0 ? Math.max(...nums) + 1 : 1}`;
}

// ─── Log helpers ──────────────────────────────────────────────────────────────

/**
 * Computes a human-readable diff string for a set of fields between two objects.
 *
 * Only fields whose values differ are included.  Returns an empty array when
 * nothing changed (the caller should substitute a fallback label).
 *
 * @param {string[]} fields - Field names to compare.
 * @param {Object}   oldObj - Original object.
 * @param {Object}   newObj - Updated object.
 * @returns {string[]} Array of `"field: old → new"` strings.
 */
export function makeDiff(fields, oldObj, newObj) {
  return fields
    .filter((k) => oldObj[k] !== newObj[k])
    .map((k) => `${k}: ${oldObj[k]} → ${newObj[k]}`);
}

/**
 * The `changes` of a logged edit, led by what was edited: "J4 — text: … → …".
 * The diffs alone left History's log box, and the export's log, saying a
 * wording had changed without saying whose — the name was only in `findings`,
 * which the box does not show. A withdrawal's entry already reads that way
 * ("J6: status → withdrawn").
 *
 * @param {string}   what  - The item: an element id, "Relation A → B", "Argument A, B → C".
 * @param {string[]} diffs
 */
export function editChanges(what, diffs) {
  return `${what} — ${diffs.join("; ")}`;
}

/**
 * What the Revise dialogs let a reader change, for an element and for a
 * relation. A revision is a change to one of these: the dialogs keep Save off
 * until one differs, and the save handlers record nothing when none does —
 * a no-op save used to advance the round, mark the item revised and log "No
 * fields changed". One list for both, so they cannot disagree.
 *
 * `status` is not among them: the dialog has no such field, and comparing it
 * logged "status: active → undefined" on every element revision.
 */
export const ELEMENT_EDIT_FIELDS = ["type", "confidence", "origin", "text"];
export const RELATION_EDIT_FIELDS = ["type", "explanation"];

/**
 * Constructs a log entry: one per step.
 *
 * Each field says one thing. `changes` is the step, in the line every entry
 * has and every reader is shown; `findings` is only what that line cannot
 * say — what an import left out, what a merge fused, the simulation run — and
 * empty for an ordinary edit; `decision` is the kind of entry. Entries used
 * to restate their change as a sentence in `findings` and carry an `options`
 * that was always empty; files from then keep both, and `logDetails` leaves
 * the restatements unshown.
 *
 * @param {number} round      - The step this entry documents.
 * @param {string} decision   - The kind of entry (e.g. `"Added"`).
 * @param {string} changes    - The step, in one line.
 * @param {string} [findings] - What the line does not say, if anything.
 * @returns {RELogEntry}
 */
export function makeLogEntry(round, decision, changes, findings = "") {
  return { round, findings, decision, changes };
}

/**
 * The kinds whose `findings` say what their `changes` do not: an Argdown
 * import (what it left out and how it read the map), a process merge (what
 * was fused and dropped), a merge of two elements (which and why) and an
 * applied simulation (the run, enough to repeat it). No other kind writes
 * findings now; in files from before, every other entry's findings restate
 * its change as a sentence, and are not shown.
 */
const DETAILED_DECISIONS = new Set([
  "Imported",
  "Merged",
  "Merged elements",
  "Applied rethon equilibrium",
]);

/**
 * What a log entry records beyond its change, to show under it — or null.
 *
 * @param {{ decision?: string, findings?: string }} entry
 * @returns {string|null}
 */
export function logDetails(entry) {
  const findings = entry.findings?.trim();
  return findings && DETAILED_DECISIONS.has(entry.decision) ? findings : null;
}

/** @import { REState } from '../types.js' */

/**
 * Returns a filtered view of `state` containing only elements and relations
 * that existed at the given round. Used to sync the TextTab with the history slider.
 *
 * @param {REState} state
 * @param {number}  round
 * @returns {REState}
 */
export function stateAtRound(state, round) {
  const { active, withdrawn } = elementsAtRound(state.elements, round);
  const elements = [...active, ...withdrawn];
  const visIds = new Set(elements.map((e) => e.id));
  return {
    ...state,
    round,
    // Items are projected back to `round`, so anything reading their fields
    // directly — the text tab's strikethrough, its wording, the graph's edge
    // styling — shows the state of play then rather than now.
    elements: elements.map((e) => asOfRound(e, round)),
    relations: state.relations
      .filter(
        (r) =>
          visIds.has(r.from) &&
          visIds.has(r.to) &&
          (r.addedRound || 1) <= round &&
          // A premise link a revision had replaced by then is gone by then.
          !isSupersededAt(r, round),
      )
      .map((r) => asOfRound(r, round)),
    // Only the rounds closed by then, as `processes` shows only those merged.
    ...(state.roundEnds && {
      roundEnds: roundEndsOf(state).filter((end) => end <= round),
    }),
  };
}

// ─── Steps and rounds ─────────────────────────────────────────────────────────
//
// `state.round`, and every `addedRound`, `revisedRound` and history `round`, is
// a *step*: one per change, which is what makes playback exact. The field keeps
// its name because every saved file uses it. What the reader sees as a *round*
// is a run of consecutive steps, closed when a workflow iteration completes or
// when the reader closes it by hand; `state.roundEnds` lists the last step of
// each closed round, ascending. The steps since the last of them are the open
// round, numbered one past the closed ones.

/**
 * The step each closed round ended on, ascending. Absent from every state
 * written before rounds and steps were told apart — read it through this.
 *
 * @param {REState} state
 * @returns {number[]}
 */
export function roundEndsOf(state) {
  return Array.isArray(state?.roundEnds) ? state.roundEnds : [];
}

/**
 * The round step `step` belongs to, from 1.
 *
 * @param {REState} state
 * @param {number}  step
 * @returns {number}
 */
export function roundOfStep(state, step) {
  let round = 1;
  for (const end of roundEndsOf(state)) {
    if (step > end) round++;
    else break;
  }
  return round;
}

/**
 * When something happened, as the reader is shown it: "Round 2 · Step 14".
 * The step pins the change; the round is where it falls in the method.
 *
 * @param {REState} state - Anything carrying `roundEnds`.
 * @param {number}  step
 * @returns {string}
 */
export function stepLabel(state, step) {
  return `Round ${roundOfStep(state, step)} · Step ${step}`;
}

/** The round now open: one past those closed. */
export function currentRound(state) {
  return roundEndsOf(state).length + 1;
}

/**
 * Whether the open round has anything in it to close. Every change writes a
 * log entry at its step, so an entry past the last close is a change in this
 * round; grouping, pinning or a review advance no step and do not count.
 *
 * @param {REState} state
 * @returns {boolean}
 */
export function canCloseRound(state) {
  const lastEnd = roundEndsOf(state).at(-1) ?? 0;
  return state.round > lastEnd && state.log.some((l) => l.round > lastEnd);
}

/**
 * The steps History stops at when it moves by round: before anything (0), the
 * end of each closed round, and the latest step while the open round has any.
 *
 * @param {REState} state
 * @returns {number[]}
 */
export function roundStops(state) {
  const ends = roundEndsOf(state).filter((end) => end <= state.round);
  const last = ends.at(-1) ?? 0;
  return [0, ...ends, ...(state.round > last ? [state.round] : [])];
}

/**
 * Helps compare element IDs for sorting.
 *
 * @param {string} id1 - An element ID consisting of J, P, or T and a number string.
 * @param {string} id2 - An element ID consisting of J, P, or T and a number string.
 * @returns {number} - A number value indicating which element ID comes first.
 */
export function sortElementIds(id1, id2) {
  const typeOrder = {
    J: 0,
    P: 1,
    T: 2,
  };
  const [elTypeAbbreviation1, elTypeAbbreviation2] = [id1[0], id2[0]];
  if (elTypeAbbreviation1 !== elTypeAbbreviation2) {
    const t1 = typeOrder[elTypeAbbreviation1] ?? 99;
    const t2 = typeOrder[elTypeAbbreviation2] ?? 99;
    return t1 - t2;
  }
  const [elNumber1, elNumber2] = [id1.slice(1), id2.slice(1)];
  return Number(elNumber1) - Number(elNumber2);
}

/**
 * Set of relation types that represent logical arguments (entailment or preclusion).
 * Used to filter argument relations from the full relation list.
 *
 * @type {Set<string>}
 */
export const ARGUMENT_RELATION_TYPES = new Set([
  "entails",
  "precludes",
  "jointly_entails",
  "jointly_precludes",
]);

/**
 * The relations making up the argument `rel` is a step of — one per premise —
 * or null when it is not an argument step.
 *
 * @param {RERelation[]} relations
 * @param {RERelation}   rel
 * @returns {RERelation[]|null}
 */
/**
 * An element reworded at `step`, with the bookkeeping every rewording records:
 * the wording it replaced, the step, a user-edited origin, and a `revised`
 * event. Shared by the two places an element is reworded from inside an
 * argument — accepting a detected one, and revising one — so a rewording
 * reached either way reads the same in the history as one made in the editor.
 *
 * A withdrawn element is reinstated first: premises may be withdrawn ones, and
 * a revision that left the withdrawal open would contradict its own status.
 * A rejected one stays rejected ({@link revisedStatus}).
 *
 * @param {REElement} el
 * @param {string}    text
 * @param {number}    step
 * @returns {REElement}
 */
export function rewordElement(el, text, step) {
  return reviseElement(el, { text, origin: withUserEdit(el.origin) }, step);
}

/**
 * What a revision leaves an element as. Held, or withheld — a revision
 * brings a withdrawn element back, the reader holding it otherwise than
 * before — it is `revised`, reinstated first where it was withdrawn. **A
 * rejected element stays rejected**: revising its wording or confidence
 * refines what the reader denies, and takes nothing back. History folds it so
 * already (`foldHistory`, and `status_at_step` in the backend): a revision
 * marks only an active element revised.
 *
 * @param {REElement} el
 * @returns {{ status: string, reinstates: boolean }}
 */
export function revisedStatus(el) {
  if (el.status === "rejected")
    return { status: "rejected", reinstates: false };
  return { status: "revised", reinstates: isWithdrawnNow(el) };
}

/**
 * An element revised at `step`: `fields` applied, the status `revised`, the
 * step recorded, and a `revised` event — whatever was changed. A change of
 * confidence is a revision as a rewording is: the element is held otherwise
 * than it was.
 *
 * Only a change of wording records a previous wording, on the event and on
 * the element. One that leaves it alone keeps the element's last previous
 * wording, still the one it replaced, rather than putting up the current
 * wording as though it were an old one.
 *
 * A withdrawn element is reinstated first, as {@link rewordElement} says. A
 * rejected one stays rejected ({@link revisedStatus}).
 *
 * @param {REElement} el
 * @param {Partial<REElement>} fields
 * @param {number} step
 * @returns {REElement}
 */
export function reviseElement(el, fields, step) {
  const reworded = fields.text !== undefined && fields.text !== el.text;
  const { status, reinstates } = revisedStatus(el);
  return {
    ...el,
    ...fields,
    status,
    ...(reworded && { previousText: el.text }),
    revisedRound: step,
    history: withEvent(
      reinstates
        ? { ...el, history: withEvent(el, { round: step, type: "reinstated" }) }
        : el,
      {
        round: step,
        type: "revised",
        ...(reworded && { previousText: el.text }),
      },
    ),
  };
}

/**
 * The step of the last revision, up to `round`, that changed the item's
 * wording — which is what its previous wording is dated by. Later revisions
 * may have changed something else.
 *
 * @param {REElement|RERelation} item
 * @param {number} [round]
 * @returns {number|undefined}
 */
export function lastRewordingRound(item, round = Infinity) {
  let at;
  for (const ev of historyOf(item)) {
    if (ev.round > round) break;
    if (ev.type === "revised" && ev[WORDING] !== undefined) at = ev.round;
  }
  return at;
}

/**
 * Whether a relation had been replaced by a revision of its argument by `step`.
 *
 * An argument whose premises change is replaced, not edited: its links are
 * withdrawn at that step and marked `supersededBy` the argument that took its
 * place, so History can still show it as it was. From that step on it is no
 * part of the position, nor anything to reinstate — the present views drop it
 * (`withoutSuperseded`), and History drops it from the step it was replaced.
 *
 * @param {RERelation} rel
 * @param {number}     step
 * @returns {boolean}
 */
export function isSupersededAt(rel, step) {
  return Boolean(rel.supersededBy) && isWithdrawnAt(rel, step);
}

/**
 * The state as it stands now, without the premise links revisions replaced.
 * Returns `state` itself when there are none, so memoised readers keep theirs.
 *
 * @param {REState} state
 * @returns {REState}
 */
export function withoutSuperseded(state) {
  if (!state.relations.some((r) => r.supersededBy)) return state;
  return {
    ...state,
    relations: state.relations.filter((r) => !isSupersededAt(r, state.round)),
  };
}

export function argumentRelationsOf(relations, rel) {
  if (!rel.argumentId || !ARGUMENT_RELATION_TYPES.has(rel.type)) return null;
  return relations.filter(
    (r) => r.argumentId === rel.argumentId && ARGUMENT_RELATION_TYPES.has(r.type),
  );
}

/**
 * Elements a new relation or argument may be built from — everything except
 * `possible`, which the user has not affirmed yet.
 *
 * Withdrawn and rejected elements deliberately stay eligible: a new argument is
 * how one earns a second look, and being referenced never changes an element's
 * status. Reinstating it is a separate, explicit decision.
 *
 * @param {REElement[]} elements
 * @returns {REElement[]}
 */
export function linkableElements(elements) {
  return elements.filter((e) => e.status !== "possible");
}

/**
 * Sorted ids to seed a picker's initial selection from. Every linkable element
 * stays *selectable*, but a form should open on something currently in play
 * rather than on whichever withdrawn element happens to sort first.
 *
 * @param {REElement[]} elements
 * @returns {string[]}
 */
export function defaultPickerIds(elements) {
  const inPlay = elements.filter(
    (e) => e.status !== "withdrawn" && e.status !== "rejected",
  );
  return (inPlay.length ? inPlay : elements)
    .map((e) => e.id)
    .sort(sortElementIds);
}

/**
 * Generates the id shared by every relation belonging to one argument. Joint
 * arguments are grouped by it when rendering, selecting, and deleting.
 *
 * @returns {string}
 */
export function newArgumentId() {
  return `arg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
}

// ─── Process reviews ──────────────────────────────────────────────────────────

/**
 * The accepted process reviews, oldest first.
 *
 * Every state written before reviews existed lacks the field entirely, so read
 * it through here rather than touching `state.reviews` — the same contract
 * {@link module:utils/groupUtils.groupsOf} holds for groups.
 *
 * @param {REState} [state]
 * @returns {REReview[]}
 */
export function reviewsOf(state) {
  return state?.reviews ?? [];
}

/**
 * Generates the id a saved review is keyed and deleted by. Two reviews can share
 * a round — nothing stops a second run before the next change — so the round is
 * not an identifier.
 *
 * @returns {string}
 */
export function newReviewId() {
  return `rev-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
}

/**
 * Returns the relation type for an argument based on premise count and
 * whether the conclusion is negated.
 *
 * @param {number}  premiseCount
 * @param {boolean} negated
 * @returns {'entails'|'precludes'|'jointly_entails'|'jointly_precludes'}
 */
export function argumentRelationType(premiseCount, negated) {
  return premiseCount === 1
    ? (negated ? "precludes" : "entails")
    : (negated ? "jointly_precludes" : "jointly_entails");
}

/**
 * Composes a relation explanation from the meaning postulates an argument
 * relies on. Postulates verify the inference (they are true in virtue of the
 * sentences' meanings) but are kept out of the element pool; folding their
 * texts into the created relation's explanation keeps the inferential bridge
 * visible so the user can contest it later.
 *
 * @param {string[]} [postulates] - Meaning-postulate texts for one argument.
 * @returns {string} `"Valid given: …"`, or `""` when there are no postulates.
 */
export function argumentPostulateExplanation(postulates) {
  if (!postulates || postulates.length === 0) return "";
  return `Valid given: ${postulates.join(" ")}`;
}

/**
 * The explanation an argument that failed the argument checker carries once
 * accepted: the reader took it knowing it failed, and the record says why, in
 * the export as on the card.
 *
 * @param {{ code: string, reason: string }} [failure] - From the detect
 *   endpoint's `argument_failures`.
 * @returns {string} `"Failed the argument checker: …"`, or `""` without one.
 */
export function argumentFailureExplanation(failure) {
  return failure ? `Failed the argument checker: ${failure.reason}` : "";
}

// ─── Origin helpers ───────────────────────────────────────────────────────────

/**
 * Marks an element's `origin` as also user-edited, unless it already says so.
 * Used when an LLM suggestion is modified before acceptance, or when a
 * previously LLM-authored element is later revised by the user.
 *
 * @param {string} origin - The element's current origin, e.g. `"LLM"` or a model name.
 * @returns {string} e.g. `"LLM+user"`; unchanged if already user-attributed.
 */
export function withUserEdit(origin) {
  if (!origin || origin.includes("user")) return origin;
  return `${origin} & user`;
}

/** Fallback origin for an LLM suggestion when the specific model is unknown. */
export const LLM_ORIGIN = "LLM";

/**
 * Origin for an accepted LLM suggestion: the specific model name when known
 * (e.g. `"gpt-4o"`), else the generic `"LLM"` fallback — plus `"+user"` if
 * the user edited the suggestion's text before accepting it.
 *
 * @param {boolean} wasEdited
 * @param {string} [model] - The model that produced the suggestion, if known.
 * @returns {string}
 */
export function llmOrigin(wasEdited, model) {
  const base = model || LLM_ORIGIN;
  return wasEdited ? withUserEdit(base) : base;
}
