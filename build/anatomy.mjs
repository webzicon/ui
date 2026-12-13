/*  Webzicon UI — component anatomy
 *  ---------------------------------------------------------------
 *  Reads a live example's markup and reduces it to the parts that carry
 *  meaning: the elements with a library class or a data attribute the
 *  behavior layer reads, in the nesting order the component requires.
 *
 *  Our whole API is class names and nesting order, so the anatomy is not a
 *  diagram bolted onto the documentation — it is the API written down. It
 *  comes from the same markup rendered in the demo above it, so it cannot
 *  describe a structure the component does not actually have.
 */

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr']);

/* Elements whose insides are painting, not structure. */
const OPAQUE = new Set(['svg', 'script', 'style', 'template']);

/* ----------  a small tolerant parser  ---------- */
/* The input is our own generated demo markup, so it is well formed and
   this can stay small. It returns null on anything it does not recognize
   rather than guessing, and the caller treats that as "no anatomy". */

export function parseMarkup(html) {
  const root = { tag: '#root', attrs: {}, children: [] };
  const stack = [root];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) break;
    if (html.startsWith('<!--', lt)) {
      /* an unterminated comment ends the input rather than looping forever */
      const end = html.indexOf('-->', lt);
      if (end === -1) break;
      i = end + 3;
      continue;
    }
    const gt = html.indexOf('>', lt);
    if (gt === -1) break;
    const raw = html.slice(lt + 1, gt);
    i = gt + 1;
    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim().toLowerCase();
      for (let d = stack.length - 1; d > 0; d--) {
        if (stack[d].tag === name) { stack.length = d; break; }
      }
      continue;
    }
    const tagMatch = raw.match(/^([a-zA-Z][\w-]*)/);
    if (!tagMatch) continue;
    const tag = tagMatch[1].toLowerCase();
    const attrs = {};
    for (const m of raw.slice(tag.length).matchAll(/([:@a-zA-Z_][\w:-]*)(?:\s*=\s*"([^"]*)")?/g)) {
      if (m[1]) attrs[m[1].toLowerCase()] = m[2] === undefined ? '' : m[2];
    }
    const node = { tag, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (OPAQUE.has(tag)) {
      /* skip to the matching close so icon paths never reach the anatomy */
      const close = html.indexOf('</' + tag, i);
      if (close !== -1) i = html.indexOf('>', close) + 1;
      continue;
    }
    if (!VOID.has(tag) && !raw.trimEnd().endsWith('/')) stack.push(node);
  }
  return root;
}

/* ----------  reduce it to the parts that matter  ---------- */

/* Spacing and layout helpers are how a page is arranged around a component,
   not what the component is made of. Listing them as parts would tell a
   reader that .stack is somehow required, which it is not. */
const LAYOUT = new Set(['stack', 'stack-sm', 'stack-lg', 'cluster', 'cluster-sm',
  'split', 'container', 'container-sm', 'container-lg', 'auto-grid', 'demo-row',
  'demo-col', 'text-primary', 'text-secondary', 'text-center', 'text-right']);

/* State classes describe the moment the demo was captured, so they follow
   the structural class rather than standing in for it. */
const STATE = new Set(['open', 'hidden', 'visible', 'active', 'disabled', 'selected', 'checked']);

function partsOf(node, known) {
  const all = (node.attrs.class || '').split(/\s+/).filter((c) => known.classes.has(c) && !LAYOUT.has(c));
  /* whichever class names the part comes first, so it is the one used as
     the label and the highlight selector */
  const classes = [...all].sort((a, b) => (STATE.has(a) ? 1 : 0) - (STATE.has(b) ? 1 : 0));
  const attrs = Object.keys(node.attrs).filter((a) => a.startsWith('data-') && known.attrs.has(a));
  return { classes, attrs };
}

/* Native elements the library builds on. This library's whole approach is
   that a real radio, a real summary, a real input does the work, so those
   elements are part of the anatomy even when they carry no class of ours —
   but only inside a part we already recognize, or every button on a demo
   page would look like component structure. */
const STRUCTURAL = new Set(['input', 'select', 'textarea', 'button', 'summary',
  'details', 'dialog', 'legend', 'output', 'label', 'table', 'thead', 'tbody',
  'th', 'td', 'tr', 'caption', 'fieldset']);

/* An element earns a place when the library knows its class or reads one of
   its attributes. Everything else — layout wrappers, demo styling — is
   scaffolding around the component, not part of it, so its significant
   children are lifted into its parent instead. */
function reduce(node, known, inside) {
  const kept = [];
  for (const child of node.children) {
    const { classes, attrs } = partsOf(child, known);
    const own = classes.length > 0 || attrs.length > 0;
    const structural = inside && STRUCTURAL.has(child.tag);
    const inner = reduce(child, known, inside || own);
    if (own || structural) {
      kept.push({ tag: child.tag, classes, attrs, children: inner, note: nativeNote(child, own) });
    } else {
      kept.push(...inner);
    }
  }
  return collapse(kept);
}

/* what distinguishes an otherwise plain native element */
function nativeNote(node, hasOwnClass) {
  if (hasOwnClass) return '';
  if (node.tag === 'input') return node.attrs.type ? `type="${node.attrs.type}"` : 'type="text"';
  return '';
}

/* Three identical rows teach nothing the first one did not. */
function collapse(parts) {
  const out = [];
  for (const part of parts) {
    const sig = part.tag + '|' + part.classes.join('.') + '|' + part.attrs.join(',') + '|' + (part.note || '');
    const prev = out[out.length - 1];
    if (prev && prev._sig === sig) { prev.repeat = (prev.repeat || 1) + 1; continue; }
    part._sig = sig;
    out.push(part);
  }
  return out;
}

export function anatomyOf(markup, known) {
  const tree = parseMarkup(markup);
  if (!tree) return [];
  const parts = reduce(tree, known, false);
  /* A demo usually ends with a line of docs scaffolding — a read-out, a
     caption. Those come through as childless parts beside the component
     itself, so once something with structure is present, drop them. */
  return parts.some((p) => p.children.length) ? parts.filter((p) => p.children.length) : parts;
}

/* every class the stylesheet defines — the vocabulary a consumer can use */
export function libraryClasses(css) {
  const classes = new Set();
  for (const m of css.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) classes.add(m[1]);
  return classes;
}

export function countParts(parts) {
  return parts.reduce((n, p) => n + 1 + countParts(p.children), 0);
}
