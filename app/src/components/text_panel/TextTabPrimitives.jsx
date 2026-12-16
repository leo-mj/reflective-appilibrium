/**
 * @fileoverview Atom-level building blocks for the TextTab.
 * None of these components orchestrate layout — they are used as
 * ingredients by TextTabCards and TextTabSections.
 * @module components/TextTabPrimitives
 */

import { useContext } from "react";
import { C } from "../../constants/colors.js";
import {
  CONTENT_FONT_SIZE,
  GHOST_BTN_STYLE,
  ICON_BTN_STYLE,
  META_FONT_SIZE,
} from "../../constants/textTabStyles.js";
import {
  CheckIcon,
  EditIcon,
  RevertIcon,
  WithdrawIcon,
  XIcon,
} from "../Icons.jsx";
import { Ctx } from "./TextTabContext.js";
import { Tooltip } from "../Tooltip.jsx";
import { cardKey, cardKeyDown, useCardFocusList } from "./cardFocus.js";

// ─── Highlight ────────────────────────────────────────────────────────────────

export function Highlight({ text, query }) {
  if (!query || !text) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark
        key={i}
        style={{
          background: C.supports + "44",
          color: "inherit",
          borderRadius: 2,
          padding: "0 1px",
        }}
      >
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

// ─── MetaChip ─────────────────────────────────────────────────────────────────

/**
 * Consistently-styled bordered pill for a *set* of short values — the ids a
 * principle covers, a cluster's members.
 *
 * It is no longer how a card's own metadata is drawn: a chip has to carry its
 * own name inside it ("Confidence: Moderate"), which spends the width twice and
 * leaves a row of pills that look alike. Those are {@link StatField}s now, and
 * what is left for a chip is the case it was always right for — several values
 * of one kind, where the name belongs to the set rather than to each.
 *
 * As wide as its text, capped at its container and cut with an ellipsis if it
 * does not fit, so `title` is worth passing on anything long. That text goes
 * through {@link module:components/Tooltip}, not the DOM's `title` — the app
 * has one tooltip, and a native one differs from it in look, in delay and in
 * being unreachable by a finger.
 *
 * The border is the chip's own colour at a third, *when that colour can be
 * faded* — a status tag's hex can, and the theme tokens cannot: `C.dim` is
 * `var(--c-dim)`, and `var(--c-dim)55` is not a colour, so the whole
 * declaration was dropped and the default chip had no border at all. Those fall
 * back to the panel's border token, which is the line they wanted in the first
 * place.
 */
export function MetaChip({ color = C.dim, title, children }) {
  return (
    <Tooltip text={title}>
      <span
        style={{
          fontSize: 10,
          padding: "1px 4px",
          borderRadius: 4,
          border: `1px solid ${color.startsWith("#") ? `${color}55` : C.border}`,
          color,
          lineHeight: 1.5,
          flexShrink: 0,
          whiteSpace: "nowrap",
          minWidth: 0,
          maxWidth: "100%",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {children}
      </span>
    </Tooltip>
  );
}

// ─── Section header ───────────────────────────────────────────────────────────

/**
 * @param {Object} props
 * @param {string} props.title
 * @param {function} [props.onAdd] - Renders a "+" at the trailing edge.
 * @param {string} [props.addLabel] - Its accessible name. "+" on its own is a
 *   name with no word in it, which tells a screen reader nothing about what
 *   pressing it would do — and the visible title usually carries a count, so it
 *   cannot stand in.
 * @param {boolean} [props.collapsed]
 * @param {function} [props.onToggle]
 */
export function SectionHeader({ title, onAdd, addLabel, collapsed, onToggle }) {
  // The fold is a button, filling the header beside the "+": it was the whole
  // header's click, on a div, which no keyboard could reach — a reader without
  // a mouse could open no section the panel had closed. Not the header itself
  // as the button, since the "+" is a button inside it, and a button may not
  // hold another.
  const label = (
    <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
      {onToggle && (
        <span
          aria-hidden="true"
          style={{
            fontSize: 10,
            transition: "transform 0.15s",
            display: "inline-block",
            transform: collapsed ? "rotate(-90deg)" : "rotate(0deg)",
          }}
        >
          ▼
        </span>
      )}
      {title}
    </span>
  );
  return (
    <div
      style={{
        position: "sticky",
        top: 0,
        zIndex: 1,
        background: C.bg,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        fontSize: 12,
        fontWeight: "bold",
        letterSpacing: 1.5,
        color: C.dim,
        textTransform: "uppercase",
        padding: "14px 0 6px",
        borderBottom: `1px solid ${C.border}`,
        marginBottom: collapsed ? 0 : 10,
        userSelect: "none",
      }}
    >
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          style={{
            all: "unset",
            flex: 1,
            cursor: "pointer",
            // `all: unset` takes the focus ring with it; this puts it back.
            outline: "revert",
          }}
        >
          {label}
        </button>
      ) : (
        label
      )}
      {onAdd && (
        <Tooltip text={addLabel ?? `Add to ${title}`}>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onAdd();
            }}
            aria-label={addLabel ?? `Add to ${title}`}
            className="tap-target-square"
            style={{
              ...GHOST_BTN_STYLE,
              fontSize: 13,
              padding: "0 5px 1px",
              fontWeight: "bold",
              letterSpacing: 0,
              textTransform: "none",
            }}
          >
            +
          </button>
        </Tooltip>
      )}
    </div>
  );
}

