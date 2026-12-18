/**
 * @fileoverview The text panel's cards as one list for the keyboard.
 *
 * The list is **one Tab stop**: Tab lands on the card last worked on — the
 * selected one, or the first — and the arrows, ↑/← and ↓/→ alike (Home/End),
 * move from card to card. A
 * card's own controls — its badge, actions, confidence, group — are reached by
 * Tab from that card, and only from it; every other card's are taken out of
 * the Tab order. Before, each card was four or five stops, so the thirtieth
 * was over a hundred presses away.
 *
 * On a card, **Enter** (or F2) opens its text for rewording, and **Space**
 * selects it. Selecting rebuilds the panel around the selection, which
 * unmounted the control that had the focus and dropped it to the page; the
 * focus is now put back on the card by its key (`data-card-key`) once the
 * panel has been rebuilt — wherever the card has gone.
 *
 * The Tab order is kept by setting `tabindex` on the cards and the controls in
 * them after each render (`applyRovingFocus`), rather than by every control
 * taking a prop: a control added to a card later is covered without knowing
 * about any of this.
 *
 * @module components/text_panel/cardFocus
 */

import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/** A card's root, which carries its key. */
export const CARD_SELECTOR = "[data-card-key]";

/**
 * The folded section an arrow from `card` would pass on its way to `next` —
 * the nearest, in the direction of `move` — or null. With no `next`, any
 * folded section beyond the card counts: the arrow is at the end of what is
 * open.
 *
 * @param {HTMLElement} list
 * @param {HTMLElement} card
 * @param {HTMLElement|undefined} next
 * @param {1|-1} move
 * @returns {HTMLElement|null}
 */
function foldedOnTheWay(list, card, next, move) {
  const after = (a, b) =>
    !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const between = [
    ...list.querySelectorAll("[data-card-section][data-folded]"),
  ].filter((section) =>
    move === 1
      ? after(card, section) && (!next || after(section, next))
      : after(section, card) &&
        !section.contains(card) &&
        (!next || after(next, section)),
  );
  return (move === 1 ? between[0] : between.at(-1)) ?? null;
}

/**
 * Where Page Down or Page Up goes from `card`: a section's first card, or a
 * folded section to open and go into. Page Down goes to the next section;
 * Page Up to the start of this one, and from there to the previous one's
 * start. A section is anything marked `data-card-section` that holds cards or
 * is folded over some; past the last or before the first, the list's own last
 * or first card.
 *
 * @param {HTMLElement} list
 * @param {HTMLElement} card
 * @param {1|-1} move
 * @returns {{ card: HTMLElement }|{ open: HTMLElement }|null}
 */
export function sectionJump(list, card, move) {
  const after = (a, b) =>
    !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const into = (section) =>
    section.hasAttribute("data-folded")
      ? { open: section }
      : { card: cardsIn(section)[0] };
  const sections = [...list.querySelectorAll("[data-card-section]")].filter(
    (section) =>
      section.hasAttribute("data-folded") || cardsIn(section).length > 0,
  );
  const cards = cardsIn(list);
  if (move === 1) {
    const next = sections.find(
      (section) => after(card, section) && !section.contains(card),
    );
    if (next) return into(next);
    return cards.at(-1) === card ? null : { card: cards.at(-1) };
  }
  const own = card.closest("[data-card-section]");
  if (own && list.contains(own) && cardsIn(own)[0] !== card)
    return { card: cardsIn(own)[0] };
  const previous = sections.findLast(
    (section) => after(section, card) && !section.contains(card),
  );
  if (previous) return into(previous);
  return cards[0] === card ? null : { card: cards[0] };
}

/**
 * Focuses a card a page key went to, and where it starts a section, brings
 * the section's heading to the top of the panel: focusing alone scrolls only
 * as far as the card, which going down leaves at the panel's bottom edge,
 * under the cards of the section just left.
 */
function goTo(card) {
  const section = card.closest("[data-card-section]");
  if (section && cardsIn(section)[0] === card) {
    card.focus({ preventScroll: true });
    section.scrollIntoView?.({ block: "start" });
  } else card.focus();
}

