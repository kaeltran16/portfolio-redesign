# Case pages: screenshots as a deck of windows beside the text

**Verify:** `npm test && npm run build`
**Check:** `npm run build`
**Final:** `npm run build && SHOTS_SERVE=1 SHOTS_SKIP=phone-fps node scripts/shots.mjs`
**Prototype:** C:\Users\cktra\Projects\portfolio-redesign\.superpowers\design\case-shots\project

Decisions beyond the design, with why:

- **Both layouts are server-rendered; CSS picks one.** The page emits the inline figures and the deck. The deck shows
  only under `.js` (set inline in Base.astro before first paint) and wider than 1040px; otherwise the inline figures
  and no chips. The script only moves the front window. Why: crossing the breakpoint on resize needs no DOM moves,
  no-JS works for free, and hidden lazy images are never fetched.
- **Shot placement data:** each shot carries `at` (the paragraph that owns it and shows it inline) and optional
  `alsoAt` (paragraphs whose chip also brings it forward, never shown inline). Paragraph is the 0-based index into
  that section's `body`. One pure resolver in `src/lib/shots.ts` turns them into a per-paragraph grid and throws at
  build on a missing heading, an out-of-range paragraph or a paragraph claimed twice; the page and the data test
  both use it, so the rule lives once.
- **Chips use `aria-pressed`, not `aria-current`,** for "its shot is in front": the `nav-case-page` scenario fails
  any `[aria-current]` on a case page, and a pressed toggle is the honest semantics.
- **The front window's title bar is `aria-disabled="true"`, not `disabled`,** so focus is not dropped when the
  window a keyboard user just raised becomes the front one; clicking it does nothing.
- **Deck windows keep their dark chrome in both themes,** like the home consoles (the captures are dark apps).
  Chips, the caption and the Full size link use the theme tokens. The pressed chip's text is `--primary` (the
  board's #4d9fff in dark; the text colour, black, in light) with an accent border in both themes, because the
  accent on the light background is about 2.4:1.
- **Inline title bar right side reads "tap for full size",** as the phone board draws it.
- **Deck image fit, as the prototype draws it:** fitted inside the window body, top-aligned, at most the body's
  width and height and at most its capture's pixel width in CSS px. The body is as tall as the deck's tallest shot
  fitted to the window width, at most `min(520px, <viewport-derived>)`: the viewport height less the sticky top, the
  36px title bar, the (n-1)x14px steps and room for a three-line caption and the link, so the stuck deck fits a
  1440x650 window (the board's fixed 520px does not: Arc's stage alone is ~521px plus the header band).
- **Sticky top is `var(--headerBottom)`,** so the deck clears the theme toggle and menu button.
- **Image widths:** deck images `widths` 700 and 1400, each capped at the capture's width and deduplicated,
  `sizes="700px"`; inline images keep today's widths and sizes (half and full capture width, at most half-width CSS).
- **Full size links** go to the original asset (`image.src`), `target="_blank" rel="noopener"`, as the boards do.
- **Paragraph numbers:** "pN" in Task 2 is 1-based (p1 is `body[0]`); `at`/`alsoAt` in Task 1 are 0-based indexes.
- **Final skips `phone-fps`:** it is flaky under load and measures the home page, which this change does not touch.

### Task 1: Shot names and paragraph placements, with the resolver and data test
**Depends on:** none
**Files:** `src/data.ts`, `src/data.test.ts`, `src/lib/shots.ts`, `src/lib/shots.test.ts`

Each shot in `src/data.ts` gains `name`, `at` and, where listed, `alsoAt`; captions, alt text and all section text
stay byte-for-byte as they are. SIEM's shots are reordered to text order. Opal keeps no `shots`. The `shots`
comment ("shown below the case text") is updated to say they show beside it.

**Interfaces:**
```ts
// src/data.ts
type ShotPlace = { heading: string; paragraph: number }; // paragraph: 0-based index into that section's body
shots?: { image: ImageMetadata; name: string; alt: string; caption: string; at: ShotPlace; alsoAt?: ShotPlace[] }[];

// src/lib/shots.ts: one cell per paragraph, aligned with sections[i].body[j]; throws Error naming the heading and
// paragraph on a missing heading, an out-of-range paragraph or a paragraph claimed twice (by `at` or `alsoAt`)
export function placeShots(
  sections: { heading: string; body: string[] }[],
  shots: { at: ShotPlace; alsoAt?: ShotPlace[] }[],
): ({ shot: number; owns: boolean } | undefined)[][];
```

