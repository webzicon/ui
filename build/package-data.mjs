/*  ============================================================
 *  build/package-data.mjs: what each package holds and weighs, for the
 *  Packages docs page.
 *  ============================================================
 *  Reads build/packages.json, the sources and the files build/packages.mjs
 *  wrote, so it runs after that step (build/docs.mjs calls it). For every
 *  package (core first) it returns:
 *
 *    files       the minified CSS and script with their gzipped sizes, the
 *                same measure as tests/size-budget.spec.mjs
 *    parts       the sections the package is sliced from, each with a rough
 *                gzipped share of the package's files
 *    components  the docs pages whose component the package holds, and the
 *                pages that take only some variants from it
 *
 *  A part's share is an estimate: each section is minified and gzipped on
 *  its own, and the package's real gzipped size is divided in proportion.
 *  Gzip compresses a whole file better than its pieces, so the shares add up
 *  to the real size while no single share is exact. The page says so.
 *  ============================================================ */

import { readFileSync, existsSync } from './fs.mjs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { minifyCss, minifyJs } from './minify.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const gz = (text) => gzipSync(Buffer.from(text)).length;
const noBanner = (text) => text.replace(/^\/\*[\s\S]*?\*\/\s*/, '');

function split(text, re) {
  const marks = [...text.matchAll(re)].map((m) => ({ name: m[1].trim(), at: m.index }));
  return marks.map((m, i) => ({ name: m.name, body: text.slice(m.at, i + 1 < marks.length ? marks[i + 1].at : text.length) }));
}

/* "DATE PICKER (calendar dialog)" reads as "Date picker (calendar dialog)";
   the acronyms keep their capitals */
const ACRONYMS = new Set(['APG', 'SVG', 'TOC', 'PIN', 'KBD', 'TR', 'CMP', 'JS', 'CSS', 'UI']);
const RENAMED = { INIT: 'Start-up and the WebziconUI object' };
export function partName(raw) {
  if (RENAMED[raw]) return RENAMED[raw];
  return raw.toLowerCase().replace(/[a-z]+/gi, (w) => (ACRONYMS.has(w.toUpperCase()) ? w.toUpperCase() : w))
    .replace(/^[a-z]/, (c) => c.toUpperCase());
}

/* pages: the docs pages with their group, and which groups are reading
   groups (no component of their own) */
export function packageData(pages, readingGroups) {
  const manifest = JSON.parse(read('build/packages.json'));
  const all = [{ id: 'core', title: manifest.core.title, description: manifest.core.description, requires: [], css: [], js: [] }, ...manifest.packages];
  const ownerOf = (kind, name) => (manifest.packages.find((p) => (p[kind] || []).includes(name)) || { id: 'core' }).id;

  /* every section's own gzipped size, minified the way the build ships it */
  const raw = new Map(all.map((p) => [p.id, new Map()]));
  const add = (id, name, kind, bytes) => {
    const parts = raw.get(id);
    const key = partName(name).replace(/\s*\(.*\)$/, '');
    if (!parts.has(key)) parts.set(key, { name: key, css: 0, js: 0 });
    parts.get(key)[kind] += bytes;
  };
  for (const s of split(read('src/components.css'), /^\/\* ==========\s+(.+?)\s+==========/gm)) {
    add(ownerOf('css', s.name), s.name, 'css', gz(noBanner(minifyCss(s.body, { filename: s.name + '.css' }))));
  }
  for (const s of split(read('webzicon-ui.js'), /^ {2}\/\* ==========\s+(.+?)\s+==========/gm)) {
    /* the last section closes the file's wrapper, which cannot stand alone */
    const body = s.body.replace(/\}\)\(\);\s*$/, '');
    let bytes;
    try { bytes = gz(noBanner(minifyJs(body, { filename: s.name + '.js' }))); } catch { bytes = gz(body); }
    add(ownerOf('js', s.name), s.name, 'js', bytes);
  }
  /* core's stylesheet also carries the design tokens for the three themes
     and the base reset, each its own cascade layer; the theming package is
     nothing but tokens */
  const coreCss = read('packages/webzicon-core.css');
  const layer = (name) => {
    const at = coreCss.indexOf(`@layer webzicon.${name} {`);
    if (at < 0) return 0;
    const end = coreCss.indexOf('\n@layer webzicon.', at + 1);
    return gz(noBanner(minifyCss(coreCss.slice(at, end < 0 ? coreCss.length : end), { filename: name + '.css' })));
  };
  add('core', 'Design tokens for the three themes', 'css', layer('tokens'));
  add('core', 'Base reset', 'css', layer('base'));
  add('theming', 'Accents, styles and button recipes', 'css', 1);

  const components = (id) => pages.filter((p) => (p.package || !readingGroups.includes(p.group)) && (p.package || 'core') === id)
    .map((p) => ({ slug: p.slug, title: p.title }));
  const variants = (id) => pages.filter((p) => (p.alsoUses || []).includes(id) && p.package !== id)
    .map((p) => ({ slug: p.slug, title: p.title }));

  return all.map((p) => {
    const files = {};
    for (const kind of ['css', 'js']) {
      const file = `packages/webzicon-${p.id}.min.${kind}`;
      if (existsSync(path.join(root, file))) files[kind] = { file: `webzicon-${p.id}.min.${kind}`, gz: gzipSync(readFileSync(path.join(root, file))).length };
    }
    const parts = [...raw.get(p.id).values()];
    /* divide each file's real size among its parts, in proportion */
    for (const kind of ['css', 'js']) {
      const sum = parts.reduce((n, part) => n + part[kind], 0);
      for (const part of parts) part[kind] = files[kind] && sum ? Math.round((part[kind] / sum) * files[kind].gz) : 0;
    }
    parts.sort((a, b) => (b.css + b.js) - (a.css + a.js));
    return {
      id: p.id,
      title: p.title,
      description: p.description,
      requires: p.requires || [],
      files,
      total: (files.css ? files.css.gz : 0) + (files.js ? files.js.gz : 0),
      parts,
      components: components(p.id),
      variants: variants(p.id),
    };
  });
}
