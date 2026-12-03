import assert from 'node:assert/strict';
import test from 'node:test';
import { createQuoteCycle, nextIndex, quoteDelay, shuffleQuotes } from '../src/quote-card.js';
import { quoteCredit, quotes } from '../src/quotes.js';

test('the 25 attributed quotes have unique text and James Clear source URLs', () => {
  assert.equal(quotes.length, 25);
  assert.equal(new Set(quotes.map(({ text }) => text)).size, 25);
  for (const { text, source } of quotes) {
    assert.equal(text, text.trim());
    assert.match(text, /^.+[.!?]$/u);
    if (text.includes('How can I make it')) {
      assert.equal(text.match(/\?/g).length, 4);
    } else {
      assert.ok(text.split(/[.!?] +/).length <= 2, text);
    }
    assert.equal(new URL(source).origin, 'https://jamesclear.com');
    assert.match(source, /^https:\/\/jamesclear\.com\/.+/);
  }
  assert.equal(quoteCredit, '— James Clear, Atomic Habits');
});

test('nextIndex wraps from the last quote to the first', () => {
  assert.equal(nextIndex(0, quotes.length), 1);
  assert.equal(nextIndex(quotes.length - 1, quotes.length), 0);
});

test('a deterministic shuffle runs once and every quote appears before the cycle repeats', () => {
  const seen = [];
  let shuffles = 0;
  const cycle = createQuoteCycle({
    shuffle(items) {
      shuffles++;
      return shuffleQuotes(items, () => 0);
    },
    onQuote: (quote) => seen.push(quote),
  });
  for (let step = 0; step < quotes.length; step++) cycle.advance();
  assert.equal(shuffles, 1);
  assert.deepEqual(seen, [...quotes.slice(1), quotes[0], quotes[1]]);
});

test('reduced motion disables automatic cycling and still allows manual advances', () => {
  const seen = [];
  const cycle = createQuoteCycle({
    shuffle: (items) => items,
    onQuote: (quote) => seen.push(quote),
    schedule: () => assert.fail('Reduced motion should never schedule an advance'),
  });
  cycle.setVisibility(true, true);
  cycle.advance();
  assert.deepEqual(seen, quotes.slice(0, 2));
});

test('pause clears the timer, resume schedules just once, and manual advances reset the delay', () => {
  const seen = [];
  const pending = new Map();
  let timerId = 0;
  const cycle = createQuoteCycle({
    shuffle: (items) => items,
    onQuote: (quote, automatic) => seen.push([quote, automatic]),
    schedule(callback, delay) {
      assert.equal(delay, quoteDelay);
      pending.set(++timerId, callback);
      return timerId;
    },
    cancel: (id) => pending.delete(id),
  });

  cycle.setVisibility(true, false);
  cycle.setVisibility(false, false);
  assert.equal(pending.size, 0);
  cycle.setVisibility(true, false);
  cycle.setVisibility(true, false);
  assert.deepEqual([...pending.keys()], [2]);
  cycle.advance();
  assert.deepEqual([...pending.keys()], [3]);
  const fire = pending.get(3);
  pending.delete(3);
  fire();
  assert.deepEqual(seen, [[quotes[0], false], [quotes[1], false], [quotes[2], true]]);
  assert.deepEqual([...pending.keys()], [4]);
  cycle.setVisibility(true, true);
  assert.equal(pending.size, 0);
});
