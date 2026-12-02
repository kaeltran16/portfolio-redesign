// screenshots of the site through the chrome devtools protocol.
// headless chrome's window cannot go below ~500px wide, so phone sizes need device emulation.
// usage: node scripts/shots.mjs [outDir]   (dev server on http://localhost:4321, or set BASE_URL;
// SHOTS_SERVE=1 serves the last build (dist/) itself on a free port instead, so run `npm run build` first;
// SHOTS=phone-390,role-wipe runs only those; SHOTS_SKIP=phone-fps leaves those out, and a name that matches
// no scenario is an error). exits 1 on a failed step, and 3 when everything else passed but a gpu step was skipped
// because chrome had no gpu
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { READING_LINE } from '../src/lib/timeline.ts';

const OUT = process.argv[2] ?? process.env.ARC_FINAL_OUT ?? join(tmpdir(), 'portfolio-shots');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PREVIEW_TIMEOUT_MS = 30_000;
// the dev server compiles a page on its first request, which can take seconds on a busy machine
const NAVIGATION_TIMEOUT_MS = 30_000;
const CHROME = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find(p => p && existsSync(p));

const desktop = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
// wider than the content column and both insets, so a section block that leaves the column shows
const desktopWide = { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false };
// the keys a scenario's `input` presses, as Input.dispatchKeyEvent takes them
const KEYS = {
  Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
};
const phone = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };
const toggleTheme = "document.querySelector('[data-theme-toggle]').click()";
// returns an error string when the longest role would run past the viewport
const titleFits = `(() => {
  const right = Math.max(...[...document.querySelectorAll('[data-title-sizer] > *')].map(s => s.getBoundingClientRect().right));
  return right > innerWidth ? 'title overflows: ' + Math.round(right) + 'px > ' + innerWidth + 'px' : '';
})()`;
const show = id => `document.getElementById('${id}').scrollIntoView()`;
const showExperience = show('experience');
// page-side: content clipped by an ancestor below root, such as a visually hidden step caption, cannot run past;
// the ancestor is checked itself
const clippedKit = `
  const clipped = (el, root) => {
    for (let a = el.parentElement; a && a !== root; a = a.parentElement) if (/hidden|clip/.test(getComputedStyle(a).overflowX)) return true;
    return false;
  };
`;
// returns an error string when the section runs past the viewport or its text drops below 4.5:1 (wcag aa).
// colours go through a 1px canvas so color-mix and translucent text are composited as the browser draws them
const readable = (selector, text) => `(() => {
  ${clippedKit}
  const section = document.querySelector('${selector}');
  const over = [...section.querySelectorAll('*')].find(el => el.getBoundingClientRect().right > innerWidth + 0.5 && !clipped(el, section));
  if (over) return '${selector} overflows: .' + over.className + ' ends at ' + Math.round(over.getBoundingClientRect().right) + 'px > ' + innerWidth + 'px';
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const paint = (...colors) => {
    ctx.clearRect(0, 0, 1, 1);
    for (const c of colors) {
      ctx.fillStyle = 'transparent';
      ctx.fillStyle = c;
      if (ctx.fillStyle === 'rgba(0, 0, 0, 0)') throw new Error('canvas cannot parse colour ' + c);
      ctx.fillRect(0, 0, 1, 1);
    }
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const luminance = rgb => rgb
    .map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const bg = getComputedStyle(document.body).backgroundColor;
  const unmatched = '${text}'.split(',').find(selector => !section.querySelector(selector));
  if (unmatched) return '${selector}: ' + unmatched + ' matches nothing, so its contrast is unchecked';
  const low = [...section.querySelectorAll('${text}')]
    .map(el => {
      const [a, b] = [luminance(paint(bg)), luminance(paint(bg, getComputedStyle(el).color))];
      return { el, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
    })
    .filter(({ ratio }) => ratio < 4.5);
  return low.map(({ el, ratio }) => (el.className || el.tagName) + ' contrast ' + ratio.toFixed(2) + ':1').join(', ');
})()`;

// returns an error string when the project visuals differ in size, anything spills out, or a phone screenshot
// fails to load. the screenshots are lazy and the clip never scrolls to them, so they are forced to load first
// returns an error string unless every block of every section starts on its section's column edge, and no column is
// wider than --columnWidth
const columnHeld = `(() => {
  const width = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--columnWidth'));
  const errors = [];
  for (const section of document.querySelectorAll('.projects, .experience, .about, .work, .contact, .case')) {
    const box = section.getBoundingClientRect();
    const style = getComputedStyle(section);
    const [left, right] = [box.left + parseFloat(style.paddingLeft), box.right - parseFloat(style.paddingRight)];
    const name = el => el.id || String(el.className).split(' ')[0] || el.tagName.toLowerCase();
    if (right - left > width + 0.5) errors.push(name(section) + ' column is ' + Math.round(right - left) + 'px wide, past ' + width);
    for (const block of section.children) {
      if (getComputedStyle(block).position === 'absolute' || !block.checkVisibility()) continue;
      const at = block.getBoundingClientRect().left;
      if (Math.abs(at - left) > 0.5) errors.push(name(section) + ' > ' + name(block) + ' starts at ' + Math.round(at) + 'px, not the column edge at ' + Math.round(left));
    }
  }
  return errors.join('; ');
})()`;
const projectsFit = `(async () => {
  for (const img of document.querySelectorAll('#projects .phone img')) {
    img.loading = 'eager';
    try { await img.decode(); } catch { return 'phone screenshot does not load: ' + img.currentSrc; }
  }
  const rows = document.querySelectorAll('#projects .project').length;
  const boxes = [...document.querySelectorAll('#projects .project-visual')].map(b => b.getBoundingClientRect());
  const size = b => Math.round(b.width) + 'x' + Math.round(b.height);
  if (!rows || boxes.length !== rows) return 'expected one visual per project row, found ' + boxes.length + ' for ' + rows;
  // an orbit's stage takes the row's width; the other visuals share the 680px box
  const boxed = [...document.querySelectorAll('#projects .project-visual')].filter(b => !b.closest('.orbit')).map(b => b.getBoundingClientRect());
  if (new Set(boxed.map(size)).size > 1) return 'project visuals differ: ' + boxed.map(size).join(', ');
  ${clippedKit}
  const projects = document.getElementById('projects');
  const wide = [...projects.querySelectorAll('*')].find(el => el.getBoundingClientRect().right > innerWidth + 0.5 && !clipped(el, projects));
  if (wide) return 'runs past the viewport: ' + wide.tagName + '.' + wide.getAttribute('class');
  // layout sizes, before transforms: a scene's waiting screens are translated beside the phone on purpose
  const spill = [...document.querySelectorAll('.phone img')].find(img => img.offsetWidth > img.parentElement.clientWidth || img.offsetHeight > img.parentElement.clientHeight);
  return spill ? 'screenshot spills out of its phone: ' + spill.alt : '';
})()`;
// returns an error string naming any project link that does not load
const projectLinksLoad = `Promise.all([...document.querySelectorAll('#projects .button')].map(a => fetch(a.href).then(r => r.ok ? '' : a.getAttribute('href') + ' ' + r.status)))
  .then(failed => failed.filter(Boolean).join(', '))`;
const caseText = 'h1, .project-description, .case-facts dt, .case-facts dd, .case-section h2, .prose p, .case-back, .case-next-label, .case-next-title';
// the deck's own text, shown only on a wide page with js; a pressed chip is named so a page without one fails
const deckText = '.case-chip, .case-chip[aria-pressed="true"], .deck-caption';
// the inline shots' captions, shown on a phone or without js
const shotText = '.case-section figcaption';
const pulsesStill = `[...document.querySelectorAll('.db-live i, .arc-pulse')].some(el => getComputedStyle(el).animationName !== 'none') ? 'a console pulse animates under reduced motion' : ''`;
// joins checks that each return an error string or '', or a promise of one
const allOf = (...checks) => `Promise.all([${checks.join(', ')}]).then(errors => errors.filter(Boolean).join('; '))`;
const noScene = `document.querySelector('.scene, [data-at]') ? 'page renders scene markup' : ''`;
// returns an error string unless the phone header strip is filled or clear as asked. a filled strip must match the
// page background, span the width and reach below kt_ and the toggle, with the page's title scrolled under it
const showTitle = "document.querySelector('.project-title').scrollIntoView()";
const headerBar = filled => `(() => {
  const bar = getComputedStyle(document.querySelector('.rail'), '::before');
  if (bar.content === 'none') return 'no header strip';
  if (Number(bar.opacity) !== ${filled ? 1 : 0}) return 'header strip opacity is ' + bar.opacity + ', expected ${filled ? 1 : 0}';
  if (!${filled}) return '';
  const page = getComputedStyle(document.body).backgroundColor;
  if (bar.backgroundColor !== page) return 'header strip is ' + bar.backgroundColor + ', the page is ' + page;
  if (parseFloat(bar.width) < innerWidth) return 'header strip is ' + bar.width + ' wide, the screen ' + innerWidth + 'px';
  const lowest = Math.max(...['.monogram .mark', '.theme-toggle', '.menu-toggle'].map(s => document.querySelector(s).getBoundingClientRect().bottom));
  if (parseFloat(bar.height) < lowest) return 'header strip ends at ' + bar.height + ', above the header at ' + lowest + 'px';
  const title = document.querySelector('.project-title').getBoundingClientRect();
  return title.top < parseFloat(bar.height) ? '' : 'no title under the header strip, so the overlap is untested';
})()`;
const noHeaderBar = `getComputedStyle(document.querySelector('.rail'), '::before').content === 'none' ? '' : 'header strip drawn on desktop'`;

