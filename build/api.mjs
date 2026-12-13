/*  Webzicon UI — JavaScript API extraction
 *  ---------------------------------------------------------------
 *  Reads webzicon-ui.js and works out, for every public namespace, what a
 *  consumer can actually call: the imperative methods, the data attributes
 *  the component reads, the custom events it fires and what those events
 *  carry, and any per-instance API it hangs on the element.
 *
 *  This is derived rather than declared on purpose. A hand-written API
 *  table drifts the moment someone adds an attribute; this one cannot,
 *  because the source is the only place any of it is written down. The
 *  docs build (build/docs.mjs) renders the result into a reference block on
 *  every page that uses the behavior layer, and fails when a public
 *  namespace or event reaches no page at all.
 */

/* ----------  small parsing helpers  ---------- */

/* Everything here is brace matching rather than a real parser. The library
   is one file we control and its shape is consistent, so the trade is
   worth it — but each helper returns null rather than guessing when the
   source does not look the way it expects, and the callers treat that as a
   build failure rather than an empty table. */

function matchBlock(src, openIndex) {
  if (src[openIndex] !== '{') return null;
  let depth = 0;
  let inStr = null;
  for (let i = openIndex; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i === -1) break; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return { body: src.slice(openIndex + 1, i), end: i };
    }
  }
  return null;
}

function functionBody(src, name) {
  const m = src.match(new RegExp('function\\s+' + name + '\\s*\\(([^)]*)\\)\\s*\\{'));
  if (!m) return null;
  const block = matchBlock(src, m.index + m[0].length - 1);
  if (!block) return null;
  return { params: m[1].split(',').map((p) => p.trim()).filter(Boolean), body: block.body };
}

/* the exported object is the one assigned to window.WebziconUI */
function publicObject(src) {
  const at = src.lastIndexOf('window.WebziconUI = {');
  if (at === -1) return null;
  return matchBlock(src, src.indexOf('{', at));
}

/* top-level `name: { ... }` entries of the exported object. Matches inside
   an entry we have already consumed are skipped, so a nested object never
   reads as a namespace of its own. */
function namespaceEntries(objBody) {
  const out = [];
  let consumedTo = -1;
  for (const m of objBody.matchAll(/(?:^|\n)\s{4}([a-zA-Z][\w]*):\s*\{/g)) {
    if (m.index < consumedTo) continue;
    const block = matchBlock(objBody, m.index + m[0].length - 1);
    if (!block) continue;
    out.push({ name: m[1], body: block.body });
    consumedTo = block.end;
  }
  return out;
}

/* Top-level `key: value` pairs of an object literal, with the value text.
   Depth-aware on purpose: `menu: { open: menuOpen, close: menuClose }` puts
   three keys on one line, and an inline `function () { … }` value can hold
   an object literal whose keys are none of our business. */
function topLevelKeys(body) {
  const marks = [];
  let depth = 0;
  let inStr = null;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '/' && body[i + 1] === '/') { i = body.indexOf('\n', i); if (i === -1) break; continue; }
    if (c === '/' && body[i + 1] === '*') { i = body.indexOf('*/', i) + 1; continue; }
    if (c === '{' || c === '(' || c === '[') { depth++; continue; }
    if (c === '}' || c === ')' || c === ']') { depth--; continue; }
    if (depth !== 0) continue;
    if (i && !/[\s,]/.test(body[i - 1])) continue;
    const m = body.slice(i, i + 64).match(/^([a-zA-Z][\w]*)\s*:/);
    if (m) marks.push({ name: m[1], valueAt: i + m[0].length, at: i });
  }
  return marks.map((mark, n) => ({
    name: mark.name,
    value: body.slice(mark.valueAt, n + 1 < marks.length ? marks[n + 1].at : body.length).trim().replace(/,$/, '').trim(),
  }));
}

