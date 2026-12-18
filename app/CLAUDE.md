# app/ — Phase 2 Frontend

React SPA (Vite). `src/config.js` derives every feature flag from one build-time
`VITE_APP_ENV` (`dev` | `demo` | `backend`) — `LLM_ENABLED` and `BYOK_ENABLED` both
follow `BACKEND_ENABLED`.

Two more build-time values decide where a build is _served_ and where it _calls_,
and both have one home each: `VITE_BASE_PATH` through `vite-plugins/basePath.js`
(unset, the demo keeps the repo prefix GitHub Pages needs, and every other build is served from the root), and `VITE_BACKEND_URL` through
`src/backendUrl.js`, exported as `BACKEND_URL` from `config.js` — every client
imports that rather than reading the variable, which is what keeps the clients and
`vite-plugins/contentSecurityPolicy.js` agreeing on one address. `/` there means
the backend is behind the page's own host, so `connect-src` stays `'self'` and no
CORS is involved. **No hosting provider is named anywhere in `src/`**; a deployment
is those three values and the server's `CORS_ORIGINS`. Mock data is a _runtime_ choice, not a flag: the assist
panel's "use sample suggestions" checkbox passes `useDummy` down to
`llmClientFactory`, which also falls back to samples whenever `LLM_ENABLED` is false.
**Samples are the demo process's only** (`suggestionsAreSample` in `GraphPanel`):
they are about its topic, so in a reader's own process, with no LLM or no key,
the assist tabs are disabled instead and the key notice asks for a key. **And
they say what they are**, in both builds: the AI notice reads "Pre-set:
written by <model> for this demo" and the tab
header "pre-set (<model>)" (`AiDisclosureBanner`, `SuggestionToolbar`, both
reading `SampleSuggestionsContext`). The model named did write them, so an
accepted one keeps it as its `origin`. **The Merge tab's pairs name no
model**, none having written them — the fixture is by hand and the fallback is
word overlap — so its notice reads "Pre-set for this demo, not suggested by a
model" and its header names nothing. **The Arguments tab's samples have more
than one author**: `claude-fable-5` wrote them, `claude-opus-5-5` made four
bridges more precise and wrote the two that fail the checker. So the response
carries `argument_models`, parallel to the arguments, and each accepted
argument takes its own; the notice names both, joined by " & " as `origin`
joins a model and "user". Credit a sample to whoever wrote it — editing one is
how a model comes to share the credit. The
guided tour likewise runs on the demo — from anywhere else, ☰/? asks before
leaving for a fresh demo (`requestTour` in `REState`).

Tests: `npm test` (Vitest, jsdom) and `npm run test:e2e` (Playwright — see `e2e/README.md`).
Both pin `VITE_APP_ENV=demo` (`test.env` in `vite.config.js`, `webServer.env` in
`playwright.config.js`), so a local `.env` cannot turn the backend on under them:
a test that needs it says so itself. Unpinned, whole-app renders fired real
requests at no server, and a failure landing after its file had finished broke
the run with "Closing rpc while onUserConsoleLog was pending".

The exception is Playwright's `live-backend` project, which starts the real
FastAPI server and runs the SPA against it — see `e2e/README.md`. **History's
"Calculate achievement (Z)" scores the whole process** (`wholeProcess`, from
`REState`), not the text panel's `state`, which on the History tab is the
projection at the step being played: on arrival that is step 0 with nothing in
it, which the server refuses, and later it held only the rounds played so far.
The chart marks the played round and dims those after it itself. That live
project is what found it.

## Key files

- `src/App.jsx` — root component
- `src/components/REState.jsx` — main state management and layout
- `src/components/Graph.jsx` — the Graph tab's canvas: hooks, click and tap
  wiring, and its drawing layers. What it draws and how it fades is
  `utils/graphView.js` (`drawnOnGraph`, `graphHighlights`), plain functions with
  their own tests; its add buttons, ctrl+click bar and add dialogs are in
  `src/components/graph/`.
- `src/components/workflows/` — JudgmentElicitTab, PrincipleSuggestTab, RelationSuggestTab, ProcessReviewTab, QuestionnaireTab, ElementMergeTab (after a merge only; see the root CLAUDE.md)
- `src/utils/` — LLM client, workflow utilities, state utilities
- `src/state.js`, `types.js`, `config.js` — app state and config
- `src/constants/colors.js` — `C` object with all viz colors

## Background theories

`TheorySuggestTab` — the workflow's third phase, and the only element type that
had no LLM path before it. The domain note is in the root `CLAUDE.md`; what
matters on this side:

- **The workflow's third phase**, between principles and arguments: it takes
  `autoFetch`, `workflowPhase` and the next-phase control like the other four,
  and `workflowUtils.test.js` pins `WORKFLOW_NEXT_PHASE` and `ASSIST_TABS` to the
  same order, so the tab strip cannot say one thing and the button another.
- **The principle count gates the auto-fetch, not only the button.** Every phase
  asking with nothing to work from wastes an LLM call; this one would spend a
  round of Crossref lookups on top of it, on suggestions the tab has already said
  it cannot make. That guard is what the earlier `autoFetch={false}` bought, kept
  now that the tab is a phase and fetching on arrival is the point.
- **`utils/citation.js` is one ordering function with two renderers** —
  `<Citation>` maps its runs to `<em>`, `citationMarkdown` wraps them in `*`. That
  is what lets the export carry italics without a parser or model-supplied
  markup, and what stops screen and export drifting apart. `esc` is passed _into_
  `citationMarkdown` to be applied per run: escaping the finished string would
  put a backslash in front of every emphasis marker it had just added.
- **The card shows references with their verification state, and the element card
  shows them again.** Without the second, the citation is invisible between
  accepting a suggestion and exporting it — which is most of the time the user
  spends with it.
- **Modify allows removing a reference, never editing one.** A rewritten theory
  can otherwise keep a citation that no longer supports what it says; editing in
  place would invite correcting a fabricated reference into a plausible one.
- **`verification` is stripped on accept and `doi` is kept.** A verdict goes
  stale as Crossref indexes more; a DOI it yielded does not.
- **A card is a theory and its references, and nothing about how either relates
  to existing elements.** That is the Relations tab's job.
- The sample fixture carries the verification states itself, since the demo build
  has no backend and nothing is ever checked there. It also holds one suggestion
  with no sources — a state that is otherwise never seen.

### Header colours

Every assist tab header wears **the graph constant for what its tab produces,
exactly** — `headerAccent()` in `constants/palettes.js` is the single place that
decides which, and `useHeaderAccent()` is how a tab asks. Judgments takes
`judgment.high`, Arguments takes `edges.entails`, and so on; Review takes none,
because prose about the whole process belongs to no type.

**In the default mode several of those are under AA as 12px type** — the judgment
blue reads 2.83:1 on the dark panel — and that is deliberate, by exactly the
reasoning the node ramp already carries: the default palette is judged by eye and
high-contrast mode is the compliant path. Do not "fix" them by nudging the hue;
a header that is nearly the constant is a different colour from the nodes.

**In high-contrast mode the header becomes a badge drawn the way the node is
drawn**: filled with the constant, written in the ink that fill takes — the
palette's own `ink` for an element type, `inkOn(fill)` for the two relation
colours no node wears. A yellow Theories badge with black type reads as the same
object as a yellow theory diamond with a black id on it, which no amount of tuned
foreground colour ever quite does. In both themes rather than only the light one
where contrast actually fails: a tab that changed shape when you switched theme
would read as a rendering fault rather than as a property of the mode. The badge
goes on the run button too, since it carries the same accent.

An earlier version filled the badge with black instead and applied it to _every_
header. Two things went wrong, both worth not repeating: the black ground made
the badge a foreign object next to the nodes it names, and Review — which takes
no graph colour — got a black chip carrying the panel's own text colour, which in
the light theme is near-black on near-black. A tab that names no element or
relation now takes **neither colour nor badge**, and `palettes.test.js` pins
`headerAccent(…, "processReview") === null` in both palettes.

**Weight follows the ink**, by `inkWeight()` and for the same reason node ids do:
bold on the panel, where thin coloured type at 12px needs the weight to hold its
colour, and normal on the badge, where the dark ink goes blobby with it. Dropping
the bold does not move the AA threshold — 12px is below the large-text cutoff
either way — so the badge still has to clear 4.5:1 on its own.

`data-accent="graph"` marks the elements that carry a graph colour. The audit
uses it both ways: `axeViolations(page, { ignoreGraphAccents: true })` excuses
them in the default mode, and a dedicated test walks all five coloured tabs in
both themes with high-contrast on and requires them to clear AA. That test
reports "no header on this tab carries a graph accent" rather than passing when
it finds nothing — which is what caught the lazy-chunk race it now waits out.

The Arguments tab's added-premise badges keep the judgment blue: those are about
the judgments being added, not the arrows the argument becomes.

### Relation colours vary by mode

`PALETTES.*.edges` holds them, and **anything drawing a relation must read
`palette.edges[type]`** — `C.supports` and friends are still in colors.js because
they double as general UI accents (a primary button's teal, a reject's orange)
and must not move when the graph's palette does.

The accessible set is the same five hues moved into the luminance band that is
legible on both canvases _and_ as type on the header chip: roughly 0.175–0.265,
which is narrow. They are deliberately not all at one luminance, since that is
the channel red-green deficiency leaves intact. What the set fixes is contrast,
not hue separation — orange, yellow and green stay confusable, and what carries
them apart is the redundancy already there: dash pattern and arrowhead.

Five places draw an edge and all five take the palette: `ArrowDefs`,
`GraphEdge` (in `graphs_shared/`, exported through `GraphElements.jsx` with the
graph's other drawing components), `graphRender.renderJointArgument` (a plain function, so its two
callers — `Graph` and `HistoryTab` — pass it in), `Legend`, and `generateSVG`.

## Process review

`ProcessReviewTab` — the one Assist tab whose output is prose _about_ the graph
rather than a change to it. The domain note is in the root `CLAUDE.md`; what
matters on this side:

- **A stop between iterations, not a phase of one.** It stays out of
  `WORKFLOW_NEXT_PHASE`, which is the iteration and only the iteration; it is in
  `WORKFLOW_PHASE_LABELS`, because the next-phase button has to be able to
  announce it. `nextWorkflowPhase` inserts it every `REVIEW_EVERY` iterations,
  and is the only route to it. Its place last in `ASSIST_TABS` is deliberate —
  the five before it are the iteration's phases, in run order, and this one runs
  after all five.
- **The round gate holds the auto-fetch, not only the button.** `autoFetch` is
  on for the _whole panel_ whenever a workflow is running, so this tab fires on
  arrival like the other five; `state.log.length >= 2` is what stops it asking
  for a reading of a process too short to have moved, which a reader looping
  quickly can reach. Every phase carries a gate of this shape — Theories has the
  same one on its principle count.
- **The tab does not decide where the workflow goes next.** `REState` computes
  `workflowNextPhase` and hands it down; `ProgressWorkflowBtn` takes it as
  `nextPhase` and only looks up the label. It used to re-derive the destination
  from `workflowPhase` plus a `hideNonEntailsRels` default of `true` its own
  caller never passed, so the button already announced one phase while the press
  went to another. Two routers is one too many.
- **One review is carried as a one-element `suggestions` list.** That is the
  shape `useSuggestionWorkflow` consumes, and the fit is otherwise exact: a
  review _is_ a suggestion the user accepts, rejects, or modifies. The sample
  fixture is stored already in that shape, since `makeLLMClient` serves
  `dummyData` without running `transformResponse`.
- **Modify is per-section**, so `editing.draft` is an object of five strings
  rather than one, and the origin stamp goes through `llmOrigin` as everywhere
  else. Saved reviews are delete-only: editing happens before acceptance, which
  is what keeps `origin` honest.

## Simulate tab

`SimulateRethonTab` — backend build only. What matters on this side:

