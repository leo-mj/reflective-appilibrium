import { readFileSync } from "node:fs";

import { describe, it, expect } from "vitest";
import { importStateFromFile, validateState } from "./importMarkdown.js";
import { isWithdrawnNow } from "./stateUtils.js";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeFile(content, name = "test.md") {
  return new File([content], name, { type: "text/markdown" });
}

const MINIMAL_STATE = {
  topic: "Test topic",
  round: 1,
  elements: [],
  relations: [],
  coherence: { tensions: [], orphans: [], clusters: [] },
  log: [],
};

/** MINIMAL_STATE with the two elements the relation fixtures join. */
const WITH_ENDS = {
  ...MINIMAL_STATE,
  elements: ["J1", "P1"].map((id) => ({
    id,
    type: id === "J1" ? "judgment" : "principle",
    status: "active",
    confidence: 0.67,
    origin: "user",
    text: `${id}.`,
    addedRound: 1,
  })),
};

function wrapInMarkdown(state) {
  return "# Test\n\n```re-state\n" + JSON.stringify(state) + "\n```\n";
}

// ─── Happy path ───────────────────────────────────────────────────────────────

describe("importStateFromFile — happy path", () => {
  it("parses a minimal valid state", async () => {
    const file = makeFile(wrapInMarkdown(MINIMAL_STATE));
    const result = await importStateFromFile(file);
    expect(result.topic).toBe("Test topic");
    expect(result.round).toBe(1);
    expect(result.elements).toEqual([]);
    expect(result.relations).toEqual([]);
  });

  it("defaults phase to 2 when absent", async () => {
    const file = makeFile(wrapInMarkdown(MINIMAL_STATE));
    const result = await importStateFromFile(file);
    expect(result.phase).toBe(2);
  });

  it("preserves phase when present", async () => {
    const file = makeFile(wrapInMarkdown({ ...MINIMAL_STATE, phase: 3 }));
    const result = await importStateFromFile(file);
    expect(result.phase).toBe(3);
  });

  it("parses a valid element", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [
        {
          id: "J1",
          type: "judgment",
          status: "active",
          confidence: "high",
          origin: "user",
          text: "Torturing is wrong.",
          addedRound: 1,
        },
      ],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.elements).toHaveLength(1);
    expect(result.elements[0].id).toBe("J1");
  });

  it("parses optional element fields (previousText, revisedRound, reason, withdrawnRound)", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [
        {
          id: "J1",
          type: "judgment",
          status: "withdrawn",
          confidence: "moderate",
          origin: "",
          text: "Old text.",
          addedRound: 1,
          previousText: "Even older.",
          revisedRound: 2,
          reason: "Changed mind.",
          withdrawnRound: 3,
        },
      ],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    const el = result.elements[0];
    expect(el.previousText).toBe("Even older.");
    expect(el.revisedRound).toBe(2);
    expect(el.reason).toBe("Changed mind.");
    expect(el.withdrawnRound).toBe(3);
  });

  it("parses a valid relation", async () => {
    const state = {
      ...WITH_ENDS,
      relations: [
        {
          from: "J1",
          to: "P1",
          type: "supports",
          explanation: "Because.",
          addedRound: 1,
        },
      ],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.relations[0].type).toBe("supports");
  });

  it("parses a log entry", async () => {
    const state = {
      ...MINIMAL_STATE,
      log: [
        { round: 1, findings: "f", options: "o", decision: "d", changes: "c" },
      ],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.log[0].round).toBe(1);
  });

  it("whitelists fields — does not pass through unknown fields on elements", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [
        {
          id: "J1",
          type: "judgment",
          status: "active",
          confidence: "high",
          origin: "",
          text: "Test.",
          addedRound: 1,
          __proto__: { polluted: true },
          injected: "evil",
        },
      ],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.elements[0]).not.toHaveProperty("injected");
  });
});

// ─── Block extraction errors ──────────────────────────────────────────────────

describe("importStateFromFile — block extraction errors", () => {
  it("rejects a file with no re-state block", async () => {
    const file = makeFile("# Just markdown\n\nNo state block here.");
    await expect(importStateFromFile(file)).rejects.toThrow(
      "This file has no full history",
    );
  });

  it("rejects a file where the block has no closing fence", async () => {
    const file = makeFile("```re-state\n{}\n");
    await expect(importStateFromFile(file)).rejects.toThrow();
  });
});

// ─── JSON parse errors ────────────────────────────────────────────────────────

describe("importStateFromFile — JSON errors", () => {
  it("rejects malformed JSON", async () => {
    const file = makeFile("```re-state\n{ not json }\n```\n");
    await expect(importStateFromFile(file)).rejects.toThrow("Invalid JSON");
  });
});

// ─── Schema validation errors ─────────────────────────────────────────────────

describe("importStateFromFile — schema validation", () => {
  it("rejects when root is not an object", async () => {
    const file = makeFile("```re-state\n[]\n```\n");
    await expect(importStateFromFile(file)).rejects.toThrow(
      "State must be a JSON object",
    );
  });

  it("rejects when round is missing", async () => {
    const { round: _r, ...noRound } = MINIMAL_STATE;
    const file = makeFile(wrapInMarkdown(noRound));
    await expect(importStateFromFile(file)).rejects.toThrow(/"round"/);
  });

  it("rejects an invalid element ID format", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [
        {
          id: "X99",
          type: "judgment",
          status: "active",
          confidence: "high",
          origin: "",
          text: "Test.",
          addedRound: 1,
        },
      ],
    };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow("valid element ID");
  });

  it("rejects an invalid element type", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [
        {
          id: "J1",
          type: "opinion",
          status: "active",
          confidence: "high",
          origin: "",
          text: "Test.",
          addedRound: 1,
        },
      ],
    };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow();
  });

  it("rejects an invalid relation type", async () => {
    const state = {
      ...MINIMAL_STATE,
      relations: [
        {
          from: "J1",
          to: "P1",
          type: "causes",
          explanation: "",
          addedRound: 1,
        },
      ],
    };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow();
  });

  it("rejects when a string field exceeds its max length", async () => {
    const state = { ...MINIMAL_STATE, topic: "x".repeat(501) };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow("exceeds");
  });
});

// ─── Security / adversarial inputs ───────────────────────────────────────────