/**
 * Focuses a card gone to from elsewhere in the panel, in the middle of it: a
 * card at the panel's edge, where focusing alone leaves it, is not one a
 * reader who clicked their way there sees arrive.
 */
function centre(card) {
  card.focus({ preventScroll: true });
  card.scrollIntoView?.({ block: "center" });
}

/** What can take the Tab key inside a card. */
const FOCUSABLE =
  "a[href], button, input, select, textarea, [tabindex]:not([data-card-key])";

/** Where a control's own `tabindex` is kept while the list has taken it. */
const HELD = "data-roving-tabindex";

/** A card's key, as `data-card-key` carries it. */
export const cardKey = {
  element: (id) => `el:${id}`,
  relation: (r) => `rel:${r.from}>${r.to}:${r.type}:${r.addedRound ?? 1}`,
  argument: (rels) => `arg:${rels[0].argumentId}`,
  group: (id) => `grp:${id}`,
};

/** The cards in the list, in reading order. A folded section's cards are not
 * rendered, so every card there is is one to stop at. */
export function cardsIn(list) {
  return list ? [...list.querySelectorAll(CARD_SELECTOR)] : [];
}

/**
 * Makes the card keyed `current` the list's one Tab stop — the first card,
 * where no card has that key — and takes every other card's controls out of
 * the Tab order, putting back those of the card that has it.
 *
 * @param {HTMLElement|null} list
 * @param {string|null} current
 * @returns {string|null} The key of the card that is the stop.
 */
export function applyRovingFocus(list, current) {
  const cards = cardsIn(list);
  const stop =
    cards.find((card) => card.dataset.cardKey === current) ?? cards[0] ?? null;
  for (const card of cards) {
    const isStop = card === stop;
    card.tabIndex = isStop ? 0 : -1;
    for (const control of card.querySelectorAll(FOCUSABLE)) {
      if (isStop) {
        if (!control.hasAttribute(HELD)) continue;
        const own = control.getAttribute(HELD);
        if (own === "") control.removeAttribute("tabindex");
        else control.setAttribute("tabindex", own);
        control.removeAttribute(HELD);
      } else if (!control.hasAttribute(HELD)) {
        control.setAttribute(HELD, control.getAttribute("tabindex") ?? "");
        control.setAttribute("tabindex", "-1");
      }
    }
  }
  return stop?.dataset.cardKey ?? null;
}

/** What the cards ask of the list: see {@link useCardFocus}. */
export const CardFocusCtx = createContext(null);

/** For a card: `{ keep(key) }`, or null outside the panel's list. */
export const useCardFocusList = () => useContext(CardFocusCtx);

/**
 * The list's side: which card is the stop, the arrow keys, and putting the
 * focus back on a card the panel has just rebuilt.
 *
 * @param {{ current: HTMLElement|null }} listRef
 * @param {string|null} preferred - The card to be the stop until the reader
 *   has been on one: the selection's.
 * @param {function(string): void} [onUnfold] - Opens the section of that key.
 *   An arrow that would pass a folded section (`data-card-section` with
 *   `data-folded`) opens it instead and goes to its nearest card — the first
 *   going down, the last going up — rather than skipping what it holds.
 *   Page Down and Page Up go from section to section (`sectionJump`), and
 *   open a folded one the same way.
 * @returns {{
 *   onKeyDown: function, onFocus: function,
 *   context: { keep: function(string): void },
 * }}
 */