// ─── Badge ────────────────────────────────────────────────────────────────────

/**
 * The clickable element id — J1, P2 — that selects an element and highlights it
 * in the graph.
 *
 * A button rather than the span it used to be: it is the only way to select an
 * element from the text, and as a span it had no focus, answered no keypress,
 * and announced itself to a screen reader as a piece of text. `aria-pressed`
 * carries the selection, which was previously visible only as a colour.
 *
 * Filled with the type's own node colour and written in the ink that fill takes,
 * exactly as the graph's `+J/+P/+T` buttons are — so a `P` badge and a principle
 * node are the same colour in whichever mode is in force. It was a tinted chip
 * before, and a tint cannot be: the ink then has to read against the *panel*,
 * and the node ramps hold no tone dark enough to do that on the light one.
 *
 * Selection is a ring outside the border rather than a stronger tint, which a
 * solid fill leaves no room for.
 *
 * `member`: on a card that is not the element's own — a group's or a
 * cluster's member row. It selects the element, as any badge does, and the
 * focus then goes to the element's own card (`keep` with `move`), which
 * selecting puts at the top of the panel: the group's card goes in the
 * rebuild, and a cluster's stays far down the list. Nor is it the card's
 * select button, which would hand the focus to the group or cluster.
 */
export function Badge({ id, inert = false, member = false }) {
  const { badgeColor, badgeFill, badgeTextColor, selected, onSelect } =
    useContext(Ctx);
  const list = useCardFocusList();
  const stroke = badgeColor(id);
  const fill = badgeFill(id);
  const ink = badgeTextColor(id);
  const isSelected = selected === id;
  // `inert`: drawn as a badge, doing nothing, for a row about a relation — its
  // ends are named, not offered. As buttons there they announced "Select J1"
  // and, by their click bubbling to the row, selected the relation instead.
  if (inert)
    return (
      <span
        style={{
          fontSize: 12,
          fontWeight: "bold",
          padding: "1px 7px",
          marginRight: "5px",
          borderRadius: 4,
          background: fill,
          color: ink,
          border: `1px solid ${stroke}`,
          flexShrink: 0,
          lineHeight: 1.8,
          width: "3em",
          textAlign: "center",
          display: "inline-block",
          boxSizing: "border-box",
        }}
      >
        {id}
      </span>
    );
  return (
    <button
      type="button"
      onClick={() => {
        if (member) list?.keep(cardKey.element(id), { move: true });
        onSelect((prev) => (prev === id ? null : id));
      }}
      // "J1" alone is an accessible name with no word in it — it tells a screen
      // reader nothing about what pressing it would do. The visible text is
      // kept inside the label, as WCAG 2.5.3 requires of any control that has
      // one, so voice control still reaches it by the name on screen.
      aria-label={`Select ${id}`}
      aria-pressed={isSelected}
      // The card it sits on keeps the focus once selecting has rebuilt the
      // panel (cardFocus.js).
      data-card-select={!member || undefined}
      className="tap-target-sm"
      style={{
        fontSize: 12,
        fontWeight: "bold",
        padding: "1px 7px",
        marginRight: "5px",
        borderRadius: 4,
        background: fill,
        color: ink,
        border: `1px solid ${stroke}`,
        // Selected: a ring standing off the badge. It was a 2px shadow tight
        // to it, in its own border colour, which read as a slightly larger
        // badge rather than a ring. The keyboard's mark on a card is the same
        // ring (index.css, `--select-ring`): one look for "this card".
        ...(isSelected && { outline: `2px solid ${stroke}`, outlineOffset: 2 }),
        "--select-ring": stroke,
        flexShrink: 0,
        lineHeight: 1.8,
        cursor: "pointer",
        width: "3em",
        textAlign: "center",
      }}
    >
      {id}
    </button>
  );
}