// --- scroll scenes: the row's data-step picks the step, each element's data-at is the step it lights in
const row = n => `#projects .project:nth-of-type(${n})`;
const ARC = 1;
const SIEM = 2;
const OPAL = 3;
const frames = 'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))';
// page-side helpers: on screen means not hidden, not transparent and not clipped away like .visually-hidden
const sceneKit = `
  const at = el => Number(el.dataset.at);
  const onScreen = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    && getComputedStyle(el).clipPath === 'none' && el.getBoundingClientRect().width > 1;
  const opacityOf = el => getComputedStyle(el).opacity;
  const within = (inner, outer) => inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5
    && inner.top >= outer.top - 0.5 && inner.bottom <= outer.bottom + 0.5;
`;
// returns an error string unless the row shows step k: only the console's k-th panel lit, its k-th command in the
// box and the k-th caption, with the console inside its box
const showsStep = (n, k) => `(() => {
  ${sceneKit}
  const row = document.querySelector('${row(n)}');
  const errors = [];
  if (row.dataset.step !== '${k}') errors.push('row is at step ' + row.dataset.step);
  for (const el of row.querySelectorAll('.console .p')) {
    const want = at(el) === ${k} ? '1' : '0.4';
    if (opacityOf(el) !== want) errors.push('panel of step ' + at(el) + ' has opacity ' + opacityOf(el) + ', not ' + want);
  }
  for (const part of ['.scene-captions li', '.cmd-line']) {
    const shown = [...row.querySelectorAll(part)].filter(onScreen).map(at);
    if (shown.join() !== '${k}') errors.push(part + ' shows steps [' + shown.join(', ') + '], not only ${k}');
  }
  if (!within(row.querySelector('.console').getBoundingClientRect(), row.querySelector('.project-visual').getBoundingClientRect())) {
    errors.push('console runs out of its box');
  }
  return errors.join('; ');
})()`;
// returns an error string unless the phone shows screen k (0 for a row with no step, which shows the first) with
// every other screen outside it, and, in a step, only name k pressed and marked and only caption k shown
const showsScreen = (n, k) => `(() => {
  ${sceneKit}
  const row = document.querySelector('${row(n)}');
  const errors = [];
  if ((row.dataset.step ?? '0') !== '${k}') errors.push('row is at step ' + row.dataset.step);
  // the screen is the phone inside its bezel
  const bezel = row.querySelector('.phone');
  const outer = bezel.getBoundingClientRect();
  const phone = { left: outer.left + bezel.clientLeft, top: outer.top + bezel.clientTop };
  Object.assign(phone, { right: phone.left + bezel.clientWidth, bottom: phone.top + bezel.clientHeight });
  const overlap = r => Math.max(0, Math.min(r.right, phone.right) - Math.max(r.left, phone.left));
  [...row.querySelectorAll('.phone img')].forEach((img, i) => {
    const r = img.getBoundingClientRect();
    if (i + 1 === Math.max(1, ${k}) ? !within(r, phone) : overlap(r) > 0.5) errors.push('screen ' + (i + 1) + ' is ' + (overlap(r) > 0.5 ? 'in' : 'out of') + ' the phone');
  });
  if (${k}) {
    const marked = [...row.querySelectorAll('.phone-names li button')].filter(b => getComputedStyle(b).borderBottomColor !== 'rgba(0, 0, 0, 0)').map(at);
    if (marked.join() !== '${k}') errors.push('names marked [' + marked.join(', ') + '], not only ${k}');
    const pressed = [...row.querySelectorAll('.phone-names button[aria-pressed="true"]')].map(at);
    if (pressed.join() !== '${k}') errors.push('names pressed [' + pressed.join(', ') + '], not only ${k}');
    const shown = [...row.querySelectorAll('.scene-captions li')].filter(onScreen).map(at);
    if (shown.join() !== '${k}') errors.push('captions show steps [' + shown.join(', ') + '], not only ${k}');
  }
  return errors.join('; ');
})()`;
const steady = n => `(async () => {
  const row = document.querySelector('${row(n)}');
  const box = row.querySelector('.project-visual');
  const was = row.dataset.step;
  const tops = [];
  for (let k = 1; k <= Number(row.querySelector('[data-play]').dataset.play); k++) {
    row.dataset.step = k;
    tops.push(Math.round(box.getBoundingClientRect().top));
  }
  row.dataset.step = was;
  const replayed = row.getAnimations({ subtree: true }).filter(a => a.effect.getComputedTiming().endTime !== Infinity);
  await Promise.all(replayed.map(a => a.finished));
  return new Set(tops).size > 1 ? 'box moves between steps, tops ' + tops.join(', ') : '';
})()`;
// returns an error string unless the point at the element's centre hits the element, so nothing is drawn over it
const hitsText = selector => `(() => {
  const el = document.querySelector('${selector}');
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return el.contains(hit) ? '' : '${selector} centre hits ' + (hit ? hit.tagName + '.' + hit.getAttribute('class') : 'nothing, so it is off screen');
})()`;
// on phones the row's title is above its visual, off screen at a step, so the captions stand in for it: their list,
// since the hidden captions share the shown one's place and are hit as well
const textInRow = (n, text = '.project-title') => hitsText(`${row(n)} ${text}`);
const CAPTIONS = '.scene-captions';
// the consoles keep their own dark palette in both themes, like a screenshot, so only the captions are checked
const sceneText = '.scene-captions li span';
// --- orbits: a product console plays its steps on a timer, its labels wired in around it (Orbit.astro)
const ORBITS = [[ARC, 'arc'], [SIEM, 'siem']];
// scrolls the row's figure to the middle of the viewport and, for k > 0, clicks the button of step k
const toPlay = (n, k = 0) => `(async () => {
  await document.fonts.ready;
  document.querySelector('${row(n)} figure').scrollIntoView({ block: 'center', behavior: 'instant' });
  await ${frames};
  ${k ? `document.querySelector('${row(n)} button[data-at="${k}"]').click();` : ''}
  await ${frames};
})()`;
// returns an error string unless six labels sit inside the viewport, the pressed one is the row's step, and, wide,
// each sits beside the console level with its panel
const orbitFits = (n, wide) => `(() => {
  ${sceneKit}
  const row = document.querySelector('${row(n)}');
  const errors = [];
  const db = row.querySelector('.console .db').getBoundingClientRect();
  const labels = [...row.querySelectorAll('.orbit-label')];
  if (labels.length !== 6) errors.push(labels.length + ' labels, not 6');
  for (const li of labels) {
    const name = li.textContent.trim();
    const r = li.querySelector('button').getBoundingClientRect();
    if (r.left < -0.5 || r.right > innerWidth + 0.5) errors.push(name + ' runs off screen');
    if (!${wide}) continue;
    if (li.dataset.side === 'left' ? r.right > db.left + 0.5 : r.left < db.right - 0.5) errors.push(name + ' overlaps the console');
    const panel = [...row.querySelectorAll('.console .p')].find(p => at(p) === at(li)).getBoundingClientRect();
    const mid = r.top + r.height / 2;
    if (mid < panel.top || mid > panel.bottom) errors.push(name + ' is not level with its panel');
  }
  const pressed = labels.filter(li => li.querySelector('button').getAttribute('aria-pressed') === 'true').map(at);
  if (pressed.join() !== row.dataset.step) errors.push('labels pressed [' + pressed.join(', ') + '] at step ' + row.dataset.step);
  return errors.join('; ');
})()`;
const orbitScenarios = ORBITS.flatMap(([n, slug]) => [
  ...[[3, false], [4, true]].map(([k, light]) => ({
    name: `orbit-${slug}-${k}${light ? '-light' : ''}`,
    viewport: desktop,
    waitMs: 1500,
    clip: row(n),
    eval: light ? `${toggleTheme}; ${toPlay(n, k)}` : toPlay(n, k),
    check: allOf(showsStep(n, k), orbitFits(n, true), readable(row(n), `${sceneText}, .orbit-label button`)),
    step: `${slug} orbit, label ${k} clicked, ${light ? 'light' : 'dark'}: only panel ${k} lit with its command and caption, its label pressed, six labels beside the console level with their panels, text at 4.5:1 or more`,
  })),
  {
    name: `orbit-${slug}-plays`,
    viewport: desktop,
    waitMs: 6500,
    eval: toPlay(n),
    check: `document.querySelector('${row(n)}').dataset.step === '2' ? '' : '${slug} orbit is at step ' + document.querySelector('${row(n)}').dataset.step + ', not 2, after one dwell'`,
    step: `${slug} orbit scrolled into view and left alone: after one dwell it moves on to step 2 by itself`,
  },
  {
    name: `orbit-${slug}-phone-390`,
    viewport: phone,
    waitMs: 1500,
    eval: toPlay(n, 2),
    check: allOf(showsStep(n, 2), orbitFits(n, false)),
    step: `${slug} orbit on a 390px phone, label 2 clicked: only panel 2 lit with its command and caption, the labels wrapped under the console inside the width`,
  },
]);
const opalScenarios = [[1, false], [2, false], [3, false], [4, false], [2, true]].map(([k, light]) => {
  const name = `scene-opal-${k}${light ? '-light' : ''}`;
  return {
    name,
    viewport: desktop,
    waitMs: 1000,
    eval: light ? `${toggleTheme}; ${toPlay(OPAL, k)}` : toPlay(OPAL, k),
    check: allOf(showsScreen(OPAL, k), readable(row(OPAL), `${sceneText}, .phone-names button`), textInRow(OPAL)),
    step: `opal scene, name ${k} of 4 clicked, ${light ? 'light' : 'dark'}: only screen ${k} in the phone, only its name pressed and marked and its caption shown, text at 4.5:1 or more, the title uncovered`,
  };
});
const steadyScenarios = [[OPAL, 'opal']].map(([n, slug]) => ({
  name: `scene-${slug}-steady`,
  viewport: desktop,
  waitMs: 1000,
  eval: toPlay(n),
  check: steady(n),
  step: `${slug} scene in view: the box holds still across every step, though the step captions differ in height`,
}));

// a tenth of the viewport either side of the timeline's reading line
const CLEAR = 0.1;
// page-side helpers for the timeline: accent resolved through a probe, never compared as custom-property text
const timelineKit = `
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.color = 'var(--accent)';
  const accent = getComputedStyle(probe).color;
  probe.remove();
  const list = document.querySelector('.experience-list');
  const roles = [...list.querySelectorAll('.experience-role')];
  const marker = (role, part) => getComputedStyle(role.querySelector('.experience-marker'), part);
  const filled = role => marker(role, '::before').backgroundColor === accent;
  const fillOf = role => role.style.getPropertyValue('--fill');
  // share of the role's segment drawn in accent: the stop after the gradient's accent, or all of a flat accent line
  const drawn = role => {
    const line = marker(role, '::after');
    if (line.backgroundImage === 'none') return line.backgroundColor === accent ? 1 : 0;
    const [, after] = line.backgroundImage.split(accent + ' ');
    return after ? parseFloat(after) / 100 : 0;
  };
  const trackAfter = role => /(rgb|lab|color)\\(/.test(marker(role, '::after').backgroundImage.split(accent)[1] ?? '');
  const reading = ${READING_LINE} * innerHeight;
  const scrollToLine = (y, line) => window.scrollBy({ top: y - line * innerHeight, behavior: 'instant' });
`;
// returns an error string naming each role whose reached, fill, marker or segment differs from `want`
const rolesAre = want => `(() => {
  ${timelineKit}
  const want = ${want};
  const errors = [];
  roles.forEach((role, i) => {
    const w = want(i);
    if (!w) return;
    const name = 'role ' + (i + 1);
    if ('reached' in w && role.hasAttribute('data-reached') !== w.reached) errors.push(name + (w.reached ? ' is not' : ' is') + ' reached');
    if ('fill' in w && fillOf(role) !== w.fill) errors.push(name + ' has --fill ' + fillOf(role) + ', not ' + w.fill);
    if ('filled' in w && filled(role) !== w.filled) errors.push(name + ' marker is ' + (w.filled ? 'hollow' : 'filled'));
    const share = drawn(role);
    if (w.drawn === 'part' ? !(share > 0 && share < 1 && trackAfter(role)) : 'drawn' in w && share !== w.drawn) {
      errors.push(name + ' segment is ' + Math.round(share * 100) + '% accent, not ' + (w.drawn === 'part' ? 'part accent, part track' : w.drawn * 100 + '%'));
    }
  });
  return errors.join('; ');
})()`;
const drawing = on => `document.querySelector('.experience-list').hasAttribute('data-drawing') === ${on} ? '' : 'timeline ${on ? 'does not draw' : 'draws'}'`;