/* `init: initThing` or `open: function () { … }` inside one namespace */
function methodEntries(nsBody) {
  return topLevelKeys(nsBody).map((entry) => {
    const inline = entry.value.match(/^function\s*\(([^)]*)\)/);
    const ref = entry.value.match(/^([A-Za-z_$][\w$]*)$/);
    return {
      name: entry.name,
      target: ref ? ref[1] : null,
      inlineParams: inline ? inline[1] : null,
    };
  });
}

/* ----------  what a function body tells us  ---------- */

/* Attributes split two ways, because they mean opposite things to a
   consumer: the ones the component reads are its options, and the ones it
   only ever writes are state you can style or test against. data-wz-* is
   neither — those are the library's own "already initialized" guards —
   except the two public ones that took the prefix to avoid Bootstrap's names. */
const PUBLIC_WZ = new Set(['data-wz-dismiss', 'data-wz-toggle', 'data-wz-clear-chips']);
function attributesIn(body) {
  const reads = new Set();
  const writes = new Set();
  for (const m of body.matchAll(/(get|has|set|remove)Attribute\(\s*'(data-[\w-]+)'/g)) {
    (m[1] === 'get' || m[1] === 'has' ? reads : writes).add(m[2]);
  }
  for (const m of body.matchAll(/(?:closest|querySelector|querySelectorAll|matches)\(\s*'[^']*?\[(data-[\w-]+)/g)) reads.add(m[1]);
  /* a selector list names every attribute in it: '[data-copy], [data-copy-target]' */
  for (const m of body.matchAll(/(?:closest|querySelector|querySelectorAll|matches)\(\s*'([^']*)'/g)) {
    for (const a of m[1].matchAll(/\[(data-[\w-]+)/g)) reads.add(a[1]);
  }
  /* the local attr('data-x') helper some components define */
  for (const m of body.matchAll(/\battr\(\s*'(data-[\w-]+)'/g)) reads.add(m[1]);
  const internal = (a) => a.startsWith('data-wz-') && !PUBLIC_WZ.has(a);
  return {
    reads: [...reads].filter((a) => !internal(a)).sort(),
    writes: [...writes].filter((a) => !internal(a) && !reads.has(a)).sort(),
  };
}

/* A component's options are often read in a private helper rather than in
   its init function: initAutocomplete calls comboOptions, which reads
   data-description. So the attributes of a function include those of the
   private helpers it calls, two levels deep. A helper that is another
   component's entry point (a method target or an init hook) is not
   followed, or every component that opens a toast would inherit its options. */
let helperCtx = null;
/* only the IIFE's own top-level functions, two spaces in: nested helpers
   share names such as select and open across components */
function topLevelFunction(src, name) {
  const m = src.match(new RegExp('\\n  function ' + name + '\\s*\\(([^)]*)\\)\\s*\\{'));
  if (!m) return null;
  const open = m.index + m[0].length - 1;
  const block = matchBlock(src, open);
  /* matchBlock reads a quote inside a regular expression literal as the start
     of a string (cssEsc's /["\\]/ does it), so a body never runs past the
     next top-level function */
  const next = src.indexOf('\n  function ', open);
  if (!block) return null;
  return { body: next !== -1 && block.end > next ? src.slice(open + 1, next) : block.body };
}
function deepAttributesIn(body, depth = 2, seen = new Set()) {
  const a = attributesIn(body);
  const reads = new Set(a.reads);
  const writes = new Set(a.writes);
  if (helperCtx && depth > 0) {
    for (const m of body.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
      const name = m[1];
      if (seen.has(name) || !helperCtx.defined.has(name) || helperCtx.entries.has(name)) continue;
      seen.add(name);
      const fn = topLevelFunction(helperCtx.src, name);
      if (!fn) continue;
      const inner = deepAttributesIn(fn.body, depth - 1, seen);
      inner.reads.forEach((x) => reads.add(x));
      inner.writes.forEach((x) => writes.add(x));
    }
  }
  return { reads: [...reads].sort(), writes: [...writes].filter((x) => !reads.has(x)).sort() };
}

/* the events a block fires, following the helpers it calls the way
   deepAttributesIn does: a delegated click handler that hands the work to
   dismissChip still fires what dismissChip fires */
function deepEventsIn(body, depth = 2, seen = new Set()) {
  const out = [...eventsIn(body)];
  if (helperCtx && depth > 0) {
    for (const m of body.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
      const name = m[1];
      if (seen.has(name) || !helperCtx.defined.has(name) || helperCtx.entries.has(name)) continue;
      seen.add(name);
      const fn = topLevelFunction(helperCtx.src, name);
      if (!fn) continue;
      for (const e of deepEventsIn(fn.body, depth - 1, seen)) if (!out.some((x) => x.name === e.name)) out.push(e);
    }
  }
  return out;
}

/* only the first level of a detail object is the contract; a nested literal
   in a value would otherwise leak its own keys */
function literalKeys(text) {
  const keys = [];
  let depth = 0;
  for (const k of text.matchAll(/([{}])|(?:^|,)\s*([a-zA-Z][\w]*)\s*:/g)) {
    if (k[1] === '{') depth++;
    else if (k[1] === '}') depth--;
    else if (k[2] && depth === 0) keys.push(k[2]);
  }
  return keys;
}

/* Each event's detail keys, plus the ones only set on some dispatches
   (`detail.virtual = true` inside an if), which are optional. The detail is
   either a literal in the CustomEvent call or a variable built just before
   it: `var detail = { ... }; ... detail: detail`. */
function eventsIn(body) {
  const events = [];
  for (const m of body.matchAll(/new CustomEvent\(\s*'(webzicon:[\w-]+)'/g)) {
    if (events.some((e) => e.name === m[1])) continue;
    const detailAt = body.indexOf('detail:', m.index);
    let detail = [];
    const optional = [];
    if (detailAt !== -1 && detailAt - m.index < 400) {
      const after = body.slice(detailAt + 'detail:'.length).match(/^\s*(\{|[A-Za-z_$][\w$]*)/);
      if (after && after[1] === '{') {
        const block = matchBlock(body, body.indexOf('{', detailAt));
        if (block) detail = literalKeys(block.body);
      } else if (after) {
        const name = after[1];
        const declAt = body.lastIndexOf('var ' + name + ' = {', m.index);
        if (declAt !== -1 && m.index - declAt < 2000) {
          const block = matchBlock(body, body.indexOf('{', declAt));
          if (block) {
            detail = literalKeys(block.body);
            const between = body.slice(block.end, m.index);
            for (const a of between.matchAll(new RegExp('\\b' + name + '\\.([a-zA-Z]\\w*)\\s*=[^=]', 'g'))) {
              if (!detail.includes(a[1]) && !optional.includes(a[1])) optional.push(a[1]);
            }
          }
        }
      }
    }
    events.push({ name: m[1], detail: [...new Set(detail)], optional });
  }
  return events;
}

function instanceApiIn(body, src) {
  const out = [];
  for (const m of body.matchAll(/\b(\w+)\.(wz[A-Z]\w*)\s*=\s*\{/g)) {
    const block = matchBlock(body, m.index + m[0].length - 1);
    if (!block) continue;
    const seen = new Set();
    const methods = [];
    for (const k of topLevelKeys(block.body)) {
      if (seen.has(k.name)) continue;
      seen.add(k.name);
      const inline = k.value.match(/^function\s*\(([^)]*)\)/);
      const ref = !inline && k.value.match(/^([A-Za-z_$][\w$]*)$/);
      const named = ref && src ? functionBody(src, ref[1]) : null;
      const params = inline
        ? inline[1].split(',').map((x) => x.trim()).filter(Boolean)
        : (named ? named.params : null);
      methods.push({ name: k.name, params, value: !inline && !named });
    }
    out.push({ property: m[2], methods });
  }
  return out;
}

/* ----------  the auto-init registry: hook selector -> init function  ---------- */

export function initHooks(src) {
  const start = src.indexOf('function init(root)');
  const end = src.indexOf("if (document.readyState === 'loading')", start);
  if (start === -1 || end === -1) throw new Error('api: could not locate init() in webzicon-ui.js');
  const region = src.slice(start, end);
  const hooks = [];
  for (const m of region.matchAll(/querySelectorAll\('([^']+)'\)([\s\S]{0,160}?);\n/g)) {
    const fns = [...m[2].matchAll(/\b(init[A-Z]\w*|[a-z]\w*Init|[a-z]\w*Create)\b/g)].map((f) => f[1]);
    for (const sel of m[1].split(',').map((s) => s.trim())) {
      hooks.push({
        sel,
        attrs: [...sel.matchAll(/\[(data-[\w-]+)/g)].map((a) => a[1]),
        classes: [...sel.matchAll(/\.([\w-]+)/g)].map((c) => c[1]),
        fn: fns[0] || null,
      });
    }
  }
  return hooks;
}

/* initMenu -> menu, megaMenuInit -> megamenu, initRowNav -> rownav */
function fnKey(name) {
  return name.replace(/^init/, '').replace(/(Init|Create)$/, '').toLowerCase();
}

/* ----------  the whole picture  ---------- */

export function extractApi(src) {
  const obj = publicObject(src);
  if (!obj) throw new Error('api: could not locate the exported object in webzicon-ui.js');

  const hooks = initHooks(src);
  const namespaces = new Map();
  helperCtx = {
    src,
    defined: new Set([...src.matchAll(/\n {2}function\s+([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1])),
    entries: new Set([
      ...hooks.map((h) => h.fn).filter(Boolean),
      ...namespaceEntries(obj.body).flatMap((ns) => methodEntries(ns.body).map((m) => m.target).filter(Boolean)),
      /* the public functions themselves (init, destroy, observe, ...) reach every component */
      ...[...obj.body.matchAll(/(?:^|\n)\s{4}[a-zA-Z][\w]*:\s*([A-Za-z_$][\w$]*),/g)].map((m) => m[1]),
      'hookSelector',
    ]),
  };

  for (const ns of namespaceEntries(obj.body)) {
    const methods = [];
    const reads = new Set();
    const writes = new Set();
    const events = [];
    const instances = [];
    for (const method of methodEntries(ns.body)) {
      let params = method.inlineParams === null ? [] : method.inlineParams.split(',').map((p) => p.trim()).filter(Boolean);
      if (method.target) {
        const fn = functionBody(src, method.target);
        if (fn) {
          params = fn.params;
          const a = deepAttributesIn(fn.body);
          a.reads.forEach((x) => reads.add(x));
          a.writes.forEach((x) => writes.add(x));
          for (const e of eventsIn(fn.body)) if (!events.some((x) => x.name === e.name)) events.push(e);
          instances.push(...instanceApiIn(fn.body, src));
        }
      }
      methods.push({ name: method.name, params, target: method.target });
    }
    /* the auto-init hook is part of the public surface too: it is how most
       people reach the component, and it names the attributes. A namespace
       owns a hook when it names the init function, or when that function's
       name reduces to the namespace name — initMenu belongs to menu even
       though the namespace itself only exposes open and close. */
    const targets = methodEntries(ns.body).map((m) => m.target).filter(Boolean);
    const ownHooks = hooks.filter((h) => h.fn && (
      ns.body.includes(h.fn)
      || fnKey(h.fn) === ns.name.toLowerCase()
      /* last resort: the hook's own init calls one of this namespace's
         methods, which is how initTablist ends up belonging to tabs */
      || targets.some((t) => {
        const fn = functionBody(src, h.fn);
        return fn && new RegExp('\\b' + t + '\\s*\\(').test(fn.body);
      })));
    ownHooks.forEach((h) => {
      h.attrs.forEach((a) => reads.add(a));
      const fn = functionBody(src, h.fn);
      if (!fn) return;
      const a = deepAttributesIn(fn.body);
      a.reads.forEach((x) => reads.add(x));
      a.writes.forEach((x) => writes.add(x));
      for (const e of eventsIn(fn.body)) if (!events.some((x) => x.name === e.name)) events.push(e);
      instances.push(...instanceApiIn(fn.body, src));
    });

    namespaces.set(ns.name, {
      name: ns.name,
      methods,
      attrs: [...reads].sort(),
      state: [...writes].filter((a) => !reads.has(a)).sort(),
      events,
      instances: instances.filter((v, i, all) => all.findIndex((x) => x.property === v.property) === i),
      hooks: ownHooks.map((h) => h.sel),
    });
  }

  /* a couple of entries are a bare function rather than an object, so the
     namespace itself is what you call (WebziconUI.confirm(...)) */
  for (const m of obj.body.matchAll(/(?:^|\n)\s{4}([a-zA-Z][\w]*):\s*([A-Za-z_$][\w$]*),/g)) {
    if (namespaces.has(m[1]) || m[1] === 'init') continue;
    const fn = functionBody(src, m[2]);
    const a = fn ? deepAttributesIn(fn.body) : { reads: [], writes: [] };
    namespaces.set(m[1], {
      name: m[1],
      callable: true,
      methods: [{ name: '', params: fn ? fn.params : [], target: m[2] }],
      attrs: a.reads,
      state: a.writes,
      events: fn ? eventsIn(fn.body) : [],
      instances: [],
      hooks: [],
    });
  }

  /* A few hooks have no namespace at all — they are attribute-only
     components like [data-row-nav]. They are just as public as the rest,
     so they get an entry of their own rather than going undocumented. */
  const claimed = new Set([...namespaces.values()].flatMap((n) => n.hooks));
  for (const h of hooks) {
    if (claimed.has(h.sel) || !h.fn) continue;
    const fn = functionBody(src, h.fn);
    const a = fn ? deepAttributesIn(fn.body) : { reads: [], writes: [] };
    const key = h.attrs[0] || ('.' + h.classes[0]);
    if (namespaces.has(key)) continue;
    namespaces.set(key, {
      name: key,
      attributeOnly: true,
      methods: [],
      attrs: [...new Set([...h.attrs, ...a.reads])].sort(),
      state: a.writes,
      events: fn ? eventsIn(fn.body) : [],
      instances: fn ? instanceApiIn(fn.body, src) : [],
      hooks: [h.sel],
    });
  }

  /* Delegated behavior: listeners on the document, registered once when the
     script loads, which act on any element that carries an attribute --
     data-modal-open on any button, data-copy anywhere, data-tooltip on
     whatever is hovered. They belong to no init function, so the scan above
     never saw them. Each one is credited to the namespaces it calls into (or
     whose name its helpers start with, as tooltipShow does), or to the
     namespace that already owns one of its attributes. One that reaches no
     namespace becomes an attribute-only entry of its own. */
  /* services other components call (a copy button shows a toast) never own
     the attributes of the code that calls them */
  const SERVICES = new Set(['toast', 'confirm', 'loading', 'leave']);
  const owners = (body) => {
    const found = new Set();
    const called = new Set([...body.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]).filter((n) => helperCtx.defined.has(n)));
    for (const ns of namespaces.values()) {
      if (ns.attributeOnly || SERVICES.has(ns.name)) continue;
      const targets = ns.methods.map((m) => m.target).filter(Boolean);
      if ([...called].some((f) => targets.includes(f) || f.toLowerCase().startsWith(ns.name.toLowerCase()))) found.add(ns.name);
    }
    return found;
  };
  for (const m of src.matchAll(/\n {2}(?:document|window)\.addEventListener\(\s*'\w+',\s*function\s*\([^)]*\)\s*\{/g)) {
    const block = matchBlock(src, m.index + m[0].length - 1);
    if (!block) continue;
    const a = deepAttributesIn(block.body);
    if (!a.reads.length) continue;
    let who = owners(block.body);
    /* matched on the attributes the handler itself reads: one its helpers
       read in passing (a chip's data-value) does not make it a dropdown's */
    if (!who.size) {
      const own = attributesIn(block.body).reads;
      for (const ns of namespaces.values()) if (own.some((x) => ns.attrs.includes(x))) who.add(ns.name);
    }
    if (!who.size) {
      /* named after the current attribute, not a deprecated alias beside it */
      const key = a.reads.find((x) => PUBLIC_WZ.has(x)) || a.reads[0];
      if (!namespaces.has(key)) {
        namespaces.set(key, { name: key, attributeOnly: true, delegated: true, methods: [], attrs: [], state: [], events: [], instances: [], hooks: [] });
      }
      who = new Set([key]);
    }
    for (const name of who) {
      const ns = namespaces.get(name);
      ns.attrs = [...new Set([...ns.attrs, ...a.reads])].sort();
      ns.state = [...new Set([...(ns.state || []), ...a.writes])].filter((x) => !ns.attrs.includes(x)).sort();
      for (const e of deepEventsIn(block.body)) if (!ns.events.some((x) => x.name === e.name)) ns.events.push(e);
    }
  }

  /* Two namespaces that share a function list each other's events: modal and
     drawer both close through modalClose, which fires webzicon:modal-* or
     webzicon:drawer-* by the backdrop it closes. An event named after another
     namespace that lists it too belongs to that one alone. */
  for (const ns of namespaces.values()) {
    ns.events = ns.events.filter((e) => {
      const owner = (e.name.match(/^webzicon:([a-z]+)-/) || [])[1];
      if (!owner || owner === ns.name.toLowerCase()) return true;
      const other = namespaces.get(owner);
      return !(other && other.events.some((x) => x.name === e.name));
    });
  }

  /* every event the library fires, whether or not it belongs to a namespace */
  const events = new Map();
  for (const e of eventsIn(src)) events.set(e.name, e);
  for (const ns of namespaces.values()) {
    for (const e of ns.events) if (e.detail.length) events.set(e.name, e);
  }

  return { namespaces, hooks, events };
}

/* which namespaces a page is entitled to document, given what classify()
   found it using (WebziconUI.* names and data-* hooks) */
export function namespacesFor(used, api) {
  const names = new Set();
  for (const u of used) {
    if (u.startsWith('WebziconUI.')) {
      const n = u.slice('WebziconUI.'.length);
      if (api.namespaces.has(n)) names.add(n);
    } else if (u.startsWith('data-')) {
      /* Many namespaces read an attribute they do not own: the tree checks
         data-tooltip before setting its own overflow tooltip. The attribute
         belongs to the namespace whose init hook names it, else to the one it
         is named after (data-tooltip-overflow is the tooltip's), and only
         failing both to every namespace that reads it. */
      const all = [...api.namespaces];
      const kebab = (n) => 'data-' + n.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
      let owners = all.filter(([, ns]) => ns.hooks.some((sel) => new RegExp('\\[' + u + '(?=[\\]=])').test(sel)));
      if (!owners.length) owners = all.filter(([name, ns]) => ns.attrs.includes(u) && (u === kebab(name) || u.startsWith(kebab(name) + '-')));
      if (!owners.length) owners = all.filter(([, ns]) => ns.attrs.includes(u));
      for (const [name] of owners) names.add(name);
    } else if (u.startsWith('.')) {
      /* a class-selector hook, like .tab-nav */
      for (const [name, ns] of api.namespaces) {
        if (ns.hooks.some((sel) => sel.split(',').some((part) => part.trim().split(/[\s>]/).pop() === u))) names.add(name);
      }
    }
  }
  return [...names].sort();
}
