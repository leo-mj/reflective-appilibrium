/**
 * @fileoverview The card a click on a node pins over the graph: the text
 * panel's own element card, selected, so selecting an element shows the same
 * thing whether it was selected on the canvas or in the panel.
 *
 * It used to be a summary of its own — the statement, confidence, origin and
 * when it was added — which left out the process, what a principle covers, its
 * group, the withdrawal scores and its sources. Two cards for one element drift
 * apart; one card drawn in two places cannot.
 *
 * @module components/graphs_shared/PinnedElementCard
 */

/** @import { REState } from '../../types.js' */

import { useMemo } from "react";
import { Ctx } from "../text_panel/TextTabContext.js";
import { ElementCard } from "../text_panel/TextTabCards.jsx";
import { useElementBadges } from "../../hooks/useElementBadges.js";
import { useWithdrawalDeltas } from "../../hooks/useWithdrawalDeltas.js";
import { groupsOf } from "../../utils/groupUtils.js";
import { panelCovers } from "../../utils/textTabHelpers.js";

/**
 * @param {Object}           props
 * @param {REState}          props.state
 * @param {string}           props.id - The element pinned.
 * @param {Set<string>}      [props.hiddenLegendKeys] - As the panel is given
 *   it, so "Covers" names what the panel's card names.
 * @param {string}           [props.search]
 * @param {Object|null}      [props.weights]
 * @param {function}         props.onSelect
 * @param {function}         [props.onEditRequest]
 * @param {function}         [props.onWithdrawRequest] - Withhold.
 * @param {function}         [props.onRejectRequest] - Reject.
 * @param {function}         [props.onReinstate] - Accept.
 * @param {function}         [props.onReviseText] - `(id, text)`, from a click
 *   into the statement. Unlike the other actions it leaves the card open: the
 *   rewording is made on the card, which then shows it.
 * @param {function}         [props.onSetConfidence] - `(id, value)`, from the
 *   card's confidence; it too leaves the card open.
 * @param {function}         props.onDone - Closes the pin: after an action,
 *   whose dialog stands in for it, or a selection, which moves elsewhere.
 */
export function PinnedElementCard({
  state,
  id,
  hiddenLegendKeys,
  search = "",
  weights = null,
  onSelect,
  onEditRequest,
  onWithdrawRequest,
  onRejectRequest,
  onReinstate,
  onReviseText = null,
  onSetConfidence = null,
  onDone,
}) {
  const badges = useElementBadges(state.elements);
  const { deltas, scale, updating } = useWithdrawalDeltas(state, weights);
  const pCovers = useMemo(
    () => panelCovers(state, hiddenLegendKeys),
    [state, hiddenLegendKeys],
  );
  // The element as it is now, not the display copy the click carried.
  const e = state.elements.find((x) => x.id === id);
  if (!e) return null;

  const then =
    (fn) =>
    (...args) => {
      fn?.(...args);
      onDone();
    };

  return (
    <Ctx.Provider
      value={{
        state,
        // Selected, so its details show whatever the panel's fold says, and so
        // do its actions.
        selected: id,
        onSelect: then(onSelect),
        selectedRel: null,
        onSelectRel: () => {},
        onEditRequest: then(onEditRequest),
        onWithdrawRequest: then(onWithdrawRequest),
        onRejectRequest: onRejectRequest && then(onRejectRequest),
        onReinstate: then(onReinstate),
        onReviseText,
        onSetConfidence,
        ...badges,
        pCovers,
        search,
        withdrawalDeltas: deltas,
        withdrawalScale: scale,
        withdrawalUpdating: updating,
        groups: groupsOf(state),
        isWide: true,
      }}
    >
      <ElementCard e={e} dim={false} framed={false} />
    </Ctx.Provider>
  );
}