describe("importStateFromFile — prototype pollution", () => {
  it("ignores __proto__ at the root level", async () => {
    // JSON.parse does not set __proto__ on the result, but the validator must
    // also not copy it into the returned state.
    const raw = `{"__proto__":{"polluted":true},"topic":"t","round":1,"elements":[],"relations":[],"coherence":{"tensions":[],"orphans":[],"clusters":[]},"log":[]}`;
    const file = makeFile("```re-state\n" + raw + "\n```\n");
    const result = await importStateFromFile(file);
    expect({}.polluted).toBeUndefined();
    expect(result).not.toHaveProperty("__proto__", { polluted: true });
  });

  it("ignores constructor.prototype at the root level", async () => {
    const raw = `{"constructor":{"prototype":{"polluted":true}},"topic":"t","round":1,"elements":[],"relations":[],"coherence":{"tensions":[],"orphans":[],"clusters":[]},"log":[]}`;
    const file = makeFile("```re-state\n" + raw + "\n```\n");
    await importStateFromFile(file); // must not throw and must not pollute
    expect({}.polluted).toBeUndefined();
  });

  it("does not copy unknown fields from elements onto the returned object", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [
        {
          id: "J1",
          type: "judgment",
          status: "active",
          confidence: "high",
          origin: "",
          text: "Test.",
          addedRound: 1,
          __proto__: { polluted: true },
          constructor: "evil",
          extraField: "should be dropped",
        },
      ],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.elements[0]).not.toHaveProperty("extraField");
    expect(result.elements[0]).not.toHaveProperty("constructor");
    expect({}.polluted).toBeUndefined();
  });

  it("does not copy unknown fields from relations", async () => {
    const state = {
      ...WITH_ENDS,
      relations: [
        {
          from: "J1",
          to: "P1",
          type: "supports",
          explanation: "",
          addedRound: 1,
          injected: "evil",
        },
      ],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.relations[0]).not.toHaveProperty("injected");
  });
});

describe("importStateFromFile — type confusion attacks", () => {
  it("rejects string where round expects a number", async () => {
    const file = makeFile(wrapInMarkdown({ ...MINIMAL_STATE, round: "1" }));
    await expect(importStateFromFile(file)).rejects.toThrow(/"round"/);
  });

  it("rejects null for round", async () => {
    const file = makeFile(wrapInMarkdown({ ...MINIMAL_STATE, round: null }));
    await expect(importStateFromFile(file)).rejects.toThrow(/"round"/);
  });

  it("rejects NaN encoded as a JSON non-finite (JSON.parse produces null for invalid numbers)", async () => {
    // JSON has no NaN literal; 'NaN' is invalid JSON and parse will throw.
    const file = makeFile('```re-state\n{"topic":"t","round":NaN}\n```\n');
    await expect(importStateFromFile(file)).rejects.toThrow();
  });

  it("rejects Infinity (not valid JSON; parse throws)", async () => {
    const file = makeFile('```re-state\n{"topic":"t","round":Infinity}\n```\n');
    await expect(importStateFromFile(file)).rejects.toThrow();
  });

  it("rejects object where elements array is expected", async () => {
    const file = makeFile(wrapInMarkdown({ ...MINIMAL_STATE, elements: {} }));
    await expect(importStateFromFile(file)).rejects.toThrow(/"elements"/);
  });

  it("rejects string where elements array is expected", async () => {
    const file = makeFile(wrapInMarkdown({ ...MINIMAL_STATE, elements: "[]" }));
    await expect(importStateFromFile(file)).rejects.toThrow(/"elements"/);
  });

  it("rejects a number where topic string is expected", async () => {
    const file = makeFile(wrapInMarkdown({ ...MINIMAL_STATE, topic: 42 }));
    await expect(importStateFromFile(file)).rejects.toThrow(/"topic"/);
  });
});

describe("importStateFromFile — denial-of-service payloads", () => {
  it("rejects elements array exceeding 1000 items", async () => {
    const state = { ...MINIMAL_STATE, elements: Array(1001).fill(null) };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow("exceeds");
  });

  it("rejects relations array exceeding 5000 items", async () => {
    const state = { ...MINIMAL_STATE, relations: Array(5001).fill(null) };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow("exceeds");
  });

  it("rejects a topic string exceeding 500 characters", async () => {
    const state = { ...MINIMAL_STATE, topic: "x".repeat(501) };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow("exceeds");
  });

  it("rejects an element text field exceeding 10 000 characters", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [
        {
          id: "J1",
          type: "judgment",
          status: "active",
          confidence: "high",
          origin: "",
          text: "x".repeat(10_001),
          addedRound: 1,
        },
      ],
    };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow("exceeds");
  });
});

describe("importStateFromFile — block extraction edge cases", () => {
  it("uses the first re-state block when multiple are present", async () => {
    const first = { ...MINIMAL_STATE, topic: "first" };
    const second = { ...MINIMAL_STATE, topic: "second" };
    const content =
      "```re-state\n" +
      JSON.stringify(first) +
      "\n```\n\n" +
      "```re-state\n" +
      JSON.stringify(second) +
      "\n```\n";
    const result = await importStateFromFile(makeFile(content));
    expect(result.topic).toBe("first");
  });

  it("tolerates arbitrary markdown before the block", async () => {
    const content =
      "# Title\n\n## Section\n\nSome **bold** text.\n\n" +
      wrapInMarkdown(MINIMAL_STATE);
    const result = await importStateFromFile(makeFile(content));
    expect(result.round).toBe(1);
  });

  // A fence is a line of its own. Wording is free text, and both the JSON and
  // the Argdown section carry it; read as a fence anywhere, ``` in a statement
  // made an export that could not be imported back.
  describe("wording that holds a fence", () => {
    const withText = (text) => ({
      ...MINIMAL_STATE,
      elements: [
        {
          id: "J1",
          type: "judgment",
          status: "active",
          confidence: 0.5,
          origin: "user",
          text,
          addedRound: 1,
        },
      ],
    });

    it("reads ``` inside the JSON as wording, not as the closing fence", async () => {
      const text = "Quote the ``` fence";
      const exported = withText(text);
      const result = await importStateFromFile(
        makeFile(
          "```re-state\n" + JSON.stringify(exported, null, 2) + "\n```\n",
        ),
      );
      expect(result.elements[0].text).toBe(text);
    });

    it("passes over a ```re-state that is not on a line of its own", async () => {
      const text = "Hello ```re-state";
      const content =
        "````argdown\n[J1]: " +
        text +
        " #judgment\n````\n\n" +
        "```re-state\n" +
        JSON.stringify(withText(text), null, 2) +
        "\n```\n";
      const result = await importStateFromFile(makeFile(content));
      expect(result.elements[0].text).toBe(text);
    });

    it("reads a block written with Windows line endings", async () => {
      const content = wrapInMarkdown(MINIMAL_STATE).replace(/\n/g, "\r\n");
      const result = await importStateFromFile(makeFile(content));
      expect(result.topic).toBe("Test topic");
    });
  });

  it("rejects a file whose only code block is a different language", async () => {
    const file = makeFile("```json\n{}\n```\n");
    await expect(importStateFromFile(file)).rejects.toThrow(
      "This file has no full history",
    );
  });
});

