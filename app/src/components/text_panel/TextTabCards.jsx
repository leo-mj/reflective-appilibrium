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
  cardIdentity,
  cardStats,
  cardDivider,
  cardGrid,
} from "../../constants/textTabStyles.js";
import {
  ARGUMENT_RELATION_TYPES,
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
import { clickCaret } from "./caretOffset.js";
import { stateActionsFor, stateKeysFor } from "./elementStates.js";
import { ArgumentEditor } from "./ArgumentEditor.jsx";
import { RelationEditor } from "./RelationEditor.jsx";
import { drawsEditor } from "./cardEditing.js";
import { Citation, CITATION_CAVEAT } from "../Citation.jsx";
import { Tooltip } from "../Tooltip.jsx";
import {
  MetaChip,
  Badge,
  StatusField,
  StatField,
  StatSection,
  DeltaBar,
  PreviousWording,
  ActionButtons,
  CardActions,
  Highlight,
  LineAction,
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

  return (
    <OpeningText
      text={text}
      placeholder={placeholder}
      style={style}
      onOpen={
        onSave &&
        ((at) => {
          caretAt.current = at;
          open.current = true;
          setDraft(text ?? "");
        })
      }
    >
      {children}
    </OpeningText>
  );
}

/**
 * Card text that a click opens for editing, as it is drawn closed: an
 * `EditableText`'s, or the argument card's explanation, which opens the card's
 * editor. A placeholder stands where there is no text, to be clicked.
 *
 * @param {Object}        props
 * @param {string}        props.text
 * @param {string}        [props.placeholder]
 * @param {function|null} props.onOpen - `(caret)`: where in the text the click
 *   landed, null at none. Absent, it is only text.
 * @param {Object}        props.style
 * @param {React.ReactNode} props.children - The text as drawn.
 */
function OpeningText({ text, placeholder, onOpen, style, children }) {
  const empty = !text;
  if (empty && !(onOpen && placeholder)) return null;
  return (
    <div
      className="card-statement"
      data-editable={onOpen ? "" : undefined}
      // Shown only on the card being worked on (index.css): on every card
      // without an explanation it was a line of clutter down the list.
      data-empty={empty || undefined}
      onClick={
        onOpen
          ? (ev) => {
              const at = clickCaret(ev, ev.currentTarget);
              if (at !== undefined) onOpen(empty ? null : at);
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
    onRejectRequest,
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
  // Its three states (elementStates.js): the card offers the other two, and
  // its keys move between them. Withhold and Reject ask for a reason first.
  const ways = {
    accept: () => onReinstate(e.id),
    withhold: () => onWithdrawRequest(e.id),
    reject: onRejectRequest ? () => onRejectRequest(e.id) : null,
  };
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
          ...stateKeysFor(e.status, ways),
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
        {(isW || isR) && e.reason && (
          <div style={{ ...META_LABEL_STYLE, color: C.dim }}>
            {isR ? "Rejected" : "Withdrawn"}: {e.reason}
          </div>
        )}
      </div>
      <CardActions fade>
        <ActionButtons
          onRevise={() => onEditRequest(e.id)}
          {...stateActionsFor(e.status, ways)}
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

// ─── Arguments and relations: the shared layout ───────────────────────────────

/**
 * The relation in a card's header row — "jointly entail", "supports" — drawn
 * as a pill the size of the badges either side of it, and the button the card
 * is selected by. Boxed like a badge so that selection and the keyboard's
 * focus ring it as they ring an element's badge: a ring round bare text, with
 * arrows in it, read as something gone wrong. The arrows went with it; the
 * premises on its left and the conclusion on its right already say which way
 * it runs.
 *
 * It has no handler of its own: its click bubbles to the row's, so the two
 * cannot come apart. The row's badges are inert — as buttons they announced
 * "Select J1" and selected the relation by bubbling.
 *
 * @param {{ pressed: boolean, label: string, color: string,
 *   children: React.ReactNode }} props
 */
function LinkPill({ pressed, label, color, disabled = false, children }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      // Disabled while its card is being revised: selecting rebuilds the
      // panel, which is no thing to do under an open editor.
      disabled={disabled}
      // The card keeps the focus once selecting has rebuilt the panel.
      data-card-select={disabled ? undefined : ""}
      style={{
        // The badge's box (`Badge`), so the row stands level.
        fontFamily: "inherit",
        fontSize: 12,
        fontWeight: "bold",
        lineHeight: 1.8,
        padding: "1px 7px",
        borderRadius: 4,
        border: `1px solid ${color}`,
        background: `color-mix(in srgb, ${color} 12%, transparent)`,
        color,
        cursor: disabled ? "default" : "pointer",
        whiteSpace: "nowrap",
        // Selected, the ring a selected badge wears.
        ...(pressed && { outline: `2px solid ${color}`, outlineOffset: 2 }),
        // The keyboard's mark on its card, in the same colour (index.css).
        "--select-ring": color,
      }}
    >
      {children}
    </button>
  );
}

/**
 * A relation's or argument's card, laid out the same way for both: the header
 * row naming it by its badges and its relation, then each sentence beside its
 * id, then the explanation, then the details. The header is for finding the
 * card in a list at a glance; the ids beside the sentences tell the sentences
 * apart.
 *
 * @param {Object} props
 * @param {React.ReactNode} props.from - The badges on the pill's left.
 * @param {React.ReactNode} props.pill
 * @param {React.ReactNode} props.to - The badge on its right.
 * @param {function|null} props.onSelect - A click anywhere on the header row;
 *   null while the card is being revised, when the row is only a name.
 * @param {Array<{ id: string, conclusion?: React.ReactNode,
 *   onOpen?: function(number|null): void }>} props.sentences - `onOpen`, where
 *   a click into the wording opens it, given where in the wording it landed.
 * @param {React.ReactNode} [props.editor] - In place of the sentences and
 *   explanation, while the card is being revised.
 */
function LinkBody({
  from,
  pill,
  to,
  onSelect,
  sentences,
  explanation,
  details,
  editor,
}) {
  const {
    state,
    badgeColor,
    search,
    onWithdrawRequest,
    onRejectRequest,
    onReinstate,
  } = useContext(Ctx);
  return (
    <div style={{ minWidth: 0 }}>
      <div
        // Selecting the relation clears any element selection itself:
        // `onSelectRel` and `onSelect` are coupled (see useREActions). It used
        // to call `onSelect(() => null)` after, to undo the selection a badge
        // in the row had just made — and being coupled, that cleared the
        // relation it had just selected, so no row ever selected anything.
        // Selects the card, so a click on it hands the card the focus.
        data-card-row={onSelect ? "" : undefined}
        onClick={onSelect ?? undefined}
        style={{
          ...cardIdentity,
          cursor: onSelect ? "pointer" : "default",
          marginBottom: 6,
        }}
      >
        {from}
        {pill}
        {to}
      </div>
      {editor ?? (
        <>
          {/* Each sentence beside its id, the ids in a column of their own so
              a sentence that wraps runs on under its own text. */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "max-content minmax(0, 1fr)",
              columnGap: 8,
              rowGap: 4,
              marginBottom: 6,
              fontSize: CONTENT_FONT_SIZE,
              lineHeight: 1.5,
              color: C.text,
            }}
          >
            {sentences.map(({ id, conclusion, onOpen }) => {
              const el = state.elements.find((e) => e.id === id);
              if (!el) return null;
              return (
                <Fragment key={id}>
                  <SentenceId el={el} color={badgeColor(id)} />
                  {/* The element's two other states sit over the line's end,
                      outside the wording a click opens. */}
                  <span
                    className="card-sentence"
                    style={{ position: "relative" }}
                  >
                    <span
                      className={onOpen ? "card-statement" : undefined}
                      data-editable={onOpen ? "" : undefined}
                      onClick={
                        onOpen &&
                        ((ev) => {
                          // Counted over the wording, not "Therefore:".
                          const at = clickCaret(
                            ev,
                            ev.currentTarget.querySelector("[data-wording]"),
                          );
                          if (at !== undefined) onOpen(at);
                        })
                      }
                    >
                      {conclusion}
                      <span data-wording>
                        <Highlight text={el.text} query={search} />
                      </span>
                    </span>
                    <LineAction
                      id={id}
                      {...stateActionsFor(el.status, {
                        accept: () => onReinstate(id),
                        withhold: () => onWithdrawRequest(id),
                        reject: onRejectRequest && (() => onRejectRequest(id)),
                      })}
                    />
                  </span>
                </Fragment>
              );
            })}
          </div>
          {explanation}
        </>
      )}
      {details}
    </div>
  );
}

/** The section an element's card is in, while nothing is selected. */
const SECTION_OF = {
  judgment: "judgments",
  principle: "principles",
  theory: "theories",
};

/**
 * A sentence's id on a relation's or argument's card, which goes to the
 * element's own card: there it is whole, with its confidence, sources and
 * history, where the line is only its wording. It opens the element's section
 * if that is folded over it, and where the card is in no section — hidden by
 * the search, say — selects the element, which puts its card at the top. The
 * focus goes with it, so Enter, Space and Delete act on that card next.
 *
 * Delete or Backspace on the id withholds or accepts the element, and R
 * rejects it or accepts it again, as on the element's own card.
 */
function SentenceId({ el, color }) {
  const { onSelect, onWithdrawRequest, onRejectRequest, onReinstate } =
    useContext(Ctx);
  const list = useCardFocusList();
  const key = cardKey.element(el.id);
  const go = () => {
    if (list?.goTo(key, { section: SECTION_OF[el.type] })) return;
    list?.keep(key);
    onSelect(() => el.id);
  };
  return (
    <button
      type="button"
      className="sentence-id"
      aria-label={`Go to ${el.id}`}
      onClick={go}
      onKeyDown={(ev) => {
        const keys = stateKeysFor(el.status, {
          accept: () => onReinstate(el.id),
          withhold: () => onWithdrawRequest(el.id),
          reject: onRejectRequest && (() => onRejectRequest(el.id)),
        });
        const act =
          ev.key === "Delete" || ev.key === "Backspace"
            ? keys.onRemove
            : ev.key.toLowerCase() === "r" &&
                !ev.ctrlKey &&
                !ev.metaKey &&
                !ev.altKey
              ? keys.onReject
              : null;
        if (!act) return;
        ev.preventDefault();
        ev.stopPropagation();
        act();
      }}
      style={{
        background: "none",
        border: "none",
        padding: 0,
        margin: 0,
        font: "inherit",
        fontWeight: "bold",
        color,
        cursor: "pointer",
        textAlign: "left",
        alignSelf: "start",
      }}
    >
      {el.id}
    </button>
  );
}

/**
 * A relation's or argument's details — origin, added, status — folded with an
 * element card's, from the text panel's bar, and shown on the selected card
 * whatever the fold says (`cardDetails`).
 */
function LinkDetails({ rel, selected }) {
  const { state } = useContext(Ctx);
  const showDetails = useCardDetails();
  return (
    <div
      data-card-details
      style={{
        ...cardDivider,
        display: showDetails || selected ? "block" : "none",
      }}
    >
      <div style={cardStats}>
        {rel.origin && (
          <StatField label="Origin" title={rel.origin}>
            {rel.origin}
          </StatField>
        )}
        {rel.addedRound && (
          <StatField label="Added">
            {stepLabel(state, rel.addedRound)}
          </StatField>
        )}
        <StatusField tag={statusTag(rel, state.round)} />
      </div>
    </div>
  );
}

// ─── Argument card ────────────────────────────────────────────────────────────

/**
 * An argument's card. It is also where the argument is revised: the pencil,
 * Enter or F2, or a click into a sentence or the explanation, turns the
 * sentences and explanation into the argument's editor (`ArgumentEditor`) —
 * the click opening it at the line it landed on — and saving it is one step.
 */
export function ArgumentCard({ rels, dim, added = false }) {
  const {
    state,
    selectedRel,
    onSelectRel,
    onReviseArgument,
    onWithdrawRelRequest,
    onReinstateRel,
    search,
    ...ctx
  } = useContext(Ctx);
  const list = useCardFocusList();
  const key = cardKey.argument(rels);
  const isSel = rels.some((r) => r === selectedRel);
  const conclusionId = rels[0].to;
  // Revising or withdrawing any premise of an argument acts on all of them
  // (useRelationActions), so the card carries one set of actions, level with
  // the header row naming the argument, however many premises it has.
  const joint = rels.length > 1;
  const r0 = rels[0];
  const premiseIds = rels.map((r) => r.from).sort(sortElementIds);
  const precludes = r0.type === "precludes" || r0.type === "jointly_precludes";
  // Plural for premises taken together: "J7 ∧ P6 jointly entail J10".
  const verb = joint
    ? precludes
      ? "jointly preclude"
      : "jointly entail"
    : precludes
      ? "precludes"
      : "entails";
  const select = () => onSelectRel((prev) => (rels.includes(prev) ? null : r0));
  // Which card is open as its editor is the panel's to hold, not the
  // card's (cardEditing.js): the editor outlives a card the panel replaces.
  // `revising` is the line it opened at, while it is open here.
  const revising =
    onReviseArgument && drawsEditor(ctx, key, added)
      ? ctx.openCard.focus
      : null;
  // Absent on History's past steps, where the card is only read.
  const openAt = onReviseArgument
    ? (line, caret = null) =>
        ctx.setOpenCard({ key, added, focus: { line, caret } })
    : null;
  // The focus goes back to the card when the editor closes, by the card
  // itself — a cancel changes nothing else, so the list does not rebuild — or,
  // where saving replaced the argument, to the card of the one that replaced
  // it, by the list once it has rebuilt.
  const cardRef = useRef(null);
  const refocus = useRef(false);
  const close = (argumentId = r0.argumentId) => {
    ctx.setOpenCard(null);
    if (argumentId === r0.argumentId) refocus.current = true;
    else list?.keep(cardKey.argument([{ argumentId }]));
  };
  useLayoutEffect(() => {
    if (revising || !refocus.current) return;
    refocus.current = false;
    // Only where the closing dropped it: a click elsewhere keeps its place.
    const active = document.activeElement;
    if (!active || active === document.body)
      cardRef.current?.focus({ preventScroll: true });
  }, [revising]);

  return (
    <div
      // Its actions show under the pointer (index.css, `.text-card`).
      className="text-card"
      data-selected={isSel || undefined}
      data-editing={revising ? "" : undefined}
      ref={cardRef}
      data-card-key={key}
      role="group"
      aria-label={`Argument: ${premiseIds.join(" and ")} ${verb} ${conclusionId}${isSel ? ", selected" : ""}`}
      onKeyDown={(ev) =>
        cardKeyDown(ev, {
          cardKey: key,
          list,
          onSelect: revising ? () => {} : select,
          onEdit: openAt && !revising ? () => openAt("premise-0") : undefined,
          // The whole argument, as its buttons.
          onRemove: revising
            ? undefined
            : () =>
                r0.status === "withdrawn"
                  ? onReinstateRel(r0)
                  : onWithdrawRelRequest(r0),
        })
      }
      onClick={(ev) => cardClick(ev, { cardKey: key, list })}
      // Dimmed with the rest of the list, but not while it is being revised.
      style={{
        ...CARD_STYLE,
        opacity: dim && !revising ? 0.4 : 1,
        position: "relative",
      }}
    >
      <LinkBody
        onSelect={revising ? null : select}
        // One row for the whole argument — "J7 ∧ P6 (jointly entail) J10". A
        // row a premise, each "J7 jointly entails J10", read as separate
        // claims, which a joint step is exactly not: no premise entails the
        // conclusion alone.
        from={premiseIds.map((id, i) => (
          <Fragment key={id}>
            {i > 0 && (
              <span aria-hidden="true" style={{ color: C.dim }}>
                ∧
              </span>
            )}
            <Badge id={id} inert />
          </Fragment>
        ))}
        pill={
          <LinkPill
            pressed={isSel}
            // Premises sorted, as the row draws them, so a name does not
            // change with the order the relations happen to be stored in.
            label={`Select argument: ${premiseIds.join(", ")} ${verb} ${conclusionId}`}
            color={C[r0.type] ?? C.jointly_entails}
            disabled={!!revising}
          >
            {verb}
          </LinkPill>
        }
        to={<Badge id={conclusionId} inert />}
        sentences={[
          ...premiseIds.map((id, i) => ({
            id,
            onOpen: openAt && ((caret) => openAt(`premise-${i}`, caret)),
          })),
          {
            id: conclusionId,
            onOpen: openAt && ((caret) => openAt("conclusion", caret)),
            // On the conclusion's own line, ahead of its wording.
            conclusion: (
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
                :{" "}
              </b>
            ),
          },
        ]}
        explanation={
          <OpeningText
            text={r0.explanation}
            placeholder="Add an explanation"
            onOpen={openAt && ((caret) => openAt("explanation", caret))}
            style={EXPLANATION_STYLE}
          >
            <Highlight text={r0.explanation} query={search} />
          </OpeningText>
        }
        editor={
          revising && (
            <ArgumentEditor
              argument={rels}
              elements={state.elements}
              focus={revising}
              draft={ctx.takeDraft()}
              onDraft={ctx.keepDraft}
              onSave={(form) =>
                close(onReviseArgument(r0, form)?.argumentId ?? r0.argumentId)
              }
              onCancel={() => close()}
            />
          )
        }
        // One origin, step and status for the whole argument: its premises'
        // links are added, withdrawn and reinstated together.
        details={<LinkDetails rel={r0} selected={isSel} />}
      />
      <CardActions>
        <ActionButtons
          label={
            joint
              ? `Argument actions: ${premiseIds.join(", ")} to ${conclusionId}`
              : undefined
          }
          onRevise={openAt && (() => openAt("premise-0"))}
          onWithdraw={
            r0.status !== "withdrawn" ? () => onWithdrawRelRequest(r0) : null
          }
          onReinstate={
            r0.status === "withdrawn" ? () => onReinstateRel(r0) : null
          }
        />
      </CardActions>
    </div>
  );
}

// ─── Relation card ────────────────────────────────────────────────────────────

/**
 * A relation's card. It is also where the relation is revised: the pencil,
 * Enter or F2, or a click into the explanation, turns the card into its
 * editor (`RelationEditor`) — its type between the statements, its
 * explanation under them — and saving it is one step.
 */
export function RelationCard({ r, dim, added = false }) {
  const {
    state,
    selectedRel,
    onSelectRel,
    onReviseRelation,
    onWithdrawRelRequest,
    onReinstateRel,
    badgeColor,
    argumentsOnly,
    search,
    ...ctx
  } = useContext(Ctx);
  const list = useCardFocusList();
  const key = cardKey.relation(r);
  const isSel = r === selectedRel;
  const select = () => onSelectRel((prev) => (prev === r ? null : r));
  // Held by the panel, as an argument's is (cardEditing.js).
  const revising =
    onReviseRelation && drawsEditor(ctx, key, added)
      ? ctx.openCard.focus
      : null;
  // Absent on History's past steps, where the card is only read.
  const openAt = onReviseRelation
    ? (line, caret = null) =>
        ctx.setOpenCard({ key, added, focus: { line, caret } })
    : null;
  // The focus comes back to the card as it does to an argument's — to the
  // card the relation is on after, where a new type put it on another: an
  // argument's, or its own under the new type's key.
  const cardRef = useRef(null);
  const refocus = useRef(false);
  const close = (after = key) => {
    ctx.setOpenCard(null);
    if (after === key) refocus.current = true;
    else list?.keep(after);
  };
  useLayoutEffect(() => {
    if (revising || !refocus.current) return;
    refocus.current = false;
    const active = document.activeElement;
    if (!active || active === document.body)
      cardRef.current?.focus({ preventScroll: true });
  }, [revising]);
  const save = (form) => {
    const after = onReviseRelation(r, form);
    close(
      ARGUMENT_RELATION_TYPES.has(form.type) && after?.argumentId
        ? cardKey.argument([after])
        : cardKey.relation({ ...r, type: form.type }),
    );
  };

  return (
    <div
      // Its actions show under the pointer (index.css, `.text-card`).
      className="text-card"
      data-selected={isSel || undefined}
      data-editing={revising ? "" : undefined}
      ref={cardRef}
      data-card-key={key}
      role="group"
      aria-label={`${r.from} ${r.type} ${r.to}${isSel ? ", selected" : ""}${r.explanation ? `: ${r.explanation}` : ""}`}
      onKeyDown={(ev) =>
        cardKeyDown(ev, {
          cardKey: key,
          list,
          onSelect: revising ? () => {} : select,
          // The explanation, as Enter opened before the card had an editor:
          // the type is a Shift+Tab away.
          onEdit: openAt && !revising ? () => openAt("explanation") : undefined,
          onRemove: revising
            ? undefined
            : () =>
                r.status === "withdrawn"
                  ? onReinstateRel(r)
                  : onWithdrawRelRequest(r),
        })
      }
      onClick={(ev) => cardClick(ev, { cardKey: key, list })}
      // Dimmed with the rest of the list, but not while it is being revised.
      style={{
        ...CARD_STYLE,
        opacity: dim && !revising ? 0.4 : 1,
        position: "relative",
      }}
    >
      <LinkBody
        onSelect={revising ? null : select}
        from={<Badge id={r.from} inert />}
        pill={
          <LinkPill
            pressed={isSel}
            label={`Select relation: ${r.from} ${r.type} ${r.to}`}
            color={C[r.type]}
            disabled={!!revising}
          >
            {r.type}
          </LinkPill>
        }
        to={<Badge id={r.to} inert />}
        sentences={[{ id: r.from }, { id: r.to }]}
        explanation={
          <OpeningText
            text={r.explanation}
            placeholder="Add an explanation"
            onOpen={openAt && ((caret) => openAt("explanation", caret))}
            style={EXPLANATION_STYLE}
          >
            <Highlight text={r.explanation} query={search} />
          </OpeningText>
        }
        editor={
          revising && (
            <RelationEditor
              relation={r}
              elements={state.elements}
              idColor={badgeColor}
              argumentsOnly={argumentsOnly}
              focus={revising}
              onSave={save}
              onCancel={() => close()}
              draft={ctx.takeDraft()}
              onDraft={ctx.keepDraft}
            />
          )
        }
        details={<LinkDetails rel={r} selected={isSel} />}
      />
      {/* Over the card's top-right corner, as on every card, level with the
          header row. */}
      <CardActions>
        <ActionButtons
          onRevise={openAt && (() => openAt("explanation"))}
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