export function useCardFocus(listRef, preferred, onUnfold) {
  const [current, setCurrent] = useState(null);
  // A card to put the focus back on once the list has been rebuilt.
  const pending = useRef(null);
  // A section an arrow has opened, and which end of it to go to.
  const opening = useRef(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    const stop = applyRovingFocus(list, current ?? preferred);
    // On the render the opening brought, and only that one: a section with
    // nothing in it by then is not one to pull the focus into later.
    if (opening.current && list) {
      const { key: section, edge, top, target } = opening.current;
      opening.current = null;
      const cards = cardsIn(
        list.querySelector(`[data-card-section="${section}"]`),
      );
      const wanted = target && cards.find((c) => c.dataset.cardKey === target);
      if (wanted) centre(wanted);
      else if (cards.length) {
        const card = edge === "first" ? cards[0] : cards.at(-1);
        if (top) goTo(card);
        else card.focus();
      }
    }
    if (!pending.current || !list) return;
    const { key, fallback, move } = pending.current;
    const card = cardsIn(list).find((c) => c.dataset.cardKey === key);
    if (!card) {
      // Gone from the list — withdrawn where withdrawn items are hidden —
      // so to the card that was next to it, if the focus was dropped. With
      // none, to the list's stop: a group selected leaves the panel showing
      // its members, its own card gone, and the stop is the first of them.
      const near =
        cardsIn(list).find((c) => c.dataset.cardKey === fallback) ??
        cardsIn(list).find((c) => c.dataset.cardKey === stop);
      const active = document.activeElement;
      if (near && (!active || active === document.body)) {
        pending.current = null;
        near.focus({ preventScroll: true });
      }
      return;
    }
    // Still in the card: the rebuild has not come yet — a select button's
    // Enter asks before its click selects — so hold on to it. Likewise in a
    // dialog the card opened (an element's withdrawal asks for a reason): the
    // change comes when it closes.
    const active = document.activeElement;
    if (card.contains(active) || active?.closest?.('[role="dialog"]')) return;
    pending.current = null;
    // Put back only if it was dropped: a reader who has moved on keeps it.
    // `move` takes it from elsewhere in the list too: a member's badge on a
    // cluster's card, which stays where it was when selecting rebuilds.
    if (!active || active === document.body)
      card.focus({ preventScroll: true });
    else if (move && list.contains(active)) centre(card);
  });

  return {
    // The card the focus is on, or in, becomes the stop: Tab comes back to it.
    onFocus: (ev) => {
      const card = ev.target.closest?.(CARD_SELECTOR);
      if (card && listRef.current?.contains(card))
        setCurrent(card.dataset.cardKey);
    },
    onKeyDown: (ev) => {
      if (!ev.target.matches?.(CARD_SELECTOR)) return;
      // ← and → as ↑ and ↓: the list has one dimension, and a reader reaching
      // for either pair should not have to know which one it answers.
      // Page Down and Page Up by section: the arrows alone took dozens of
      // presses to get from the judgments to the arguments.
      const page = { PageDown: 1, PageUp: -1 }[ev.key];
      if (page) {
        ev.preventDefault();
        const to = sectionJump(listRef.current, ev.target, page);
        if (to?.open) {
          opening.current = {
            key: to.open.dataset.cardSection,
            edge: "first",
            top: true,
          };
          onUnfold?.(to.open.dataset.cardSection);
        } else if (to?.card) goTo(to.card);
        return;
      }
      const move = {
        ArrowDown: 1,
        ArrowRight: 1,
        ArrowUp: -1,
        ArrowLeft: -1,
        Home: "first",
        End: "last",
      }[ev.key];
      if (move === undefined) return;
      const cards = cardsIn(listRef.current);
      const at = cards.indexOf(ev.target);
      if ((move === 1 || move === -1) && onUnfold) {
        const folded = foldedOnTheWay(
          listRef.current,
          ev.target,
          cards[at + move],
          move,
        );
        if (folded) {
          ev.preventDefault();
          opening.current = {
            key: folded.dataset.cardSection,
            edge: move === 1 ? "first" : "last",
          };
          onUnfold(folded.dataset.cardSection);
          return;
        }
      }
      const to =
        move === "first"
          ? 0
          : move === "last"
            ? cards.length - 1
            : Math.max(0, Math.min(cards.length - 1, at + move));
      ev.preventDefault();
      cards[to]?.focus();
    },
    context: {
      /**
       * Goes to the card of that key — a premise's, from its id on an
       * argument's card — opening `section` first where that is folded over
       * it. False where the card is in neither, for the caller to bring it
       * into the list another way.
       *
       * @param {string} key
       * @param {{ section?: string }} [where]
       * @returns {boolean}
       */
      goTo: (key, { section } = {}) => {
        const list = listRef.current;
        const card = cardsIn(list).find((c) => c.dataset.cardKey === key);
        if (card) {
          centre(card);
          return true;
        }
        const folded =
          section &&
          list?.querySelector(`[data-card-section="${section}"][data-folded]`);
        if (!folded || !onUnfold) return false;
        opening.current = { key: section, target: key };
        onUnfold(section);
        return true;
      },
      /**
       * The focus goes back to this card after the coming rebuild — or, with
       * `orNeighbour`, to the card next to it, where the change takes it out
       * of the list. With `move`, it goes to the card even where the focus
       * was not dropped but is still somewhere else in the list.
       */
      keep: (key, { orNeighbour = false, move = false } = {}) => {
        let fallback = null;
        if (orNeighbour) {
          const cards = cardsIn(listRef.current);
          const at = cards.findIndex((c) => c.dataset.cardKey === key);
          if (at >= 0)
            fallback = (cards[at + 1] ?? cards[at - 1])?.dataset.cardKey;
        }
        pending.current = { key, fallback, move };
        setCurrent(key);
      },
    },
  };
}

