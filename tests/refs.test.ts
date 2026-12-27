import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRefs, findRefs, formatRef } from '../src/lib/bible/refs.ts';

const p = (s: string) => parseRefs(s).map((r) => `${r.start}-${r.end}`).join(' ');
const one = (b: number, c: number, v: number, c2 = c, v2 = v) => `${b * 1e6 + c * 1e3 + v}-${b * 1e6 + c2 * 1e3 + v2}`;

test('typed references, German and English', () => {
  for (const s of ['Joh 3,16', 'john 3:16', 'Jn 3.16', 'johannes 3, 16', 'JHN 3:16']) assert.equal(p(s), one(43, 3, 16), s);
  for (const s of ['1. Korinther 13', '1kor13', '1 Cor 13', 'I Corinthians 13', '1. Kor. 13']) assert.equal(p(s), one(46, 13, 0, 13, 999), s);
  for (const s of ['1. Mose 1,1', 'gen 1:1', '1mo 1,1']) assert.equal(p(s), one(1, 1, 1), s);
  assert.equal(p('Röm 8,28-30'), one(45, 8, 28, 8, 30));
  assert.equal(p('Röm 8,28.31'), `${one(45, 8, 28)} ${one(45, 8, 31)}`);
  assert.equal(p('rom 8:28, 31-33'), `${one(45, 8, 28)} ${one(45, 8, 31, 8, 33)}`);
  assert.equal(p('Gen 1:1-2:3'), one(1, 1, 1, 2, 3));
  assert.equal(p('1. Mose 1,1-2,3'), one(1, 1, 1, 2, 3));
  assert.equal(p('Ps 23; Joh 10,11; 14,6'), `${one(19, 23, 0, 23, 999)} ${one(43, 10, 11)} ${one(43, 14, 6)}`);
  assert.equal(p('Jud 3'), one(65, 1, 3));
  assert.equal(p('Mt 5-7'), one(40, 5, 0, 7, 999));
  assert.equal(p('Mt 5,3ff'), one(40, 5, 3, 5, 999));
  assert.equal(p('offb'), one(66, 1, 0, 1, 999));
});
test('ordinary words are not references', () => {
  for (const s of ['liebe', 'grace and truth', 'love 3', '', '40 tage', 'joh 99']) assert.equal(p(s), '', s);
});
test('references in running text', () => {
  const f = (s: string) => findRefs(s).map((r) => `${s.substr(r.index, r.length)}=${r.start}-${r.end}`);
  assert.deepEqual(f('as we read in Rom 8:28, and also Jhn 3:16-18.'), [`Rom 8:28=${one(45, 8, 28)}`, `Jhn 3:16-18=${one(43, 3, 16, 3, 18)}`]);
  assert.deepEqual(f('siehe 1. Mose 3,15 und Psalm 23'), [`1. Mose 3,15=${one(1, 3, 15)}`, `Psalm 23=${one(19, 23, 0, 23, 999)}`]);
  assert.deepEqual(f('testimony, Co1 1:6; Act 14:17, Jo1 4:8'), [`Co1 1:6=${one(46, 1, 6)}`, `Act 14:17=${one(44, 14, 17)}`, `Jo1 4:8=${one(62, 4, 8)}`]);
  assert.deepEqual(f('He is 40 years old, so 3 men am 5'), []);
});
test('formatting', () => {
  assert.equal(formatRef(43003016, 43003018, 'de'), 'Joh 3,16–18');
  assert.equal(formatRef(43003016, 43003016, 'en', true), 'John 3:16');
  assert.equal(formatRef(1001001, 1002003, 'en'), 'Gen 1:1–2:3');
  assert.equal(formatRef(19023000, 19023999, 'de', true), 'Psalmen 23');
});