// ─── File size limit ──────────────────────────────────────────────────────────

describe("importStateFromFile — size limit", () => {
  it("rejects files over 500 KB", async () => {
    const bigContent = "x".repeat(500_001);
    const file = new File([bigContent], "big.md", { type: "text/markdown" });
    await expect(importStateFromFile(file)).rejects.toThrow("too large");
  });

  it("accepts files exactly at the limit", async () => {
    // A valid file padded to just under the limit via a comment before the block.
    const padding = "<!-- " + "x".repeat(490_000) + " -->\n";
    const file = makeFile(padding + wrapInMarkdown(MINIMAL_STATE));
    // Should not throw on size (may throw for other reasons if padding breaks parse)
    // We just verify it doesn't throw the size error specifically
    const result = await importStateFromFile(file).catch((e) => e);
    if (result instanceof Error) {
      expect(result.message).not.toMatch("too large");
    }
  });
});

// ─── Element: new optional fields (arguments, simulate, questionnaire) ────────

const BASE_EL = {
  id: "J1",
  type: "judgment",
  status: "active",
  confidence: "high",
  origin: "",
  text: "Test.",
  addedRound: 1,
};

describe("importStateFromFile — element: rejected / possible statuses", () => {
  it("accepts status 'rejected'", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [{ ...BASE_EL, status: "rejected" }],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.elements[0].status).toBe("rejected");
  });

  it("accepts status 'possible'", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [{ ...BASE_EL, status: "possible" }],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.elements[0].status).toBe("possible");
  });
});

describe("importStateFromFile — element: rejectedRound", () => {
  it("preserves rejectedRound", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [{ ...BASE_EL, status: "rejected", rejectedRound: 2 }],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.elements[0].rejectedRound).toBe(2);
  });

  it("does not set rejectedRound when absent", async () => {
    const state = { ...MINIMAL_STATE, elements: [{ ...BASE_EL }] };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.elements[0]).not.toHaveProperty("rejectedRound");
  });

  it("rejects a non-number rejectedRound", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [{ ...BASE_EL, rejectedRound: "2" }],
    };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow(/rejectedRound/);
  });
});

describe("importStateFromFile — element: negated (simulate feature)", () => {
  it("preserves negated: true", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [{ ...BASE_EL, negated: true }],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.elements[0].negated).toBe(true);
  });

  it("preserves negated: false", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [{ ...BASE_EL, negated: false }],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.elements[0].negated).toBe(false);
  });

  it("does not set negated when absent", async () => {
    const state = { ...MINIMAL_STATE, elements: [{ ...BASE_EL }] };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.elements[0]).not.toHaveProperty("negated");
  });

  it("rejects a non-boolean negated", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [{ ...BASE_EL, negated: "true" }],
    };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow(/negated/);
  });

  it("rejects negated: 1 (number, not boolean)", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [{ ...BASE_EL, negated: 1 }],
    };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow(/negated/);
  });
});

describe("importStateFromFile — element: questionnaireIndex", () => {
  it("preserves questionnaireIndex", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [{ ...BASE_EL, status: "possible", questionnaireIndex: 3 }],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.elements[0].questionnaireIndex).toBe(3);
  });

  it("does not set questionnaireIndex when absent", async () => {
    const state = { ...MINIMAL_STATE, elements: [{ ...BASE_EL }] };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.elements[0]).not.toHaveProperty("questionnaireIndex");
  });

  it("rejects a string questionnaireIndex", async () => {
    const state = {
      ...MINIMAL_STATE,
      elements: [{ ...BASE_EL, questionnaireIndex: "0" }],
    };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow(/questionnaireIndex/);
  });
});

// ─── Relation: argumentId and rejectedRound (argument feature) ────────────────

const BASE_REL = {
  from: "J1",
  to: "P1",
  type: "jointly_entails",
  explanation: "Because.",
  addedRound: 1,
};

// Who introduced a relation — shown on its card and in the export's
// "AI-generated by" — was dropped here, so a file, a merge and a restored
// draft all lost it.
describe("importStateFromFile — relation: origin", () => {
  it("preserves origin", async () => {
    const state = {
      ...WITH_ENDS,
      relations: [{ ...BASE_REL, origin: "LLM" }],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.relations[0].origin).toBe("LLM");
  });

  it("does not set origin when absent", async () => {
    const state = { ...WITH_ENDS, relations: [{ ...BASE_REL }] };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.relations[0]).not.toHaveProperty("origin");
  });
});

// The argument checker's code on an argument accepted although it failed:
// nothing draws it, so a file, a merge or a restored draft dropping it would
// lose it unseen.
describe("importStateFromFile — relation: checkFailure", () => {
  it("preserves checkFailure", async () => {
    const state = {
      ...WITH_ENDS,
      relations: [{ ...BASE_REL, checkFailure: "circular" }],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.relations[0].checkFailure).toBe("circular");
  });

  it("does not set checkFailure when absent", async () => {
    const state = { ...WITH_ENDS, relations: [{ ...BASE_REL }] };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.relations[0]).not.toHaveProperty("checkFailure");
  });
});

