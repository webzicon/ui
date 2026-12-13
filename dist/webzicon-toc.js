/*! Webzicon In-Page Nav (progress-nav scrollspy) v1.0.0 — standalone build
 *  Generated from webzicon-ui.js by build/standalone.mjs — do not edit.
 *  MIT License. https://github.com/webzicon/ui */
(function () {
  'use strict';

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /* Reduced motion, as the stylesheet decides it: the in-app motion switch
     (data-motion on <html>, set by theme.js) wins, and otherwise the system
     setting. CSS cannot reach a scroll or a count that script drives, so the
     script asks here. Defined inside the In-Page Nav's slice because the
     standalone build of that component needs it too. */
  function motionReduced() {
    var choice = document.documentElement.getAttribute('data-motion');
    if (choice === 'reduced') return true;
    if (choice === 'full') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* ==========  IN-PAGE NAV (progress-nav scrollspy TOC)  ========== */
  /* <nav class="toc-nav" data-toc data-toc-for="#content" aria-label="On this page"></nav>
     Builds a table of contents from the target's headings and tracks the
     reading position with an animated SVG progress indicator. Handles
     nested scroll containers (App Shell workspaces included) and plain
     window scrolling. Options (attributes or WebziconUI.toc.init opts):
       data-toc-for        content container selector (default 'main')
       data-toc-headings   heading selector (default 'h2, h3')
       data-toc-title      header text ('' hides the header; default 'On this page')
       data-toc-progress   show reading-progress percentage
       data-toc-hash       keep the URL hash on the current section
       data-toc-offset     reading-line offset in px (default 80)
       data-toc-collapse   (opts.collapse) fold the list behind an "On this page" button
                           at any width (inside .toc-layout it folds by
                           itself once the layout stacks)
     JS-only opts: items [{id,text,level}] to skip extraction, gradient
     [color, ...] for a gradient indicator (any CSS color, var() included,
     so it can follow the theme). Instance: nav.wzToc =
     { refresh, destroy, element }. Events (bubble from the nav):
     webzicon:toc-change {activeIds, items}, webzicon:toc-navigate {id, item}
     on link click, webzicon:toc-progress {percent} when the reading
     percentage changes (progress mode only). */

  function tocSlug(text) {
    return text.toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-')
      .replace(/-+/g, '-').replace(/^-|-$/g, '') || 'section';
  }

  function tocExtract(container, selector) {
    var items = [];
    var used = {};
    container.querySelectorAll(selector).forEach(function (h) {
      var m = h.tagName.toLowerCase().match(/^h(\d)$/);
      if (!m) return;
      var text = (h.textContent || '').trim();
      if (!text) return;
      var id = h.id || tocSlug(text);
      var base = id;
      var n = 1;
      /* a generated id must be unique in the whole document, not just
         among the headings — a wrapper <section id="accordion"> would
         otherwise be what #accordion resolves to, and it spans the page */
      function taken(candidate) {
        if (used[candidate]) return true;
        var other = document.getElementById(candidate);
        return !!other && other !== h;
      }
      while (!h.id && taken(id)) { id = base + '-' + n; n++; }
      used[id] = true;
      if (!h.id) h.id = id;
      items.push({ id: id, text: text, level: parseInt(m[1], 10) });
    });
    return items;
  }

  function tocScrollParent(elem) {
    var parent = elem && elem.parentElement;
    while (parent) {
      var style = window.getComputedStyle(parent);
      var overflow = style.overflow + style.overflowY;
      if (overflow.indexOf('auto') !== -1 || overflow.indexOf('scroll') !== -1) return parent;
      parent = parent.parentElement;
    }
    return null;
  }

  var tocUid = 0;

  function tocInit(nav, opts) {
    if (nav.wzToc) return nav.wzToc;
    opts = opts || {};
    var contentSel = opts.contentSelector || nav.getAttribute('data-toc-for') || 'main';
    var headingSel = opts.headingSelector || nav.getAttribute('data-toc-headings') || 'h2, h3';
    var title = opts.title !== undefined ? opts.title
      : (nav.hasAttribute('data-toc-title') ? nav.getAttribute('data-toc-title') : 'On this page');
    var showProgress = opts.showProgress !== undefined ? opts.showProgress : nav.hasAttribute('data-toc-progress');
    var updateHash = opts.updateHash !== undefined ? opts.updateHash : nav.hasAttribute('data-toc-hash');
    var offset = opts.offset !== undefined ? opts.offset
      : parseInt(nav.getAttribute('data-toc-offset') || '80', 10);
    var gradient = opts.gradient;
    var viewportThreshold = opts.viewportThreshold || 0.8;
    var velocityThreshold = opts.velocityThreshold || 2;

    var content = document.querySelector(contentSel);
    if (!content) return null;
    var items = (opts.items && opts.items.length) ? opts.items : tocExtract(content, headingSel);

    nav.classList.add('toc-nav');
    if (opts.collapse) nav.setAttribute('data-toc-collapse', '');
    if (!nav.getAttribute('aria-label')) nav.setAttribute('aria-label', 'Table of contents');
    while (nav.firstChild) nav.removeChild(nav.firstChild);
    if (!items.length) {
      nav.wzToc = { refresh: function () {}, destroy: function () {}, element: nav };
      return nav.wzToc;
    }

    /* ----- build the DOM ----- */
    var progressEl = null;
    var tocId = 'wz-toc-' + (++tocUid);
    var header = el('div', title ? 'toc-header' : 'toc-header toc-header-bare');
    /* shown only while the nav is folded (a narrow .toc-layout, or
       data-toc-collapse); CSS keeps it out of the way otherwise */
    var toggle = el('button', 'toc-toggle', title || 'On this page');
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', tocId + '-body');
    header.appendChild(toggle);
    if (title) {
      header.appendChild(el('h2', 'toc-title', title));
      if (showProgress) {
        progressEl = el('span', 'toc-progress', '0%');
        progressEl.setAttribute('role', 'status');
        progressEl.setAttribute('aria-label', 'Reading progress');
        header.appendChild(progressEl);
      }
    }
    nav.appendChild(header);

    var body = el('div', 'toc-body');
    body.id = tocId + '-body';
    var svgNS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'toc-svg');
    svg.setAttribute('aria-hidden', 'true');
    var indicatorStroke = '';
    if (gradient && gradient.length > 1) {
      var gradId = tocId + '-grad';
      var defs = document.createElementNS(svgNS, 'defs');
      var lg = document.createElementNS(svgNS, 'linearGradient');
      lg.setAttribute('id', gradId);
      lg.setAttribute('x1', '0%');
      lg.setAttribute('y1', '0%');
      lg.setAttribute('x2', '0%');
      lg.setAttribute('y2', '100%');
      gradient.forEach(function (color, i) {
        var stop = document.createElementNS(svgNS, 'stop');
        stop.setAttribute('offset', ((i / (gradient.length - 1)) * 100) + '%');
        stop.style.stopColor = color;
        lg.appendChild(stop);
      });
      defs.appendChild(lg);
      svg.appendChild(defs);
      indicatorStroke = 'url(#' + gradId + ')';
    }
    var track = document.createElementNS(svgNS, 'path');
    track.setAttribute('class', 'toc-track');
    track.setAttribute('fill', 'none');
    track.setAttribute('stroke-linecap', 'round');
    var indicator = document.createElementNS(svgNS, 'path');
    indicator.setAttribute('class', 'toc-indicator');
    indicator.setAttribute('fill', 'none');
    indicator.setAttribute('stroke-linecap', 'round');
    if (indicatorStroke) indicator.style.stroke = indicatorStroke;
    svg.appendChild(track);
    svg.appendChild(indicator);
    body.appendChild(svg);

    var linksWrap = el('div', 'toc-links');
    var rootList = el('ul', 'toc-list');
    var linkById = {};
    var listStack = [{ level: 0, list: rootList }];
    items.forEach(function (item) {
      while (listStack.length > 1 && listStack[listStack.length - 1].level >= item.level) listStack.pop();
      var li = el('li', 'toc-item');
      var a = el('a', 'toc-link toc-level-' + item.level, item.text);
      a.href = '#' + item.id;
      a.setAttribute('data-toc-id', item.id);
      li.appendChild(a);
      listStack[listStack.length - 1].list.appendChild(li);
      var sub = el('ul', 'toc-list toc-list-nested');
      li.appendChild(sub);
      listStack.push({ level: item.level, list: sub });
      linkById[item.id] = a;
    });
    linksWrap.appendChild(rootList);
    /* drop the empty nested lists left by the builder */
    linksWrap.querySelectorAll('.toc-list-nested').forEach(function (ul) {
      if (!ul.children.length) ul.parentNode.removeChild(ul);
    });
    body.appendChild(linksWrap);
    nav.appendChild(body);

    /* ----- scroll plumbing (element scroller or window fallback) ----- */
    var scroller = tocScrollParent(document.getElementById(items[0].id));
    var scrollTarget = scroller || window;
    function scrollTop() { return scroller ? scroller.scrollTop : window.scrollY; }
    function scrollerRect() {
      return scroller ? scroller.getBoundingClientRect()
        : { top: 0, height: window.innerHeight };
    }
    function scrollMetrics() {
      var e = scroller || document.documentElement;
      return { max: e.scrollHeight - e.clientHeight, top: scrollTop() };
    }

    /* ----- cached link positions + SVG path ----- */
    var positions = null;
    function measure() {
      var listRect = rootList.getBoundingClientRect();
      positions = items.map(function (item) {
        var r = linkById[item.id].getBoundingClientRect();
        return { id: item.id, top: r.top - listRect.top, bottom: r.bottom - listRect.top };
      });
      if (!positions.length) return;
      var startY = positions[0].top;
      var endY = positions[positions.length - 1].bottom;
      var d = 'M 8 ' + startY + ' L 8 ' + endY;
      track.setAttribute('d', d);
      indicator.setAttribute('d', d);
    }

    /* ----- the update loop ----- */
    var lastActiveIds = '';
    var lastPct = -1;
    var lastTop = 0;
    var lastTime = 0;
    var fast = false;
    var settleTimer = null;
    var ticking = false;

    function update() {
      ticking = false;
      if (!positions) measure();

      /* velocity: disable indicator transitions while scrolling fast, so
         the segment tracks in real time instead of easing behind */
      var top = scrollTop();
      var now = performance.now();
      var velocity = (now - lastTime) > 0 ? Math.abs(top - lastTop) / (now - lastTime) : 0;
      var isFast = velocity > velocityThreshold;
      if (isFast && !fast) indicator.style.transition = 'none';
      fast = isFast;
      lastTop = top;
      lastTime = now;
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(function () { indicator.style.transition = ''; fast = false; }, 150);

      /* which sections are visible */
      var rect = scrollerRect();
      var active = [];
      items.forEach(function (item) {
        var h = document.getElementById(item.id);
        if (!h) return;
        var r = h.getBoundingClientRect();
        var hTop = r.top - rect.top;
        if (hTop < rect.height * viewportThreshold && (r.bottom - rect.top) > -offset) active.push(item);
      });
      if (!active.length) {
        /* nothing on screen: the nearest section above the viewport */
        var closest = null;
        var best = Infinity;
        items.forEach(function (item) {
          var h = document.getElementById(item.id);
          if (!h) return;
          var hTop = h.getBoundingClientRect().top - rect.top;
          if (hTop < 0 && -hTop < best) { best = -hTop; closest = item; }
        });
        active.push(closest || items[0]);
      }
      /* at the very bottom the reader is looking at the last section even
         when its heading sits below the reading line (short last section) */
      var atEnd = scrollMetrics();
      if (atEnd.max > 0 && atEnd.top >= atEnd.max - 1) {
        var lastItem = items[items.length - 1];
        if (active.indexOf(lastItem) === -1) active.push(lastItem);
      }

      var ids = active.map(function (i) { return i.id; });
      var idsStr = ids.join(',');
      if (idsStr !== lastActiveIds) {
        lastActiveIds = idsStr;

        items.forEach(function (item) {
          var on = ids.indexOf(item.id) !== -1;
          if (on) linkById[item.id].setAttribute('aria-current', 'location');
          else linkById[item.id].removeAttribute('aria-current');
        });

        /* slide the indicator segment over the active range */
        var byId = {};
        positions.forEach(function (p) { byId[p.id] = p; });
        var first = byId[ids[0]];
        var last = byId[ids[ids.length - 1]];
        if (first && last && positions.length) {
          var startY = positions[0].top;
          var totalLen = positions[positions.length - 1].bottom - startY;
          indicator.style.strokeDasharray = (last.bottom - first.top) + ' ' + totalLen;
          indicator.style.strokeDashoffset = String(-(first.top - startY));
        }

        /* keep the active range visible when the TOC itself scrolls; a
           scroller that also holds the content is the page around both, and
           moving it would yank the reader away (it is not the nav's own) */
        var tocScroller = tocScrollParent(linksWrap);
        if (tocScroller && tocScroller.contains(content)) tocScroller = null;
        if (tocScroller && first && last) {
          var m = scrollMetrics();
          if (m.top <= 0) tocScroller.scrollTop = 0;
          else if (m.top >= m.max - 1) tocScroller.scrollTop = tocScroller.scrollHeight;
          else {
            var tr = tocScroller.getBoundingClientRect();
            var fr = linkById[ids[0]].getBoundingClientRect();
            var lr = linkById[ids[ids.length - 1]].getBoundingClientRect();
            if (fr.top < tr.top + 20) tocScroller.scrollTop += fr.top - tr.top - 20;
            else if (lr.bottom > tr.bottom - 20) tocScroller.scrollTop += lr.bottom - tr.bottom + 20;
          }
        }

        if (updateHash) window.history.replaceState(null, '', '#' + ids[0]);
        nav.dispatchEvent(new CustomEvent('webzicon:toc-change', {
          bubbles: true,
          detail: { activeIds: ids, items: items },
        }));
      }

      if (progressEl) {
        var pm = scrollMetrics();
        var pct = pm.max > 0 ? Math.min(100, Math.max(0, Math.round((pm.top / pm.max) * 100))) : 100;
        if (pct !== lastPct) {
          lastPct = pct;
          progressEl.textContent = pct + '%';
          nav.dispatchEvent(new CustomEvent('webzicon:toc-progress', { bubbles: true, detail: { percent: pct } }));
        }
      }
    }

    function onScroll() {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    }

    var resizeTimer = null;
    function onResize() {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { positions = null; lastActiveIds = ''; update(); }, 100);
    }

    /* folding: the button opens and closes the list while it is shown */
    function folded() { return window.getComputedStyle(toggle).display !== 'none'; }
    function setOpen(open) {
      nav.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      positions = null;
      lastActiveIds = '';
      update();
    }
    toggle.addEventListener('click', function () {
      /* Safari leaves focus on <body> when a button is clicked, and the
         Escape that folds the list is heard inside the nav */
      if (document.activeElement !== toggle) toggle.focus({ preventScroll: true });
      setOpen(!nav.classList.contains('is-open'));
    });
    nav.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && folded() && nav.classList.contains('is-open')) {
        setOpen(false);
        toggle.focus();
      }
    });

    /* click: smooth-scroll and hand focus to the heading */
    nav.addEventListener('click', function (e) {
      var a = e.target.closest('.toc-link');
      if (!a) return;
      e.preventDefault();
      if (folded()) setOpen(false);
      var id = a.getAttribute('data-toc-id');
      var h = document.getElementById(id);
      if (!h) return;
      if (scroller) {
        var cr = scroller.getBoundingClientRect();
        scroller.scrollTo({
          top: Math.max(0, scroller.scrollTop + h.getBoundingClientRect().top - cr.top - offset),
          behavior: motionReduced() ? 'auto' : 'smooth',
        });
      } else {
        window.scrollTo({
          top: Math.max(0, window.scrollY + h.getBoundingClientRect().top - offset),
          behavior: motionReduced() ? 'auto' : 'smooth',
        });
      }
      h.setAttribute('tabindex', '-1');
      h.focus({ preventScroll: true });
      /* restore natural tab order once focus moves on — removing tabindex
         while still focused blurs the heading in Chromium */
      h.addEventListener('blur', function () { h.removeAttribute('tabindex'); }, { once: true });
      if (updateHash) window.history.replaceState(null, '', '#' + id);
      nav.dispatchEvent(new CustomEvent('webzicon:toc-navigate', {
        bubbles: true,
        detail: { id: id, item: items.filter(function (i) { return i.id === id; })[0] || null },
      }));
    });

    /* plain listeners here, not listen(): this block is also sliced into the
       standalone dist build, and destroy() reaches it through nav.wzToc.destroy */
    scrollTarget.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    /* a layout can change width without the window doing so (a stacking
       .toc-layout, a resized panel), and the list positions move with it */
    var sizeWatch = window.ResizeObserver ? new ResizeObserver(onResize) : null;
    if (sizeWatch) { sizeWatch.observe(nav); sizeWatch.observe(content); }
    measure();
    update();

    function unhook() {
      scrollTarget.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (sizeWatch) sizeWatch.disconnect();
    }

    nav.wzToc = {
      element: nav,
      refresh: function () {
        unhook();
        nav.wzToc = null;
        tocInit(nav, opts);
      },
      destroy: function () {
        unhook();
        if (settleTimer) clearTimeout(settleTimer);
        while (nav.firstChild) nav.removeChild(nav.firstChild);
        nav.wzToc = null;
      },
    };
    return nav.wzToc;
  }

  

  var api = {
    version: '1.0.0',
    init: tocInit,
    extract: tocExtract,
  };
  window.WebziconToc = api;
  /* inside the library, register as its toc component if that slot is empty */
  if (window.WebziconUI && !window.WebziconUI.toc) window.WebziconUI.toc = { init: tocInit };

  function boot() {
    document.querySelectorAll('[data-toc]').forEach(function (nav) { if (!nav.wzToc) tocInit(nav); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
