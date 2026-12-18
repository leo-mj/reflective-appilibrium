/**
 * @fileoverview Coherence observations read off the relation graph.
 *
 * Three things about a set of commitments can be seen without asking anyone:
 * which pairs pull against each other — a rejected element read as its
 * negation — which elements are attached to nothing, and which withheld
 * elements still stand in a supporting relation to what is currently held.
 * All fall straight out of the relations the user has already
 * drawn, so they are computed here rather than requested from a model — which
 * means they are exact, current as of the last edit, and available in the demo
 * build where there is no backend at all.
 *
 * Clusters are deliberately not computed here: the Clusters tab already derives
 * them properly, from `utils/clusterUtils.js`.
 *
 * @module utils/coherence
 */

/** @import { REElement, RERelation } from '../types.js' */

import { ARGUMENT_RELATION_TYPES, isWithdrawnNow } from "./stateUtils.js";

/**
 * Relations that describe two commitments pulling against each other.
 *
 * `precludes` and `jointly_precludes` belong here as much as `conflicts` does:
 * they say the premises entail the *negation* of the conclusion, which is the
 * sharpest form of incompatibility the model has. They are also the only
 * tensions visible at all when the graph is showing arguments only.
 */
const TENSION_TYPES = new Set([
  "conflicts",
  "undermines",
  "precludes",
  "jointly_precludes",
]);

/** Relations in which one side speaks for the other. */
const SUPPORT_TYPES = new Set(["supports", "entails", "jointly_entails"]);

/** "jointly_precludes" → "jointly precludes". */
const label = (type) => type.replace(/_/g, " ");

/** Statuses that mean an element is not currently held. */
const NOT_HELD = new Set(["withdrawn", "rejected", "possible"]);

/**
 * The one status meaning the user holds an element neither way: withdrawn
 * (withheld). Rejected is not among them — it is held false, a commitment
 * of its own (root CLAUDE.md, "Three attitudes") — and nor is `possible`:
 * those are questionnaire options nobody has ruled on, so there is nothing
 * to reconsider.
 */
const WITHHELD = new Set(["withdrawn"]);

/**
 * True when the user currently holds this element or relation.
 *
 * Both `status` and the history are consulted. `isWithdrawnNow` reads the
 * history, which is the authority once an item has one, but a relation may
 * carry a bare `status: "withdrawn"` with no event behind it — older states do,
 * and so does anything hand-written. Either one is enough to take it out.
 */
const isHeld = (item) => !NOT_HELD.has(item.status) && !isWithdrawnNow(item);

/**
 * Tensions, orphans, and possible support among the current commitments.
 *
 * **A rejected element is read as its negation**, as rethon reads it: the
 * reader holds not-R. So a held A that entails R is an inconsistency, and one
 * that supports R a tension, both listed with the tensions ("A entails R
 * (rejected)"); a joint argument for R counts only while every premise is
 * held. A conflict, preclusion or undermining of R is no tension — A speaks
 * for not-R, which is what is held — and R's own relations say nothing, its
 * negation implying none of what R does.
 *
 * Otherwise tensions and orphans look only at what is held: a conflict with
 * an element withheld is not a tension you still have, and an element whose
 * only relations point at withheld ones, or come from rejected ones, is an
 * orphan in fact. One that speaks for or against a rejected element is not.
 *
 * Possible support looks across that line on purpose. It is the one place a
 * withdrawn element is worth naming: something you hold neither way may
 * still support — or be supported by — what you now hold, and that is a
 * reason to look at it again rather than a defect to fix. A rejected element
 * is not among them: what bears on its negation is a tension or nothing.
 *
 * `showRelations` must match what the graph is drawing. With arguments-only
 * mode on — the default — plain relations are not on screen, and counting them
 * here produced a section describing a graph the reader could not see: tensions
 * with no edge behind them, and elements that looked stranded going unlisted
 * because of a relation that was being hidden. Same rule as ClusterTab.
 *
 * @param {REElement[]}  elements
 * @param {RERelation[]} relations
 * @param {Object}  [opts]
 * @param {boolean} [opts.showRelations=true] - False when the graph is showing
 *   arguments only, i.e. `hideNonEntailsRels`.
 * @returns {{tensions: string[], orphans: string[], possibleSupport: string[]}}
 */
export function computeCoherence(elements, relations, options) {
  const findings = coherenceFindings(elements, relations, options);
  const texts = (list) => list.map((f) => f.text);
  return {
    tensions: texts(findings.tensions),
    orphans: texts(findings.orphans),
    possibleSupport: texts(findings.possibleSupport),
  };
}