describe("importStateFromFile — relation: argumentId", () => {
  it("preserves argumentId", async () => {
    const state = {
      ...WITH_ENDS,
      relations: [{ ...BASE_REL, argumentId: "arg-1" }],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.relations[0].argumentId).toBe("arg-1");
  });

  it("does not set argumentId when absent", async () => {
    const state = { ...WITH_ENDS, relations: [{ ...BASE_REL }] };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.relations[0]).not.toHaveProperty("argumentId");
  });

  it("rejects argumentId exceeding 200 characters", async () => {
    const state = {
      ...WITH_ENDS,
      relations: [{ ...BASE_REL, argumentId: "x".repeat(201) }],
    };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow("exceeds");
  });

  it("rejects a non-string argumentId", async () => {
    const state = {
      ...WITH_ENDS,
      relations: [{ ...BASE_REL, argumentId: 42 }],
    };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow(/argumentId/);
  });
});

describe("importStateFromFile — relation: retired depends", () => {
  const importRels = (relations) =>
    importStateFromFile(makeFile(wrapInMarkdown({ ...WITH_ENDS, relations })));
  const depends = {
    from: "J1",
    to: "P1",
    type: "depends",
    explanation: "The verdict presupposes the principle.",
    addedRound: 2,
  };

  it("reads A depends on B as B supports A, and says nothing of it", async () => {
    const state = await importRels([depends]);
    expect(state.relations).toEqual([
      {
        from: "P1",
        to: "J1",
        type: "supports",
        explanation: "The verdict presupposes the principle.",
        addedRound: 2,
      },
    ]);
    expect(state.log).toEqual([]);
  });

  it("keeps status and history through the reversal", async () => {
    const history = [{ round: 3, type: "withdrawn" }];
    const [rel] = (
      await importRels([{ ...depends, status: "withdrawn", history }])
    ).relations;
    expect(rel).toMatchObject({ type: "supports", status: "withdrawn", history });
  });

  it("drops one that lands on a support the state already holds", async () => {
    const held = {
      from: "P1",
      to: "J1",
      type: "supports",
      explanation: "Held.",
      addedRound: 1,
    };
    const { relations } = await importRels([depends, held]);
    expect(relations).toEqual([held]);
  });
});

describe("importStateFromFile — relation: rejectedRound", () => {
  it("preserves rejectedRound", async () => {
    const state = {
      ...WITH_ENDS,
      relations: [{ ...BASE_REL, status: "rejected", rejectedRound: 2 }],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.relations[0].rejectedRound).toBe(2);
  });

  it("does not set rejectedRound when absent", async () => {
    const state = { ...WITH_ENDS, relations: [{ ...BASE_REL }] };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.relations[0]).not.toHaveProperty("rejectedRound");
  });

  it("rejects a non-number rejectedRound", async () => {
    const state = {
      ...WITH_ENDS,
      relations: [{ ...BASE_REL, rejectedRound: "2" }],
    };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow(/rejectedRound/);
  });
});

// ─── Questionnaire mode ───────────────────────────────────────────────────────

const MINIMAL_SPEC = {
  id: "example",
  name: "Example",
  model: "example",
  card: {
    title: "Example Questionnaire",
    description: "A test questionnaire.",
    buttonLabel: "Start",
  },
  suggestions: [
    {
      question: "Q1. A question?",
      judgments: [
        {
          index: 1,
          id: "J1",
          confidence: "high",
          answer: "Yes",
          text: "Yes answer.",
        },
        {
          index: 2,
          id: "J2",
          confidence: "high",
          answer: "No",
          text: "No answer.",
        },
      ],
    },
  ],
  participantArguments: [[1, 3]],
  furtherArguments: [[2, 4]],
};

describe("importStateFromFile — questionnaire: model field", () => {
  it("preserves model: 'questionnaire'", async () => {
    const state = { ...MINIMAL_STATE, model: "questionnaire" };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.model).toBe("questionnaire");
  });

  it("does not set model when absent", async () => {
    const result = await importStateFromFile(
      makeFile(wrapInMarkdown(MINIMAL_STATE)),
    );
    expect(result).not.toHaveProperty("model");
  });

  it("rejects an unknown model value", async () => {
    const state = { ...MINIMAL_STATE, model: "classic" };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow(/"model"/);
  });
});

