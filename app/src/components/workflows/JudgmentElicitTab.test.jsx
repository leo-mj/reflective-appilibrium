// @vitest-environment jsdom
//
// Renders the real JudgmentElicitTab component and checks whether the
// autoFetch useEffect guard fires correctly. The client function is mocked
// so we can assert whether it was called without hitting the network.
import { vi, describe, it, expect, afterEach } from "vitest";
import {
  render,
  act,
  cleanup,
  fireEvent,
  screen,
} from "@testing-library/react";

// vi.mock is hoisted above all imports, so the spy must be created inside
// the factory using only vi.fn() — no outer variables are in scope yet.
// We retrieve the reference by importing the mocked module below.
vi.mock("../../utils/judgmentsClient.js", () => ({
  fetchJudgmentElicitations: vi.fn().mockResolvedValue({
    suggestions: [],
    model: "sample data model",
  }),
}));

import { JudgmentElicitTab } from "./JudgmentElicitTab.jsx";
import { fetchJudgmentElicitations } from "../../utils/judgmentsClient.js";

const baseProps = {
  state: {
    elements: [],
    topic: "",
    round: 1,
    relations: [],
    coherence: {},
    log: [],
  },
  onAddElement: () => {},
  onRejectElements: () => {},
  workflowPhase: null,
  onAdvanceWorkflow: () => {},
  nextPhaseIsEnabled: false,
  useDummy: false,
};

afterEach(() => vi.clearAllMocks());

describe("JudgmentElicitTab autoFetch guard", () => {
  it("does not fetch when suggestionsDisabled=true (prod + new RE process)", async () => {
    await act(async () => {
      render(
        <JudgmentElicitTab
          {...baseProps}
          autoFetch={true}
          suggestionsDisabled={true}
        />,
      );
    });

    expect(fetchJudgmentElicitations).not.toHaveBeenCalled();
  });

  it("fetches when autoFetch=true and suggestionsDisabled=false (prod + sample)", async () => {
    await act(async () => {
      render(
        <JudgmentElicitTab
          {...baseProps}
          autoFetch={true}
          suggestionsDisabled={false}
        />,
      );
    });

    expect(fetchJudgmentElicitations).toHaveBeenCalledOnce();
  });

  it("does not fetch when autoFetch=false regardless of suggestionsDisabled", async () => {
    await act(async () => {
      render(
        <JudgmentElicitTab
          {...baseProps}
          autoFetch={false}
          suggestionsDisabled={false}
        />,
      );
    });

    expect(fetchJudgmentElicitations).not.toHaveBeenCalled();
  });
});

// Each option has three answers: accepted, rejected (held false) and withheld
// (held neither way), each through its own handler.
describe("answering an option", () => {
  const OPTIONS = {
    suggestions: [
      {
        question: "Is lying to a murderer at the door permissible?",
        judgments: [
          { text: "Lying here is permissible.", confidence: 0.66 },
          { text: "Lying here is wrong.", confidence: 0.33 },
        ],
      },
    ],
    model: "test-model",
  };

  async function open() {
    fetchJudgmentElicitations.mockResolvedValueOnce(OPTIONS);
    const handlers = {
      onAddElement: vi.fn(),
      onRejectElements: vi.fn(),
      onWithholdElements: vi.fn(),
    };
    await act(async () => {
      render(<JudgmentElicitTab {...baseProps} {...handlers} autoFetch />);
    });
    return handlers;
  }

  afterEach(cleanup);

  it("withholds an option, credited to the model", async () => {
    const h = await open();
    fireEvent.click(screen.getAllByRole("button", { name: /^Withhold/ })[1]);
    expect(h.onWithholdElements).toHaveBeenCalledWith([
      {
        type: "judgment",
        text: "Lying here is wrong.",
        confidence: 0.33,
        origin: "test-model",
      },
    ]);
    expect(h.onAddElement).not.toHaveBeenCalled();
    expect(h.onRejectElements).not.toHaveBeenCalled();
    expect(screen.queryByText("Lying here is wrong.")).toBeNull();
    expect(screen.getByText("Lying here is permissible.")).toBeTruthy();
  });

  it("rejects an option, saying it is held false", async () => {
    const h = await open();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Reject: hold it false" })[0],
    );
    expect(h.onRejectElements).toHaveBeenCalledWith([
      expect.objectContaining({
        text: "Lying here is permissible.",
        origin: "test-model",
      }),
    ]);
    expect(h.onWithholdElements).not.toHaveBeenCalled();
  });
});
