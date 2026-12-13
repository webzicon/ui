/*  ============================================================
 *  Webzicon UI — site.js
 *  ============================================================
 *  Shared chrome for the pages outside the documentation SPA:
 *  the landing page and the component showcase.
 *
 *  GENERATED FILE — do not edit directly.
 *  Source of truth:  docs/src/site.js + tokens/accents.json
 *  Rebuild with:     npm run build
 *
 *  It renders the accent picker into any [data-accent-picker]
 *  element and keeps every accent control on the page in step
 *  (the theme switch is the library's own, which keeps itself in
 *  step). The accent list is generated from tokens/accents.json
 *  rather than written out here, so the picker cannot fall behind
 *  the accents the stylesheet actually ships — which is the same
 *  reason the swatch colors name a palette step rather than a
 *  hex value.
 *  ============================================================ */

(function () {
  'use strict';

  var ACCENTS = [
  {
    "name": "blue",
    "label": "Blue",
    "step": "600"
  },
  {
    "name": "indigo",
    "label": "Indigo",
    "step": "600"
  },
  {
    "name": "violet",
    "label": "Violet",
    "step": "600"
  },
  {
    "name": "teal",
    "label": "Teal",
    "step": "700"
  },
  {
    "name": "green",
    "label": "Green",
    "step": "700"
  },
  {
    "name": "rose",
    "label": "Rose",
    "step": "600"
  }
];

  var RECIPES = [
  {
    "name": "flat",
    "label": "Flat"
  },
  {
    "name": "raised",
    "label": "Raised"
  },
  {
    "name": "bevel",
    "label": "Bevel"
  },
  {
    "name": "tinted",
    "label": "Tinted"
  }
];

  /* The swatch is styled here rather than in a stylesheet because it is site
     chrome, not part of the library -- adding an undocumented class to
     components.css to decorate our own pages would be exactly the kind of
     drift the build gates exist to prevent. */
  function styleSwatch(el, background) {
    el.style.cssText = 'display:inline-block;width:0.875rem;height:0.875rem;'
      + 'border-radius:var(--radius-full);border:1px solid var(--border);flex-shrink:0;'
      + 'background:' + background + ';';
  }

  /* Build the picker with DOM methods rather than markup, so the accent list
     has exactly one definition and the pages carry none of it. */
  function buildPicker(host) {
    var menu = document.createElement('div');
    menu.className = 'menu';
    menu.setAttribute('data-menu', '');

    var trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'btn-icon btn-sm menu-trigger';
    trigger.setAttribute('data-tooltip-title', 'Accent color');
    trigger.setAttribute('aria-label', 'Accent color');
    var current = document.createElement('span');
    current.setAttribute('aria-hidden', 'true');
    styleSwatch(current, 'var(--color-primary)');
    trigger.appendChild(current);

    var list = document.createElement('div');
    list.className = 'menu-list hidden';
    list.setAttribute('role', 'menu');
    list.setAttribute('aria-label', 'Accent color');

    for (var i = 0; i < ACCENTS.length; i++) {
      var accent = ACCENTS[i];
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'menu-item';
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('aria-checked', 'false');
      item.setAttribute('data-set-accent', accent.name);

      var dot = document.createElement('span');
      dot.setAttribute('aria-hidden', 'true');
      styleSwatch(dot, 'var(--' + accent.name + '-' + accent.step + ')');
      item.appendChild(dot);

      var label = document.createElement('span');
      label.className = 'menu-label';
      label.textContent = accent.label;
      item.appendChild(label);

      list.appendChild(item);
    }

    menu.appendChild(trigger);
    menu.appendChild(list);
    host.appendChild(menu);
  }

  /* The button recipe picker: same menu component, no swatches -- a recipe is
     a construction choice rather than a color, so a label says more than a
     dot would. */
  function buildRecipePicker(host) {
    var menu = document.createElement('div');
    menu.className = 'menu';
    menu.setAttribute('data-menu', '');

    var trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'btn-icon btn-sm menu-trigger';
    trigger.setAttribute('data-tooltip-title', 'Button style');
    trigger.setAttribute('aria-label', 'Button style');
    var glyph = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    glyph.setAttribute('viewBox', '0 0 24 24');
    glyph.setAttribute('fill', 'none');
    glyph.setAttribute('stroke', 'currentColor');
    glyph.setAttribute('stroke-width', '1.5');
    glyph.setAttribute('aria-hidden', 'true');
    var rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', '3'); rect.setAttribute('y', '8');
    rect.setAttribute('width', '18'); rect.setAttribute('height', '8');
    rect.setAttribute('rx', '2');
    glyph.appendChild(rect);
    trigger.appendChild(glyph);

    var list = document.createElement('div');
    list.className = 'menu-list hidden';
    list.setAttribute('role', 'menu');
    list.setAttribute('aria-label', 'Button style');

    for (var i = 0; i < RECIPES.length; i++) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'menu-item';
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('aria-checked', 'false');
      item.setAttribute('data-set-recipe', RECIPES[i].name);
      var label = document.createElement('span');
      label.className = 'menu-label';
      label.textContent = RECIPES[i].label;
      item.appendChild(label);
      list.appendChild(item);
    }

    menu.appendChild(trigger);
    menu.appendChild(list);
    host.appendChild(menu);
  }

  function syncRecipes() {
    var current = window.WebziconTheme.currentRecipe();
    var controls = document.querySelectorAll('[data-set-recipe]');
    for (var i = 0; i < controls.length; i++) {
      controls[i].setAttribute('aria-checked',
        String(controls[i].getAttribute('data-set-recipe') === current));
    }
  }

  /* Every accent control on the page, wherever it came from: the generated
     picker, and any hand-written swatch the page carries of its own. */
  function syncAccents() {
    var current = window.WebziconTheme.currentAccent();
    var controls = document.querySelectorAll('[data-set-accent]');
    for (var i = 0; i < controls.length; i++) {
      var on = controls[i].getAttribute('data-set-accent') === current;
      /* a menu item is a radio, a swatch button is a toggle */
      var attr = controls[i].hasAttribute('aria-pressed') ? 'aria-pressed' : 'aria-checked';
      controls[i].setAttribute(attr, String(on));
    }
  }

  document.addEventListener('click', function (e) {
    var accent = e.target.closest ? e.target.closest('[data-set-accent]') : null;
    if (accent) {
      window.WebziconTheme.setAccent(accent.getAttribute('data-set-accent'));
      syncAccents();
      return;
    }
    var recipe = e.target.closest ? e.target.closest('[data-set-recipe]') : null;
    if (recipe) {
      window.WebziconTheme.setRecipe(recipe.getAttribute('data-set-recipe'));
      syncRecipes();
      return;
    }
  });

  function init() {
    var hosts = document.querySelectorAll('[data-accent-picker]');
    for (var i = 0; i < hosts.length; i++) {
      if (!hosts[i].querySelector('.menu')) buildPicker(hosts[i]);
    }
    var rHosts = document.querySelectorAll('[data-recipe-picker]');
    for (var j = 0; j < rHosts.length; j++) {
      if (!rHosts[j].querySelector('.menu')) buildRecipePicker(rHosts[j]);
    }
    /* The menu behavior comes from the library itself, so the picker is a
       demonstration of the component rather than a bespoke widget. */
    if (window.WebziconUI) window.WebziconUI.init(document);
    syncAccents();
    syncRecipes();
    initReveal();
    initPreviews();
  }

  /* Sections marked data-reveal fade in as they scroll into view. Only a page
     whose script runs hides them first, so without script everything shows.
     The transition reads the duration tokens, which reduced motion zeroes. */
  function initReveal() {
    var items = document.querySelectorAll('[data-reveal]');
    if (!items.length || !('IntersectionObserver' in window)) return;
    document.documentElement.classList.add('lp-motion');
    var observer = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (!entries[i].isIntersecting) continue;
        entries[i].target.classList.add('is-revealed');
        observer.unobserve(entries[i].target);
      }
    }, { rootMargin: '0px 0px -8% 0px' });
    for (var j = 0; j < items.length; j++) observer.observe(items[j]);
  }

  /* The templates gallery shows each template in a frame drawn at 1280 px and
     scaled to its card. The frames are the same site, so they also take this
     page's theme, accent, style, button style and motion whenever it changes. */
  var MIRRORED = ['data-theme', 'data-accent', 'data-style', 'data-recipe', 'data-motion'];

  function mirrorTheme(frame) {
    var doc;
    try { doc = frame.contentDocument; } catch (e) { return; }
    if (!doc || !doc.documentElement) return;
    var from = document.documentElement;
    for (var i = 0; i < MIRRORED.length; i++) {
      var value = from.getAttribute(MIRRORED[i]);
      if (value === null) doc.documentElement.removeAttribute(MIRRORED[i]);
      else doc.documentElement.setAttribute(MIRRORED[i], value);
    }
  }

  function initPreviews() {
    var hosts = document.querySelectorAll('[data-preview-frame]');
    if (!hosts.length) return;
    var frames = [];
    var scale = function (host) {
      host.style.setProperty('--preview-scale', String(host.clientWidth / 1280));
    };
    var ro = 'ResizeObserver' in window
      ? new ResizeObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) scale(entries[i].target);
      })
      : null;
    for (var i = 0; i < hosts.length; i++) {
      scale(hosts[i]);
      if (ro) ro.observe(hosts[i]);
      var frame = hosts[i].querySelector('iframe');
      if (!frame) continue;
      frames.push(frame);
      frame.addEventListener('load', function () { mirrorTheme(this); });
    }
    new MutationObserver(function () {
      for (var k = 0; k < frames.length; k++) mirrorTheme(frames[k]);
    }).observe(document.documentElement, { attributes: true, attributeFilter: MIRRORED });
  }

  /* ----------  Template zoom  ---------- */
  /* Opening a template from the gallery or the landing page grows its card's
     preview into the full page (a cross-document view transition; site.css
     names every template page tpl-zoom). Leaving, the clicked card's preview
     takes the same name; coming back from a template, its card takes it
     again, so the page shrinks into the card. Browsers without cross-
     document transitions simply load the page, and reduced motion skips the
     zoom. */
  var ZOOM = 'tpl-zoom';
  var CARD_LINKS = '.tpl-card-title a, .lp-tpl-card .card-title a';

  function pagePath(url) {
    try {
      return new URL(url, location.href).pathname.replace(/index\.html$/, '').replace(/\.html$/, '');
    } catch (e) { return null; }
  }

  function cardPreview(url) {
    var path = pagePath(url);
    var links = document.querySelectorAll(CARD_LINKS);
    for (var i = 0; i < links.length; i++) {
      if (pagePath(links[i].href) === path) {
        var card = links[i].closest('.tpl-card, .lp-tpl-card');
        return card && card.querySelector('[data-preview-frame]');
      }
    }
    return null;
  }

  function motionReduced() {
    var m = document.documentElement.getAttribute('data-motion');
    if (m === 'reduced') return true;
    if (m === 'full') return false;
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function nameFor(el, transition) {
    el.style.viewTransitionName = ZOOM;
    transition.finished.finally(function () { el.style.viewTransitionName = ''; });
  }

  /* leaving for a template: its card grows */
  window.addEventListener('pageswap', function (e) {
    if (!e.viewTransition || !e.activation || !e.activation.entry || motionReduced()) return;
    var preview = cardPreview(e.activation.entry.url);
    if (preview) nameFor(preview, e.viewTransition);
  });

  /* back from a template: the page shrinks into its card. pagereveal fires
     before the first render, so the pages with template cards (the gallery
     and the landing page) load this file in their head: from the end of the
     body, a slow device can render first and the listener would miss it. */
  window.addEventListener('pagereveal', function (e) {
    if (!e.viewTransition || motionReduced() || !window.navigation || !navigation.activation) return;
    var from = navigation.activation.from;
    var preview = from && from.url && cardPreview(from.url);
    if (preview) nameFor(preview, e.viewTransition);
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
