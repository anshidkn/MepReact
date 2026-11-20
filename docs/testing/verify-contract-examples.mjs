// Documentation-only contract checks. Run from repository root:
// node docs/testing/verify-contract-examples.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = relative => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
const fixture = read('docs/content/fixtures/baseline-content.v1.json');
const examples = 'docs/architecture/examples/';
const hero = read(examples + 'home-hero.section.json');
const heroSource = fixture.pages.find(p => p.key === 'home').sections.find(s => s.key === 'hero');
const heroText = heroSource.text.filter(t => t.kind === 'jsxText' && t.display);
assert.deepEqual(hero.content.heading.segments.map(s => s.text), heroText.slice(0,2).map(t => t.display));
assert.equal(hero.content.body, heroText[2].display);
assert.equal(hero.content.action.label, heroText[3].display);
assert.equal(hero.content.action.target, null);
assert.equal(hero.recordRefs.slideIds.length, fixture.home.heroSlides.length);
for (const [name, cards, details] of [
  ['service', fixture.services.cards, fixture.services.details],
  ['project', fixture.projects.cards, fixture.projects.details]
]) {
  const example = read(examples + name + '-list.response.json');
  assert.equal(example.meta.apiVersion, '1.0.0');
  assert.equal(example.meta.total, cards.length);
  assert.equal(example.meta.limit, 1);
  assert.equal(example.data.length, 1);
  const item = example.data[0];
  const card = cards[0];
  assert.equal(item.cardImage.url.split('/').at(-1), card.image.split('/').at(-1));
  assert.equal(item.cardDescription, card.description);
  assert.equal(item.slug, name === 'service' ? card.id : Object.values(details)[0].slug);
  assert.equal(item.cardTitle ?? item.title, card.title);
}
const validation = read(examples + 'validation-error.json');
const stale = read(examples + 'stale-draft-error.json');
const session = read(examples + 'session.response.json');
assert.equal(validation.error.code, 'validation_error');
assert.deepEqual(Object.keys(validation.error.fields).sort(), ['email','sections.hero.content.action.target']);
assert.equal(stale.error.code, 'conflict');
assert.equal(session.data.authenticated, false);
assert.equal(session.data.user, null);
assert.equal(session.meta.apiVersion, '1.0.0');
console.log(JSON.stringify({ examples:'PASS', baselineText:'PASS', apiVersion:'1.0.0' }));