describe("importStateFromFile — questionnaire: questionnaireSpec round-trip", () => {
  it("round-trips a complete spec", async () => {
    const state = {
      ...MINIMAL_STATE,
      model: "questionnaire",
      questionnaireSpec: MINIMAL_SPEC,
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    const spec = result.questionnaireSpec;
    expect(spec.id).toBe("example");
    expect(spec.name).toBe("Example");
    expect(spec.card.title).toBe("Example Questionnaire");
    expect(spec.card.description).toBe("A test questionnaire.");
    expect(spec.card.buttonLabel).toBe("Start");
    expect(spec.suggestions).toHaveLength(1);
    expect(spec.suggestions[0].judgments).toHaveLength(2);
    expect(spec.suggestions[0].judgments[0].index).toBe(1);
    expect(spec.participantArguments).toEqual([[1, 3]]);
    expect(spec.furtherArguments).toEqual([[2, 4]]);
  });

  it("accepts a question with more answers than the old 20 cap", async () => {
    // A shipped questionnaire has a question with 31 answers. The cap
    // used to be 20, which made that questionnaire's own exports refuse to
    // re-import — and in the demo build, export/import is the only way to keep
    // a session at all.
    const judgments = Array.from({ length: 31 }, (_, i) => ({
      index: i + 1,
      id: `J${i + 1}`,
      confidence: 0.67,
      answer: "answer",
      text: "some judgment text",
    }));
    const spec = {
      ...MINIMAL_SPEC,
      suggestions: [{ question: "Q?", judgments }],
    };
    const result = await importStateFromFile(
      makeFile(wrapInMarkdown({ ...MINIMAL_STATE, questionnaireSpec: spec })),
    );
    expect(result.questionnaireSpec.suggestions[0].judgments).toHaveLength(31);
  });

  it("still bounds the answer list", async () => {
    const judgments = Array.from({ length: 101 }, (_, i) => ({
      index: i + 1,
      id: `J${i + 1}`,
      confidence: 0.67,
      answer: "a",
      text: "t",
    }));
    const spec = {
      ...MINIMAL_SPEC,
      suggestions: [{ question: "Q?", judgments }],
    };
    await expect(
      importStateFromFile(
        makeFile(wrapInMarkdown({ ...MINIMAL_STATE, questionnaireSpec: spec })),
      ),
    ).rejects.toThrow(/exceeds 100 items/);
  });

  it("accepts card.description as an array mixing strings and link objects", async () => {
    const spec = {
      ...MINIMAL_SPEC,
      card: {
        ...MINIMAL_SPEC.card,
        description: [
          "Some text. ",
          { link: "a link", href: "https://example.com" },
          " more text.",
        ],
      },
    };
    const state = {
      ...MINIMAL_STATE,
      model: "questionnaire",
      questionnaireSpec: spec,
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    const desc = result.questionnaireSpec.card.description;
    expect(Array.isArray(desc)).toBe(true);
    expect(desc[0]).toBe("Some text. ");
    expect(desc[1]).toEqual({ link: "a link", href: "https://example.com" });
    expect(desc[2]).toBe(" more text.");
  });

  // A description link is rendered into an anchor, so its href is a live
  // navigation target and an imported file is not a trusted source.
  describe("card.description link hrefs", () => {
    const withHref = (href) => ({
      ...MINIMAL_STATE,
      questionnaireSpec: {
        ...MINIMAL_SPEC,
        card: {
          ...MINIMAL_SPEC.card,
          description: [{ link: "click me", href }],
        },
      },
    });

    it.each([
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      "  javascript:alert(1)",
      "data:text/html;base64,PHNjcmlwdD4=",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
    ])("rejects %s", async (href) => {
      await expect(
        importStateFromFile(makeFile(wrapInMarkdown(withHref(href)))),
      ).rejects.toThrow(/must be an http\(s\) URL/);
    });

    it.each(["http://example.com", "https://example.com/a?b=c", ""])(
      "accepts %s",
      async (href) => {
        const result = await importStateFromFile(
          makeFile(wrapInMarkdown(withHref(href))),
        );
        expect(result.questionnaireSpec.card.description[0].href).toBe(href);
      },
    );
  });

  it("accepts empty participantArguments and furtherArguments", async () => {
    const spec = {
      ...MINIMAL_SPEC,
      participantArguments: [],
      furtherArguments: [],
    };
    const state = {
      ...MINIMAL_STATE,
      model: "questionnaire",
      questionnaireSpec: spec,
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.questionnaireSpec.participantArguments).toEqual([]);
    expect(result.questionnaireSpec.furtherArguments).toEqual([]);
  });

  it("accepts questionnaireSpec without model field (independent fields)", async () => {
    const state = { ...MINIMAL_STATE, questionnaireSpec: MINIMAL_SPEC };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.questionnaireSpec.id).toBe("example");
    expect(result).not.toHaveProperty("model");
  });

  it("does not pass through unknown fields in questionnaireSpec", async () => {
    const spec = { ...MINIMAL_SPEC, injected: "evil" };
    const state = { ...MINIMAL_STATE, questionnaireSpec: spec };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.questionnaireSpec).not.toHaveProperty("injected");
  });
});

describe("importStateFromFile — questionnaire: spec validation errors", () => {
  it("rejects questionnaireSpec that is not an object", async () => {
    const state = {
      ...MINIMAL_STATE,
      questionnaireSpec: "invalid",
    };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow("questionnaireSpec must be a JSON object");
  });

  it("rejects questionnaireSpec that is an array", async () => {
    const state = { ...MINIMAL_STATE, questionnaireSpec: [] };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow("questionnaireSpec must be a JSON object");
  });

  it("rejects a non-number judgment index", async () => {
    const spec = {
      ...MINIMAL_SPEC,
      suggestions: [
        {
          question: "Q1. A question?",
          judgments: [
            {
              index: "not-a-number",
              id: "J1",
              confidence: "high",
              answer: "Yes",
              text: "Yes.",
            },
          ],
        },
      ],
    };
    const state = { ...MINIMAL_STATE, questionnaireSpec: spec };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow();
  });

  it("rejects an invalid item type in card.description array", async () => {
    const spec = {
      ...MINIMAL_SPEC,
      card: { ...MINIMAL_SPEC.card, description: [42] },
    };
    const state = { ...MINIMAL_STATE, questionnaireSpec: spec };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow("must be a string or link object");
  });

  it("rejects a non-number in a participantArguments inner array", async () => {
    const spec = {
      ...MINIMAL_SPEC,
      participantArguments: [[1, "two"]],
    };
    const state = { ...MINIMAL_STATE, questionnaireSpec: spec };
    await expect(
      importStateFromFile(makeFile(wrapInMarkdown(state))),
    ).rejects.toThrow();
  });
});

describe("importStateFromFile — questionnaire: elements with possible status", () => {
  it("round-trips a full questionnaire state with possible elements", async () => {
    const state = {
      ...MINIMAL_STATE,
      model: "questionnaire",
      questionnaireSpec: MINIMAL_SPEC,
      elements: [
        {
          ...BASE_EL,
          status: "possible",
          origin: "example",
          text: "Yes answer.",
          questionnaireIndex: 1,
        },
        {
          ...BASE_EL,
          id: "J2",
          status: "possible",
          origin: "example",
          text: "No answer.",
          questionnaireIndex: 2,
        },
      ],
    };
    const result = await importStateFromFile(makeFile(wrapInMarkdown(state)));
    expect(result.model).toBe("questionnaire");
    expect(result.elements).toHaveLength(2);
    expect(result.elements[0].status).toBe("possible");
    expect(result.elements[0].questionnaireIndex).toBe(1);
    expect(result.elements[1].questionnaireIndex).toBe(2);
  });
});

// ─── History events ───────────────────────────────────────────────────────────
//
// `history` is the whitelist boundary for the round-by-round record, so an
// imported file must not be able to smuggle in unknown event types, non-numeric
// rounds, or a list whose order the folding readers would misinterpret.

const withHistory = (history) => ({
  ...MINIMAL_STATE,
  elements: [{ ...BASE_EL, history }],
});

async function importElement(history) {
  const result = await importStateFromFile(
    makeFile(wrapInMarkdown(withHistory(history))),
  );
  return result.elements[0];
}

