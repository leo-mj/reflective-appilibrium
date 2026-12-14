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
});
