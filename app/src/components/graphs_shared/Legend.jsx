/**
 * @fileoverview Legend bar shown above all graph tabs.
 * @module components/Legend
 */

import { useState } from "react";
import { C } from "../../constants/colors.js";
import { usePalette } from "../../hooks/useTheme.js";
import { Tooltip } from "../Tooltip.jsx";
import { RELATION_LABELS } from "../../utils/graphHelpers.js";

/** The HTML twin of the graph's `ProcessTag`: same pill, same chrome colours. */
const PROCESS_PILL = {
  fontSize: 9,
  fontWeight: "bold",
  lineHeight: "11px",
  padding: "0 4px",
  borderRadius: 6,
  background: C.panel,
  border: `1px solid ${C.dim}`,
  color: C.text,
};

/**
 * @param {Object} props
 * @param {{ id: string, label: string }[]} [props.processes] - Set only after a
 *   merge; its key says which letter on the nodes is which process.
 * @param {boolean} [props.collapsible] - Folded behind a "Legend" button until
 *   opened. For a phone, where the full legend wraps to three lines and took
 *   about a sixth of the screen from the graph it explains.
 */
export function Legend({
  hiddenLegendKeys,
  setHiddenLegendKeys,
  hideNonEntailsRels,
  processes = [],
  collapsible = false,
}) {
  const [open, setOpen] = useState(false);
  // The element swatches come from the palette in force, not from the fixed
  // accent tones: a legend that keeps showing the default blue while the graph
  // is drawn in the high-contrast one is worse than no legend.
  const palette = usePalette();
  const items = [
    {
      label: "Judgment",
      shape: "judgment-gradient",
      ramp: palette.judgment,
      key: "J",
    },
    {
      label: "Principle",
      shape: "roundrect",
      color: palette.principle.high,
      key: "P",
    },
    { label: "Theory", shape: "diamond", color: palette.theory.high, key: "T" },
    {
      label: "Withdrawn",
      shape: "circle",
      color: C.withdrawn,
      key: "withdrawn",
    },
    { label: "Rejected", shape: "circle", color: C.rejected, key: "rejected" },
  ];
  // Lines follow the palette too, for the same reason: high-contrast mode
  // retunes every relation colour, and a legend naming the old ones would be
  // telling the reader something the canvas is not doing.
  const e = palette.edges;
  const lines = [
    ...(!hideNonEntailsRels
      ? [
          {
            label: RELATION_LABELS.supports,
            color: e.supports,
            dash: "",
            key: "supports",
          },
          {
            label: RELATION_LABELS.conflicts,
            color: e.conflicts,
            dash: "8,4",
            key: "conflicts",
          },
          {
            label: RELATION_LABELS.undermines,
            color: e.undermines,
            dash: "4,4",
            key: "undermines",
          },
        ]
      : []),
    {
      label: RELATION_LABELS.entails,
      color: e.entails,
      dash: "",
      key: "entails",
    },
    {
      label: RELATION_LABELS.jointly_entails,
      color: e.jointly_entails,
      dash: "",
      key: "jointly_entails",
    },
    {
      label: RELATION_LABELS.precludes,
      color: e.precludes,
      dash: "",
      key: "precludes",
    },
    {
      label: RELATION_LABELS.jointly_precludes,
      color: e.jointly_precludes,
      dash: "",
      key: "jointly_precludes",
    },
  ];

  const hidden = (key) => hiddenLegendKeys?.has(key) ?? false;
  const toggle = (key) =>
    setHiddenLegendKeys?.((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const itemStyle = (key) => ({
    display: "flex",
    alignItems: "center",
    gap: 4,
    opacity: hidden(key) ? 0.4 : 1,
    cursor: "pointer",
    userSelect: "none",
  });

  const legend = (
    <div
      style={{
        display: "flex",
        gap: 14,
        flexWrap: "wrap",
        padding: "6px 0",
        fontSize: 11,
        color: C.dim,
      }}
    >
      {items.map((it) => (
        <Tooltip
          key={it.key}
          text={
            hidden(it.key)
              ? `Show ${it.label.toLowerCase()}`
              : `Hide ${it.label.toLowerCase()}`
          }
          delay={100}
        >
          <div onClick={() => toggle(it.key)} style={itemStyle(it.key)}>
            {it.shape === "judgment-gradient" && (
              <div
                style={{
                  width: 22,
                  height: 10,
                  borderRadius: 5,
                  // The whole confidence ramp in one swatch — which is what
                  // makes it the judgment entry rather than a plain circle.
                  background: `linear-gradient(to right, ${it.ramp.low}, ${it.ramp.high})`,
                  border: `1px solid ${it.ramp.stroke}`,
                }}
              />
            )}
            {it.shape === "circle" && (
              <div
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: "50%",
                  background: it.color,
                }}
              />
            )}
            {it.shape === "roundrect" && (
              <div
                style={{
                  width: 14,
                  height: 10,
                  borderRadius: 3,
                  background: it.color,
                }}
              />
            )}
            {it.shape === "diamond" && (
              <svg width={12} height={12} viewBox="0 0 12 12">
                <polygon points="6,0 12,6 6,12 0,6" fill={it.color} />
              </svg>
            )}
            {it.label}
          </div>
        </Tooltip>
      ))}
      {lines.map((l) => (
        <Tooltip
          key={l.key}
          text={
            hidden(l.key)
              ? `Show ${l.label.toLowerCase()}`
              : `Hide ${l.label.toLowerCase()}`
          }
          delay={100}
        >
          <div onClick={() => toggle(l.key)} style={itemStyle(l.key)}>
            <svg width={24} height={10}>
              <line
                x1={0}
                y1={5}
                x2={17}
                y2={5}
                stroke={l.color}
                strokeWidth={
                  l.key === "entails" || l.key === "precludes" ? 3 : 2
                }
                strokeDasharray={l.dash}
              />
              {l.key === "entails" || l.key === "precludes" ? (
                <polygon
                  points="24,5 17,2 17,8"
                  fill="none"
                  stroke={l.color}
                  strokeWidth={1.5}
                />
              ) : (
                <polygon points="24,5 17,2 17,8" fill={l.color} />
              )}
            </svg>
            {l.label}
          </div>
        </Tooltip>
      ))}
      {/* A key, not a filter: these do not toggle, so they carry no pointer. */}
      {processes.map((p) => (
        <div
          key={`process-${p.id}`}
          style={{ display: "flex", alignItems: "center", gap: 4 }}
          data-testid="legend-process"
        >
          <span style={PROCESS_PILL}>{p.id}</span>
          {p.label}
        </div>
      ))}
    </div>
  );
  if (!collapsible) return legend;

  // Folded, the legend still filters: what it hides stays hidden. So the
  // button says so, or a graph missing its withdrawn elements would look
  // broken with nothing on screen to explain it.
  const hiddenCount = hiddenLegendKeys?.size ?? 0;
  return (
    <div>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        style={TOGGLE_STYLE}
      >
        <span aria-hidden="true">{open ? "▾" : "▸"}</span>
        Legend
        {hiddenCount > 0 && ` · ${hiddenCount} hidden`}
      </button>
      {open && legend}
    </div>
  );
}

const TOGGLE_STYLE = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  minHeight: 32,
  padding: "0 10px",
  background: "transparent",
  border: `1px solid ${C.border}`,
  borderRadius: 4,
  color: C.dim,
  fontSize: 11,
  cursor: "pointer",
};