// ─── Status label ─────────────────────────────────────────────────────────────

const TAG_COLOR = {
  withdrawn: C.withdrawnMark,
  rejected: C.rejectedMark,
  revised: C.revised,
  reinstated: C.supports,
};

/**
 * The last thing that happened to an item, dated by the step it happened at.
 * Renders nothing for an item nothing has happened to.
 *
 * @param {Object} props
 * @param {{ type: string, round: number }|null} [props.tag]
 *   From {@link module:utils/stateUtils.statusTag}.
 */
export function StatusLabel({ tag }) {
  const color = TAG_COLOR[tag?.type];
  if (!color) return null;
  return (
    <MetaChip color={color}>
      {tag.type}
      {tag.round ? ` · Step ${tag.round}` : ""}
    </MetaChip>
  );
}

/**
 * What last happened to the item, as a stat field: "Status / Withdrawn ·
 * Step 8", coloured by the event. Renders nothing for an item nothing has
 * happened to, so an untouched card carries no such column at all.
 *
 * @param {Object} props
 * @param {{ type: string, round?: number }|null} [props.tag] - From `statusTag`.
 */
export function StatusField({ tag }) {
  const color = TAG_COLOR[tag?.type];
  if (!color) return null;
  const word = `${tag.type[0].toUpperCase()}${tag.type.slice(1)}`;
  const text = `${word}${tag.round ? ` · Step ${tag.round}` : ""}`;
  return (
    <StatField label="Status" color={color} title={text}>
      {text}
    </StatField>
  );
}

// ─── Stat fields ──────────────────────────────────────────────────────────────

/**
 * A stat's caption: the field name over the value, and the header of a stat
 * section. Small, spaced and upper-cased *in CSS* rather than in the string —
 * the DOM keeps "Confidence", which is what a test or a copied selection reads.
 */
