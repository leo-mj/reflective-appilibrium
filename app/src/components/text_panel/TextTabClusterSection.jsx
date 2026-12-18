/**
 * @fileoverview ClusterListing — the coherent-cluster half of the text panel's
 * Coherence section.
 *
 * No header and no collapse of its own: tensions, orphans and clusters are all
 * answers to "how do these commitments hang together", and splitting them
 * across two sections asked the reader to know that a cluster is a coherence
 * finding before they could find it.
 *
 * @module components/TextTabClusterSection
 */

/** @import { REState } from '../../types.js' */

import { useContext, useMemo } from "react";
import { C, clusterColor, clusterTextColor } from "../../constants/colors.js";
import {
  findCrossClusterTensions,
  findMergeCandidates,
} from "../../utils/clusterUtils.js";
import { sortElementIds } from "../../utils/stateUtils.js";
import {
  CARD_STYLE,
  CLUSTER_CARD_STYLE,
} from "../../constants/textTabStyles.js";
import { Ctx } from "./TextTabContext.js";
import { Badge, Highlight } from "./TextTabCards.jsx";
import { FindingCard } from "./TextTabPrimitives.jsx";
import { cardKeyDown, useCardFocusList } from "./cardFocus.js";

/**
 * @param {Object}   props
 * @param {REState}  props.state
 * @param {Array}    props.clusters - Pre-computed coherent clusters from the parent.
 */
export function ClusterListing({ state, clusters }) {
  const tensions = useMemo(
    () => findCrossClusterTensions(clusters, state),
    [clusters, state],
  );
  const merges = useMemo(
    () => findMergeCandidates(clusters, state),
    [clusters, state],
  );
  const { badgeColor, search } = useContext(Ctx);
  const list = useCardFocusList();

  if (!clusters.length) return null;

  return (
    <>
      <div
        style={{
          fontSize: 10,
          fontWeight: "bold",
          letterSpacing: 1,
          textTransform: "uppercase",
          color: C.dim,
          marginBottom: 6,
        }}
      >
        Clusters ({clusters.length})
      </div>

      {clusters.map((cluster, i) => {
        const color = clusterColor(i);
        const members = [...cluster.members].sort(sortElementIds);
        const key = `cluster:${members.join(",")}`;
        // A card of the panel's list (cardFocus.js), named with its
        // members. There is nothing to select — a cluster is not a
        // selection — and its members' badges are tabbed to from it.
        return (
          <div
            key={members.join(",")}
            className="text-card"
            data-card-key={key}
            role="group"
            aria-label={`Cluster ${i + 1}, ${cluster.size} members: ${members.join(", ")}`}
            onKeyDown={(ev) =>
              cardKeyDown(ev, { cardKey: key, list, onSelect: () => {} })
            }
            style={{ ...CARD_STYLE }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                marginBottom: 6,
              }}
            >
              <span
                // Where the keyboard's mark goes (index.css).
                data-card-mark
                style={{
                  "--select-ring": clusterTextColor(i),
                  fontSize: 12,
                  fontWeight: "bold",
                  padding: "1px 7px",
                  borderRadius: 4,
                  // Tint the chip with the cluster's fill, but write the
                  // label in the text tone — the fills are fixed hues and
                  // most of them fail AA as type on one theme or the other.
                  background: color + "22",
                  color: clusterTextColor(i),
                  border: `1px solid ${color}55`,
                }}
              >
                Cluster {i + 1}
              </span>
              <span style={{ fontSize: 11, color: C.dim }}>
                {cluster.size} members
              </span>
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              {members.map((id) => {
                const el = state.elements.find((e) => e.id === id);
                return (
                  <div
                    key={id}
                    style={{
                      ...CLUSTER_CARD_STYLE,
                      minWidth: 0,
                    }}
                  >
                    <Badge id={id} member />
                    <Highlight text={el.text} query={search} />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {tensions.length > 0 && (
        <>
          <div
            style={{
              fontSize: 12,
              fontWeight: "bold",
              letterSpacing: 1,
              textTransform: "uppercase",
              color: C.conflicts,
              marginBottom: 6,
            }}
          >
            Cross-cluster tensions
          </div>
          {tensions.map((t) => {
            const key = `${t.edge.from}-${t.edge.to}-${t.edge.type}-${t.clusterIndices.join("-")}`;
            const between = `Cluster ${t.clusterIndices[0] + 1} ↔ Cluster ${t.clusterIndices[1] + 1}`;
            return (
              <FindingCard
                key={key}
                cardKey={`finding:cross-cluster:${key}`}
                label={`Cross-cluster tension: ${t.edge.from} ${t.edge.type} ${t.edge.to} (${between})`}
                color={C.conflicts}
                subject={{ relation: t.edge }}
              >
                <span
                  style={{ color: badgeColor(t.edge.from), fontWeight: "bold" }}
                >
                  {t.edge.from}
                </span>{" "}
                <span style={{ color: C.conflicts }}>{t.edge.type}</span>{" "}
                <span
                  style={{ color: badgeColor(t.edge.to), fontWeight: "bold" }}
                >
                  {t.edge.to}
                </span>{" "}
                ({between})
              </FindingCard>
            );
          })}
        </>
      )}

      {merges.length > 0 && (
        <>
          <div
            style={{
              fontSize: 12,
              fontWeight: "bold",
              letterSpacing: 1,
              textTransform: "uppercase",
              color: C.supports,
              marginBottom: 6,
              marginTop: 8,
            }}
          >
            Merge candidates
          </div>
          {merges.map((m) => {
            const text = `Cluster ${m.clusterIndices[0] + 1} + Cluster ${
              m.clusterIndices[1] + 1
            } → ${
              m.conflictsToResolve.length === 0
                ? "ready to merge"
                : `resolve ${m.conflictsToResolve.length} conflict(s)`
            } (merged size: ${m.mergedSize}${
              m.wouldBeClean ? ", would be clean" : ""
            })`;
            // Nothing to select: two clusters are not a selection.
            return (
              <FindingCard
                key={m.clusterIndices.join("-")}
                cardKey={`finding:merge:${m.clusterIndices.join("-")}`}
                label={`Merge candidate: ${text}`}
                color={C.supports}
              >
                {text}
              </FindingCard>
            );
          })}
        </>
      )}
    </>
  );
}