// --- content: the hero proof line, one-line Experience bullets, About facts, Contact and the share preview.
// each check returns an error string or ''. offsetHeight measures layout, so the entrance transforms do not skew it
const linesKit = `
  const lines = el => Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight));
  const linkTo = '.inline-link[href="/projects/siem"]';
`;
const heroProof = maxLines => `(() => {
  ${linesKit}
  const pitch = document.querySelector('.intro-pitch');
  const p = pitch.querySelector('p');
  const button = pitch.querySelector('.button');
  const errors = [];
  if (lines(p) > ${maxLines}) errors.push('proof line is ' + lines(p) + ' lines, over ${maxLines}');
  if (!pitch.querySelector('a' + linkTo)) errors.push('proof line has no link to /projects/siem');
  if (button.getBoundingClientRect().top < p.getBoundingClientRect().bottom - 0.5) errors.push('Download CV is not below the proof line');
  return errors.join('; ');
})()`;
const oneLiners = maxLines => `(() => {
  ${linesKit}
  const errors = [];
  const long = [...document.querySelectorAll('.experience-body li')].find(li => lines(li) > ${maxLines});
  if (long) errors.push('bullet "' + long.textContent.trim() + '" is ' + lines(long) + ' lines, over ${maxLines}');
  const linked = document.querySelectorAll('.experience-role:first-of-type .experience-body > ' + linkTo).length;
  if (linked !== 1) errors.push('the first role links to /projects/siem ' + linked + ' times under its bullets, not once');
  const inBullets = document.querySelectorAll('.experience-body li a').length;
  if (inBullets) errors.push(inBullets + ' bullets carry a link');
  return errors.join('; ');
})()`;
const ABOUT_FACTS = ['Based in', 'Working on', 'Stack', 'Open to'];
const aboutLayout = stacked => `(() => {
  const errors = [];
  const paragraphs = document.querySelectorAll('#about .prose p').length;
  if (paragraphs !== 2) errors.push('about has ' + paragraphs + ' paragraphs, not 2');
  const labels = [...document.querySelectorAll('#about .about-facts dt')].map(dt => dt.textContent.trim());
  if (labels.join() !== ${JSON.stringify(ABOUT_FACTS.join())}) errors.push('about facts are [' + labels.join(', ') + '], not [${ABOUT_FACTS.join(', ')}]');
  const facts = document.querySelector('#about .about-facts')?.getBoundingClientRect();
  const prose = document.querySelector('#about .prose').getBoundingClientRect();
  if (!facts) return errors.concat('about has no .about-facts list').join('; ');
  if (${stacked}) {
    if (facts.top < prose.bottom - 0.5) errors.push('facts start at ' + Math.round(facts.top) + 'px, above the text end at ' + Math.round(prose.bottom) + 'px, not stacked');
  } else {
    if (facts.left < prose.right - 0.5) errors.push('facts start at ' + Math.round(facts.left) + 'px, left of the text end at ' + Math.round(prose.right) + 'px, not beside it');
    if (facts.top >= prose.bottom || prose.top >= facts.bottom) errors.push('facts and text do not share a row');
  }
  return errors.join('; ');
})()`;
// the contact pitch must not repeat what About already says: not its Open to fact, not one of its paragraphs
const contactTrimmed = `(() => {
  const label = [...document.querySelectorAll('#about dt')].find(dt => dt.textContent.trim() === 'Open to');
  const fact = label?.nextElementSibling?.textContent.trim().toLowerCase();
  if (!fact) return 'about has no Open to fact, so the contact pitch cannot be compared';
  const pitch = document.querySelector('.contact-pitch').textContent.trim().toLowerCase();
  const errors = [];
  if (pitch.includes(fact)) errors.push('contact pitch repeats the Open to fact');
  if ([...document.querySelectorAll('#about .prose p')].some(p => p.textContent.trim().toLowerCase() === pitch)) errors.push('contact pitch equals an about paragraph');
  return errors.join('; ');
})()`;
const shareTags = `(() => {
  const meta = selector => document.querySelector(selector)?.content;
  const errors = [];
  if (meta('meta[property="og:title"]') !== document.title) errors.push('og:title is ' + meta('meta[property="og:title"]') + ', not the page title ' + document.title);
  if (meta('meta[property="og:description"]') !== meta('meta[name="description"]')) errors.push('og:description is not the page description');
  if (meta('meta[name="twitter:card"]') !== 'summary_large_image') errors.push('twitter:card is ' + meta('meta[name="twitter:card"]') + ', not summary_large_image');
  const absolute = value => /^https?:\\/\\//.test(value ?? '') ? new URL(value) : undefined;
  const image = meta('meta[property="og:image"]');
  if (!image) errors.push('og:image missing; build with --site or set site in astro.config.mjs');
  else if (absolute(image)?.pathname !== '/og.png') errors.push('og:image is ' + image + ', not an absolute URL ending /og.png');
  const url = meta('meta[property="og:url"]');
  const trim = path => path.replace(/\\/+$/, '');
  if (!url) errors.push('og:url missing; build with --site or set site in astro.config.mjs');
  else if (!absolute(url) || trim(absolute(url).pathname) !== trim(location.pathname)) errors.push('og:url is ' + url + ', not an absolute URL for ' + location.pathname);
  return errors.join('; ');
})()`;
const shareImage = `(async () => {
  const img = new Image();
  img.src = new URL('/og.png', location.origin).href;
  try {
    await img.decode();
  } catch {
    return '/og.png does not load';
  }
  return img.naturalWidth === 1200 && img.naturalHeight === 630 ? '' : '/og.png is ' + img.naturalWidth + 'x' + img.naturalHeight + ', not 1200x630';
})()`;
const introPitchShown = `(() => {
  const opacity = getComputedStyle(document.querySelector('.intro-pitch')).opacity;
  return opacity === '1' ? '' : 'proof line opacity is ' + opacity + ', not 1';
})()`;

// --- nav: each check returns an error string or ''
const NAV_IDS = ['projects', 'experience', 'about', 'contact'];
const navKit = `
  const errors = [];
  const marked = selector => [...document.querySelectorAll(selector + '[aria-current]')].map(a => a.hash).join() || 'nothing';
  const expectMarked = (where, want) => ['.rail-link', '.menu-link'].forEach(selector => {
    if (marked(selector) !== want) errors.push(where + ': ' + selector + ' marks ' + marked(selector) + ', expected ' + want);
  });
  // the heading a jump lands on; projects has no visible one, so its first row's title
  const headingOf = id => document.querySelector('#' + id + ' .section-title') ?? document.querySelector('#' + id + ' .project:first-of-type .project-title');
`;
const navCurrent = `(async () => {
  ${navKit}
  window.scrollTo({ top: 0, behavior: 'instant' });
  await ${frames};
  expectMarked('top of the page', 'nothing');
  for (const id of ${JSON.stringify(NAV_IDS.slice(0, -1))}) {
    document.getElementById(id).scrollIntoView({ behavior: 'instant' });
    await ${frames};
    expectMarked('#' + id + ' in view', '#' + id);
  }
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
  await ${frames};
  expectMarked('end of the page', '#contact');
  return errors.join('; ');
})()`;
// clicks each link, through the menu when asked, and checks the jump: hash and :target set, no history stop added,
// the heading on screen and below the header, its cue wiping in
const navJumps = viaMenu => `(async () => {
  ${navKit}
  const start = history.length;
  const menu = document.querySelector('.menu');
  const headerBottom = parseFloat(getComputedStyle(document.querySelector('.rail'), '::before').height) || 0;
  for (const id of ${JSON.stringify(NAV_IDS)}) {
    if (${viaMenu}) {
      document.querySelector('.menu-toggle').click();
      if (!menu.matches(':popover-open')) errors.push('menu does not open from its button');
    }
    document.querySelector('${viaMenu ? '.menu-link' : '.rail-link'}[href$="#' + id + '"]').click();
    await ${frames};
    if (menu.matches(':popover-open')) errors.push('menu stays open after its ' + id + ' link');
    if (location.hash !== '#' + id || !document.getElementById(id).matches(':target')) errors.push(id + ' is not the target after its link: hash ' + location.hash);
    const heading = headingOf(id).getBoundingClientRect();
    const top = ${viaMenu} ? headerBottom : 0;
    if (heading.top < top || heading.bottom > innerHeight) errors.push(id + ' heading lands at ' + Math.round(heading.top) + 'px, outside ' + Math.round(top) + '-' + innerHeight + 'px');
    const cue = getComputedStyle(headingOf(id), '::after').animationName;
    if (cue !== 'reveal') errors.push(id + ' heading cue is ' + cue);
  }
  if (history.length !== start) errors.push('nav clicks added ' + (history.length - start) + ' history entries');
  // the screenshot follows the check, so let the strip and scroll cue finish their fades
  await new Promise(r => setTimeout(r, 1000));
  return errors.join('; ');
})()`;
const openMenu = "document.querySelector('.menu-toggle').click()";
const menuOpen = `(() => {
  const menu = document.querySelector('.menu');
  if (!menu.matches(':popover-open')) return 'menu is not open';
  const top = menu.getBoundingClientRect().top;
  const strip = parseFloat(getComputedStyle(document.querySelector('.rail'), '::before').height);
  if (Math.abs(top - strip) > 0.5) return 'menu starts at ' + top + 'px, not under the header strip at ' + strip + 'px';
  const off = [...menu.querySelectorAll('a')].find(a => a.getBoundingClientRect().bottom > innerHeight || a.getBoundingClientRect().right > innerWidth);
  return off ? 'menu link off screen: ' + (off.textContent.trim() || off.getAttribute('aria-label')) : '';
})()`;
const menuShown = shown => `(() => {
  const toggle = getComputedStyle(document.querySelector('.menu-toggle')).display !== 'none';
  const rail = getComputedStyle(document.querySelector('.rail-nav')).display !== 'none';
  if (toggle !== ${shown}) return 'menu button ${shown ? 'hidden' : 'shown'} at ' + innerWidth + 'x' + innerHeight;
  if (rail === ${shown}) return 'rail links ${shown ? 'shown' : 'hidden'} at ' + innerWidth + 'x' + innerHeight;
  return '';
})()`;
const skipLink = `(() => {
  const skip = document.querySelector('.skip-link');
  if (document.querySelector('a[href], button') !== skip) return 'skip link is not the first stop';
  if (skip.getBoundingClientRect().bottom > 0) return 'skip link shows before it has focus';
  skip.focus();
  const r = skip.getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight) return 'focused skip link is off screen at ' + Math.round(r.top) + 'px';
  return document.getElementById(new URL(skip.href).hash.slice(1))?.tagName === 'MAIN' ? '' : 'skip link does not target main';
})()`;
// on a case page the links go to Home: nav.ts leaves the click to the browser and no link is current. run under
// reduced motion, since otherwise the page transition takes the click (transition-case-to-home)
const caseNavPlain = `(() => {
  let prevented;
  window.addEventListener('click', e => { prevented = e.defaultPrevented; e.preventDefault(); }, { once: true });
  document.querySelector('.rail-link').click();
  if (prevented !== false) return 'case page rail link click was taken over';
  return document.querySelector('[aria-current]') ? 'a link is current on a case page' : '';
})()`;

// --- motion: smooth scroll, split headings, experience entrances
const HEADINGS = '.project-title, .section-title';
const ROLE_ITEMS = '.experience-dates, .experience-body h3, .experience-company, .experience-body li';
const motionKit = `
  const atRest = el => { const t = getComputedStyle(el).transform; return t === 'none' || new DOMMatrix(t).isIdentity; };
`;
// returns an error string unless every heading is split, opal's letters wait below their line, and each heading's
// accessible text is its text as served
const headingsWaiting = `(async () => {
  ${motionKit}
  const served = new DOMParser().parseFromString(await (await fetch(location.href)).text(), 'text/html');
  const headings = [...document.querySelectorAll('${HEADINGS}')];
  const errors = [];
  if (headings.length !== served.querySelectorAll('${HEADINGS}').length) errors.push('found ' + headings.length + ' headings, the page serves ' + served.querySelectorAll('${HEADINGS}').length);
  for (const h of headings) {
    if (!h.querySelector('.split-char')) errors.push('#' + h.id + ' is not split');
    const want = served.getElementById(h.id).textContent.trim();
    const name = h.getAttribute('aria-label') ?? h.textContent.trim();
    if (name !== want) errors.push('#' + h.id + ' reads "' + name + '", not "' + want + '"');
  }
  const opal = [...document.querySelectorAll('#project-opal .split-char')];
  if (!opal.length || opal.some(atRest)) errors.push('opal title letters are at rest before it is in view');
  return errors.join('; ');
})()`;
// scrolls to Experience once the entrances are set up, and records the first role's title offset every frame for 1s
const watchEntrance = `(async () => {
  for (let i = 0; i < 180 && !document.querySelector('.split-char'); i++) await ${frames};
  const title = document.querySelector('.experience-role h3');
  ${showExperience};
  window.lowest = Infinity;
  for (const end = performance.now() + 1000; performance.now() < end; await new Promise(r => requestAnimationFrame(r))) {
    window.lowest = Math.min(window.lowest, new DOMMatrix(getComputedStyle(title).transform).m42);
  }
})()`;

