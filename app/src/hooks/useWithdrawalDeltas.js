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

/**
 * What the scores are computed from: the active and revised elements and how
 * many argument relations there are. A stable string, so an edit that changes
 * neither — a rewording — asks for nothing.
 *
 * @param {REState} state
 * @returns {string}
 */
export function withdrawalKeyOf(state) {
  return [
    ...state.elements
      .filter(
        (e) =>
          (e.status === "active" || e.status === "revised") &&
          (e.type === "judgment" ||
            e.type === "principle" ||
            e.type === "theory"),
      )
      .map((e) => `${e.id}:${e.status}`),
    `rels:${
      state.relations.filter((r) => ARGUMENT_RELATION_TYPES.has(r.type)).length
    }`,
  ]
    .sort()
    .join(",");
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
 * }} `deltas` is null until the first answer, and keeps the last answer while a
 *   new one is on its way. `scale` is the maximum every card's bars are drawn
 *   to — see {@link module:utils/withdrawalScale}.
 */
export function useWithdrawalDeltas(state, weights) {
  const [deltas, setDeltas] = useState(null);
  const key = useMemo(() => withdrawalKeyOf(state), [state]);

  useEffect(() => {
    // Nothing to score at round 0, and the server refuses an empty element
    // list (422) — History arrives there on every visit.
    if (!BACKEND_ENABLED || state.elements.length === 0) return;
    let cancelled = false;
    request(state, weights, `${key}|${JSON.stringify(weights ?? null)}`).then(
      (result) => {
        if (!cancelled && result) setDeltas(result);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key, weights]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quantised, so it holds still while the numbers move under it.
  const scale = useMemo(() => withdrawalScale(deltas), [deltas]);
  return { deltas, scale };
}
