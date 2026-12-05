// Documentation-only extraction tool. Run from repository root:
// node docs/content/fixtures/generate-baseline.mjs
// Reads only source bytes whose Git blob IDs match BASELINE_COMMIT.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../../../frontend/package.json', import.meta.url));
const { parse } = require('@babel/parser');
const BASELINE_COMMIT = 'f29d12c0993b3e86a699c07580329c7c61d13da6';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = path.join(ROOT, 'docs/content/fixtures');
const slash = value => value.replaceAll('\\', '/');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 });
const tree = new Map();
for (const entry of git('ls-tree', '-r', '-z', BASELINE_COMMIT, '--', 'src', 'index.html').toString('utf8').split('\0').filter(Boolean)) {
  const m = entry.match(/^\d+ blob ([0-9a-f]+)\t(.+)$/);
  if (m) tree.set(slash(m[2]), m[1]);
}
const byteCache = new Map();
function readBaseline(rel) {
  rel = slash(rel);
  const expected = tree.get(rel);
  if (!expected) throw new Error(`Not in baseline: ${rel}`);
  if (byteCache.has(rel)) return byteCache.get(rel);
  const buf = git('cat-file', 'blob', expected);
  const actual = crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
  if (actual !== expected) throw new Error(`Invalid baseline blob: ${rel}`);
  byteCache.set(rel, buf);
  return buf;
}
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const astCache = new Map();
const sourceCache = new Map();
function moduleFor(rel) {
  rel = slash(rel);
  if (!astCache.has(rel)) {
    const source = readBaseline(rel).toString('utf8');
    sourceCache.set(rel, source);
    astCache.set(rel, parse(source, { sourceType: 'module', plugins: ['jsx'] }));
  }
  return astCache.get(rel);
}
function walk(node, fn, parent = null, key = null) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach((item, index) => walk(item, fn, parent, index)); return; }
  if (typeof node.type === 'string') fn(node, parent, key);
  for (const [childKey, child] of Object.entries(node)) {
    if (['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments'].includes(childKey)) continue;
    if (child && typeof child === 'object') {
      if (Array.isArray(child)) child.forEach((item, index) => walk(item, fn, node, childKey + '[' + index + ']'));
      else walk(child, fn, node, childKey);
    }
  }
}
function imports(rel) {
  const map = new Map();
  for (const node of moduleFor(rel).program.body) {
    if (node.type !== 'ImportDeclaration') continue;
    for (const spec of node.specifiers) {
      const value = node.source.value;
      if (/\.(png|jpe?g|svg|webp|avif)$/i.test(value)) {
        map.set(spec.local.name, slash(path.posix.normalize(path.posix.join(path.posix.dirname(rel), value))));
      }
    }
  }
  return map;
}
function variables(rel) {
  const map = new Map();
  walk(moduleFor(rel), node => {
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && !map.has(node.id.name)) map.set(node.id.name, node.init);
  });
  return map;
}
function evaluator(rel, aliases = {}) {
  const imp = imports(rel), vars = variables(rel), source = sourceCache.get(rel);
  function ev(node, seen = new Set()) {
    if (!node) return null;
    switch (node.type) {
      case 'StringLiteral': case 'NumericLiteral': case 'BooleanLiteral': return node.value;
      case 'NullLiteral': return null;
      case 'Identifier': {
        if (Object.hasOwn(aliases, node.name)) return aliases[node.name];
        if (imp.has(node.name)) return imp.get(node.name);
        if (vars.has(node.name) && !seen.has(node.name)) return ev(vars.get(node.name), new Set([...seen, node.name]));
        return { sourceExpression: node.name };
      }
      case 'ArrayExpression': return node.elements.map(item => item?.type === 'SpreadElement' ? { sourceExpression: source.slice(item.start, item.end) } : ev(item, seen));
      case 'ObjectExpression': {
        const obj = {};
        for (const prop of node.properties) {
          if (prop.type !== 'ObjectProperty') throw new Error(`Unsupported object property in ${rel} at ${prop.loc.start.line}`);
          const key = prop.key.type === 'Identifier' ? prop.key.name : prop.key.value;
          obj[key] = ev(prop.value, seen);
        }
        return obj;
      }
      case 'UnaryExpression': if (node.operator === '-' && node.argument.type === 'NumericLiteral') return -node.argument.value; break;
      case 'TemplateLiteral': {
        const vals = node.expressions.map(expr => ev(expr, seen));
        if (vals.every(value => ['string', 'number', 'boolean'].includes(typeof value))) return node.quasis.map((q, i) => q.value.cooked + (i < vals.length ? vals[i] : '')).join('');
        return { sourceExpression: source.slice(node.start, node.end) };
      }
      case 'JSXExpressionContainer': return ev(node.expression, seen);
    }
    return { sourceExpression: source.slice(node.start, node.end) };
  }
  return ev;
}
function getVariable(rel, name, aliases = {}) {
  const node = variables(rel).get(name);
  if (!node) throw new Error(`Missing variable ${name} in ${rel}`);
  return evaluator(rel, aliases)(node);
}
function getDefaults(rel) {
  let pattern = null;
  walk(moduleFor(rel), node => {
    if (pattern || node.type !== 'VariableDeclarator' || node.init?.type !== 'ArrowFunctionExpression') return;
    if (node.init.params[0]?.type === 'ObjectPattern') pattern = node.init.params[0];
  });
  if (!pattern) return {};
  const defaults = {};
  const ev = evaluator(rel);
  for (const prop of pattern.properties) {
    if (prop.type === 'ObjectProperty' && prop.value.type === 'AssignmentPattern') {
      defaults[prop.key.name] = ev(prop.value.right);
    }
  }
  return defaults;
}
function jsxProps(rel, component) {
  let opening = null;
  walk(moduleFor(rel), node => {
    if (opening || node.type !== 'JSXOpeningElement' || node.name.type !== 'JSXIdentifier' || node.name.name !== component) return;
    opening = node;
  });
  if (!opening) throw new Error(`Missing JSX component ${component} in ${rel}`);
  const props = {}, ev = evaluator(rel);
  for (const attr of opening.attributes) {
    if (attr.type !== 'JSXAttribute') continue;
    props[attr.name.name] = attr.value ? ev(attr.value) : true;
  }
  return { props, line: opening.loc.start.line };
}
function resolveComponent(rel, name) {
  const decl = moduleFor(rel).program.body.find(node =>
    node.type === 'ImportDeclaration' && node.specifiers.some(spec => spec.local.name === name));
  if (!decl) throw new Error(`No import for ${name} in ${rel}`);
  const base = slash(path.posix.normalize(path.posix.join(path.posix.dirname(rel), decl.source.value)));
  let target = [base, base + '.jsx', base + '.js', base + '/index.jsx'].find(candidate => tree.has(candidate));
  if (!target) throw new Error(`Cannot resolve ${name} from ${rel}: ${base}`);
  if (target.endsWith('/index.jsx')) {
    const reexport = moduleFor(target).program.body.find(node => node.type === 'ExportNamedDeclaration' && node.source?.value);
    if (reexport) {
      const other = slash(path.posix.normalize(path.posix.join(path.posix.dirname(target), reexport.source.value)));
      target = [other, other + '.jsx', other + '.js'].find(candidate => tree.has(candidate)) || target;
    }
  }
  return target;
}
function jsxDisplay(raw) {
  const lines = raw.replaceAll('\t', ' ').split(/\r\n|\n|\r/);
  return lines.map((line, i) => i === 0 ? line.replace(/\s+$/, '') : i === lines.length - 1 ? line.replace(/^\s+/, '') : line.trim()).filter(Boolean).join(' ');
}
function textEntries(rel) {
  const result = [], source = sourceCache.get(rel) ?? readBaseline(rel).toString('utf8');
  moduleFor(rel);
  walk(moduleFor(rel), (node, parent) => {
    if (node.type === 'JSXText') {
      const display = jsxDisplay(node.value);
      if (display.trim()) result.push({ kind: 'jsxText', line: node.loc.start.line, raw: node.value, display });
    } else if (node.type === 'JSXOpeningElement' && node.name.type === 'JSXIdentifier' && node.name.name === 'br') {
      result.push({ kind: 'lineBreak', line: node.loc.start.line, raw: '<br />' });
    } else if (node.type === 'JSXAttribute' && ['alt','title','placeholder','aria-label','href','to','label','description','titleRed','titleBlack','titleHighlight'].includes(node.name.name) && node.value) {
      const value = evaluator(rel)(node.value);
      result.push({ kind: 'jsxAttribute', name: node.name.name, line: node.loc.start.line, value });
    } else if (node.type === 'StringLiteral' && parent?.type !== 'ImportDeclaration' && parent?.type !== 'JSXAttribute') {
      const key = parent?.type === 'ObjectProperty' ? (parent.key.name ?? parent.key.value) : null;
      const contentField = key && ['title','subtitle','description','detailedDescription','text','name','role','category','tag','breadcrumb','servicesTitle','titleHighlight','label','value','quote','address','phone','email','website','link','path','url','image','id'].includes(key);
      result.push({ kind: contentField ? 'dataField' : 'stringLiteral', ...(key ? { key } : {}), parentType: parent?.type ?? null, line: node.loc.start.line, value: node.value });
    } else if (node.type === 'TemplateLiteral' && parent?.type === 'JSXExpressionContainer') {
      result.push({ kind: 'templateExpression', line: node.loc.start.line, raw: source.slice(node.start, node.end) });
    } else if (node.type === 'JSXExpressionContainer' && ['JSXElement','JSXFragment'].includes(parent?.type) && node.expression?.type !== 'JSXEmptyExpression') {
      result.push({ kind: 'jsxExpression', line: node.loc.start.line, raw: source.slice(node.start, node.end) });
    }
  });
  return result.sort((a, b) => a.line - b.line);
}
function extractLinks(rel) {
  const result = [], ev = evaluator(rel);
  walk(moduleFor(rel), node => {
    if (node.type !== 'JSXElement' || node.openingElement.name.type !== 'JSXIdentifier' || !['Link','a'].includes(node.openingElement.name.name)) return;
    const targetAttr = node.openingElement.attributes.find(attr => attr.type === 'JSXAttribute' && ['to','href'].includes(attr.name.name));
    if (!targetAttr) return;
    const label = node.children.filter(child => child.type === 'JSXText').map(child => jsxDisplay(child.value)).join(' ').trim();
    result.push({ line: node.loc.start.line, element: node.openingElement.name.name,
      target: ev(targetAttr.value), label });
  });
  return result;
}
function assertVisibleText(rel, value) {
  if (!textEntries(rel).some(entry => entry.kind === 'jsxText' && entry.display === value)) throw new Error(`Missing visible text in ${rel}: ${value}`);
  return value;
}
const PAGES = [
  { key: 'home', route: '/', file: 'src/pages/Home.jsx', sections: [['hero','HeroSection'],['partners','PartnersSection'],['trusted_mep','TrustedMepSection'],['why_choose_us','WhyChooseUsSection'],['core_services','CoreServicesSection'],['industries','IndustriesSection'],['project_excellence','ProjectExcellenceSection'],['testimonials','TestimonialsSection'],['cta','CtaSection']] },
  { key: 'about', route: '/about', file: 'src/pages/AboutUs.jsx', sections: [['hero','AboutHeroSection'],['intro','AboutIntroSection'],['trusted_partner','TrustedPartnerSection'],['mep_solutions','MepSolutionsSection'],['mission_vision_values','MissionVisionValuesSection'],['numbers_trust','NumbersTrustSection'],['safety_quality','SafetyQualitySection'],['cta','CtaSection']] },
  { key: 'services', route: '/services', file: 'src/pages/Services.jsx', sections: [['hero','ServicesHeroSection'],['intro','ServicesIntroSection'],['grid','ServicesGridSection'],['cta','CtaSection']] },
  { key: 'projects', route: '/projects', file: 'src/pages/Projects.jsx', sections: [['hero','ProjectsHeroSection'],['intro','ProjectsIntroSection'],['experience','ProjectsExperienceSection'],['featured','ProjectsFeaturedSection'],['numbers_trust','ProjectsnumbersTrustSection'],['cta','ProjectsCtaSection']] },
  { key: 'careers', route: '/careers', file: 'src/pages/Careers.jsx', sections: [['hero','CareerHeroSection'],['intro','CareersIntroSection'],['why_join','WhyJoinSection'],['submit_resume','SubmitResumeSection']] },
  { key: 'contact', route: '/contact', file: 'src/pages/ContactUs.jsx', sections: [['hero','ContactHeroSection'],['intro','ContactIntroSection'],['here_to_help','WeHereToHelpSection'],['send_message','SendUsMessageSection']] },
  { key: 'service_detail', route: '/services/:serviceId', file: 'src/pages/ServiceDetail.jsx', sections: [['hero','ServicesHeroSection'],['detail','ServiceDetailSection'],['cta','CtaSection']] },
  { key: 'project_detail', route: '/projects/:projectId', file: 'src/pages/ProjectDetail.jsx', sections: [['hero','ProjectDetailHero'],['content','ProjectDetailContent'],['scope','ProjectDetailScope'],['highlights','ProjectDetailHighlights'],['gallery','ProjectDetailGallery'],['cta','ProjectsCtaSection']] },
];
const pages = PAGES.map(page => ({
  key: page.key, route: page.route, source: page.file,
  sections: page.sections.map(([key, component], order) => {
    const { props, line } = jsxProps(page.file, component);
    const source = resolveComponent(page.file, component);
    return { key, order, component, source, sourceLine: line, props, defaultProps: getDefaults(source), text: textEntries(source) };
  })
}));
const home = 'src/pages/Home.jsx';
const homeSections = {
  heroSlides: getVariable(home, 'sliderImages').map((image, order) => ({ order, image })),
  partners: [...new Set(getVariable(home, 'partnerLogos'))].map((logo, order) => ({ order, logo })),
  partnerDisplaySequence: getVariable(home, 'partnerLogos').map((logo, order) => ({ order, logo })),
  coreServices: getVariable('src/components/sections/homesections/CoreServicesSection/CoreServicesSection.jsx', 'services',
    Object.fromEntries(Array.from({length:6}, (_, i) => ['serviceImage' + (i+1), 'src/assets/service_image' + (i+1) + '.png']))),
  industries: getVariable('src/components/sections/homesections/IndustriesSection/IndustriesSection.jsx', 'industries',
    Object.fromEntries(Array.from({length:4}, (_, i) => ['industrySlideImage' + (i+1), 'src/assets/industry_slide_image' + (i+1) + '.jpg']))),
  projectExcellence: getVariable('src/components/sections/homesections/ProjectExcellenceSection/ProjectExcellenceSection.jsx', 'projects',
    Object.fromEntries(Array.from({length:3}, (_, i) => ['projectExcellenceImage' + (i+1), 'src/assets/projectexcellence_image' + (i+1) + '.png']))),
  testimonials: getVariable('src/components/sections/homesections/TestimonialsSection/TestimonialsSection.jsx', 'testimonials')
};
const serviceCards = getVariable('src/pages/Services.jsx', 'services');
const serviceDetails = getVariable('src/pages/ServiceDetail.jsx', 'servicesData');
const projectCards = getVariable('src/pages/Projects.jsx', 'featuredProjects');
const projectDetails = getVariable('src/pages/ProjectDetail.jsx', 'projectsData');
const footer = 'src/components/Footer/Footer.jsx';
const shared = {
  footer: { source: footer, quickLinks: getVariable(footer,'quickLinks'), serviceLinks: getVariable(footer,'services'), text: textEntries(footer),
    renderedContact: {
      address: assertVisibleText(footer,'Abu Hail, Dubai, UAE'),
      phone: assertVisibleText(footer,'+971 555135031'),
      email: assertVisibleText(footer,'info@almasayamep.com'),
      website: assertVisibleText(footer,'almasayamep.com')
    } },
  navbar: { source: 'src/components/Navbar/Navbar.jsx', links: extractLinks('src/components/Navbar/Navbar.jsx'), text: textEntries('src/components/Navbar/Navbar.jsx') },
  contactRenderedDefaults: getDefaults('src/components/sections/contactsections/WeHereToHelpSection/WeHereToHelpSection.jsx'),
  contactUnusedPageData: {
    contactInfo: getVariable('src/pages/ContactUs.jsx','contactInfo'),
    mapLocation: getVariable('src/pages/ContactUs.jsx','mapLocation')
  }
};
const allSourceFiles = [...tree.keys()].filter(rel => rel.startsWith('src/') && /\.(jsx|js|css)$/.test(rel));
const assetRefs = new Map();
for (const rel of allSourceFiles) {
  const source = readBaseline(rel).toString('utf8');
  for (const asset of [...tree.keys()].filter(p => p.startsWith('src/assets/'))) {
    if (!source.includes(path.posix.basename(asset))) continue;
    const lines = source.split(/\r\n|\n|\r/);
    const locations = lines.flatMap((line, i) => line.includes(path.posix.basename(asset)) ? [i+1] : []);
    if (locations.length) assetRefs.set(asset, [...(assetRefs.get(asset) ?? []), { source: rel, lines: locations }]);
  }
}
const assets = [...tree.keys()].filter(rel => rel.startsWith('src/assets/')).sort().map(rel => {
  const bytes = readBaseline(rel);
  return { path: rel, sha256: sha256(bytes), bytes: bytes.length, gitBlob: tree.get(rel), references: assetRefs.get(rel) ?? [] };
});
const sourceCatalog = [...tree.keys()].filter(rel => rel.endsWith('.jsx') && rel.startsWith('src/')).sort().map(rel => ({
  source: rel, gitBlob: tree.get(rel), text: textEntries(rel), links: extractLinks(rel)
}));
const unresolved = [
  { code:'company_identity', evidence:['src/pages/Projects.jsx','src/components/Footer/Footer.jsx'], note:'Al Muqayil and Al Masaya both appear; preserve rendered values until owner verifies legal name.' },
  { code:'contact_discrepancy', evidence:['src/pages/ContactUs.jsx','src/components/sections/contactsections/WeHereToHelpSection/WeHereToHelpSection.jsx','src/components/Footer/Footer.jsx'], note:'ContactUs has unused Al Muqayil contact data; rendered contact defaults and footer differ in phone.' },
  { code:'project_image_authenticity', evidence:['src/pages/ProjectDetail.jsx'], note:'All six detail records reuse the nine project gallery files in varied order; verify each association with owner.' },
  { code:'broken_links', evidence:['src/components/sections/homesections/ProjectExcellenceSection/ProjectExcellenceSection.jsx','src/components/Footer/Footer.jsx','src/components/sections/homesections/CoreServicesSection/CoreServicesSection.jsx','src/components/sections/aboutsections/MepSolutionsSection/MepSolutionsSection.jsx'], note:'Preserve current targets in fixture; owner must approve replacements for invalid home project slugs, /quote, # links and root-relative services link.' },
  { code:'external_images', evidence:['src/components/sections/homesections/IndustriesSection/IndustriesSection.jsx','src/components/sections/homesections/TestimonialsSection/TestimonialsSection.jsx'], note:'Two industry images and four testimonial portraits are remote Unsplash URLs, not part of the 71 local asset checksums.' }
];
const fixture = {
  schemaVersion: 'baseline-v1',
  baselineCommit: BASELINE_COMMIT,
  sourceTreeVerified: true,
  pages,
  home: homeSections,
  services: { cards: serviceCards, details: serviceDetails },
  projects: { cards: projectCards, details: projectDetails, unusedPageStats: getVariable('src/pages/Projects.jsx','stats') },
  shared,
  unresolved
};
function write(name, value) {
  fs.writeFileSync(path.join(OUT,name), JSON.stringify(value,null,2) + '\n', 'utf8');
}
write('baseline-content.v1.json', fixture);
write('assets.sha256.v1.json', { schemaVersion:'baseline-v1', baselineCommit: BASELINE_COMMIT, assets });
write('source-text.v1.json', { schemaVersion:'baseline-v1', baselineCommit: BASELINE_COMMIT, files: sourceCatalog });
const manifest = {
  schemaVersion:'baseline-v1', baselineCommit: BASELINE_COMMIT,
  parserVersion: require('@babel/parser/package.json').version,
  files: ['baseline-content.v1.json','assets.sha256.v1.json','source-text.v1.json'].map(name => ({
    name, sha256: sha256(fs.readFileSync(path.join(OUT,name)))
  })),
  counts: { pages: pages.length, sections: pages.reduce((n,p) => n + p.sections.length,0),
    services: Object.keys(serviceDetails).length, projects: Object.keys(projectDetails).length,
    industries: homeSections.industries.length, testimonials: homeSections.testimonials.length, assets: assets.length }
};
write('manifest.v1.json', manifest);
process.stdout.write(JSON.stringify(manifest.counts) + '\n');