describe("importStateFromFile — element: history", () => {
  it("preserves a full event list", async () => {
    const history = [
      { round: 2, type: "revised", previousText: "Older wording" },
      { round: 4, type: "withdrawn", reason: "Too broad" },
      { round: 7, type: "reinstated" },
      { round: 9, type: "rejected" },
    ];
    expect(await importElement(history)).toMatchObject({ history });
  });

  it("does not set history when absent", async () => {
    const result = await importStateFromFile(
      makeFile(wrapInMarkdown({ ...MINIMAL_STATE, elements: [BASE_EL] })),
    );
    expect(result.elements[0]).not.toHaveProperty("history");
  });

  it("accepts an empty list", async () => {
    expect((await importElement([])).history).toEqual([]);
  });

  it("drops fields that are not whitelisted", async () => {
    const el = await importElement([
      { round: 2, type: "withdrawn", reason: "r", evil: "payload" },
    ]);
    expect(el.history[0]).toEqual({ round: 2, type: "withdrawn", reason: "r" });
  });

  it("rejects an unknown event type", async () => {
    await expect(importElement([{ round: 1, type: "exploded" }])).rejects.toThrow(
      /is not valid/,
    );
  });

  it("rejects a non-numeric round", async () => {
    await expect(
      importElement([{ round: "soon", type: "withdrawn" }]),
    ).rejects.toThrow(/must be a finite number/);
  });

  it("rejects events out of chronological order", async () => {
    await expect(
      importElement([
        { round: 6, type: "withdrawn" },
        { round: 2, type: "reinstated" },
      ]),
    ).rejects.toThrow(/chronological order/);
  });

  it("allows two events in the same round", async () => {
    // Revising a withdrawn element records reinstated + revised together.
    const history = [
      { round: 3, type: "reinstated" },
      { round: 3, type: "revised", previousText: "x" },
    ];
    expect((await importElement(history)).history).toEqual(history);
  });

  it("rejects a non-array history", async () => {
    await expect(importElement({ round: 1 })).rejects.toThrow(/must be an array/);
  });

  it("rejects a non-object event", async () => {
    await expect(importElement(["withdrawn"])).rejects.toThrow(
      /must be a string|must be an object/,
    );
  });

  it("bounds the previousText payload", async () => {
    await expect(
      importElement([
        { round: 1, type: "revised", previousText: "x".repeat(10_001) },
      ]),
    ).rejects.toThrow(/exceeds/);
  });

  it("preserves history on relations too", async () => {
    const history = [{ round: 3, type: "withdrawn" }];
    const result = await importStateFromFile(
      makeFile(
        wrapInMarkdown({
          ...WITH_ENDS,
          relations: [{ ...BASE_REL, history }],
        }),
      ),
    );
    expect(result.relations[0].history).toEqual(history);
  });
});

// ─── The backend boundary ─────────────────────────────────────────────────────

// storage.py promises that any session it saves can be re-imported here. That
// promise spans two languages and two validators, and it was broken in both
// directions: the backend model had no `history` field, so the round-by-round
// record was dropped on save, and it serialised unset optional fields as
// explicit `null`, which this validator rejects outright.
//
// The fixture is real backend output. backend/tests/test_storage.py asserts that
// `_render_markdown` still reproduces it byte for byte, so if the backend's
// serialisation moves, that test fails and points here.
describe("importing a session file written by the backend", () => {
  const fixture = readFileSync(
    new URL("./__fixtures__/backend-session.md", import.meta.url),
    "utf8",
  );

  it("imports without error", async () => {
    const state = await importStateFromFile(makeFile(fixture, "session.md"));
    expect(state.topic).toBe("Autonomy and paternalism");
    expect(state.round).toBe(4);
  });

  it("keeps every event of a withdraw/reinstate/withdraw history", async () => {
    const state = await importStateFromFile(makeFile(fixture, "session.md"));
    expect(state.elements.find((e) => e.id === "J1").history).toEqual([
      { round: 2, type: "withdrawn", reason: "Too broad." },
      { round: 3, type: "reinstated" },
      { round: 4, type: "withdrawn", reason: "Still too broad." },
    ]);
  });

  it("keeps history on relations", async () => {
    const state = await importStateFromFile(makeFile(fixture, "session.md"));
    expect(state.relations[0].history).toEqual([
      { round: 2, type: "withdrawn" },
      { round: 3, type: "reinstated" },
    ]);
  });

  it("keeps a revision's previousText", async () => {
    const state = await importStateFromFile(makeFile(fixture, "session.md"));
    const p1 = state.elements.find((e) => e.id === "P1");
    expect(p1.previousText).toBe("Respect refusal of treatment.");
    expect(p1.revisedRound).toBe(3);
  });

  it("treats an optional field emitted as null as absent, not as a bad string", async () => {
    // Belt and braces for the same seam from the reader's side: even if a writer
    // does emit nulls, they must read as "not set" rather than fail the import.
    const withNulls = wrapInMarkdown({
      ...MINIMAL_STATE,
      elements: [
        {
          id: "J1",
          type: "judgment",
          status: "active",
          confidence: 0.67,
          text: "x",
          addedRound: 1,
          previousText: null,
          revisedRound: null,
          reason: null,
          history: null,
          questionnaireIndex: null,
        },
      ],
    });
    const state = await importStateFromFile(makeFile(withNulls));
    expect(state.elements[0]).not.toHaveProperty("previousText");
    expect(state.elements[0]).not.toHaveProperty("history");
  });

  it("keeps the process review the backend wrote", async () => {
    const state = await importStateFromFile(makeFile(fixture, "session.md"));
    expect(state.reviews).toHaveLength(1);
    expect(state.reviews[0]).toMatchObject({
      round: 3,
      model: "gpt-4o",
      origin: "gpt-4o & user",
    });
    expect(state.reviews[0].headline).toMatch(/single principle/);
    expect(state.reviews[0].method).toBeTruthy();
  });
});

// ─── Process reviews ──────────────────────────────────────────────────────────