/** What selects the card it is in when clicked: the badge, or the select
 * button of a relation's or argument's row — and the row around it. */
const SELECTS_CARD = "[data-card-select], [data-card-row]";

/**
 * A card's side of a click, from its root's `onClick`: a click that selects
 * the card hands the focus to the card, as Space does, so the keys go on from
 * there — Enter rewords it. Left on the badge, the focus made Enter press the
 * badge again, which took the selection away; and selecting rebuilds the
 * panel, which dropped it to the page in any case.
 *
 * Focused from a pointer, the card shows no keyboard mark: `:focus-visible`
 * follows the last input, not the call.
 *
 * @param {MouseEvent} ev
 * @param {Object} card
 * @param {string} card.cardKey
 * @param {{ keep: function }|null} card.list - From `useCardFocusList`.
 */
export function cardClick(ev, { cardKey: key, list }) {
  if (!list || !ev.target.closest?.(SELECTS_CARD)) return;
  list.keep(key);
  ev.currentTarget.focus({ preventScroll: true });
}

/**
 * A card's side: the keys that act on it, from its root's `onKeyDown`. Only
 * keys pressed on the card itself — not in a control inside it, which answers
 * its own.
 *
 * @param {KeyboardEvent} ev
 * @param {Object}   card
 * @param {string}   card.cardKey
 * @param {function} card.onSelect - Space.
 * @param {function} [card.onEdit] - Enter or F2: opens its text.
 * @param {function} [card.onRemove] - Delete or Backspace: what its Withdraw
 *   or Reinstate button does — whichever the card offers; on an element's,
 *   Withhold or Accept.
 * @param {function} [card.onReject] - R, on an element's: Reject, or Accept
 *   where it is rejected (`stateKeysFor` in elementStates.js).
 * @param {{ keep: function }|null} card.list - From `useCardFocusList`.
 */
export function cardKeyDown(
  ev,
  { cardKey: key, onSelect, onEdit, onRemove, onReject, list },
) {
  // A press on a select button inside the card selects too, and the panel
  // rebuilds under it just the same: the focus comes back to the card.
  if (
    ev.target !== ev.currentTarget &&
    ev.target.closest?.("[data-card-select]") &&
    (ev.key === "Enter" || ev.key === " ")
  ) {
    list?.keep(key);
    return;
  }
  if (ev.target !== ev.currentTarget) return;
  if (ev.key === " ") {
    ev.preventDefault();
    list?.keep(key);
    onSelect();
  } else if ((ev.key === "Enter" || ev.key === "F2") && onEdit) {
    ev.preventDefault();
    onEdit();
  } else if ((ev.key === "Delete" || ev.key === "Backspace") && onRemove) {
    // Backspace too: a Mac keyboard's Delete key sends it.
    ev.preventDefault();
    list?.keep(key, { orNeighbour: true });
    onRemove();
  } else if (
    ev.key.toLowerCase() === "r" &&
    !ev.ctrlKey &&
    !ev.metaKey &&
    !ev.altKey &&
    onReject
  ) {
    // Not with a modifier: Ctrl/⌘+R is the browser's reload.
    ev.preventDefault();
    list?.keep(key, { orNeighbour: true });
    onReject();
  }
}