const STAT_LABEL_STYLE = {
  fontSize: 9,
  fontWeight: 600,
  letterSpacing: 0.9,
  textTransform: "uppercase",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

/**
 * One of a card's stats: its name above, its value below.
 *
 * A caption and a value rather than the bordered chip this used to be. A chip
 * has to carry its own name inside it — "Confidence: Moderate" — which spends
 * the width twice and leaves a row of pills that all look alike to be read one
 * by one. With the names on their own line the values line up down the column
 * and can be scanned without them.
 *
 * The value is one ellipsised line by default, since the columns are what the
 * uniformity is made of and a value that wraps moves the rows under it. `wrap`
 * is for the fields whose value is a set of chips rather than a phrase.
 *
 * @param {Object} props
 * @param {string} props.label
 * @param {string} [props.color] - The event colour, for a status. Tints both
 *   lines; the default is a dim caption over the panel's own text colour.
 * @param {string} [props.title] - Worth passing on anything that may not fit.
 * @param {boolean} [props.wrap] - Let the value wrap as a flex row.
 * @param {number} [props.span] - Columns to take, for a value needing two.
 */
export function StatField({ label, color, title, wrap, span, children }) {
  return (
    <Tooltip text={title}>
      <div
        // The stats' one structural hook, so a test can ask for a field by name
        // rather than matching the run-together text of a caption and its value.
        data-stat={label}
        style={{
          minWidth: 0,
          ...(span ? { gridColumn: `span ${span}` } : null),
        }}
      >
        <div style={{ ...STAT_LABEL_STYLE, color: color ?? C.dim }}>
          {label}
        </div>
        <div
          style={{
            fontSize: META_FONT_SIZE,
            lineHeight: 1.5,
            color: color ?? C.text,
            minWidth: 0,
            ...(wrap
              ? {
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  flexWrap: "wrap",
                }
              : {
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }),
          }}
        >
          {children}
        </div>
      </div>
    </Tooltip>
  );
}

/**
 * A run of stats under a heading of their own — the withdrawal scores, which
 * are a reading of the element rather than a fact about it.
 *
 * @param {Object} props
 * @param {string} props.label
 * @param {boolean} [props.updating] - New numbers are on their way.
 */
export function StatSection({ label, updating = false, children }) {
  return (
    <div style={{ marginTop: 6 }} aria-busy={updating || undefined}>
      <div style={{ ...STAT_LABEL_STYLE, color: C.dim, marginBottom: 2 }}>
        {label}
        {/* The numbers under it are the last answer, for the position as it
            was: said in words, and the bars faded, until the new ones come. */}
        {updating && <span data-updating> · updating…</span>}
      </div>
      <div
        style={{
          opacity: updating ? 0.5 : 1,
          transition: "opacity 0.2s ease",
        }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * A named value with a bar drawn beside it: the change in one coherence measure
 * if this element were withdrawn.
 *
 * The number is what the reader acts on, so it is written out and the bar is
 * `aria-hidden` — it is there to make a column of these comparable at a glance,
 * which three decimal places on their own are not. Its length is the magnitude
 * against `scale`, which every bar in the panel shares, so what the lengths
 * compare is one element with the next.
 *
 * Two hover texts, for two questions: the name answers what the measure is
 * (`labelTitle`), the bar and number what this change means (`title`, which
 * is also where the scale is named, this being a bar with no visible axis).
 *
 * @param {Object} props
 * @param {string} props.label
 * @param {number} props.value
 * @param {string} props.text  - The value as it should read.
 * @param {number} props.scale - Full width, from {@link module:utils/withdrawalScale}.
 * @param {string} props.color - The bar's fill: a graph hue, read as colour.
 * @param {string} [props.textColor] - The number's ink, where that hue does not
 *   read as type on the panel. Defaults to the bar's own colour.
 * @param {string} [props.labelTitle] - What the measure is.
 * @param {string} [props.title] - What this change in it means.
 */
export function DeltaBar({
  label,
  value,
  text,
  scale,
  color,
  textColor,
  labelTitle,
  title,
}) {
  // Rounded before it reaches CSS: 0.132 / 0.2 × 100 is 66.00000000000001 in
  // binary floating point, and that goes into the style attribute verbatim.
  const pct =
    Math.round(Math.min(100, (Math.abs(value) / scale) * 100) * 100) / 100;
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) minmax(0, 2.2fr) auto",
        alignItems: "center",
        gap: 8,
        fontSize: META_FONT_SIZE,
        lineHeight: 1.7,
      }}
    >
      <Tooltip text={labelTitle}>
        <span
          style={{
            color: C.text,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {label}
        </span>
      </Tooltip>
      <Tooltip text={title}>
        {/* One trigger over the bar and the number, laid out on the row's own
            columns by subgrid. The number is a bare text child rather than a
            span of its own: that is what tells the tooltip the trigger has
            visible text, so it does not name the span after the hover text. */}
        <span
          data-delta-value=""
          style={{
            gridColumn: "2 / -1",
            display: "grid",
            gridTemplateColumns: "subgrid",
            alignItems: "center",
            color: textColor ?? color,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              position: "relative",
              height: 6,
              borderRadius: 3,
              background: `${C.border}`,
              overflow: "hidden",
            }}
          >
            <span
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                width: `${pct}%`,
                background: color,
                borderRadius: 3,
              }}
            />
          </span>
          {text}
        </span>
      </Tooltip>
    </div>
  );
}

