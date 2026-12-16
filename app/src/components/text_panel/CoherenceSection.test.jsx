// @vitest-environment jsdom
//
// Tensions, orphans and clusters are all answers to how the commitments hang
// together, so they are one section. They used to be two, which asked the
// reader to know that a cluster is a coherence finding before they could think
// to look for one.
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";

import { Ctx } from "./TextTabContext.js";
import { CoherenceSection } from "./CoherenceSection.jsx";

afterEach(cleanup);

const STATE = {
  round: 2,
  elements: [
    {
      id: "J1",
      type: "judgment",
      status: "active",
      confidence: 1,
      text: "Torturing is wrong.",
      addedRound: 1,
    },
    {
      id: "P1",
      type: "principle",
      status: "active",
      confidence: 1,
      text: "Do no harm.",
      addedRound: 1,
    },
  ],
  relations: [],
};

const COHERENCE = {
  tensions: [{ text: "J1 conflicts with P1", relation: {} }],
  orphans: [],
  possibleSupport: [],
};

const CLUSTERS = [{ members: new Set(["J1", "P1"]), size: 2 }];

function setup({ coherence = COHERENCE, clusters = CLUSTERS } = {}) {
  return render(
    <Ctx.Provider
      value={{
        state: STATE,
        selected: null,
        onSelect: () => {},
        badgeColor: () => "#888",
        badgeFill: () => "#444",
        badgeTextColor: () => "#888",
        search: "",
        isWide: true,
      }}
    >
      <CoherenceSection
        coherence={coherence}
        state={STATE}
        clusters={clusters}
        sectionRef={{ current: null }}
        isCollapsed={false}
        onToggle={() => {}}
      />
    </Ctx.Provider>,
  );
}

describe("the coherence section", () => {
  it("reads out the findings and the clusters under one heading", () => {
    const { container } = setup();
    expect(container.textContent).toContain("Coherence");
    expect(container.textContent).toContain("Tensions");
    expect(container.textContent).toContain("J1 conflicts with P1");
    expect(container.textContent).toContain("Clusters (1)");
    expect(container.textContent).toContain("Cluster 1");
  });

  it("has one collapsible heading, not one per kind of finding", () => {
    const { container } = setup();
    const headings = [...container.querySelectorAll("div")].filter(
      (d) => d.style.position === "sticky",
    );
    expect(headings).toHaveLength(1);
  });

  it("still reads out the findings when there are no clusters", () => {
    const { container } = setup({ clusters: [] });
    expect(container.textContent).toContain("J1 conflicts with P1");
    expect(container.textContent).not.toContain("Clusters (");
  });

  it("still reads out the clusters when there is nothing else to report", () => {
    const { container } = setup({
      coherence: { tensions: [], orphans: [], possibleSupport: [] },
    });
    expect(container.textContent).toContain("Clusters (1)");
  });
});

// Every line is a card of the panel's list (cardFocus.js): the arrows and
// Page Down/Up reach it, and Space selects what it is about.
describe("the coherence section by keyboard", () => {
  const TENSION = { from: "J1", to: "P1", type: "conflicts" };
  const FINDINGS = {
    tensions: [{ text: "J1 conflicts with P1", relation: TENSION }],
    orphans: [{ text: "P1 — not related to anything else", element: "P1" }],
    possibleSupport: [],
  };
  const keyed = (container, prefix) =>
    [...container.querySelectorAll("[data-card-key]")].filter((c) =>
      c.dataset.cardKey.startsWith(prefix),
    );
  const withCtx = (ctx, coherence = FINDINGS, { collapsed = false } = {}) =>
    render(
      <Ctx.Provider
        value={{
          state: STATE,
          selected: null,
          selectedRel: null,
          onSelect: () => {},
          onSelectRel: () => {},
          badgeColor: () => "#888",
          badgeFill: () => "#444",
          badgeTextColor: () => "#888",
          search: "",
          ...ctx,
        }}
      >
        <CoherenceSection
          coherence={coherence}
          state={STATE}
          clusters={CLUSTERS}
          sectionRef={{ current: null }}
          isCollapsed={collapsed}
          onToggle={() => {}}
        />
      </Ctx.Provider>,
    );

  it("makes each finding a card named with its kind", () => {
    const { container } = withCtx({});
    expect(
      keyed(container, "finding:").map((c) => c.getAttribute("aria-label")),
    ).toEqual([
      "Tension: J1 conflicts with P1",
      "Orphan: P1 — not related to anything else",
    ]);
  });

  it("selects a tension's relation, and an orphan's element, on Space", () => {
    const onSelectRel = vi.fn();
    const onSelect = vi.fn();
    const { container } = withCtx({ onSelect, onSelectRel });
    const [tension, orphan] = keyed(container, "finding:");
    fireEvent.keyDown(tension, { key: " " });
    expect(onSelectRel.mock.calls[0][0](null)).toBe(TENSION);
    expect(onSelectRel.mock.calls[0][0](TENSION)).toBeNull();
    fireEvent.keyDown(orphan, { key: " " });
    expect(onSelect.mock.calls[0][0](null)).toBe("P1");
  });

  it("says a finding is selected when what it is about is", () => {
    const { container } = withCtx({ selectedRel: TENSION });
    expect(keyed(container, "finding:")[0].getAttribute("aria-label")).toBe(
      "Tension: J1 conflicts with P1, selected",
    );
  });

  it("makes each cluster a card, its members' badges not its select button", () => {
    const { container } = withCtx({});
    const [cluster] = keyed(container, "cluster:");
    expect(cluster.getAttribute("aria-label")).toBe(
      "Cluster 1, 2 members: J1, P1",
    );
    expect(cluster.querySelector("[data-card-select]")).toBeNull();
    expect(cluster.querySelector("[data-card-mark]").textContent).toBe(
      "Cluster 1",
    );
  });

  it("is a section the keyboard opens when folded", () => {
    const { container } = withCtx({}, FINDINGS, { collapsed: true });
    const section = container.querySelector('[data-card-section="coherence"]');
    expect(section.hasAttribute("data-folded")).toBe(true);
  });
});