- **Changes, not positions** (`utils/simulationDiff.js`). A result is an
  evolution of full positions; the tab says what accepting would withdraw,
  take up again and reject, and each step as what it brought in and dropped.
  The graph's preview (`{ withdrawn, takenUp }`, an orange or teal dashed
  ring) and `handleApplyRethonEquilibrium` read the same record, so what is
  listed, previewed and applied cannot disagree. Accept used to only withdraw,
  so an element the equilibrium held stayed withdrawn.
- **Played, not jumped to.** A result opens at step 0 and plays to the end,
  the preview following; the slider and the step rows move it by hand, and
  `prefers-reduced-motion` opens at the end. It is History's `usePlayback`
  and `SpeedButtons` — with `ease: false`, a simulation's steps being
  discrete positions that a glide only delayed.
- **One pace for both tabs**: `BASE_INTERVAL_MS` (1s a step at 1×) times
  `SPEEDS`, from the same `DEFAULT_SPEED`. The hook takes no pace option, so a
  speed means the same on each; History used to take 3.2s a step and Simulate
  set its own, down to 250ms. `usePlayback.test.js` pins it.
- **The graph carries History's log box while a result plays**
  (`LogOverlay`, wide only): one entry a step, from `stepLog`, handed over
  with the preview as `{ withdrawn, takenUp, log, step }`.
- **The decision is a bar pinned under the panel** (`DecisionBar`): what
  accepting would do in one line, Accept filled as the add bar's submit is
  (`ACCENT_MARKER`), and Reject — Dismiss where nothing would change. Inside
  the list, it scrolled away with the steps.
- **A result goes stale** when anything it was computed from changes —
  types, statuses, argument relations, weights, depth (`simulationInputKey`;
  wording is left out, rethon never reads it). The bar then says so and
  offers Run again in Accept's place: the lists would otherwise be the new
  position read against the old one's equilibrium.
- **The theory in force has a ring of its own** (solid, principle violet,
  `preview.theory`). A theory step mostly moves elements already held as
  commitments, so the withdraw and take-up rings left it invisible on the
  graph. `RingKey` under the playback row names all three rings.
- **Before a run, that ring marks the theory the scores are taken against**
  — the held principles' largest consistent part, which `quick_score` returns
  as `theory` and which is also the run's first theory. `ScoredTheory` names
  any held principle left out of it. Without it, a principle in open conflict
  counted for nothing in every score, and nothing on screen said so.
- **The texts speak the app's types, not rethon's vocabulary**: "the elements
  you accept and reject" for its commitments, and "theory" only once the
  description has said what it is — a consistent set of principles and
  background theories, which is also what "Theory" names on a background
  theory, so it cannot be left to the reader. The description says what the
  three measures are about; `SCORE_MEASURES` and the tour say the same.
- **Before and after**: the bar gives achievement at step 1 — the held
  position, when the run could start from the held theory — and at the end.
- **The weights live in the toolbar, and only there** (`weightControl` from
  REState; defaults in `constants/simulationWeights.js`). They steer this tab
  alone and a result is read against them, so the ☰ menu's "Simulation
  weights" row was removed rather than kept as a second way to the same
  state. `AppHeader.test.jsx` holds the menu to having none.
- **Nothing runs until the server is ready**: answered (`loaded && reachable`
  from `useBackendCapabilities`), before which its depth limit is unknown, and
  woken (`phase === "ready"` from `useBackendWake`), so a first run does not
  wait behind the workers' start. The tab calls `wakeBackend()` itself, a no-op
  after the start page has. A health
  check that failed while a hosted server was starting used to read as "no
  limit", so the tab offered depths 1–4 and the server refused the run (422).
  The check is retried for as long as a start takes (`HEALTH_RETRY_FOR_MS`),
  since Cloud Run answered the first request of a cold start with a 500 of its
  own, which reaches the page as a CORS failure.
- **A request that reaches no server fails one of two ways** (`fetchBackend` in
  `utils/backendError.js`; from a browser, a server still starting and the
  platform's error page in front of it both arrive as a bare "Failed to fetch"):
  - `ServerStartingError`, the mild one, **shortly after start-up**
    (`isStartingUp` in `utils/wakeBackend.js`): the page-load wake-up before
    the server first answers, the workers' warm-up, and `STARTUP_GRACE_MS`
    after. `ErrorBanner` shows it in the notice amber, as a wait. Both messages
    are one short sentence; the header notice carries the rest.
  - `ServerUnreachableError`, the serious one, **at any other time**, in the
    danger red. That includes while a wake-up that a failure started is still
    waiting for an answer: a failure is no evidence the server is starting —
    it may be down — and only its answering again makes it a restart.

  Either one starts the wake-up over (`rewakeBackend`), since a server scales to
  zero behind a page left open; the header notice then reads "Trying to reach
  the server" rather than "Starting", until it answers. The kind is decided
  before the wake-up starts, or every failure would read as the mild one. An
  abort is passed through untouched; Stop is not the server's doing.
- **The description links to rethon's homepage** (its package metadata's
  Home-page, `RETHON_HOMEPAGE`).
- **The log records the run**: depth, weights and achievement before and
  after go in the applied entry's `findings`, enough to run it again.
- **Accept or Reject ends the result.** Both clear it, leaving a one-line
  note of what happened. Kept, its steps offered a Play that moved nothing on
  the graph, and after Accept its changes were read against a position that
  had already taken them.
- **No Step button.** It computed the same steps one request at a time, and
  its Accept and Reject only paced them: a rejected step recomputed to the
  same one, and nothing reached the position before the last. A choice between
  the alternatives rethon ties on would be a real one; the backend already
  returns them, and nothing shows them yet.

## Questionnaire mode

A guided RE mode where all elements and argument relations are pre-populated from a spec file; the user answers questions to activate their chosen path through the argument graph.

- **Specs live in `src/questionnaires/*.js`** — each file exports its spec as `default`. `HomePage` uses `import.meta.glob` to auto-discover them and render a card per spec; no wiring needed to add a new questionnaire.
- **Spec shape:** `{ id, name, card: { title, description, buttonLabel }, suggestions, participantArguments, furtherArguments }`. `id` is a short identifier used as the `origin` field on generated elements. `description` is a string or an array of strings and `{ link, href }` objects for inline links.
- **State:** `model: "questionnaire"` and `questionnaireSpec` are set on the state. Elements carry a `questionnaireIndex` (integer) that matches their position in the spec's argument arrays.
- **`QuestionnaireTab`** (`src/components/workflows/QuestionnaireTab.jsx`) renders the participant questions (those whose `question` starts with `"Q"`) and calls `onQuestionnaireSelectAnswer` on selection.
- **`handleQuestionnaireSelectAnswer`** in `useREActions.js` activates the chosen element, resets siblings to `"possible"`, and auto-activates pure-conclusion elements whenever all premises of any argument leading to them become active.

## Text panel cards

A card is the claim first and everything said about it second, and the layout
says so: the id badge and the statement beside it, the actions over the card's
top-right corner, then a rule and the stats under the statement.
`text_panel/TextTabCards.jsx` builds them out of the primitives in
`TextTabPrimitives.jsx`.

- **The claim is the largest type on the card**: `CONTENT_FONT_SIZE` (13px)
  for statements, premises, explanations and earlier wordings;
  `META_FONT_SIZE` (11px) for the stats and scores. The claim was 11, a notch
  under the chrome, to fit more cards; the room comes from the chrome now.
- **The actions stand over the card's top-right corner** (`CardActions`), the
  same place on every card — element, relation and argument alike — and take
  no width: the statement runs the card's full width, and shown, they cover
  the end of its first line, over a soft edge of the panel's ground (`fade`,
  element cards; a relation's first row is badges and its pill). Three
  placements came before it and were dropped: floated
  beside the text, they stood somewhere different on every card; in a column
  of their own, that column stood about 66px empty beside every card the
  pointer was not on; under the badge, badge and icons stood about 54px, so
  every one- or two-line card grew to that height. Every statement starts at
  one left edge (`cardGrid`).
- **They are icons** (`ActionButtons`), 26px circles in the shape of the
  assist tabs' Accept/Reject/Modify, named by `aria-label` and tooltip. In
  words they would cover a third of a narrow panel's line. There is no worded
  form any more: the graph's pinned card was its last user, and is this card
  now (below). E2E finds them by role and name, never by text.
- **An element card offers the two states the element is not in**: Revise,
  then two of ✓ Accept, ⊖ Withhold and ✕ Reject (`stateActionsFor` in
  `text_panel/elementStates.js`), the assist tabs' three answers drawn as
  they are there. The three are rethon's (root `CLAUDE.md`, "Three
  attitudes"): Withhold makes it withdrawn, held neither way; Reject holds
  it false. **Both ask for a reason** (`WithdrawReasonModal`, its `verb`),
  shown under the struck-through statement ("Rejected: …"). Accept is in the
  supports teal's text tone; Withhold and Reject are as quiet as Revise, red
  being for what cannot be taken back. A relation has no negation, so its
  card keeps Withdraw and Reinstate. The notices say "J3 withheld", "J3
  rejected", "J3 accepted"; the log keeps "withdrawn" and "reinstated", the
  status's and history's own words. **Rejecting an element on the board**
  (`handleRejectRequest` / `handleRejectConfirm`) is one step, as
  withholding is.
- **A node clicked on the graph shows this card.** In analyze mode at wide
  widths the click brings the text panel out beside the graph — out of full
  screen, if it was folded away — where the selection's card heads the list
  (`onShowInText`); nothing is pinned over the canvas, which only repeated
  that card. Where the panel could only *replace* the graph — an assist tab's
  companion, a phone — and while the tour runs, which decides itself whether
  the panel is on screen, the graph pins this same card instead
  (`PinnedElementCard`, in `NodeTooltip`'s `body`), selected — details open
  whatever the fold says, actions shown — so selecting an element shows the
  same thing on the canvas as in the panel. It was a summary of its own, which left out the process,
  coverage, group, withdrawal scores and sources. Being the panel's card it
  needs the panel's context, which `PinnedElementCard` builds from the same
  pieces `TextTab` does: badge colours from `useElementBadges`, coverage from
  `panelCovers`, and the scores from `useWithdrawalDeltas`, which both share —
  one request while both are on screen, one slot so a coarse key cannot hand
  back an older state's numbers. It closes once any of its actions is used. A
  hover still shows the short summary: a glance, not a selection.
- **They show under the pointer** (`.card-actions` in `index.css`), which is
  what they are pressed with. They also show always where there is no hover,
  and always on the graph's pinned card (`data-card-alone`), which is opened
  to act on one element. **They do not show for being selected or holding
  the keyboard's focus.** A keyboard reader rewords with Enter, and icons
  drawn on every card the arrows pass are clutter. They are still reached by
  Tab from the card the keyboard is on, and show as Tab lands on one
  (`.card-actions:focus-within`). Faded with `opacity` rather than removed,
  so nothing moves when they appear. The wrapper is what fades, soft edge
  and all.
- **The list's scrollbar is on the left**, by `direction: rtl` on the scroll
  box and `ltr` on a wrapper just inside it — a browser puts the scrollbar on
  the side text starts from, and there is no other way to move it. Not a bidi
  mistake to correct. "↑ Top" sits at `left: 22` to clear it. **It is thin and
  faded until the pointer is over the list** (`.text-panel-scroll` in
  `index.css`: the standard properties, plus `-webkit-` ones for Safari).
- **The details toggle is ☰ → Text panel → Card details** (below), the rule
  goes with the stats when they are folded, and the gaps between cards are
  8px, not 14.
- **Arguments and relations share one layout** (`LinkBody`), whatever the
  relation and however many premises:
  1. **A header row naming it**, "J7 ∧ P6 (jointly entail) J10", the
     premises sorted, so the card is found at a glance down a list. One row
     for a joint argument: a row a premise, each "J7 jointly entails J10",
     read as claims each premise makes alone, which a joint step is exactly
     not.
  2. **Each sentence beside its id**, the ids in a column of their own, so
     the sentences can be told apart and a long one wraps under its own
     text. **Both sets of ids stay**: the header's identify the card, these
     its sentences. The conclusion's line opens with "Therefore:" (or
     "Therefore not:" for a preclusion) in bold, rather than taking a line of
     its own and leaving an empty one above every premise.
  3. **The explanation, then the details**: origin, step and status, folded
     with an element card's (☰ → Text panel → Card details) and shown on the
     selected card whatever the fold says. The status was a chip in an
     argument's header row and a field on a relation's card; it is a field on
     both.