/**
 * The wording an item had before it was last revised, in a panel of the revised
 * colour.
 *
 * Its own block rather than a stat: it is a sentence, and the one piece of a
 * card's metadata that is as long as the claim above it. The heading carries the
 * round, which is why a revision needs no `Status` field beside it.
 *
 * @param {Object} props
 * @param {string} props.text
 * @param {number} [props.round]
 */
export function PreviousWording({ text, round }) {
  return (
    <div
      style={{
        marginTop: 8,
        padding: "6px 8px",
        borderRadius: 4,
        background: `${C.revised}14`,
        border: `1px solid ${C.revised}33`,
      }}
    >
      <div style={{ ...STAT_LABEL_STYLE, color: C.revised, marginBottom: 2 }}>
        {round ? `Revised at step ${round} · ` : ""}Previous wording
      </div>
      <div
        style={{ fontSize: CONTENT_FONT_SIZE, color: C.dim, lineHeight: 1.6 }}
      >
        {text}
      </div>
    </div>
  );
}

// ─── History round banner ─────────────────────────────────────────────────────

/**
 * Sticky marker naming the step the panel is showing, and its round. Only rendered while the
 * history slider is driving it — without this the text reads as the live state,
 * which is wrong in every round but the last.
 *
 * @param {Object} props
 * @param {{ round: number, maxRound: number, inRound?: number }|null} props.historyView
 *   `round` and `maxRound` are steps; `inRound` is the round that step is in.
 */
export function HistoryRoundBanner({ historyView }) {
  if (!historyView) return null;
  const { round, maxRound, inRound } = historyView;
  return (
    <div
      style={{
        position: "sticky",
        top: 0,
        zIndex: 2,
        background: C.panel,
        borderBottom: `1px solid ${C.revised}`,
        color: C.revised,
        fontSize: 11,
        fontWeight: "bold",
        letterSpacing: 0.5,
        padding: "5px 10px",
        marginBottom: 6,
      }}
    >
      {round === 0
        ? `Step 0 of ${maxRound} — before anything was recorded`
        : `Step ${round} of ${maxRound}${inRound ? ` · Round ${inRound}` : ""}${round === maxRound ? " — current" : ""}`}
    </div>
  );
}

// ─── Action buttons ───────────────────────────────────────────────────────────

/**
 * Revise, and the ways out of the state the item is in — the only way to
 * change it, so which of them appear decides where an item can go.
 *
 * An element is in one of three states, as rethon reads them — accepted,
 * withheld (withdrawn: held neither way) or rejected (held false) — and its
 * card offers the other two: `onAccept`, `onWithhold`, `onReject`, in that
 * order, whichever are given. A relation has no negation to hold, so it is
 * withdrawn or reinstated: `onWithdraw`, `onReinstate`.
 *
 * Icons in circles, named by `aria-label` and tooltip (see
 * {@link module:constants/textTabStyles.ICON_BTN_STYLE}). There was a worded
 * form for the card a click pinned over the graph; that card is the text
 * panel's own now, so every card wears these.
 *
 * @param {Object}    props
 * @param {Function} [props.onRevise] - Absent where the item cannot be
 *   revised from here: an argument on History's past steps.
 * @param {Function} [props.onAccept]
 * @param {Function} [props.onWithhold]
 * @param {Function} [props.onReject]
 * @param {Function} [props.onWithdraw]
 * @param {Function} [props.onReinstate]
 * @param {string}   [props.label] - The group's name, for a screen reader:
 *   what the buttons act on.
 */
