import { reduceMotion } from './motion';

// plays a home visual's steps on a timer by writing its row's data-step, which console.css, orbit.css and
// scenes.css light from. a [data-play] stage holds the step buttons (button[data-at]) and a .play-toggle; a button
// jumps to its step and holds it a while longer. scroll steps slowed the page down, so nothing here follows scroll

// how long a step stays, how much longer a clicked one holds, and the timer's tick
const DWELL_MS = 5600;
const HOLD_MS = 9000;
const TICK_MS = 200;
const PAUSE_ICON = 'M7 5h3v14H7zM14 5h3v14h-3z';
const PLAY_ICON = 'M8 5v14l11-7z';

document.querySelectorAll<HTMLElement>('[data-play]').forEach(stage => {
  const row = stage.closest<HTMLElement>('.project');
  if (!row) return;
  const steps = Number(stage.dataset.play);
  const buttons = [...stage.querySelectorAll<HTMLButtonElement>('button[data-at]')];
  const toggle = stage.querySelector<HTMLButtonElement>('.play-toggle')!;
  const icon = toggle.querySelector('path')!;
  let step = 1;
  let dwell = 0;
  let playing = true;
  let hover = false;
  let focused = false;
  let seen = false;

  const show = (k: number) => {
    step = k;
    dwell = 0;
    row.dataset.step = String(k);
    buttons.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.at) === k)));
  };
  stage.dataset.live = '';
  buttons.forEach(b =>
    b.addEventListener('click', () => {
      show(Number(b.dataset.at));
      dwell = -HOLD_MS;
    }),
  );
  // under reduced motion nothing plays by itself and the visual stays whole; a button still shows its step
  if (reduceMotion) return;

  // a mouse over the stage pauses it (a finger does not hover), and so does keyboard focus on a button
  const over = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') hover = e.type === 'pointerenter';
  };
  stage.addEventListener('pointerenter', over);
  stage.addEventListener('pointerleave', over);
  stage.addEventListener('focusin', e => (focused = (e.target as HTMLElement).matches(':focus-visible')));
  stage.addEventListener('focusout', () => (focused = false));
  new IntersectionObserver(([entry]) => (seen = entry.isIntersecting)).observe(stage);

  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    playing = !playing;
    toggle.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    icon.setAttribute('d', playing ? PAUSE_ICON : PLAY_ICON);
  });

  show(1);
  setInterval(() => {
    if (!playing || hover || focused || !seen || document.hidden) return;
    dwell += TICK_MS;
    if (dwell >= DWELL_MS) show((step % steps) + 1);
  }, TICK_MS);
});
