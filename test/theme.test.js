import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localDate, sunBoundaries } from '../src/sun.js';
import { resolveTheme } from '../src/theme.js';

function near(actual, expected) {
  assert.ok(Math.abs(actual - Date.parse(expected)) < 5 * 60_000,
    `${new Date(actual).toISOString()} should be within five minutes of ${expected}`);
}

test('Fort Wayne winter solar boundaries are near 8 AM and 5 PM EST', () => {
  const { sunrise, sunset } = sunBoundaries(Date.UTC(2026, 11, 1));
  near(sunrise, '2026-12-01T12:49:00Z');
  near(sunset, '2026-12-01T22:13:00Z');
});

test('Fort Wayne summer sunset falls on the next UTC date', () => {
  const { sunrise, sunset } = sunBoundaries(Date.UTC(2026, 5, 21));
  near(sunrise, '2026-06-21T10:06:00Z');
  near(sunset, '2026-06-22T01:17:00Z');
});

test('invalid solar input throws', () => {
  assert.throws(() => sunBoundaries(NaN), RangeError);
});

test('uses the Fort Wayne date after UTC midnight', () => {
  assert.equal(localDate(new Date('2026-06-22T01:00:00Z')), Date.UTC(2026, 5, 21));
});

test('auto changes at sunrise and sunset and rechecks at local midnight', () => {
  const date = Date.UTC(2026, 5, 21);
  const { sunrise, sunset } = sunBoundaries(date);
  assert.deepEqual(resolveTheme(new Date(Math.floor(sunrise))), { theme: 'night', nextChange: sunrise });
  assert.deepEqual(resolveTheme(new Date(Math.ceil(sunrise))), { theme: 'day', nextChange: sunset });
  assert.deepEqual(resolveTheme(new Date(Math.floor(sunset))), { theme: 'day', nextChange: sunset });
  assert.deepEqual(resolveTheme(new Date(Math.ceil(sunset))), {
    theme: 'night', nextChange: Date.parse('2026-06-22T04:00:00Z'),
  });
});

test('day and night overrides bypass the solar calculation', () => {
  const calculate = () => assert.fail('The override should skip solar calculations.');
  const now = new Date('2026-12-01T02:00:00Z');
  for (const theme of ['day', 'night']) {
    assert.deepEqual(resolveTheme(now, theme, calculate), { theme, nextChange: null });
  }
});

test('fallback uses 7:30–17:30 local in standard time when the calculation throws', () => {
  const calculate = () => { throw new Error('Solar calculation failed'); };
  const resolve = (time) => resolveTheme(new Date(`2026-12-01T${time}Z`), 'auto', calculate);
  assert.deepEqual(resolve('12:29:59'), { theme: 'night', nextChange: Date.parse('2026-12-01T12:30:00Z') });
  assert.deepEqual(resolve('12:30:00'), { theme: 'day', nextChange: Date.parse('2026-12-01T22:30:00Z') });
  assert.equal(resolve('22:29:59').theme, 'day');
  assert.equal(resolve('22:30:00').theme, 'night');
});

test('fallback uses daylight saving offset when solar boundaries are missing', () => {
  const calculate = () => ({ sunrise: null, sunset: null });
  const resolve = (time) => resolveTheme(new Date(`2026-03-08T${time}Z`), 'auto', calculate);
  assert.deepEqual(resolve('11:29:59'), { theme: 'night', nextChange: Date.parse('2026-03-08T11:30:00Z') });
  assert.deepEqual(resolve('11:30:00'), { theme: 'day', nextChange: Date.parse('2026-03-08T21:30:00Z') });
  assert.equal(resolve('21:30:00').theme, 'night');
});