export function ActionButtons({
  onRevise,
  onAccept,
  onWithhold,
  onReject,
  onWithdraw,
  onReinstate,
  label = "Item actions",
}) {
  return (
    // Grouped and named: a card holds several buttons — the id badge among them
    // — and "Revise" on its own says nothing about what it revises.
    <div
      role="group"
      aria-label={label}
      style={{ display: "flex", gap: 6, flexShrink: 0 }}
    >
      {onRevise && (
        <IconAction name="Revise" onClick={onRevise}>
          <EditIcon size="11px" />
        </IconAction>
      )}
      <StateActions
        onAccept={onAccept}
        onWithhold={onWithhold}
        onReject={onReject}
      />
      {onWithdraw && (
        // As quiet as Revise: the icons tell the two apart, and a louder
        // Withdraw on every card drew the eye to the one action that takes an
        // element out. Not red either, which says final.
        <IconAction name="Withdraw" onClick={onWithdraw}>
          <WithdrawIcon size="12px" />
        </IconAction>
      )}
      {onReinstate && (
        // The text tone of the supports teal: the graph's own fails on the
        // light panel.
        <IconAction
          name="Reinstate"
          onClick={onReinstate}
          style={{ borderColor: C.supportsText, color: C.supportsText }}
        >
          <RevertIcon size="11px" />
        </IconAction>
      )}
    </div>
  );
}

/**
 * Where a text card's icon actions stand: over its top-right corner, the same
 * place on every card. They take no width of their own, so the statement runs
 * the card's full width; shown — under the pointer, with the focus, while the
 * card is selected (index.css, `.card-actions`) — they cover the end of its
 * first line. A column held for them stood empty beside every card the
 * pointer was not on, about 66px of it.
 *
 * The wrapper is what fades, so the soft edge behind the icons goes with them:
 * left behind, it would lie over the text of every card.
 *
 * @param {Object}  props
 * @param {number} [props.top] - Down from the card's top, to stand level
 *   with what its first row holds.
 * @param {boolean} [props.fade] - A soft edge of the panel's ground behind the
 *   icons, for a card whose first line is text running under them. A
 *   relation's or argument's first row is badges and a pill, which need none.
 */
export function CardActions({ top = 0, fade = false, children }) {
  return (
    <div
      className="card-actions"
      style={{
        position: "absolute",
        top,
        right: 0,
        ...(fade
          ? {
              paddingLeft: 18,
              background: `linear-gradient(to right, transparent, ${C.bg} 16px)`,
            }
          : null),
      }}
    >
      {children}
    </div>
  );
}

/**
 * The two states an element is not in, as icons: ✓ Accept, ⊖ Withhold, ✕
 * Reject, in that order, whichever are given — the assist tabs' three answers
 * to a suggestion, drawn as they are there. Accept in the supports teal's
 * text tone, as Reinstate was; Withhold and Reject as quiet as Revise, red
 * being kept for what cannot be taken back, which neither is.
 *
 * @param {Object}    props
 * @param {Function} [props.onAccept]
 * @param {Function} [props.onWithhold]
 * @param {Function} [props.onReject]
 * @param {string}   [props.of] - The element's id, named after the verb where
 *   the button stands on a line of another card ("Reject J7").
 */
function StateActions({ onAccept, onWithhold, onReject, of }) {
  const name = (verb) => (of ? `${verb} ${of}` : verb);
  return (
    <>
      {onAccept && (
        <IconAction
          name={name("Accept")}
          onClick={onAccept}
          style={{ borderColor: C.supportsText, color: C.supportsText }}
        >
          <CheckIcon size="11px" />
        </IconAction>
      )}
      {onWithhold && (
        <IconAction name={name("Withhold")} onClick={onWithhold}>
          <WithdrawIcon size="12px" />
        </IconAction>
      )}
      {onReject && (
        <IconAction name={name("Reject")} onClick={onReject}>
          <XIcon size="11px" />
        </IconAction>
      )}
    </>
  );
}

/**
 * One element's two other states, on its own line of an argument's or a
 * relation's card — what the element's own card would offer. Over the end
 * of the line, faded in as the card's actions are over the end of the first,
 * but shown only on the line under the pointer or with the focus in it
 * (`.line-actions` in index.css): on every line at once, a card of four
 * premises was a column of buttons. Named with the id, since the card's own
 * Withdraw, for the whole argument, is a press away.
 *
 * @param {Object}    props
 * @param {string}    props.id
 * @param {Function} [props.onAccept]
 * @param {Function} [props.onWithhold]
 * @param {Function} [props.onReject]
 */
