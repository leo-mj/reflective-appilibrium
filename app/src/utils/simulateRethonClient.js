/**
 * @fileoverview Backend client for the simulate_rethon endpoint.
 * @module utils/simulateRethonClient
 */

/** @import { REState } from '../types.js' */

import { BACKEND_ENABLED, BACKEND_URL } from "../config.js";
import { accumulateUsage } from "./openaiClient.js";
import { ARGUMENT_RELATION_TYPES } from "./stateUtils.js";
import { backendError, fetchBackend, fetchOk } from "./backendError.js";

/**
 * The headers of every call here: none of these routes reads the visitor's API
 * key or model, so neither is sent. They used to carry both, as the LLM clients
 * do, which put the key on the network with every edit — score_changes fires on
 * each one — for routes that never looked at it, and made the privacy text's
 * "sent with each AI request" untrue.
 */
const JSON_ONLY = Object.freeze({ "Content-Type": "application/json" });

/**
 * The console line for a scoring call that failed.
 *
 * The two scoring endpoints swallow their failures by design — they decorate,
 * and a blank badge is the right fallback — so this is the only trace they
 * leave. Built through `backendError` so the wording matches what a visible
 * failure would have said.
 *
 * @param {Response} res
 * @param {string} endpoint
 * @returns {Promise<string>}
 */
async function describeScoringFailure(res, endpoint) {
  const err = await backendError(res, endpoint);
  return `[${endpoint}] scoring unavailable — ${err.message}`;
}

/**
 * Advances the step-by-step RE simulation by one step.
 *
 * Pass ``evolution = null`` on the first call to start from the initial
 * commitments.  On every subsequent call pass the ``evolution`` array from
 * the previous response so the server can reconstruct the RE state and
 * continue exactly where it left off.
 *
 * @param {REState} state
 * @param {boolean} local
 * @param {Array[]|null} evolution  - translated_re_state.evolution from the previous response
 * @param {Object|null} [weights=null]
 * @param {number} [neighbourhoodDepth=1]
 * @param {{signal?: AbortSignal}} [options]  Aborting stops the computation on
 *   the server too: it watches for the dropped connection and kills the worker.
 * @returns {Promise<{translated_arguments: Array, translated_re_state: Object}>}
 */
export async function simulateRethonStep(state, local, evolution = null, weights = null, neighbourhoodDepth = 1, { signal } = {}) {
  const url = `${BACKEND_URL}/api/simulate_rethon/step`;
  const res = await fetchOk(url, {
    method: "POST",
    signal,
    headers: JSON_ONLY,
    body: JSON.stringify({
      elements: state.elements,
      relations: state.relations.filter(
        (r) => ARGUMENT_RELATION_TYPES.has(r.type),
      ),
      round: `${state.round}`,
      local,
      evolution,
      weights,
      neighbourhood_depth: neighbourhoodDepth,
    }),
  }, url);
  return res.json();
}

/**
 * Computes the equilibrium Z-score for each workflow round (1 → state.round).
 *
 * The server filters elements and relations to those present at each round
 * before running the rethon simulation.  Rounds that cannot be simulated
 * (too few elements, no arguments) come back with ``scores: null``.
 *
 * @param {REState} state
 * @param {boolean} [local=true]
 * @param {Object|null} [weights=null]
 * @returns {Promise<{round_scores: Array<{round: number, scores: Object|null}>}>}
 */
/**
 * Runs a full simulation on the given elements+relations and returns only the
 * final equilibrium Z-score.  Returns ``null`` on any error (too few elements,
 * no arguments, etc.).  Intended for lightweight inline delta previews.
 *
 * @param {Array}       elements   - Full elements list (may include one temp element).
 * @param {Array}       relations
 * @param {boolean}     [local=true]
 * @param {Object|null} [weights=null]
 * @returns {Promise<{z, account, systematicity, faithfulness}|null>}
 */
/** The fewest elements `quick_score` scores (`compute_quick_score`). */
const QUICK_SCORE_MIN_ELEMENTS = 3;

/**
 * Compute account and systematicity for an element set analytically.
 *
 * Derives C (all active/revised/rejected elements) and T (the largest
 * consistent part of the active/revised principle/theory elements, as the
 * simulation starts from it) from element types — no prior simulation needed.
 * Returns ``{ account, systematicity, theory }``, `theory` being T's ids, or
 * ``null`` when scoring is not possible (too few elements, no argument
 * relations, no theory elements).
 *
 * @param {Array}       elements
 * @param {Array}       relations
 * @param {Object|null} [weights=null]
 * @returns {Promise<{account: number, systematicity: number, theory: string[]}|null>}
 */
