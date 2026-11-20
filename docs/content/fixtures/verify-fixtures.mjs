// Documentation-only fixture and seed-reference check. Run from repository root:
// node docs/content/fixtures/verify-fixtures.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const read = name => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
// Git autocrlf may check out the frozen JSON as CRLF on Windows. Match the
// Backend seed's byte-level canonicalization; no other bytes are normalized.
const canonicalBytes = data => Buffer.from(data.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
const fixture = read('baseline-content.v1.json');
const assets = read('assets.sha256.v1.json');
const source = read('source-text.v1.json');
const manifest = read('manifest.v1.json');
assert.equal(fixture.schemaVersion, 'baseline-v1');
assert.equal(fixture.baselineCommit, manifest.baselineCommit);
assert.equal(assets.baselineCommit, manifest.baselineCommit);
assert.equal(source.baselineCommit, manifest.baselineCommit);
for (const file of manifest.files) assert.equal(hash(canonicalBytes(fs.readFileSync(path.join(dir,file.name)))), file.sha256, file.name);
assert.equal(fixture.pages.length, 8);
assert.equal(fixture.pages.reduce((n,p) => n + p.sections.length, 0), 44);
assert.equal(Object.keys(fixture.services.details).length, 6);
assert.equal(Object.keys(fixture.projects.details).length, 6);
assert.equal(fixture.home.industries.length, 6);
assert.equal(fixture.home.testimonials.length, 4);
assert.equal(fixture.home.heroSlides.length, 3);
assert.equal(fixture.home.partners.length, 3);
assert.equal(fixture.home.partnerDisplaySequence.length, 6);
assert.equal(assets.assets.length, 71);
assert.deepEqual(new Set(assets.assets.map(a => a.path)).size, 71);
assert.equal(fixture.shared.footer.renderedContact.phone, '+971 555135031');
assert.equal(fixture.shared.contactRenderedDefaults.contactInfo.phone, '+971 585939631');
assert.equal(fixture.home.industries.filter(i => i.image.startsWith('https://')).length, 2);
const serviceSlugs = ['mechanical','electrical','plumbing','fire-fighting','low-current','amc'];
const projectSlugs = ['luxury-residential-villa-dubai','commercial-office-building-sharjah','warehouse-facility-jebel-ali','retail-showroom-dubai','corporate-office-fit-out-abu-dhabi','residential-apartment'];
assert.deepEqual(Object.keys(fixture.services.details), serviceSlugs);
assert.deepEqual(Object.keys(fixture.projects.details), projectSlugs);
for (const detail of Object.values(fixture.projects.details)) assert.equal(detail.gallery.length, 9);
const paths = new Set(assets.assets.map(a => a.path));
function checkAssetRefs(value) {
  if (typeof value === 'string' && value.startsWith('src/assets/')) assert(paths.has(value), `Missing asset ${value}`);
  else if (Array.isArray(value)) value.forEach(checkAssetRefs);
  else if (value && typeof value === 'object') Object.values(value).forEach(checkAssetRefs);
}
checkAssetRefs(fixture);
assert(source.files.length > 50);
assert(source.files.some(f => f.source.endsWith('WhyChooseUsSection.jsx') && f.text.some(t => t.kind === 'stringLiteral')));
assert(source.files.some(f => f.source.endsWith('Footer.jsx') && f.text.some(t => t.raw === '{currentYear}')));

// Reference seed semantics: the first ledger claim creates an entire aggregate.
// Repeated runs, admin edits, and admin soft-deletion cannot be undone by a seed.
const baselineRecords = [
  ...fixture.pages.map(p => [`page:${p.key}`, p]),
  ...Object.entries(fixture.services.details).map(([slug, data]) => [`service:${slug}`, data]),
  ...Object.entries(fixture.projects.details).map(([slug, data]) => [`project:${slug}`, data]),
  ...fixture.home.heroSlides.map((data,i) => [`hero:${i}`, data]),
  ...fixture.home.industries.map((data,i) => [`industry:${i}`, data]),
  ...fixture.home.testimonials.map((data,i) => [`testimonial:${i}`, data]),
  ...fixture.home.partners.map((data,i) => [`partner:${i}`, data]),
  ['site:default', fixture.shared]
];
const db = { ledger: new Set(), records: new Map() };
function seedMissing(database, records) {
  let inserted = 0;
  for (const [key, value] of records) {
    if (database.ledger.has(key)) continue;
    database.ledger.add(key); // one atomic DB transaction with aggregate insert in Django
    if (!database.records.has(key)) {
      database.records.set(key, structuredClone(value));
      inserted++;
    }
  }
  return inserted;
}
assert.equal(seedMissing(db, baselineRecords), baselineRecords.length);
assert.equal(seedMissing(db, baselineRecords), 0);
const edited = db.records.get('project:luxury-residential-villa-dubai');
edited.title = 'ADMIN EDIT SENTINEL';
edited.gallery.reverse();
const editedGallery = JSON.stringify(edited.gallery);
assert.equal(seedMissing(db, baselineRecords), 0);
assert.equal(db.records.get('project:luxury-residential-villa-dubai').title, 'ADMIN EDIT SENTINEL');
assert.equal(JSON.stringify(db.records.get('project:luxury-residential-villa-dubai').gallery), editedGallery);
db.records.delete('service:amc'); // admin soft-delete/tombstone keeps ledger
assert.equal(seedMissing(db, baselineRecords), 0);
assert.equal(db.records.has('service:amc'), false);
assert.equal(seedMissing(db, [...baselineRecords, ['new:key', { title:'new seed' }]]), 1);
assert.equal(db.records.get('new:key').title, 'new seed');
console.log(JSON.stringify({ fixture:'PASS', checksum:'PASS', seedReference:'PASS', records:baselineRecords.length }));