// --- the sphere and the page transition
// returns an error string unless there is one sphere canvas, inside the intro, faded in, rendering and taking no
// pointer events, and no page-wide cloud canvas
const sphereCanvas = `(() => {
  const spheres = document.querySelectorAll('#intro [data-sphere]');
  if (spheres.length !== 1) return 'found ' + spheres.length + ' sphere canvases in the intro, not 1';
  const [sphere] = spheres;
  const errors = [];
  if (getComputedStyle(sphere).pointerEvents !== 'none') errors.push('sphere takes pointer events');
  if (sphere.dataset.visible !== 'true') errors.push('sphere has not faded in');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches && sphere.dataset.running !== 'true') errors.push('sphere is not rendering');
  if (document.querySelector('[data-cloud]')) errors.push('the old cloud canvas is still there');
  return errors.join('; ');
})()`;
// the sphere is lazy, so a scenario that measures it first waits for it to start
const sphereStarted = `(async () => {
  for (let i = 0; i < 180 && !document.querySelector('[data-sphere][data-visible]'); i++) await ${frames};
})()`;
// clicks the link and keeps whether the cover started and where the link goes in sessionStorage, which the page it
// opens can still read
const leaveThrough = selector => `(async () => {
  // transition.ts must be running, or the click is a plain navigation
  if (document.readyState !== 'complete') await new Promise(r => addEventListener('load', r, { once: true }));
  const link = document.querySelector('${selector}');
  link.click();
  const cover = document.querySelector('[data-page-transition]');
  const { pathname, hash } = new URL(link.href);
  sessionStorage.setItem('shots-leaving', JSON.stringify({ pathname, hash, covering: !!cover && !cover.hidden }));
})()`;
const leaveForArc = leaveThrough(`${row(ARC)} a[href*="/projects/"]`);
// injected before load: how a page opened through the transition looked before its scripts ran and right after
const watchArrival = `(() => {
  if (!sessionStorage.getItem('transition-arrive')) return;
  const seen = {};
  document.addEventListener('readystatechange', () => {
    if (document.readyState === 'interactive') seen.cssCover = document.documentElement.classList.contains('arriving');
  });
  document.addEventListener('DOMContentLoaded', () => {
    const cover = document.querySelector('[data-page-transition]');
    seen.drawnCover = !!cover && !cover.hidden;
    sessionStorage.setItem('shots-arrival', JSON.stringify(seen));
  });
})()`;
// returns an error string unless the click led to the link's page, and section if it has one, covered or not as
// `animated` says, and the page ends uncovered with nothing left over for the next navigation
const arrived = animated => `(() => {
  const left = JSON.parse(sessionStorage.getItem('shots-leaving') ?? '{}');
  const arrival = JSON.parse(sessionStorage.getItem('shots-arrival') ?? '{}');
  const cover = document.querySelector('[data-page-transition]');
  const trim = path => (path?.endsWith('/') ? path.slice(0, -1) : path);
  const errors = [];
  if (trim(location.pathname) !== trim(left.pathname)) errors.push('ended on ' + location.pathname + ', not ' + left.pathname);
  if (left.hash) {
    const section = document.getElementById(left.hash.slice(1))?.getBoundingClientRect();
    if (location.hash !== left.hash) errors.push('ended at ' + (location.hash || 'no hash') + ', not ' + left.hash);
    else if (!section || Math.abs(section.top) > innerHeight / 2) errors.push(left.hash + ' is not in view, its top at ' + section?.top);
  }
  if (document.documentElement.classList.contains('arriving')) errors.push('the page is still covered by css');
  if (sessionStorage.getItem('transition-arrive')) errors.push('the arrive flag was left set');
  if (${animated}) {
    if (!left.covering) errors.push('the click did not start covering');
    if (!arrival.cssCover) errors.push('the page it opened was not covered from first paint');
    if (!arrival.drawnCover) errors.push('the page it opened did not start under the drawn cover');
    if (!cover) errors.push('no transition canvas on the page it opened');
    else if (!cover.hidden) errors.push('the page it opened is still covered');
  } else {
    if (left.covering) errors.push('the click covered the page under reduced motion');
    if (cover) errors.push('a transition canvas under reduced motion');
  }
  return errors.join('; ');
})()`;
// injected before load: canvases give no webgl context, and warnings are kept for the check
const noWebgl = `(() => {
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    return /^webgl2?$/.test(type) ? null : getContext.call(this, type, ...rest);
  };
  window.warnings = [];
  const warn = console.warn;
  console.warn = (...args) => (window.warnings.push(String(args[0])), warn(...args));
})()`;
const FPS_SWEEP_MS = 2500;
const MIN_FPS = 50;
// the name of what draws the page's webgl, so a gpu scenario can tell a gpu from swiftshader
const webglRenderer = `(() => {
  const gl = document.createElement('canvas').getContext('webgl');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'no webgl';
})()`;
// summed rgb difference over which a pixel counts as changed, above png and antialiasing noise
const PIXEL_CHANGED = 24;
// returns an error string unless at least `share` of the pixels differ between two base64 pngs, decoded in the page
const sphereChanges = (shown, bare, share) => `(async () => {
  const pixels = async src => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const ctx = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, img.width, img.height).data;
  };
  const [a, b] = await Promise.all([${JSON.stringify(`data:image/png;base64,${shown}`)}, ${JSON.stringify(`data:image/png;base64,${bare}`)}].map(pixels));
  let changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > ${PIXEL_CHANGED}) changed++;
  }
  const got = changed / (a.length / 4);
  return got >= ${share} ? '' : 'the sphere changes ' + (got * 100).toFixed(2) + '% of the pixels, under ${share * 100}%';
})()`;

