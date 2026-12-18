/**
 * @fileoverview Parses and validates an RE state from an exported markdown file.
 *
 * Security measures:
 * - File size capped at 500 KB before reading.
 * - The `re-state` block is located with plain string search (no regex backtracking).
 * - `JSON.parse` is used for deserialization (no eval).
 * - Every field is whitelisted and type-checked; the parsed object is never spread
 *   directly into state, preventing prototype pollution.
 * - String and array lengths are bounded to prevent memory exhaustion.
 *
 * @module utils/importMarkdown
 */

/** @import { REState } from '../types.js' */

// ─── Constants ────────────────────────────────────────────────────────────────

const MAX_FILE_SIZE = 500_000; // 500 KB
const ELEMENT_TYPES = new Set(["judgment", "principle", "theory"]);
const STATUSES = new Set(["active", "revised", "withdrawn", "rejected", "possible"]);
const HISTORY_EVENT_TYPES = new Set([
  "withdrawn",
  "reinstated",
  "revised",
  "rejected",
]);
const LEGACY_CONFIDENCE = { high: 1.0, moderate: 0.67, low: 0.33 };
const RELATION_TYPES = new Set([
  "supports",
  "conflicts",
  "undermines",
  "entails",
  "precludes",
  "jointly_entails",
  "jointly_precludes",
]);
/** Retired relation types still accepted from older files, and read as another. */
const LEGACY_RELATION_TYPES = new Set(["depends"]);

// ─── Field validators ─────────────────────────────────────────────────────────

function str(v, field, max = 10_000) {
  if (typeof v !== "string")
    throw new Error(`"${field}" must be a string, got ${typeof v}`);
  if (v.length > max) throw new Error(`"${field}" exceeds ${max} characters`);
  return v;
}

function num(v, field) {
  if (typeof v !== "number" || !Number.isFinite(v))
    throw new Error(`"${field}" must be a finite number, got ${typeof v}`);
  return v;
}

function arr(v, field, max = 1_000) {
  if (!Array.isArray(v))
    throw new Error(`"${field}" must be an array, got ${typeof v}`);
  if (v.length > max) throw new Error(`"${field}" exceeds ${max} items`);
  return v;
}

function bool(v, field) {
  if (typeof v !== "boolean")
    throw new Error(`"${field}" must be a boolean, got ${typeof v}`);
  return v;
}

/**
 * Validates a link target from an imported file.
 *
 * A questionnaire card's description is rendered into an anchor, so an
 * unrestricted string here is the shape a `javascript:` or `data:` URL takes.
 * Only ordinary web links get through.
 */
