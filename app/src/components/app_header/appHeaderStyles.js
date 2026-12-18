/**
 * @fileoverview Shared button style helpers for AppHeader layouts.
 * @module components/app_header/appHeaderStyles
 */

import { C } from "../../constants/colors.js";

/** Standard icon/action button style. */
export const btn = (active) => ({
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 4,
  height: 36,
  padding: "0 12px",
  boxSizing: "border-box",
  borderRadius: 4,
  border: `1px solid ${C.border}`,
  cursor: "pointer",
  fontSize: 12,
  background: active ? C.border : "transparent",
  color: active ? C.text : C.dim,
});

/**
 * The one height of every control in the wide header: the meta-tabs, the
 * sub-tabs, Text/Graph/Focus, Close round, Undo, ? and ☰. Controls of two
 * heights side by side read as two rows that failed to line up — the 11px
 * Text/Graph/Focus switch beside 36px tabs did — and 30px is the meta-tabs'
 * height, the smallest of what was there.
 */
export const WIDE_CONTROL_HEIGHT = 30;

/** {@link btn} at the wide header's one height. */
export const wideBtn = (active) => ({
  ...btn(active),
  height: WIDE_CONTROL_HEIGHT,
  padding: "0 10px",
});

/**
 * Centres a header dialog in the window by layout: the box is placed on whole
 * pixels whatever its size. `top: 50%` with `translate(-50%, -50%)` put any box
 * of odd height (or width) on a half pixel, and a transform is not snapped, so
 * every line of text in it was drawn blurred — and the settings modal, whose
 * status message changes its height, went sharp and blurred as it was used.
 * `ModalShell` centres by flexbox for the same reason, and `NodeTooltip` dropped
 * its translate for it too. Spread first, so a dialog's own `maxHeight` holds.
 */
export const centredDialog = {
  position: "fixed",
  inset: 0,
  margin: "auto",
  height: "fit-content",
};

/** Shared icon span style used in both header menu layouts. */
export const menuIconStyle = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: 20,
  flexShrink: 0,
};

/**
 * Horizontal rule between menu sections. Render as <div style={menuDividerStyle} />.
 * Unshrinkable: in the narrow menu's capped column a rule has no content to
 * hold it open, so it would be the first thing squeezed away.
 */
export const menuDividerStyle = {
  height: 1,
  flexShrink: 0,
  background: C.border,
  margin: "2px 0",
};

/**
 * One labelled block of the ☰ menu. Both layouts group the same rows under the
 * same headings, in the same order — Content, Model, Appearance, Text panel,
 * Session — so that what a setting reaches is legible from where it sits: the
 * two that change what the app works with are at the top, the two that dress a
 * single panel are near the bottom.
 *
 * A block is one element so the tour can ring a whole section rather than pick
 * out single rows.
 */
export const menuGroupStyle = {
  display: "flex",
  flexDirection: "column",
  gap: 2,
};

/** Heading over a {@link menuGroupStyle} block. */
export const menuHeadingStyle = {
  fontSize: 10,
  color: C.dim,
  fontWeight: "bold",
  padding: "4px 4px 2px",
  letterSpacing: "0.05em",
};

/** Vertical divider between inline toolbar buttons. Render as <div style={inlineDividerStyle} />. */
export const inlineDividerStyle = {
  width: 1,
  height: 20,
  background: C.border,
  alignSelf: "center",
  margin: "0 4px",
};

/** Connected-tab style for Analyze / Assist meta-tab buttons (wide layout). */
export const metaTabBtn = (active) => ({
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  height: WIDE_CONTROL_HEIGHT,
  padding: "0 14px",
  boxSizing: "border-box",
  borderRadius: "4px 4px 0 0",
  border: `1px solid ${C.border}`,
  borderBottom: `1px solid ${active ? C.bg : C.border}`,
  marginBottom: active ? -1 : 0,
  cursor: "pointer",
  fontSize: 12,
  fontWeight: active ? "600" : "normal",
  background: active ? C.border : "transparent",
  color: active ? C.text : C.dim,
  position: "relative",
  zIndex: active ? 1 : 0,
});