// --- case shots: a deck of windows beside the text on a wide page with js, else each shot under its paragraph.
// each shot's name in data order, its paragraph as [heading, 0-based index into the section's body], its file and
// how its caption starts
const CASE_SHOTS = {
  arc: [
    ['Hub', 'What it is', 0, 'arc-hub', 'The Hub:'],
    ['Brainstorm', 'Design before code', 0, 'arc-brainstorm', 'Brainstorm mode:'],
    ['Design', 'Design before code', 1, 'arc-design', 'Confirming the design:'],
    ['Run', 'How a run works', 1, 'arc-run', 'A run in lanes:'],
    ['Transcript', 'Reading an agent', 0, 'arc-agent', 'A failing test and the diff'],
    ['Question', 'Reading an agent', 1, 'arc-ask', 'A question answered in place'],
  ],
  siem: [
    ['Statistics', 'What it is', 0, 'siem-statistics', 'One day across every tenant'],
    ['Anomaly', 'What I worked on', 1, 'siem-anomaly', 'A risk score and'],
    ['AI review', 'What I worked on', 2, 'siem-investigation', 'The AI review on'],
    ['Assistant', 'What I worked on', 3, 'siem-assistant', 'The assistant on'],
    ['Attack graph', 'What I worked on', 4, 'siem-attack-graph', 'Denied probes and one'],
    ['MITRE', 'What I worked on', 5, 'siem-mitre', 'A week of detections'],
    ['Topology', 'How it works', 0, 'siem-topology', 'The live fleet:'],
  ],
};
// the share of the viewport height a paragraph's top passes to bring its shot forward, as the board draws it
const DECK_LINE = 0.45;
const deckKit = slug => `
  const shots = ${JSON.stringify(CASE_SHOTS[slug])};
  const deck = document.querySelector('.deck');
  const windows = [...document.querySelectorAll('.deck-window')];
  const barOf = w => w.querySelector('button');
  const nameOf = w => barOf(w).firstElementChild.textContent.trim();
  const errors = [];
  const settle = async () => {
    await ${frames};
    // the deck's own: the head's console pulses for ever
    await Promise.all((deck?.getAnimations({ subtree: true }) ?? []).map(a => a.finished));
  };
  // the front window is the one drawn at the stage's bottom-left corner, where no window behind reaches
  const front = () => {
    const r = deck.querySelector('.deck-stage').getBoundingClientRect();
    return windows.find(w => w.contains(document.elementFromPoint(r.left + 24, r.bottom - 24)));
  };
  // the whole stage on screen, its bottom at the viewport's: at the top of the page it starts below the fold
  const showStage = async () => {
    scrollBy({ top: Math.max(0, deck.querySelector('.deck-stage').getBoundingClientRect().bottom - innerHeight + 8), behavior: 'instant' });
    await settle();
  };
  const pressed = () => [...document.querySelectorAll('.case-chip[aria-pressed="true"]')].map(c => c.textContent.trim()).join(', ');
  const paragraph = (heading, i) => [...document.querySelectorAll('.case-section')]
    .find(s => s.querySelector('h2').textContent.trim() === heading).querySelectorAll('.prose p')[i];
  const toLine = async p => {
    scrollBy({ top: p.getBoundingClientRect().top - innerHeight * ${DECK_LINE} + 4, behavior: 'instant' });
    await settle();
  };
  // clicks a window behind where it shows: the top of its title bar, above the next window
  const clickBar = w => {
    const r = barOf(w).getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + 7);
    if (!barOf(w).contains(hit)) errors.push(nameOf(w) + ' title bar is covered where it shows');
    hit.click();
  };
  // expects shot i in front: its window at the front reading its number, its caption under the deck, its zoom on its file
  const expectFront = (when, i) => {
    const [name, , , file, caption] = shots[i];
    const shown = front();
    if (!shown) return errors.push(when + ': no window in front');
    if (nameOf(shown) !== name) return errors.push(when + ': ' + nameOf(shown) + ' in front, not ' + name);
    const num = String(i + 1).padStart(2, '0') + ' / ' + String(shots.length).padStart(2, '0');
    if (!barOf(shown).textContent.includes(num)) errors.push(when + ': ' + name + ' reads ' + barOf(shown).textContent.trim() + ', not ' + num);
    if (barOf(shown).getAttribute('aria-disabled') !== 'true') errors.push(when + ': the front title bar is not aria-disabled');
    if (barOf(shown).disabled) errors.push(when + ': the front title bar is disabled');
    const text = document.querySelector('.deck-caption').textContent.trim();
    if (!text.startsWith(caption)) errors.push(when + ': caption reads "' + text.slice(0, 40) + '", not ' + name + '’s');
    const full = shown.dataset.full;
    if (!new RegExp('/' + file + '\\\\.[\\\\w-]+\\\\.png$').test(full)) errors.push(when + ': zoom opens ' + full + ', not ' + file);
  };
  const chipsOf = i => [...document.querySelectorAll('.case-chip')].filter(c => c.textContent.trim() === String(i + 1).padStart(2, '0') + ' ' + shots[i][0]);
`;
// returns an error string unless the deck, front window first, and its caption, and nothing else, fit inside
// the viewport once it is stuck
const deckStuckFits = `
  scrollTo({ top: document.querySelector('.case-body').getBoundingClientRect().top + scrollY + 400, behavior: 'instant' });
  await settle();
  const stuckAt = parseFloat(getComputedStyle(deck).top);
  if (Math.abs(deck.getBoundingClientRect().top - stuckAt) > 1) errors.push(innerHeight + 'px high: deck is not stuck, its top at ' + deck.getBoundingClientRect().top);
  const parts = { 'front title bar': barOf(front()), 'front body': front().querySelector('.deck-body'), caption: document.querySelector('.deck-caption') };
  for (const [part, el] of Object.entries(parts)) {
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) errors.push(innerHeight + 'px high: ' + part + ' runs out of the viewport, ' + Math.round(r.top) + '-' + Math.round(r.bottom) + 'px');
  }
`;
// at 1440x900, before a resize to 1440x650: the deck in data order with the first shot in front, no inline shot,
// and the stuck deck fitting the window. kept for the check after the resize
const deckOpens = slug => `(async () => {
  await document.fonts.ready;
  ${deckKit(slug)}
  if (!deck?.checkVisibility()) return void (window.deckErrors = 'no deck shown');
  const names = windows.map(nameOf);
  if (names.join() !== shots.map(s => s[0]).join()) errors.push('windows read ' + names.join(', '));
  await showStage();
  expectFront('opened', 0);
  const inline = [...document.querySelectorAll('.case-section figure')].filter(f => f.checkVisibility());
  if (inline.length) errors.push(inline.length + ' inline shots shown beside the deck');
  ${deckStuckFits}
  window.deckErrors = errors.join('; ');
})()`;
const deckFitsShort = slug => `(async () => {
  ${deckKit(slug)}
  ${deckStuckFits}
  return [window.deckErrors, ...errors].filter(Boolean).join('; ');
})()`;
// scrolls each paragraph past the reading line and expects the shot it brings forward, or none for one with no shot
const deckScrolls = (slug, steps) => `(async () => {
  await document.fonts.ready;
  ${deckKit(slug)}
  for (const [heading, i, shot] of ${JSON.stringify(steps)}) {
    await toLine(paragraph(heading, i));
    const when = '"' + heading + '" p' + (i + 1) + ' past the line';
    expectFront(when, shot);
    const want = chipsOf(shot).map(c => c.textContent.trim()).join(', ');
    if (pressed() !== want) errors.push(when + ': chips pressed [' + pressed() + '], not [' + want + ']');
  }
  return errors.join('; ');
})()`;
// a click on a window behind brings it forward; then focus moves to Run's title bar for an Enter
const deckClicks = `(async () => {
  await document.fonts.ready;
  ${deckKit('arc')}
  await showStage();
  clickBar(windows[2]);
  await settle();
  expectFront('Design title bar clicked', 2);
  barOf(windows[3]).focus({ preventScroll: true });
  window.deckErrors = errors.join('; ');
})()`;
// after Enter on Run's title bar: Run in front and focus still on its bar; then focus moves to the Brainstorm chip
const deckBarEntered = `(async () => {
  ${deckKit('arc')}
  await settle();
  expectFront('Enter on Run’s title bar', 3);
  if (document.activeElement !== barOf(windows[3])) errors.push('focus left Run’s title bar after it raised its window, to ' + document.activeElement.tagName);
  chipsOf(1)[0].focus({ preventScroll: true });
  window.deckErrors = [window.deckErrors, ...errors].filter(Boolean).join('; ');
})()`;
// after Enter on the Brainstorm chip; then Tab is walked from the start of the case text, recording each stop
const deckChipEntered = `(async () => {
  ${deckKit('arc')}
  await settle();
  expectFront('Enter on the 02 Brainstorm chip', 1);
  if (pressed() !== '02 Brainstorm') errors.push('chips pressed [' + pressed() + '] after Enter on 02 Brainstorm');
  window.deckErrors = [window.deckErrors, ...errors].filter(Boolean).join('; ');
  const start = document.querySelector('.case-body');
  start.tabIndex = -1;
  start.focus({ preventScroll: true });
  window.tabbed = new Set();
  document.addEventListener('focusin', e => window.tabbed.add(e.target));
})()`;
// tabbing scrolls the page, which can change the front window mid-walk, so only the count of zooms reached is fixed:
// one, the front window's, as a window behind takes no Tab stop
const deckTabbed = `(() => {
  const missed = [...document.querySelectorAll('.case-chip, .deck-bar')].filter(el => !window.tabbed.has(el));
  const errors = missed.map(el => el.textContent.trim() + ' is not reached by Tab');
  const zooms = [...document.querySelectorAll('.deck-body')].filter(el => window.tabbed.has(el)).map(el => el.getAttribute('aria-label'));
  if (zooms.length !== 1) errors.push('Tab reached ' + zooms.length + ' zooms [' + zooms.join(', ') + '], not the front one alone');
  return [window.deckErrors, ...errors].filter(Boolean).join('; ');
})()`;
// arc's seven chips (Hub has two), six title bars and the front window's zoom, in the order Tab reaches them
const DECK_TABS = 14;
// under reduced motion a raise moves the window at once: no transition is declared or running
const deckStill = `(async () => {
  await document.fonts.ready;
  ${deckKit('arc')}
  await showStage();
  const moving = windows.filter(w => getComputedStyle(w).transitionDuration.split(',').some(d => parseFloat(d) > 0));
  if (moving.length) errors.push(moving.map(nameOf).join(', ') + ' transition under reduced motion');
  clickBar(windows[2]);
  // reading the style starts any transition the raise declares
  getComputedStyle(windows[2]).translate;
  const running = deck.getAnimations({ subtree: true }).length;
  if (running) errors.push(running + ' animations run after a raise under reduced motion');
  expectFront('Design title bar clicked, at once', 2);
  return errors.join('; ');
})()`;
// returns an error string unless there is no deck or chip and each shot shows once, under its owning paragraph, as
// a link to its full-size file wrapping its title bar and image, then its caption, and loads. the images are lazy and
// a capture never scrolls to them, so they are forced to load first
const inlineShots = slug => `(async () => {
  const shots = ${JSON.stringify(CASE_SHOTS[slug])};
  const errors = [];
  if (document.querySelector('.deck')?.checkVisibility()) errors.push('the deck is shown');
  const chips = [...document.querySelectorAll('.case-chip')].filter(c => c.checkVisibility());
  if (chips.length) errors.push(chips.length + ' chips shown');
  const figures = [...document.querySelectorAll('.case-section figure')].filter(f => f.checkVisibility());
  const placed = figures.map(f => {
    const section = f.closest('.case-section');
    const before = [...section.querySelectorAll('.prose p')].filter(p => p.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING);
    const link = f.querySelector('a[href]');
    const name = link?.firstElementChild?.firstElementChild?.textContent.trim();
    return { f, link, name, at: section.querySelector('h2').textContent.trim() + ' p' + before.length };
  });
  const got = placed.map(p => p.name + ' under ' + p.at).join(', ');
  const want = shots.map(([name, heading, i]) => name + ' under ' + heading + ' p' + (i + 1)).join(', ');
  if (got !== want) errors.push('inline shots are [' + got + '], not [' + want + ']');
  placed.forEach(({ f, link, name }, i) => {
    const file = shots[i]?.[3];
    if (!link || !new RegExp('/' + file + '\\\\.[\\\\w-]+\\\\.png$').test(link.getAttribute('href'))) errors.push(name + ' links to ' + link?.getAttribute('href') + ', not its full-size ' + file);
    if (link?.getAttribute('aria-label') !== 'Open ' + name + ' full size') errors.push(name + ' link reads ' + link?.getAttribute('aria-label'));
    if (!link?.querySelector('img')) errors.push(name + ' image is not inside its link');
    if (!f.querySelector(':scope > figcaption')?.textContent.trim().startsWith(shots[i]?.[4])) errors.push(name + ' caption is missing');
  });
  await Promise.all(placed.map(async ({ link, name }) => {
    const img = link?.querySelector('img');
    if (!img) return;
    img.loading = 'eager';
    try { await img.decode(); } catch { errors.push(name + ' image does not load: ' + img.currentSrc); }
  }));
  return errors.join('; ');
})()`;

