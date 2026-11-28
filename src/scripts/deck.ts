// the case page's deck of screenshots. the page renders it in its first state and css lays it out; this changes
// which window is in front (by its title bar, by a paragraph's chip, or as the reader scrolls a paragraph with a shot
// past the reading line) and zooms the front window's shot over the page when it is clicked
import { reduceMotion } from './motion';

// the share of the viewport height a paragraph's top passes to bring its shot forward
const DECK_LINE = 0.45;
// where a window going between the front and the back of the stack steps out to, from the front window's place: past
// the stack's front corner, toward the text and down. it turns under or over the stack there, this far through
const TUCK_OUT = { x: -48, y: 24 };
const TUCK_TURN = 0.45;

const deck = document.querySelector<HTMLElement>('[data-deck]');
if (deck) startDeck(deck, document.querySelector<HTMLDialogElement>('[data-zoom]')!);

function token(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// the rectangle an image's pixels fill in its box under object-fit: contain and object-position: top
function shownRect(img: HTMLImageElement) {
  const box = img.getBoundingClientRect();
  const scale = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
  const [width, height] = [img.naturalWidth * scale, img.naturalHeight * scale];
  return new DOMRect(box.left + (box.width - width) / 2, box.top, width, height);
}

// the transform that lays a box drawn at `at` over `over`; both share one aspect ratio
const fromTo = (at: DOMRect, over: DOMRect) =>
  `translate(${over.left - at.left}px, ${over.top - at.top}px) scale(${over.width / at.width})`;

function startDeck(deck: HTMLElement, zoom: HTMLDialogElement) {
  const windows = [...deck.querySelectorAll<HTMLElement>('.deck-window')];
  const bars = windows.map(w => w.querySelector<HTMLButtonElement>('.deck-bar')!);
  const bodies = windows.map(w => w.querySelector<HTMLButtonElement>('.deck-body')!);
  const images = windows.map(w => w.querySelector<HTMLImageElement>('.deck-body img')!);
  const caption = deck.querySelector<HTMLElement>('.deck-caption')!;
  const chips = [...document.querySelectorAll<HTMLButtonElement>('[data-chip]')];
  const paragraphs = [...document.querySelectorAll<HTMLElement>('[data-shot]')];
  const n = windows.length;
  const easing = token('--bezierFastoutSlowin');
  let front = 0;

  // k counts the steps behind the front window. the front title bar stays focusable, so a keyboard user who just
  // raised its window keeps their place, but pressing it does nothing
  const reorder = (shot: number) => windows.forEach((w, i) => w.style.setProperty('--k', String((i - shot + n) % n)));

  // one step is a shuffle: every window slides one place (css), and the one going between the front and the back
  // steps out past the stack's front corner and goes under or over the stack there, so it never slides across the
  // windows in its way. a jump of several steps would send several windows across at once, so the stack cross-fades
  // to its new order instead (the deck-stage view transition in global.css)
  let tuck: Animation | null = null;
  const shuffle = (shot: number) => {
    const forward = (shot - front + n) % n;
    tuck?.cancel();
    if (forward === 1) tuck = tuckAround(windows[front], 'to back');
    else if (forward === n - 1) tuck = tuckAround(windows[shot], 'to front');
    else return crossFade(() => reorder(shot));
    reorder(shot);
  };

  const tuckAround = (win: HTMLElement, way: 'to back' | 'to front') => {
    const style = getComputedStyle(deck);
    const [stepX, stepY, steps] = [parseFloat(style.getPropertyValue('--stepX')), parseFloat(style.getPropertyValue('--stepY')), n - 1];
    const at = { front: `0px ${steps * stepY}px`, back: `${steps * stepX}px 0px`, corner: `${TUCK_OUT.x}px ${steps * stepY + TUCK_OUT.y}px` };
    const [over, under] = [n + 1, 0];
    const frames: Keyframe[] =
      way === 'to back'
        ? [
            { translate: at.front, zIndex: over },
            { offset: TUCK_TURN, translate: at.corner, zIndex: over },
            { offset: TUCK_TURN, zIndex: under },
            { translate: at.back, zIndex: under },
          ]
        : [
            { translate: at.back, zIndex: under },
            { offset: 1 - TUCK_TURN, translate: at.corner, zIndex: under },
            { offset: 1 - TUCK_TURN, zIndex: over },
            { translate: at.front, zIndex: over },
          ];
    const duration = parseFloat(token('--durationL')) + parseFloat(token('--durationXS'));
    return win.animate(frames.map(frame => ({ ...frame, easing })), duration);
  };

  // the windows' own transitions are off while the view transition fades the stack, or the new order would slide in
  const crossFade = (update: () => void) => {
    if (!document.startViewTransition) return update();
    deck.classList.add('deck-fading');
    document.startViewTransition(update).finished.finally(() => deck.classList.remove('deck-fading'));
  };

  const bringForward = (shot: number) => {
    if (reduceMotion) reorder(shot);
    else shuffle(shot);
    front = shot;
    bars.forEach((bar, i) => (i === shot ? bar.setAttribute('aria-disabled', 'true') : bar.removeAttribute('aria-disabled')));
    bodies.forEach((body, i) => (i === shot ? body.removeAttribute('tabindex') : (body.tabIndex = -1)));
    chips.forEach(chip => chip.setAttribute('aria-pressed', String(Number(chip.dataset.chip) === shot)));
    caption.textContent = windows[shot].dataset.caption!;
    if (!reduceMotion) caption.animate([{ opacity: 0 }, { opacity: 1 }], { duration: parseFloat(token('--durationM')), easing });
  };

  const zoomIn = startZoom(zoom, easing);
  bars.forEach((bar, i) => bar.addEventListener('click', () => bar.getAttribute('aria-disabled') !== 'true' && bringForward(i)));
  bodies.forEach((body, i) => body.addEventListener('click', () => (i === front ? zoomIn(images[i], windows[i]) : bringForward(i))));
  chips.forEach(chip => chip.addEventListener('click', () => bringForward(Number(chip.dataset.chip))));

  // the shot of the last paragraph above the line, or the first shot before any; a raise by click or chip stands
  // until scrolling crosses into another paragraph's shot
  let read = 0;
  const onScroll = () => {
    const line = innerHeight * DECK_LINE;
    let shot = 0;
    for (const p of paragraphs) if (p.getBoundingClientRect().top < line) shot = Number(p.dataset.shot);
    if (shot === read) return;
    read = shot;
    bringForward(shot);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();
}

// the zoomed shot grows out of its deck window over a fading scrim and shrinks back into it on close: a click
// anywhere, the close button or escape. it grows over --durationL and leaves a touch quicker, over --durationM
function startZoom(zoom: HTMLDialogElement, easing: string) {
  const img = zoom.querySelector<HTMLImageElement>('.zoom-img')!;
  const fades = [zoom.querySelector<HTMLElement>('.zoom-scrim')!, zoom.querySelector<HTMLElement>('.zoom-close')!];
  let source: HTMLImageElement | null = null;
  let natural = { width: 0, height: 0 };
  let closing = false;

  // as large as the window allows less its margin, never past the shot's natural css size
  const fit = () => {
    const margin = parseFloat(token('--spaceXL'));
    const scale = Math.min(1, (innerWidth - 2 * margin) / natural.width, (innerHeight - 2 * margin) / natural.height);
    img.style.width = `${natural.width * scale}px`;
    img.style.height = `${natural.height * scale}px`;
  };

  // resolves true once played, false when settle() cut it short
  const play = (transforms: string[], opacities: number[], duration: number) => {
    const options: KeyframeAnimationOptions = { duration, easing, fill: 'forwards' };
    fades.forEach(el => el.animate(opacities.map(opacity => ({ opacity })), options));
    return img.animate(transforms.map(transform => ({ transform })), options).finished.then(
      () => true,
      (error: DOMException) => {
        if (error.name === 'AbortError') return false;
        throw error;
      },
    );
  };

  const settle = () => [img, ...fades].forEach(el => el.getAnimations().forEach(a => a.cancel()));

  // a close during the grow leaves from wherever the grow had reached
  const close = () => {
    if (closing || !zoom.open || !source) return;
    closing = true;
    const done = () => {
      zoom.close();
      settle();
      closing = false;
    };
    if (reduceMotion) return done();
    const [transform, opacity] = [getComputedStyle(img).transform, Number(getComputedStyle(fades[0]).opacity)];
    settle();
    play([transform, fromTo(img.getBoundingClientRect(), shownRect(source))], [opacity, 0], parseFloat(token('--durationM'))).then(played => played && done());
  };

  zoom.addEventListener('click', close);
  // escape is taken at keydown: chrome lets a page cancel a dialog's own escape close only after a user activation
  const leave = (event: Event) => {
    event.preventDefault();
    close();
  };
  zoom.addEventListener('keydown', event => event.key === 'Escape' && leave(event));
  zoom.addEventListener('cancel', leave);
  window.addEventListener('resize', () => zoom.open && fit());

  return (from: HTMLImageElement, win: HTMLElement) => {
    if (zoom.open) return;
    source = from;
    const width = Number(win.dataset.width);
    natural = { width, height: (width * from.naturalHeight) / from.naturalWidth };
    img.src = from.currentSrc;
    img.alt = from.alt;
    fit();
    zoom.showModal();
    if (!reduceMotion) play([fromTo(img.getBoundingClientRect(), shownRect(from)), 'none'], [0, 1], parseFloat(token('--durationL'))).then(played => played && settle());
    // the deck loads a width for its small window; the full-size file replaces it once decoded, at the same size
    const full = new Image();
    full.src = win.dataset.full!;
    full.decode().then(
      () => zoom.open && source === from && (img.src = full.src),
      error => console.warn('full-size screenshot failed to load; the zoom keeps the deck size', error),
    );
  };
}
