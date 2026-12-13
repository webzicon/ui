/*  ============================================================
 *  Webzicon UI v1.0.0 — theme.js
 *  MIT License | https://github.com/webzicon/ui
 *  ============================================================
 *  Shared theme persistence for webzicon-ui.css. Include this
 *  synchronously in <head> (before the page renders) so the
 *  stored theme applies without a flash of the wrong theme:
 *
 *      <link rel="stylesheet" href="webzicon-ui.css">
 *      <script src="theme.js"></script>
 *
 *  Themes are applied as data-theme on <html>:
 *      data-theme="light"           light
 *      data-theme="dark"            dark
 *      data-theme="high-contrast"   high contrast
 *
 *  Accents are a separate axis, applied as data-accent on <html>.
 *  An accent re-points the primary color only; the theme still
 *  decides surfaces, text and borders, so any accent combines
 *  with any theme. No attribute = blue.
 *
 *  Styles are a third axis, applied as data-style on <html>. A
 *  style changes how components look — corner radius, type
 *  metrics, motion — and never what they mean or how they behave,
 *  so it composes with every theme and every accent. Color is
 *  deliberately not a style's business. No attribute = default.
 *
 *  Recipes are applied as data-recipe on <html> and decide how a
 *  button is built — flat, raised, tinted, bevel — as opposed to
 *  which button it is. The ones shipped here are contrast-checked for
 *  every theme and accent. No attribute = flat.
 *
 *  API (window.WebziconTheme):
 *      set(name[, { transition }])
 *                         choose + persist any theme, including custom
 *                         [data-theme="…"] brand themes you define;
 *                         set('system') forgets the choice and follows
 *                         prefers-color-scheme live again. A pick made
 *                         by the person (inside their click, key press
 *                         or change event) cross-fades the page through
 *                         a view transition, timed by --duration-slow;
 *                         a call from code applies at once. transition:
 *                         true or false forces either. Reduced motion
 *                         is always instant. Returns a promise that
 *                         resolves once the new theme is applied.
 *      toggle([options])  light <-> dark, the same way
 *      current()          active (effective) theme name
 *      preference()       'system' or the explicitly chosen theme
 *      themes             built-in theme names
 *      setMotion('system' | 'full' | 'reduced')   motion preference,
 *                         applied as data-motion on <html> ('system'
 *                         removes it and follows prefers-reduced-motion)
 *      currentMotion()
 *      motions            built-in motion names
 *      setAccent(name)    choose + persist an accent hue
 *      currentAccent()
 *      accents            built-in accent names
 *      setStyle(name)     choose + persist a style
 *      currentStyle()
 *      styles             built-in style names
 *      setRecipe(name)    choose + persist a button recipe
 *      currentRecipe()
 *      recipes            built-in recipe names
 *      setFontSize('normal' | 'large' | 'xl')   text-size preference
 *      currentFontSize()
 *      setFont(name)      reading-font preference: 'system' (forget the
 *                         choice), 'serif', 'hyperlegible', or any
 *                         html[data-font="name"] block you define
 *      currentFont()
 *      fonts              built-in reading-font names
 *      loadFont(name)     register a built-in font file without choosing
 *                         it (it still downloads only when text uses it)
 *      setDensity('comfortable' | 'compact')   density preference,
 *                         applied as data-density on <html>
 *      currentDensity()
 *      densities          built-in density names
 *
 *  The OS dark-mode preference is used as the default until the
 *  user makes an explicit choice; choices persist in localStorage
 *  ("webzicon-ui-theme" / "webzicon-ui-accent" /
 *  "webzicon-ui-style" / "webzicon-ui-recipe" /
 *  "webzicon-ui-motion" / "webzicon-ui-font-size" / "webzicon-ui-font" /
 *  "webzicon-ui-density"; the theme, motion and font keys are removed
 *  again when 'system' is chosen, and the density key when
 *  'comfortable' is). Every theme, motion, font, font-size or density
 *  change fires "webzicon:theme-change" on document, detail { theme,
 *  preference, motion, font, fontSize, density }, so controls can stay
 *  in sync. Font sizes
 *  are applied as data-font-size on <html> and scale the root font,
 *  which every rem-based token follows. Reading fonts are applied as
 *  data-font on <html>; the Hyperlegible files load from the fonts
 *  folder beside this script, or from data-font-base on its tag.
 *  ============================================================ */

