// @vitest-environment jsdom
//
// The bar carries section pills and a search box. On a phone the pills wrap
// onto a second row and leave the search a stub in the corner, so at that width
// the search takes the bar to itself.
import { vi, describe, it, expect, afterEach } from "vitest";
import { render, fireEvent, cleanup, act } from "@testing-library/react";

import { NavBar } from "./TextTabNavBar.jsx";

afterEach(cleanup);

const ITEMS = [
  { key: "judgments", label: "J", name: "judgments", count: 14 },
  { key: "principles", label: "P", name: "principles", count: 6 },
  { key: "clusters", label: "Clusters", count: 4 },
];

const renderBar = (props = {}) =>
  render(
    <NavBar
      navItems={ITEMS}
      activeSection="judgments"
      isCollapsed={() => false}
      search=""
      onSearch={() => {}}
      onNavigate={() => {}}
      {...props}
    />,
  );

const pills = (container) => [...container.querySelectorAll("button")];
const searchBox = (container) =>
  container.querySelector('input[type="search"]');

describe("when wide", () => {
  it("offers a pill per section", () => {
    const { container } = renderBar({ isWide: true });
    expect(pills(container).map((b) => b.textContent)).toEqual([
      "J (14)",
      "P (6)",
      "Clusters (4)",
    ]);
  });

  it("lets the search fill what the pills leave of their row", () => {
    const { container } = renderBar({ isWide: true });
    const box = searchBox(container);
    expect(box.style.flex).toBe("1 1 90px");
    expect(box.style.width).toBe("");
  });
});

describe("when narrow", () => {
  it("drops the pills", () => {
    const { container } = renderBar({ isWide: false });
    expect(pills(container)).toHaveLength(0);
  });

  it("gives the search the row", () => {
    const { container } = renderBar({ isWide: false });
    const box = searchBox(container);
    expect(box.style.flex).toBe("1 1 0px");
    expect(box.style.width).toBe("");
    // marginLeft: auto would push it off the width it was just given.
    expect(box.style.marginLeft).toBe("");
  });

  it("still searches", () => {
    const onSearch = vi.fn();
    const { container } = renderBar({ isWide: false, onSearch });
    fireEvent.change(searchBox(container), { target: { value: "torture" } });
    expect(onSearch).toHaveBeenCalledWith("torture");
  });
});

describe("pill tooltips", () => {
  // A pill reading "J" says nothing on its own; the tooltip is what tells you
  // where it goes before you click it.
  it("spells out the section a letter stands for", async () => {
    vi.useFakeTimers();
    const { container } = renderBar({ isWide: true });
    fireEvent.mouseEnter(pills(container)[0]);
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(document.body.textContent).toContain("Jump to Judgments");
    vi.useRealTimers();
  });

  it("falls back to the label when no long name is given", async () => {
    vi.useFakeTimers();
    const { container } = renderBar({ isWide: true });
    fireEvent.mouseEnter(pills(container)[2]);
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(document.body.textContent).toContain("Jump to Clusters");
    vi.useRealTimers();
  });
});

// Ctrl/⌘+F brings the reader here (REState); these are the ways back out.
describe("leaving the search by keyboard", () => {
  it.each(["ArrowDown", "Enter"])("%s goes to the first card", (key) => {
    const onLeave = vi.fn(() => true);
    const { container } = renderBar({ onLeave, search: "tort" });
    const ev = new KeyboardEvent("keydown", {
      key,
      bubbles: true,
      cancelable: true,
    });
    searchBox(container).dispatchEvent(ev);
    expect(onLeave).toHaveBeenCalledWith("first");
    expect(ev.defaultPrevented).toBe(true);
  });

  it("leaves the key alone when there is no card to go to", () => {
    const onLeave = vi.fn(() => false);
    const { container } = renderBar({ onLeave });
    const ev = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    });
    searchBox(container).dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
  });

  it("Escape clears the search first, and goes back to the cards after", () => {
    const onLeave = vi.fn(() => true);
    const onSearch = vi.fn();
    const { container, rerender } = renderBar({
      onLeave,
      onSearch,
      search: "tort",
    });
    fireEvent.keyDown(searchBox(container), { key: "Escape" });
    expect(onSearch).toHaveBeenCalledWith("");
    expect(onLeave).not.toHaveBeenCalled();
    rerender(
      <NavBar
        navItems={ITEMS}
        activeSection="judgments"
        isCollapsed={() => false}
        search=""
        onSearch={onSearch}
        onNavigate={() => {}}
        onLeave={onLeave}
      />,
    );
    fireEvent.keyDown(searchBox(container), { key: "Escape" });
    expect(onLeave).toHaveBeenCalledWith("back");
  });

  it("does nothing mid-composition", () => {
    const onLeave = vi.fn(() => true);
    const { container } = renderBar({ onLeave });
    fireEvent.keyDown(searchBox(container), {
      key: "Enter",
      isComposing: true,
    });
    expect(onLeave).not.toHaveBeenCalled();
  });
});

// Ways around the list and nothing else: the cards' details fold is a setting
// of how they are drawn, and lives in ☰ → Text panel (AppHeader.test.jsx).
it.each([true, false])(
  "holds only section links and the search (wide: %s)",
  (isWide) => {
    const { container } = renderBar({ isWide });
    const buttons = [...container.querySelectorAll("button")];
    expect(
      buttons.every((b) => b.getAttribute("aria-label")?.startsWith("Jump to")),
    ).toBe(true);
  },
);

it("renders nothing when there are no sections", () => {
  const { container } = renderBar({ navItems: [] });
  expect(container.textContent).toBe("");
});
