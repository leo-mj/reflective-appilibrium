// @vitest-environment jsdom
//
// The text panel and the card pinned over the graph show the same withdrawal
// scores, from one request while both are on screen.
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";

vi.mock("../config.js", async (importOriginal) => ({
  ...(await importOriginal()),
  BACKEND_ENABLED: true,
}));
const scoreChanges = vi.hoisted(() => vi.fn());
vi.mock("../utils/simulateRethonClient.js", () => ({ scoreChanges }));

import {
  useWithdrawalDeltas,
  resetWithdrawalDeltas,
  withdrawalKeyOf,
} from "./useWithdrawalDeltas.js";

const el = (id, status = "active") => ({
  id,
  type: "judgment",
  status,
  confidence: 0.5,
  text: id,
  addedRound: 1,
});
const STATE = { round: 2, elements: [el("J1"), el("J2")], relations: [] };
const ANSWER = {
  withdrawal_deltas: [
    { element_id: "J1", delta_account: -0.02, delta_systematicity: 0.01 },
    { element_id: "J2", delta_account: null },
  ],
};

beforeEach(() => {
  resetWithdrawalDeltas();
  scoreChanges.mockReset();
  scoreChanges.mockResolvedValue(ANSWER);
});
afterEach(cleanup);

describe("useWithdrawalDeltas", () => {
  it("reads the server's answer as each element's two deltas", async () => {
    const { result } = renderHook(() => useWithdrawalDeltas(STATE, null));
    await waitFor(() => expect(result.current.deltas).not.toBeNull());
    expect(result.current.deltas).toEqual({
      J1: { delta_account: -0.02, delta_systematicity: 0.01 },
      J2: null,
    });
    expect(result.current.scale).toBeGreaterThan(0);
  });

  it("asks once for two cards showing the same state", async () => {
    const a = renderHook(() => useWithdrawalDeltas(STATE, null));
    const b = renderHook(() => useWithdrawalDeltas(STATE, null));
    await waitFor(() => expect(b.result.current.deltas).not.toBeNull());
    expect(a.result.current.deltas).toEqual(b.result.current.deltas);
    expect(scoreChanges).toHaveBeenCalledTimes(1);
  });

  it("asks again for a key seen before, not trusting an older answer", async () => {
    // The key is coarse — statuses and a count of argument links — so a key
    // that comes back may belong to a different state.
    const withdrawn = { ...STATE, elements: [el("J1"), el("J2", "withdrawn")] };
    const { result, rerender } = renderHook(
      ({ s }) => useWithdrawalDeltas(s, null),
      { initialProps: { s: STATE } },
    );
    await waitFor(() => expect(result.current.deltas).not.toBeNull());
    rerender({ s: withdrawn });
    await waitFor(() => expect(scoreChanges).toHaveBeenCalledTimes(2));
    rerender({ s: STATE });
    await waitFor(() => expect(scoreChanges).toHaveBeenCalledTimes(3));
  });

  it("asks again after a failure rather than keeping it", async () => {
    scoreChanges.mockRejectedValueOnce(new Error("down"));
    const first = renderHook(() => useWithdrawalDeltas(STATE, null));
    await waitFor(() => expect(scoreChanges).toHaveBeenCalledTimes(1));
    first.unmount();
    const second = renderHook(() => useWithdrawalDeltas(STATE, null));
    await waitFor(() => expect(second.result.current.deltas).not.toBeNull());
    expect(scoreChanges).toHaveBeenCalledTimes(2);
  });

  // The old numbers stay up while new ones load, so the cards say so.
  it("says it is updating while a new answer is on its way, and only then", async () => {
    let answer;
    const withdrawn = { ...STATE, elements: [el("J1"), el("J2", "withdrawn")] };
    const { result, rerender } = renderHook(
      ({ s }) => useWithdrawalDeltas(s, null),
      { initialProps: { s: STATE } },
    );
    // Before the first answer there is nothing to call out of date.
    expect(result.current.updating).toBe(false);
    await waitFor(() => expect(result.current.deltas).not.toBeNull());
    expect(result.current.updating).toBe(false);
    scoreChanges.mockReturnValueOnce(new Promise((r) => (answer = r)));
    rerender({ s: withdrawn });
    expect(result.current.updating).toBe(true);
    answer({ withdrawal_deltas: [{ element_id: "J1", delta_account: 0.01 }] });
    await waitFor(() => expect(result.current.updating).toBe(false));
  });

  it("stops saying so when the new request fails", async () => {
    const withdrawn = { ...STATE, elements: [el("J1"), el("J2", "withdrawn")] };
    const { result, rerender } = renderHook(
      ({ s }) => useWithdrawalDeltas(s, null),
      { initialProps: { s: STATE } },
    );
    await waitFor(() => expect(result.current.deltas).not.toBeNull());
    scoreChanges.mockRejectedValueOnce(new Error("down"));
    rerender({ s: withdrawn });
    await waitFor(() => expect(result.current.updating).toBe(false));
    expect(result.current.deltas).not.toBeNull();
  });
});