(function () {
  'use strict';

  /* Without a DOM (server rendering, a test runner) there is no page to
     theme. Loaded twice, the first copy stays, so the system theme
     listener is not bound a second time. */
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.WebziconTheme) return;

  /* the script's own address, read now: document.currentScript is only
     set while this file first runs */
  var SCRIPT = document.currentScript;

  var KEY = 'webzicon-ui-theme';
  var THEMES = ['light', 'dark', 'high-contrast'];
  var html = document.documentElement;

  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }

  /* Movement in progress (a segmented pill, a tab indicator, a panel
     sliding) as replayable records. Only transform and opacity are kept:
     a color transition would replay the old theme's colors. */
  var MOVING = /^(transform|translate|scale|rotate|opacity)$/;
  function moving() {
    if (!document.getAnimations || typeof CSSTransition === 'undefined') return [];
    var kept = [];
    document.getAnimations().forEach(function (a) {
      if (!(a instanceof CSSTransition) || a.playState !== 'running' || !MOVING.test(a.transitionProperty)) return;
      var e = a.effect;
      var t = e.getTiming();
      kept.push({ target: e.target, pseudo: e.pseudoElement, frames: e.getKeyframes(), time: a.currentTime,
        timing: { duration: t.duration, delay: t.delay, easing: t.easing } });
    });
    return kept;
  }
  function resume(kept) {
    kept.forEach(function (k) {
      try {
        var opts = { duration: k.timing.duration, delay: k.timing.delay, easing: k.timing.easing };
        if (k.pseudo) opts.pseudoElement = k.pseudo;
        k.target.animate(k.frames, opts).currentTime = k.time;
      } catch (e) { /* no pseudo-element animation here: it ends in place */ }
    });
  }

  function apply(theme) {
    var kept = moving();
    /* light is written too: a root with no data-theme at all is a page
       without this script, which the stylesheet themes from the system */
    html.setAttribute('data-theme', theme);
    /* Chromium can leave some descendants with stale custom-property
       values after the attribute flip on large stylesheets; a synchronous
       hide/reflow/show forces a full recalculation with no visible flash.
       Hiding cancels every CSS transition, so the movement noted above
       starts again from the point it had reached. */
    if (document.body) {
      var prev = document.body.style.display;
      document.body.style.display = 'none';
      void document.body.offsetHeight;
      document.body.style.display = prev;
    }
    resume(kept);
  }

  /* A theme picked by the person (inside a click, key or change they made)
     cross-fades through a view transition; one set by code, on load or by
     the operating system applies at once, so code reading the page straight
     after set() sees the new theme. options.transition forces either way.
     Reduced motion, a hidden page and browsers without view transitions
     always switch at once. */
  var pending = null;
  var fading = null;
  function reduced() {
    var m = html.getAttribute('data-motion');
    if (m === 'reduced') return true;
    if (m === 'full') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function fades(options) {
    if (!document.startViewTransition || document.visibilityState === 'hidden' || reduced()) return false;
    if (options && typeof options.transition === 'boolean') return options.transition;
    var ev = window.event;
    return !!(ev && ev.isTrusted);
  }
  function change(theme, options) {
    if (!fades(options)) {
      apply(theme);
      announce();
      return Promise.resolve();
    }
    pending = theme;
    /* marks the transition as a theme change, so the stylesheet times it */
    html.setAttribute('data-theme-changing', '');
    var vt = document.startViewTransition(function () {
      if (pending === theme) pending = null;
      apply(theme);
      announce();
    });
    fading = vt;
    var done = function () { if (fading === vt) { fading = null; html.removeAttribute('data-theme-changing'); } };
    vt.finished.then(done, done);
    return vt.updateCallbackDone.catch(function () { /* applied anyway */ });
  }

  function systemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function announce() {
    var ev;
    try {
      ev = new CustomEvent('webzicon:theme-change', {
        detail: { theme: current(), preference: preference(), motion: currentMotion(), font: currentFont(), fontSize: currentFontSize(), density: currentDensity() },
      });
    } catch (e) { return; /* very old browsers: no event, nothing breaks */ }
    document.dispatchEvent(ev);
  }

  function set(theme, options) {
    /* 'system' forgets the explicit choice and follows the OS again */
    if (theme === 'system') {
      try { localStorage.removeItem(KEY); } catch (e) { /* private mode */ }
      return change(systemTheme(), options);
    }
    /* built-ins plus custom brand themes (lowercase, digits, hyphens) */
    if (!/^[a-z][a-z0-9-]*$/.test(theme || '')) return Promise.resolve();
    try { localStorage.setItem(KEY, theme); } catch (e) { /* private mode */ }
    return change(theme, options);
  }

  function current() {
    /* during a cross-fade, the theme on its way in */
    return pending || html.getAttribute('data-theme') || 'light';
  }

  function preference() {
    var choice = stored();
    return choice && /^[a-z][a-z0-9-]*$/.test(choice) && choice !== 'system' ? choice : 'system';
  }

  function toggle(options) {
    return set(current() === 'dark' ? 'light' : 'dark', options);
  }

  /* ----- Accent preference ----- */
  /* Orthogonal to the theme: this only re-points the primary color, so it
     is stored and applied separately and the two never need to agree. */

  var ACCENT_KEY = 'webzicon-ui-accent';
  var ACCENTS = ['blue', 'indigo', 'violet', 'teal', 'green', 'rose'];

  function applyAccent(accent) {
    if (accent === 'blue') html.removeAttribute('data-accent');
    else html.setAttribute('data-accent', accent);
  }

  function setAccent(accent) {
    /* built-ins plus any custom [data-accent="…"] block you define */
    if (!/^[a-z][a-z0-9-]*$/.test(accent || '')) return;
    try { localStorage.setItem(ACCENT_KEY, accent); } catch (e) { /* private mode */ }
    applyAccent(accent);
  }

  function currentAccent() {
    return html.getAttribute('data-accent') || 'blue';
  }

  /* ----- Style preference ----- */
  /* The third axis. It changes appearance only, so it needs no coordination
     with the theme or the accent and can be set independently of both. */

  var STYLE_KEY = 'webzicon-ui-style';
  var STYLES = ['default', 'sharp', 'soft', 'square'];

  function applyStyle(style) {
    if (style === 'default') html.removeAttribute('data-style');
    else html.setAttribute('data-style', style);
  }

  function setStyle(style) {
    /* built-ins plus any custom [data-style="…"] block you define */
    if (!/^[a-z][a-z0-9-]*$/.test(style || '')) return;
    try { localStorage.setItem(STYLE_KEY, style); } catch (e) { /* private mode */ }
    applyStyle(style);
  }

  function currentStyle() {
    return html.getAttribute('data-style') || 'default';
  }

  /* ----- Button recipe ----- */
  /* How buttons are constructed, as opposed to which button a thing is.
     Separate from the style axis because a recipe changes color. */

  var RECIPE_KEY = 'webzicon-ui-recipe';
  var RECIPES = ['flat', 'raised', 'bevel', 'tinted'];

  function applyRecipe(recipe) {
    if (recipe === 'flat') html.removeAttribute('data-recipe');
    else html.setAttribute('data-recipe', recipe);
  }

  function setRecipe(recipe) {
    /* built-ins plus any custom [data-recipe="…"] block you define */
    if (!/^[a-z][a-z0-9-]*$/.test(recipe || '')) return;
    try { localStorage.setItem(RECIPE_KEY, recipe); } catch (e) { /* private mode */ }
    applyRecipe(recipe);
  }

  function currentRecipe() {
    return html.getAttribute('data-recipe') || 'flat';
  }

  /* ----- Motion preference ----- */
  /* 'system' follows prefers-reduced-motion through the stylesheet; 'full'
     and 'reduced' override it. The CSS zeroes the motion tokens either way. */

  var MOTION_KEY = 'webzicon-ui-motion';
  var MOTIONS = ['system', 'full', 'reduced'];

  function applyMotion(motion) {
    if (motion === 'system') html.removeAttribute('data-motion');
    else html.setAttribute('data-motion', motion);
  }

  function setMotion(motion) {
    if (MOTIONS.indexOf(motion) === -1) return;
    try {
      if (motion === 'system') localStorage.removeItem(MOTION_KEY);
      else localStorage.setItem(MOTION_KEY, motion);
    } catch (e) { /* private mode */ }
    applyMotion(motion);
    announce();
  }

  function currentMotion() {
    return html.getAttribute('data-motion') || 'system';
  }

  /* ----- Font-size preference ----- */

  var FS_KEY = 'webzicon-ui-font-size';
  var FONT_SIZES = ['normal', 'large', 'xl'];

  function applyFontSize(size) {
    if (size === 'normal') html.removeAttribute('data-font-size');
    else html.setAttribute('data-font-size', size);
  }

  function setFontSize(size) {
    if (FONT_SIZES.indexOf(size) === -1) return;
    try { localStorage.setItem(FS_KEY, size); } catch (e) { /* private mode */ }
    applyFontSize(size);
    announce();
  }

  function currentFontSize() {
    return html.getAttribute('data-font-size') || 'normal';
  }

  /* ----- Reading-font preference ----- */

  var FONT_KEY = 'webzicon-ui-font';
  var FONTS = ['system', 'serif', 'hyperlegible'];
  var NAME = /^[a-z][a-z0-9-]*$/;

  /* Atkinson Hyperlegible Next (SIL Open Font License), one variable file
     per subset and style. Registered faces download only when text on the
     page uses them, so the extended Latin and italic files cost nothing
     until they are needed. */
  var LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
  var LATIN_EXT = 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF';
  var FILES = {
    hyperlegible: {
      family: 'Atkinson Hyperlegible Next',
      faces: [
        ['atkinson-hyperlegible-next.woff2', 'normal', LATIN],
        ['atkinson-hyperlegible-next-latin-ext.woff2', 'normal', LATIN_EXT],
        ['atkinson-hyperlegible-next-italic.woff2', 'italic', LATIN],
        ['atkinson-hyperlegible-next-italic-latin-ext.woff2', 'italic', LATIN_EXT],
      ],
    },
  };
  var registered = {};

  function fontBase() {
    var set = SCRIPT && SCRIPT.getAttribute('data-font-base');
    if (set) return set.charAt(set.length - 1) === '/' ? set : set + '/';
    var src = SCRIPT && SCRIPT.src;
    return src ? src.replace(/[?#].*$/, '').replace(/[^/]*$/, '') + 'fonts/' : 'fonts/';
  }

  function loadFont(name) {
    var spec = FILES[name];
    if (!spec || registered[name] || typeof FontFace === 'undefined' || !document.fonts) return;
    registered[name] = true;
    var base = fontBase();
    spec.faces.forEach(function (f) {
      try {
        document.fonts.add(new FontFace(spec.family, 'url("' + base + f[0] + '") format("woff2")', {
          weight: '200 800', style: f[1], unicodeRange: f[2], display: 'swap',
        }));
      } catch (e) { /* a browser without FontFace descriptors keeps the system font */ }
    });
  }

  function applyFont(name) {
    if (name === 'system') html.removeAttribute('data-font');
    else html.setAttribute('data-font', name);
    loadFont(name);
  }

  function setFont(name) {
    /* built-ins plus any custom html[data-font="…"] block you define */
    if (!NAME.test(name || '')) return;
    try {
      if (name === 'system') localStorage.removeItem(FONT_KEY);
      else localStorage.setItem(FONT_KEY, name);
    } catch (e) { /* private mode */ }
    applyFont(name);
    announce();
  }

  function currentFont() {
    return html.getAttribute('data-font') || 'system';
  }

  /* ----- Density preference ----- */

  var DENSITY_KEY = 'webzicon-ui-density';
  var DENSITIES = ['comfortable', 'compact'];

  function applyDensity(density) {
    if (density === 'comfortable') html.removeAttribute('data-density');
    else html.setAttribute('data-density', density);
  }

  function setDensity(density) {
    if (DENSITIES.indexOf(density) === -1) return;
    try {
      if (density === 'comfortable') localStorage.removeItem(DENSITY_KEY);
      else localStorage.setItem(DENSITY_KEY, density);
    } catch (e) { /* private mode */ }
    applyDensity(density);
    announce();
  }

  function currentDensity() {
    return html.getAttribute('data-density') || 'comfortable';
  }

  /* Initial theme: explicit choice wins, otherwise the OS preference. */
  var choice = stored();
  if (choice && /^[a-z][a-z0-9-]*$/.test(choice)) {
    apply(choice);
  } else {
    apply(systemTheme());
  }

  try {
    var fs = localStorage.getItem(FS_KEY);
    if (fs && FONT_SIZES.indexOf(fs) !== -1) applyFontSize(fs);
  } catch (e) { /* private mode */ }

  try {
    var fo = localStorage.getItem(FONT_KEY);
    if (fo && NAME.test(fo)) applyFont(fo);
  } catch (e) { /* private mode */ }
  /* a data-font the page's own markup sets needs its file too */
  loadFont(currentFont());

  try {
    var de = localStorage.getItem(DENSITY_KEY);
    if (de && DENSITIES.indexOf(de) !== -1) applyDensity(de);
  } catch (e) { /* private mode */ }

  try {
    var ac = localStorage.getItem(ACCENT_KEY);
    if (ac && /^[a-z][a-z0-9-]*$/.test(ac)) applyAccent(ac);
  } catch (e) { /* private mode */ }

  try {
    var st = localStorage.getItem(STYLE_KEY);
    if (st && /^[a-z][a-z0-9-]*$/.test(st)) applyStyle(st);
  } catch (e) { /* private mode */ }

  try {
    var rc = localStorage.getItem(RECIPE_KEY);
    if (rc && /^[a-z][a-z0-9-]*$/.test(rc)) applyRecipe(rc);
  } catch (e) { /* private mode */ }

  try {
    var mo = localStorage.getItem(MOTION_KEY);
    if (mo && MOTIONS.indexOf(mo) !== -1) applyMotion(mo);
  } catch (e) { /* private mode */ }

  /* Track OS preference changes only while the user has no explicit choice. */
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) {
      mq.addEventListener('change', function (e) {
        if (!stored()) {
          apply(e.matches ? 'dark' : 'light');
          announce();
        }
      });
    }
  }

  window.WebziconTheme = {
    set: set,
    toggle: toggle,
    current: current,
    preference: preference,
    themes: THEMES.slice(),
    setMotion: setMotion,
    currentMotion: currentMotion,
    motions: MOTIONS.slice(),
    setAccent: setAccent,
    currentAccent: currentAccent,
    accents: ACCENTS.slice(),
    setStyle: setStyle,
    currentStyle: currentStyle,
    styles: STYLES.slice(),
    setRecipe: setRecipe,
    currentRecipe: currentRecipe,
    recipes: RECIPES.slice(),
    setFontSize: setFontSize,
    currentFontSize: currentFontSize,
    fontSizes: FONT_SIZES.slice(),
    setFont: setFont,
    currentFont: currentFont,
    fonts: FONTS.slice(),
    loadFont: loadFont,
    setDensity: setDensity,
    currentDensity: currentDensity,
    densities: DENSITIES.slice(),
  };
})();
