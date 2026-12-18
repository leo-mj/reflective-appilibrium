// @vitest-environment jsdom
//
// An argument is revised on its own card: each premise can be swapped,
// reworded or taken out, and more can be added; the conclusion swapped or
// reworded; Entails or Precludes and the explanation changed — all saved
// together, as one step. These were the Revise argument dialog's, which the
// editor replaced; the keys are the card's own.
import { vi, describe, it, expect, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  within,
} from "@testing-library/react";

import { ArgumentEditor } from "./ArgumentEditor.jsx";

afterEach(cleanup);

const el = (
  id,
  text,
  type = id.startsWith("P") ? "principle" : "judgment",
) => ({
  id,
  type,
  status: "active",
  confidence: 0.7,
  origin: "user",
  text,
  addedRound: 1,
});
const ELEMENTS = [
  el("J7", "Parents owe their own children more."),
  el("P6", "Strength of an obligation is not its existence."),
  el("J10", "Distance does not discount obligations."),
  el("J4", "A floor is owed to everyone."),
];
const link = (from) => ({
  from,
  to: "J10",
  type: "jointly_entails",
  argumentId: "a1",
  explanation: "Together.",
  addedRound: 1,
});
const ARGUMENT = [link("J7"), link("P6")];

function open({
  onSave = vi.fn(),
  onCancel = vi.fn(),
  focus = { line: "premise-0" },
} = {}) {
  render(
    <ArgumentEditor
      argument={ARGUMENT}
      elements={ELEMENTS}
      focus={focus}
      onSave={onSave}
      onCancel={onCancel}
    />,
  );
  return { onSave, onCancel };
}
const save = () => screen.getByRole("button", { name: "Save" });
const premise = (n) => screen.getByRole("textbox", { name: `Premise ${n}` });
const conclusion = () => screen.getByRole("textbox", { name: "Conclusion" });
function pickFor(name, id) {
  fireEvent.click(screen.getByRole("combobox", { name: `${name} source` }));
  const listbox = screen.getByRole("listbox", { name: `${name} source` });
  fireEvent.click(
    within(listbox)
      .getAllByRole("option")
      .find((o) => o.textContent.startsWith(id)),
  );
}
const pick = (n, id) => pickFor(`Premise ${n}`, id);