/**
 * @typedef {Object} CoherenceFinding
 * @property {string} text - The line as the panel shows it.
 * @property {RERelation} [relation] - What it is about: the relation for a
 *   tension or possible support, as held in state, so selecting it selects
 *   the relation itself.
 * @property {string} [element] - The element's id, for an orphan.
 */

/**
 * {@link computeCoherence}, each line with what it is about — which the text
 * panel needs to select it from the keyboard.
 *
 * @param {REElement[]}  elements
 * @param {RERelation[]} relations
 * @param {{ showRelations?: boolean }} [opts]
 * @returns {{tensions: CoherenceFinding[], orphans: CoherenceFinding[],
 *   possibleSupport: CoherenceFinding[]}}
 */
export function coherenceFindings(
  elements,
  relations,
  { showRelations = true } = {},
) {
  const held = elements.filter(isHeld);
  const heldIds = new Set(held.map((e) => e.id));
  const statusById = new Map(elements.map((e) => [e.id, e.status]));
  const isWithheld = (id) => WITHHELD.has(statusById.get(id));
  const isRejected = (id) => statusById.get(id) === "rejected";

  // Whether the graph is currently drawing this kind of edge at all.
  const isVisibleType = (r) =>
    showRelations || ARGUMENT_RELATION_TYPES.has(r.type);

  const standing = relations.filter((r) => isHeld(r) && isVisibleType(r));
  const liveRelations = standing.filter(
    (r) => heldIds.has(r.from) && heldIds.has(r.to),
  );
  // Held premises speaking to a rejected conclusion, which is to say to its
  // negation.
  const againstRejected = standing.filter(
    (r) => heldIds.has(r.from) && isRejected(r.to),
  );

  // A joint argument entails or precludes its conclusion only with every
  // premise held: with one withdrawn or rejected, the others alone say nothing
  // about it, and a link of theirs read alone would be a tension never drawn.
  const premisesHeld = (r) =>
    (r.type !== "jointly_entails" && r.type !== "jointly_precludes") ||
    !r.argumentId ||
    standing.every(
      (o) =>
        o.argumentId !== r.argumentId || o.to !== r.to || heldIds.has(o.from),
    );

  const tensions = [];
  const seen = new Set();
  const addTension = (r, text) => {
    // One line per directed pair and type: the same pair may genuinely hold
    // both a conflict and an undermining, and those are different observations.
    const key = `${r.from}|${r.to}|${r.type}`;
    if (seen.has(key)) return;
    seen.add(key);
    tensions.push({ text, relation: r });
  };
  for (const r of liveRelations) {
    if (TENSION_TYPES.has(r.type) && premisesHeld(r))
      addTension(r, `${r.from} ${label(r.type)} ${r.to}`);
  }
  // A held reason for what is held false: an inconsistency where it entails,
  // a tension where it supports.
  for (const r of againstRejected) {
    if (SUPPORT_TYPES.has(r.type) && premisesHeld(r))
      addTension(r, `${r.from} ${label(r.type)} ${r.to} (rejected)`);
  }

  const connected = new Set();
  for (const r of liveRelations) {
    connected.add(r.from);
    connected.add(r.to);
  }
  for (const r of againstRejected) connected.add(r.from);
  const orphans = held
    .filter((e) => !connected.has(e.id))
    .map((e) => ({
      text: `${e.id} — not related to anything else`,
      element: e.id,
    }));

  // Supporting relations that straddle the line between what is held and what
  // is withheld. The relation itself must still stand: withdrawing the
  // relation is retracting the claim, which is not a reason to reconsider
  // anything.
  const possibleSupport = [];
  const seenSupport = new Set();
  for (const r of standing) {
    if (!SUPPORT_TYPES.has(r.type)) continue;
    const fromHeld = heldIds.has(r.from);
    const toHeld = heldIds.has(r.to);
    const straddles =
      (fromHeld && isWithheld(r.to)) || (isWithheld(r.from) && toHeld);
    if (!straddles) continue;

    const key = `${r.from}|${r.to}|${r.type}`;
    if (seenSupport.has(key)) continue;
    seenSupport.add(key);

    // The withheld side is marked, so the line says which end is the one to
    // reconsider without the reader having to look it up.
    const name = (id) =>
      isWithheld(id) ? `${id} (${statusById.get(id)})` : id;
    possibleSupport.push({
      text: `${name(r.from)} ${label(r.type)} ${name(r.to)}`,
      relation: r,
    });
  }

  return { tensions, orphans, possibleSupport };
}