describe("importStateFromFile — reviews", () => {
  const aReview = (overrides = {}) => ({
    id: "rev-1",
    round: 3,
    headline: "A headline.",
    arc: "How it moved.",
    surprises: "What turned.",
    missed: "What was left.",
    method: "How it was done.",
    model: "gpt-4o",
    origin: "gpt-4o",
    ...overrides,
  });

  const importWith = (reviews) =>
    importStateFromFile(
      makeFile(wrapInMarkdown({ ...MINIMAL_STATE, reviews })),
    );

  it("has no reviews key when the file predates the feature", async () => {
    const state = await importStateFromFile(makeFile(wrapInMarkdown(MINIMAL_STATE)));
    expect(state).not.toHaveProperty("reviews");
  });

  it("round-trips a review", async () => {
    const state = await importWith([aReview()]);
    expect(state.reviews).toEqual([aReview()]);
  });

  it("keeps several reviews in the order they were written", async () => {
    // Oldest first, because each review's back-references point at the ones
    // before it — reordering here would scramble the thread.
    const state = await importWith([
      aReview({ id: "rev-1", round: 2 }),
      aReview({ id: "rev-2", round: 5 }),
      aReview({ id: "rev-3", round: 5 }),
    ]);
    expect(state.reviews.map((r) => r.id)).toEqual(["rev-1", "rev-2", "rev-3"]);
  });

  it("defaults every prose part that is missing", async () => {
    const state = await importWith([{ id: "rev-1", round: 2 }]);
    expect(state.reviews[0]).toEqual({
      id: "rev-1",
      round: 2,
      headline: "",
      arc: "",
      surprises: "",
      missed: "",
      method: "",
      model: "",
      origin: "",
    });
  });

  it("rejects an oversized section", async () => {
    await expect(importWith([aReview({ arc: "x".repeat(5_001) })])).rejects.toThrow(
      /reviews\[0\]\.arc/,
    );
  });

  it("rejects a review that is not an object", async () => {
    await expect(importWith(["not an object"])).rejects.toThrow(
      /reviews\[0\] must be an object/,
    );
  });

  it("rejects a review with no id to discard it by", async () => {
    await expect(importWith([aReview({ id: undefined })])).rejects.toThrow(
      /reviews\[0\]\.id/,
    );
  });

  it("rejects more reviews than the cap allows", async () => {
    await expect(
      importWith(Array.from({ length: 101 }, (_, i) => aReview({ id: `r${i}` }))),
    ).rejects.toThrow(/"reviews" exceeds 100 items/);
  });
});

// ─── Merged processes ─────────────────────────────────────────────────────────

describe("importStateFromFile — processes", () => {
  const els = ["J1", "J2"].map((id) => ({
    id,
    type: "judgment",
    status: "active",
    confidence: 1,
    text: id,
    addedRound: 1,
  }));
  const importWith = (processes) =>
    importStateFromFile(
      makeFile(wrapInMarkdown({ ...MINIMAL_STATE, elements: els, processes })),
    );

  it("has no processes key on a process never merged", async () => {
    const state = await importStateFromFile(makeFile(wrapInMarkdown(MINIMAL_STATE)));
    expect(state).not.toHaveProperty("processes");
  });

  it("round-trips the processes, dropping members that are not elements", async () => {
    const state = await importWith([
      { id: "A", label: "Lying", members: ["J1", "GONE"] },
      { id: "B", label: "Promises", members: ["J1", "J2"] },
    ]);
    expect(state.processes).toEqual([
      { id: "A", label: "Lying", members: ["J1"] },
      { id: "B", label: "Promises", members: ["J1", "J2"] },
    ]);
  });

  it("refuses a process that is not an object", async () => {
    await expect(importWith(["A"])).rejects.toThrow(/processes\[0\]/);
  });
});

// ─── Pins ─────────────────────────────────────────────────────────────────────

describe("importStateFromFile — pins", () => {
  const els = ["J1", "J2"].map((id) => ({
    id,
    type: "judgment",
    status: "active",
    confidence: 1,
    text: id,
    addedRound: 1,
  }));
  const importWith = (pins) =>
    importStateFromFile(
      makeFile(wrapInMarkdown({ ...MINIMAL_STATE, elements: els, pins })),
    );

  it("has no pins key on a state nothing was dragged in", async () => {
    const state = await importStateFromFile(makeFile(wrapInMarkdown(MINIMAL_STATE)));
    expect(state).not.toHaveProperty("pins");
  });

  it("round-trips the pins, negative offsets included", async () => {
    const state = await importWith({ J1: { x: -12.5, y: 40 } });
    expect(state.pins).toEqual({ J1: { x: -12.5, y: 40 } });
  });

  it("drops a pin for an element the file does not hold", async () => {
    const state = await importWith({ J1: { x: 1, y: 2 }, GONE: { x: 3, y: 4 } });
    expect(state.pins).toEqual({ J1: { x: 1, y: 2 } });
  });

  it("keeps only the coordinates, whatever else a pin carries", async () => {
    const state = await importWith({ J1: { x: 1, y: 2, extra: "no" } });
    expect(state.pins.J1).toEqual({ x: 1, y: 2 });
  });

  it("refuses pins that are not an object", async () => {
    await expect(importWith([1, 2])).rejects.toThrow(/pins/);
  });

  it("refuses a coordinate that is not a finite number", async () => {
    await expect(importWith({ J1: { x: "1", y: 2 } })).rejects.toThrow(
      /pins\.J1\.x/,
    );
  });
});

// ─── Groups ───────────────────────────────────────────────────────────────────