export function LineAction({ id, onAccept, onWithhold, onReject }) {
  return (
    <div
      className="line-actions"
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        display: "flex",
        gap: 6,
        paddingLeft: 18,
        background: `linear-gradient(to right, transparent, ${C.bg} 16px)`,
      }}
    >
      <StateActions
        of={id}
        onAccept={onAccept}
        onWithhold={onWithhold}
        onReject={onReject}
      />
    </div>
  );
}

/**
 * One icon action. Its name is given here rather than left to the tooltip, so
 * a test or a screen reader finds "Withdraw" whether or not the tooltip has
 * mounted.
 */
function IconAction({ name, onClick, style, children }) {
  return (
    <Tooltip text={name}>
      <button
        type="button"
        onClick={onClick}
        aria-label={name}
        className="tap-target-square"
        style={{ ...ICON_BTN_STYLE, ...style }}
      >
        {children}
      </button>
    </Tooltip>
  );
}

// ─── Coherence group ──────────────────────────────────────────────────────────

/**
 * One line of the Coherence section, as a card of the panel's list
 * (cardFocus.js): the arrows and Page Down/Up reach it, and a screen reader
 * hears it named with its kind ("Tension: J1 conflicts with P1"). **Space
 * selects what it is about** — the relation of a tension or possible
 * support, the element of an orphan — which puts that card at the top of the
 * panel and lights it on the graph; the line stays where it is, the section
 * being shown with a selection too, so the next Space is a line away. Drawn
 * as it was; the keyboard's mark is an outline round the line (index.css,
 * `.finding-card`), there being no badge on it to ring.
 *
 * @param {Object} props
 * @param {string} props.cardKey
 * @param {string} props.label - Its name: the kind, then the line.
 * @param {string} props.color - The rule down its left edge.
 * @param {{ relation?: Object, element?: string }} [props.subject]
 * @param {React.ReactNode} props.children
 */
export function FindingCard({ cardKey: key, label, color, subject, children }) {
  const { selected, onSelect, selectedRel, onSelectRel } = useContext(Ctx);
  const list = useCardFocusList();
  const { relation, element } = subject ?? {};
  const isSelected = relation
    ? selectedRel === relation
    : !!element && selected === element;
  const select = relation
    ? () => onSelectRel((prev) => (prev === relation ? null : relation))
    : element
      ? () => onSelect((prev) => (prev === element ? null : element))
      : () => {};
  return (
    <div
      className="text-card finding-card"
      data-card-key={key}
      role="group"
      aria-label={`${label}${isSelected ? ", selected" : ""}`}
      onKeyDown={(ev) =>
        cardKeyDown(ev, { cardKey: key, list, onSelect: select })
      }
      style={{
        fontSize: CONTENT_FONT_SIZE,
        color: C.dim,
        marginBottom: 6,
        lineHeight: 1.5,
        paddingLeft: 8,
        borderLeft: `2px solid ${color}55`,
      }}
    >
      {children}
    </div>
  );
}

/**
 * @param {Object} props
 * @param {string} props.title - "Tensions", "Orphans", "Possible support".
 * @param {string} props.color
 * @param {import('../../utils/coherence.js').CoherenceFinding[]} props.items
 * @param {string} props.kind - Each line's name begins with it: "Tension".
 */
export function CoherenceGroup({ title, color, items, kind }) {
  if (!items.length) return null;
  return (
    <div style={{ marginBottom: 12 }}>
      <div
        style={{
          fontSize: 10,
          color,
          fontWeight: "bold",
          letterSpacing: 1,
          textTransform: "uppercase",
          marginBottom: 6,
        }}
      >
        {title}
      </div>
      {items.map((item) => (
        <FindingCard
          key={item.text}
          cardKey={`finding:${kind}:${item.text}`}
          label={`${kind}: ${item.text}`}
          color={color}
          subject={item}
        >
          {item.text}
        </FindingCard>
      ))}
    </div>
  );
}
