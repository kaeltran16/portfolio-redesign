// the case page's deck of screenshots. the page renders it in its first state and css lays it out; this only
// changes which window is in front: by its title bar, by a paragraph's chip, or as the reader scrolls a paragraph
// with a shot past the reading line

// the share of the viewport height a paragraph's top passes to bring its shot forward
const DECK_LINE = 0.45;

const deck = document.querySelector<HTMLElement>('[data-deck]');
if (deck) startDeck(deck);

function startDeck(deck: HTMLElement) {
  const windows = [...deck.querySelectorAll<HTMLElement>('.deck-window')];
  const bars = windows.map(w => w.querySelector<HTMLButtonElement>('.deck-bar')!);
  const caption = deck.querySelector<HTMLElement>('.deck-caption')!;
  const full = deck.querySelector<HTMLAnchorElement>('.deck-full')!;
  const chips = [...document.querySelectorAll<HTMLButtonElement>('[data-chip]')];
  const paragraphs = [...document.querySelectorAll<HTMLElement>('[data-shot]')];
  const n = windows.length;

  // k counts the steps behind the front window. the front title bar stays focusable, so a keyboard user who just
  // raised its window keeps their place, but pressing it does nothing
  const bringForward = (shot: number) => {
    windows.forEach((w, i) => w.style.setProperty('--k', String((i - shot + n) % n)));
    bars.forEach((bar, i) => (i === shot ? bar.setAttribute('aria-disabled', 'true') : bar.removeAttribute('aria-disabled')));
    chips.forEach(chip => chip.setAttribute('aria-pressed', String(Number(chip.dataset.chip) === shot)));
    caption.textContent = windows[shot].dataset.caption!;
    full.href = windows[shot].dataset.full!;
  };

  bars.forEach((bar, i) => bar.addEventListener('click', () => bar.getAttribute('aria-disabled') !== 'true' && bringForward(i)));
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
