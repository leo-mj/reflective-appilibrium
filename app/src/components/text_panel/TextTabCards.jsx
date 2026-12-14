/**
 * @fileoverview Card components for the TextTab: ElementCard, ArgumentCard,
 * RelationCard, and their helpers. Building-block atoms live in
 * TextTabPrimitives.jsx; layout orchestrators live in TextTabSections.jsx.
 * @module components/TextTabCards
 */

import {
  Fragment,
  useContext,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { C } from "../../constants/colors.js";
import {
  CARD_STYLE,
  META_LABEL_STYLE,
  CONTENT_FONT_SIZE,
  cardHeader,
  cardIdentity,
  cardChips,
  cardStats,
  cardDivider,
  cardGrid,
} from "../../constants/textTabStyles.js";
import {
  sortElementIds,
  statusTag,
  lastRewordingRound,
  stepLabel,
} from "../../utils/stateUtils.js";
import { groupOfElement } from "../../utils/groupUtils.js";
import { processesOf, processesOfElement } from "../../utils/mergeStates.js";
import {
  CONFIDENCE_PRESETS,
  confidenceLabel,
} from "../../utils/confidenceLabel.js";
import { SCORE_MEASURES } from "../../constants/scoreMeasures.js";
import { withdrawalScale as scaleOf } from "../../utils/withdrawalScale.js";
import { Ctx } from "./TextTabContext.js";
import { useCardDetails } from "./cardDetails.js";
import {
  cardClick,
  cardKey,
  cardKeyDown,
  useCardFocusList,
} from "./cardFocus.js";
import { Citation, CITATION_CAVEAT } from "../Citation.jsx";
import { Tooltip } from "../Tooltip.jsx";
import {
  MetaChip,
  Badge,
  StatusLabel,
  StatusField,
  StatField,
  StatSection,
  DeltaBar,
  PreviousWording,
  ActionButtons,
  CardActions,
  Highlight,
} from "./TextTabPrimitives.jsx";

// Re-export primitives so existing callers keep working without import-site changes.
export {
  Highlight,
  Badge,
  SectionHeader,
  StatusLabel,
  ActionButtons,
  CoherenceGroup,
} from "./TextTabPrimitives.jsx";

// ─── Statement ────────────────────────────────────────────────────────────────

/**
 * How many characters into `box`'s text the point `(x, y)` falls, or null
 * where the browser cannot say (jsdom; a point outside the box). Counted over
 * the box's text, which is the statement's wording whole — a search's marks
 * split it into runs but add nothing to it.
 *
 * @param {HTMLElement|null} box
 * @param {number} x
 * @param {number} y
 * @returns {number|null}
 */
function offsetAtPoint(box, x, y) {
  if (!box) return null;
  let node = null;
  let offset = 0;
  if (document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(x, y);
    if (pos) ({ offsetNode: node, offset } = pos);
  } else if (document.caretRangeFromPoint) {
    const range = document.caretRangeFromPoint(x, y);
    if (range) ({ startContainer: node, startOffset: offset } = range);
  }
  if (!node || !box.contains(node)) return null;
  const before = document.createRange();
  before.setStart(box, 0);
  before.setEnd(node, offset);
  return before.toString().length;
}

/**
 * Text on a card that a click opens for rewording in place: an element's
 * statement, a relation's or an argument's explanation.
 *
 * Saved by Enter or by leaving the field, kept as it was by Escape;
 * Shift+Enter starts a new line. The caret goes where the click landed. A save
 * is one step, made by `onSave` with the same bookkeeping as the Revise
 * dialog, and only for text that changed; emptied text is saved only where
 * `allowEmpty` says it means something (an explanation taken away), and
 * otherwise records nothing (a statement cannot be blank). The Revise button
 * stays the keyboard's way in.
 *
 * A click that ends a drag selecting some of the text is a reader copying it,
 * and does not open it.
 *
 * @param {Object}        props
 * @param {string}        props.text - What the field opens holding.
 * @param {string}        props.label - The field's accessible name.
 * @param {function|null} props.onSave - `(text)`; absent, the text is only text.
 * @param {boolean}       [props.allowEmpty=false]
 * @param {string}        [props.placeholder] - Shown, where it can be edited,
 *   while there is no text: the click target for adding some.
 * @param {Object}        props.style - The text's own style, which the field
 *   takes too, so opening it moves nothing.
 * @param {function}      [props.onEditingChange] - `(open)`, so the card can
 *   stand its actions aside.
 * @param {function}      [props.onKeyClose] - Closed by Enter or Escape
 *   rather than by leaving it: the card takes the focus back, where a click
 *   elsewhere has already put it somewhere else.
 * @param {Object}        [props.ref] - Given `{ open() }`, which opens it from
 *   the keyboard with the caret at the end.
 * @param {React.ReactNode} props.children - The text as drawn when closed.
 */
function EditableText({
  text,
  label,
  onSave,
  allowEmpty = false,
  placeholder,
  style,
  onEditingChange,
  onKeyClose,
  ref,
  children,
}) {
  const [draft, setDraftState] = useState(null);
  const setDraft = (value) => {
    setDraftState(value);
    if ((value === null) !== (draft === null))
      onEditingChange?.(value !== null);
  };
  const fieldRef = useRef(null);
  const boxRef = useRef(null);
  // Enter saves and the field then unmounts, and some browsers report that as
  // a blur too: this is what keeps one press from being saved twice.
  const open = useRef(false);
  // Where in the text the click landed, for the caret.
  const caretAt = useRef(null);
  const editing = draft !== null;
  useImperativeHandle(ref, () => ({
    open: () => {
      if (!onSave || editing) return;
      caretAt.current = null;
      open.current = true;
      setDraft(text ?? "");
    },
  }));

  // Grown to its text, so the card keeps its shape while it is edited, and
  // focused with the caret where the click was — at the end, where the browser
  // cannot say.
  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [draft]);
  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!editing || !field) return;
    // Not scrolled to: it is where the reader just clicked.
    field.focus({ preventScroll: true });
    const at = Math.min(
      caretAt.current ?? field.value.length,
      field.value.length,
    );
    field.setSelectionRange(at, at);
  }, [editing]);

  if (editing) {
    const close = (save) => {
      if (!open.current) return;
      open.current = false;
      const next = draft.trim();
      setDraft(null);
      if (save && (next || allowEmpty) && next !== (text ?? "")) onSave(next);
    };
    return (
      <textarea
        ref={fieldRef}
        aria-label={label}
        value={draft}
        rows={1}
        onChange={(ev) => setDraft(ev.target.value)}
        onBlur={() => close(true)}
        onKeyDown={(ev) => {
          if (ev.key === "Escape") {
            // The field's own: not a letting-go of the selection as well.
            ev.preventDefault();
            ev.stopPropagation();
            close(false);
            onKeyClose?.();
          } else if (
            ev.key === "Enter" &&
            !ev.shiftKey &&
            !ev.nativeEvent.isComposing
          ) {
            ev.preventDefault();
            close(true);
            onKeyClose?.();
          }
        }}
        style={{
          ...style,
          display: "block",
          alignSelf: "stretch",
          width: "100%",
          boxSizing: "border-box",
          margin: 0,
          // Lined up with the text it replaces, so opening it moves nothing.
          padding: `${style?.paddingTop ?? 0}px 0 0`,
          border: "none",
          borderRadius: 4,
          outline: `1px solid ${C.border}`,
          background: C.bg,
          color: C.text,
          textDecoration: "none",
          fontFamily: "inherit",
          resize: "none",
          overflow: "hidden",
        }}
      />
    );
  }

  const empty = !text;
  if (empty && !(onSave && placeholder)) return null;
  return (
    <div
      ref={boxRef}
      className="card-statement"
      data-editable={onSave ? "" : undefined}
      // Shown only on the card being worked on (index.css): on every card
      // without an explanation it was a line of clutter down the list.
      data-empty={empty || undefined}
      onClick={
        onSave
          ? (ev) => {
              const sel = window.getSelection?.();
              if (
                sel &&
                !sel.isCollapsed &&
                boxRef.current?.contains(sel.anchorNode)
              )
                return;
              caretAt.current = empty
                ? null
                : offsetAtPoint(boxRef.current, ev.clientX, ev.clientY);
              open.current = true;
              setDraft(text ?? "");
            }
          : undefined
      }
      style={style}
    >
      {empty ? (
        <span data-placeholder style={{ color: C.dim, opacity: 0.7 }}>
          {placeholder}
        </span>
      ) : (
        children
      )}
    </div>
  );
}

