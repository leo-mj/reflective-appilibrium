/**
 * @fileoverview Card components for the TextTab: ElementCard, ArgumentCard,
 * RelationCard, and their helpers. Building-block atoms live in
 * TextTabPrimitives.jsx; layout orchestrators live in TextTabSections.jsx.
 * @module components/TextTabCards
 */

import { Fragment, useContext } from "react";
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
  stepLabel,
} from "../../utils/stateUtils.js";
import { groupOfElement } from "../../utils/groupUtils.js";
import { processesOf, processesOfElement } from "../../utils/mergeStates.js";
import { confidenceLabel } from "../../utils/confidenceLabel.js";
import { SCORE_MEASURES } from "../../constants/scoreMeasures.js";
import { withdrawalScale as scaleOf } from "../../utils/withdrawalScale.js";
import { Ctx } from "./TextTabContext.js";
import { useCardDetails } from "./cardDetails.js";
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
    onWithdrawRequest,
    onReinstate,
    onSelect,
    badgeColor,
    search,
    withdrawalDeltas,
    withdrawalScale,
    selected,
  } = useContext(Ctx);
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
  // A revision is announced by the previous-wording panel, whose heading names
  // the round — so a `Status: Revised` field beside it would say it twice.
  const revisionShown = tag?.type === "revised" && !!e.previousText;
  // One answer for the whole panel: see {@link module:components/text_panel/cardDetails}.
  const showDetails = useCardDetails();
  return (
    <div
      // The one hook the e2e helpers have on a card: they used to climb the DOM
      // counting "Confidence:" labels, which the details fold can now hide.
      data-card="element"
      // Its actions show under the pointer, with the focus or while selected
      // (index.css, `.text-card`).
      className="text-card"
      data-selected={selected === e.id || undefined}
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
        <div
          style={{
            fontSize: CONTENT_FONT_SIZE,
            color: isW || isR ? C.dim : C.text,
            lineHeight: 1.5,
            // Centres the first line on the badge beside it.
            paddingTop: 3,
            textDecoration: isW || isR ? "line-through" : "none",
          }}
        >
          <Highlight text={e.text} query={search} />
        </div>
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
          <StatField
            label="Confidence"
            title={confidenceLabel(e.confidence).title}
          >
            {confidenceLabel(e.confidence).text}
          </StatField>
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
              <StatSection label="If withdrawn">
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
        {e.previousText && (
          <PreviousWording
            text={e.previousText}
            round={tag?.type === "revised" ? tag.round : e.revisedRound}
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
      style={{
        all: "unset",
        color,
        fontSize: 11,
        fontWeight: "bold",
        cursor: "pointer",
        // `all: unset` takes the focus ring with it; this puts it back.
        outline: "revert",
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
    onWithdrawRelRequest,
    onReinstateRel,
    badgeColor,
    search,
    isWide,
  } = useContext(Ctx);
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
        {rels[0].explanation && (
          <div
            style={{
              fontSize: CONTENT_FONT_SIZE,
              color: C.dim,
              lineHeight: 1.5,
              fontStyle: "italic",
            }}
          >
            <Highlight text={rels[0].explanation} query={search} />
          </div>
        )}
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
    onWithdrawRelRequest,
    onReinstateRel,
    badgeColor,
    search,
  } = useContext(Ctx);
  const fromEl = state.elements.find((e) => e.id === r.from);
  const toEl = state.elements.find((e) => e.id === r.to);
  const isSel = r === selectedRel;
  return (
    <div
      // Its actions show under the pointer, with the focus or while selected
      // (index.css, `.text-card`).
      className="text-card"
      data-selected={isSel || undefined}
      style={{ ...CARD_STYLE, opacity: dim ? 0.4 : 1, position: "relative" }}
    >
      <div style={{ minWidth: 0 }}>
        <div
          // As in ArgumentCard above.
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
        <div
          style={{
            fontSize: CONTENT_FONT_SIZE,
            color: C.dim,
            lineHeight: 1.5,
            fontStyle: "italic",
          }}
        >
          <Highlight text={r.explanation} query={search} />
        </div>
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
