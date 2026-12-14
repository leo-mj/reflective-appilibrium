/**
 * @fileoverview Shared inline-style constants for TextTab and its sub-components.
 * Kept in a plain .js file so React fast-refresh only-export-components rule is satisfied
 * in the .jsx files that import these.
 * @module constants/textTabStyles
 */

import { C } from "./colors.js";

export const GHOST_BTN_STYLE = {
  background: "none",
  border: `1px solid ${C.border}`,
  borderRadius: 4,
  color: C.dim,
  cursor: "pointer",
  fontSize: 12,
  padding: "4px 9px",
  lineHeight: 1.6,
  // Height is left to the text and padding, which come to about 29. Touchscreens
  // grow it to 36 through the .tap-target class in index.css — a mouse does not
  // need the room, and taking it there made the panel loud.
};

/**
 * Withdraw: outlined, in the panel's own ink. It used to be a filled red, and
 * red says destructive and final — but a withdrawal is undone by Reinstate, and
 * withdrawing is the method working, a judgment earning its place by surviving
 * revision. Red is kept for what cannot be taken back. A step louder than
 * Revise (text colour and a stronger border against dim), so the two are not
 * confused at a glance.
 */
export const WITHDRAW_BTN_STYLE = {
  ...GHOST_BTN_STYLE,
  border: `1px solid ${C.dim}`,
  color: C.text,
};

/**
 * A text card's action, as an icon in a circle — the shape the assist tabs'
 * Accept, Reject and Modify already have, so acting on a card and acting on a
 * suggestion look like one family. Applied by
 * {@link module:components/text_panel/TextTabPrimitives.ActionButtons} with
 * `icons`; the name is the button's `aria-label` and its tooltip.
 *
 * Icons rather than words because they stand over the end of a card's first
 * line, and "Revise Withdraw" in words would cover a third of a narrow panel's. 26px clears WCAG 2.2's 24px target; a touch pointer
 * gets 36 from `.tap-target-square` in index.css.
 */
export const ICON_BTN_STYLE = {
  width: 26,
  height: 26,
  borderRadius: "50%",
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 0,
  flexShrink: 0,
  background: "transparent",
  border: `1.5px solid ${C.border}`,
  color: C.dim,
};

/**
 * An element card's columns: the id badge, then the statement, which starts at
 * one left edge down the list. The actions take no column: they stand over the
 * card's top-right corner (`CardActions`), so the statement has the width.
 */
export const cardGrid = {
  display: "grid",
  gridTemplateColumns: "auto minmax(0, 1fr)",
  columnGap: 8,
  alignItems: "start",
  position: "relative",
};

/**
 * The rule between cards and the room either side of it. 8 rather than the 14
 * it was: the rule already separates them, and at 14 the gaps alone were the
 * height of most of a card on a laptop screen's panel.
 */
export const CARD_STYLE = {
  paddingBottom: 8,
  borderBottom: `1px solid ${C.border}`,
  marginBottom: 8,
};

/**
 * A relation's or an argument premise's row: what the item is (its two ends)
 * and, for a premise, its status chip. The actions are not in it: they have
 * the card's own right-hand column ({@link cardGrid}).
 *
 * Narrow, the chip drops to a line of its own — see {@link cardChips}.
 */
export const cardHeader = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
};

/**
 * What the card is about — the id badge, or a relation's from/type/to. Grouped
 * so it wraps as a unit rather than scattering its parts across the lines that
 * the chips and the buttons are using.
 */
export const cardIdentity = {
  display: "flex",
  alignItems: "center",
  gap: 5,
  flexWrap: "wrap",
  minWidth: 0,
};