const SCENARIOS = [
  { name: 'desktop', viewport: desktop, waitMs: 7000, check: titleFits },
  // role words change every 5s; 6.2s lands inside the wipe of the second word
  { name: 'role-wipe', viewport: desktop, waitMs: 6200 },
  { name: 'light', viewport: desktop, waitMs: 6000, eval: toggleTheme },
  { name: 'phone-390', viewport: phone, waitMs: 6000, check: titleFits },
  { name: 'reduced-motion', viewport: desktop, waitMs: 1500, reduced: true, check: pulsesStill },
  { name: 'projects', viewport: desktop, waitMs: 1500, clip: '#projects', check: projectsFit },
  { name: 'projects-light', viewport: desktop, waitMs: 1500, eval: toggleTheme, clip: '#projects', check: projectsFit },
  { name: 'projects-phone-390', viewport: phone, waitMs: 1500, clip: '#projects', check: projectsFit },
  { name: 'projects-phone-light', viewport: phone, waitMs: 1500, eval: toggleTheme, clip: '#projects', check: projectsFit },
  { name: 'project-links', viewport: desktop, waitMs: 500, check: projectLinksLoad, step: 'every View project link loads' },
  { name: 'column-home', viewport: desktopWide, waitMs: 1500, check: columnHeld, step: 'Home at 1920px: every section block starts on the content column edge, the column no wider than --columnWidth' },
  { name: 'column-case', viewport: desktopWide, page: 'projects/arc', waitMs: 1000, check: columnHeld, step: 'arc case page at 1920px: every block starts on the content column edge, the column no wider than --columnWidth' },
  ...['arc', 'siem', 'opal'].flatMap(slug => [
    [`case-${slug}`, desktop, false],
    [`case-${slug}-phone-390-light`, phone, true],
  ].map(([name, viewport, light]) => ({
    name,
    viewport,
    page: `projects/${slug}`,
    waitMs: 1000,
    eval: light ? toggleTheme : undefined,
    check: allOf(
      readable('.case', slug === 'opal' ? caseText : `${caseText}, ${light ? shotText : deckText}`),
      noScene,
      ...(light && CASE_SHOTS[slug] ? [inlineShots(slug)] : []),
    ),
    clip: '.case',
    step: `${slug} case study at ${viewport.width}px, ${light ? 'light' : 'dark'}: fits the width, text at 4.5:1 or more, the finished visual with no scene${light && CASE_SHOTS[slug] ? ', each shot once under its paragraph and loaded' : ''}`,
  }))),
  ...['arc', 'siem'].flatMap(slug => [
    {
      name: `case-${slug}-deck`,
      viewport: desktop,
      page: `projects/${slug}`,
      waitMs: 500,
      eval: deckOpens(slug),
      resize: { ...desktop, height: 650 },
      check: deckFitsShort(slug),
      step: `${slug} case page at 1440x900: ${CASE_SHOTS[slug].length} windows in data order, ${CASE_SHOTS[slug][0][0]} in front with its number, caption and zoom on its file, no inline shot; the stuck deck inside the viewport at 1440x900 and 1440x650`,
    },
    {
      name: `case-${slug}-phone-390`,
      viewport: phone,
      page: `projects/${slug}`,
      waitMs: 1000,
      check: allOf(inlineShots(slug), readable('.case', `${caseText}, ${shotText}`)),
      clip: '.case',
      step: `${slug} case page on a 390px phone: no deck or chips, each shot once under its paragraph as a link to its full-size file with its caption, loaded, nothing wider than the screen`,
    },
  ]),
  {
    name: 'case-arc-deck-scroll',
    viewport: desktop,
    page: 'projects/arc',
    waitMs: 500,
    check: deckScrolls('arc', [['Design before code', 1, 2], ['How a run works', 0, 2], ['Work bigger than one run', 0, 0]]),
    step: 'arc case page scrolled: Design before code p2 past the line brings Design forward with only its chip pressed, How a run works p1 (no shot) leaves it, Work bigger than one run p1 brings Hub back',
  },
  {
    name: 'case-siem-deck-scroll',
    viewport: desktop,
    page: 'projects/siem',
    waitMs: 500,
    check: deckScrolls('siem', [['What I worked on', 4, 4]]),
    step: 'siem case page scrolled: What I worked on p5 past the line brings Attack graph forward with only its chip pressed',
  },
  {
    name: 'case-arc-deck-click',
    viewport: desktop,
    page: 'projects/arc',
    waitMs: 500,
    eval: deckClicks,
    input: [{ key: 'Enter' }, { eval: deckBarEntered }, { key: 'Enter' }, { eval: deckChipEntered }, ...Array(DECK_TABS).fill({ key: 'Tab' })],
    check: deckTabbed,
    step: 'arc case page: a click on a window behind and Enter on a title bar or a chip bring that shot forward, focus stays on the title bar, every chip and title bar and the front zoom alone are reached by Tab',
  },
  {
    name: 'case-arc-deck-reduced-motion',
    viewport: desktop,
    page: 'projects/arc',
    waitMs: 500,
    reduced: true,
    check: deckStill,
    step: 'arc case page under reduced motion: the deck windows have no transition and a raise is immediate',
  },
  {
    name: 'case-arc-no-js',
    viewport: desktop,
    page: 'projects/arc',
    waitMs: 500,
    noJs: true,
    check: allOf(inlineShots('arc'), readable('.case', `${caseText}, ${shotText}`)),
    clip: '.case',
    step: 'arc case page at 1440px without js: no deck or chips, each shot once under its paragraph as a link to its full-size file with its caption, loaded',
  },
  {
    name: 'case-arc-deck-light',
    viewport: desktop,
    page: 'projects/arc',
    waitMs: 1000,
    eval: toggleTheme,
    check: readable('.case', `${caseText}, ${deckText}`),
    step: 'arc case page at 1440px, light: the chips, a pressed one included, and the deck caption at 4.5:1 or more',
  },
  { name: 'header-phone-top', viewport: phone, waitMs: 1000, check: headerBar(false), step: 'top of the page on a 390px phone: header strip clear, the intro whole' },
  ...[
    ['header-phone-scrolled', '', false],
    ['header-phone-scrolled-light', '', true],
    ['header-case-phone-scrolled', 'projects/arc', false],
  ].map(([name, page, light]) => ({
    name,
    viewport: phone,
    page,
    waitMs: 1000,
    eval: light ? `${toggleTheme}; ${showTitle}` : showTitle,
    check: headerBar(true),
    step: `${page || 'home'} scrolled on a 390px phone, ${light ? 'light' : 'dark'}: a title under the header, covered by a full-width strip in the page background below kt_ and the toggle`,
  })),
  { name: 'header-desktop-scrolled', viewport: desktop, waitMs: 500, eval: showTitle, check: noHeaderBar, step: 'scrolled at 1440px: no header strip' },
  { name: 'nav-current', viewport: desktop, waitMs: 1000, check: navCurrent, step: 'scrolling to each section marks only its rail and menu link current, none at the top, contact at the end' },
  { name: 'nav-current-tall', viewport: { ...desktop, height: 1300 }, waitMs: 1000, check: navCurrent, step: 'at 1440x1300: scrolling to each section marks only its rail and menu link current, none at the top, contact at the end' },
  { name: 'nav-jumps', viewport: desktop, waitMs: 1000, check: navJumps(false), step: 'each rail link jumps to its section: target set, heading on screen with its cue, no history entries added' },
  {
    name: 'nav-cue-reduced-motion',
    viewport: desktop,
    page: '#about',
    waitMs: 500,
    reduced: true,
    check: `getComputedStyle(document.querySelector('#about .section-title'), '::after').animationName === 'none' ? '' : 'arrival cue animates under reduced motion'`,
    step: 'opened at /#about under reduced motion: no arrival cue',
  },
  { name: 'nav-case-page', viewport: desktop, page: 'projects/arc', reduced: true, waitMs: 500, check: caseNavPlain, step: 'case page under reduced motion: rail links are plain links to Home, none current' },
  { name: 'skip-link', viewport: desktop, waitMs: 500, check: skipLink, step: 'skip link is the first stop, hidden until focused, on screen when focused, targets main' },
  { name: 'menu-desktop', viewport: desktop, waitMs: 500, check: menuShown(false), step: 'at 1440x900: rail links shown, no menu button' },
  { name: 'menu-short-window', viewport: { ...desktop, height: 650 }, waitMs: 500, check: menuShown(true), step: 'at 1440x650: rail links hidden, menu button shown' },
  {
    name: 'menu-phone-jumps',
    viewport: phone,
    waitMs: 1000,
    check: allOf(menuShown(true), navJumps(true)),
    step: 'each menu link on a 390px phone opens from the button, closes on the tap and jumps: heading below the header strip, no history entries added',
  },
  ...[
    ['menu-phone-open', false],
    ['menu-phone-open-light', true],
  ].map(([name, light]) => ({
    name,
    viewport: phone,
    waitMs: 800,
    eval: light ? `${toggleTheme}; ${showTitle}; ${openMenu}` : `${showTitle}; ${openMenu}`,
    check: allOf(menuOpen, readable('.menu', '.menu-link')),
    step: `menu open on a 390px phone, ${light ? 'light' : 'dark'}: under the header strip, every link on screen, text at 4.5:1 or more`,
  })),
  ...orbitScenarios,
  ...opalScenarios,
  ...steadyScenarios,
  {
    name: 'scene-opal-2-phone-390',
    viewport: phone,
    waitMs: 1000,
    eval: toPlay(OPAL, 2),
    check: allOf(
      showsScreen(OPAL, 2),
      readable(row(OPAL), `${sceneText}, .phone-names button`),
      textInRow(OPAL, CAPTIONS),
    ),
    step: 'opal scene on a 390px phone, Pal clicked: only the Pal screen in the phone, its name marked and its caption shown, within the width, the caption uncovered',
  },
  {
    name: 'scenes-anchor',
    viewport: desktop,
    page: '#experience',
    waitMs: 1500,
    check: `(() => {
      ${timelineKit}
      const errors = [];
      const heading = document.querySelector('#experience h2').getBoundingClientRect();
      if (heading.top < 0 || heading.bottom > innerHeight) errors.push('experience heading is not in the viewport');
      const behind = roles.filter(role => role.getBoundingClientRect().top < reading && !role.hasAttribute('data-reached'));
      if (behind.length) errors.push(behind.length + ' roles above the reading line are not reached');
      return errors.join('; ');
    })()`,
    step: 'opened at /#experience: the heading is in view, the timeline drawn to the reading line',
  },
  {
    name: 'scenes-reduced-motion',
    viewport: desktop,
    waitMs: 1000,
    reduced: true,
    eval: `(async () => {
      const { bottom } = document.getElementById('experience').getBoundingClientRect();
      for (let y = 0; y <= scrollY + bottom; y += innerHeight / 4) {
        window.scrollTo({ top: y, behavior: 'instant' });
        await ${frames};
      }
      ${show('projects')};
    })()`,
    check: allOf(pulsesStill, `(() => {
      ${sceneKit}
      const projects = document.getElementById('projects');
      const errors = [];
      if (projects.querySelector('[data-step]')) errors.push('a row has a step under reduced motion');
      if (document.querySelector('[data-drawing]')) errors.push('the timeline draws under reduced motion');
      const hidden = [...projects.querySelectorAll('.scene-captions li')].filter(el => !onScreen(el));
      if (hidden.length) errors.push(hidden.length + ' step captions are not listed');
      const unlit = [...projects.querySelectorAll('.console .p')].filter(el => !onScreen(el) || opacityOf(el) !== '1');
      if (unlit.length) errors.push(unlit.length + ' console panels are not shown fully lit');
      if ([...projects.querySelectorAll('.cmd')].some(onScreen)) errors.push('a command box shows');
      return errors.join('; ');
    })()`, showsScreen(OPAL, 0)),
    clip: '#projects',
    step: 'scenes under reduced motion: no steps, every console panel lit, pulses still, every caption listed, no command box, the phone on its first screen with no names',
  },
  ...[
    {
      id: 'experience',
      text: 'h2, h3, .experience-dates, .experience-company, .experience-body li, .inline-link',
      check: ({ width }) => oneLiners(width >= 1440 ? 1 : 2),
      claims: ({ width }) => `${width >= 1440 ? 'every bullet one line' : 'every bullet at most two lines'}, no bullet is a link, the first role links once to the SIEM page`,
    },
    {
      id: 'about',
      text: 'h2, .prose p, .about-facts dt, .about-facts dd',
      check: ({ width }) => aboutLayout(width <= 1040),
      claims: ({ width }) => `two paragraphs, the four facts ${width <= 1040 ? 'stacked under' : 'beside'} the text`,
    },
    {
      id: 'contact',
      text: 'h2, .contact-pitch, .contact-links a, .contact-meta',
      check: () => contactTrimmed,
      claims: () => 'the pitch repeats nothing from About',
    },
  ].flatMap(({ id, text, check, claims }) => [
    [id, desktop, false],
    [`${id}-light`, desktop, true],
    [`${id}-phone-390`, phone, false],
    [`${id}-phone-390-light`, phone, true],
  ].map(([name, viewport, light]) => ({
    name,
    viewport,
    waitMs: 1500,
    eval: light ? `${toggleTheme}; ${show(id)}` : show(id),
    check: allOf(readable(`#${id}`, text), check(viewport)),
    clip: `#${id}`,
    step: `${id} section at ${viewport.width}px, ${light ? 'light' : 'dark'}: fits the width, text at 4.5:1 or more, ${claims(viewport)}`,
  }))),
  ...[
    ['hero-proof', desktop, false],
    ['hero-proof-light', desktop, true],
    ['hero-proof-phone-390', phone, false],
    ['hero-proof-phone-390-light', phone, true],
  ].map(([name, viewport, light]) => ({
    name,
    viewport,
    waitMs: 6000,
    eval: light ? toggleTheme : undefined,
    check: allOf(heroProof(viewport.width >= 1440 ? 2 : Infinity), readable('.intro-pitch', 'p, .inline-link')),
    step: `hero proof line at ${viewport.width}px, ${light ? 'light' : 'dark'}: at most two lines (1440 only), SIEM linked to /projects/siem, Download CV below it, text at 4.5:1 or more`,
  })),
  // :hover in the selector also fails the check when the mouse missed the link
  ...[
    ['hero-proof-hover', false],
    ['hero-proof-hover-light', true],
  ].map(([name, light]) => ({
    name,
    viewport: desktop,
    waitMs: 6000,
    eval: light ? toggleTheme : undefined,
    hover: '.intro-pitch .inline-link',
    check: readable('.intro-pitch', '.inline-link:hover'),
    step: `hero SIEM link hovered at 1440px, ${light ? 'light' : 'dark'}: its text stays at 4.5:1 or more`,
  })),
  ...[
    ['share-tags', ''],
    ['share-tags-case', 'projects/siem'],
  ].map(([name, page]) => ({
    name,
    viewport: desktop,
    page,
    waitMs: 300,
    check: shareTags,
    step: `${page || 'home'} head: og:title is the page title, og:description its description, twitter:card summary_large_image, og:image an absolute /og.png URL, og:url absolute for this page`,
  })),
  { name: 'share-image', viewport: desktop, waitMs: 300, check: shareImage, step: 'the served /og.png is a 1200x630 image' },
  {
    name: 'og',
    viewport: { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false },
    waitMs: 7000,
    check: allOf(titleFits, sphereCanvas, introPitchShown),
    step: 'Home first screen at 1200x630 for the share image: title fits, sphere drawn, proof line shown',
  },
  {
    name: 'experience-focus',
    viewport: desktop,
    waitMs: 500,
    eval: `${showExperience}; document.querySelector('#experience .button').focus()`,
    check: `(() => {
      const button = document.querySelector('#experience .button');
      return button.matches(':focus-visible') && getComputedStyle(button).outlineStyle !== 'none' ? '' : 'download cv button shows no focus ring';
    })()`,
    clip: '#experience',
    step: 'experience download cv button focused: focus ring visible',
  },
  {
    name: 'experience-draw-start',
    viewport: desktop,
    waitMs: 1000,
    eval: `(() => { ${timelineKit} scrollToLine(roles[0].getBoundingClientRect().top, ${READING_LINE + CLEAR}); })()`,
    check: allOf(drawing(true), rolesAre(`() => ({ reached: false, fill: '0', filled: false, drawn: 0 })`)),
    clip: '#experience',
    step: 'experience timeline with the reading line above the first role: nothing reached, every marker hollow, no accent line',
  },
  {
    name: 'experience-draw-mid',
    viewport: desktop,
    waitMs: 1000,
    eval: `(() => {
      ${timelineKit}
      const { top, height } = roles[0].getBoundingClientRect();
      scrollToLine(top + height / 2, ${READING_LINE});
    })()`,
    check: allOf(drawing(true), rolesAre(`i => [
      { reached: true, filled: true, drawn: 'part' },
      { reached: false, fill: '0', filled: false, drawn: 0 },
    ][i]`)),
    clip: '#experience',
    step: 'experience timeline with the reading line inside the first role: its marker filled and its line part drawn, the second role untouched',
  },
  {
    name: 'experience-draw-end',
    viewport: desktop,
    waitMs: 1000,
    eval: `(() => { ${timelineKit} scrollToLine(list.getBoundingClientRect().bottom, ${READING_LINE - CLEAR}); })()`,
    check: allOf(drawing(true), rolesAre(`() => ({ reached: true, fill: '1', filled: true, drawn: 1 })`)),
    clip: '#experience',
    step: 'experience timeline scrolled past the list: every role reached, every marker filled, the whole line accent',
  },
  {
    name: 'experience-reduced-motion',
    viewport: desktop,
    waitMs: 1000,
    reduced: true,
    eval: showExperience,
    check: allOf(drawing(false), rolesAre(`() => ({ filled: true, drawn: 1 })`)),
    clip: '#experience',
    step: 'experience timeline under reduced motion: not drawing, every marker filled, the whole line accent',
  },
  {
    name: 'smooth-wheel',
    viewport: desktop,
    waitMs: 1500,
    wheel: { deltaY: 800 },
    after: `${frames}.then(() => (window.glided = scrollY))`,
    check: `(() => {
      if (!document.documentElement.classList.contains('lenis')) return 'html has no lenis class';
      if (!(window.glided > 0 && window.glided < 800)) return 'two frames after the wheel the page was at ' + window.glided + ', not part way to 800';
      return Math.abs(scrollY - 800) <= 2 ? '' : 'the glide settled at ' + scrollY + ', not 800';
    })()`,
    step: 'a real 800px wheel at 1440px: the page glides, part way two frames in, at 800 once settled',
  },
  {
    name: 'smooth-nav-jump',
    viewport: desktop,
    waitMs: 1500,
    wheel: { deltaY: 3000 },
    after: `document.querySelector('.rail-link[href$="#about"]').click()`,
    check: `(() => {
      if (location.hash !== '#about') return 'hash is ' + location.hash + ', not #about';
      const r = document.querySelector('#about .section-title').getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight ? '' : 'about heading at ' + Math.round(r.top) + 'px, outside the viewport';
    })()`,
    step: 'the about rail link clicked during a 3000px wheel glide: the page lands on about and stays',
  },
  {
    name: 'smooth-menu-wheel',
    // the menu's 292px of content overflows only below ~391px tall at this width
    viewport: { ...desktop, height: 360 },
    waitMs: 800,
    eval: `${openMenu}; window.startY = scrollY`,
    wheel: { at: '.menu', deltaY: 300 },
    check: `(() => {
      const menu = document.querySelector('.menu');
      if (menu.scrollHeight <= menu.clientHeight) return 'menu content (' + menu.scrollHeight + 'px) fits its ' + menu.clientHeight + 'px at ' + innerWidth + 'x' + innerHeight + ', so a wheel over it is untested';
      if (!menu.matches(':popover-open')) return 'menu is not open';
      if (menu.scrollTop <= 0) return 'menu did not scroll under the wheel';
      return scrollY === window.startY ? '' : 'the page moved from ' + window.startY + ' to ' + scrollY + ' under the menu';
    })()`,
    step: 'a 300px wheel over the open menu at 1440x360, where it overflows: the menu scrolls, the page stays',
  },
  {
    name: 'headings-waiting',
    viewport: desktop,
    waitMs: 1500,
    check: headingsWaiting,
    step: 'top of the page at 1440px: every project and section heading split into letters, opal’s waiting below its line, each heading read by its own text',
  },
  {
    name: 'headings-revealed',
    viewport: desktop,
    waitMs: 1500,
    eval: show('about'),
    check: `(() => {
      ${motionKit}
      const chars = [...document.querySelectorAll('#about .section-title .split-char')];
      if (!chars.length) return 'about title is not split';
      const moving = chars.filter(c => !atRest(c));
      return moving.length ? moving.length + ' about title letters are not at rest' : '';
    })()`,
    step: 'about scrolled into view: its title letters have risen to rest',
  },
  {
    name: 'experience-enter',
    viewport: desktop,
    waitMs: 1000,
    eval: watchEntrance,
    check: `(() => {
      ${motionKit}
      const errors = [];
      if (!(window.lowest < -0.5)) errors.push('first role title went no higher than ' + window.lowest + 'px, so it did not overshoot');
      const entered = [...document.querySelectorAll('.experience-role')].filter(role => role.getBoundingClientRect().top < innerHeight);
      const items = entered.flatMap(role => [...role.querySelectorAll('${ROLE_ITEMS}')]);
      if (!items.length) errors.push('no role entered the viewport');
      const unsettled = items.filter(el => !atRest(el) || getComputedStyle(el).opacity !== '1');
      if (unsettled.length) errors.push(unsettled.length + ' entered role items are not at rest and opaque');
      return errors.join('; ');
    })()`,
    clip: '#experience',
    step: 'experience scrolled into view: the first role springs in past its rest and settles within a second, every item opaque',
  },
  {
    name: 'motion-reduced',
    viewport: desktop,
    waitMs: 1000,
    reduced: true,
    eval: showExperience,
    check: `(() => {
      const errors = [];
      if (document.documentElement.classList.contains('lenis')) errors.push('smooth scroll is on');
      if (document.querySelector('.split-char')) errors.push('a heading is split');
      const styled = [...document.querySelectorAll('${ROLE_ITEMS}')].filter(el => el.style.transform || el.style.opacity);
      if (styled.length) errors.push(styled.length + ' experience items carry an inline transform or opacity');
      return errors.join('; ');
    })()`,
    step: 'experience under reduced motion: no smooth scroll, no split headings, no entrance styles',
  },
  ...[
    ['sphere-hero', desktop, false],
    ['sphere-hero-phone-390', phone, false],
    ['sphere-hero-light', desktop, true],
  ].map(([name, viewport, light]) => ({
    name,
    viewport,
    // the canvas fades in over 3s
    waitMs: 3500,
    eval: light ? toggleTheme : undefined,
    check: allOf(sphereCanvas, hitsText('[data-intro-name]')),
    sphereVisible: 0.02,
    step: `top of the page at ${viewport.width}px, ${light ? 'light' : 'dark'}: one sphere canvas in the intro, rendering, visible and taking no pointer events, no cloud canvas, the intro name uncovered`,
  })),
  {
    name: 'sphere-offscreen',
    viewport: desktop,
    waitMs: 1000,
    eval: `(async () => { await ${sphereStarted}; ${showExperience}; })()`,
    check: `document.querySelector('[data-sphere]').dataset.running === 'false' ? '' : 'the sphere still renders with the intro off screen'`,
    step: 'experience scrolled into view: the sphere stops rendering while the intro is off screen',
  },
  {
    name: 'sphere-reduced-motion',
    viewport: desktop,
    waitMs: 1000,
    reduced: true,
    eval: `(async () => {
      await ${sphereStarted};
      window.framesAsked = 0;
      const ask = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = callback => (window.framesAsked++, ask(callback));
    })()`,
    check: allOf(sphereCanvas, `window.framesAsked ? window.framesAsked + ' animation frames requested under reduced motion' : ''`),
    sphereVisible: 0.02,
    step: 'top of the page under reduced motion: the sphere drawn once and visible, and nothing requests an animation frame for a second',
  },
  {
    name: 'sphere-no-webgl',
    viewport: desktop,
    waitMs: 1000,
    init: noWebgl,
    eval: toPlay(OPAL, 2),
    check: allOf(
      `document.querySelector('[data-sphere][data-visible]') ? 'the sphere drew with no webgl' : ''`,
      `window.warnings.some(w => w.startsWith('sphere failed to start')) ? '' : 'no warning that the sphere failed to start'`,
      `window.warnings.some(w => w.startsWith('page transition failed to start')) ? '' : 'no warning that the page transition failed to start'`,
      showsScreen(OPAL, 2),
      `document.querySelector('.split-char') ? '' : 'headings are not split'`,
    ),
    step: 'no webgl: no sphere and no page transition, a warning for each and no error; the opal row still steps when a name is clicked and the headings still split',
  },
  {
    name: 'phone-fps',
    viewport: phone,
    gpu: true,
    throttle: 4,
    waitMs: 0,
    eval: `(async () => {
      await ${sphereStarted};
      const end = scrollY + document.getElementById('projects').getBoundingClientRect().bottom;
      const begin = performance.now();
      let count = 0;
      for (let now = begin; now - begin < ${FPS_SWEEP_MS}; now = await new Promise(r => requestAnimationFrame(r))) {
        window.scrollTo({ top: end * (now - begin) / ${FPS_SWEEP_MS}, behavior: 'instant' });
        count++;
      }
      window.fps = count / ((performance.now() - begin) / 1000);
    })()`,
    check: `window.fps >= ${MIN_FPS} ? '' : 'scrolling from the sphere through the projects ran at ' + window.fps.toFixed(1) + ' fps, under ${MIN_FPS}'`,
    step: `from the top through the projects, one step per frame over ${FPS_SWEEP_MS / 1000}s on a 390px phone, cpu slowed 4x, on a gpu: ${MIN_FPS} fps or more`,
  },
  ...[
    ['transition', desktop, false],
    ['transition-phone-390', phone, false],
    ['transition-reduced-motion', desktop, true],
  ].map(([name, viewport, reduced]) => ({
    name,
    viewport,
    reduced,
    init: watchArrival,
    eval: leaveForArc,
    navigates: /^\/projects\//,
    // the arriving dissolve runs 600ms after load
    waitMs: 1500,
    check: arrived(!reduced),
    step: reduced
      ? 'arc View project clicked under reduced motion: the arc page opens at once, with no cover on either page'
      : `arc View project clicked at ${viewport.width}px: home starts covering, the arc page opens covered from first paint, then under the drawn cover, and ends uncovered with no flag left set`,
  })),
  {
    name: 'transition-case-to-home',
    viewport: desktop,
    page: 'projects/arc',
    init: watchArrival,
    eval: leaveThrough('.rail-link'),
    navigates: /^\/$/,
    waitMs: 1500,
    check: arrived(true),
    step: 'arc case page, first rail link clicked: the page dissolves, Home opens covered at that section and ends uncovered there',
  },
];
// the viewport point at the centre of a selector, or of the viewport with none
const centreOf = selector => `(() => {
  const r = ${selector ? `document.querySelector('${selector}').getBoundingClientRect()` : '{ left: 0, top: 0, width: innerWidth, height: innerHeight }'};
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`;
// the page-space rect of a selector, for a screenshot of a section taller than the viewport
const clipOf = selector => `(() => {
  const r = document.querySelector('${selector}').getBoundingClientRect();
  return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height, scale: 1 };
})()`;
// the software renderer's largest texture: a capture taller than this in device pixels wraps back to its top
const MAX_CAPTURE_PX = 8192;
// base64 pngs stacked top to bottom into one, as base64 png. willReadFrequently keeps the canvas in memory rather
// than in a texture with the same limit
const joinStrips = strips => `(async () => {
  const images = await Promise.all(${JSON.stringify(strips.map(strip => `data:image/png;base64,${strip}`))}.map(async src => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  }));
  const canvas = Object.assign(document.createElement('canvas'), { width: images[0].width, height: images.reduce((sum, img) => sum + img.height, 0) });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  images.reduce((top, img) => (ctx.drawImage(img, 0, top), top + img.height), 0);
  return canvas.toDataURL('image/png').split(',')[1];
})()`;

