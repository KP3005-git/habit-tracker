import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');

test('backdrop filters have a matching WebKit declaration in the same rule', () => {
  for (const [, rule, declarations] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const [, value] of declarations.matchAll(/(?:^|;)\s*backdrop-filter\s*:\s*([^;]+)/gi)) {
      const prefixedValues = [...declarations.matchAll(/(?:^|;)\s*-webkit-backdrop-filter\s*:\s*([^;]+)/gi)];
      assert.ok(prefixedValues.some(([, prefixed]) => prefixed.trim() === value.trim()),
        `Missing matching -webkit-backdrop-filter in ${rule.trim()}`);
    }
  }
});

test('glass has a reduced-transparency fallback', () => {
  assert.match(css, /@media\s*\(\s*prefers-reduced-transparency\s*:\s*reduce\s*\)\s*\{/);
});