/**
 * A card's metadata chips: confidence, origin, round, status, the process a
 * merge brought it from, and the scores the simulation adds.
 *
 * Below the content, not in the header row. They kept arriving — a merge adds a
 * process chip, the simulation a withdrawal score apiece — and any row holding
 * both them and the buttons ends up either two lines deep or with the buttons
 * pushed off onto a line of their own. Under the statement they have the whole
 * width to wrap into, and the header stays what it was worth keeping: the id
 * and the two buttons, which is what the eye is looking for down a list of
 * cards. It is also where `ArgumentCard` has always put its own.
 *
 * Both widths, now: the chips no longer compete with anything for the row, so
 * there is nothing left for a narrow screen to do differently.
 */
/**
 * The claim itself — an element's statement, a relation's explanation, the
 * premises spelled out under an argument. The largest type on a card, since it
 * is what the card is for. It was 11, a notch under the chrome, to fit more
 * cards on screen; that was the wrong trade, and the room now comes from the
 * card's chrome instead — the actions are icons in a column of their own and
 * the gaps between cards are smaller.
 */
export const CONTENT_FONT_SIZE = 13;

/**
 * What is said *about* a claim: the stats' values and the withdrawal scores.
 * Kept at the size the claims used to share with them, so the stats stay the
 * compact block they were and the claim above them reads as the card's point.
 */
export const META_FONT_SIZE = 11;

/**
 * A grid rather than a row, so the fields line up *down* the list as well as
 * across one card. Packed in a row, every field's position depends on the width
 * of the text before it — "Moderate" is wider than "High", so a column of cards
 * had its origins and rounds at a different place on every line. Equal columns
 * of a fixed minimum put each field in the same place in every card, whatever
 * it says.
 *
 * `auto-fill` rather than a fixed count: the panel is dragged to whatever width
 * the reader likes, and the columns are the same in every card at any of them.
 * A value too long for its cell is cut with an ellipsis and keeps its full text
 * in `title` — see {@link module:components/TextTabPrimitives.StatField}.
 *
 * Fields *stretch* to their column, unlike the chips that came before them: a
 * caption over a value is already as narrow as its content looks, and the cell
 * is what the ellipsis needs to measure against. `alignItems: start` because a
 * field whose value wraps — the covered judgments — must not centre itself
 * against the single-line ones beside it.
 *
 * The minimum is in characters of the values' own size, not pixels, because
 * what it has to hold is a phrase: "Round 12 · Step 140", "Withdrawn · Step
 * 37", a model's name as an origin. At 110px "Round 3 · Step 14" lost its step
 * to the ellipsis, and a pixel minimum would lose it again in a wider font.
 */
export const cardStats = {
  display: "grid",
  // Only the column measure reads this: every field sets its own size.
  fontSize: META_FONT_SIZE,
  gridTemplateColumns: "repeat(auto-fill, minmax(22ch, 1fr))",
  alignItems: "start",
  columnGap: 10,
  rowGap: 4,
};

/**
 * The rule under a card's claim. What is above it is the statement; what is
 * below is everything said about it.
 */
export const cardDivider = {
  marginTop: 6,
  paddingTop: 5,
  borderTop: `1px solid ${C.border}`,
};

/**
 * The one chip that stays in a header row: the status of a single premise in an
 * argument card, which belongs to its own line rather than to the card.
 *
 * @param {boolean} isWide - Narrow gives it a line of its own.
 */
export const cardChips = (isWide) => ({
  display: "flex",
  alignItems: "center",
  gap: 4,
  flexWrap: "wrap",
  ...(isWide ? null : { order: 1, flexBasis: "100%" }),
});

export const META_LABEL_STYLE = {
  fontSize: 11,
  fontStyle: "italic",
  marginTop: 5,
  lineHeight: 1.5,
};

export const CLUSTER_CARD_STYLE = {
  display: "flex",
  alignItems: "center",
  gap: 4,
  // A cluster member is an element's statement, so it takes the same size the
  // element's own card gives it.
  fontSize: CONTENT_FONT_SIZE,
  paddingBottom: 3,
  borderBottom: `1px solid ${C.border}`,
};
