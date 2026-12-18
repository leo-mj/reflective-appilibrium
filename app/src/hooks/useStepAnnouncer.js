/**
 * @fileoverview Says each change of the process through `LiveRegion`.
 *
 * Read off the state as it changes, so every way of changing it is covered —
 * a card, the add bar, an assist tab's Accept, the header — without each
 * handler having to remember to speak. Only undo and redo have to say what
 * they are (`mark`), since a step undone and a step taken back are otherwise
 * the same change seen from either end.
 *
 * Worked out during render, from the state last seen, as the undo notice is
 * dropped in `REState`: the change and what is said of it land in one render.
 *
 * @module hooks/useStepAnnouncer
 */

import { useState } from "react";
import { stepAnnouncement } from "../utils/stepAnnouncement.js";

/**
 * @param {import('../types.js').REState} state
 * @param {{ text: string, step: number }|null} notice - The undo notice.
 * @returns {{
 *   message: { text: string, key: number }|null,
 *   mark: function("undo"|"redo"): void,
 * }}
 */
export function useStepAnnouncer(state, notice) {
  const [seen, setSeen] = useState(state);
  const [verb, setVerb] = useState(null);
  const [message, setMessage] = useState(null);
  // The notice's words each step was said in, so undoing and redoing it say
  // the same words. A new step at a number an undone one had is a different
  // change, and takes its number's words over or clears them.
  const [said, setSaid] = useState({});
  if (seen !== state) {
    const text = stepAnnouncement(seen, state, { verb, notice, said });
    if (!verb && state.round === seen.round + 1) {
      const words = notice?.step === state.round ? notice.text : undefined;
      if (said[state.round] !== words)
        setSaid({ ...said, [state.round]: words });
    }
    setSeen(state);
    setVerb(null);
    if (text) setMessage({ text, key: (message?.key ?? 0) + 1 });
  }
  return {
    message,
    // Called with the press, before the state it changes arrives.
    mark: setVerb,
  };
}