export async function quickScore(elements, relations, weights = null) {
  // Under three elements the server scores nothing and answers with nulls, and
  // an empty list — every new process — it refuses outright (422).
  if (!BACKEND_ENABLED || elements.length < QUICK_SCORE_MIN_ELEMENTS) return null;
  try {
    const res = await fetchBackend(`${BACKEND_URL}/api/simulate_rethon/quick_score`, {
      method: "POST",
      headers: JSON_ONLY,
      body: JSON.stringify({ elements, relations, weights }),
    });
    // Still null rather than a throw: this decorates the suggestion cards with a
    // score badge and fires on every edit, so it must not be able to fail a
    // render. But null is also what "too few elements to score" looks like, so
    // without this line a 429 from the scoring bucket or a 422 from the element
    // cap is indistinguishable from a graph that is simply too small — to the
    // reader and to whoever is debugging it.
    if (!res.ok) {
      console.warn(await describeScoringFailure(res, "quick_score"));
      return null;
    }
    const data = await res.json();
    return data.account != null
      ? {
          account: data.account,
          systematicity: data.systematicity,
          theory: data.theory ?? [],
        }
      : null;
  } catch (e) {
    console.warn(`[quick_score] ${e.message}`);
    return null;
  }
}

export async function scorePerRound(state, local = true, weights = null) {
  const url = `${BACKEND_URL}/api/simulate_rethon/score_per_round`;
  const res = await fetchOk(url, {
    method: "POST",
    headers: JSON_ONLY,
    body: JSON.stringify({
      elements: state.elements,
      relations: state.relations,
      round: state.round,
      local,
      weights,
    }),
  }, url);
  return res.json();
}

/**
 * Batch-computes withdrawal Z-score deltas for all active/revised J/P elements.
 *
 * The server builds the BDD once and runs one RE simulation per withdrawal
 * scenario, so this is much cheaper than N separate ``quickScore`` calls.
 *
 * Returns ``{ withdrawal_deltas: [{element_id, delta_account, delta_systematicity}] }`` or
 * ``null`` on any error.
 *
 * @param {REState}     state
 * @param {boolean}     [local=true]
 * @param {Object|null} [weights=null]
 * @returns {Promise<{baseline_z: number|null, withdrawal_deltas: Array}|null>}
 */
/**
 * Batch-compute withdrawal deltas (account and systematicity) for all
 * active/revised elements.
 *
 * Returns ``{ withdrawal_deltas: [{element_id, delta_account, delta_systematicity}] }``
 * or ``null`` on any error.
 *
 * @param {REState}     state
 * @param {boolean}     [local=true]
 * @param {Object|null} [weights=null]
 * @returns {Promise<{withdrawal_deltas: Array}|null>}
 */
export async function scoreChanges(state, local = true, weights = null) {
  if (!BACKEND_ENABLED) return null;
  try {
    const res = await fetchBackend(`${BACKEND_URL}/api/simulate_rethon/score_changes`, {
      method: "POST",
      headers: JSON_ONLY,
      body: JSON.stringify({
        elements: state.elements,
        relations: state.relations.filter(
          (r) => ARGUMENT_RELATION_TYPES.has(r.type),
        ),
        local,
        weights,
      }),
    });
    // Silent for the same reason as quickScore, and logged for the same reason.
    if (!res.ok) {
      console.warn(await describeScoringFailure(res, "score_changes"));
      return null;
    }
    return res.json();
  } catch (e) {
    console.warn(`[score_changes] ${e.message}`);
    return null;
  }
}

/**
 * Runs the RE process to a fixed point, resuming from `evolution` if given.
 * Takes the same `{ signal }` option as `simulateRethonStep`, to the same effect.
 */
export async function simulateRethon(state, local, evolution = null, weights = null, neighbourhoodDepth = 1, { signal } = {}) {
  const url = `${BACKEND_URL}/api/simulate_rethon/simulate`;
  const res = await fetchOk(url, {
    method: "POST",
    signal,
    headers: JSON_ONLY,
    body: JSON.stringify({
      elements: state.elements,
      relations: state.relations.filter((r) => ARGUMENT_RELATION_TYPES.has(r.type)),
      round: `${state.round}`,
      local,
      evolution,
      weights,
      neighbourhood_depth: neighbourhoodDepth,
    }),
  }, url);
  const data = await res.json();
  accumulateUsage(data);
  return data;
}

/**
 * Asks the backend to start its simulation and scoring workers now.
 *
 * The workers are where the rethon stack is loaded, and on a backend that has
 * scaled to zero starting them is most of the wait before a first score or
 * simulation. The start page sends this after the health check
 * (utils/wakeBackend.js), so the wait passes while the reader is still there.
 * The backend answers once both are up, at once if they already were.
 *
 * Best effort: a backend that predates the endpoint, a 429 or a failure all
 * leave the workers to start on the first computation, as they always did.
 *
 * @returns {Promise<boolean>} Whether the backend said both are ready.
 */
export async function warmBackendWorkers() {
  if (!BACKEND_ENABLED) return false;
  try {
    // No body and no headers, which makes this a "simple" request: a
    // Content-Type would add a CORS preflight, one more round trip queued
    // behind a cold instance's start-up.
    const res = await fetch(`${BACKEND_URL}/api/simulate_rethon/warm`, {
      method: "POST",
    });
    if (!res.ok) return false;
    const data = await res.json();
    return data.ready === true;
  } catch {
    return false;
  }
}