describe("ArgumentEditor", () => {
  it("opens on the argument's premises, and offers Save only once something changed", () => {
    open();
    expect(screen.getByRole("group", { name: "Revise argument" })).toBeTruthy();
    expect(premise(1).value).toBe("Parents owe their own children more.");
    expect(premise(2).value).toBe(
      "Strength of an obligation is not its existence.",
    );
    expect(conclusion().value).toBe("Distance does not discount obligations.");
    expect(save().disabled).toBe(true);
  });

  it("takes a premise out", () => {
    const { onSave } = open();
    fireEvent.click(screen.getByRole("button", { name: "Remove premise 2" }));
    fireEvent.click(save());
    expect(onSave.mock.calls[0][0].premises).toEqual([
      { id: "J7", text: "Parents owe their own children more." },
    ]);
  });

  it("adds a premise written as a new statement", () => {
    const { onSave } = open();
    fireEvent.click(screen.getByRole("button", { name: "+ premise" }));
    expect(save().disabled).toBe(true); // a blank line is not a premise
    expect(document.body.textContent).toContain("Premise 3 needs a statement.");
    fireEvent.change(premise(3), {
      target: { value: "Future people are people." },
    });
    fireEvent.click(save());
    expect(onSave.mock.calls[0][0].premises[2]).toEqual({
      type: "principle",
      text: "Future people are people.",
    });
  });

  it("swaps a premise for another element on the board", () => {
    const { onSave } = open();
    pick(2, "J4");
    expect(premise(2).value).toBe("A floor is owed to everyone.");
    fireEvent.click(save());
    expect(onSave.mock.calls[0][0].premises[1]).toMatchObject({ id: "J4" });
  });

  it("rewords a premise, and says that revises the element everywhere", () => {
    const { onSave } = open();
    fireEvent.change(premise(1), {
      target: { value: "Parents owe their children more." },
    });
    expect(document.body.textContent).toContain(
      "Rewording revises J7 everywhere it appears.",
    );
    fireEvent.click(save());
    expect(onSave.mock.calls[0][0].premises[0]).toEqual({
      id: "J7",
      text: "Parents owe their children more.",
    });
  });

  it("refuses the conclusion as a premise, and a premise twice", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "+ premise" }));
    pick(3, "J7");
    expect(document.body.textContent).toContain("J7 is a premise twice.");
    expect(save().disabled).toBe(true);
  });

  it("turns an argument from entailing to precluding", () => {
    const { onSave } = open();
    fireEvent.change(screen.getByLabelText("Relation to conclusion"), {
      target: { value: "precludes" },
    });
    fireEvent.click(save());
    expect(onSave.mock.calls[0][0].negated).toBe(true);
  });

  it("swaps the conclusion, but never takes it out", () => {
    const { onSave } = open();
    expect(
      screen.queryByRole("button", { name: /Remove conclusion/ }),
    ).toBeNull();
    pickFor("Conclusion", "J4");
    fireEvent.click(save());
    expect(onSave.mock.calls[0][0].conclusion).toMatchObject({
      id: "J4",
      text: "A floor is owed to everyone.",
    });
  });

  it("rewords the conclusion, with the same note a premise gets", () => {
    const { onSave } = open();
    fireEvent.change(conclusion(), {
      target: { value: "Distance never discounts an obligation." },
    });
    expect(document.body.textContent).toContain(
      "Rewording revises J10 everywhere it appears.",
    );
    fireEvent.click(save());
    expect(onSave.mock.calls[0][0].conclusion).toEqual({
      id: "J10",
      text: "Distance never discounts an obligation.",
    });
  });

  it("refuses a premise as the conclusion", () => {
    open();
    pickFor("Conclusion", "J7");
    expect(document.body.textContent).toContain(
      "J7 is the conclusion, so it cannot also be a premise.",
    );
    expect(save().disabled).toBe(true);
  });

  it("saves every change together, the explanation with the rest", () => {
    const { onSave } = open();
    fireEvent.change(premise(1), {
      target: { value: "Parents owe their children more." },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Explanation" }), {
      target: { value: "Taken together." },
    });
    fireEvent.click(save());
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toMatchObject({
      premises: [
        { id: "J7", text: "Parents owe their children more." },
        { id: "P6" },
      ],
      explanation: "Taken together.",
    });
  });
});