/** How a relation's or an argument's explanation is drawn: prose about the
 * link, set apart from the statements by its italic and its dimmer ink. */
const EXPLANATION_STYLE = {
  fontSize: CONTENT_FONT_SIZE,
  color: C.dim,
  lineHeight: 1.5,
  fontStyle: "italic",
};

// ─── Confidence ───────────────────────────────────────────────────────────────

/**
 * An element card's confidence, which a click opens as the three presets
 * every confidence control offers (`CONFIDENCE_PRESETS`). Picking one sets it
 * — one step — and closes it; Escape or leaving it closes it unchanged. The
 * free-entry number stays in the Revise dialog: the card offers the ordinal
 * choice a reader is most often making.
 *
 * @param {Object}        props
 * @param {string}        props.id
 * @param {number}        props.confidence
 * @param {function|null} props.onSet - `(id, value)`; absent, it is a value only.
 */
function ConfidenceField({ id, confidence, onSet }) {
  const [open, setOpen] = useState(false);
  const groupRef = useRef(null);
  const { text, title } = confidenceLabel(confidence);
  // Onto the preset in force, or the first: the keyboard arrives where it was.
  useLayoutEffect(() => {
    if (!open) return;
    const group = groupRef.current;
    (
      group?.querySelector('[aria-pressed="true"]') ??
      group?.querySelector("button")
    )?.focus();
  }, [open]);

  if (!onSet)
    return (
      <StatField label="Confidence" title={title}>
        {text}
      </StatField>
    );
  if (open)
    return (
      <StatField label="Confidence" wrap>
        <span
          ref={groupRef}
          role="group"
          aria-label={`Confidence of ${id}`}
          style={{ display: "flex", gap: 4 }}
          onBlur={(ev) => {
            if (!ev.currentTarget.contains(ev.relatedTarget)) setOpen(false);
          }}
          onKeyDown={(ev) => {
            if (ev.key !== "Escape") return;
            // Its own: not a letting-go of the selection as well.
            ev.preventDefault();
            ev.stopPropagation();
            setOpen(false);
          }}
        >
          {CONFIDENCE_PRESETS.map(({ label: name, value }) => {
            const on = Math.abs(confidence - value) < 0.01;
            return (
              <button
                key={name}
                type="button"
                aria-label={`${name} confidence`}
                aria-pressed={on}
                onClick={() => {
                  setOpen(false);
                  onSet(id, value);
                }}
                style={{
                  padding: "0 6px",
                  fontSize: "inherit",
                  lineHeight: 1.5,
                  fontFamily: "inherit",
                  color: C.text,
                  background: on ? C.border : "transparent",
                  fontWeight: on ? "bold" : "normal",
                  border: `1px solid ${C.border}`,
                  borderRadius: 4,
                  cursor: "pointer",
                }}
              >
                {name}
              </button>
            );
          })}
        </span>
      </StatField>
    );
  return (
    <StatField label="Confidence" title={title}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Confidence of ${id}: ${text}. Change`}
        // The value itself is the control, as the group tag is.
        style={{
          background: "none",
          border: "none",
          padding: 0,
          cursor: "pointer",
          color: "inherit",
          fontSize: "inherit",
          fontFamily: "inherit",
          textAlign: "left",
          textDecoration: `underline dotted ${C.border}`,
        }}
      >
        {text}
      </button>
    </StatField>
  );
}

// ─── Element card ─────────────────────────────────────────────────────────────

/**
 * An element's card: the text panel's, and the one a click on a node pins over
 * the graph (`PinnedElementCard`), so that selecting an element shows the same
 * thing wherever it is selected from.
 *
 * @param {Object}  props
 * @param {Object}  props.e
 * @param {boolean} props.dim
 * @param {boolean} [props.framed=true] - Drawn as one of a list, with a rule
 *   under it and room before the next. Off for a card standing alone.
 */
export function ElementCard({ e, dim, framed = true }) {
  const {
    state,
    pCovers,
    groups,
    onEditRequest,
    onReviseText,
    onSetConfidence,
    onWithdrawRequest,
    onReinstate,
    onSelect,
    badgeColor,
    search,
    withdrawalDeltas,
    withdrawalScale,
    withdrawalUpdating,
    selected,
  } = useContext(Ctx);
  // While the statement is open for editing, the card stands its actions
  // aside (index.css, `[data-editing]`).
  const [editing, setEditing] = useState(false);
  // The keyboard's handles on it: see cardFocus.js.
  const cardRef = useRef(null);
  const editRef = useRef(null);
  const list = useCardFocusList();
  const key = cardKey.element(e.id);
  // Which group holds it, if any. On the canvas a collapsed group is the reason
  // an element is not drawn at all, so a card that said nothing about it left
  // the panel and the graph looking like they disagreed.
  const inGroup = groupOfElement(groups ?? [], e.id);
  const isW = e.status === "withdrawn";
  const isR = e.status === "rejected";
  const isActive = e.status === "active" || e.status === "revised";
  const withdrawalDelta =
    isActive && withdrawalDeltas ? (withdrawalDeltas[e.id] ?? null) : null;
  const color = badgeColor(e.id);
  const tag = statusTag(e, state.round);
  // The wording it replaced, dated by the revision that replaced it. Not when
  // it reads as it does now: a file from before a confidence change stopped
  // recording one can carry the same wording as "previous".
  const previousWording =
    e.previousText && e.previousText !== e.text ? e.previousText : null;
  const rewordedAt = lastRewordingRound(e, state.round);
  // A revision is announced by the previous-wording panel, whose heading names
  // the step — so a `Status: Revised` field beside it would say it twice. Only
  // when the latest revision is that rewording: one since, of confidence say,
  // is the field's to announce.
  const revisionShown =
    tag?.type === "revised" && !!previousWording && rewordedAt === tag.round;
  // One answer for the whole panel: see {@link module:components/text_panel/cardDetails}.
  const showDetails = useCardDetails();
  return (
    <div
      // The one hook the e2e helpers have on a card: they used to climb the DOM
      // counting "Confidence:" labels, which the details fold can now hide.
      data-card="element"
      ref={cardRef}
      data-card-key={key}
      // A stop of its own for the keyboard, named by what it says: focusing a
      // card reads the claim, which is what a reader moving down the list is
      // reading for.
      role="group"
      aria-label={`${e.id}, ${e.type}${selected === e.id ? ", selected" : ""}: ${e.text}`}
      onKeyDown={(ev) =>
        cardKeyDown(ev, {
          cardKey: key,
          list,
          onSelect: () => onSelect((prev) => (prev === e.id ? null : e.id)),
          onEdit: () => editRef.current?.open(),
        })
      }
      onClick={(ev) => cardClick(ev, { cardKey: key, list })}
      // Its actions show under the pointer, with the focus or while selected
      // (index.css, `.text-card`).
      className="text-card"
      data-selected={selected === e.id || undefined}
      data-editing={editing || undefined}
      // On its own, not one of a list: the graph's pinned card, which keeps
      // its actions shown (index.css, `.card-actions`).
      data-card-alone={!framed || undefined}
      style={{
        ...(framed && CARD_STYLE),
        opacity: dim ? 0.4 : isW || isR ? 0.55 : 1,
        borderLeft: `3px solid ${color}`,
        paddingLeft: 10,
        // The badge, then the statement, which starts at the same left edge on
        // every card, so a list of them can be read straight down.
        ...cardGrid,
      }}
    >
      <Badge id={e.id} />
      <div style={{ minWidth: 0 }}>
        <EditableText
          text={e.text}
          label={`Reword ${e.id}`}
          onSave={onReviseText && ((text) => onReviseText(e.id, text))}
          onEditingChange={setEditing}
          ref={editRef}
          onKeyClose={() => cardRef.current?.focus({ preventScroll: true })}
          style={{
            fontSize: CONTENT_FONT_SIZE,
            lineHeight: 1.5,
            // Centres the first line on the badge beside it.
            paddingTop: 3,
            color: isW || isR ? C.dim : C.text,
            textDecoration: isW || isR ? "line-through" : "none",
          }}
        >
          <Highlight text={e.text} query={search} />
        </EditableText>
        {/* Kept on the element after reinstatement as history, but only shown
            while it is actually withdrawn. Above the rule rather than in the
            details, since it is the prose explaining the struck-through claim
            it sits under. */}
        {isW && e.reason && (
          <div style={{ ...META_LABEL_STYLE, color: C.dim }}>
            Withdrawn: {e.reason}
          </div>
        )}
      </div>
      <CardActions fade>
        <ActionButtons
          onRevise={() => onEditRequest(e.id)}
          onWithdraw={!isW && !isR ? () => onWithdrawRequest(e.id) : null}
          onReinstate={isW || isR ? () => onReinstate(e.id) : null}
        />
      </CardActions>
      {/* Always rendered, hidden with `display` rather than unmounted: a folded
          card is one the reader is coming back to, and unmounting would drop
          what is inside it — the citation links among other things. The rule
          above the stats goes with them: folded, there is nothing to divide.
          Folded from the text panel's bar, for every card at once — except the
          selected one, which is the card the reader has picked out to look at.
          Under the statement's column, so the rule starts where the statement
          does. */}
      <div
        data-card-details
        style={{
          ...cardDivider,
          gridColumn: "2 / -1",
          display: showDetails || selected === e.id ? "block" : "none",
        }}
      >
        <div style={cardStats}>
          <ConfidenceField
            id={e.id}
            confidence={e.confidence}
            onSet={onSetConfidence}
          />
          {e.origin && (
            <StatField label="Origin" title={e.origin}>
              {e.origin}
            </StatField>
          )}
          {/* After a merge, the process it came from — both, if it was fused.
              The same letter the node wears, with the process's own name on
              hover: the name is whatever topic the process ran under, and
              spelled out in full it was several times the width of a column. */}
          {processesOfElement(processesOf(state), e.id).map((p) => (
            <StatField key={p.id} label={`Process ${p.id}`} title={p.label}>
              {p.label}
            </StatField>
          ))}
          {e.addedRound && (
            <StatField label="Added">
              {stepLabel(state, e.addedRound)}
            </StatField>
          )}
          {!revisionShown && <StatusField tag={tag} />}
          {pCovers[e.id]?.length > 0 && (
            // Two columns and wrapping: the ids are the content, so this is the
            // one field that must not lose its tail to an ellipsis.
            <StatField
              label="Covers"
              wrap
              span={2}
              title={`Covers ${pCovers[e.id].join(", ")}`}
            >
              {pCovers[e.id].map((id) => (
                // The panel's own ink, not the dim of a caption: these are the
                // field's value, and each is bordered because there are several
                // and an unbordered run of ids reads as one string.
                <MetaChip key={id} color={C.text}>
                  {id}
                </MetaChip>
              ))}
            </StatField>
          )}
          {inGroup && (
            <StatField label="Group" title={inGroup.label}>
              <button
                type="button"
                onClick={() =>
                  onSelect((prev) => (prev === inGroup.id ? null : inGroup.id))
                }
                aria-label={`Select group ${inGroup.label}`}
                // The value itself is the control. Able to be narrower than its
                // text, so a long group name is cut rather than escaping the
                // column.
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  cursor: "pointer",
                  color: "inherit",
                  fontSize: "inherit",
                  fontFamily: "inherit",
                  textAlign: "left",
                  textDecoration: `underline dotted ${C.border}`,
                  minWidth: 0,
                  maxWidth: "100%",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {inGroup.label}
              </button>
            </StatField>
          )}
        </div>
        {withdrawalDelta != null &&
          (() => {
            const { delta_account: dA, delta_systematicity: dS } =
              withdrawalDelta;
            const fmt = (v) => `${v > 0 ? "+" : ""}${v.toFixed(3)}`;
            const col = (v) =>
              v < -0.001 ? C.supports : v > 0.001 ? C.conflicts : C.dim;
            // The teal is a graph hue and illegible as type on the light panel,
            // so the bar takes it and the number takes its foreground tone.
            const ink = (v) => (v < -0.001 ? C.supportsText : col(v));
            // Every card in the panel is drawn to the same maximum, so the
            // lengths compare one element with the next. A host that hands the
            // cards deltas but no scale gets one derived from them, rather than
            // a bar drawn to nothing.
            const scale = withdrawalScale ?? scaleOf(withdrawalDeltas);
            // The bar has no visible axis, so the scale is named here rather
            // than left to be inferred from a length.
            const axis = `bar drawn to ±${scale}`;
            // Which way is good news, which the colour alone does not say.
            const meaning = (v) =>
              v > 0.001
                ? "the position would score higher without it"
                : v < -0.001
                  ? "it is earning its place"
                  : "little difference either way";
            return (
              <StatSection label="If withdrawn" updating={withdrawalUpdating}>
                <DeltaBar
                  label={SCORE_MEASURES.account.label}
                  labelTitle={SCORE_MEASURES.account.tooltip}
                  value={dA}
                  text={fmt(dA)}
                  scale={scale}
                  color={col(dA)}
                  textColor={ink(dA)}
                  title={`Account change if withdrawn: ${meaning(dA)} (${axis})`}
                />
                {dS !== 0 && (
                  <DeltaBar
                    label={SCORE_MEASURES.systematicity.label}
                    labelTitle={SCORE_MEASURES.systematicity.tooltip}
                    value={dS}
                    text={fmt(dS)}
                    scale={scale}
                    color={col(dS)}
                    textColor={ink(dS)}
                    title={`Systematicity change if withdrawn: ${meaning(dS)} (${axis})`}
                  />
                )}
              </StatSection>
            );
          })()}
        {previousWording && (
          <PreviousWording
            text={previousWording}
            round={
              rewordedAt ??
              (tag?.type === "revised" ? tag.round : e.revisedRound)
            }
          />
        )}
        {/* Without this the reference is invisible between accepting a
            suggestion and exporting it, which is most of the time the user
            spends with it. The label is the same caveat the suggestion carried:
            the works were named by a model, and a confirmed one exists without
            that confirming it says what the element claims. */}
        {e.sources?.length > 0 && (
          <div style={{ ...META_LABEL_STYLE, color: C.dim }}>
            <Tooltip text={CITATION_CAVEAT}>
              <span>Sources (AI-generated):</span>
            </Tooltip>
            {e.sources.map((source, i) => (
              <div key={i} style={{ paddingLeft: 8 }}>
                <Citation source={source} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Selecting a relation row ─────────────────────────────────────────────────

/**
 * The button a relation row is selected by — its type, written between its
 * ends. The row takes a click anywhere, for a mouse; this is what a keyboard
 * reaches, and what a screen reader hears. It has no handler of its own: its
 * click bubbles to the row's, so the two cannot come apart.
 *
 * The row was a clickable div, which no keyboard reached. What a keyboard did
 * reach were the badges of its ends, whose click bubbled to the row and
 * selected the relation while they announced "Select J1" — so they are inert
 * in a row now, and this does the selecting it names.
 *
 * @param {{ pressed: boolean, label: string, color: string,
 *   children: React.ReactNode }} props
 */
function RowSelect({ pressed, label, color, children }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      // The card keeps the focus once selecting has rebuilt the panel.
      data-card-select
      style={{
        all: "unset",
        color,
        fontSize: 11,
        fontWeight: "bold",
        cursor: "pointer",
        // Pressed, the badge's selected ring (`Badge`). Otherwise the focus
        // ring, which `all: unset` takes with it: this puts it back.
        outline: pressed ? `2px solid ${color}` : "revert",
        outlineOffset: pressed ? 2 : undefined,
        borderRadius: 4,
        // The keyboard's mark on its card, in the row's colour (index.css).
        "--select-ring": color,
      }}
    >
      {children}
    </button>
  );
}

// ─── Argument card (grouped jointly_entails) ──────────────────────────────────

export function ArgumentCard({ rels, dim }) {
  const {
    state,
    selectedRel,
    onSelectRel,
    onEditRelRequest,
    onReviseExplanation,
    onWithdrawRelRequest,
    onReinstateRel,
    badgeColor,
    search,
    isWide,
  } = useContext(Ctx);
  // While the explanation is open, the actions stand aside.
  const [editing, setEditing] = useState(false);
  const cardRef = useRef(null);
  const editRef = useRef(null);
  const list = useCardFocusList();
  const key = cardKey.argument(rels);
  const isSel = rels.some((r) => r === selectedRel);
  const conclusionId = rels[0].to;
  // Revising or withdrawing any premise of an argument acts on all of them
  // (useRelationActions), so a joint argument carries one set of actions, in a
  // header of its own; its rows keep only what is theirs. Buttons on every row
  // read as though one premise could be revised or withdrawn alone. A
  // one-premise argument has one row, which keeps its buttons as a relation's.
  const joint = rels.length > 1;
  const r0 = rels[0];
  const premiseIds = rels.map((r) => r.from).sort(sortElementIds);
  // The statements under the row, in the row's order.
  const allNodeIds = [...new Set([...premiseIds, conclusionId])];
  const precludes = r0.type === "precludes" || r0.type === "jointly_precludes";
  // Plural for premises taken together: "J7 ∧ P6 jointly entail J10".
  const verb = joint
    ? precludes
      ? "jointly preclude"
      : "jointly entail"
    : precludes
      ? "precludes"
      : "entails";
  // In the card's right-hand column, as on every card. For a joint argument it
  // stands level with the header naming the argument; for a one-premise one,
  // level with its one row.
  const actions = (
    <ActionButtons
      label={
        joint
          ? `Argument actions: ${premiseIds.join(", ")} to ${conclusionId}`
          : undefined
      }
      onRevise={() => onEditRelRequest(r0)}
      onWithdraw={
        r0.status !== "withdrawn" ? () => onWithdrawRelRequest(r0) : null
      }
      onReinstate={r0.status === "withdrawn" ? () => onReinstateRel(r0) : null}
    />
  );

  return (
    <div
      // Its actions show under the pointer, with the focus or while selected
      // (index.css, `.text-card`).
      className="text-card"
      data-selected={isSel || undefined}
      data-editing={editing || undefined}
      ref={cardRef}
      data-card-key={key}
      role="group"
      aria-label={`Argument: ${premiseIds.join(" and ")} ${verb} ${conclusionId}${isSel ? ", selected" : ""}`}
      onKeyDown={(ev) =>
        cardKeyDown(ev, {
          cardKey: key,
          list,
          onSelect: () =>
            onSelectRel((prev) => (rels.includes(prev) ? null : r0)),
          onEdit: () => editRef.current?.open(),
        })
      }
      onClick={(ev) => cardClick(ev, { cardKey: key, list })}
      style={{ ...CARD_STYLE, opacity: dim ? 0.4 : 1, position: "relative" }}
    >
      <div style={{ minWidth: 0 }}>
        {joint && (
          <div
            style={{
              ...cardIdentity,
              // The buttons' height, so the label stands level with them.
              minHeight: 26,
              marginBottom: 4,
              fontSize: 10,
              color: C.dim,
              letterSpacing: 1,
              textTransform: "uppercase",
            }}
          >
            Argument · {rels.length} premises
          </div>
        )}
        {/* One row for the whole argument — "J7 ∧ P6 → jointly entail → J10".
            A row a premise, each "J7 jointly entails J10", read as separate
            claims, which a joint step is exactly not: no premise entails the
            conclusion alone. */}
        <div
          // Selecting the relation clears any element selection itself:
          // `onSelectRel` and `onSelect` are coupled (see useREActions). It
          // used to call `onSelect(() => null)` after, to undo the selection a
          // badge in the row had just made — and being coupled, that cleared
          // the relation it had just selected, so no row ever selected
          // anything. The badges are inert here now (`RowSelect`).
          // Selects the card, so a click on it hands the card the focus.
          data-card-row
          onClick={() =>
            onSelectRel((prev) => (rels.includes(prev) ? null : r0))
          }
          style={{
            ...cardHeader,
            gap: 5,
            cursor: "pointer",
            borderRadius: 4,
            padding: "2px 4px",
            margin: "0 -4px 4px",
            background: isSel ? `${C.border}44` : "transparent",
          }}
        >
          <div style={cardIdentity}>
            {premiseIds.map((id, i) => (
              <Fragment key={id}>
                {i > 0 && (
                  <span aria-hidden="true" style={{ color: C.dim }}>
                    ∧
                  </span>
                )}
                <Badge id={id} inert />
              </Fragment>
            ))}
            <RowSelect
              pressed={isSel}
              // Premises sorted, as the row draws them, so a name does not
              // change with the order the relations happen to be stored in.
              label={`Select argument: ${premiseIds.join(", ")} ${verb} ${conclusionId}`}
              color={C[r0.type] ?? C.jointly_entails}
            >
              {precludes ? `⇒ ${verb} ⇒` : `→ ${verb} →`}
            </RowSelect>
            <Badge id={conclusionId} inert />
          </div>
          <div style={cardChips(isWide)}>
            {/* The premises' links are withdrawn and reinstated together. */}
            <StatusLabel tag={statusTag(r0, state.round)} />
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            marginBottom: 6,
            paddingLeft: 4,
          }}
        >
          {allNodeIds.map((id, index) => {
            const el = state.elements.find((e) => e.id === id);
            if (!el) return null;
            return (
              <div
                key={id}
                style={{
                  fontSize: CONTENT_FONT_SIZE,
                  color: C.text,
                  lineHeight: 1.5,
                }}
              >
                <div>
                  {index == allNodeIds.length - 1 && (
                    <b>
                      Therefore
                      {precludes && (
                        <span
                          style={{
                            color: C.jointly_precludes,
                            fontStyle: "italic",
                            fontWeight: "normal",
                          }}
                        >
                          {" "}
                          not
                        </span>
                      )}
                      :
                    </b>
                  )}
                </div>
                <span
                  style={{
                    color: badgeColor(id),
                    fontWeight: "bold",
                    marginRight: 6,
                  }}
                >
                  {id}:
                </span>
                <Highlight text={el.text} query={search} />
              </div>
            );
          })}
        </div>
        <EditableText
          text={r0.explanation}
          label={`Explanation of the argument ${premiseIds.join(", ")} to ${conclusionId}`}
          onSave={
            onReviseExplanation && ((text) => onReviseExplanation(r0, text))
          }
          allowEmpty
          placeholder="Add an explanation"
          onEditingChange={setEditing}
          ref={editRef}
          onKeyClose={() => cardRef.current?.focus({ preventScroll: true })}
          style={EXPLANATION_STYLE}
        >
          <Highlight text={r0.explanation} query={search} />
        </EditableText>
        <div style={{ ...cardDivider, ...cardStats }}>
          {rels[0].origin && (
            <StatField label="Origin" title={rels[0].origin}>
              {rels[0].origin}
            </StatField>
          )}
          {/* One round for the whole argument: its relations are added together. */}
          {rels[0].addedRound && (
            <StatField label="Added">
              {stepLabel(state, rels[0].addedRound)}
            </StatField>
          )}
        </div>
      </div>
      {/* Level with the header naming the argument, or with the one row's
          badges, which sit 2px into their row. */}
      <CardActions top={joint ? 0 : 2}>{actions}</CardActions>
    </div>
  );
}

// ─── Relation card ────────────────────────────────────────────────────────────

export function RelationCard({ r, dim }) {
  const {
    state,
    selectedRel,
    onSelectRel,
    onEditRelRequest,
    onReviseExplanation,
    onWithdrawRelRequest,
    onReinstateRel,
    badgeColor,
    search,
  } = useContext(Ctx);
  // While the explanation is open, the actions stand aside.
  const [editing, setEditing] = useState(false);
  const cardRef = useRef(null);
  const editRef = useRef(null);
  const list = useCardFocusList();
  const key = cardKey.relation(r);
  const fromEl = state.elements.find((e) => e.id === r.from);
  const toEl = state.elements.find((e) => e.id === r.to);
  const isSel = r === selectedRel;
  return (
    <div
      // Its actions show under the pointer, with the focus or while selected
      // (index.css, `.text-card`).
      className="text-card"
      data-selected={isSel || undefined}
      data-editing={editing || undefined}
      ref={cardRef}
      data-card-key={key}
      role="group"
      aria-label={`${r.from} ${r.type} ${r.to}${isSel ? ", selected" : ""}${r.explanation ? `: ${r.explanation}` : ""}`}
      onKeyDown={(ev) =>
        cardKeyDown(ev, {
          cardKey: key,
          list,
          onSelect: () => onSelectRel((prev) => (prev === r ? null : r)),
          onEdit: () => editRef.current?.open(),
        })
      }
      onClick={(ev) => cardClick(ev, { cardKey: key, list })}
      style={{ ...CARD_STYLE, opacity: dim ? 0.4 : 1, position: "relative" }}
    >
      <div style={{ minWidth: 0 }}>
        <div
          // As in ArgumentCard above.
          // Selects the card, so a click on it hands the card the focus.
          data-card-row
          onClick={() => onSelectRel((prev) => (prev === r ? null : r))}
          style={{
            ...cardHeader,
            gap: 5,
            cursor: "pointer",
            borderRadius: 4,
            padding: "2px 4px",
            margin: "0 -4px 4px",
            background: isSel ? `${C.border}44` : "transparent",
          }}
        >
          <div style={cardIdentity}>
            <Badge id={r.from} inert />
            <RowSelect
              pressed={isSel}
              label={`Select relation: ${r.from} ${r.type} ${r.to}`}
              color={C[r.type]}
            >
              → {r.type} →
            </RowSelect>
            <Badge id={r.to} inert />
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            marginBottom: 6,
            paddingLeft: 4,
          }}
        >
          {[fromEl && r.from, toEl && r.to].filter(Boolean).map((id) => {
            const el = state.elements.find((e) => e.id === id);
            return (
              <div
                key={id}
                style={{
                  fontSize: CONTENT_FONT_SIZE,
                  color: C.text,
                  lineHeight: 1.5,
                }}
              >
                <span
                  style={{
                    color: badgeColor(id),
                    fontWeight: "bold",
                    marginRight: 6,
                  }}
                >
                  {id}:
                </span>
                <Highlight text={el.text} query={search} />
              </div>
            );
          })}
        </div>
        <EditableText
          text={r.explanation}
          label={`Explanation of ${r.from} ${r.type} ${r.to}`}
          onSave={
            onReviseExplanation && ((text) => onReviseExplanation(r, text))
          }
          allowEmpty
          placeholder="Add an explanation"
          onEditingChange={setEditing}
          ref={editRef}
          onKeyClose={() => cardRef.current?.focus({ preventScroll: true })}
          style={EXPLANATION_STYLE}
        >
          <Highlight text={r.explanation} query={search} />
        </EditableText>
        <div style={{ ...cardDivider, ...cardStats }}>
          {r.origin && (
            <StatField label="Origin" title={r.origin}>
              {r.origin}
            </StatField>
          )}
          {r.addedRound && (
            <StatField label="Added">
              {stepLabel(state, r.addedRound)}
            </StatField>
          )}
          <StatusField tag={statusTag(r, state.round)} />
        </div>
      </div>
      {/* Over the card's top-right corner, as on every card; level with the
          badges, which sit 2px into their row. */}
      <CardActions top={2}>
        <ActionButtons
          onRevise={() => onEditRelRequest(r)}
          onWithdraw={
            r.status !== "withdrawn" ? () => onWithdrawRelRequest(r) : null
          }
          onReinstate={
            r.status === "withdrawn" ? () => onReinstateRel(r) : null
          }
        />
      </CardActions>
    </div>
  );
}

// ─── Element cards list ───────────────────────────────────────────────────────

/** Renders elements grouped by type (judgment → principle → theory). */
export function ElementCards({ els, dim }) {
  return (
    <>
      {["judgment", "principle", "theory"].flatMap((type) =>
        els
          .filter((e) => e.type === type)
          .map((e) => <ElementCard key={e.id} e={e} dim={dim} />),
      )}
    </>
  );
}