function href(v, field) {
  const s = str(v, field, 500);
  if (s && !/^https?:\/\//i.test(s))
    throw new Error(`"${field}" must be an http(s) URL`);
  return s;
}

/** Validates a per-item `history` list of round-stamped events. */
function history(v, field) {
  let prevRound = -Infinity;
  return arr(v, field, 1_000).map((ev, i) => {
    if (!ev || typeof ev !== "object" || Array.isArray(ev))
      throw new Error(`"${field}[${i}]" must be an object`);
    const type = str(ev.type, `${field}[${i}].type`, 20);
    if (!HISTORY_EVENT_TYPES.has(type))
      throw new Error(`"${field}[${i}].type" "${type}" is not valid`);
    const round = num(ev.round, `${field}[${i}].round`);
    // Every reader folds the list front to back, so order is load-bearing.
    if (round < prevRound)
      throw new Error(`"${field}[${i}].round" is out of chronological order`);
    prevRound = round;

    const result = { round, type };
    if (ev.reason != null)
      result.reason = str(ev.reason, `${field}[${i}].reason`, 2_000);
    if (ev.previousText != null)
      result.previousText = str(
        ev.previousText,
        `${field}[${i}].previousText`,
        10_000,
      );
    return result;
  });
}

// ─── Questionnaire spec validator ─────────────────────────────────────────────

function validateQuestionnaireJudgment(j, ctx) {
  let confidence;
  if (typeof j.confidence === "string") {
    if (!(j.confidence in LEGACY_CONFIDENCE))
      throw new Error(`${ctx}.confidence "${j.confidence}" is not valid`);
    confidence = LEGACY_CONFIDENCE[j.confidence];
  } else {
    confidence = num(j.confidence, `${ctx}.confidence`);
    if (confidence < 0 || confidence > 1)
      throw new Error(`${ctx}.confidence must be in [0, 1], got ${confidence}`);
  }
  return {
    index: num(j.index, `${ctx}.index`),
    id: str(j.id, `${ctx}.id`, 10),
    confidence,
    answer: str(j.answer, `${ctx}.answer`, 200),
    text: str(j.text, `${ctx}.text`, 10_000),
  };
}

function validateQuestionnaireSuggestion(s, i) {
  const ctx = `questionnaireSpec.suggestions[${i}]`;
  return {
    question: str(s.question, `${ctx}.question`, 1_000),
    // 100, not 20: a shipped questionnaire has a question with 31 answers, so
    // the old bound made its own sessions un-importable — and in the demo
    // build, export/import is the only way to keep one.
    judgments: arr(s.judgments, `${ctx}.judgments`, 100).map((j, ji) =>
      validateQuestionnaireJudgment(j, `${ctx}.judgments[${ji}]`),
    ),
  };
}

function validateArgArrays(raw, field) {
  return arr(raw ?? [], field, 100).map((inner, i) =>
    arr(inner, `${field}[${i}]`, 50).map((n, ni) =>
      num(n, `${field}[${i}][${ni}]`),
    ),
  );
}

function validateQuestionnaireSpec(spec) {
  if (typeof spec !== "object" || spec === null || Array.isArray(spec))
    throw new Error("questionnaireSpec must be a JSON object");

  const cardRaw = spec.card ?? {};
  let cardDescription;
  if (typeof cardRaw.description === "string") {
    cardDescription = str(
      cardRaw.description,
      "questionnaireSpec.card.description",
      5_000,
    );
  } else if (Array.isArray(cardRaw.description)) {
    cardDescription = arr(
      cardRaw.description,
      "questionnaireSpec.card.description",
      50,
    ).map((item, i) => {
      if (typeof item === "string")
        return str(
          item,
          `questionnaireSpec.card.description[${i}]`,
          2_000,
        );
      if (typeof item === "object" && item !== null && !Array.isArray(item))
        return {
          link: str(item.link ?? "", `questionnaireSpec.card.description[${i}].link`, 200),
          href: href(item.href ?? "", `questionnaireSpec.card.description[${i}].href`),
        };
      throw new Error(
        `questionnaireSpec.card.description[${i}] must be a string or link object`,
      );
    });
  } else {
    cardDescription = "";
  }

  return {
    id: str(spec.id ?? "", "questionnaireSpec.id", 100),
    name: str(spec.name ?? "", "questionnaireSpec.name", 500),
    model: str(spec.model ?? "", "questionnaireSpec.model", 100),
    card: {
      title: str(cardRaw.title ?? "", "questionnaireSpec.card.title", 500),
      description: cardDescription,
      buttonLabel: str(
        cardRaw.buttonLabel ?? "",
        "questionnaireSpec.card.buttonLabel",
        200,
      ),
    },
    suggestions: arr(
      spec.suggestions ?? [],
      "questionnaireSpec.suggestions",
      100,
    ).map(validateQuestionnaireSuggestion),
    participantArguments: validateArgArrays(
      spec.participantArguments,
      "questionnaireSpec.participantArguments",
    ),
    furtherArguments: validateArgArrays(
      spec.furtherArguments,
      "questionnaireSpec.furtherArguments",
    ),
  };
}

// ─── Object validators (whitelist only known fields) ──────────────────────────

/** The reference kinds citation.js can render; anything else has no formatting. */
const CITATION_TYPES = new Set(["book", "chapter", "article"]);

/**
 * One bibliographic record on an element, bounded field by field.
 *
 * The caps mirror `RESource` in backend/models/re_state.py: a state that the
 * backend would refuse must not be accepted here, or a session saves and then
 * fails to load.
 */
function validateSource(s, i, ctx) {
  const at = `${ctx}.sources[${i}]`;
  const type = str(s.type, `${at}.type`, 20);
  if (!CITATION_TYPES.has(type))
    throw new Error(`${at}.type "${type}" is not valid`);

  const names = (list, field, cap) =>
    arr(list ?? [], `${at}.${field}`, cap).map((n, j) =>
      str(n, `${at}.${field}[${j}]`, 200),
    );

  return {
    type,
    authors: names(s.authors, "authors", 25),
    year: str(s.year ?? "", `${at}.year`, 12),
    title: str(s.title ?? "", `${at}.title`, 400),
    container: str(s.container ?? "", `${at}.container`, 300),
    editors: names(s.editors, "editors", 10),
    publisher: str(s.publisher ?? "", `${at}.publisher`, 200),
    volume: str(s.volume ?? "", `${at}.volume`, 20),
    issue: str(s.issue ?? "", `${at}.issue`, 20),
    pages: str(s.pages ?? "", `${at}.pages`, 30),
    doi: str(s.doi ?? "", `${at}.doi`, 200),
  };
}

/**
 * The scalar withdrawal fields older states used, which `legacyHistory` in
 * stateUtils still reads when an item has no `history`: dropped here, an older
 * file's reinstated element came back with a history that said withdrawn.
 */
function legacyWithdrawalFields(item, ctx) {
  const out = {};
  if (item.withdrawnRound != null)
    out.withdrawnRound = num(item.withdrawnRound, `${ctx}.withdrawnRound`);
  if (item.reinstatedRound != null)
    out.reinstatedRound = num(item.reinstatedRound, `${ctx}.reinstatedRound`);
  if (item.withdrawals != null)
    out.withdrawals = arr(item.withdrawals, `${ctx}.withdrawals`, 1_000).map(
      (w, j) => {
        const c = `${ctx}.withdrawals[${j}]`;
        if (!w || typeof w !== "object" || Array.isArray(w))
          throw new Error(`${c} must be an object`);
        return {
          from: num(w.from, `${c}.from`),
          ...(w.to != null ? { to: num(w.to, `${c}.to`) } : {}),
        };
      },
    );
  return out;
}

function validateElement(e, i) {
  const ctx = `elements[${i}]`;
  const id = str(e.id, `${ctx}.id`, 10);
  if (!/^[JPT]\d+$/.test(id))
    throw new Error(`${ctx}.id "${id}" is not a valid element ID`);

  const type = str(e.type, `${ctx}.type`, 20);
  if (!ELEMENT_TYPES.has(type))
    throw new Error(`${ctx}.type "${type}" is not valid`);

  const status = str(e.status, `${ctx}.status`, 20);
  if (!STATUSES.has(status))
    throw new Error(`${ctx}.status "${status}" is not valid`);

  let confidence;
  if (typeof e.confidence === "string") {
    if (!(e.confidence in LEGACY_CONFIDENCE))
      throw new Error(`${ctx}.confidence "${e.confidence}" is not valid`);
    confidence = LEGACY_CONFIDENCE[e.confidence];
  } else {
    confidence = num(e.confidence, `${ctx}.confidence`);
    if (confidence < 0 || confidence > 1)
      throw new Error(`${ctx}.confidence must be in [0, 1], got ${confidence}`);
  }

  const result = {
    id,
    type,
    status,
    confidence,
    origin: str(e.origin ?? "", `${ctx}.origin`, 200),
    text: str(e.text, `${ctx}.text`, 10_000),
    addedRound: num(e.addedRound, `${ctx}.addedRound`),
  };

  // `!= null`, not `!== undefined`: an optional field the writer chose to emit
  // as explicit null means "absent", and must not be type-checked as present.
  if (e.previousText != null)
    result.previousText = str(e.previousText, `${ctx}.previousText`, 10_000);
  if (e.revisedRound != null)
    result.revisedRound = num(e.revisedRound, `${ctx}.revisedRound`);
  if (e.reason != null) result.reason = str(e.reason, `${ctx}.reason`, 2_000);
  Object.assign(result, legacyWithdrawalFields(e, ctx));
  if (e.history != null) result.history = history(e.history, `${ctx}.history`);
  if (e.rejectedRound != null)
    result.rejectedRound = num(e.rejectedRound, `${ctx}.rejectedRound`);
  if (e.negated != null) result.negated = bool(e.negated, `${ctx}.negated`);
  if (e.questionnaireIndex != null)
    result.questionnaireIndex = num(e.questionnaireIndex, `${ctx}.questionnaireIndex`);
  if (e.sources != null)
    result.sources = arr(e.sources, `${ctx}.sources`, 20).map((s, j) =>
      validateSource(s, j, ctx),
    );

  return result;
}

/**
 * `A depends on B` — A presupposes B — as the relation it now is: `B supports
 * A`. `depends` joined two readings pointing opposite ways (B grounds A; A
 * entails B), and this is the weaker one and the one in the same family, so
 * it commits nobody to an entailment they never drew. Silent by design: the
 * relation reads as though it had always been a support.
 */
function migrateDepends(result) {
  return { ...result, from: result.to, to: result.from, type: "supports" };
}

/**
 * Drops a migrated `depends` that lands on a support the state already held
 * between the same two elements, which is kept as it was.
 */
function dropMigratedDuplicates(raw, relations) {
  const migrated = (i) => raw[i].type === "depends";
  const key = (r) => `${r.from} ${r.type} ${r.to} ${r.argumentId ?? ""}`;
  const held = new Set(relations.filter((_, i) => !migrated(i)).map(key));
  return relations.filter((r, i) => {
    if (!migrated(i)) return true;
    if (held.has(key(r))) return false;
    held.add(key(r));
    return true;
  });
}

function validateRelation(r, i) {
  const ctx = `relations[${i}]`;
  const type = str(r.type, `${ctx}.type`, 20);
  if (!RELATION_TYPES.has(type) && !LEGACY_RELATION_TYPES.has(type))
    throw new Error(`${ctx}.type "${type}" is not valid`);

  let result = {
    from: str(r.from, `${ctx}.from`, 10),
    to: str(r.to, `${ctx}.to`, 10),
    type,
    explanation: str(r.explanation ?? "", `${ctx}.explanation`, 2_000),
    addedRound: num(r.addedRound, `${ctx}.addedRound`),
  };
  if (type === "depends") result = migrateDepends(result);

  if (r.status != null) {
    const s = str(r.status, `${ctx}.status`, 20);
    if (!STATUSES.has(s)) throw new Error(`${ctx}.status "${s}" is not valid`);
    result.status = s;
  }
  if (r.revisedRound != null)
    result.revisedRound = num(r.revisedRound, `${ctx}.revisedRound`);
  Object.assign(result, legacyWithdrawalFields(r, ctx));
  if (r.history != null) result.history = history(r.history, `${ctx}.history`);
  if (r.rejectedRound != null)
    result.rejectedRound = num(r.rejectedRound, `${ctx}.rejectedRound`);
  if (r.origin != null) result.origin = str(r.origin, `${ctx}.origin`, 200);
  if (r.argumentId != null)
    result.argumentId = str(r.argumentId, `${ctx}.argumentId`, 200);
  // The argument that replaced this premise link (stateUtils, isSupersededAt).
  if (r.supersededBy != null)
    result.supersededBy = str(r.supersededBy, `${ctx}.supersededBy`, 200);
  // Why the argument checker failed this link's argument, which the reader
  // accepted anyway (DetectArgumentsTab).
  if (r.checkFailure != null)
    result.checkFailure = str(r.checkFailure, `${ctx}.checkFailure`, 50);

  return result;
}

/**
 * Validates one group, dropping members that are not elements of this state.
 *
 * Dropping rather than throwing: a group is a view convenience, and a file
 * whose grouping has drifted from its element list is still a perfectly good
 * RE process. Refusing to open it over a stale id would be the wrong trade.
 *
 * @param {unknown} g
 * @param {number} i
 * @param {Set<string>} elementIds
 * @returns {import('../types.js').REGroup}
 */
function validateGroup(g, i, elementIds) {
  const ctx = `groups[${i}]`;
  if (!g || typeof g !== "object" || Array.isArray(g))
    throw new Error(`${ctx} must be an object`);
  const id = str(g.id, `${ctx}.id`, 20);
  const members = arr(g.members ?? [], `${ctx}.members`, 1_000)
    .map((m, j) => str(m, `${ctx}.members[${j}]`, 10))
    .filter((m) => elementIds.has(m));
  return {
    id,
    label: str(g.label ?? id, `${ctx}.label`, 200) || id,
    members: [...new Set(members)],
    collapsed: g.collapsed == null ? false : bool(g.collapsed, `${ctx}.collapsed`),
  };
}

/**
 * Validates one accepted process review.
 *
 * Unlike a group, a review is not dropped when something about it looks stale:
 * it is a text the user accepted, and it stays readable however far the process
 * has since moved past the round it names.
 *
 * @param {unknown} r
 * @param {number} i
 * @returns {import('../types.js').REReview}
 */
function validateReview(r, i) {
  const ctx = `reviews[${i}]`;
  if (!r || typeof r !== "object" || Array.isArray(r))
    throw new Error(`${ctx} must be an object`);
  return {
    id: str(r.id, `${ctx}.id`, 100),
    round: num(r.round, `${ctx}.round`),
    headline: str(r.headline ?? "", `${ctx}.headline`, 1_000),
    arc: str(r.arc ?? "", `${ctx}.arc`, 5_000),
    surprises: str(r.surprises ?? "", `${ctx}.surprises`, 5_000),
    missed: str(r.missed ?? "", `${ctx}.missed`, 5_000),
    method: str(r.method ?? "", `${ctx}.method`, 5_000),
    model: str(r.model ?? "", `${ctx}.model`, 200),
    origin: str(r.origin ?? "", `${ctx}.origin`, 200),
  };
}

/**
 * `options` is no longer written: the app always left it empty. An entry
 * that holds one, written by hand or by an older tool, keeps it.
 */
function validateLogEntry(l, i) {
  const ctx = `log[${i}]`;
  const options = str(l.options ?? "", `${ctx}.options`, 5_000);
  return {
    round: num(l.round, `${ctx}.round`),
    findings: str(l.findings ?? "", `${ctx}.findings`, 5_000),
    ...(options && { options }),
    decision: str(l.decision ?? "", `${ctx}.decision`, 5_000),
    changes: str(l.changes ?? "", `${ctx}.changes`, 5_000),
  };
}

/**
 * Validates and whitelists a raw parsed object as a complete REState.
 * Throws a descriptive Error for any structural or type violation.
 *
 * Exported for the localStorage draft store, which needs the same guarantee for
 * the same reason: a draft written by an older version of the app is untrusted
 * input by the time a newer one reads it back.
 *
 * @param {unknown} raw
 * @returns {REState}
 */
export function validateState(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    throw new Error("State must be a JSON object");

  const coherenceRaw = raw.coherence ?? {};
  const result = {
    topic: str(raw.topic ?? "", "topic", 500),
    phase: typeof raw.phase === "number" ? num(raw.phase, "phase") : 2,
    round: num(raw.round, "round"),
    elements: arr(raw.elements, "elements", 1_000).map(validateElement),
    relations: dropMigratedDuplicates(
      raw.relations,
      arr(raw.relations, "relations", 5_000).map(validateRelation),
    ),
    coherence: {
      tensions: arr(coherenceRaw.tensions ?? [], "coherence.tensions", 200).map(
        (s, i) => str(s, `coherence.tensions[${i}]`, 500),
      ),
      orphans: arr(coherenceRaw.orphans ?? [], "coherence.orphans", 200).map(
        (s, i) => str(s, `coherence.orphans[${i}]`, 500),
      ),
      clusters: arr(coherenceRaw.clusters ?? [], "coherence.clusters", 200).map(
        (s, i) => str(s, `coherence.clusters[${i}]`, 500),
      ),
    },
    log: arr(raw.log ?? [], "log", 1_000).map(validateLogEntry),
  };

  // The graph the fields make. Two elements under one id cannot be told apart
  // by anything that names them — relations, groups, the log — so the file is
  // refused; nothing in the app writes one. A relation to an element the file
  // does not hold, or from an element to itself, is dropped rather than
  // refused, as a stray group member or pin is.
  const elementIds = new Set();
  for (const e of result.elements) {
    if (elementIds.has(e.id))
      throw new Error(`elements: the id "${e.id}" is used twice`);
    elementIds.add(e.id);
  }
  result.relations = result.relations.filter(
    (r) => r.from !== r.to && elementIds.has(r.from) && elementIds.has(r.to),
  );

  // After `elements`, which it is checked against; and dropped entirely once it
  // is down to one member, since a group of one is a group of none.
  if (raw.groups !== undefined) {
    const groups = arr(raw.groups, "groups", 500)
      .map((g, i) => validateGroup(g, i, elementIds))
      .filter((g) => g.members.length > 1);
    // An element in two groups would leave the projection with two nodes to
    // draw it as; first claim wins.
    const claimed = new Set();
    result.groups = groups
      .map((g) => {
        const members = g.members.filter((m) => !claimed.has(m));
        members.forEach((m) => claimed.add(m));
        return { ...g, members };
      })
      .filter((g) => g.members.length > 1);
  }

  // Absent on every state written before reviews existed, so the key is added
  // only when the file actually carries one — same contract as `groups`.
  if (raw.reviews !== undefined) {
    result.reviews = arr(raw.reviews, "reviews", 100).map(validateReview);
  }

  // The processes a merged one came from (utils/mergeStates.js). Members that
  // are not elements are dropped rather than refused, as for a group: it is
  // provenance, and a record that has drifted is still a good process.
  if (raw.processes !== undefined) {
    result.processes = arr(raw.processes, "processes", 50).map((p, i) => {
      const ctx = `processes[${i}]`;
      if (!p || typeof p !== "object" || Array.isArray(p))
        throw new Error(`${ctx} must be an object`);
      const members = arr(p.members ?? [], `${ctx}.members`, 1_000)
        .map((m, j) => str(m, `${ctx}.members[${j}]`, 10))
        .filter((m) => elementIds.has(m));
      const result = {
        id: str(p.id, `${ctx}.id`, 10),
        label: str(p.label ?? "", `${ctx}.label`, 200),
        members: [...new Set(members)],
      };
      if (p.round != null) result.round = num(p.round, `${ctx}.round`);
      return result;
    });
  }

  // Where the reader dragged nodes (utils/pinUtils.js). A pin for an element
  // the file does not hold is dropped rather than refused, as a group member is.
  if (raw.pins !== undefined) {
    if (!raw.pins || typeof raw.pins !== "object" || Array.isArray(raw.pins))
      throw new Error("pins must be an object");
    result.pins = {};
    for (const [id, p] of Object.entries(raw.pins).slice(0, 1_000)) {
      if (!elementIds.has(id)) continue;
      if (!p || typeof p !== "object")
        throw new Error(`pins.${id} must be an object`);
      result.pins[id] = { x: num(p.x, `pins.${id}.x`), y: num(p.y, `pins.${id}.y`) };
    }
  }

  // The last step of each closed round (stateUtils, "Steps and rounds"). Kept
  // ascending and within the process; an end past the last step, or a repeat,
  // is dropped rather than refused, as a stray pin is — how the steps were
  // grouped is not worth losing a file over.
  if (raw.roundEnds !== undefined) {
    const ends = arr(raw.roundEnds, "roundEnds", 1_000).map((e, i) =>
      num(e, `roundEnds[${i}]`),
    );
    result.roundEnds = [...new Set(ends)]
      .filter((e) => Number.isInteger(e) && e >= 1 && e <= result.round)
      .sort((a, b) => a - b);
  }

  if (raw.model !== undefined) {
    if (raw.model !== "questionnaire")
      throw new Error(`"model" must be "questionnaire" if present, got "${raw.model}"`);
    result.model = "questionnaire";
  }
  if (raw.questionnaireSpec !== undefined)
    result.questionnaireSpec = validateQuestionnaireSpec(raw.questionnaireSpec);

  return result;
}

// ─── Main export ──────────────────────────────────────────────────────────────

/**
 * Reads a markdown File, extracts its `re-state` JSON block, validates the
 * content, and returns a clean REState object ready to replace app state.
 *
 * @param {File} file
 * @returns {Promise<REState>}
 * @throws {Error} With a user-readable message on any failure.
 */
export async function importStateFromFile(file) {
  if (file.size > MAX_FILE_SIZE)
    throw new Error(
      `File too large (max 500 KB, got ${Math.round(file.size / 1024)} KB).`,
    );

  const text = await file.text();

  // Locate the re-state block using plain string search — no regex, no
  // backtracking. A fence counts only as a line of its own: wording may hold
  // ``` or even "```re-state" — the Argdown section writes it unescaped, ahead
  // of this block — and the JSON carries that wording, but never at the start
  // of a line, JSON.stringify having escaped every newline in it.
  const lines = text.split("\n");
  const isFence = (line, info) => line.trim() === "```" + info;
  const open = lines.findIndex((line) => isFence(line, "re-state"));
  if (open === -1)
    throw new Error(
      "This file has no full history, so the process cannot be read from it. Export it again with “Full history” ticked.",
    );
  const close = lines.findIndex((line, i) => i > open && isFence(line, ""));
  if (close === -1)
    throw new Error("Malformed re-state block (missing closing fence).");

  const json = lines
    .slice(open + 1, close)
    .join("\n")
    .trim();

  let raw;
  try {
    raw = JSON.parse(json);
  } catch (e) {
    throw new Error(`Invalid JSON in re-state block: ${e.message}`);
  }

  return validateState(raw);
}