describe("importStateFromFile — groups", () => {
  const els = (...ids) =>
    ids.map((id) => ({
      id,
      type: "judgment",
      status: "active",
      confidence: 1,
      text: id,
      addedRound: 1,
    }));

  const importWith = (groups, ids = ["J1", "J2", "J3"]) =>
    importStateFromFile(
      makeFile(
        wrapInMarkdown({ ...MINIMAL_STATE, elements: els(...ids), groups }),
      ),
    );

  it("has no groups key when the file predates the feature", async () => {
    const state = await importStateFromFile(makeFile(wrapInMarkdown(MINIMAL_STATE)));
    expect(state).not.toHaveProperty("groups");
  });

  it("round-trips a group", async () => {
    const state = await importWith([
      { id: "G1", label: "Duties", members: ["J1", "J2"], collapsed: true },
    ]);
    expect(state.groups).toEqual([
      { id: "G1", label: "Duties", members: ["J1", "J2"], collapsed: true },
    ]);
  });

  it("defaults a group's name and collapsed flag", async () => {
    const state = await importWith([{ id: "G1", members: ["J1", "J2"] }]);
    expect(state.groups[0]).toMatchObject({ label: "G1", collapsed: false });
  });

  it("drops members that are not elements of this state", async () => {
    // A stale id is not a reason to refuse a perfectly good RE process.
    const state = await importWith([
      { id: "G1", label: "G1", members: ["J1", "J2", "GONE"] },
    ]);
    expect(state.groups[0].members).toEqual(["J1", "J2"]);
  });

  it("drops a group that is left with fewer than two members", async () => {
    const state = await importWith([
      { id: "G1", label: "G1", members: ["J1", "GONE"] },
    ]);
    expect(state.groups).toEqual([]);
  });

  it("leaves an element in at most one group", async () => {
    // The projection draws one node per collapsed group, so an element claimed
    // twice would be drawn twice. First claim wins.
    const state = await importWith(
      [
        { id: "G1", label: "G1", members: ["J1", "J2"] },
        { id: "G2", label: "G2", members: ["J2", "J3", "J4"] },
      ],
      ["J1", "J2", "J3", "J4"],
    );
    expect(state.groups.map((g) => g.members)).toEqual([
      ["J1", "J2"],
      ["J3", "J4"],
    ]);
  });

  it("drops a group the de-duplication empties out", async () => {
    const state = await importWith([
      { id: "G1", label: "G1", members: ["J1", "J2"] },
      { id: "G2", label: "G2", members: ["J2", "J3"] },
    ]);
    expect(state.groups.map((g) => g.id)).toEqual(["G1"]);
  });

  it("rejects a malformed group rather than guessing", async () => {
    await expect(importWith([{ id: 7, members: [] }])).rejects.toThrow(
      /groups\[0\]\.id/,
    );
    await expect(
      importWith([{ id: "G1", members: ["J1", "J2"], collapsed: "yes" }]),
    ).rejects.toThrow(/groups\[0\]\.collapsed/);
  });
});

describe("importStateFromFile — element sources", () => {
  const aBook = (overrides = {}) => ({
    type: "book",
    authors: ["Parfit, D."],
    year: "1984",
    title: "Reasons and persons",
    container: "",
    editors: [],
    publisher: "Oxford University Press",
    volume: "",
    issue: "",
    pages: "",
    doi: "10.1093/019824908x.001.0001",
    ...overrides,
  });

  const importWith = (sources) =>
    importStateFromFile(
      makeFile(
        wrapInMarkdown({
          ...MINIMAL_STATE,
          elements: [
            {
              id: "T1",
              type: "theory",
              status: "active",
              confidence: 0.67,
              origin: "gpt-4o",
              text: "A background theory",
              addedRound: 1,
              sources,
            },
          ],
        }),
      ),
    );

  it("has no sources key on an element written before the feature", async () => {
    const state = await importWith(undefined);
    expect(state.elements[0]).not.toHaveProperty("sources");
  });

  it("round-trips a reference, its DOI included", async () => {
    // The DOI is the one field the model never supplies — it comes from
    // Crossref — so it is the one most easily lost on the way through.
    const state = await importWith([aBook()]);
    expect(state.elements[0].sources).toEqual([aBook()]);
  });

  it("keeps several references in order", async () => {
    const state = await importWith([aBook(), aBook({ title: "On what matters" })]);
    expect(state.elements[0].sources.map((s) => s.title)).toEqual([
      "Reasons and persons",
      "On what matters",
    ]);
  });

  it("defaults the fields a type does not use", async () => {
    const state = await importWith([
      { type: "book", authors: ["Parfit, D."], title: "Reasons and persons" },
    ]);
    expect(state.elements[0].sources[0]).toMatchObject({
      year: "",
      container: "",
      editors: [],
      doi: "",
    });
  });

  it("rejects a reference type the formatter cannot render", async () => {
    await expect(importWith([aBook({ type: "webpage" })])).rejects.toThrow(
      /sources\[0\]\.type/,
    );
  });

  it("rejects an oversized field rather than truncating it", async () => {
    await expect(importWith([aBook({ title: "x".repeat(401) })])).rejects.toThrow(
      /sources\[0\]\.title/,
    );
  });

  it("rejects more references than the backend model would accept", async () => {
    // A state the backend refuses must not be accepted here, or a session saves
    // and then fails to load.
    await expect(importWith(Array.from({ length: 21 }, () => aBook()))).rejects.toThrow(
      /sources/,
    );
  });

  it("rejects a malformed author list", async () => {
    await expect(importWith([aBook({ authors: [7] })])).rejects.toThrow(
      /sources\[0\]\.authors\[0\]/,
    );
  });
});

// ─── The graph the fields make (audit L4) ─────────────────────────────────────

describe("validateState — the graph", () => {
  const el = (id, extra = {}) => ({ ...WITH_ENDS.elements[0], id, ...extra });
  const rel = (from, to, type = "supports") => ({
    from,
    to,
    type,
    explanation: "",
    addedRound: 1,
  });

  it("refuses two elements under one id", () => {
    expect(() =>
      validateState({ ...MINIMAL_STATE, elements: [el("J1"), el("J1")] }),
    ).toThrow(/"J1" is used twice/);
  });

  it("drops a relation to an element the file does not hold, and a loop", () => {
    const { relations } = validateState({
      ...WITH_ENDS,
      relations: [
        rel("J1", "P1"),
        rel("J1", "J9"),
        rel("J9", "P1"),
        rel("J1", "J1", "conflicts"),
      ],
    });
    expect(relations).toEqual([rel("J1", "P1")]);
  });

  // `legacyHistory` reads these; dropped here, an older file's reinstated
  // element came back reading as withdrawn.
  it("keeps the older withdrawal fields the history is rebuilt from", () => {
    const [j1, j2] = validateState({
      ...MINIMAL_STATE,
      elements: [
        el("J1", { withdrawnRound: 2, reinstatedRound: 4 }),
        el("J2", { withdrawals: [{ from: 1, to: 2 }, { from: 3 }] }),
      ],
    }).elements;
    expect(isWithdrawnNow(j1)).toBe(false);
    expect(isWithdrawnNow(j2)).toBe(true);
    expect(j2.withdrawals).toEqual([{ from: 1, to: 2 }, { from: 3 }]);
  });
});