- **The relation is a pill** (`LinkPill`), boxed like the badges either side
  of it, and is the card's select button. Selection and the keyboard's focus
  ring it as they ring an element's badge. It was the type in bold coloured
  text between arrows (`→ entails →`, `⇒ precludes ⇒`, the second reading as
  "implies"), and a ring round that, over the row's selected tint, looked like
  something gone wrong. The arrows went with it: the badges on either side
  already show which way it runs.
- **A sentence's id goes to the element's card** (`SentenceId`, on argument
  and relation cards alike): a button, underlined under the pointer, whose
  click or Enter focuses the element's card in the middle of the panel
  (`goTo` in `cardFocus.js`), opening the section folded over it; where the
  card is in no section — hidden by the search, say — it selects the
  element, which puts its card at the top. **Each line carries the
  element's two other states** (`LineAction`), what its card would offer,
  named with the id ("Withhold J7", "Reject J7") since the card's own
  Withdraw, for the whole argument, sits a few pixels away. They show over
  the line's end on that line's hover or focus only (`.line-actions` in
  `index.css`) — all lines at once made a column of buttons — and always
  where there is no hover. On the id, Delete or Backspace and R do what
  they do on the element's card.
- **An argument carries one set of actions**, level with its header row:
  revising or withdrawing any premise acts on the whole argument, and buttons
  on every premise row read as though one could be revised alone. A joint
  argument had a header of its own, "Argument · 2 premises", which a
  one-premise argument lacked; the header row names both. **Withdraw is
  drawn as quietly as Revise, and not red**: the icons tell them apart, a
  louder Withdraw drew the eye to the one action that takes an element out,
  and a withdrawal is undone by Reinstate — red is kept for what cannot be
  taken back.
