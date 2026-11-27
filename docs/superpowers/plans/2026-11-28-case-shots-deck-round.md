# Case pages deck: phone captures show every inline shot, once

**Verify:** `npm test && npm run build`
**Check:** `npm run build`
**Final:** `npm run build && SHOTS_SERVE=1 SHOTS_SKIP=phone-fps node scripts/shots.mjs`
**Prototype:** C:\Users\cktra\Projects\portfolio-redesign\.superpowers\design\case-shots\project

Round after the run: the final stage passed, but the `case-arc-phone-390` and `case-siem-phone-390` captures show
the inline shots below the first screen as empty frames (lazy images the full-page clip never scrolls to, and
`inlineShots` never checks that they load), and every phone `.case` capture repeats the top of the page after the
first few screen heights (also on `case-opal-phone-390-light`, so it predates the run). The page is right; the
checks and captures misreport it.

Decision: follow the existing `projectsFit` pattern in `scripts/shots.mjs`, which sets lazy images to eager and
awaits `img.decode()` before measuring, failing with the image's `currentSrc` when one does not load.

### Task 1: Inline shots are checked to load, and phone full-page captures draw the page once
**Depends on:** none
**Files:** `scripts/shots.mjs`

**Acceptance:**
- `inlineShots` (used by `case-arc-phone-390`, `case-siem-phone-390` and `case-arc-no-js`) forces each inline
  shot image to load and fails with "<name> image does not load: <src>" when one does not; it fails if the
  case page's inline images are made to point at a missing file.
- In `case-arc-phone-390.png`, `case-siem-phone-390.png`, their `-light` variants and `case-opal-phone-390-light.png`,
  every inline shot is drawn (no empty frames), the page header and intro appear once at the top, and the page
  ends at its last section and the next-project link with no repeated content after it.
- The desktop `.case` captures and every other scenario keep passing and look as before.
