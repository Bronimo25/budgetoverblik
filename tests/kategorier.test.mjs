import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('sortedCategories giver dansk alfabetisk rækkefølge uden at ændre den gemte', () => {
  const src = html.match(/function sortedCategories\(\)\{[\s\S]*?\n\}/);
  assert.ok(src, 'sortedCategories findes i index.html');
  const categories = ['Ørne', 'Løn', 'Åben', 'bolig', 'Ægte', 'Abonnementer'].map(name => ({ name }));
  const before = categories.map(c => c.name);
  const sorted = new Function('categories', src[0] + '; return sortedCategories();')(categories);
  assert.deepEqual(sorted.map(c => c.name), ['Abonnementer', 'bolig', 'Løn', 'Ægte', 'Ørne', 'Åben']);
  assert.deepEqual(categories.map(c => c.name), before);
});

test('alle kategori-valglister bruger sortedCategories', () => {
  const unsorted = html.split('\n').filter(l => /(?<![\w.])categories\.map\(.*<option/.test(l));
  assert.deepEqual(unsorted, []);
});