**Acceptance:**
- Arc, in order: Hub at What it is/0, alsoAt Work bigger than one run/0; Brainstorm at Design before code/0; Design
  at Design before code/1; Run at How a run works/1; Transcript (arc-agent.png) at Reading an agent/0; Question
  (arc-ask.png) at Reading an agent/1.
- SIEM, in order: AI review (siem-investigation) at What I worked on/2; Assistant at What I worked on/3; Attack
  graph at What I worked on/4.
- A data test fails if any shot's paragraph does not exist or any paragraph claims two shots; the resolver's own
  tests cover each throw and an `alsoAt` cell having `owns: false`.
- `npm test` and `npm run build` pass; the case pages still render as before (the page is not changed here).

### Task 2: Case page renders the deck on desktop and inline shots on narrow and no-JS
**Depends on:** Task 1 (uses `placeShots` and the shots' `name`, `at` and `alsoAt` it adds)
**Files:** `src/pages/projects/[slug].astro`, `src/styles/global.css`, `src/scripts/deck.ts`, `scripts/shots.mjs`

Replace the "Screenshots" section and `.case-shots` CSS with the layouts of the two boards. Desktop (wider than
1040px, with JS): sections in a ~440px left column, the deck sticky in the right column for the whole run of
sections; windows with a 36px title bar (name left, "02 / 06" right) over the image, windows behind the front one
step 16px right and 14px up and darken (brightness 1 - 0.12 per step); a title bar is a button that brings its
window to the front, and the front one's title bar is `aria-disabled="true"` (still focusable, click a no-op), not
`disabled` as the board has it; under the deck the front shot's caption (`aria-live="polite"`) and a "Full size" link. Each
paragraph with a cell from `placeShots` ends with a chip button ("02 Brainstorm", aria-label "Show screenshot 2:
Brainstorm") that brings its shot forward and is pressed while that shot is in front. Scrolling makes the front
shot that of the last chip paragraph whose top is above 45% of the viewport height; paragraphs without a shot
change nothing; before any has passed, shot 1 is in front. Narrow or no JS: no deck, no chips; each shot renders
once under its owning paragraph as a figure: a link to full size (aria-label "Open Hub full size") wrapping the
title bar and the image, then the caption. Pages without shots (opal) render as today. No `.scene` or `data-at`
markup on case pages.

**Acceptance (each a step in `scripts/shots.mjs`, Arc and SIEM where it says both):**
- `case-arc-deck`, `case-siem-deck` (Story board, 1440x900): 6 and 3 windows in data order, Hub / AI review in
  front reading "01 / 06" / "01 / 03", its caption and a Full size link to its image; no inline figure visible; the
  stuck deck's front title bar, body, caption and link inside the viewport at 1440x900 and 1440x650.
- `case-arc-deck-scroll`: scrolling "Design before code" p2 past the line brings Design forward with chip "03
  Design" pressed and only it, caption updated; scrolling on to "How a run works" p1 (no shot) leaves Design in
  front; "Work bigger than one run" p1 brings Hub back. `case-siem-deck-scroll`: "What I worked on" p5 brings
  Attack graph forward.
- `case-arc-deck-click`: clicking a back window's title bar and pressing Enter on a focused chip each bring that
  shot forward; every chip and back title bar is reachable by Tab; focus stays on a title bar after it raises its
  window.
- `case-arc-deck-reduced-motion`: under reduced motion the windows have no transition and a raise is immediate.
- `case-arc-phone-390`, `case-siem-phone-390` (StoryPhone board): no deck or chips shown; exactly one figure per
  shot, under its owning paragraph (Hub once, under What it is p1), each image inside a link to its full-size file,
  each with its caption; nothing wider than the viewport.
- `case-arc-no-js` at 1440x900, through a new scenario option that calls `Emulation.setScriptExecutionDisabled`
  before navigating: the inline layout of the phone board, no deck.
- `case-arc-deck-light` (1440x900, light theme): chips (a pressed one included), the deck caption and the Full size
  link pass the 4.5:1 check. The chip, deck caption and link selectors join the text check on the arc and siem
  desktop steps only (dark and light), not the shared `caseText`, since `readable()` fails on a selector that
  matches nothing and opal and the phone steps have no visible chips; the inline figcaptions join the phone steps'
  check. `case-opal` and `case-opal-phone-390-light` are unchanged in what they check and show.