// The key is what decides whether the scores are asked for again: everything
// the scoring reads, and nothing it does not.
describe("withdrawalKeyOf", () => {
  const P = (id, confidence = 0.5, status = "active") => ({
    ...el(id, status),
    type: "principle",
    confidence,
  });
  const link = (from, to, extra = {}) => ({
    from,
    to,
    type: "entails",
    argumentId: `A-${from}`,
    explanation: "",
    addedRound: 1,
    ...extra,
  });
  const base = {
    round: 3,
    elements: [el("J1"), el("J2"), P("P1", 0.8), P("P2", 0.5)],
    relations: [link("P1", "J1")],
  };
  const key = (state) => withdrawalKeyOf(state);
  const withEl = (id, change) => ({
    ...base,
    elements: base.elements.map((e) => (e.id === id ? { ...e, ...change } : e)),
  });

  it("ignores a revision: wording, and active becoming revised", () => {
    expect(key(withEl("J1", { text: "Reworded", status: "revised" }))).toBe(
      key(base),
    );
  });

  it("ignores what the scoring never reads", () => {
    const quiet = {
      ...withEl("P1", { origin: "model", reason: "why" }),
      relations: [
        link("P1", "J1", { explanation: "because", origin: "model" }),
        { from: "J1", to: "J2", type: "supports", addedRound: 2 },
      ],
      groups: [{ id: "G1", label: "g", members: ["J1", "J2"] }],
      pins: { J1: { x: 1, y: 2 } },
      reviews: [{ id: "R1" }],
      log: [{ round: 3 }],
    };
    expect(key(quiet)).toBe(key(base));
  });

  it("ignores a withdrawn argument, which the backend still reads", () => {
    expect(
      key({ ...base, relations: [link("P1", "J1", { status: "withdrawn" })] }),
    ).toBe(key(base));
  });

  it("reacts to a withdrawal, and to a revision that reinstates", () => {
    const withdrawn = withEl("J2", { status: "withdrawn" });
    expect(key(withdrawn)).not.toBe(key(base));
    expect(
      key({
        ...withdrawn,
        elements: withEl("J2", { status: "revised" }).elements,
      }),
    ).toBe(key(base));
  });

  it("reacts to a rejection, even of an element already withdrawn", () => {
    expect(key(withEl("J2", { status: "rejected" }))).not.toBe(
      key(withEl("J2", { status: "withdrawn" })),
    );
  });

  it("reacts to new, retyped or re-pointed arguments", () => {
    const k = key(base);
    expect(
      key({ ...base, relations: [...base.relations, link("P2", "J2")] }),
    ).not.toBe(k);
    expect(
      key({ ...base, relations: [link("P1", "J1", { type: "precludes" })] }),
    ).not.toBe(k);
    expect(key({ ...base, relations: [link("P2", "J1")] })).not.toBe(k);
  });

  it("reacts to an element added, removed, or changing type", () => {
    const k = key(base);
    expect(key({ ...base, elements: [...base.elements, el("J3")] })).not.toBe(
      k,
    );
    expect(key({ ...base, elements: base.elements.slice(1) })).not.toBe(k);
    expect(key(withEl("J2", { type: "theory" }))).not.toBe(k);
  });

  it("reacts to confidence only where it reorders the held theory", () => {
    const k = key(base);
    expect(key(withEl("P1", { confidence: 0.6 }))).toBe(k);
    expect(key(withEl("J1", { confidence: 0.1 }))).toBe(k);
    expect(key(withEl("P1", { confidence: 0.4 }))).not.toBe(k);
  });
});