- **A click into the statement rewords it in place** (`Statement` in
  `TextTabCards.jsx`), the caret where the click landed (`offsetAtPoint`,
  counted over the whole wording, a search's marks included; at the end where
  the browser cannot say). Enter or leaving the field saves, Escape keeps the
  wording, Shift+Enter is a new line. A save is one step, one log entry ("J3
  was reworded by the user in the text panel.", or "on the graph's element
  card") and one undo, through `handleReviseElementText` — the same
  bookkeeping as the Revise dialog. An unchanged or emptied field records
  nothing. A click that ends a text selection does not open it, so text can
  still be copied. The card's actions hide while it is open, since they cover
  the end of its first line. The pinned card does it too, and stays open after.
  **Not on the History tab**, whose panel shows a past step: `onReviseText` is
  null there. From the keyboard, Enter on the card opens the same field (see
  "The keyboard"); Revise is still the way to origin. **A rewording re-runs nothing**: rethon never reads wording, and the
  withdrawal scores' key (`withdrawalKeyOf`) is exactly what the scoring
  reads — elements by id, type and stance (active and revised being one
  stance), the held theory's confidence order, argument links whatever their
  status — so a revision asks for nothing unless it reinstates. A simulation
  result's key (`simulationInputKey`) still tells `active` from `revised`, so
  the first rewording of an active element marks a result stale.
- **A relation is revised on its card**, as an argument is
  (`text_panel/RelationEditor.jsx`): Revise, Enter or F2, or a click into the
  explanation, opens the editor at the explanation — what Enter opened before
  the card had an editor — with the type picker between the two statements,
  where "J1 supports P1" is read. The statements are shown, not edited: which
  two elements a relation joins is what it is, and each is reworded on its own
  card. Type and explanation save together as one step
  (`onReviseRelation`, `handleRelationRevise`, logged "… was revised by the
  user."); a type turned into entails or precludes makes the relation a
  one-premise argument, and the focus follows it to that card. Where the view
  hides relations that are not argument steps, only those are offered, plus
  the relation's own type. The Revise relation dialog
  (`EditRelationModal`) went with this, as the argument's had. An
  explanation may be emptied, and one with none offers "Add an explanation"
  where it can be edited — on the card under the pointer or selected only
  (`[data-empty]` in `index.css`), taken out of the layout otherwise, and
  always shown where there is no hover. On every card without one it was a
  line of clutter down the list.
- **An argument is revised on its card, all of it at once**
  (`text_panel/ArgumentEditor.jsx`; root `CLAUDE.md`, "Revising an
  argument"). Revise, Enter or F2, or a click into a sentence or the
  explanation (`OpeningText` for the explanation and its "Add an
  explanation") turns the card's sentences and explanation into the editor,
  opened at the line clicked with the caret where the click landed
  (`clickCaret` in `caretOffset.js`, counted over the wording and not
  "Therefore:"). Each line is a source picker in the id column and its wording
  beside it; ✕ takes a premise out, "+ premise" adds one. Enter in a field
  saves, Shift+Enter is a new line, Ctrl/⌘+Enter saves from a picker or the
  Entails/Precludes select, Escape drops everything. **One save, one step**
  (`onReviseArgument`, `handleArgumentRevise`), never field by field: a
  premise taken out replaces the argument, and saving each field would
  replace it once per field. **A joint argument cut to one premise is
  warned about** (`narrowedTo` in `argumentForm.js`), under the
  Entails/Precludes picker: "One premise left: J7 alone would have to entail
  J10, a stronger claim than J7 and P6 made together." Easily made without
  meaning to by taking the others out; not a problem that stops the save,
  since one premise can be all an argument needs. In the text colour, the
  amber of `undermines` being unreadable on the light panel, and
  `aria-live`, so a screen reader hears it arrive. It was a dialog (`ReviseArgumentModal`) until
  the user asked for the premises to be edited where they are read. While it
  is open the header row only names the argument — its pill is disabled,
  since selecting rebuilds the panel under the editor — and the actions stand
  aside. On close the card takes the focus back itself, a cancel rebuilding
  nothing for `keep` to act on; where saving replaced the argument, `keep`
  hands it to the replacing argument's card. Not on History's past steps
  (`onReviseArgument` null there), where the card has no Revise at all.
- **The editor outlives its card** (`text_panel/cardEditing.js`), a
  relation's as an argument's. A selection made elsewhere — a node clicked on
  the graph — rebuilds the panel and moves the card, which is then a new card;
  held by the card, the editor went with it, unsaved changes and all. So
  `TextTab` holds which card is open, by its key (state, `useCardEditing`),
  and the editor's draft (a ref, `keepDraft` / `takeDraft`: it changes on
  every key, and as state it would redraw every card each time). The draft is
  the form, its undo history and the line the focus was in, which the next
  editor drawn puts the focus back on — only if the rebuild dropped it. The
  "Just added" card repeats an item that is also in its section; the editor
  stays on the copy it was opened on (`drawsEditor`, `addedCardKey`) and
  moves only when that copy goes. It closes when its item is no longer in the
  state, an undo having taken it. A dimmed card is not dimmed while it holds
  the editor. What the two editors share — the draft, the keys, the undo, the
  fields and footer — is `cardEditor.js` (`useCardEditor`) and
  `CardEditorParts.jsx`.
- **Ctrl/⌘+Z in the editor undoes the editor's last change**, Ctrl/⌘+Shift+Z
  or Ctrl+Y redoes, and the focus goes to the line undone. Never the
  process's undo (REState's handler stands aside for a key already
  `defaultPrevented`): nothing in the editor is a step until saved, and a step
  undone under it left it showing what the step had taken away. Typing into
  one field is one change until another field or another kind of change; a
  premise taken out, added or swapped, the inference turned, or a relation's
  type picked, is one each.
- **Confidence is set from the card**: a click on its value opens the three
  presets (`ConfidenceField`), and picking one is a step
  (`handleSetConfidence`). **A revision, here as in the Revise dialog**: the
  element is held otherwise than it was. It is marked revised and reinstated
  if it was withdrawn, as any revision is (`reviseElement` in `stateUtils`).
  **A rejected one stays rejected**, reason and all (`revisedStatus`): the
  revision refines what is denied and takes nothing back. Its Status field
  still says "Rejected" (`statusTag`), the rewording being on its
  previous-wording panel.
  **Only a change of wording records a previous wording**, on the history
  event and on the element. A revision of confidence alone records none, in
  either place, and the element keeps the wording an earlier rewording
  replaced. The card dates that wording by the step that replaced it
  (`lastRewordingRound`), and names a later revision in its Status field.
  The dialog used to record the current wording as "previous" on a
  confidence-only edit, so older files can carry two identical wordings. The
  card and the node tooltip show none that reads as the current one. History
  playback does not project confidence back (`asOfRound`), so a past step
  shows today's confidence.
- **A change made in place leaves a notice with an Undo** (`UndoNotice`, held
  in `REState`): rewording, confidence and explanations from a card, and
  withdrawing or reinstating an element, relation or argument. It belongs to
  the step it made (`notice.step`) and goes at any other — a later change, an
  undo, an edit that changed nothing — so its Undo can only take back the
  change it names. It stands across the top of the workspace, clear of the add
  bar, for eight seconds, held while the pointer or focus is on it. Its button
  is named "Undo: J1 reworded", the header's being "Undo"; e2e finds the
  header's with `exact: true`.
- **The withdrawal scores say when they are out of date**: the hook keeps the
  last answer while a new one loads (`updating` from `useWithdrawalDeltas`),
  and the card's "If withdrawn" reads "· updating…" over faded bars until it
  arrives. A failed request ends it as an answer does.
- **The pinned card is dragged by the strip across its top** (`MoveGrip` in
  `NodeTooltip.jsx`), not by its body, where a click rewords and a drag
  selects text. Arrow keys move it (Shift for four times as far), a
  double-click sends it back to its node, and it is held inside the window.
  `Graph` keeps the place (`cardPlace`) for every node pinned after, until sent
  back: a card moved out of the way is one the reader wants out of the way.
- **A stat is a caption over a value** (`StatField`), not a bordered chip. A
  chip has to carry its own name inside it — "Confidence: Moderate" — which
  spends the width twice and leaves a row of pills that all look alike to be
  read one at a time. With the names on their own line the values line up down
  the column and can be scanned without them. `MetaChip` is still right for a
  _set_ of short values, where the name belongs to the set: the ids a principle
  covers, a cluster's members. **Its border is the chip colour at a third only
  when that colour is a hex** — `C.dim` is `var(--c-dim)` and `var(--c-dim)55`
  is not a colour, so the declaration was dropped and the default chip had no
  border at all; those take `C.border` instead.
- **The fields are a grid, not a row** (`cardStats`), of `auto-fill` columns at
  a 22ch minimum — characters, so "Round 12 · Step 140" fits in any font; at
  110px the step was eaten by the ellipsis. Packed in a row, every field's position depends on the width
  of the text before it, so a column of cards had its origins and rounds in a
  different place on every line. Values are held to one ellipsised line for the
  same reason — a value that wraps moves the rows under it — which is why
  anything that might not fit passes `title`. `Covers` is the exception and
  takes `span={2}` with `wrap`: the ids _are_ the content, so that is the one
  field whose tail must not be eaten.
- **The details fold is one answer for the whole panel**, not one per card —
  `text_panel/cardDetails.js`, a module store on `storedPref` in the shape
  `tourWidth.js` uses, read by every card through `useCardDetails()`. The
  statement is what a reader scans a list for and the stats are what they look
  at once they have found one, so folding is them saying how they want to read
  the _list_; per card it took two dozen presses to mean it. It outlives the
  panel too, since leaving the text tab and coming back is not an instruction
  to unfold everything again. The region is hidden with `display` rather than
  unmounted. **So it is one switch, Card details, in ☰ → Text panel**, beside
  the panel's other settings, not one on every card: a per-card toggle that
  folded every card was the same switch two dozen times over. It was a
  "Details" button in the panel's own bar first, beside the search; that bar
  is ways around the list — section links, search — and this is how the cards
  are drawn, and hiding the bar (☰ → Section nav bar) took the button with it.
  The menu reads the store itself, so no prop carries it. **The selected
  card shows its details whatever the fold says**: selecting one is picking it
  out to look at, which is what the stats are for — and why a switch two
  clicks away is enough.
- **A revision is announced by the previous-wording panel, not by a stat.** Its
  heading carries the round ("Revised in round 4 · Previous wording"), so a
  `Status: Revised` field beside it would say the same thing twice. Every other
  event — withdrawn, rejected, reinstated — gets the `Status` field, coloured by
  the event. A revision that left no `previousText` behind, which hand-written
  and imported states allow, falls back to the field.
- **The withdrawal scores are bars** (`StatSection`, `DeltaBar`). The number is
  what a reader acts on, so it is written out and the bar is `aria-hidden`. The
  bar takes the graph hue and the number takes that hue's foreground tone
  (`C.supportsText`), the teal being illegible as type on the light panel.
- **Their scale is `utils/withdrawalScale.js`, and it is neither 0–1 nor a
  fixed maximum.** Withdrawing an element moves account by `(2D ± 1)/N²` — a
  few hundredths on any real process, and _smaller the larger the process gets_
  (the sample's own numbers are 0.014–0.048 for account and 0.052–0.172 for
  systematicity), so a 0–1 bar spent 95% of its width on unreachable ground.
  That `1/N²` is also why no fixed maximum serves: generous enough for a
  six-element process leaves a forty-element one flat. So the maximum is the
  smallest of `[0.05, 0.1, 0.2, 0.5, 1]` that holds every delta on screen,
  memoised in `TextTab` and handed to every card through the context — **one
  scale for the whole panel**, which is what makes the lengths a comparison
  between elements, the question the bars are actually asked. Quantised because
  an unrounded peer maximum redraws every bar on each recompute and always
  leaves one element at full width, which reads as a verdict; floored at 0.05 so
  a panel whose largest score moves by 0.002 shows empty tracks rather than full
  ones. The scale is named in each bar's `title`, there being no visible axis.
- **Which way is good news is said in words**: a delta is the score *without*
  the element minus the score now, so orange (+) means the position would
  score higher without it and teal (−) that it earns its place. Each bar's
  hover text says so, and the tour does; a caption at the top of the panel
  said it too and was dropped as a line spent on what the bars already say.
  **Two hover texts a row**: the bar and number say what the change means;
  the measure's name says what the measure is (`labelTitle`, from
  `SCORE_MEASURES`).
- **Z is "Achievement (Z)", never "Z-score"** — rethon's weighted sum of
  account, systematicity and faithfulness, not a statistical z-score.
  `constants/scoreMeasures.js` holds the four names and hover texts that the
  Simulate row, both score charts, History's button and the withdrawal bars
  share.
- **`data-stat` and `data-card="element"` are structural hooks, and the tests
  depend on them.** The e2e helpers used to find a card by climbing from a
  "Revise" button while the ancestor held one "Confidence:" label; the fold can
  now hide that label, so the climb ran to the whole list. `elementCardTexts`
  and the "↑ Top" overlap test query the card root directly.

## One tooltip

`components/Tooltip.jsx` is the app's only tooltip, and **nothing sets a DOM
`title`**. A native tooltip is a different box in a different font on a different
delay, it cannot be reached by a finger at all, and having both meant a disabled
run button was explained twice at once — the native box over the app's own. The
shared primitives take the hover text as a `title` _prop_ and render a `Tooltip`
with it (`MetaChip`, `StatField`, `DeltaBar`, `SectionHeader`'s add button), so
most call sites never mention it.

Two things to know before adding one:

- **A disabled control needs `wrap`.** A disabled button fires no mouse events,
  so a tooltip bound to it never opens — and "why can't I press this?" is
  exactly when it is wanted. `wrap` listens on a span around the child instead
  and leaves the child alone, which also means the child must carry its own
  accessible name. That is what the run buttons, the step button, the LLM
  modal's Test/Save and the sample-data checkbox pass. It is also why `title`
  survived beside a `Tooltip` on those buttons for so long: the native box was
  the only one that showed.
- **Tooltip names an icon-only trigger for free.** It sets `aria-label` from the
  text when the child has no visible text of its own and no label already. A
  trigger whose visible text is a symbol — `×`, `✕` — counts as text to it, so
  those keep their own `aria-label` beside the tooltip.
- **A trigger as wide as the window wants `atPointer`**, which opens the box
  where the pointer came to rest along it rather than over its middle. The
  collapsed add bar's strip is one: centred, its tooltip stood most of a
  screen from the pointer. Near the window's foot the box opens above its
  trigger (`ROOM_BELOW`), whatever the trigger.

A test cannot read a `title` any more: `components/tooltipTestUtils.js` has
`tooltipText(node)`, which hovers, waits out the delay and returns what the
portal says.

## The wide header

Two rows in every mode: the question, with the round and step beside it, then
the tabs. It is about 75px; the heading used to be "Reflective Equilibrium —
Round 3 · Step 7" over the topic on a line of its own, at about 94px.

- **The question is the `h1`**, the round and step a dimmer span inside it —
  e2e reads the step from the `h1`. The app's name was the heading, which the
  mark and the page title already say. The institute's logo is on the home
  page only (`ieit_logo.svg`, still in `public/`). `TopicLabel` is spans
  drawn as blocks so that it may sit in a heading.
- **Close round stands with Undo and Redo**, the three acting on the record
  of the process; it stood by the heading, apart from them. Undo is an icon,
  as Redo is, named "Undo" by `aria-label` — e2e finds it by that name.
- **One control height, `WIDE_CONTROL_HEIGHT` (30px)**, for every button in
  both rows (`wideBtn`), Close round included; the app's mark is 28px so it
  does not set the row's. `AppHeader.test.jsx` holds every button to it.
- **Two things were tried and dropped.** One row, with the title beside the
  tabs and Assist's sub-tabs on a row of their own: the title block sat
  half-aligned against the tabs, the Text/Graph/Focus switch was a smaller
  height than them, the sub-tabs ended up across the screen from Assist, and
  the graph moved down on entering Assist. A rail of tabs down the left edge was
  mocked up and saved about 50px of height for 88px of the graph's width; not
  built. Whatever comes next keeps one header height in every mode.

## The ☰ menu

**One list of settings, two menus.** `app_header/SettingsMenuItems.jsx` is
everything the wide header's ☰ holds — Home, Content, Model, Appearance, Text
panel, Session — and both headers render it. The narrow header used to carry a
copy of those rows, which is how a setting comes to exist on one width only.
`AppHeader.test.jsx` ("the narrow Settings view") compares the rows each offers.

**The narrow ☰ is navigation first** (`AppHeaderNarrow.jsx`), with the
settings one level down:

- **Its first view** holds what the wide header keeps *beside* its ☰, plus the
  views. A strip of four across the top — Settings, Undo, Redo, Tour — then
  Close round while offered, Start Workflow at the head of Assist, and the
  views as **tiles**, three to a line, the current one filled
  (`aria-current`). Simulate and Merge (merging another process in) are
  tiles in Analyze. One list of rows at a finger's height ran past the bottom
  of a phone.
- **Settings** swaps in `SettingsMenuItems` under a Back row: a list, since a
  switch reads best on a row. Switching views scrolls to the top and puts the
  focus on the row that leads back; closing the menu returns to the first view.
- **The tour opens either view.** A section's `menu: "settings"` (narrow only)
  opens it on Settings, where the wide ☰'s entries are at that width;
  `tourSections.test.js` holds every section ringing one of them to it.

**Session leads with Import and Export**, under one `data-tutorial="menu-files"`
wrapper, and the other ways in (Import from text, the merges) follow outside
it. The tour rings that wrapper on a phone, where the strip above its sheet is
about 230px; the whole group outgrew it once Import from text joined. A row
added to Session goes after the wrapper, not into it.

**Every tile name is one line.** A name that wraps pushes its icon up and its
last line through the border. So the Merge tile is "Merge" whether it runs the
file merge or, on the sample, the demo one — its tooltip says which — and the
Merge Elements view is **"Duplicates" on a tile** (`TILE_LABELS`), which also
stops it reading as a second Merge. The wide tab bar keeps "Merge Elements".
Their icons follow the same split: `MergeIcon` is the old two-circle Clusters
icon, and Clusters and Duplicates have icons of their own.

**The sizes follow the screen's height** — tiles, the strip and the workflow
row are `clamp()`s on `dvh`, steeper than a plain share of it — so the first
view fits without scrolling from an SE-sized 375×667, where they sit near their
floors, to a 390×844, where the tiles are about 96px against 57.
`e2e/responsive.spec.js` checks both sizes; a new row on that view has to fit
them. Every target is 44px or more, and the ☰ button is 44px square.

**The graph at phone width.** The opening fit, on the Graph and History tabs,
stops at `NARROW_FIT_MIN_ZOOM` (`utils/graphHelpers.js`), where the smallest id
is drawn at 10px — fitted whole, the sample's were 6–7px — and the rest is
panned to. The tour's sections that frame the whole graph keep the same floor
(`e2e/tour.spec.js` checks the last one); the fit button still frames
everything, having been asked to. The
legend folds behind one button (`Legend`'s `collapsible`), which counts what
the legend is hiding, since a folded filter still filters.

## Visualization conventions

Colorblind-safe palette. Two modules, and the split matters:

- `src/constants/colors.js` — everything that does **not** vary by mode: edges,
  states, surfaces, and the per-type _foreground_ tones (`C.judgment.text`, …).
- `src/constants/palettes.js` — the node **fills** and the label ink, which do.

Edges: teal (supports), orange (conflicts), amber (undermines);
green (entails) and rose (precludes), hollow arrowhead for the single-premise
forms and filled for the joint ones. Withdrawn: grey at 25% opacity; rejected:
rose at 35%.

### Viewing modes

Two palettes, resolved by `resolvePalette(accessible)` and reached in components
through `usePalette()` from `hooks/useTheme.js`. **Never import a node fill
directly** — a component holding a hex is a component that is wrong in one of the
modes. The theme is _not_ a parameter: the fills are the same on both grounds.

| Mode         | Judgment · Principle · Theory           | Ink           | Guarantee            |
| ------------ | --------------------------------------- | ------------- | -------------------- |
| `default`    | blue · violet · amber, pale → saturated | white, bold   | none — see below     |
| `accessible` | pale blue · pink · yellow               | black, normal | AAA (7:1) throughout |

**The default palette does not clear AA on its pale end, and that is a decision,
not a bug.** No single ink can serve that ramp: it runs from tints that want dark
type to tones that want light, crossing at ~0.183 relative luminance. White is
chosen for the saturated end, where the eye goes (5.2–5.7:1), and falls to
1.4–1.9:1 on the tints. Rather than compromise the palette, the compliant path is
offered as the **high-contrast mode** in the ☰ menu. `constants/palettes.test.js`
holds each palette to what it actually promises — don't "fix" the default one to
AA, and don't re-tone these fills to chase a ratio.

Weight follows the ink via `inkWeight()` — light ink bold, dark ink normal — so a
palette can't arrive with the wrong one.

The mode lives on `<html>` (`data-theme`, `data-contrast`) — that is the single
source of truth, and `useTheme` reads it rather than mirroring it.
**Until the reader picks a theme, the page takes their system's**
(`prefers-color-scheme`): the boot script in `index.html` sets `data-theme`
before the first paint, and `useTheme` follows a change while nothing is
stored. The toggle stores the choice, which then wins. Playwright's browsers
report light, so `playwright.config.js` pins the suite to dark, the theme it
was written against; the preference's own tests in `home.spec.js` set theirs.

Two things deliberately do _not_ use `palette.ink`: the graph's `+J/+P/+T`
buttons and the questionnaire card's button. They are HTML, where axe enforces AA
in the e2e audit, so they take `inkOn(fill)` instead. The nodes are the exception
to AA; a button generally is not — the add buttons are the exception, and are
marked as such; see the ink note further down.

**The text panel's id badge is a node.** `useTextTabData` gives it
`typeTokens(type, palette).high` and `inkOn()` of that — the same two lines
`Graph.jsx` uses for the `+J/+P/+T` buttons — so a `P` badge and a principle node
are one colour in whichever mode is in force. It was a chip tinted with the
node's `stroke` and written in `typeTokens(type).text`, and that ink is a CSS
variable that varies by theme but **not** by contrast mode: in high-contrast the
tint moved to the accessible ramp and the ink stayed on the default one, so a
magenta node wore a violet badge. A tint cannot be fixed in place, either — its
ink has to read against the _panel_, and neither ramp holds a tone dark enough to
do that on the light one, which is why the badge is filled rather than re-tinted.

**Any button on a filled ground asks for its ink rather than naming one.** What
it asks is settled by whether the fill is a graph colour the reader is meant to
recognise. A one-off fill asks `inkOn(fill)`, which picks whichever of the two
inks reads on it; a control wearing a graph constant takes `palette.ink` and
`inkWeight()` of it, which is how the mode's own ink follows the colour. Either
way the _fill_ is untouched — re-toning one to chase a ratio is the thing that is
forbidden.

**Every add button is one button** — which since the bar became the app's only
add form is one button in the literal sense: `AddBar`'s submit, whichever of its
tabs is lit. It wears `C.supports` and the palette's ink on it: white and bold in
the default mode, black and unweighted in high-contrast, exactly as an assist
tab's header badge is written. Adding a judgment from an assist tab is the same
act as adding one from the bar, and the two looked like different acts while the
assist tabs had panels that coloured their own.

White on that teal is 2.43:1 in the default mode, taken knowingly and by the same
reasoning as the node ramp: judged by eye there, compliant in high-contrast, where
the pair clears AAA. So the bar's filled buttons carry `ACCENT_MARKER`
(`data-accent="graph"`, in `addPanelShared.js`), the editor and assist audits pass
`ignoreGraphAccents` — default mode only, as everywhere — and the high-contrast
e2e test picks them up for free, since it walks exactly that attribute.
`AddBar.test.jsx` pins the fill, the ink and the weight per mode, which
is what stops a hex being written back in; it has been written in by hand once in
each direction already.

### Groups

User-defined boxes around nodes, collapsible to one node each. State lives in
`state.groups`; the domain note is in the root `CLAUDE.md`.

- `utils/groupUtils.js` — the pure half. `projectGroups()` is the whole feature:
  it rewrites the visible elements, relations and positions so a collapsed group
  is one node. Everything that draws the graph consumes its output — `Graph.jsx`
  and `generateSVG.js` alike, so a downloaded graph is the graph on screen.
- **A group is not a fourth element type.** It has no type ramp and no
  confidence, so it takes no palette fill: the disc is `C.panel` inside a `C.dim`
  outline, the app's own "this is a container" pairing. Ask `elementRadius(el)`
  rather than `nodeRadius(el.type, el.confidence)` — that pair is exactly what a
  group node lacks.
- **Re-pointed edges are copies.** Selection compares relations by identity, so
  `projectGroups` returns a `relSource` map back to the relation held in state,
  which `Graph.jsx` passes to `useGraphClick` as `toSourceRel`. Relations it had
  no reason to rewrite are the very objects passed in — don't "simplify" that
  into copying them all.
- Identity is drawn in SVG (the hull, the disc, the name); the _actions_ are HTML
  buttons in `graphs_shared/GroupChips.jsx`, so they get a tab stop and a name.
- The layout knows about groups: `useStablePositions` pulls members together and
  packs collapsed ones tighter. The History tab deliberately does not collapse —
  playback is about the process, not about how the user has filed it.

**Two ways in, and they mean different things.** `createGroup` takes a canvas
selection, which is a vague instruction — "these belong together" — so it folds
into whatever group the selection already touches, which is what makes "pick a
node and a member, then Group" read as _adding_ to that group. `upsertGroup`
takes the dialog's list, which is exact: an element ticked there _moves_ out of
the group that had it, and a group left under two members is dissolved.

**Where the feature announces itself.** A canvas gives no hint that a modifier
key does anything, so grouping is reachable three ways: `+ Grp` in the graph
toolbar, the `+` on the text panel's Groups section — which renders even at zero,
carrying the prose that explains the feature — and the `Group` button on the
ctrl+click selection bar. `GroupModal` is the single dialog behind the first two
and behind every chip's pencil; it does name and membership together, because
those are the only two things a group is.

**The panel is not decoration.** A collapsed group's members are by design what
the canvas cannot show, and `text_panel/TextTabGroupSection.jsx` is the one place
they stay spelled out — hence the per-member "×" there, and the Expand/Edit/
Ungroup handles matching the canvas chips. Every element card also carries a
`Group: …` tag, so the panel never looks like it disagrees with a canvas that is
not drawing it.

**A group can be selected, exactly as an element can** — from its disc, from
inside an expanded group's box, from the panel's group chip, or from an element's
group tag. Selection is still one id, so `selectionIds()` is what turns that id
into what it covers: the group's node _and_ its members. Both `Graph.jsx` and
`useTextTabData.js` highlight from it, which is what keeps them agreeing.
Reading the id literally is what left a selected group showing "G1" over an
empty card, since neither surface holds anything by that name.

**Two rules the canvas depends on.** Clicking a collapsed group _opens_ it — a
group is a lid, and it re-asserts the selection rather than toggling it, because
the thing clicked is about to be replaced by the members underneath. And chips
are drawn for the selected group only: one over every group turned the canvas
into a row of toolbars. So opening a group keeps hold of it (the handle to close
it again has to stay under the hand), `handleSaveGroup` keeps hold of what it
saved, and **closing one lets go** — putting a group away and leaving its
toolbar floating over the result is the clutter collapsing was asked to remove.

**`onSelect` and `onSelectRel` are not independent.** `useREActions` couples
them: each clears the other's selection. A handler that calls both in sequence
therefore has its second updater run against state the first already blanked —
which is how letting go of a group by clicking its box came to re-select it
instead. Test harnesses must couple them the same way or they will not see it.

### Confidence

Reads two ways, and does **not** fade the node: it tints the fill (`low` → `high`)
and, mainly, scales the radius — 65%–120% of base, so a confident element has
~3.4× the area of a tentative one. The 65% floor is set by the label, being the
smallest node that still contains a three-character id at 11px bold. Opacity is
reserved for _state_: dimmed by a selection elsewhere, withdrawn, rejected.

Selection follows the user's pointer only: clicking a node or a text card. Actions
taken on an element (revising, withdrawing) deliberately leave it alone, since
selection dims the rest of the graph.

Tabs: Graph (D3 force-directed), Text, History (slider, 1s a step at 1×, shared with Simulate). Node positions stable via shared force simulation on all elements including withdrawn.

**A resize moves the layout; it does not redo it.** `useStablePositions` shifts
every node by the move of the centre and re-aims the centring forces, without
reheating the simulation. It used to restart at full heat on any size change
`useCoarseDims` let through — going full screen is one — and every node spent
seconds on the move for a layout whose shape nothing had asked to change. Only
elements, relations or groups changing re-run it.

### The keyboard

**The canvas is pointer-only, and the text panel is the keyboard's way in.**
Growing a card and showing what an edge says answer a pointer or a finger, and
nothing on the canvas takes the focus. Everything they offer is in the text
panel — every statement whole, every relation with its explanation — so that
panel has to work without a mouse, and `e2e/a11y.spec.js` ("the text panel can
be worked by keyboard alone") walks it: search, fold a section, select a
relation and an element, walk the cards, open Revise, Tab, Escape.

**The cards are one list** (`text_panel/cardFocus.js`): one Tab stop, the
arrows — ← and → the same as ↑ and ↓, the list having one dimension — and
Home/End from card to card, Page Down/Up from section to section. On a card, **Enter** (or F2) opens its statement —
a relation's editor at its explanation, an argument's at its first premise —
for rewording, and Enter or Escape there hands the focus back to the card. **Space selects**. **Delete** (or Backspace) withdraws or reinstates — on an element, withholds or accepts — and **R** rejects an element, or accepts it again. A card's own
controls are tabbed to from that card only. Each card had been four or five
Tab stops, and the thirtieth over a hundred presses away.

- **An arrow opens a folded section it reaches**, rather than skipping what
  that section holds. ↓ from the last judgment, with Principles folded,
  unfolds Principles and goes to its first card. ↑ goes to a section's last
  card. Each card section in `SectionListing` carries `data-card-section`, and
  `data-folded` when it is folded over at least one card. An empty section is
  passed over, there being nothing to open it for. `foldedOnTheWay` finds the
  nearest such section between the card and the next one, and `onUnfold`,
  from `TextTab`, opens it. The focus goes in on the render that opening
  brings and on no later one.
- **Page Down and Page Up go a section at a time** (`sectionJump`): Page
  Down to the next section's first card, Page Up to the start of the
  section, then to the previous one's. The arrows alone took dozens of presses
  to get from the judgments to the arguments. A folded section is opened and
  entered at its first card, either way; an empty one is passed over; past
  the last section or before the first, the list's last or first card. The
  section's heading is brought to the top of the panel (`goTo`), since
  focusing scrolls only as far as the card, which going down leaves at the
  bottom edge. **Every part of the panel holding cards is a section**
  (`data-card-section`): the type sections, "Just added", and the
  highlighted view's parts — the selection, its neighbours, its relations and
  the rest — which were bare headings over cards until then, and are now
  wrapped like the type sections, their sticky headings with them.
- **Delete or Backspace is the card's Withdraw or Reinstate button**
  (`onRemove` in `cardKeyDown`), whichever the card shows — on an element's
  card, Withhold or Accept, a rejected one being accepted: an element's
  asks for its reason in the same dialog, a relation's or an argument's is
  made at once (the whole argument), and the undo notice comes as it does
  for the buttons. Backspace because a Mac keyboard's Delete key sends it.
  **R rejects an element**, through the same dialog, **or accepts it again
  if it is rejected** (`onReject`, `stateKeysFor` in `elementStates.js`);
  not with Ctrl, ⌘ or Alt, Ctrl/⌘+R being the browser's reload. Only on the card itself, so a field or an open editor keeps both
  keys. **Where that takes the card out of the list** — withdrawn items
  hidden from the legend — the focus goes to the card that was next to it,
  or the one before the last (`keep(key, { orNeighbour: true })`), rather
  than to the page. The list holds on to that through a dialog the card
  opened, since the change comes when it closes.
- **Every change is said to a screen reader**, through one polite live
  region (`LiveRegion`, mounted empty with `REState` and only its words
  changing — a region that arrives holding its text is one most screen
  readers never announce). A change made with the keyboard lands where the
  reader is not: Delete hands the focus to the next card, Ctrl+Z changes a
  list and a graph the focus is nowhere near. **What it says is read off the
  state** (`useStepAnnouncer`, `utils/stepAnnouncement.js`), so the add bar,
  an assist tab's Accept and a card are all covered without each handler
  speaking. **Briefly**, since it is said after every change: a new step is
  the undo notice's words where it left one ("J3 withdrawn"), else its log
  entry made brief (`brief` — the first sentence, without "by the user" or
  where it was done: "J3 added"). **No undo hint**: "Undo with Command+Z"
  after every change was dropped as noise, Ctrl/⌘+Z being the one shortcut a
  screen reader user can be counted on to know. Undo and redo name the step
  in the words it was said in ("Undone: J3 withdrawn"; the hook keeps them by
  step, since a notice can say what its log entry does not — the log names a
  withdrawn argument by its internal id), and say which they are as they are
  pressed (`mark`), only when there is something to undo or redo, or the
  next change would be told as one. A round closed is said as one, by
  hand or by the workflow. An import or a jump of more than a step says
  nothing. **The undo notice is no live region any more**: it was a
  `role="status"` mounted with its text, and its Undo and Dismiss were read
  with it.
- **Groups and Coherence are in the list too**, each a section
  (`data-card-section` "groups" and "coherence", `data-folded` as the type
  sections), so the arrows and Page Down/Up reach them. **A group is a card**
  (`grp:G1`): Space selects it, Enter or F2 opens its dialog, its name ringed
  as an element's badge is. Its Expand, Edit and Ungroup, and its members, are
  tabbed to from it. No Delete: Ungroup is undone by the header's Undo, not a
  notice, and takes the name with it. **Coherence reads a rejected element as
  its negation** (root `CLAUDE.md`, "Three attitudes"): support or entailment
  from a held element into one is listed with the tensions, marked
  "(rejected)", and Possible support names withheld elements only.
  **Every line of Coherence is a card**
  (`FindingCard`, named with its kind: "Tension: J1 conflicts P1"), and Space
  selects what it is about — a tension's or possible support's relation, an
  orphan's element (`coherenceFindings` in `utils/coherence.js` carries it
  beside the text, the relation as held, since selection compares by
  identity). The section is shown with a selection too, so the line stays put
  for the next Space. Cross-cluster tensions select their relation; a merge
  candidate selects nothing, and nor does a cluster, which is a card with its
  members tabbed to. A finding has no badge, so the keyboard's mark is an
  outline round its line (`.finding-card`); a cluster's goes on its chip
  (`data-card-mark`). **A member's badge on a group's or cluster's card**
  (`Badge`'s `member`) selects the element as before, and the focus then goes
  to the element's own card at the top (`keep` with `move`); it is not the
  card's select button. And where the card the focus was kept for is gone
  after the rebuild — a group selected, the panel then showing its members —
  the focus goes to the list's stop rather than the page.
- **Ctrl/⌘+F goes to the search, once nothing is selected** (REState's key
  handler, `data-panel-search` on the box): Escape lets go of the selection
  first. Selected, the key is the browser's find, so the shortcut never pulls
  the reader out of a card they picked; so it is from inside a field, and
  where the search is not on screen (full screen, another tab). From the box,
  ↓ or Enter goes to the first card the search found, and Escape clears the
  search, then, pressed again, goes back to the card the reader came from —
  the list's Tab stop (`onLeave` on `NavBar`). Escape is the panel's own
  there, the browser clearing a search field on it in some and not others.
- **Enter edits without selecting.** Selection cannot follow the focus, as it
  does in most listboxes: selecting rebuilds the panel around the selection
  and reorders it, so walking with the arrows would reshuffle the list under
  the reader. So Space is a separate choice.
- **The focus survives the rebuild.** Selecting unmounts whatever had the
  focus, a badge pressed with Enter included, and the focus used to drop to
  the page. Now `keep(key)` notes the card's `data-card-key` before the
  rebuild, and the list puts the focus back on that card after it, wherever
  the card has gone. It does so only if the focus was dropped: a reader who
  has moved on keeps the focus where they put it.
- **A click that selects a card hands it the focus** (`cardClick`): a click
  on its badge, or on a relation's or argument's row (`data-card-row`). So
  Enter rewords it next, as after Space. Left on the badge, the focus made
  Enter press the badge again, which took the selection away. A card focused
  from a pointer shows no keyboard mark, because `:focus-visible` follows the
  last input.
- **The Tab order is set on the DOM**, after every render: `applyRovingFocus`
  sets each card's `tabindex` and parks every control in a non-stop card at
  -1. A control's own `tabindex` is kept in `data-roving-tabindex` meanwhile.
  So a control added to a card later is covered without knowing about any of
  this. The spec's "every interactive control is reachable by keyboard" leaves
  out what is inside a card for that reason, and checks instead that every
  card is in the list with exactly one stop.
- **The focus is marked on the badge, and nothing on the card moves**
  (`.text-card:focus-visible [data-card-select]` in `index.css`). It is a 2px
  ring standing 3px off the card's one select button: the badge on an
  element card, the row's select button on a relation or argument card. The
  ring is in that button's own colour (`--select-ring`, set where the button
  is drawn). An outline takes no room. **Selection is the same ring**: the
  selected badge's ring used to be a 2px shadow tight to it, in its own
  border colour, which read as a slightly larger badge. One look serves
  both. The focus needs a mark of its own only while the arrows are on a
  card other than the selected one, and there the selected card is told
  apart by its place, heading the list with its details open. That also
  makes a card selected with Space look the same as one selected by a click.
- **Three marks on the whole card were tried and dropped.** A browser outline
  drew a square black box across the rule and the type bar, in a list made
  of rows rather than boxes. A rounded ring in the card's colour needs room
  above the badge, which sits on the card's top edge, while the type bar
  runs from that edge to the rule. So the ring and the bar never lined up:
  either a second left edge beside the bar, or a bar that grew and shrank
  from card to card. A tint read as text selected for copying. The user
  chose the badge, on the condition that nothing on the card moves.
- **"Add an explanation" does not appear on the focused card**, only under
  the pointer or on the selected card. It adds a line, so the arrows would
  grow and shrink every card they passed, and Enter opens the field
  without it.
- **The mark is for the keyboard only**: a click into a card focuses it as
  well, and needs no mark.
- **The graph's pinned card is not in a list.** It is the same `ElementCard`,
  but it is outside the panel, so it takes no focus itself and its controls
  are tabbed to as before.

What the first walk found, and what fixed it:

- **A section folds by a button** (`SectionHeader`, `aria-expanded`), beside
  its "+" rather than around it. It was the header's click, on a div.
- **A relation row is selected by a button** (`LinkPill`, the type between its
  ends, `aria-pressed`, named "Select relation: J1 supports P1"). The row was a
  clickable div; its end badges were buttons that said "Select J1" and, their
  click bubbling, selected the relation — so they are `inert` in a row now.
  **A row never selected anything, mouse or keyboard**: its handler called
  `onSelect(() => null)` after `onSelectRel`, and the two are coupled
  (`useREActions`), so the second cleared what the first had set. Unit tests
  missed it because their harness setters were independent.
- **Every dialog is a dialog** (`ModalShell`, which all add, edit and withdraw
  forms are): announced, focused on opening, Tab kept inside, Escape to close,
  focus handed back to what opened it. It had none of that.
- **The search box is named and shows its focus**; it had `outline: none`.

The spec's catch-all — nothing showing a pointer that neither takes the focus
nor holds something that does — would not have found the first two: both held
_a_ button, just not one that did their job. The walk's explicit steps did.

### Search, on the graph

The text panel's search also lights up the graph: what it does not find fades
by the selection's own fade, so a search reads as a selection made by typing.
**The graph lights exactly what the panel lists** — an edge by the panel's test
for a relation, asked of the relation held in state, and not merely for having
a found element at one end, which lit edges the panel did not list. In the card
view the words it found are marked on the card (`SearchMarks` — underlined in
the panel mark's teal, not bolded: a card is sized to its text, and bold runs
wider).

- **`REState` holds the query**, passing it to the panel (`search`/`onSearch`;
  `TextTab` keeps its own when given none) and to the graph.
- **Only while the panel is on screen.** Full screen hides the search box, and
  a graph still filtered by a query nobody can see or clear would look broken.
- **The panel's own tests** (`matchesSearch`, `matchesSearchRel`), so the two
  cannot disagree about what matches; `searchFinds`, beside them in
  `utils/textTabHelpers.js`, applies the first to what the canvas draws, a
  collapsed group being found through its members.

### Following the selection

An element or relation selected while not wholly on the Graph tab's canvas —
picked in the text panel, most often — is **glided to** (`usePanGlide` in
`hooks/useViewGlide.js`), at the zoom the reader has; `prefers-reduced-motion`
jumps. A relation is its ends, and a joint argument's step is the whole
argument, every premise and the conclusion (`relationEnds` in `Graph.jsx`),
since that is what lights up. **The whole node counts**, card and all, and the strip down the right
edge under the add and zoom buttons does not count as visible: testing the
centre left a statement card standing half off the edge. One that is lost, or
too big to show whole, is centred; one that is only cut off moves just far
enough to be whole, which also applies to a click on a half-hidden node. The
card a click pins moves with the view (`glideTo`'s `onMove`), being placed in
page coordinates. A pointer, the wheel or the fit button takes the
view over mid-glide and keeps it. Two guards: it acts on a _change_ of
selection only, not on the graph mounting with one (the opening fit has the
view then), and a selection arriving in the same render as the tour's `focus`
does not glide — the tour selects and frames together, and its framing wins.

**Double-click** is Revise on a node and fit on the background (the fit
button's other way in, on the History and Cluster canvases too). A double-click
is two clicks first, which select the node and let it go; the handler selects it
again and shuts the card they pinned, so the dialog opens over a held node that
stays held. **Escape** clears the selection — and with it a ctrl+click chain and
the pinned card — from the handler beside undo in `REState`; a dialog or an open
dropdown stops its own Escape, and the tour's closes the tour instead.

### An edge's explanation

Relations carry an `explanation` the graph used to draw nowhere. On the Graph
and History tabs, **a mouse over an edge — or a tap on one — shows a box** (`RelationLabel`)
with the relation's type and its explanation, anchored at the edge's midpoint or
at a joint argument's junction, which gathers its premises' distinct
explanations. In both views, not only the statement view: an explanation is
worth reading whether or not the statements are shown. Nothing over a node,
which answers for itself, and nothing mid-pan.

- **One hit test for click, hover and tap**: `relationAt` in `graphHelpers.js`,
  lifted out of `useGraphClick`'s click handler. Joint arguments have no hover area of their
  own, so a hover on the drawn edges could not have found them; asking the
  geometry does, and the three cannot disagree about which edge is under the
  pointer.
- **Held at one size on screen** by scaling against the zoom: a box zoomed out
  with the graph would be illegible exactly when the graph is too small to
  follow without it. Outlined in the edge's colour, written in the text
  colours — the relation colours are not all legible as type.
- **The state changes only when the edge does** (`useShownRelation`, which
  both tabs use), so a pointer moving
  along one re-renders nothing; the box is drawn only while its relation still
  is. Type names come from `RELATION_LABELS`, which the legend reads too.
- **The History tab too**, by the same test — `relationAt` is a plain function
  in `graphHelpers.js`, which `useGraphClick` and `HistoryTab` both ask. There
  the box carries the wording the round being played gave the relation
  (`asOfRound`), and a relation not yet added, drawn invisible, says nothing.

### Statement view

The card-icon switch above the zoom buttons (`StatementToggle`,
`StatementCardIcon` — not "Aa", which is the font setting's) draws each element
as a **card**: the
node at its usual size as a badge on the left, the wording beside it.
`hooks/useStatementView.js` is the state and wiring, `utils/statementCards.js`
the geometry. The Graph and History tabs, by the one switch; the Cluster tab and
the text panel do not follow it.

**In the History tab** the cards carry the wording each element had in the
round being played (`asOfRound`), so playback shows statements being revised.
They are laid out at each card's **largest wording over the whole process**
(`widestCard`, passed as `layoutCardOf`), so the layout holds still through
playback: laid out by the round's own wording, every revision would push the
cards about afresh. That is also why the overlap pass is keyed on the boxes it
lays out rather than on the wording. Growing on hover and tap is the Graph
tab's, from the same hook (`hooks/useCardGrowth.js`, `cardAt` for this canvas's
taps, having no `useGraphClick`); a card not yet added, drawn invisible, answers
neither.

**The switch is a module store** (`utils/statementViewSetting.js`, remembered
per browser), because **the Markdown export's graph follows it** — the one view
setting it does follow. "The graph as you left it" drawn as nodes when the
reader left it as cards would not be that; the palette, by contrast, is how a
reader sees the graph, not what it says, and the export keeps ignoring it.
`REState` reads the switch when Export is pressed and passes `{ statements }` to
`buildMarkdown`, whose graph section lays the cards out afresh with
`statementGraph` — the canvas's own spread and push, without the warm start,
there being no earlier frame. The cluster diagrams stay nodes, as the Clusters
tab does. A separate "download this view" button came first and was dropped:
two exports of one graph that disagreed was the problem, not the solution.

`generateGraphSVG` draws a card for any element carrying `card`, fills under
the edges as on the canvas, and names the page font the cards were measured in.
**Each line is held to its measured width** (`textLength` from the card's
`widths`, `lengthAdjust="spacingAndGlyphs"`), so the text fits its box in
whatever font the file is opened with — naming the font alone left it to
overflow on a machine without it. Glyphs as well as spacing, so a wider font is
squeezed a little rather than overlapping its own letters. The canvas needs
none of this: it draws in the font it measured in. Attribute values go
through `escAttr`, since a font list read off the page quotes its multi-word
names. **Every relation type has an arrowhead** — hollow for `entails` and
`precludes`, filled for the rest, as on the canvas; the four inferential types
used to have none. Heads are in user space (10 × 10px whatever the line width)
and anchored at their base, where `arrowGeometry` ends the line, so the tip
lands on the border.

- **A card, not a node with a label under it.** The first version hung the text
  under an enlarged node, and two objects per element was the mess. The badge
  keeps shape for type and size and fill for confidence, so nothing the node
  said is lost. Text does not fit _inside_ a node at any readable size.
- **Everything reads the card off a display copy** (`card` on the element, never
  on state). Edges meet it at its border through `boundaryDistance`, clicks
  land on it through `hitsElement` — ask those rather than `elementRadius`
  wherever an edge or a pointer meets a node. The rings (`NodeRing`,
  `PulseRing`) and the off-screen arrows take the box too.
- **Measured before it is drawn**, because edges need the border before
  anything is laid out: `utils/textWidth.js` measures on an `OffscreenCanvas`
  in the font the SVG text inherits (the reader's, from ☰ → Font — the hook
  watches `<html>`'s style for a change), and lines wrap by that width. An
  estimate at monospace widths came first and put the last characters on the
  border, the canvas's monospace running wider than assumed. The estimate
  survives only where nothing can measure: jsdom, so the tests.
- **Switching glides** (`hooks/useViewGlide.js`, ~320ms, eased — the statement
  view marks its departure with `depart()` at the press): every element from
  where it stood to where it is going, and pan and zoom to the new framing with
  them, so the reader follows each node to its card and back. The shapes swap
  at once; the places move. The departure is taken **at the press**, since by
  the effect that runs after it the new view's positions are already the
  answer. `prefers-reduced-motion` gets the jump instead, and so do the tests
  that look at where things land — they stub `matchMedia`; "gliding between
  views" drives frames by hand. Progress is clamped at 0, a frame's timestamp
  being able to precede the glide's start.
- **Zoomed far out, cards go one line deep** (`compactMaxLines`), below 30%
  and back above 36% — the gap is so a zoom resting near the line does not
  flicker. At 30% the 14px text is about 4px on screen, and four lines of it
  only cover the canvas. It started at 45%, which is about where the fitted
  view of a few dozen elements opens — so the graph's first view was one line
  a card, at a size still read. **Laid out full size regardless**: `useStatementView`
  keeps `cardedEls` for the layout and draws `drawnEls`, so zooming never
  rearranges the graph — compact cards simply stand further apart.
- **Room comes from the settled layout, not a new one.** Positions are spread
  1.5× about their centroid, then only overlapping cards are pushed apart,
  connected ones to a wider gap so the edge between them has length. The
  arrangement the reader knows survives the switch both ways.
- **Cards are remembered** (`statementCard`), by type, confidence, wording,
  line limit and measurer, and frozen — the canvases ask for every element's on
  every render, which while the layout settles is every tick. A variant is a
  copy (`{ ...card, hovered: true }`), never an edit.
- **The pass parts a pair by 1.5× the overlap** (`PUSH`, ¾ each), not exactly:
  parted exactly, a chain of cards nudged its neighbours back into contact and
  the pass crept — 30 cards at the canvas's density still overlapping after its
  200 passes. From 60 cards it compares only neighbours on a grid rebuilt each
  pass (`nearPairs`); below, every pair, so small graphs lay out as they did.
  It clears anything the force layout hands it; a true pile of wide cards in a
  small patch it does not, and does not need to.
- **That pass must stay continuous** (`nextStatementLayout`). Run afresh on every
  simulation tick, it turned a sub-pixel settle into a minute of jiggling, since
  a tiny shift can flip which way a pair is pushed. So moves under 2px are not
  passed on, and a run starts from the last result shifted by how far each node
  moved. It starts afresh only when the cards or links change.
- **A withdrawn or rejected card stays readable.** Nodes fade whole for their
  state; a card faded whole left its wording all but illegible, and reading it
  is the view's point. So `graphNodeVisuals` hands a card its state as `fade`
  and keeps `opacity` for a selection's dimming: badge and outline fade (grey or
  rose, id struck through), the wording turns `C.dim` at full strength, the
  background stays opaque. The export draws them the same way.
- **The fill is drawn under the edges** (`CardBackground`), the outline, badge
  and text over them, with a halo on the text. An opaque card over the edges hid
  every edge behind it; a translucent one only half-hid them.
- **A hovered card grows to its whole statement** (`expandedCard`), when four
  lines cut it short. **The card itself grows** — `Graph` swaps the grown copy
  in for it and moves it last so it is drawn over its neighbours. A first
  version laid a second card over the selected one, which doubled every border
  and tied reading a statement to selecting it, which dims the rest of the
  graph. It grows from its own top-left corner with the badge and first lines
  left in place, fills itself, and stays **out of the layout** — a card that
  pushed its neighbours aside whenever the pointer crossed it would reshuffle
  the graph under the reader. `useGraphClick` asks it first (`overlay`), so a
  click on its grown part is a click on it and not on what it covers. Hovering
  a card opens no hover card; the details that one carried are on the card a
  click pins. **On a phone a tap grows it** (`onTap` in `useGraphClick`; a tap
  elsewhere lets it go), and the card's own mouse handlers stand down while the
  last real pointer was a finger (`lastPointer` in `hooks/useCardGrowth.js`,
  shared with the History tab, from pointer events, which the
  mouse a browser emulates after a tap does not raise). That emulation is
  unreliable enough to shrink a grown card at once — in Chromium it replays a
  move to wherever the mouse last was. A leave is also ignored while the pointer
  is still over the card's outline: growing moves the card to the end of the
  drawing, and moving a node under the pointer is reported as leaving it.
  `e2e/statement-cards.spec.js` covers both under the `mobile` project. The
  card a click pins, where one is pinned (see "Text panel cards"), is the text
  panel's whole element card, statement included — it used to leave the statement out here, the canvas card already
  showing it, but a selection shows the same card wherever it is made (see
  "Text panel cards"). **Every hovered card answers with a heavier border** (`hovered`
  on the card, 2.5px against 1.5), grown or not: one whose statement already
  fits used to do nothing at all under the pointer.

## Panels the reader sizes

Two things in the wide layout are dragged rather than styled, and both remember
where they were left (`utils/storedPref.js` — localStorage that cannot throw,
since private-mode Safari denies it outright).

**The central divider** — `hooks/useSplitRatio.js`. **The ratio is the line's
position from the left edge of the row.** Analyze reads text-then-graph, an
assist tab anchors its own panel left and puts the companion right of it, and
**the left panel is the fixed one in both**: `panelWidth` goes on it, the right
one takes what is left with `flex: 1`, and the line sits on the divider's left
edge. Fixing the right panel on an assist tab — as it once did — put the line
at `100% − (1 − r)` there and `r` in analyze mode, and it visibly shifted on
every change of mode.

**The graph is one element for both modes** (`graphPanel` in `REState`),
right of the divider in the same slot of the row, so moving between an analyze
tab and an assist tab keeps the same canvas mounted. As two elements, one per
mode, every such change remounted it — pan and zoom reset, the view re-fitted,
and the graph flashed. The text panel, by contrast, takes a slot on each side,
so the keyboard reaches things in the order they are drawn.

Three things hang together and must stay that way. The divider **is** the
boundary: neither panel draws a border on the edge they share, or there are two
lines twelve pixels apart. It **replaces** the row's flex gap rather than sitting
in one (`gap: showDivider ? 0 : 12`), so a target wide enough to hit costs the
panels nothing. And `graphW` — which feeds the force simulation, not the CSS —
follows the ratio: a canvas centring its nodes for half a row it no longer has
puts them off-screen. `useCoarseDims` is what keeps that from re-laying-out the
graph on every frame of a drag.

**The add bar's two edges** — `hooks/useAddBarSize.js`, sizes in px on both axes,
top edge and right edge plus the corner. The phone sheet passes `enabled: false`:
there the bar is already most of the screen.

**Minimised is the third thing that hook stores**, with the height and the width
because all three are one reader saying how much of the window the bar may have.
Dragging it to its floor is not the same answer — the floor still leaves a bar,
and someone reading a graph wants the strip gone rather than short. It survives a
tab change and a reload; a bar that came back on its own would not be worth
folding away. Two rules the collapsed strip is built on: it **hides the bar
without clearing it**, so a half-written statement is still there on the way back;
and the strip is **one target**, the whole line being the button rather than a
24px chevron on a line. **It shows the ▴ alone**: "Show add bar · element"
beside it said in words what the chevron in the corner says. Having no words,
it takes its name from an `aria-label` ("Show add bar · element"), the chevron
being `aria-hidden`; the lit tab rides in the name and the tooltip, since which
form is folded away is what decides whether to open it.

**The bar is sized by its contents between two bounds, and the dragged height is
the floor rather than the size.** Its controls grow — an argument taking on
premises wraps its row two and three deep — and a bar pinned to a height its own
contents have outgrown clips them, which is how the text field came to be
squeezed out from under them. So the bar carries **no height at all** — an auto
height on a column is the height of what is in it — floored by the dragged
height (or the stylesheet's `ADD_BAR_MIN_HEIGHT`) and capped by `HEIGHT_CAP`;
past the content the top edge moves up, and past the cap the bar scrolls. Which
also means a bar that _opens_ taller than the floor is one carrying a dragged
height, not a layout fault: double-clicking the top edge gives it back.

`height: max-content` says the same thing and was tried first. Don't: one engine
drew the bar at twice its contents from a standing start. `overflow-x: clip`
reads better than the `hidden` beside it too — `clip` is not a scroll port,
which is the point — and the same engine dropped it as unknown, which leaves the
axis scrolling and is the one thing the line is there to stop. Both are stated
the boring way now.

**Being a scroll container is why the fields are stretched rather than 100%
wide.** The bar has to be one, for the case where its controls outgrow it — and
that makes a field half a pixel too wide a horizontal scrollbar across the foot
of the window. A percentage of a fractional content box is exactly how that half
pixel arrives, and WebKit rounds it the wrong way; a stretched flex item is
exact. `alignSelf: "stretch"`, never `width: "100%"`, on anything filling one of
these panels — and `overflow-x: hidden` on the field itself, since a textarea
wraps and so has no legitimate use for a horizontal scroll port, while its
default `auto` will paint one for a fraction of a pixel. A viewport of an odd
width — any scaled display — is where that fraction comes from.

**Both bounds, and the floor takes the cap too.** In CSS a minimum wins over a
maximum, so a floor left uncapped holds the bar past the bottom of the window —
which is the other way a growing row goes wrong, and the one that gives the whole
page a scrollbar. `HEIGHT_CAP` is `min(50dvh, 100%)`: the window's share, and the
panel it sits in, whichever is smaller. The statement box keeps the floor
`TEXT_FIELD_MIN_HEIGHT` puts under every one of them — that floor is what the bar
grows _by_.

Nothing in the app is read by scrolling sideways — the graph is _panned_, which
is a transform — so a horizontal scrollbar is always a row that has failed to
wrap; `REState`'s `overflow-x: hidden` says so, but the fix is always the
wrapping — and the field width above, which is the other way one appears.

**One add bar, under every tab.** `AddBar` is the app's only add form. The assist
tabs used to carry a cut-down panel each — an element panel with the type fixed, a
relation panel and an argument panel, all in a `WorkflowAddPanels.jsx` that no
longer exists — which meant four forms for three kinds of thing, and they had
drifted: the panels' `+ premise` fell back to the full element pool where the
strip's did not, and the same two complaints were worded differently in each. What
those panels knew that the bar did not is which kind of thing their tab was about,
and that is a preset rather than a component.

`AddBar` (`user_edits/AddBar.jsx`) is the frame: the buttons, the
layout and the one text field. The three forms live in `useAddBarForms`, which
hands the frame the form on show as one record — its check, its text field, its
placeholder, submit and reset — so the frame never asks which tab is lit. The
checks are pure, beside `checkWrittenArgument` in `addPanelShared.js`, and each
returns `{ valid, complaint }` for the bar's one complaint slot. Each tab's
fields are in `AddBarFields.jsx`, and every style they wear comes from one
`barLook(roomy)`. The forms are in the hook rather than in the fields because they
outlive them: switching tabs keeps a half-written element, and a graph selection
fills the relation and argument forms whichever one is on show.

`ADD_BAR_PRESETS` in `constants/tabConstants.jsx` maps a tab to `{tab,
elementType}`; `REState` hands the bar `ADD_BAR_PRESETS[tab] ?? null`, and the bar
applies it exactly when the object's _identity_ changes — the same
adjust-during-render trackers the graph selection uses, and for a sharper reason:
forced every render, neither the tab buttons nor the type picker could be moved
off the preset at all. Hence frozen module constants rather than an object built
at the call site. Applied before the selection, so ctrl-selecting in an assist
tab's own graph still carries the bar to a link tab.

The tabs with no entry — the analyze ones, Review, Questions and Simulate — hand
it nothing and the bar keeps whatever it was left on. That is deliberate: there is
nothing about reading a review or running a simulation that says what the reader is
about to add, and a bar that snapped back to Element on the way past would undo
work.

**A ctrl+click chain is a whole argument, not its two ends.** The canvas
accumulates `[selected, ...ctrlArgNodes]` and draws `P5, P4, P1 → J7` under it;
`onCtrlChainSelect` hands the bar that same list, and the bar reads it the way the
chip does — last is the conclusion, the rest are the premises. It used to be
handed the newest id alone as `ctrlTo`, so the bar showed the first premise and
the last conclusion: an argument nobody had picked, sitting under a chip naming
the one they had. The relation form takes the two ends of the chain, a relation
being binary — and the graph only offers one for a chain of two anyway. The
identity rule from the preset applies here too: `REState` holds the array in
state so a re-render is not a re-apply.

**An argument can be written rather than picked.** The Argument tab's
Pick/Write switch swaps the pickers for `WrittenArgumentFields`: premises stacked
over the conclusion, `+ premise` between them. Each line has one source picker —
New judgment/principle/theory, or an element on the board, which then shows its
text read-only — so written and existing statements mix freely; a line keeps its
typed text while pointed at an element. It submits through
`handleAddNewArgument` (`useRelationActions`), which takes `{ id }` for a picked
line and adds only the new ones — not a run
of `onAddElement` calls — one step, one log entry, one undo, and ids numbered
against the whole element list, since the bar's `linkableElements` leaves out
`possible` ones whose ids are still taken. The tab opens on Write, which covers
both; a ctrl+click chain switches to Pick.

**Narrow has no strip.** An add bar and a column of suggestions do not both fit on
a phone, so `GraphPanel` puts `MobileAddButton` — the text tab's floating + — in
the corner of an assist tab's body, carrying the same preset; the bar comes up as
a `roomy` sheet over the tab. Gated on `ASSIST_TABS.includes(tab)` rather than
`isAssistPanel`, which also covers Simulate: the one assist-side tab with nothing
to add to.

The bar's own height is dragged and stored once (`hooks/useAddBarSize.js`), which
used to be an arrangement between two components reading one key and is now simply
the one bar's height. It starts at `ADD_BAR_MIN_HEIGHT`. `PremisePickers` in
`user_edits/addPanelPrimitives.jsx` still stands apart from the argument tab that
uses it: every premise is a cell of the same width, which is what makes a run of
them long enough to wrap come down in columns; and the run belongs to the row that
holds the conclusion, not to a box of its own, since a box could only wrap inside
itself.

`useIsWide()` — the app's one definition of the wide layout — is what `REState` and
`GraphPanel` both ask, rather than each re-deriving it; the bar itself takes
`roomy` as a prop, since what makes it roomy is the sheet hosting it rather than
the window.

**The tour's column** — `tour/tourWidth.js`, and the one of the three that is a
_module-level store_ rather than a hook's own state, for the reason `useTheme`
is one: the tour draws itself at this width and `REState` pads the app by it,
and those two are nowhere near each other in the tree. A column at 520 with the
app making room for 460 sits over the controls it is pointing at. `TOUR_W` in
`tourZ.js` is now only the width it opens at.

Two things the store carries besides the number. `setTourResizing` is read by the
app's eased `padding-left`, which is right for a tour appearing and wrong for one
being dragged — the column would follow the pointer with the app a third of a
second behind it. And `width` is in `measureRing`'s dependencies in
`tour/useTourRing.js` although nothing there reads it: the app is padded by the
column, so dragging its edge moves everything the spotlight is drawn around.

**Only the column.** The narrow layout's sheet keeps its two heights and its
grabber — `TOUR_SHEET` in `tourZ.js` — because the graph beside it reflows to
whatever is left, and a free drag would have it re-fitting under a thumb that
was only trying to scroll. That is a decision, not a gap.

Both are `role="separator"` splitters with `tabIndex`, arrow-key steps and
double-click to reset — a drag handle no keyboard can reach is a control half the
readers do not have. The divider reports percentages, which is the range the role
already assumes; the add bar reports pixels and so must state `aria-valuemax`
itself. The geometry is in the hooks, the hover and focus states in `index.css`
(`.split-divider`, `.resize-handle`), because those are pseudo-classes.

## Guided tour

One script, two layouts. `tour/tourSections.js` is the whole tour — an ordered
list of sections, each describing what the reader should _see_ while they read
it (tab, chrome, graph framing, selection, control to ring). `tour/GuidedTour.jsx`
applies it and renders it either as a `column` down a wide screen's left edge or
as a `sheet` along a narrow one's bottom, both scroll-driven, with the app
padding itself by whichever edge it has given away (`TOUR_W`, `sheetHeight()`).
What it draws sits beside it — `TourSection`, `TourControls` (progress bar,
sheet handle, column edge) and `Spotlight`, whose rings `useTourRing` measures —
and `tourHelpers.js` drops sections the state cannot carry.

**The header's ? toggles it**: pressed while the tour runs, it closes it as
the tour's own Close does (`restoreAfterTour` in `tourHelpers.js`, which both
call), and its name says which a press will do. The dim takes no clicks, so
the button stays reachable at the wide width; on a phone it is in the ☰ menu,
which the tour holds shut.

**Never fork the script.** A phone used to get a separate nine-card tour that
walked the ☰ menu and never mentioned reflective equilibrium — the one thing a
first-time visitor is there to find out. What may legitimately differ between
the widths is the _route_ to a control, never the substance:

- `narrow: { … }` on a section overrides where its control lives at that width
  (`btn-undo` → `menu-undo`) and what has to be on screen to see it.
- `byLayout(wide, narrow)` covers a paragraph or title that has to name a
  different route. Both wordings sit side by side, so they cannot drift.
- `only: "narrow" | "wide"` is for the rare section describing something the
  other width does not have. There is exactly one today (`narrow-menu`).

`tourSections.test.js` holds both layouts to the same chapters and the same
paragraph counts, so dropping a paragraph rather than rewording it fails.

**A section that shows something on the canvas names the tab it is read on.**
`forLayout` fills `tab: "graph"` in for any section carrying `focus`, `select`,
`argument` or `quote` and not naming one itself, so the rule cannot be forgotten
on a new section. Trusting the tab the tour happens to open over works only from
the home page's "Guided tour", where the app lands on the graph; from the ?
button — or scrolling backwards out of the Assist chapter, which does change
tabs — the graph chapters were being read against an Assist panel, describing
nodes that were nowhere on screen. An explicit `tab` still wins, which is what
lets the narrow layout read the text section on its own tab.

**A section's `focus` is framed against the canvas it actually has.**
`focusFraming(dims)` in `utils/graphHelpers.js` derives the padding and the zoom
cap from the shorter axis, because the 200px margin and the 1.5× cap that were
written for a desktop canvas both break on the phone's graph strip — a couple of
hundred pixels tall, once the tour's sheet has the bottom of the screen. `fitView`
now also refuses to spend more than half an axis on margins and floors the zoom
at `usePan`'s own `ZOOM_MIN`: `extent - padding` reaching zero drew nothing, and
going negative mirrored the graph and blew it up to several times the strip.
`resetView` takes what it is handed without clamping, so the clamp has to be here.

**`e2e/tour.spec.js` walks the whole tour at both widths**, reading what
each section rings from `buildTourSections` itself, and checks each control is
drawn, ringed and uncovered at its top edge. The unit tests hold the script to
its rules; only a browser shows whether the ring lands. It found the phone's
graph controls overlapping under the tour's sheet — the canvas there is a
couple of hundred pixels tall, too short for the add buttons' column and the
zoom column both, and the add buttons covered the statement toggle the tour
was pointing at. On a canvas under `STACKED_CONTROLS_HEIGHT` (`Graph.jsx`) the
add buttons now run along the top edge, left of the zoom column.

**The AI chapter stops at one Assist tab and not at the other five.** The cycle
section names the iteration's phases — and is pinned to `WORKFLOW_NEXT_PHASE`'s
order, so a new phase that never reaches the tour fails a test — while Review
gets a section of its own, being the one a reader misreads without one: it is
not a phase of the iteration at all. It rings `tab-processReview`, which is why
the narrow menu's Assist entries carry the same `data-tutorial` ids the wide tab
bar gives them.

**The AI chapter has three wordings, not two**: the demo, the backend build
with no key yet, and with one (`llm` in `buildTourSections`, from
`useHasLLMKey`). A first visit to the backend build has the features on and
still sees the pre-set suggestions, so "generated live" was untrue exactly
there. Wherever a key can be entered the settings section also says where it
goes and points at ☰ → Privacy. **Simulate is backend-only** (`backendEnabled`)
and so is never walked by `e2e/tour.spec.js`, which runs the demo; the Merge
section is sample-only, its button being the demo merge.

Theories had a section here too and it was dropped deliberately. The two things
a reader has to know about a suggestion — that a theory is proposed for reasons
that do not run through their own position, and that a Crossref verdict claims
much less than it looks like it claims — are worded on the tab itself, beside
the references they are about, and pinned by `TheorySuggestTab.test.jsx`. A tour
card would have said them once, minutes before the reader first sees one.

## LLM integration

- LLM response must include a fenced ` ```re-state ``` ` block; parser extracts it
- Coherence checker interface: `check(state) → { tensions, orphans, clusters, warnings }`
- Mock adapter: static scripts, keyword triggers, deliberate error injection