describe("ArgumentEditor keys", () => {
  it("starts in the line it was opened at, the caret where the click landed", () => {
    open({ focus: { line: "conclusion", caret: 8 } });
    expect(document.activeElement).toBe(conclusion());
    expect(conclusion().selectionStart).toBe(8);
  });

  it("starts at the end of the line where no caret is given", () => {
    open({ focus: { line: "explanation" } });
    const field = screen.getByRole("textbox", { name: "Explanation" });
    expect(document.activeElement).toBe(field);
    expect(field.selectionStart).toBe("Together.".length);
  });

  it("saves on Enter in a field, and leaves Shift+Enter to the line", () => {
    const { onSave } = open();
    fireEvent.change(premise(1), { target: { value: "Reworded." } });
    fireEvent.keyDown(premise(1), { key: "Enter", shiftKey: true });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.keyDown(premise(1), { key: "Enter" });
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("saves on Ctrl+Enter from outside a field", () => {
    const { onSave } = open();
    const relation = screen.getByLabelText("Relation to conclusion");
    fireEvent.change(relation, { target: { value: "precludes" } });
    fireEvent.keyDown(relation, { key: "Enter" });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.keyDown(relation, { key: "Enter", ctrlKey: true });
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("closes on Enter when nothing changed, and saves nothing", () => {
    const { onSave, onCancel } = open();
    fireEvent.keyDown(premise(1), { key: "Enter" });
    expect(onSave).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("does not save on Enter while something stops it, and says what", () => {
    const { onSave, onCancel } = open();
    fireEvent.change(premise(1), { target: { value: "  " } });
    fireEvent.keyDown(premise(1), { key: "Enter" });
    expect(onSave).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe(
      "Premise 1 needs a statement.",
    );
  });

  it("drops every change on Escape, and keeps the key from the card", () => {
    const onOuterKey = vi.fn();
    const onSave = vi.fn();
    const onCancel = vi.fn();
    render(
      <div onKeyDown={onOuterKey}>
        <ArgumentEditor
          argument={ARGUMENT}
          elements={ELEMENTS}
          focus={{ line: "premise-0" }}
          onSave={onSave}
          onCancel={onCancel}
        />
      </div>,
    );
    fireEvent.change(premise(1), { target: { value: "Reworded." } });
    fireEvent.keyDown(premise(1), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    expect(onOuterKey).not.toHaveBeenCalled();
  });

  it("moves the focus on to what took a removed premise's place", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Remove premise 1" }));
    expect(document.activeElement).toBe(premise(1));
    expect(premise(1).value).toBe(
      "Strength of an obligation is not its existence.",
    );
  });

  it("puts the focus in a premise just added", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "+ premise" }));
    expect(document.activeElement).toBe(premise(3));
  });
});

// Nothing in the editor is a step until it is saved, so Ctrl/⌘+Z there is
// the editor's own: the process's undo would take a step away under it.
describe("ArgumentEditor undo", () => {
  const undo = (target, extra = {}) =>
    fireEvent.keyDown(target, { key: "z", ctrlKey: true, ...extra });

  it("puts back a premise taken out, and goes to it", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Remove premise 2" }));
    expect(screen.queryByRole("textbox", { name: "Premise 2" })).toBeNull();
    undo(document.activeElement);
    expect(premise(2).value).toBe(
      "Strength of an obligation is not its existence.",
    );
    expect(document.activeElement).toBe(premise(2));
    // And redoes it, by either key.
    undo(document.activeElement, { shiftKey: true });
    expect(screen.queryByRole("textbox", { name: "Premise 2" })).toBeNull();
    undo(document.activeElement);
    fireEvent.keyDown(document.activeElement, { key: "y", ctrlKey: true });
    expect(screen.queryByRole("textbox", { name: "Premise 2" })).toBeNull();
  });

  it("takes back a field's typing at once, not a letter at a time", () => {
    open();
    fireEvent.change(premise(1), { target: { value: "P" } });
    fireEvent.change(premise(1), { target: { value: "Pa" } });
    fireEvent.change(conclusion(), { target: { value: "C" } });
    undo(conclusion());
    expect(conclusion().value).toBe("Distance does not discount obligations.");
    expect(premise(1).value).toBe("Pa");
    undo(conclusion());
    expect(premise(1).value).toBe("Parents owe their own children more.");
    expect(document.activeElement).toBe(premise(1));
    expect(save().disabled).toBe(true);
  });

  it("starts a new change on returning to a field", () => {
    open();
    fireEvent.change(premise(1), { target: { value: "One" } });
    fireEvent.change(conclusion(), { target: { value: "Two" } });
    fireEvent.change(premise(1), { target: { value: "Three" } });
    undo(premise(1));
    expect(premise(1).value).toBe("One");
  });

  it("undoes a swap and the inference turned, each as one change", () => {
    open();
    pick(2, "J4");
    fireEvent.change(screen.getByLabelText("Relation to conclusion"), {
      target: { value: "precludes" },
    });
    undo(premise(1));
    expect(screen.getByLabelText("Relation to conclusion").value).toBe(
      "entails",
    );
    expect(premise(2).value).toBe("A floor is owed to everyone.");
    undo(premise(1));
    expect(premise(2).value).toBe(
      "Strength of an obligation is not its existence.",
    );
  });

  it("keeps Ctrl+Z from the process's undo, with or without a change to undo", () => {
    const onOuterKey = vi.fn();
    render(
      <div onKeyDown={onOuterKey}>
        <ArgumentEditor
          argument={ARGUMENT}
          elements={ELEMENTS}
          focus={{ line: "premise-0" }}
          onSave={() => {}}
          onCancel={() => {}}
        />
      </div>,
    );
    undo(premise(1));
    undo(premise(1), { metaKey: true, ctrlKey: false });
    expect(onOuterKey).not.toHaveBeenCalled();
  });
});

// The panel rebuilds under an open editor, and the card it is on may be a
// new one after: the editor drawn there starts from where the last left off.
describe("ArgumentEditor drafts", () => {
  function first() {
    const onDraft = vi.fn();
    const utils = render(
      <ArgumentEditor
        argument={ARGUMENT}
        elements={ELEMENTS}
        focus={{ line: "premise-0" }}
        onSave={() => {}}
        onCancel={() => {}}
        onDraft={onDraft}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove premise 2" }));
    fireEvent.change(conclusion(), { target: { value: "Reworded." } });
    const draft = onDraft.mock.calls.at(-1)[0];
    utils.unmount();
    return draft;
  }
  const again = (draft, onSave = vi.fn()) => {
    render(
      <ArgumentEditor
        argument={ARGUMENT}
        elements={ELEMENTS}
        focus={{ line: "premise-0" }}
        onSave={onSave}
        onCancel={() => {}}
        draft={draft}
      />,
    );
    return onSave;
  };

  it("picks up the changes, and the focus where it was", () => {
    const draft = first();
    const onSave = again(draft);
    expect(screen.queryByRole("textbox", { name: "Premise 2" })).toBeNull();
    expect(conclusion().value).toBe("Reworded.");
    expect(document.activeElement).toBe(conclusion());
    fireEvent.click(save());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      premises: [{ id: "J7" }],
      conclusion: { text: "Reworded." },
    });
  });

  it("picks up what there is to undo", () => {
    again(first());
    fireEvent.keyDown(conclusion(), { key: "z", ctrlKey: true });
    fireEvent.keyDown(conclusion(), { key: "z", ctrlKey: true });
    expect(premise(2).value).toBe(
      "Strength of an obligation is not its existence.",
    );
  });

  it("leaves the focus where the reader has put it since", () => {
    const draft = first();
    const search = document.createElement("input");
    document.body.append(search);
    search.focus();
    again(draft);
    expect(document.activeElement).toBe(search);
    search.remove();
  });
});

// Taking out every premise but one turns "J7 and P6 together entail J10" into
// "J7 alone entails J10": a stronger claim, easily made without meaning to.
describe("ArgumentEditor, an argument cut to one premise", () => {
  const warning = () =>
    [...document.querySelectorAll("[aria-live]")].find((n) =>
      n.textContent.startsWith("One premise left:"),
    );

  it("says what the one premise left now claims, and still saves", () => {
    const { onSave } = open();
    expect(warning()).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Remove premise 2" }));
    expect(warning().textContent).toBe(
      "One premise left: J7 alone would have to entail J10, a stronger claim than J7 and P6 made together.",
    );
    fireEvent.click(save());
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("says preclude for an argument that precludes", () => {
    open();
    fireEvent.change(screen.getByLabelText("Relation to conclusion"), {
      target: { value: "precludes" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Remove premise 1" }));
    expect(warning().textContent).toContain(
      "P6 alone would have to preclude J10",
    );
  });

  it("goes when a second premise comes back", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Remove premise 2" }));
    fireEvent.keyDown(document.activeElement, { key: "z", ctrlKey: true });
    expect(warning()).toBeUndefined();
  });
});