const only = process.env.SHOTS?.split(',');
const skipped = process.env.SHOTS_SKIP?.split(',').filter(Boolean) ?? [];
const unknownSkips = skipped.filter(name => !SCENARIOS.some(s => s.name === name));
if (unknownSkips.length) {
  console.error(`SHOTS_SKIP names no scenario: ${unknownSkips.join(', ')}`);
  process.exit(1);
}
const selected = SCENARIOS.filter(s => (!only || only.includes(s.name)) && !skipped.includes(s.name));

if (!CHROME) {
  console.log('no chrome found; set CHROME to its path');
  process.exit(3);
}
mkdirSync(OUT, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const preview = process.env.SHOTS_SERVE === '1' ? await startPreview() : undefined;
const BASE_URL = preview?.url ?? process.env.BASE_URL ?? 'http://localhost:4321/';

// the software renderer keeps screenshots alike on any machine; `gpu` scenarios run in a second chrome without it
const SOFTWARE_GL = ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'];
const browsers = [];
const errors = [];
// gpu steps that could not run because that chrome still drew in software
const unverified = [];

try {
  const software = await launch(SOFTWARE_GL);
  let gpu;
  const shots = [];
  for (const s of selected) {
    shots.push(await run(s.gpu ? (gpu ??= await launch([])) : software, s));
  }
  writeFileSync(join(OUT, 'shots.json'), JSON.stringify(shots, null, 2));
} finally {
  for (const { ws, chrome } of browsers) {
    ws?.close();
    chrome.kill();
  }
  preview?.server.kill();
}

if (errors.length) {
  console.error(`page errors:\n${errors.join('\n')}`);
  process.exit(1);
}
if (unverified.length) {
  console.log(`unverified, no gpu: ${unverified.join('; ')}`);
  process.exit(3);
}

// a headless chrome on a free devtools port, with `send` for its protocol and `listeners` for its events
async function launch(flags) {
  // port 0 lets chrome pick a free devtools port, which it writes to DevToolsActivePort in the profile
  const profile = mkdtempSync(join(tmpdir(), 'shots-profile-'));
  const chrome = spawn(CHROME, [
    '--headless=new',
    ...flags,
    '--hide-scrollbars',
    '--no-first-run',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank',
  ], { stdio: 'ignore' });
  const browser = { chrome, listeners: [] };
  browsers.push(browser);
  const ws = (browser.ws = await connect(profile));
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(`${msg.error.message} (${msg.error.code})`)) : resolve(msg.result);
    } else {
      browser.listeners.forEach(fn => fn(msg));
    }
  });
  browser.send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  return browser;
}

