/*  Webzicon UI — token build
 *  ---------------------------------------------------------------
 *  Maintainer-only build step. Reads the DTCG token source in
 *  tokens/, generates the three theme blocks (:root light,
 *  [data-theme="dark"], [data-theme="high-contrast"]), and
 *  assembles the distributable webzicon-ui.css by appending the
 *  hand-written component layer from src/components.css.
 *
 *  Consumers never run this — the generated webzicon-ui.css is
 *  committed. Run with:  npm run build
 */

import StyleDictionary from 'style-dictionary';
import { readFileSync, writeFileSync, mkdirSync } from './fs.mjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { prefixCss } from './prefix.mjs';
import { addSystemDark } from './system-dark.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'build', 'out');
mkdirSync(out, { recursive: true });

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const repoUrl = pkg.repository.url.replace('git+', '').replace(/[.]git$/, '');

/* The readable scripts are hand-written and shipped as they are, so the
   version in their headers and in WebziconUI.version is stamped here from
   package.json; a release changes package.json and rebuilds. */
for (const file of ['webzicon-ui.js', 'theme.js']) {
  const src = readFileSync(path.join(root, file), 'utf8');
  const stamped = src
    .replace(/^( \* {2}Webzicon UI v)[^ ]+( — )/m, `$1${version}$2`)
    .replace(/^( {4}version: ')[^']*(',)$/m, `$1${version}$2`)
    .replace(/^( \* {2}MIT License \| ).*$/m, `$1${repoUrl}`);
  if (stamped !== src) writeFileSync(path.join(root, file), stamped);
}

/* ----------  Custom transforms  ---------- */

/* Token path → CSS custom property name. Joining with "-" reproduces the
 * library's public token names (--blue-600, --space-2-5, --text-sm);
 * a trailing "default" segment is dropped so {surface.default} → --surface. */
StyleDictionary.registerTransform({
  name: 'name/webzicon',
  type: 'name',
  transform: (token) => token.path.join('-').replace(/-default$/, ''),
});

const cubic = (v) => `cubic-bezier(${v.join(', ')})`;

StyleDictionary.registerTransform({
  name: 'value/webzicon-shadow',
  type: 'value',
  transitive: true,
  filter: (token) => token.$type === 'shadow',
  transform: (token) =>
    token.$value
      .map((s) => `${s.offsetX} ${s.offsetY} ${s.blur} ${s.spread} ${s.color}`)
      .join(', '),
});

StyleDictionary.registerTransform({
  name: 'value/webzicon-transition',
  type: 'value',
  transitive: true,
  filter: (token) => token.$type === 'transition',
  transform: (token) => {
    const v = token.$value;
    const ease = Array.isArray(v.timingFunction) ? cubic(v.timingFunction) : v.timingFunction;
    return `${v.duration} ${ease}`;
  },
});

StyleDictionary.registerTransform({
  name: 'value/webzicon-cubic',
  type: 'value',
  transitive: true,
  filter: (token) => token.$type === 'cubicBezier',
  transform: (token) => cubic(token.$value),
});

StyleDictionary.registerTransform({
  name: 'value/webzicon-fontfamily',
  type: 'value',
  filter: (token) => token.$type === 'fontFamily',
  transform: (token) =>
    token.$value.map((f) => (f.includes(' ') ? `"${f}"` : f)).join(', '),
});

const transforms = [
  'name/webzicon',
  'value/webzicon-shadow',
  'value/webzicon-transition',
  'value/webzicon-cubic',
  'value/webzicon-fontfamily',
];

/* Emit var() chains for plain color references (primitive → semantic
 * stays visible in the output); composite values resolve fully. */
const outputReferences = (token) => token.$type === 'color';

/* ----------  Three builds: one per theme  ---------- */

const posix = (p) => p.split(path.sep).join('/');

async function buildTheme({ themeFile, selector, file, semanticOnly }) {
  const sd = new StyleDictionary({
    source: [
      posix(path.join(root, 'tokens', 'primitives', '*.json')),
      posix(path.join(root, 'tokens', 'semantic', themeFile)),
    ],
    platforms: {
      css: {
        transforms,
        buildPath: posix(out) + '/',
        files: [
          {
            destination: file,
            format: 'css/variables',
            filter: semanticOnly
              ? (token) => token.filePath.includes('semantic')
              : () => true,
            options: { selector, outputReferences },
          },
        ],
      },
    },
    log: { verbosity: 'silent' },
  });
  await sd.buildAllPlatforms();
}

await buildTheme({ themeFile: 'light.json', selector: ':root', file: 'tokens-light.css', semanticOnly: false });
await buildTheme({ themeFile: 'dark.json', selector: '[data-theme="dark"]', file: 'tokens-dark.css', semanticOnly: true });
await buildTheme({ themeFile: 'high-contrast.json', selector: '[data-theme="high-contrast"]', file: 'tokens-hc.css', semanticOnly: true });

const NL = String.fromCharCode(10);
/* ----------  Accent blocks  ---------- */
/* An accent is orthogonal to the theme: data-theme decides surfaces, text
   and borders, data-accent re-points the primary color. Only seven
   properties depend on the hue, so rather than authoring six more copies
   of a 92-token theme we generate the overrides from tokens/accents.json.
   The light block is scoped away from the other two themes because
   [data-accent="x"] and [data-theme="dark"] have equal specificity and the
   accent blocks come last -- without the guard, light would win in dark. */

const STEPS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'];

function stepFor(rule, base) {
  if (rule.step) return rule.step;
  const i = STEPS.indexOf(base) + (rule.offset || 0);
  if (i < 0 || i >= STEPS.length) {
    console.error(`accents: base ${base} with offset ${rule.offset} falls outside the ramp.`);
    process.exit(1);
  }
  return STEPS[i];
}

function accentValue(rule, hue, base) {
  if (rule.literal) return rule.literal;
  if (rule.mix) return `color-mix(in srgb, var(--${hue}-${rule.mix.step}) ${rule.mix.percent}%, transparent)`;
  return `var(--${hue}-${stepFor(rule, base)})`;
}

const accentConfig = JSON.parse(readFileSync(path.join(root, 'tokens', 'accents.json'), 'utf8'));

const MODE_SELECTOR = {
  /* :where() keeps the guard at zero specificity, so all three blocks stay
     at (0,1,0) and only the attributes decide which one applies. */
  light: (a) => `[data-accent="${a}"]:where(:root:not([data-theme="dark"]):not([data-theme="high-contrast"]), [data-theme="light"])`,
  dark: (a) => `[data-theme="dark"][data-accent="${a}"]`,
  'high-contrast': (a) => `[data-theme="high-contrast"][data-accent="${a}"]`,
};

function accentBlocks() {
  const entries = Object.entries(accentConfig.accents).filter(([, a]) => !a.default);
  const chunks = [];
  for (const mode of Object.keys(accentConfig.roles)) {
    const roles = accentConfig.roles[mode];
    chunks.push(NL + '/* ----- ' + mode + ' ----- */' + NL);
    for (const [hue, meta] of entries) {
      const decls = Object.entries(roles)
        .map(([prop, rule]) => '  ' + prop + ': ' + accentValue(rule, hue, meta.base) + ';')
        .join(NL);
      chunks.push(MODE_SELECTOR[mode](hue) + ' {' + NL + decls + NL + '}' + NL);
    }
  }
  /* Paper is white, so a dark page prints with the light accent: the same
     selectors as the dark blocks, later in the layer, inside print only. */
  chunks.push(NL + '/* ----- print: a dark page takes the light accent ----- */' + NL + '@media print {' + NL);
  for (const [hue, meta] of entries) {
    const decls = Object.entries(accentConfig.roles.light)
      .map(([prop, rule]) => '    ' + prop + ': ' + accentValue(rule, hue, meta.base) + ';')
      .join(NL);
    chunks.push('  [data-theme="dark"][data-accent="' + hue + '"] {' + NL + decls + NL + '  }' + NL);
  }
  chunks.push('}' + NL);
  return chunks.join('');
}

const accents = accentBlocks();

/* ----------  Style blocks  ---------- */
/* A style is the third axis: it changes how components look without changing
   how they behave or what they mean. Corner radius, type metrics, motion.
   The library's argument is that components behave consistently, not that
   every project using it looks identical -- two services can look nothing
   alike and still be operated the same way, which is the half that matters
   to the person using them.
 *
 *  A style may only touch NON-COLOR primitives, and that is enforced below.
 *  Color belongs to data-theme and data-accent, which are contrast-checked
 *  in CI; keeping it out of styles means a style cannot break a ratio and the
 *  test matrix does not multiply. It also means a style needs no specificity
 *  guard, because it never collides with a theme block. */


const styleConfig = JSON.parse(readFileSync(path.join(root, 'tokens', 'styles.json'), 'utf8'));

/* Anything that resolves to a color. A style declaring one of these is a
   category error, not a preference, so the build stops rather than shipping
   an axis that can quietly fail a contrast check. */
const COLOUR_TOKEN = /^--(color|surface|text|border|hover|focus|status|tint|placeholder|shadow|scrollbar|code|table|pagination|skeleton|input)\b/;

function styleBlocks() {
  const errors = [];
  const chunks = [];

  for (const [name, style] of Object.entries(styleConfig.styles)) {
    const tokens = Object.entries(style.tokens || {});
    if (style.default) {
      if (tokens.length) {
        errors.push(`style "${name}" is the default and must declare no tokens; it is the baseline.`);
      }
      continue;
    }
    if (!tokens.length) {
      errors.push(`style "${name}" declares no tokens, so it would do nothing.`);
      continue;
    }
    if (!style.label || !style.note) {
      errors.push(`style "${name}" needs both a label and a note.`);
    }

    for (const [prop] of tokens) {
      if (COLOUR_TOKEN.test(prop)) {
        errors.push(`style "${name}" sets ${prop}, which is a color. Color belongs to `
          + 'data-theme and data-accent so it stays contrast-checked; a style may only '
          + 'change shape, type metrics and motion.');
      } else if (!defined0.has(prop)) {
        errors.push(`style "${name}" sets ${prop}, which no token defines.`);
      }
    }

    const decls = tokens.map(([prop, value]) => `  ${prop}: ${value};`).join('\n');
    chunks.push(`[data-style="${name}"] {\n${decls}\n}\n`);
  }

  if (errors.length) {
    console.error('webzicon-ui.css: tokens/styles.json is not valid:');
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  return chunks.join('\n');
}


/* ----------  Assemble webzicon-ui.css  ---------- */

const stripHeader = (css) => css.replace(/^\/\*\*[\s\S]*?\*\/\s*/, '');

/* The light block also answers to [data-theme="light"], so a container can
   be light inside a dark page (a preview, a side-by-side comparison). It is
   added in front of :root rather than after it, so the scripts that find
   the block by its ":root {" text still do. */
const light = stripHeader(readFileSync(path.join(out, 'tokens-light.css'), 'utf8'))
  .replace(/^:root \{/m, '[data-theme="light"],\n:root {');

/* Every property the token layer defines, so a style naming one that does not
   exist is caught rather than silently doing nothing. */
const defined0 = new Set([...light.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
const dark = stripHeader(readFileSync(path.join(out, 'tokens-dark.css'), 'utf8'));
const hc = stripHeader(readFileSync(path.join(out, 'tokens-hc.css'), 'utf8'));

/* Paper is white and printers skip backgrounds, so a page in the dark theme
   prints with the light theme's values: every property the dark block sets
   gets its light value back, inside print only. High contrast is already
   black on white with firm borders, so it prints as it is. */
const lightValues = new Map([...light.matchAll(/^\s*(--[\w-]+)\s*:\s*([^;]+);/gm)].map((m) => [m[1], m[2].trim()]));
const darkNames = [...new Set([...dark.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((m) => m[1]))];
const missingLight = darkNames.filter((n) => !lightValues.has(n));
if (missingLight.length) {
  console.error('print: the dark theme sets properties the light theme lacks: ' + missingLight.join(', '));
  process.exit(1);
}
const printTokens = ['@media print {', '  [data-theme="dark"] {', '    color-scheme: light;',
  ...darkNames.map((n) => '    ' + n + ': ' + lightValues.get(n) + ';'), '  }', '}', ''].join(NL);
const components = readFileSync(path.join(root, 'src', 'components.css'), 'utf8');

/* ----------  Recipe blocks  ---------- */
/* A recipe decides how a button is CONSTRUCTED -- flat, raised, tinted -- as
   opposed to which button it is, which is the variant. It is a separate axis
   from data-style because a recipe changes color and a style may not.
 *
 *  The ones we ship have to be contrast-safe, and they are safe by
 *  construction rather than by measurement: a gradient never goes lighter
 *  than the flat color, so its lightest point is a value whose contrast is
 *  already asserted, and a tinted fill reuses the soft background and soft
 *  text pair, which is asserted too. That is why they hold for all six
 *  accents without adding one new contrast requirement.
 *
 *  The gate below refuses a recipe naming a palette step directly, because
 *  --blue-600 in a recipe silently stops following the accent -- the button
 *  would stay blue while the rest of the interface turned teal. */

const recipeConfig = JSON.parse(readFileSync(path.join(root, 'tokens', 'recipes.json'), 'utf8'));
/* The components a recipe is allowed to restyle. Widening this is a
   deliberate act: it means that component has grown a knob layer. */
const RECIPE_PREFIXES = ['--btn-', '--badge-', '--alert-', '--input-', '--card-'];

const PALETTE_STEP = /var\(\s*--(gray|slate|zinc|stone|red|rose|pink|fuchsia|purple|violet|indigo|blue|sky|cyan|teal|emerald|green|lime|yellow|amber|orange)-\d/;

function recipeBlocks() {
  const errors = [];
  const chunks = [];
  const recipeKnobs = new Map();

  for (const [name, recipe] of Object.entries(recipeConfig.recipes)) {
    const knobs = Object.entries(recipe.knobs || {});
    if (recipe.default) {
      if (knobs.length) {
        errors.push(`recipe "${name}" is the default; its block is generated as a reset `
          + 'rather than declared, so it must set no knobs of its own.');
      }
      continue;
    }
    if (!knobs.length) errors.push(`recipe "${name}" sets no knobs, so it would do nothing.`);
    if (!recipe.label || !recipe.note) errors.push(`recipe "${name}" needs both a label and a note.`);

    for (const [prop, value] of knobs) {
      /* A whitelist rather than a pattern, so a typo in a component prefix is
         caught instead of silently creating a knob nothing reads. */
      if (!RECIPE_PREFIXES.some((prefix) => prop.startsWith(prefix))) {
        errors.push(`recipe "${name}" sets ${prop}; a recipe may only set knobs on the `
          + `components it covers (${RECIPE_PREFIXES.join(', ')}).`);
      }
      if (PALETTE_STEP.test(value)) {
        errors.push(`recipe "${name}" sets ${prop} from a palette step. A shipped recipe has to `
          + 'follow the accent, so it must derive from a semantic token '
          + '(--color-primary, --status-danger-solid-bg) rather than naming a hue.');
      }
    }

    recipeKnobs.set(name, new Map(knobs));
  }

  /* Every recipe has to be a COMPLETE statement, not a patch. Custom
     properties inherit, so a recipe applied to part of a page whose <html>
     carries a different one would keep whichever knobs it does not set
     itself. That is not hypothetical: a raised button nested inside a page
     set to tinted inherited the tinted text color and rendered its label
     in blue on a blue gradient -- invisible. Each block therefore resets
     the knobs it does not use to `initial`, which makes them
     guaranteed-invalid so the component's own fallback applies. */
  const everyKnob = [...new Set(
    [...recipeKnobs.values()].flatMap((m) => [...m.keys()]),
  )].sort();

  for (const [name, knobs] of recipeKnobs) {
    const decls = everyKnob
      .map((prop) => `  ${prop}: ${knobs.has(prop) ? knobs.get(prop) : 'initial'};`)
      .join('\n');
    chunks.push(`[data-recipe="${name}"] {\n${decls}\n}\n`);
  }

  if (errors.length) {
    console.error('webzicon-ui.css: tokens/recipes.json is not valid:');
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  /* The default has to be statable, not merely the absence of an attribute.
     Without this, a demo showing what "flat" looks like would inherit
     whatever recipe the reader picked in the header -- which is exactly the
     comparison the demo exists to make. Setting a custom property to
     `initial` makes it guaranteed-invalid, so every var() falls back to the
     value the component ships with. */
  chunks.unshift(`[data-recipe="flat"] {\n`
    + everyKnob.map((k) => `  ${k}: initial;`).join('\n')
    + `\n}\n`);

  /* High contrast exists to maximize separation between elements; a soft
     gradient and an inner highlight work against that, and the theme already
     drops soft tints for the same reason. Recipes flatten there: the shadows
     go, and each knob a recipe fills with a gradient falls back to the
     component's flat color. The gradient reset is written per recipe, so a
     recipe that sets the same knob to a flat color (tinted's soft fill, which
     its dark text depends on) keeps it. Each selector list covers the theme
     and the recipe on one element, the recipe inside a high-contrast page,
     and a high-contrast panel inside a page with the recipe. */
  chunks.push(`/* high contrast flattens every recipe: gradients and inner highlights
   undermine the separation the theme exists to provide */
[data-theme="high-contrast"],
[data-theme="high-contrast"] [data-recipe] {
  --btn-shadow: none;
  --btn-shadow-hover: none;
}
`);
  for (const [name, knobs] of recipeKnobs) {
    const gradients = [...knobs].filter(([, v]) => /gradient\(/.test(v)).map(([k]) => k);
    if (!gradients.length) continue;
    const r = `[data-recipe="${name}"]`;
    chunks.push(`[data-theme="high-contrast"]${r},
[data-theme="high-contrast"] ${r},
${r} [data-theme="high-contrast"] {
${gradients.map((k) => `  ${k}: initial;`).join('\n')}
}
`);
  }

  return chunks.join('\n');
}

const recipes = recipeBlocks();

const styles = styleBlocks();

const header = `/*  ============================================================
 *  Webzicon UI v${version}
 *  MIT License | ${repoUrl}
 *  ============================================================
 *  A lightweight, dependency-free CSS component library for
 *  web application interfaces. Works with any HTML-based
 *  project — Razor Pages, HTMX, React, plain HTML, and more.
 *
 *  Zero dependencies for consumers. No build step required to
 *  use it — just link this file.
 *
 *  GENERATED FILE — do not edit directly.
 *  Source of truth:  tokens/ (DTCG JSON) + src/components.css
 *  Rebuild with:     npm run build
 *
 *  Themes:  set data-theme="light", "dark" or "high-contrast" on
 *           <html>. With no attribute the page follows the system's
 *           light or dark setting on its own. theme.js provides the
 *           choice, its persistence and live OS-preference tracking.
 *
 *  Accents: set data-accent on <html> to re-point the primary
 *           color without changing the theme. Any accent
 *           combines with any theme. No attribute = blue.
 *
 *  Styles:  set data-style on <html> to change how components
 *           look — corner radius, type metrics, motion — without
 *           changing how they behave. Composes with any theme and
 *           any accent. No attribute = default.
 *
 *  Recipes: set data-recipe on <html> to change how buttons are
 *           built — flat, raised, tinted. Contrast-checked for
 *           every theme and accent. No attribute = flat.
 *
 *  Layers:  every rule is inside @layer webzicon.*, so your own
 *           unlayered CSS always wins. Customize a component by
 *           adding your own class (btn btn-primary btn-order) in
 *           your stylesheet; no !important needed.
 *  ============================================================ */
`;

/* ----------  Cascade layers  ---------- */
/* Every library rule sits in a named layer so that an application's own,
   unlayered rules always win, whatever their specificity. The order statement comes first and names every layer, including
   webzicon.icons, which the optional icon and brand stylesheets fill, so the
   order holds whichever file loads first.
 *
 *  The source is split by its existing section headings: the base reset into
 *  webzicon.base, the generic .hidden and .sr-only helpers into
 *  webzicon.utilities (last, so .hidden beats every component rule without
 *  !important and an app can still override it), the rest into
 *  webzicon.components. @property is not allowed inside a layer block, so it
 *  is hoisted to the top level. */

/* build/icons.mjs repeats this statement; keep the two identical. */
const LAYER_ORDER = '@layer webzicon.tokens, webzicon.base, webzicon.components, webzicon.icons, webzicon.utilities;';

function sectionBetween(css, startHeading, endHeading) {
  const start = css.indexOf(startHeading);
  const end = css.indexOf(endHeading, start);
  if (start === -1 || end === -1) {
    console.error(`webzicon-ui.css: src/components.css must keep the "${startHeading}" and "${endHeading}" `
      + 'section headings; the build uses them to place the cascade layers.');
    process.exit(1);
  }
  return { before: css.slice(0, start), section: css.slice(start, end), after: css.slice(end) };
}

const layer = (name, css) => `@layer webzicon.${name} {\n${css.trim()}\n}\n`;

const PROPERTY_RULE = /@property\s+--[\w-]+\s*\{[^}]*\}\s*/g;
const propertyRules = [...components.matchAll(PROPERTY_RULE)].map((m) => m[0].trim()).join('\n\n');
const componentsBody = components.replace(PROPERTY_RULE, '');

const base = sectionBetween(componentsBody, '/* ==========  BASE RESET  ========== */', '/* ==========  BUTTONS  ========== */');
const utils = sectionBetween(base.after, '/* ==========  UTILITIES  ========== */', '/* ==========  ACCESSIBILITY  ========== */');

const assembled = [
  header,
  `\n${LAYER_ORDER}\n`,
  propertyRules ? `\n${propertyRules}\n` : '',
  '\n/* ==========  DESIGN TOKENS, ACCENTS, STYLES, RECIPES  ========== */\n',
  layer('tokens', [
    '/* ==========  DESIGN TOKENS — LIGHT (default)  ========== */\n',
    light,
    '\n/* ==========  DESIGN TOKENS — DARK  ========== */\n',
    dark,
    '\n/* ==========  DESIGN TOKENS — HIGH CONTRAST  ========== */\n',
    hc,
    '\n/* ==========  DESIGN TOKENS — PRINT (a dark page prints light)  ========== */\n',
    printTokens,
    '\n/* ==========  ACCENTS — generated from tokens/accents.json  ========== */\n',
    accents,
    '\n/* ==========  STYLES — generated from tokens/styles.json  ========== */\n',
    styles,
    '\n/* ==========  RECIPES — generated from tokens/recipes.json  ========== */\n',
    recipes,
  ].join('')),
  '\n',
  layer('base', base.section),
  '\n',
  layer('components', base.before + utils.before + utils.after),
  '\n',
  layer('utilities', utils.section),
].join('');

/* ----------  Every var() must resolve  ---------- */
/* An undefined custom property does not warn — it makes the whole
   declaration invalid at computed-value time and the browser drops it
   silently. That is how `transition: transform var(--transition-slow)`
   turned the flip card into an instant swap, and how `stroke: var(--chart-1)`
   painted nothing at all. A var() WITH a fallback is a different thing: it
   is a knob the consumer is meant to set, so those are left alone. */

const defined = new Set([...assembled.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
const unresolved = new Map();
for (const m of assembled.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)) {
  if (defined.has(m[1])) continue;
  const line = assembled.slice(0, m.index).split('\n').length;
  if (!unresolved.has(m[1])) unresolved.set(m[1], line);
}
if (unresolved.size) {
  console.error('webzicon-ui.css: custom properties used with no definition and no fallback:');
  for (const [name, line] of unresolved) console.error(`  - ${name} (first used on line ${line})`);
  console.error('  Either define it, or give the var() a fallback if a consumer is meant to set it.');
  process.exit(1);
}

const systemDark = addSystemDark(assembled, 'webzicon-ui.css');
writeFileSync(path.join(root, 'webzicon-ui.css'), prefixCss(systemDark.css, 'webzicon-ui.css'));
console.log(`webzicon-ui.css assembled (v${version}, ${assembled.split('\n').length} lines; ${defined.size} custom properties, all var() references resolve; ${systemDark.twins} dark rules also follow the system).`);
