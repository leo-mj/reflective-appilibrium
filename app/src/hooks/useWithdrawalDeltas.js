/**
 * @fileoverview The withdrawal scores an element card shows under "If
 * withdrawn": how account and systematicity would move without each element.
 *
 * Two places show an element card — the text panel, and the card a click on a
 * node pins over the graph — and both ask here, so the two cannot show
 * different numbers. While both are on screen they share one request.
 *
 * @module hooks/useWithdrawalDeltas
 */

/** @import { REState } from '../types.js' */

import { useEffect, useMemo, useState } from "react";
import { scoreChanges } from "../utils/simulateRethonClient.js";
import { ARGUMENT_RELATION_TYPES } from "../utils/stateUtils.js";
import { BACKEND_ENABLED } from "../config.js";
import { withdrawalScale } from "../utils/withdrawalScale.js";

const isHeld = (e) => e.status === "active" || e.status === "revised";
const isTheory = (e) => e.type === "principle" || e.type === "theory";

/**
 * What the scores are computed from, and nothing else — exactly what
 * `compute_score_changes` in `backend/services/rethon_scoring.py` reads, so a
 * change that cannot move a score asks for nothing:
 *
 * - **every element, by id and type**, since the pool is all of them and the
 *   theory is the principles and theories;
 * - **its stance**: held (active or revised — the two are one to the scoring,
 *   so revising an element moves nothing, while a rewording that reinstates
 *   a withdrawn one does), rejected, or neither;
 * - **the held theory's order**, most confident first, ties by place in the
 *   pool (`held_theory`): confidence decides between equally large consistent
 *   parts and nothing else, so only a change of order counts;
 * - **each argument link**, by ends, type and argument — whatever its status,
 *   withdrawn included, as the backend reads them (`rethon_arguments`). A
 *   superseded link is not in the state the panel is handed.
 *
 * Left out, since the scoring never reads them: wording, origin, explanations,
 * reasons, the dialectical relations, groups, pins and reviews.
 *
 * @param {REState} state
 * @returns {string}
 */
export function withdrawalKeyOf(state) {
  const stance = (e) => (isHeld(e) ? "+" : e.status === "rejected" ? "-" : "");
  const theoryOrder = state.elements
    .map((e, i) => [e, i])
    .filter(([e]) => isHeld(e) && isTheory(e))
    .sort(
      ([a, i], [b, j]) => (b.confidence ?? 0) - (a.confidence ?? 0) || i - j,
    )
    .map(([e]) => e.id);
  const links = state.relations
    .filter((r) => ARGUMENT_RELATION_TYPES.has(r.type))
    .map((r) => `${r.from}>${r.to}:${r.type}:${r.argumentId ?? ""}`)
    .sort();
  return JSON.stringify([
    state.elements.map((e) => `${e.id}:${e.type}:${stance(e)}`),
    theoryOrder,
    links,
  ]);
}

/**
 * The request in flight or last answered, shared by every caller asking with
 * the same key and weights. One slot rather than a cache of every key: the key
 * is coarse, so a key seen earlier may belong to a different state, and its old
 * answer would be read as this one's.
 *
 * @type {{ key: string, promise: Promise<Object|null> } | null}
 */
let last = null;

/** Forgets the shared request. For tests. */
export function resetWithdrawalDeltas() {
  last = null;
}

function request(state, weights, key) {
  if (last?.key === key) return last.promise;
  const promise = scoreChanges(state, true, weights)
    .then((result) =>
      result
        ? Object.fromEntries(
            result.withdrawal_deltas.map((d) => [
              d.element_id,
              d.delta_account != null
                ? {
                    delta_account: d.delta_account,
                    delta_systematicity: d.delta_systematicity,
                  }
                : null,
            ]),
          )
        : null,
    )
    .catch(() => null)
    .then((deltas) => {
      // A failure is not an answer to keep: the next caller asks again.
      if (deltas == null && last?.promise === promise) last = null;
      return deltas;
    });
  last = { key, promise };
  return promise;
}

/**
 * @param {REState}     state
 * @param {Object|null} weights - The simulation weights, or null for the
 *   server's own.
 * @returns {{
 *   deltas: Record<string, {delta_account: number, delta_systematicity: number}|null>|null,
 *   scale: number,
 *   updating: boolean,
 * }} `deltas` is null until the first answer, and keeps the last answer while a
 *   new one is on its way — which is what `updating` says, so the cards can say
 *   their numbers are for the position as it was. `scale` is the maximum every
 *   card's bars are drawn to — see {@link module:utils/withdrawalScale}.
 */
export function useWithdrawalDeltas(state, weights) {
  const [deltas, setDeltas] = useState(null);
  // The request last settled, answered or not: a failure is not "updating".
  const [settled, setSettled] = useState(null);
  const key = useMemo(() => withdrawalKeyOf(state), [state]);
  const asking =
    BACKEND_ENABLED && state.elements.length > 0
      ? `${key}|${JSON.stringify(weights ?? null)}`
      : null;

  useEffect(() => {
    // Nothing to score at round 0, and the server refuses an empty element
    // list (422) — History arrives there on every visit.
    if (!asking) return;
    let cancelled = false;
    request(state, weights, asking).then((result) => {
      if (cancelled) return;
      if (result) setDeltas(result);
      setSettled(asking);
    });
    return () => {
      cancelled = true;
    };
  }, [asking]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quantised, so it holds still while the numbers move under it.
  const scale = useMemo(() => withdrawalScale(deltas), [deltas]);
  // Only with numbers on screen: before the first answer there is nothing to
  // call out of date.
  const updating = deltas !== null && asking !== null && settled !== asking;
  return { deltas, scale, updating };
}
