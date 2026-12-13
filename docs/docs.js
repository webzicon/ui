/*  ============================================================
 *  Webzicon UI — Documentation Site JavaScript
 *  ============================================================
 *  Scroll spy, code toggling, copy-to-clipboard, sidebar,
 *  header controls, and interactive demo behaviors.
 *  ============================================================ */

(function () {
  'use strict';

  /* ----------  Theme  ---------- */
  /* The header carries the library's System / Light / Dark switch
     (data-theme-switch), which ../theme.js and ../webzicon-ui.js run; this
     file no longer has a theme toggle of its own. */


  /* ----------  Accent picker  ---------- */
  /* Accents are stored and applied by ../theme.js; this only keeps the
     header menu's checked state in step, so the open menu says which accent
     is active rather than leaving it to the swatch color alone. */

  function syncAccentMenu() {
    const active = window.WebziconTheme.currentAccent();
    for (const item of document.querySelectorAll('[data-doc-accent]')) {
      /* The header menu items are radios and the in-page swatches are toggle
         buttons, so each gets the state attribute it declares rather than
         both — an aria-pressed that never changes is a control that lies. */
      const attr = item.hasAttribute('aria-pressed') ? 'aria-pressed' : 'aria-checked';
      item.setAttribute(attr, String(item.dataset.docAccent === active));
    }
  }

  function setDocsAccent(accent) {
    window.WebziconTheme.setAccent(accent);
    syncAccentMenu();
  }


  /* ----------  Recipe picker  ---------- */

  function syncRecipeMenu() {
    const active = window.WebziconTheme.currentRecipe();
    for (const item of document.querySelectorAll('[data-doc-recipe]')) {
      item.setAttribute('aria-checked', String(item.dataset.docRecipe === active));
    }
  }

  function setDocsRecipe(recipe) {
    window.WebziconTheme.setRecipe(recipe);
    syncRecipeMenu();
  }


  /* ----------  Style picker  ---------- */
  /* The styles page drives the real API rather than a mock, so the page you
     are reading is itself in the style you picked. */

  /* The picker is a radio segmented control: each label carries
     data-doc-style, and the radio inside it is checked for the active one. */
  function syncStyleButtons() {
    const active = window.WebziconTheme.currentStyle();
    for (const option of document.querySelectorAll('[data-doc-style]')) {
      const radio = option.querySelector('input[type="radio"]');
      if (radio) radio.checked = option.dataset.docStyle === active;
      else option.setAttribute('aria-pressed', String(option.dataset.docStyle === active));
    }
  }

  function setDocsStyle(style) {
    window.WebziconTheme.setStyle(style);
    syncStyleButtons();
  }


  /* ----------  Theme generator  ---------- */
  /* Derives a custom accent from one brand color. The point of doing the
     color maths here rather than shipping a palette picker is that every
     value can be *measured* before it is offered: each role is solved by
     moving lightness until the pair it will actually be used in reaches its
     contrast target, so the generated block conforms by construction rather
     than by hope. Where the brand color itself cannot reach a target, the
     page says so instead of quietly emitting something that fails. */

  const GEN_SURFACE = { light: '#ffffff', dark: '#1f2937', 'high-contrast': '#ffffff' };
  const GEN_MODES = ['light', 'dark', 'high-contrast'];

  function genHexToRgb(hex) {
    const h = hex.replace('#', '');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }

  function genRgbToHex(rgb) {
    return '#' + rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
  }

  function genLuminance(rgb) {
    const c = rgb.map((v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  function genContrast(a, b) {
    const la = genLuminance(genHexToRgb(a));
    const lb = genLuminance(genHexToRgb(b));
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  /* Composite a translucent color over an opaque one, so the contrast of a
     soft tint is measured against what the eye will actually see. */
  function genOver(hex, alpha, bgHex) {
    const f = genHexToRgb(hex);
    const b = genHexToRgb(bgHex);
    return genRgbToHex(f.map((v, i) => v * alpha + b[i] * (1 - alpha)));
  }

  function genRgbToHsl(rgb) {
    const [r, g, b] = rgb.map((v) => v / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
    return [h, s, l];
  }

  function genHslToRgb(hsl) {
    const [h, s, l] = hsl;
    if (s === 0) return [l * 255, l * 255, l * 255];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const channel = (t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [channel(h + 1 / 3), channel(h), channel(h - 1 / 3)].map((v) => v * 255);
  }

  function genWithLightness(hex, l) {
    const hsl = genRgbToHsl(genHexToRgb(hex));
    return genRgbToHex(genHslToRgb([hsl[0], hsl[1], Math.min(1, Math.max(0, l))]));
  }

  function genLightness(hex) {
    return genRgbToHsl(genHexToRgb(hex))[2];
  }

  /* Move lightness in one direction, in small steps, and stop at the first
     value that clears the target — so the result stays as close to the brand
     color as the requirement allows. Returns null when nothing passes. */
  function genSolve(hex, target, against, direction) {
    const step = direction === 'darken' ? -0.005 : 0.005;
    for (let l = genLightness(hex); l >= 0 && l <= 1; l += step) {
      const candidate = genWithLightness(hex, l);
      if (genContrast(candidate, against) >= target) return candidate;
    }
    return null;
  }

  function genDerive(brand, mode) {
    const surface = GEN_SURFACE[mode];
    const target = mode === 'high-contrast' ? 7 : 4.5;
    const out = {};

    /* The primary carries white text, so it must be dark enough for it. */
    out['--color-primary'] = genSolve(brand, target, '#ffffff', 'darken');
    if (!out['--color-primary']) return null;
    const pl = genLightness(out['--color-primary']);

    if (mode === 'dark') {
      out['--color-primary-hover'] = genWithLightness(out['--color-primary'], pl + 0.08);
      out['--color-primary-ring'] = out['--color-primary-hover'];
      out['--color-primary-soft'] = genWithLightness(brand, 0.1);
      const softBg = genOver(out['--color-primary-soft'], 0.7, surface);
      out['--color-primary-soft-text'] = genSolve(brand, target, softBg, 'lighten');
      out['--color-primary-text'] = genSolve(brand, target, surface, 'lighten');
    } else {
      out['--color-primary-hover'] = genWithLightness(out['--color-primary'], pl - 0.08);
      out['--color-primary-ring'] = genWithLightness(out['--color-primary'], pl + 0.08);
      out['--color-primary-soft'] = genWithLightness(brand, mode === 'high-contrast' ? 0.9 : 0.96);
      out['--color-primary-soft-text'] = genSolve(brand, target, out['--color-primary-soft'], 'darken');
      out['--color-primary-text'] = out['--color-primary'];
    }
    out['--color-primary-contrast'] = '#ffffff';
    return out;
  }

  /* The pairs that carry a requirement, named the way the docs name them. */
  function genChecks(roles, mode) {
    if (!roles) return [];
    const surface = GEN_SURFACE[mode];
    const target = mode === 'high-contrast' ? 7 : 4.5;
    const softBg = mode === 'dark'
      ? genOver(roles['--color-primary-soft'], 0.7, surface)
      : roles['--color-primary-soft'];
    return [
      { label: 'White text on the primary color', ratio: genContrast('#ffffff', roles['--color-primary']), target },
      { label: 'Primary text on the page surface', ratio: genContrast(roles['--color-primary-text'], surface), target },
      { label: 'Soft text on the soft background', ratio: genContrast(roles['--color-primary-soft-text'], softBg), target },
    ];
  }

  function genCssBlock(brand, name) {
    const lines = [];
    const guard = ':where(:root:not([data-theme="dark"]):not([data-theme="high-contrast"]), [data-theme="light"])';
    const selector = {
      light: '[data-accent="' + name + '"]' + guard,
      dark: '[data-theme="dark"][data-accent="' + name + '"]',
      'high-contrast': '[data-theme="high-contrast"][data-accent="' + name + '"]',
    };
    for (const mode of GEN_MODES) {
      const roles = genDerive(brand, mode);
      if (!roles) continue;
      lines.push('/* ' + mode + ' */');
      lines.push(selector[mode] + ' {');
      for (const prop of Object.keys(roles)) {
        if (mode === 'dark' && prop === '--color-primary-soft') {
          lines.push('  ' + prop + ': color-mix(in srgb, ' + roles[prop] + ' 70%, transparent);');
        } else {
          lines.push('  ' + prop + ': ' + roles[prop] + ';');
        }
      }
      if (mode !== 'high-contrast') {
        lines.push('  --focus-ring: color-mix(in srgb, var(--color-primary) 25%, transparent);');
      }
      lines.push('}');
      lines.push('');
    }
    return lines.join('\n').trim();
  }

  /* A hex color as #rrggbb, or null. The field accepts #abc and abc too,
     the way people paste brand colors. */
  function genHex(text) {
    const m = String(text || '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!m) return null;
    const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
    return '#' + h.toLowerCase();
  }

  /* An accent name goes into an attribute selector, so it is held to the
     shape the built-in names have: lowercase letters, digits and hyphens,
     starting with a letter. */
  const GEN_NAME = /^[a-z][a-z0-9-]*$/;

  /* A name that matches a built-in accent is valid, but its block would
     replace that accent wherever the page uses it, so the field says so.
     It is a warning, not an error: replacing a built-in can be the point.
     The list comes from theme.js when it is loaded, so the two never drift. */
  function genBuiltInAccents() {
    const api = window.WebziconTheme;
    return api && Array.isArray(api.accents) ? api.accents
      : ['blue', 'indigo', 'violet', 'teal', 'green', 'rose'];
  }

  function initThemeGenerator(scope) {
    const root = (scope || document).querySelector('[data-theme-generator]');
    if (!root) return;
    const colorInput = root.querySelector('[data-gen-color]');
    const nameInput = root.querySelector('[data-gen-name]');
    const modeInputs = root.querySelectorAll('[data-gen-mode]');
    const preview = root.querySelector('[data-gen-preview]');
    const checksEl = root.querySelector('[data-gen-checks]');
    const output = root.querySelector('[data-gen-output]');
    const warning = root.querySelector('[data-gen-warning]');
    const driftText = root.querySelector('[data-gen-drift]');
    const colorError = root.querySelector('[data-gen-color-error]');
    const nameError = root.querySelector('[data-gen-name-error]');
    const nameWarning = root.querySelector('[data-gen-name-warning]');
    if (!colorInput || !preview || !output) return;
    /* The page opens on the Iris quick pick's color, so it opens on its name
       too; the field's own value is the start, whatever the page sets. */
    let lastName = nameInput && GEN_NAME.test(nameInput.value.trim()) ? nameInput.value.trim() : 'iris';
    let lastBrand = genHex(colorInput.value) || '#7c3aed';

    function activeMode() {
      for (const input of modeInputs) if (input.checked) return input.value;
      return 'light';
    }

    function fieldState(input, errorEl, message) {
      if (!input) return;
      if (message) {
        input.setAttribute('aria-invalid', 'true');
        if (errorEl) errorEl.textContent = message;
      } else {
        input.removeAttribute('aria-invalid');
        if (errorEl) errorEl.textContent = '';
      }
    }

    function render() {
      /* A half-typed hex or name keeps the last good result on screen and
         says what is wrong under the field, rather than emptying the page. */
      const typed = genHex(colorInput.value);
      fieldState(colorInput, colorError, typed ? '' : 'Enter a hex color such as #7c3aed.');
      if (typed) lastBrand = typed;
      const rawName = nameInput ? nameInput.value.trim() : lastName;
      const nameOk = GEN_NAME.test(rawName);
      fieldState(nameInput, nameError, nameOk ? ''
        : 'Use lowercase letters, digits and hyphens, starting with a letter.');
      if (nameOk) lastName = rawName;
      if (nameWarning) {
        nameWarning.textContent = nameOk && genBuiltInAccents().includes(rawName)
          ? rawName + ' is a built-in accent, so this block would replace it. Choose another name unless you mean to.'
          : '';
      }

      const brand = lastBrand;
      const mode = activeMode();
      const roles = genDerive(brand, mode);

      if (!roles) {
        preview.removeAttribute('style');
        checksEl.textContent = '';
        output.textContent = '';
        return;
      }

      /* A very light or very saturated color has to be darkened a long way
         before it can carry white text, and the result stops looking like
         the color that was asked for. That is worth saying out loud: the
         generated block conforms either way, so the drift is the only thing
         about it that can surprise somebody later. */
      /* Toggle the class, not the attribute: .alert sets display, and an
         author display beats the user agent's [hidden] rule outright. */
      const drift = genLightness(brand) - genLightness(roles['--color-primary']);
      const drifted = drift > 0.1;
      warning.classList.toggle('hidden', !drifted);
      if (drifted && driftText) {
        driftText.textContent = brand.toUpperCase() + ' had to be darkened to '
          + roles['--color-primary'].toUpperCase() + ' before it could carry white text at '
          + (mode === 'high-contrast' ? '7:1' : '4.5:1')
          + '. The block below conforms, but it no longer looks much like the color you chose.';
      }

      /* The preview is the real theme on a container (data-theme works on
         any element), with the derived roles set on top, the same way the
         generated block would set them. */
      preview.setAttribute('data-theme', mode);
      preview.removeAttribute('style');
      for (const prop of Object.keys(roles)) {
        const value = mode === 'dark' && prop === '--color-primary-soft'
          ? 'color-mix(in srgb, ' + roles[prop] + ' 70%, transparent)'
          : roles[prop];
        preview.style.setProperty(prop, value);
      }
      if (mode !== 'high-contrast') {
        preview.style.setProperty('--focus-ring', 'color-mix(in srgb, ' + roles['--color-primary'] + ' 25%, transparent)');
      }

      checksEl.textContent = '';
      for (const check of genChecks(roles, mode)) {
        const pass = check.ratio >= check.target;
        const row = document.createElement('div');
        row.className = 'doc-gen-check';
        const label = document.createElement('span');
        label.textContent = check.label;
        const badge = document.createElement('span');
        badge.className = 'badge ' + (pass ? 'badge-green' : 'badge-red');
        badge.textContent = check.ratio.toFixed(2) + ':1 ' + (pass ? 'passes' : 'fails')
          + ' (needs ' + check.target + ':1)';
        row.appendChild(label);
        row.appendChild(badge);
        checksEl.appendChild(row);
      }

      output.textContent = genCssBlock(brand, lastName);
    }

    colorInput.addEventListener('input', render);
    colorInput.addEventListener('change', render);
    root.addEventListener('webzicon:color-change', render);
    if (nameInput) nameInput.addEventListener('input', render);
    for (const input of modeInputs) input.addEventListener('change', render);

    /* Quick picks: set the field through the picker when it is there, so its
       swatch follows, and draw each chip's dot from its data-gen-pick. */
    root.querySelectorAll('[data-gen-pick]').forEach((pick) => {
      const dot = pick.querySelector('.doc-gen-pick-dot');
      if (dot) dot.style.background = pick.dataset.genPick;
      pick.addEventListener('click', () => {
        const picker = colorInput.closest('[data-color-picker]');
        if (picker && picker.wzColor) picker.wzColor.set(pick.dataset.genPick);
        else colorInput.value = pick.dataset.genPick;
        if (nameInput && pick.dataset.genName) nameInput.value = pick.dataset.genName;
        render();
      });
    });
    render();
  }


  /* ----------  Content search  ---------- */
  /* The sidebar filter matches page titles, which stops being enough at
     ninety-three pages: "focus ring", "aria-live" and "filter bar" are all
     things somebody looks for and none of them is the name of a component.
     This adds section-level content results underneath the filtered nav, so
     a hit links to the part of the page that answers the question.

     The index is fetched once, on the first query long enough to be worth
     searching, so nobody pays for it who does not use it. */

  const SEARCH_MIN = 3;
  const SEARCH_MAX_PAGES = 12;
  let searchIndex = null;
  let searchPending = null;

  function loadSearchIndex() {
    if (searchIndex) return Promise.resolve(searchIndex);
    if (!searchPending) {
      searchPending = fetch('search-index.json')
        .then((r) => (r.ok ? r.json() : []))
        .then((data) => { searchIndex = data; return data; })
        .catch(() => { searchIndex = []; return []; });
    }
    return searchPending;
  }

  /* Deliberately simple: every term has to appear somewhere in the page, and
     where it appears decides the rank. A real ranking function would need a
     library, and the corpus is 360 short sections. */
  function searchPages(index, query) {
    const phrase = query.toLowerCase().trim();
    const terms = phrase.split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    const hits = [];

    for (const page of index) {
      const title = page.title.toLowerCase();
      const summary = (page.summary || '').toLowerCase();
      const haystack = title + ' ' + summary + ' '
        + page.sections.map((s) => s.title + ' ' + s.text).join(' ').toLowerCase();
      if (!terms.every((t) => haystack.includes(t))) continue;

      let score = 0;
      if (terms.every((t) => title.includes(t))) score += 100;
      if (terms.every((t) => summary.includes(t))) score += 20;
      /* Terms alone match a page that says "focus" in one place and "ring" in
         another, which is how a search for "focus ring" surfaced the action
         menu. An actual phrase match is worth much more than two loose ones. */
      if (terms.length > 1 && haystack.includes(phrase)) score += 60;

      const sections = [];
      for (const section of page.sections) {
        const sTitle = section.title.toLowerCase();
        const sText = section.text.toLowerCase();
        if (!terms.some((t) => sTitle.includes(t) || sText.includes(t))) continue;
        let weight = 1;
        if (terms.every((t) => sTitle.includes(t))) weight += 2;
        if (terms.length > 1 && (sTitle.includes(phrase) || sText.includes(phrase))) weight += 3;
        sections.push({ id: section.id, title: section.title, weight });
      }
      sections.sort((a, b) => b.weight - a.weight);
      score += sections.length + (sections[0] ? sections[0].weight * 4 : 0);

      hits.push({ page, sections: sections.slice(0, 3), score });
    }

    hits.sort((a, b) => b.score - a.score || a.page.title.localeCompare(b.page.title));
    return hits.slice(0, SEARCH_MAX_PAGES);
  }

  function renderSearchResults(host, hits, query) {
    host.textContent = '';
    if (!query) { host.hidden = true; return; }
    host.hidden = false;

    const heading = document.createElement('p');
    heading.className = 'doc-search-heading';
    heading.textContent = hits.length
      ? `${hits.length} page${hits.length === 1 ? '' : 's'} mention "${query}"`
      : `Nothing found for "${query}"`;
    host.appendChild(heading);

    for (const hit of hits) {
      const group = document.createElement('div');
      group.className = 'doc-search-group';

      const link = document.createElement('a');
      link.className = 'doc-search-page';
      link.href = pageHref(hit.page.slug);
      link.textContent = hit.page.title;
      group.appendChild(link);

      for (const section of hit.sections) {
        const sub = document.createElement('a');
        sub.className = 'doc-search-section';
        sub.href = pageHref(hit.page.slug, section.id);
        sub.textContent = section.title;
        group.appendChild(sub);
      }
      host.appendChild(group);
    }
  }

  function initSearch() {
    const input = document.getElementById('doc-nav-filter');
    const nav = document.querySelector('.doc-sidebar-nav');
    if (!input || !nav) return;

    const host = document.createElement('div');
    host.className = 'doc-search-results';
    host.hidden = true;
    /* polite, so a screen reader hears the count without losing the caret */
    host.setAttribute('aria-live', 'polite');
    nav.insertAdjacentElement('afterend', host);

    let seq = 0;
    input.addEventListener('input', () => {
      const query = input.value.trim();
      const mine = ++seq;
      if (query.length < SEARCH_MIN) { renderSearchResults(host, [], ''); return; }
      loadSearchIndex().then((index) => {
        /* a slower fetch must not overwrite a newer query's results */
        if (mine !== seq) return;
        renderSearchResults(host, searchPages(index, query), query);
      });
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { input.value = ''; input.dispatchEvent(new Event('input')); }
    });
  }


  /* ----------  Search palette (Ctrl+K / Cmd+K)  ---------- */
  /* The library's own Command Palette, given every page as a command and the
     content search above as its loader, so one shortcut reaches any page or
     any section. The header's Search button opens the same palette. There is
     one palette per page, so the Command Palette page's demo takes it over
     while that page is open; loadPage puts this one back afterwards. */

  let docsPaletteReady = false;

  function paletteCommands() {
    return [...document.querySelectorAll('.doc-sidebar-nav .doc-nav-link[data-slug]')].map((a) => {
      const heading = a.closest('.doc-nav-section')?.querySelector('.doc-nav-heading span');
      const slug = a.getAttribute('data-slug');
      return {
        label: a.getAttribute('data-title') || a.textContent.trim(),
        value: slug,
        group: heading ? heading.textContent.trim() : 'Pages',
        action: () => goTo(slug, ''),
      };
    });
  }

  /* Sections whose page did not already match by name, below the pages. */
  function paletteSections(query) {
    if (query.trim().length < SEARCH_MIN) return [];
    return loadSearchIndex().then((index) => {
      const results = [];
      for (const hit of searchPages(index, query)) {
        for (const section of hit.sections) {
          results.push({
            label: section.title,
            description: hit.page.title,
            value: `${hit.page.slug}#${section.id}`,
            group: 'In the pages',
            action: () => goTo(hit.page.slug, section.id),
          });
        }
      }
      return results.slice(0, 20);
    });
  }

  function initDocsPalette() {
    const palette = window.WebziconUI && window.WebziconUI.commandPalette;
    if (docsPaletteReady || !palette) return;
    palette.init({
      commands: paletteCommands(),
      load: paletteSections,
      minChars: 1,
      placeholder: 'Search pages and sections…',
      label: 'Search the documentation',
      emptyText: 'Nothing matches',
    });
    docsPaletteReady = true;
  }

  function initSearchButton() {
    const button = document.querySelector('[data-doc-search]');
    if (!button) return;
    /* Apple keyboards say Cmd; the shortcut itself accepts either key. */
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    const kbd = button.querySelector('.doc-search-kbd');
    if (kbd && mac) kbd.textContent = '⌘K';
    button.addEventListener('click', () => {
      if (window.WebziconUI) window.WebziconUI.commandPalette.open();
    });
  }


  /* ----------  Mobile sidebar  ---------- */

  function openSidebar() {
    document.querySelector('.doc-sidebar').classList.add('open');
    document.querySelector('.doc-sidebar-overlay').classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeSidebar() {
    document.querySelector('.doc-sidebar').classList.remove('open');
    document.querySelector('.doc-sidebar-overlay').classList.remove('open');
    document.body.style.overflow = '';
  }

  /* The shell's own controls are wired here rather than with inline onclick
     attributes, which a strict Content Security Policy would block. */
  function initShellControls() {
    /* the style picker on the Styles page is a radio group */
    document.addEventListener('change', (e) => {
      const option = e.target.closest && e.target.closest('[data-doc-style]');
      if (option && e.target.checked) setDocsStyle(option.dataset.docStyle);
    });
    document.addEventListener('click', (e) => {
      const target = e.target.closest && e.target.closest('[data-doc-open-sidebar], [data-doc-close-sidebar], [data-doc-accent], .doc-header [data-doc-recipe]');
      if (!target) return;
      if (target.hasAttribute('data-doc-open-sidebar')) openSidebar();
      else if (target.hasAttribute('data-doc-close-sidebar')) closeSidebar();
      else if (target.hasAttribute('data-doc-accent')) setDocsAccent(target.dataset.docAccent);
      else if (target.hasAttribute('data-doc-recipe')) setDocsRecipe(target.dataset.docRecipe);
    });
  }


  /* ----------  Example views (Preview / HTML / JS)  ---------- */
  /* Each example with a preview has track tabs in its header that swap the
     whole card between the live preview and its code. The card
     takes the height of whichever view is showing, as most component docs
     do; long code scrolls inside its own 36rem cap. Copy follows whichever
     sample is on screen. */

  function showView(example, view) {
    const preview = example.querySelector(':scope > .doc-example-preview');
    const code = example.querySelector(':scope > .doc-example-code');
    if (!preview || !code) return;
    const current = example.dataset.view || 'preview';
    if (current === view) return;
    example.dataset.view = view;

    const panes = code.querySelectorAll('pre[data-panel]');
    panes.forEach((pre) => { pre.hidden = view !== 'preview' && pre.dataset.panel !== view; });
    code.classList.toggle('visible', view !== 'preview');
    const shown = view === 'preview' ? preview : code;

    /* re-point the copy button at the sample on screen */
    const sample = code.querySelector(`pre[data-panel="${view}"]`);
    const copyBtn = code.querySelector('.copy-btn');
    if (sample && copyBtn) copyBtn.setAttribute('data-copy-target', `#${sample.id}`);

    /* a short cross-fade in; the duration token is zero in reduced motion */
    shown.classList.remove('doc-view-in');
    void shown.offsetWidth;
    shown.classList.add('doc-view-in');
  }

  /* The library's tabs script picks the tab on a click or an arrow key; it
     runs on the tab list before the event reaches the document, so the
     chosen tab is already marked when the card follows it here. */
  const followView = (e) => {
    const nav = e.target.closest && e.target.closest('.doc-example-view');
    const tab = nav && nav.querySelector('.tab-btn[aria-selected="true"]');
    if (tab) showView(nav.closest('.doc-example'), tab.dataset.view);
  };
  document.addEventListener('click', followView);
  document.addEventListener('keydown', followView);


  /* Copy-to-clipboard is the library's Copy Button component: initCodeBlocks
     points each example's .copy-btn at its <pre> via data-copy-target, and
     webzicon-ui.js handles the click (the check swaps in, and the copy is
     announced in the shared live region). */


  /* ----------  "On this page" TOC (library In-Page Nav)  ---------- */
  /* The right-hand TOC is the library's own progress-nav scrollspy
     (WebziconUI.toc) — built fresh from the loaded page's section
     headings after every SPA swap. No docs-private spy anymore. */

  function buildDocToc() {
    const wrapper = document.querySelector('.doc-content-wrapper');
    if (!wrapper || !window.WebziconUI) return;
    const old = wrapper.querySelector('.doc-toc');
    if (old) {
      const oldNav = old.querySelector('.toc-nav');
      if (oldNav && oldNav.wzToc) oldNav.wzToc.destroy(); /* detach its scroll listeners */
      old.remove();
    }

    const headings = wrapper.querySelectorAll('.doc-content h2.doc-section-title, .doc-content h2.doc-subsection-title');
    if (headings.length < 2) return; /* trivial pages get no TOC */

    const aside = document.createElement('aside');
    aside.className = 'doc-toc';
    const nav = document.createElement('nav');
    aside.appendChild(nav);
    wrapper.appendChild(aside);
    window.WebziconUI.toc.init(nav, {
      contentSelector: '.doc-content',
      headingSelector: 'h2.doc-section-title, h2.doc-subsection-title',
      title: 'On this page',
      showProgress: true,
      offset: 48,
    });
  }


  /* ----------  Smooth scroll for anchor links  ---------- */

  function initSmoothScroll() {
    document.addEventListener('click', (e) => {
      /* a demo that handled the click itself (the List Group queue swapping
         the open order) has said not to follow the link */
      if (e.defaultPrevented) return;
      const link = e.target.closest('a[href^="#"]');
      if (!link || link.closest('.toc-nav')) return; /* the TOC component handles its own clicks */

      const target = document.querySelector(link.getAttribute('href'));
      if (!target) return;

      e.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      /* Following an in-page link moves focus to its target, as the browser
         does without this handler, so a skip link really skips: the next Tab
         starts from the target, not from the link. A target that cannot take
         focus gets tabindex="-1", which the focus ring rule leaves unringed. */
      if (!target.matches('a[href], button, input, select, textarea, [tabindex]')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });

      // Close mobile sidebar if open
      closeSidebar();
    });
  }


  /* ----------  Interactive demos  ---------- */
  /* Dropdowns, tabs, and modal behavior live in ../webzicon-ui.js
     (loaded before this file). These wrappers keep the demo markup's
     onclick="openModal('id')" hooks readable. */

  function openModal(id) {
    window.WebziconUI.modal.open(id);
  }

  function closeModal(id) {
    window.WebziconUI.modal.close(id);
  }

  /* Validation demo for the Error Summary section. */
  function docDemoValidate(form) {
    const email = form.querySelector('#doc-val-email');
    if (!email.value.trim() || !email.validity.valid) {
      window.WebziconUI.errorSummary.show(form, [
        { id: 'doc-val-email', message: 'Enter an email address, like name@example.com' },
      ]);
    } else {
      window.WebziconUI.errorSummary.clear(form);
      window.WebziconUI.toast.show('Email saved.', { variant: 'success' });
    }
  }


  /* ----------  Global event listeners  ---------- */

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      // Close mobile sidebar (modals are handled by webzicon-ui.js)
      closeSidebar();
    }
  });


  /* ----------  Code blocks: keyboard-scrollable  ---------- */
  /* Code samples can overflow horizontally (scrollable region), so they
     must be reachable by keyboard (axe: scrollable-region-focusable). */

  /* the icon copy button: the clipboard swaps for a green check once the
     library's copy handler has copied (matches COPY_BTN in build/docs.mjs) */
  const COPY_BUTTON = '<button type="button" class="doc-copy copy-btn" aria-label="Copy code"'
    + ' data-tooltip-title="Copy code" data-tooltip="Puts this sample on the clipboard">'
    + '<svg class="copy-icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M16.5 8.25V6a2.25 2.25 0 0 0-2.25-2.25H6A2.25 2.25 0 0 0 3.75 6v8.25A2.25 2.25 0 0 0 6 16.5h2.25m8.25-8.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-7.5A2.25 2.25 0 0 1 8.25 18v-1.5m8.25-8.25h-6a2.25 2.25 0 0 0-2.25 2.25v6" /></svg>'
    + '<svg class="copy-check" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>'
    + '</button>';

  function initCodeBlocks() {
    let uid = 0;
    document.querySelectorAll('.doc-example-code pre, .doc-code-block pre').forEach((pre) => {
      pre.tabIndex = 0;
      pre.setAttribute('role', 'region');
      pre.setAttribute('aria-label', 'Code sample');
      /* Wire the example's Copy button to the library's copy component.
         Standalone .doc-code-block headers get a Copy button injected so
         every code surface behaves the same. */
      const container = pre.closest('.doc-example, .doc-code-block');
      const blockHeader = container && container.classList.contains('doc-code-block')
        && container.querySelector('.doc-code-block-header');
      if (blockHeader && !blockHeader.querySelector('.copy-btn')) {
        /* the library Code Block's own icon copy button */
        blockHeader.insertAdjacentHTML('beforeend', COPY_BUTTON.replace('class="doc-copy copy-btn"', 'class="btn-icon btn-sm code-block-copy copy-btn"'));
      }
      /* Multi-panel examples re-point their copy button in showView; here
         we only need to give every sample an id and claim the button for
         the first one. */
      if (!pre.id) pre.id = `doc-code-${++uid}`;
      const copyBtn = container && container.querySelector('.copy-btn:not([data-copy-target])');
      if (copyBtn) {
        copyBtn.setAttribute('data-copy-target', `#${pre.id}`);
      }
      /* Syntax highlighting via the library's code block engine; the docs
         samples are mixed markup + script, which the 'html' language
         covers. Add data-no-highlight to a <pre> to opt out. Copying is
         unaffected (copyCode reads textContent). */
      if (!pre.hasAttribute('data-no-highlight') && window.WebziconUI) {
        window.WebziconUI.codeBlock.highlight(pre, pre.getAttribute('data-code-language') || 'html');
      }
    });
    /* Each view tab names the panel it shows: the preview, or one of the
       code samples, which become tab panels rather than plain regions. */
    let viewUid = 0;
    document.querySelectorAll('.doc-example-view').forEach((nav) => {
      const example = nav.closest('.doc-example');
      nav.querySelectorAll('.tab-btn[data-view]').forEach((tab) => {
        const view = tab.dataset.view;
        const panel = view === 'preview'
          ? example.querySelector(':scope > .doc-example-preview')
          : example.querySelector(`:scope > .doc-example-code pre[data-panel="${view}"]`);
        if (!panel) return;
        const n = ++viewUid;
        if (!tab.id) tab.id = `doc-view-tab-${n}`;
        if (!panel.id) panel.id = `doc-view-panel-${n}`;
        tab.setAttribute('aria-controls', panel.id);
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', tab.id);
        panel.removeAttribute('aria-label');
      });
    });
  }


  /* ----------  Action menu stills  ---------- */
  /* A preview marked doc-menu-preview also shows each of its menus open, as
     a still picture beside the live button, so a reader sees the menu
     without clicking (a wide screen otherwise shows a lone button). The
     picture is a copy of the live list, made inert and hidden from
     assistive tech, so it is never a second menu to reach. Drawn at load
     (after the library has given the items their roles, which the check
     marks key on) and again when a checkable item changes. The first
     submenu is shown open beside its parent item. */

  function drawMenuStills(preview) {
    preview.querySelectorAll(':scope > .doc-menu-still').forEach((old) => old.remove());
    const still = document.createElement('div');
    still.className = 'doc-menu-still';
    still.setAttribute('aria-hidden', 'true');
    still.inert = true;
    const label = document.createElement('p');
    label.className = 'doc-menu-still-label';
    label.textContent = 'When open';
    still.append(label);
    const subs = [];
    preview.querySelectorAll('[data-menu]').forEach((menu) => {
      const list = menu.querySelector(':scope > .menu-list');
      if (!list) return;
      const copy = list.cloneNode(true);
      for (const el of [copy, ...copy.querySelectorAll('*')]) {
        ['id', 'popover', 'style', 'aria-controls', 'aria-labelledby', 'onclick', 'tabindex'].forEach((a) => el.removeAttribute(a));
      }
      copy.classList.remove('hidden');
      const fig = document.createElement('div');
      fig.className = 'doc-menu-still-menu';
      fig.append(copy);
      const sub = copy.querySelector('.menu-sub');
      if (sub) {
        const parent = sub.querySelector(':scope > .menu-item');
        const subList = sub.querySelector(':scope > .menu-list');
        parent.setAttribute('aria-expanded', 'true');
        subList.classList.remove('hidden');
        subList.classList.add('doc-menu-still-sub');
        fig.append(subList);
        subs.push({ copy, parent, subList });
      }
      still.append(fig);
    });
    preview.append(still);
    /* the submenu starts level with its parent item */
    subs.forEach(({ copy, parent, subList }) => {
      const top = parent.getBoundingClientRect().top - copy.getBoundingClientRect().top - 4;
      subList.style.setProperty('--doc-sub-top', `${Math.max(0, Math.round(top))}px`);
    });
  }

  function initMenuStills(scope) {
    (scope || document).querySelectorAll('.doc-menu-preview').forEach((preview) => {
      drawMenuStills(preview);
      if (preview.hasAttribute('data-stills-wired')) return;
      preview.setAttribute('data-stills-wired', '');
      preview.addEventListener('webzicon:menu-change', () => drawMenuStills(preview));
    });
  }


  /* ----------  Reference tables: scroll in place  ---------- */
  /* Wide prop tables must scroll inside their own container instead of
     widening the page on narrow screens. Wrapping at runtime keeps the
     native table semantics intact (display tricks on <table> strip its
     role for assistive tech). Like code samples, the scrollable wrapper
     is keyboard-reachable (axe: scrollable-region-focusable). */

  function initPropTables() {
    document.querySelectorAll('.doc-prop-table').forEach((table) => {
      if (table.parentElement.classList.contains('doc-table-scroll')) return;
      const wrap = document.createElement('div');
      wrap.className = 'doc-table-scroll';
      wrap.tabIndex = 0;
      wrap.setAttribute('role', 'region');
      wrap.setAttribute('aria-label', 'Reference table');
      table.parentNode.insertBefore(wrap, table);
      wrap.appendChild(table);
    });
  }


  /* ----------  Sidebar nav: view toggle + scroll memory  ---------- */
  /* The build emits two nav views (grouped / flat A–Z); the chosen view is
     persisted in localStorage so it survives page loads. The sidebar's
     scroll position is kept in sessionStorage — every click loads a new
     page, which would otherwise reset the list to the top. */

  const NAV_VIEW_KEY = 'webzicon-docs-nav-view';
  const NAV_SCROLL_KEY = 'webzicon-docs-nav-scroll';

  function initNavViews() {
    const nav = document.querySelector('.doc-sidebar-nav');
    if (!nav || !nav.querySelector('.doc-nav-view')) return;

    const apply = (mode) => {
      nav.querySelectorAll('.doc-nav-view').forEach((v) => {
        v.hidden = v.getAttribute('data-view') !== mode;
      });
      document.querySelectorAll('.doc-sidebar [data-nav-view]').forEach((b) => {
        const on = b.getAttribute('data-nav-view') === mode;
        b.setAttribute('aria-pressed', String(on));

      });
    };

    let mode = 'grouped';
    try { mode = localStorage.getItem(NAV_VIEW_KEY) || 'grouped'; } catch { /* storage unavailable */ }
    apply(mode);

    /* The toggle is the library's segmented button group (data-segmented);
       it manages aria-pressed and fires this event. */
    document.querySelector('.doc-sidebar').addEventListener('webzicon:segment-change', (e) => {
      const btn = e.target.closest('[data-nav-view]');
      if (!btn) return;
      mode = btn.getAttribute('data-nav-view');
      try { localStorage.setItem(NAV_VIEW_KEY, mode); } catch { /* storage unavailable */ }
      apply(mode);
    });

    /* Restore the list position from the previous visit; the router calls
       revealActiveNavLink() once the initial page has set the active link. */
    try {
      const saved = sessionStorage.getItem(NAV_SCROLL_KEY);
      if (saved !== null) nav.scrollTop = parseInt(saved, 10) || 0;
    } catch { /* storage unavailable */ }
    nav.addEventListener('scroll', () => {
      try { sessionStorage.setItem(NAV_SCROLL_KEY, String(nav.scrollTop)); } catch { /* storage unavailable */ }
    }, { passive: true });
  }

  /* ----------  Sidebar name filter  ---------- */
  /* Filters both nav views by page name (substring, case-insensitive) so a
     view switch keeps the filter; sections with no matches hide. */

  function initNavFilter() {
    const input = document.getElementById('doc-nav-filter');
    const nav = document.querySelector('.doc-sidebar-nav');
    if (!input || !nav) return;
    let tierFilter = 'all';
    /* "Without JS" = works with the stylesheet alone (css + optional: a JS
       optional page's script only adds extras); "Needs JS" = js + theme,
       the pages the list marks JS */
    const tierMatches = (tier) => tierFilter === 'all'
      || (tierFilter === 'css' && (tier === 'css' || tier === 'optional'))
      || (tierFilter === 'js' && (tier === 'js' || tier === 'theme'));
    const apply = () => {
      const q = input.value.trim().toLowerCase();
      let visible = 0;
      nav.querySelectorAll('.doc-nav-link').forEach((a) => {
        const title = (a.getAttribute('data-title') || a.textContent).toLowerCase();
        const show = (!q || title.includes(q)) && tierMatches(a.getAttribute('data-tier'));
        a.classList.toggle('hidden', !show);
        if (show) visible++;
      });
      nav.querySelectorAll('.doc-nav-section').forEach((section) => {
        const any = section.querySelector('.doc-nav-link:not(.hidden)');
        section.classList.toggle('hidden', !any);
      });
      const empty = nav.querySelector('.doc-nav-empty');
      if (empty) empty.classList.toggle('hidden', visible > 0);
    };
    input.addEventListener('input', apply);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && input.value) { input.value = ''; apply(); }
    });
    const tiers = document.querySelector('.doc-nav-tier');
    if (tiers) {
      tiers.addEventListener('webzicon:segment-change', (e) => {
        const btn = e.target.closest('[data-tier-filter]');
        if (!btn) return;
        tierFilter = btn.getAttribute('data-tier-filter');
        apply();
      });
    }
  }

  /* Make sure the current page's link is visible in the sidebar list. */
  function revealActiveNavLink() {
    const nav = document.querySelector('.doc-sidebar-nav');
    const active = nav && nav.querySelector('.doc-nav-view:not([hidden]) .doc-nav-link[aria-current="page"]');
    if (!active) return;
    const navRect = nav.getBoundingClientRect();
    const rect = active.getBoundingClientRect();
    if (rect.top < navRect.top + 40 || rect.bottom > navRect.bottom) {
      active.scrollIntoView({ block: 'center' });
    }
  }


  /* ----------  SPA router  ---------- */
  /* index.html is the only full document (the App Shell); every page is a
     content fragment under pages/<slug>.html that gets loaded into the
     workspace. The route is ?page=<slug>; the last-read page is remembered
     in localStorage, and Introduction ("index") is the default.

     The published site is also static: build/stage.mjs writes a full copy of
     the shell for every page (docs/<slug>.html) with that page's content
     already in the workspace, marks it data-docs-static, and rewrites the
     links to clean addresses (<slug>, and ./ for the introduction), which is
     how Cloudflare Pages serves them without a redirect. There the route is
     the file name, the first page needs no fetch, and later pages load as
     fragments exactly as here, also from their clean addresses. */

  const PAGE_KEY = 'webzicon-docs-page';
  const STATIC = document.documentElement.hasAttribute('data-docs-static');

  function knownSlug(slug) {
    return !!slug && !!document.querySelector(`.doc-nav-link[data-slug="${CSS.escape(slug)}"]`);
  }

  function pageHref(slug, hash) {
    const route = STATIC ? (slug === 'index' ? './' : slug) : `?page=${slug}`;
    return route + (hash ? `#${hash}` : '');
  }

  /* A link's page, in any form (?page=<slug>, <slug>.html, <slug>, or ./ for
     the introduction), or null when it points anywhere else. */
  function routeOf(href) {
    const m = (href || '').match(/^(?:\?page=([\w-]+)|([\w-]+)(?:\.html)?|(\.\/))(?:#(.*))?$/);
    if (!m) return null;
    const slug = m[1] || m[2] || (m[3] ? 'index' : '');
    return knownSlug(slug) ? { slug, hash: m[4] || '' } : null;
  }

  async function loadPage(slug, hash, mode) {
    const wrapper = document.querySelector('.doc-content-wrapper');
    if (!wrapper) return;
    /* A static page arrives with its content in place, scripts already run. */
    let newContent = mode === 'replace'
      ? wrapper.querySelector(`.doc-content[data-slug="${CSS.escape(slug)}"]`)
      : null;
    if (!newContent) {
      let doc;
      try {
        /* clean addresses on the static site; the introduction's fragment is
           the folder's index, served at pages/ */
        const res = await fetch(STATIC ? `pages/${slug === 'index' ? '' : slug}` : `pages/${slug}.html`);
        if (!res.ok) throw new Error(String(res.status));
        doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      } catch {
        const fail = document.createElement('p');
        fail.className = 'doc-load-error';
        fail.textContent = `This page failed to load (pages/${slug}.html). Check the connection and try again.`;
        wrapper.replaceChildren(fail);
        return;
      }
      newContent = doc.querySelector('.doc-content');
      if (!newContent) return;

      /* The page being left stops what its demos started (WebziconDocs.leave). */
      const leaving = (window.WebziconDocs && window.WebziconDocs.leaving) || [];
      window.WebziconDocs.leaving = [];
      leaving.forEach((fn) => { try { fn(); } catch { /* keep going */ } });

      /* Swap the workspace content; the TOC is rebuilt below. */
      wrapper.replaceChildren(document.adoptNode(newContent));

      /* Scripts parsed by DOMParser are inert; recreate each so the page's
         demo initializers run (they use WebziconDocs.ready, which fires
         immediately once the DOM is ready). */
      wrapper.querySelectorAll('.doc-content script').forEach((inert) => {
        const script = document.createElement('script');
        if (inert.src) script.src = inert.src;
        else script.textContent = inert.textContent;
        inert.replaceWith(script);
      });
    }
    const title = newContent.getAttribute('data-title') || slug;

    /* Chrome: title, breadcrumb, nav active state (both views). */
    document.title = `${title} — Webzicon UI`;
    const crumb = document.querySelector('.doc-breadcrumb .current');
    if (crumb) crumb.textContent = title;
    document.querySelectorAll('.doc-nav-link').forEach((a) => {
      const on = a.getAttribute('data-slug') === slug;
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });

    const url = pageHref(slug, hash);
    if (mode === 'push') history.pushState({ slug }, '', url);
    else if (mode === 'replace') history.replaceState({ slug }, '', url);
    try { localStorage.setItem(PAGE_KEY, slug); } catch { /* storage unavailable */ }

    /* Re-run the behaviors on the fresh content. */
    if (window.WebziconUI) window.WebziconUI.init(wrapper);
    initMenuStills(wrapper);
    initCodeBlocks();
    initPropTables();
    buildDocToc();
    initThemeGenerator(wrapper);
    initPreviewFrames(wrapper);
    syncAccentMenu();
    syncStyleButtons();
    syncRecipeMenu();

    /* Scroll the workspace; on the first load also make sure the active
       nav link is visible in the sidebar. */
    const ws = document.querySelector('.shell-workspace');
    const anchor = hash && document.getElementById(hash);
    if (anchor) anchor.scrollIntoView();
    else if (ws) ws.scrollTop = 0;
    if (mode === 'replace') revealActiveNavLink();
    const heading = wrapper.querySelector('.doc-content h1');
    if (heading) heading.focus({ preventScroll: true });

    /* The command-palette page's demo replaces the docs search palette
       (there is one per page); every other page gets it back. */
    if (slug === 'command-palette') docsPaletteReady = false;
    else initDocsPalette();

    /* Marker for tests and styling hooks. */
    document.body.setAttribute('data-page', slug);
  }

  /* The query (?page=) wins, so old links keep working on the static site;
     there the file name is the route ("buttons.html", or "buttons" where the
     host serves clean URLs). The bare folder and index.html have no route. */
  function currentRoute() {
    const hash = window.location.hash.slice(1);
    const query = new URLSearchParams(window.location.search).get('page');
    if (query) return { slug: query, hash };
    const file = window.location.pathname.match(/([\w-]+)(?:\.html)?$/);
    const slug = STATIC && file && file[1] !== 'index' && file[1] !== 'docs' ? file[1] : null;
    return { slug, hash };
  }

  function goTo(slug, hash) {
    closeSidebar();
    loadPage(slug, hash, 'push');
  }

  function initSpaRouter() {
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target.closest('a[href]');
      if (!link || link.target) return;
      const route = routeOf(link.getAttribute('href'));
      if (!route) return;
      e.preventDefault();
      goTo(route.slug, route.hash);
    });

    window.addEventListener('popstate', () => {
      const { slug, hash } = currentRoute();
      loadPage(slug && knownSlug(slug) ? slug : 'index', hash, 'none');
    });

    /* Initial page: the URL wins; otherwise the last-read page; otherwise
       the Introduction. */
    const { slug, hash } = currentRoute();
    let initial = slug;
    if (!initial) {
      try { initial = localStorage.getItem(PAGE_KEY); } catch { /* storage unavailable */ }
    }
    if (!initial || !knownSlug(initial)) initial = 'index';
    loadPage(initial, hash, 'replace');
  }


  /* ----------  Init on DOM ready  ---------- */

  /* ----------  Gallery search (Icons and Brand Logos)  ---------- */
  /* A search field inside [data-doc-gallery] filters its tiles by every word
     typed (each <li> carries its words in data-keywords), hides a group and
     its jump link once nothing in it is left, says how many show, and fades
     the results in. Delegated, so it works after the router swaps a page in. */
  document.addEventListener('input', (e) => {
    const input = e.target.closest && e.target.closest('.doc-ic-search');
    const gallery = input && input.closest('[data-doc-gallery]');
    if (!gallery) return;
    const noun = gallery.getAttribute('data-doc-gallery') || 'items';
    const results = gallery.querySelector('.doc-ic-results');
    const items = results.querySelectorAll('.doc-icon-grid > li');
    const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    items.forEach((li) => {
      const hay = li.getAttribute('data-keywords') || '';
      const match = words.every((w) => hay.includes(w));
      li.hidden = !match;
      if (match) shown++;
    });
    results.querySelectorAll('[data-icon-group]').forEach((group) => {
      const any = !!group.querySelector('.doc-icon-grid > li:not([hidden])');
      group.hidden = !any;
      const id = group.querySelector('.doc-icon-group').id;
      results.querySelectorAll('.doc-ic-jump a').forEach((a) => {
        if (a.hash.slice(1) === id) a.parentElement.hidden = !any;
      });
    });
    gallery.querySelector('.doc-ic-count').textContent = words.length
      ? `${shown} of ${items.length} ${noun}`
      : `${items.length} ${noun}`;
    gallery.querySelector('.doc-ic-empty').hidden = shown > 0;
    results.classList.remove('is-filtered');
    void results.offsetWidth;
    results.classList.add('is-filtered');
  });

  /* ----------  Template previews  ---------- */
  /* The Page Templates gallery shows each template as the real page in a
     frame drawn at 1280 px and scaled to its card, as the site's own gallery
     does. The frames are this site, so they also take the docs' theme,
     accent, style, buttons and motion whenever those change. */
  const PREVIEW_MIRRORED = ['data-theme', 'data-accent', 'data-style', 'data-recipe', 'data-motion'];
  const previewResize = 'ResizeObserver' in window
    ? new ResizeObserver((entries) => entries.forEach((e) => scalePreview(e.target))) : null;
  let previewMirror = null;
  function scalePreview(host) {
    host.style.setProperty('--preview-scale', String(host.clientWidth / 1280));
  }
  function mirrorPreview(frame) {
    let doc;
    try { doc = frame.contentDocument; } catch { return; }
    if (!doc || !doc.documentElement) return;
    PREVIEW_MIRRORED.forEach((name) => {
      const value = document.documentElement.getAttribute(name);
      if (value === null) doc.documentElement.removeAttribute(name);
      else doc.documentElement.setAttribute(name, value);
    });
  }
  /* Each preview is a whole page, so a frame written with data-src gets its
     address only when its card comes near the screen: the gallery then
     loads the two or three in view, not all fifteen at once. */
  const previewLoad = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      previewLoad.unobserve(e.target);
      loadPreview(e.target);
    }), { rootMargin: '300px 0px' }) : null;
  function loadPreview(frame) {
    const src = frame.getAttribute('data-src');
    if (src && !frame.getAttribute('src')) frame.setAttribute('src', src);
  }
  function initPreviewFrames(scope) {
    const hosts = (scope || document).querySelectorAll('[data-preview-frame]');
    hosts.forEach((host) => {
      scalePreview(host);
      if (previewResize) previewResize.observe(host);
      const frame = host.querySelector('iframe');
      if (!frame) return;
      frame.addEventListener('load', () => mirrorPreview(frame));
      if (frame.hasAttribute('data-src')) {
        if (previewLoad) previewLoad.observe(frame); else loadPreview(frame);
      }
    });
    if (hosts.length && !previewMirror) {
      previewMirror = new MutationObserver(() => {
        document.querySelectorAll('[data-preview-frame] iframe').forEach(mirrorPreview);
      });
      previewMirror.observe(document.documentElement, { attributes: true, attributeFilter: PREVIEW_MIRRORED });
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initShellControls();
    initSmoothScroll();
    initCodeBlocks();
    initPropTables();
    initNavViews();
    initNavFilter();
    initSearch();
    initSearchButton();
    initSpaRouter();
    syncAccentMenu();
    syncStyleButtons();
    syncRecipeMenu();
    initThemeGenerator();
    initPreviewFrames();
  });


  /* ----------  Expose to global scope  ---------- */

  window.setDocsAccent = setDocsAccent;
  window.setDocsStyle = setDocsStyle;
  window.setDocsRecipe = setDocsRecipe;
  window.openSidebar = openSidebar;
  window.closeSidebar = closeSidebar;
  window.openModal = openModal;
  window.closeModal = closeModal;
  window.docDemoValidate = docDemoValidate;

})();
