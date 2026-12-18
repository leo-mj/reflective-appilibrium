// @vitest-environment jsdom
//
// A relation is revised on its own card: its type, picked between the two
// statements, and its explanation, saved together as one step. These were the
// Revise relation dialog's; the keys and the undo are every card editor's.
import { vi, describe, it, expect, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  within,
} from "@testing-library/react";

import { RelationEditor } from "./RelationEditor.jsx";

afterEach(cleanup);

const el = (id, text) => ({
  id,
  type: id.startsWith("P") ? "principle" : "judgment",
  status: "active",
  confidence: 0.7,
  origin: "user",
  text,
  addedRound: 1,
});
const ELEMENTS = [
  el("J1", "Torturing is wrong."),
  el("P1", "Causing needless suffering is wrong."),
];
const RELATION = {
  from: "J1",
  to: "P1",
  type: "supports",
  explanation: "An instance of it.",
  addedRound: 2,
};

function open({
  onSave = vi.fn(),
  onCancel = vi.fn(),
  focus = { line: "explanation" },
  ...rest
} = {}) {
  render(
    <RelationEditor
      relation={RELATION}
      elements={ELEMENTS}
      focus={focus}
      onSave={onSave}
      onCancel={onCancel}
      {...rest}
    />,
  );
  return { onSave, onCancel };
}
const save = () => screen.getByRole("button", { name: "Save" });
const explanation = () => screen.getByRole("textbox", { name: "Explanation" });
const picker = () => screen.getByRole("combobox", { name: "Relation type" });
function pickType(label) {
  fireEvent.click(picker());
  const listbox = screen.getByRole("listbox", { name: "Relation type" });
  fireEvent.click(
    within(listbox)
      .getAllByRole("option")
      .find((o) => o.textContent.startsWith(label)),
  );
}
const offered = () => {
  fireEvent.click(picker());
  const listbox = screen.getByRole("listbox", { name: "Relation type" });
  // Each row's value, as the picker carries it.
  const values = within(listbox)
    .getAllByRole("option")
    .map((o) => o.getAttribute("data-value"));
  fireEvent.keyDown(picker(), { key: "Escape" });
  return values;
};

describe("RelationEditor", () => {
  it("opens on the relation, its statements in their places, and saves nothing unchanged", () => {
    open();
    expect(
      screen.getByRole("group", { name: "Revise relation" }).textContent,
    ).toContain("Torturing is wrong.");
    expect(document.body.textContent).toContain(
      "Causing needless suffering is wrong.",
    );
    expect(picker().textContent).toContain("Supports");
    expect(explanation().value).toBe("An instance of it.");
    expect(document.activeElement).toBe(explanation());
    expect(save().disabled).toBe(true);
  });

  it("saves the type and the explanation together, once", () => {
    const { onSave } = open();
    pickType("Undermines");
    fireEvent.change(explanation(), { target: { value: "  Weakens it.  " } });
    fireEvent.click(save());
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({
      type: "undermines",
      explanation: "Weakens it.",
    });
  });

  it("says when a new type makes the relation an argument", () => {
    open();
    pickType("Entails");
    expect(screen.getByRole("status").textContent).toBe(
      "Saves as entails, an argument from then on.",
    );
  });

  it("offers only argument steps where the view hides the rest, and the relation's own type", () => {
    open({ argumentsOnly: true });
    expect(offered()).toEqual(["entails", "precludes", "supports"]);
  });

  it("saves on Enter in the explanation, and drops it all on Escape", () => {
    const { onSave, onCancel } = open();
    fireEvent.change(explanation(), { target: { value: "Reworded." } });
    fireEvent.keyDown(explanation(), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.keyDown(explanation(), { key: "Enter" });
    expect(onSave).toHaveBeenCalledWith({
      type: "supports",
      explanation: "Reworded.",
    });
  });

  it("undoes a type picked with Ctrl+Z, and goes back to the picker", () => {
    const { onSave } = open();
    pickType("Conflicts");
    fireEvent.change(explanation(), { target: { value: "Reworded." } });
    fireEvent.keyDown(explanation(), { key: "z", ctrlKey: true });
    expect(explanation().value).toBe("An instance of it.");
    fireEvent.keyDown(explanation(), { key: "z", ctrlKey: true });
    expect(picker().textContent).toContain("Supports");
    expect(document.activeElement).toBe(picker());
    expect(save().disabled).toBe(true);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("opens at the type, where asked", () => {
    open({ focus: { line: "type" } });
    expect(document.activeElement).toBe(picker());
  });
});