// runs one scenario in its own tab and returns its shots.json entry
async function run({ send, listeners }, s) {
  // a fresh context per scenario so a stored theme or background does not leak into the next
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const onEvent = msg => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') {
      errors.push(`${s.name}: ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push(`${s.name}: console.error ${msg.params.args.map(a => a.value ?? a.description).join(' ')}`);
    }
  };
  listeners.push(onEvent);
  const evaluate = expression => send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
  // a check that throws must fail, not read as a pass
  const expectNoError = async (what, expression) => {
    const { result, exceptionDetails } = await evaluate(expression);
    if (exceptionDetails) errors.push(`${s.name}: ${what} threw ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    else if (result.value) errors.push(`${s.name}: ${result.value}`);
  };
  // resolves once the tab has navigated to a path matching `path` and loaded it, to an error string if not in time.
  // a check sent while the tab is still navigating never gets an answer, so a scenario whose eval opens another page
  // (`navigates`, a pattern for its path) waits for it. the path matters: the first page may still be loading
  const loadOf = path =>
    new Promise(resolve => {
      let landed = false;
      const done = result => {
        clearTimeout(timer);
        listeners.splice(listeners.indexOf(onNavigation), 1);
        resolve(result);
      };
      const onNavigation = msg => {
        if (msg.sessionId !== sessionId) return;
        if (msg.method === 'Page.frameNavigated' && !msg.params.frame.parentId) landed = path.test(new URL(msg.params.frame.url).pathname);
        if (msg.method === 'Page.loadEventFired' && landed) done('');
      };
      const timer = setTimeout(() => done(`${s.name}: did not load a page at ${path} within ${NAVIGATION_TIMEOUT_MS / 1000}s`), NAVIGATION_TIMEOUT_MS);
      listeners.push(onNavigation);
    });
  // the page, or a clip of it in strips of at most MAX_CAPTURE_PX device pixels joined top to bottom, as base64 png
  const captureClip = async clip => {
    if (!clip) return (await send('Page.captureScreenshot', { format: 'png' }, sessionId)).data;
    const stripHeight = Math.floor(MAX_CAPTURE_PX / (s.resize ?? s.viewport).deviceScaleFactor);
    const strips = [];
    for (let top = 0; top < clip.height; top += stripHeight) {
      const strip = { ...clip, y: clip.y + top, height: Math.min(stripHeight, clip.height - top) };
      strips.push((await send('Page.captureScreenshot', { format: 'png', clip: strip, captureBeyondViewport: true }, sessionId)).data);
    }
    if (strips.length === 1) return strips[0];
    const { result, exceptionDetails } = await evaluate(joinStrips(strips));
    if (exceptionDetails) throw new Error(`${s.name}: joining ${strips.length} capture strips threw ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    return result.value;
  };
  const step = s.step ?? `open at ${s.viewport.width}px${s.reduced ? ', reduced motion' : ''}${s.eval ? ', theme toggled' : ''}${s.clip ? `, ${s.clip} captured` : ''}`;
  try {
    await send('Runtime.enable', {}, sessionId);
    await send('Page.enable', {}, sessionId);
    await send('Emulation.setDeviceMetricsOverride', s.viewport, sessionId);
    if (s.viewport.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true }, sessionId);
    await send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: s.reduced ? 'reduce' : 'no-preference' }],
    }, sessionId);
    if (s.init) await send('Page.addScriptToEvaluateOnNewDocument', { source: s.init }, sessionId);
    // the page's own scripts never run, as for a visitor with js off; the checks still evaluate
    if (s.noJs) await send('Emulation.setScriptExecutionDisabled', { value: true }, sessionId);
    await send('Page.navigate', { url: new URL(s.page ?? '', BASE_URL).href }, sessionId);
    await sleep(800);
    if (s.gpu) {
      const renderer = (await evaluate(webglRenderer)).result.value;
      if (/swiftshader|no webgl/i.test(renderer)) {
        unverified.push(`${s.name} (${renderer})`);
        console.log(`skipped ${s.name}: chrome draws with ${renderer}`);
        return { name: s.name, files: [], steps: [{ step, state: 'skip', detail: `no gpu: chrome draws with ${renderer}` }] };
      }
    }
    // after load, so it slows what the scenario measures rather than the page's start
    if (s.throttle) await send('Emulation.setCPUThrottlingRate', { rate: s.throttle }, sessionId);
    if (s.eval) {
      const load = s.navigates && loadOf(s.navigates);
      const { exceptionDetails } = await send('Runtime.evaluate', { expression: s.eval, awaitPromise: true }, sessionId);
      if (exceptionDetails) errors.push(`${s.name}: eval threw ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
      const late = load && (await load);
      if (late) errors.push(late);
    }
    // real key presses, with page-side steps between them that return an error string or '': a synthetic
    // KeyboardEvent neither moves focus nor presses a button
    for (const { key, eval: expression } of s.input ?? []) {
      if (expression) {
        await expectNoError('input', expression);
        continue;
      }
      const { text, ...down } = KEYS[key];
      await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...down }, sessionId);
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...down }, sessionId);
    }
    // a real wheel through the input pipeline: a synthetic WheelEvent never scrolls anything natively.
    // `after` runs at once, to act while the scroll it starts is still under way
    if (s.hover) {
      const { result } = await send('Runtime.evaluate', { expression: centreOf(s.hover), returnByValue: true }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...result.value }, sessionId);
    }
    if (s.wheel) {
      const { result } = await send('Runtime.evaluate', { expression: centreOf(s.wheel.at), returnByValue: true }, sessionId);
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...result.value, deltaX: 0, deltaY: s.wheel.deltaY }, sessionId);
      if (s.after) {
        const { exceptionDetails } = await send('Runtime.evaluate', { expression: s.after, awaitPromise: true }, sessionId);
        if (exceptionDetails) errors.push(`${s.name}: after threw ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
      }
    }
    // a window resized mid-scenario, after the eval has set up the state before it
    if (s.resize) await send('Emulation.setDeviceMetricsOverride', s.resize, sessionId);
    await sleep(s.waitMs);
    if (s.check) await expectNoError('check', s.check);
    const clip = s.clip && (await evaluate(clipOf(s.clip))).result.value;
    const screenshot = clip ? { format: 'png', clip, captureBeyondViewport: true } : { format: 'png' };
    const data = await captureClip(clip);
    const file = `${s.name}.png`;
    writeFileSync(join(OUT, file), Buffer.from(data, 'base64'));
    console.log(`wrote ${join(OUT, file)}`);
    // the same view without the sphere: only pixels can prove it is drawn where it can be seen
    if (s.sphereVisible) {
      await evaluate(`document.querySelector('[data-sphere]').style.visibility = 'hidden'; ${frames}`);
      const { data: bare } = await send('Page.captureScreenshot', screenshot, sessionId);
      await expectNoError('sphere comparison', sphereChanges(data, bare, s.sphereVisible));
    }
    const failed = errors.filter(e => e.startsWith(`${s.name}: `));
    return { name: s.name, files: [file], steps: [{ step, state: failed.length ? 'fail' : 'pass', detail: failed.join('; ') || undefined }] };
  } finally {
    listeners.splice(listeners.indexOf(onEvent), 1);
    await send('Target.closeTarget', { targetId });
    await send('Target.disposeBrowserContext', { browserContextId });
  }
}

// serves dist/ on a free port, so parallel runs do not collide on 4321
async function startPreview() {
  const port = await new Promise((resolve, reject) => {
    const probe = createServer().once('error', reject).listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
  const url = `http://127.0.0.1:${port}/`;
  const astro = join(ROOT, 'node_modules/astro/bin/astro.mjs');
  const server = spawn(process.execPath, [astro, 'preview', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: ROOT,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  for (const deadline = Date.now() + PREVIEW_TIMEOUT_MS; Date.now() < deadline; await sleep(250)) {
    try {
      if ((await fetch(url)).status === 200) return { server, url };
    } catch {
      // not listening yet
    }
  }
  server.kill();
  console.error(`astro preview did not answer 200 on port ${port} within ${PREVIEW_TIMEOUT_MS / 1000}s`);
  process.exit(1);
}

async function connect(profile) {
  const portFile = join(profile, 'DevToolsActivePort');
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      // first line the port, second the browser's websocket path
      const [port, path] = readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
      const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
      await new Promise((resolve, reject) => {
        ws.addEventListener('open', resolve, { once: true });
        ws.addEventListener('error', reject, { once: true });
      });
      return ws;
    } catch {
      await sleep(200);
    }
  }
  throw new Error(`chrome devtools did not come up: no usable ${portFile}`);
}
