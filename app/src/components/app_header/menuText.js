/**
 * @fileoverview What every ☰ menu row is called, and the one line each of them
 * gets on hover.
 *
 * Shared by both header layouts so the wide bar and the narrow menu cannot
 * drift apart on what a setting is named — they are two views of one menu.
 *
 * Tooltips are one short sentence. They are read in a small box beside the
 * cursor, not on a help page: the long ones wrapped into a column of single
 * words and were skipped rather than read.
 *
 * @module components/app_header/menuText
 */

/** Row labels. Fixed: a toggle says what it *is*, its switch says whether it is on. */
export const MENU_LABELS = {
  home: "Home",
  llm: "LLM settings",
  privacy: "Privacy",
  relations: "All relations",
  checker: "Argument checker",
  processTags: "Process tags",
  resetLayout: "Reset layout",
  closeRound: "Close round",
  font: "Select Font",
  theme: "Dark mode",
  contrast: "High-contrast",
  navBar: "Section nav bar",
  // Sections, not cards: it opens or folds every section of the text panel.
  // "Expanded cards" it was called, beside a switch that does act on cards.
  sections: "Open sections",
  details: "Card details",
  import: "Import",
  textImport: "Import from text",
  merge: "Merge",
  mergeSample: "Merge (demo)",
  export: "Export",
  settings: "Settings",
  back: "Back",
};

/** One line each, keyed as above. */
export const MENU_TOOLTIPS = {
  home: "Back to the start screen. Unsaved work is lost.",
  llm: "Your provider, model and API key.",
  privacy: "What leaves your browser, and what is kept.",
  relations: "Adds supports, conflicts and undermines.",
  checker: "Detected arguments are tested for validity; failures are marked.",
  processTags: "Letters marking which merged process each element came from.",
  resetLayout:
    "Release every node you have dragged back to the automatic layout.",
  closeRound:
    "Make the changes since the last close one round; the next change starts a new one.",
  font: "Includes a face drawn for dyslexic readers.",
  theme: "Dark or light background.",
  contrast: "Stronger node colours, AAA throughout.",
  navBar: "Section links and search, in the text panel.",
  sections: "Every section of the text panel, open or folded.",
  details:
    "Confidence, origin, step and the rest under each statement; a selected card shows them either way.",
  import: "Read a state back from a file, or an Argdown argument map.",
  textImport:
    "Copy a prompt for an LLM to map a text's arguments, then paste its reply.",
  merge:
    "Add another exported process or Argdown map to this one, as one step.",
  mergeSample:
    "Merge a second sample process into this one, to try the feature.",
  export: "Write the process out to a file, choosing what goes in.",
  settings: "Home, display options, the model, import and export.",
};

/** Headings over the menu's blocks, in the order they appear. */
export const MENU_HEADINGS = {
  content: "Content",
  model: "Model",
  appearance: "Appearance",
  text: "Text panel",
  session: "Session",
};
