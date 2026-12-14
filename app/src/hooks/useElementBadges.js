/**
 * @fileoverview The colours of an element card's id badge, for every element.
 * The text panel and the card pinned over the graph both draw element cards,
 * and both take their badges from here.
 * @module hooks/useElementBadges
 */

/** @import { REElement } from '../types.js' */

import { useMemo } from "react";
import { C, getColors, inkOn, typeTokens } from "../constants/colors.js";
import { usePalette } from "./useTheme.js";

/**
 * @param {REElement[]} elements
 * @returns {{
 *   badgeColor: (id: string) => string,
 *   badgeFill: (id: string) => string,
 *   badgeTextColor: (id: string) => string,
 * }} The badge's border, fill and ink.
 */
export function useElementBadges(elements) {
  const palette = usePalette();
  const colorById = useMemo(
    () =>
      new Map(
        elements.map((e) => [
          e.id,
          getColors({ ...e, status: "active" }, palette).stroke,
        ]),
      ),
    [elements, palette],
  );

  // The badge is drawn the way the graph's own +J/+P/+T buttons are drawn — the
  // type's `high` fill with the ink that fill takes (Graph.jsx:97). Both come
  // from the palette in force, so the badge carries the node's colour in every
  // mode rather than only in the one its tones were picked for.
  //
  // It used to write the id in `typeTokens(type).text`, a CSS variable that
  // varies by theme but *not* by contrast mode: in high-contrast the tint and
  // border moved to the accessible ramp while the ink stayed on the default
  // one, so a magenta principle node had a violet principle badge. Two of those
  // six variables were not ramp values at all.
  //
  // `inkOn` rather than `palette.ink` because a badge is an HTML button, and
  // app/CLAUDE.md draws that line: the nodes are the exception to AA, a button
  // is not. `palette.ink` is white in the default mode, which the theory amber
  // carries at only 3.19:1.
  const badgeById = useMemo(
    () =>
      new Map(
        elements.map((e) => {
          const fill = typeTokens(e.type, palette).high;
          return [e.id, { fill, ink: inkOn(fill) }];
        }),
      ),
    [elements, palette],
  );

  return {
    badgeColor: (id) => colorById.get(id) ?? C.dim,
    badgeFill: (id) => badgeById.get(id)?.fill ?? C.border,
    badgeTextColor: (id) => badgeById.get(id)?.ink ?? C.text,
  };
}
