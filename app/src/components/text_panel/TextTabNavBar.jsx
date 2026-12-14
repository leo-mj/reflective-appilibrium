/**
 * @fileoverview Horizontal navigation bar with section jump buttons, a search
 * input and the cards' details toggle.
 * Purely presentational — no context dependency.
 * @module components/TextTabNavBar
 */

import { C } from "../../constants/colors.js";
import { Tooltip } from "../Tooltip.jsx";

/** "judgments" → "Judgments". Three of the pills are single letters on their own. */
const titleCase = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/**
 * @param {Object}   props
 * @param {Array}    props.navItems      - [{ key, label, name, count }] filtered to visible sections.
 * @param {string}   props.activeSection - Key of the currently scrolled-to section.
 * @param {function} props.isCollapsed   - (key) => boolean
 * @param {string}   props.search        - Current search query.
 * @param {function} props.onSearch      - Called with the new query string.
 * @param {function} props.onNavigate    - Called with the section key when a pill is clicked.
 * @param {boolean}  [props.isWide=true] - Narrow drops the pills for a full-width search.
 * @param {{ shown: boolean, onToggle: function(): void }} [props.details] -
 *   The cards' details fold. It is one answer for the whole panel, so it is
 *   one button here rather than one on every card.
 */
export function NavBar({
  navItems,
  activeSection,
  isCollapsed,
  search,
  onSearch,
  onNavigate,
  isWide = true,
  details,
}) {
  if (!navItems.length) return null;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 4,
        minHeight: "2em",
        padding: "4px",
        borderBottom: `1px solid ${C.border}`,
        background: C.bg,
        flexShrink: 0,
        flexWrap: "wrap",
      }}
    >
      {/* On a phone the pills wrap onto two rows and squeeze the search into a
          corner, so the search takes the bar to itself. The sections stay
          reachable by scrolling. */}
      {isWide &&
        navItems.map((item) => {
          const isActive = activeSection === item.key && !isCollapsed(item.key);
          const name = titleCase(item.name ?? item.label);
          return (
            <Tooltip key={item.key} text={`Jump to ${name}`}>
              <button
                onClick={() => onNavigate(item.key)}
                // The pill's own letter too, where it is not the word: a name
                // has to contain the visible label (WCAG 2.5.3).
                aria-label={`Jump to ${item.name ?? item.label}${
                  item.name && item.name !== item.label.toLowerCase()
                    ? `, ${item.label}`
                    : ""
                }${item.count != null ? `, ${item.count}` : ""}`}
                aria-current={isActive ? "true" : undefined}
                style={{
                  // 26px clears WCAG 2.5.8's 24px target; the pills are wide-only,
                  // so this is a pointer's target, not a finger's.
                  minHeight: 26,
                  boxSizing: "border-box",
                  padding: "2px 8px",
                  borderRadius: 8,
                  fontSize: 11,
                  cursor: "pointer",
                  border: `1px solid ${isActive ? C.text : C.border}`,
                  background: isActive ? C.border : "transparent",
                  color: isActive ? C.text : C.dim,
                  fontWeight: isActive ? "bold" : "normal",
                  transition: "all 0.15s",
                }}
              >
                {item.label}
                {item.count != null ? ` (${item.count})` : ""}
              </button>
            </Tooltip>
          );
        })}
      <input
        type="search"
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        placeholder="Search…"
        // A placeholder is no name: it goes when typing starts, and not every
        // screen reader reads it.
        aria-label="Search elements and relations"
        style={{
          boxSizing: "border-box",
          // The native search field draws a tinted line of its own above the
          // box, which showed once the box was made shorter than its default.
          appearance: "none",
          WebkitAppearance: "none",
          border: `1px solid ${search ? C.text : C.border}`,
          background: "transparent",
          color: C.text,
          // No `outline: "none"`: that left a keyboard reader no sign of having
          // arrived in the box, the border changing only once text was typed.
          ...(isWide
            ? {
                // Pill height, and it takes what is left of the pills' last row
                // rather than a share of the bar — at a fixed 30% it wrapped onto
                // a row of its own.
                minHeight: 26,
                padding: "2px 7px",
                borderRadius: 8,
                fontSize: 12,
                flex: "1 1 90px",
                minWidth: 90,
              }
            : {
                // 16px on a phone, below which iOS zooms the page on focus.
                minHeight: 36,
                padding: "4px 7px",
                borderRadius: 10,
                fontSize: 16,
                // The row, less the details button when there is one.
                flex: "1 1 0",
                minWidth: 0,
              }),
        }}
      />
      {details && (
        <Tooltip
          text={
            details.shown
              ? "Hide each card's confidence, origin, step and status."
              : "Show each card's confidence, origin, step and status."
          }
        >
          <button
            type="button"
            onClick={details.onToggle}
            aria-pressed={details.shown}
            className="tap-target"
            style={{
              // A pill, lit while the details are shown, as a section pill is
              // lit for the section in view.
              minHeight: isWide ? 26 : 36,
              boxSizing: "border-box",
              padding: "2px 8px",
              borderRadius: isWide ? 8 : 10,
              fontSize: isWide ? 11 : 13,
              cursor: "pointer",
              border: `1px solid ${details.shown ? C.text : C.border}`,
              background: details.shown ? C.border : "transparent",
              color: details.shown ? C.text : C.dim,
              flexShrink: 0,
            }}
          >
            Details
          </button>
        </Tooltip>
      )}
    </div>
  );
}
