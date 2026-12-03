import { quoteCredit, quotes } from './quotes.js';

export const quoteDelay = 8_000;

export function nextIndex(index, count) {
  return (index + 1) % count;
}

export function shuffleQuotes(items, random = Math.random) {
  const order = [...items];
  for (let index = order.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [order[index], order[other]] = [order[other], order[index]];
  }
  return order;
}

export function createQuoteCycle({
  items = quotes, shuffle = shuffleQuotes, onQuote,
  schedule = setTimeout, cancel = clearTimeout,
}) {
  const order = shuffle(items);
  let index = 0;
  let timer = null;
  let autoAdvance = false;

  function stop() {
    if (timer === null) return;
    cancel(timer);
    timer = null;
  }

  function start() {
    if (!autoAdvance || timer !== null) return;
    timer = schedule(() => {
      timer = null;
      advance(true);
    }, quoteDelay);
  }

  function advance(automatic = false) {
    stop();
    index = nextIndex(index, order.length);
    onQuote(order[index], automatic);
    start();
  }

  onQuote(order[index], false);
  return {
    advance,
    setVisibility(visible, reducedMotion) {
      autoAdvance = visible && !reducedMotion;
      if (autoAdvance) start();
      else stop();
    },
  };
}

export function mountQuoteCard(card, today) {
  const text = card.querySelector('.quote-text');
  const button = card.querySelector('button');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  card.querySelector('.quote-credit').textContent = quoteCredit;
  let fade;
  const cycle = createQuoteCycle({
    onQuote(quote, automatic) {
      fade?.cancel();
      text.textContent = quote.text;
      if (automatic && !motion.matches) {
        fade = text.animate([{ opacity: 0.25 }, { opacity: 1 }], {
          duration: 400, easing: 'ease-out',
        });
      }
    },
  });

  let pageActive = true;
  function updateVisibility() {
    const visible = pageActive && !today.hidden && !document.hidden;
    cycle.setVisibility(visible, motion.matches);
    if (!visible || motion.matches) fade?.cancel();
  }

  document.addEventListener('visibilitychange', updateVisibility);
  motion.addEventListener('change', updateVisibility);
  window.addEventListener('pagehide', () => {
    pageActive = false;
    updateVisibility();
  });
  window.addEventListener('pageshow', () => {
    pageActive = true;
    updateVisibility();
  });

  let start;
  let suppressClick = false;
  button.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    start = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  button.addEventListener('pointercancel', (event) => {
    if (event.pointerId === start?.id) start = undefined;
  });
  button.addEventListener('pointerup', (event) => {
    if (event.pointerId !== start?.id) return;
    const dx = Math.abs(event.clientX - start.x);
    const dy = Math.abs(event.clientY - start.y);
    start = undefined;
    suppressClick = Math.max(dx, dy) >= 16;
    if (dx >= 36 && dx > 1.5 * dy) cycle.advance();
  });
  button.addEventListener('click', (event) => {
    if (event.detail === 0 || !suppressClick) cycle.advance();
  });

  return updateVisibility;
}
