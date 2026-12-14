/*  ============================================================
 *  Webzicon UI v1.0.0 — webzicon-ui.js
 *  MIT License | https://github.com/webzicon/ui
 *  ============================================================
 *  Optional behavior layer for the interactive components in
 *  webzicon-ui.css. Dependency-free. Include before </body>:
 *
 *      <script src="webzicon-ui.js"></script>
 *
 *  It auto-initializes on DOMContentLoaded and follows the ARIA
 *  Authoring Practices Guide (APG) patterns:
 *
 *  MODAL (dialog pattern) — WebziconUI.modal.open(id) / close(id)
 *    - role="dialog", aria-modal, aria-labelledby set automatically
 *    - focus moves into the dialog ([data-autofocus] wins), Tab is
 *      trapped, Escape closes the top-most dialog, backdrop click
 *      closes (opt out with data-static on the backdrop), and focus
 *      returns to the element that opened it
 *
 *  DROPDOWN (listbox popup pattern) — markup: [data-dropdown] with
 *  .dropdown-trigger + .dropdown-menu > .dropdown-items > .dropdown-item
 *    - role="listbox"/"option" and aria-expanded/aria-selected managed
 *    - ArrowDown/Enter/Space open; arrows + Home/End move; Enter/Space
 *      select; Escape closes and refocuses the trigger; typing in an
 *      optional .dropdown-search input filters the options
 *    - selection dispatches a bubbling "webzicon:dropdown-change" CustomEvent
 *      with { value } on the [data-dropdown] element
 *
 *  TABS (tabs pattern, automatic activation) — .tab-nav/.pill-nav
 *    - role="tablist"/"tab", aria-selected, roving tabindex
 *    - ArrowLeft/ArrowRight/Home/End move and activate (mirrored in
 *      right-to-left text; Up/Down in a .tab-nav-vertical column), passing
 *      over disabled and aria-disabled tabs
 *    - a strip wider than its space keeps the chosen tab in view and is
 *      marked .is-more-start / .is-more-end where it has more
 *    - a button with data-tab-target="<panel-id>" toggles that panel
 *      (role="tabpanel", aria-labelledby, .hidden managed); without a
 *      target only the active state is managed
 *    - switching moves the panels with the indicator: data-tab-transition
 *      on the tab list is "slide" (default), "fade" or "none"; reduced
 *      motion makes it instant
 *  ============================================================ */

(function () {
  'use strict';

  /* Load guards. Without a DOM (server rendering, a test runner, a worker)
     there is nothing to enhance, so the script does nothing instead of
     throwing. Loaded a second time (two bundles, a hot reload, a stray
     second <script>), it keeps the first copy: a second one would bind
     every document listener again and initialize every component twice. */
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.WebziconUI) return;

  var FOCUSABLE =
    'a[href], button:not([disabled]), input:not([disabled]), ' +
    'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  var uid = 0;

  /* An attribute value used inside a selector. Values the app supplies
     (a menu radio group, a property grid group name) can hold quotes or
     backslashes, which would break the selector or match the wrong node. */
  function cssEsc(value) {
    value = String(value);
    if (window.CSS && CSS.escape) return CSS.escape(value);
    return value.replace(/["\\]/g, '\\$&');
  }

  /* ==========  LIFECYCLE REGISTRY  ========== */
  /* A component that reaches outside its own element — a document or window
     listener, an observer, a timer — registers the undo here. destroy(root)
     runs those undos for every initialized element in a subtree, so a
     framework that removes or re-renders DOM (Blazor, HTMX, Turbo) can take
     the library's behavior out with it instead of leaking it. Listeners on
     the component's own element need no entry: they go when the node goes. */
  var cleanups = typeof WeakMap === 'function' ? new WeakMap() : null;
  /* Runs fn now and whenever the field's disabled or readonly attribute
     changes, so a control's own buttons follow its field (the password
     toggle, the autocomplete's clear and caret, a tag's remove buttons, the
     number steppers). A field disabled by a disabled fieldset is read when
     the control is set up. */
  function watchLock(owner, field, fn) {
    fn();
    if (!window.MutationObserver) return;
    var watch = new MutationObserver(fn);
    watch.observe(field, { attributes: true, attributeFilter: ['disabled', 'readonly'] });
    onDestroy(owner, function () { watch.disconnect(); });
  }

  function onDestroy(el, fn) {
    if (!cleanups) return;
    var list = cleanups.get(el);
    if (!list) { list = []; cleanups.set(el, list); }
    list.push(fn);
  }
  /* A component whose script caches what it measured or rendered registers
     how to re-read it here. refresh(root) runs those for root and everything
     inside it: the call a framework makes after it changed a component's
     state or content itself (JS-07). The entries go with destroy(). */
  var refreshers = typeof WeakMap === 'function' ? new WeakMap() : null;
  function onRefresh(el, fn) {
    if (!refreshers) return;
    var list = refreshers.get(el);
    if (!list) { list = []; refreshers.set(el, list); }
    list.push(fn);
    onDestroy(el, function () { refreshers.delete(el); });
  }
  function refresh(root) {
    root = root || document;
    if (!refreshers) return root;
    var nodes = Array.prototype.slice.call(root.querySelectorAll('[data-wz-ready]'));
    if (root.nodeType === 1) nodes.unshift(root);
    nodes.forEach(function (n) {
      (refreshers.get(n) || []).forEach(function (fn) { try { fn(); } catch (err) { /* keep going */ } });
    });
    return root;
  }
  /* addEventListener on a shared target, undone when `el` is destroyed */
  function listen(el, target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    onDestroy(el, function () { target.removeEventListener(type, fn, opts); });
  }
  function ensureId(el, prefix) {
    if (!el.id) el.id = prefix + '-' + (++uid);
    return el.id;
  }
  /* aria-describedby is a list: a field's help or error text may already be
     in it, so the library adds and removes only its own id */
  function describedByAdd(el, id) {
    var ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
    if (ids.indexOf(id) === -1) ids.push(id);
    el.setAttribute('aria-describedby', ids.join(' '));
  }
  function describedByRemove(el, id) {
    var ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(function (x) { return x && x !== id; });
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  }

  function visible(el) {
    return !el.classList.contains('hidden') && el.offsetParent !== null;
  }

  /* Safari does not focus a button when it is clicked, so when a click
     opens a dialog, document.activeElement is still <body> and focus would
     return there on close. The last control pressed stands in for it. */
  var lastPressed = null;
  var lastPointerTarget = null;
  var lastPointerAt = 0;
  document.addEventListener('pointerdown', function (e) {
    lastPointerTarget = e.target;
    lastPointerAt = Date.now();
    lastPressed = (e.target.closest && e.target.closest('button, a[href], input, select, textarea, summary, [tabindex], [role="button"]')) || null;
  }, true);

  /* Did focus really leave container? For the same Safari reason, a click on
     a button inside an open popup moves focus to nothing (relatedTarget is
     null) rather than to the button, which a focusout handler would read as
     the person moving away, closing the popup before the click lands. A press
     inside the container that has just happened is not focus leaving. */
  function focusLeft(container, e) {
    if (e.relatedTarget) return !container.contains(e.relatedTarget);
    var pressedInside = lastPointerTarget && container.contains(lastPointerTarget) && Date.now() - lastPointerAt < 1000;
    return !pressedInside;
  }
  function activeOrPressed() {
    var active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement) return active;
    return lastPressed && lastPressed.isConnected ? lastPressed : active;
  }

  /* ==========  MODAL (APG dialog)  ========== */

  var modalStack = [];

  function resolveBackdrop(idOrEl) {
    return typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
  }

  function modalOpen(idOrEl, opener) {
    var backdrop = resolveBackdrop(idOrEl);
    if (!backdrop || !backdrop.classList.contains('hidden')) return;
    var modal = backdrop.querySelector('.modal, .drawer');
    if (!modal) return;
    /* reopened while its exit still plays: that exit is over, so the next
       close must not mistake it for one in progress and do nothing */
    backdrop.wzExit = null;

    if (!modal.hasAttribute('role')) modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    if (modal.tabIndex < 0 && !modal.hasAttribute('tabindex')) modal.tabIndex = -1;
    var title = modal.querySelector('.modal-title, .drawer-title');
    if (title && !modal.hasAttribute('aria-labelledby')) modal.setAttribute('aria-labelledby', ensureId(title, 'wz-modal-title'));
    var description = modal.querySelector('.modal-description');
    if (description && !modal.hasAttribute('aria-describedby')) {
      modal.setAttribute('aria-describedby', ensureId(description, 'wz-modal-desc'));
    }

    var entry = { backdrop: backdrop, opener: opener || activeOrPressed() };
    modalStack.push(entry);
    backdrop.classList.remove('hidden');
    lockScroll();

    var target = modal.querySelector('[data-autofocus]') || modal.querySelector(FOCUSABLE) || modal;
    target.focus();
    /* webzicon:modal-open or webzicon:drawer-open, bubbling from the
       backdrop, once the dialog shows and focus is inside it */
    var openDetail = { backdrop: backdrop, opener: entry.opener || null };
    if (backdrop.classList.contains('drawer-backdrop')) {
      backdrop.dispatchEvent(new CustomEvent('webzicon:drawer-open', { bubbles: true, detail: openDetail }));
    } else {
      backdrop.dispatchEvent(new CustomEvent('webzicon:modal-open', { bubbles: true, detail: openDetail }));
    }
  }

  /* The page behind an open dialog does not scroll. Hiding the page's
     scrollbar would widen the page and shift it sideways, so its gutter is
     kept (scrollbar-gutter on the root, or padding where that is missing),
     and whatever the author had set inline comes back on close. */
  var scrollLock = null;
  function lockScroll() {
    if (scrollLock) return;
    var html = document.documentElement;
    var body = document.body;
    var gap = window.innerWidth - html.clientWidth;
    scrollLock = { overflow: body.style.overflow, gutter: html.style.scrollbarGutter, padding: body.style.paddingInlineEnd };
    if (gap > 0) {
      if (window.CSS && CSS.supports('scrollbar-gutter: stable')) html.style.scrollbarGutter = 'stable';
      else body.style.paddingInlineEnd = (parseFloat(getComputedStyle(body).paddingInlineEnd) || 0) + gap + 'px';
    }
    body.style.overflow = 'hidden';
  }
  function unlockScroll() {
    if (!scrollLock) return;
    document.body.style.overflow = scrollLock.overflow;
    document.body.style.paddingInlineEnd = scrollLock.padding;
    document.documentElement.style.scrollbarGutter = scrollLock.gutter;
    scrollLock = null;
  }

  /* Resolves once el's exit transition has finished: at its transitionend,
     or after the longest transition it declares, whichever comes first, and
     at once when it declares none (reduced motion zeroes them). A framework
     awaits this before it removes the node, so the exit is seen. */
  function afterTransition(el) {
    return new Promise(function (resolve) {
      var cs = getComputedStyle(el);
      var toMs = function (t) { return (parseFloat(t) || 0) * (/ms\s*$/.test(t) ? 1 : 1000); };
      var delays = cs.transitionDelay.split(',');
      var longest = 0;
      cs.transitionDuration.split(',').forEach(function (d, i) {
        longest = Math.max(longest, toMs(d) + toMs(delays[i % delays.length]));
      });
      if (longest <= 1) { resolve(el); return; }
      var done = false;
      function finish(e) {
        if (done || (e && e.target !== el)) return;
        done = true;
        el.removeEventListener('transitionend', finish);
        resolve(el);
      }
      el.addEventListener('transitionend', finish);
      setTimeout(finish, longest + 50);
    });
  }

  /* Plays the dismissal fade on el and resolves when it is over, leaving
     the node in place: the call a framework makes before it unmounts a
     toast, popover, card or panel of its own. */
  function leave(el) {
    if (!el || !el.isConnected) return Promise.resolve(el);
    el.classList.add('is-dismissing');
    return afterTransition(el);
  }

  /* set by requestClose for the one call that follows: a close the person
     asked for, which the app may refuse (below) */
  var closeAsk = null;

  function modalClose(idOrEl) {
    var backdrop = resolveBackdrop(idOrEl);
    var ask = closeAsk;
    closeAsk = null;
    /* already closing (Escape, a backdrop click, data-modal-close): hand back
       the exit still playing, so a framework that calls close() before it
       unmounts still waits for the fade */
    if (backdrop && backdrop.wzExit) return backdrop.wzExit;
    if (!backdrop || backdrop.classList.contains('hidden')) return Promise.resolve(backdrop);
    if (ask) {
      var askDetail = { backdrop: backdrop, reason: ask.reason, trigger: ask.trigger };
      var asked = backdrop.classList.contains('drawer-backdrop')
        ? new CustomEvent('webzicon:drawer-before-close', { bubbles: true, cancelable: true, detail: askDetail })
        : new CustomEvent('webzicon:modal-before-close', { bubbles: true, cancelable: true, detail: askDetail });
      if (!backdrop.dispatchEvent(asked)) return Promise.resolve(backdrop);
    }
    backdrop.classList.add('hidden');
    var exited = afterTransition(backdrop);
    backdrop.wzExit = exited;
    exited.then(function () { if (backdrop.wzExit === exited) backdrop.wzExit = null; });

    for (var i = modalStack.length - 1; i >= 0; i--) {
      if (modalStack[i].backdrop === backdrop) {
        var opener = modalStack[i].opener;
        modalStack.splice(i, 1);
        if (opener && opener.focus) opener.focus();
        break;
      }
    }
    if (!modalStack.length) unlockScroll();
    /* however it closed, the dialog says so: webzicon:modal-close or
       webzicon:drawer-close, bubbling, with the exit to await in
       detail.exited. */
    var closeDetail = { backdrop: backdrop, exited: exited };
    if (backdrop.classList.contains('drawer-backdrop')) {
      backdrop.dispatchEvent(new CustomEvent('webzicon:drawer-close', { bubbles: true, detail: closeDetail }));
    } else {
      backdrop.dispatchEvent(new CustomEvent('webzicon:modal-close', { bubbles: true, detail: closeDetail }));
    }
    return exited;
  }

  /* A close the person asked for (Escape, a backdrop click, a
     data-modal-close control) first fires webzicon:modal-before-close or
     webzicon:drawer-before-close, cancelable, on the backdrop. An app with
     unsaved work calls preventDefault(), asks (WebziconUI.confirm), and then
     closes with WebziconUI.modal.close or drawer.close, which do not ask
     again. detail.reason is 'escape', 'backdrop' or 'button', and
     detail.trigger the control for 'button'. */
  function requestClose(backdrop, reason, trigger) {
    closeAsk = { reason: reason, trigger: trigger || null };
    modalClose(backdrop);
  }

  /* A dialog whose .modal or .drawer carries aria-busy="true" is in the
     middle of something (a confirm waiting on the server) and cannot be
     dismissed by Escape or a backdrop click until it is done. */
  function modalBusy(backdrop) {
    var panel = backdrop.querySelector('.modal, .drawer');
    return !!(panel && panel.getAttribute('aria-busy') === 'true');
  }

  function topModal() {
    return modalStack.length ? modalStack[modalStack.length - 1] : null;
  }

  /* Tab trap + Escape for the top-most open dialog. */
  document.addEventListener('keydown', function (e) {
    var top = topModal();
    if (!top) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      if (e === tooltipEscape) return; /* this press closed a tooltip */
      if (!modalBusy(top.backdrop)) requestClose(top.backdrop, 'escape');
      return;
    }
    if (e.key !== 'Tab') return;

    var modal = top.backdrop.querySelector('.modal, .drawer');
    var items = Array.prototype.filter.call(modal.querySelectorAll(FOCUSABLE), visible);
    if (!items.length) { e.preventDefault(); modal.focus(); return; }

    var first = items[0];
    var last = items[items.length - 1];
    var active = document.activeElement;

    if (e.shiftKey && (active === first || !modal.contains(active))) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && (active === last || !modal.contains(active))) {
      e.preventDefault(); first.focus();
    }
  });

  /* Backdrop click closes, unless the backdrop opts out with data-static. */
  document.addEventListener('click', function (e) {
    if (
      e.target.classList &&
      (e.target.classList.contains('modal-backdrop') || e.target.classList.contains('drawer-backdrop')) &&
      !e.target.classList.contains('hidden') &&
      !e.target.hasAttribute('data-static') &&
      !modalBusy(e.target)
    ) {
      requestClose(e.target, 'backdrop');
    }
  });

  /* Declarative open and close, for a server-rendered page with no script of
     its own: data-modal-open="id" on any control opens that modal or drawer,
     and data-modal-close closes the id it names, or else the one it sits in.
     "Or else" covers an id that matches nothing as well as no id, because
     React writes a bare attribute as data-modal-close="true".
     Delegated on the document, so markup a framework adds later works too. */
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    var opener = e.target.closest('[data-modal-open]');
    if (opener) {
      e.preventDefault();
      modalOpen(opener.getAttribute('data-modal-open'), opener);
      return;
    }
    var closer = e.target.closest('[data-modal-close]');
    if (!closer) return;
    var id = closer.getAttribute('data-modal-close');
    var backdrop = (id && document.getElementById(id)) || closer.closest('.modal-backdrop, .drawer-backdrop');
    if (backdrop) { e.preventDefault(); requestClose(backdrop, 'button', closer); }
  });

  /* ==========  TYPE-AHEAD  ========== */
  /* Shared by the dropdown and the tree: letters typed within half a second
     build a prefix, and one letter pressed again steps to the next item
     starting with it. Each list keeps its own seeker, made by typeAheader();
     calling it returns the item to move to, or null. */
  function typeAheader() {
    var typed = '';
    var typedAt = 0;
    return function (list, current, ch, labelOf) {
      var now = Date.now();
      typed = now - typedAt > 500 ? ch : typed + ch;
      typedAt = now;
      var at = list.indexOf(current);
      var same = typed.split('').every(function (c) { return c === typed[0]; });
      var prefix = same ? typed[0] : typed;
      var from = same ? at + 1 : Math.max(at, 0);
      for (var n = 0; n < list.length; n++) {
        var cand = list[(from + n) % list.length];
        if (labelOf(cand).toLowerCase().indexOf(prefix) === 0) return cand;
      }
      return null;
    };
  }
  function typeAheadKey(e) {
    return e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey;
  }

  /* ==========  DROPDOWN (APG listbox popup)  ========== */

  function ddParts(dropdown) {
    return {
      trigger: dropdown.querySelector('.dropdown-trigger'),
      menu: dropdown.querySelector('.dropdown-menu'),
      search: dropdown.querySelector('.dropdown-search input'),
      items: Array.prototype.slice.call(dropdown.querySelectorAll('.dropdown-item')),
    };
  }

  function ddClose(dropdown, refocus) {
    var p = ddParts(dropdown);
    if (!p.menu || p.menu.classList.contains('hidden')) return;
    popupHide(p.menu);
    p.menu.classList.add('hidden');
    p.trigger.setAttribute('aria-expanded', 'false');
    if (refocus) p.trigger.focus();
  }

  function ddCloseAll(except) {
    document.querySelectorAll('[data-dropdown]').forEach(function (d) {
      if (d !== except) ddClose(d, false);
    });
  }

  function ddOpen(dropdown) {
    var p = ddParts(dropdown);
    if (!p.menu) return;
    ddCloseAll(dropdown);
    p.menu.classList.remove('hidden');
    popupShow(p.menu, p.trigger, {
      matchWidth: true,
      away: function () { ddClose(dropdown, false); },
      returnTo: p.trigger,
    });
    p.trigger.setAttribute('aria-expanded', 'true');
    var target = p.search || dropdown.querySelector('.dropdown-item[aria-selected="true"]') || p.items[0];
    if (target) target.focus();
  }

  function ddSelect(item) {
    var dropdown = item.closest('[data-dropdown]');
    var p = ddParts(dropdown);

    /* the state is aria-selected */
    p.items.forEach(function (i) {
      i.setAttribute('aria-selected', i === item ? 'true' : 'false');
    });

    /* the item's own label when it has one (not its description), and its
       data-value as the stable key when it has one */
    var labelEl = item.querySelector('.dropdown-item-label');
    var text = (labelEl || item).textContent.trim();
    var value = item.hasAttribute('data-value') ? item.getAttribute('data-value') : text;

    /* the trigger shows the choice only through a .placeholder; an app that
       renders the trigger itself (an icon or a swatch beside the name) leaves
       .placeholder out and updates it from the event */
    var label = p.trigger.querySelector('.placeholder');
    if (label) {
      label.textContent = text;
      label.classList.add('is-chosen');
    }

    ddClose(dropdown, true);
    dropdown.dispatchEvent(
      new CustomEvent('webzicon:dropdown-change', { bubbles: true, detail: { value: value, label: text, item: item } })
    );
  }

  function ddLabel(item) {
    return (item.querySelector('.dropdown-item-label') || item).textContent.trim();
  }

  function ddMove(dropdown, from, dir) {
    var items = ddParts(dropdown).items.filter(visible);
    if (!items.length) return;
    var idx = items.indexOf(from);
    var next;
    if (dir === 'first') next = items[0];
    else if (dir === 'last') next = items[items.length - 1];
    else if (idx === -1) next = dir === 1 ? items[0] : items[items.length - 1];
    else next = items[Math.max(0, Math.min(items.length - 1, idx + dir))];
    next.focus();
  }

  function initDropdown(dropdown) {
    if (dropdown.hasAttribute('data-wz-ready')) return;
    dropdown.setAttribute('data-wz-ready', '');
    var p = ddParts(dropdown);
    if (!p.trigger || !p.menu) return;

    p.trigger.setAttribute('aria-haspopup', 'listbox');
    if (!p.trigger.hasAttribute('aria-expanded')) p.trigger.setAttribute('aria-expanded', 'false');
    p.trigger.setAttribute('aria-controls', ensureId(p.menu, 'wz-listbox'));
    popupInit(p.menu);
    var list = dropdown.querySelector('.dropdown-items') || p.menu;
    list.setAttribute('role', 'listbox');
    p.items.forEach(function (i) {
      i.setAttribute('role', 'option');
      i.tabIndex = -1;
      i.setAttribute('aria-selected', i.getAttribute('aria-selected') === 'true' ? 'true' : 'false');
    });
    /* an item marked selected in the markup is the current value, so the
       trigger shows it from the start, not the placeholder hint */
    var chosen = dropdown.querySelector('.dropdown-item[aria-selected="true"]');
    var shows = p.trigger.querySelector('.placeholder');
    if (chosen && shows) {
      shows.textContent = (chosen.querySelector('.dropdown-item-label') || chosen).textContent.trim();
      shows.classList.add('is-chosen');
    }

    p.trigger.addEventListener('click', function () {
      p.menu.classList.contains('hidden') ? ddOpen(dropdown) : ddClose(dropdown, false);
    });

    /* type-ahead: on an open list, a letter moves to the next item that
       starts with it; on the closed trigger of a list with no search box,
       it opens the list there */
    var seek = typeAheader();
    function seekFrom(current, e) {
      var hit = seek(ddParts(dropdown).items.filter(visible), current, e.key.toLowerCase(), ddLabel);
      if (hit) hit.focus();
    }

    p.trigger.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        ddOpen(dropdown);
      } else if (typeAheadKey(e) && !p.search && p.menu.classList.contains('hidden')) {
        e.preventDefault();
        ddOpen(dropdown);
        seekFrom(document.activeElement, e);
      }
    });

    dropdown.addEventListener('keydown', function (e) {
      var onItem = e.target.classList.contains('dropdown-item');
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation(); /* don't also close a containing modal */
        ddClose(dropdown, true);
      } else if (e.key === 'ArrowDown' && (onItem || e.target === p.search)) {
        e.preventDefault(); ddMove(dropdown, onItem ? e.target : null, onItem ? 1 : 'first');
      } else if (e.key === 'ArrowUp' && onItem) {
        e.preventDefault(); ddMove(dropdown, e.target, -1);
      } else if (e.key === 'Home' && onItem) {
        e.preventDefault(); ddMove(dropdown, e.target, 'first');
      } else if (e.key === 'End' && onItem) {
        e.preventDefault(); ddMove(dropdown, e.target, 'last');
      } else if ((e.key === 'Enter' || e.key === ' ') && onItem) {
        e.preventDefault(); ddSelect(e.target);
      } else if (onItem && typeAheadKey(e)) {
        e.preventDefault(); seekFrom(e.target, e);
      } else if (e.key === 'Tab') {
        ddClose(dropdown, false);
      }
    });

    dropdown.addEventListener('click', function (e) {
      var item = e.target.closest('.dropdown-item');
      if (item) ddSelect(item);
    });

    if (p.search) {
      p.search.addEventListener('input', function () {
        var q = p.search.value.trim().toLowerCase();
        p.items.forEach(function (i) {
          i.classList.toggle('hidden', q !== '' && i.textContent.toLowerCase().indexOf(q) === -1);
        });
      });
    }
  }

  /* Outside click closes every open dropdown. */
  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-dropdown]')) ddCloseAll(null);
  });

  /* ==========  SLIDING SELECTION INDICATOR  ========== */
  /* Tabs and segmented groups slide one indicator layer to the active item
     instead of repainting the item itself. The container gets --indicator-x
     and --indicator-w (unitless pixels), --indicator-radius (the item's
     corners) and .has-indicator; the stylesheet
     does the motion, so reduced motion makes it an instant move. */

  function indicatorSync(container) {
    var active = container.querySelector(container.wzIndicatorSel);
    if (!active || !active.offsetWidth) return;
    container.style.setProperty('--indicator-x', String(active.offsetLeft));
    container.style.setProperty('--indicator-w', String(active.offsetWidth));
    /* a choose-one group down a vertical toolbar slides up and down */
    container.style.setProperty('--indicator-y', String(active.offsetTop));
    container.style.setProperty('--indicator-h', String(active.offsetHeight));
    /* the indicator takes the active item's own corners, so a middle
       segment's highlight is square where it meets its neighbors and an
       end segment's is rounded only on the outside */
    var cs = window.getComputedStyle(active);
    container.style.setProperty('--indicator-radius', [cs.borderTopLeftRadius, cs.borderTopRightRadius,
      cs.borderBottomRightRadius, cs.borderBottomLeftRadius].join(' '));
    if (!container.classList.contains('has-indicator')) {
      /* the first placement lands in place rather than sliding from 0 */
      container.classList.add('has-indicator', 'is-indicator-static');
      void container.offsetWidth;
      window.requestAnimationFrame(function () {
        container.classList.remove('is-indicator-static');
      });
    }
  }

  /* Work that reads sizes waits until the setup in progress has finished.
     Reading a size makes the browser lay the page out on the spot, and any
     component set up after that point would then animate from its unset
     look to its first one on load (a code block's fold, a tree's branches,
     a rating's fill). A microtask still runs before the first paint. */
  function afterSetup(fn) {
    Promise.resolve().then(fn);
  }

  function indicatorInit(container, selector) {
    if (container.wzIndicatorSel) return;
    container.wzIndicatorSel = selector;
    afterSetup(function () { indicatorSync(container); });
    onRefresh(container, function () { indicatorSync(container); });
    /* hidden containers measure 0 until shown; fonts and resizes move items */
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function () { indicatorSync(container); });
      ro.observe(container);
      onDestroy(container, function () { ro.disconnect(); });
    }
    /* A framework that owns the markup (React, Blazor) marks the selection
       itself by setting aria-selected or aria-pressed on an item. Watching those attributes lets the indicator follow without the app
       calling anything (JS-07). Changes on the container itself are the
       indicator's own bookkeeping and are ignored. */
    if (window.MutationObserver) {
      var mo = new MutationObserver(function (records) {
        if (records.some(function (r) { return r.target !== container; })) indicatorSync(container);
      });
      mo.observe(container, { subtree: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'aria-pressed'] });
      onDestroy(container, function () { mo.disconnect(); });
    }
  }

  /* ==========  TABS (APG tabs, automatic activation)  ========== */

  function tabsOf(nav) {
    return Array.prototype.slice.call(nav.querySelectorAll('.tab-btn, .pill-btn'));
  }

  /* webzicon:tab-change on the tab list, once the selection has moved (not
     when the chosen tab was already selected) */
  function tabActivate(btn) {
    var moved = tabSelect(btn);
    btn.focus();
    if (moved) {
      moved.nav.dispatchEvent(new CustomEvent('webzicon:tab-change', { bubbles: true, detail: {
        tab: btn, panel: moved.panel, previous: moved.previous, previousPanel: moved.previousPanel
      } }));
    }
  }

  /* selects without moving focus; returns what moved, or null when the tab
     was already the selected one */
  function tabSelect(btn) {
    var nav = btn.closest('[role="tablist"]');
    var buttons = tabsOf(nav);
    var panelOf = function (b) {
      var id = b.getAttribute('data-tab-target');
      return id ? document.getElementById(id) : null;
    };
    /* the tab being left, read before the state moves */
    var from = buttons.filter(function (b) {
      return b !== btn && b.getAttribute('aria-selected') === 'true';
    })[0];
    var fromPanel = from && panelOf(from);
    var toPanel = panelOf(btn);
    var changed = btn.getAttribute('aria-selected') !== 'true';
    var animate = tabTransitionReady(nav, fromPanel, toPanel);
    /* measured before any panel changes, while the old one is where the
       reader sees it */
    var lifted = animate ? tabLift(fromPanel) : null;

    buttons.forEach(function (b) {
      var active = b === btn;
      b.setAttribute('aria-selected', active ? 'true' : 'false');
      b.tabIndex = active ? 0 : -1;
      var panel = panelOf(b);
      /* the panel being left stays shown while it fades; the transition
         hides it when it is done */
      if (panel && !(animate && panel === fromPanel)) panel.classList.toggle('hidden', !active);
    });
    if (nav.wzIndicatorSel) indicatorSync(nav);
    tabReveal(nav, btn, false);
    if (animate) {
      tabTransition(nav, fromPanel, toPanel, buttons.indexOf(btn) > buttons.indexOf(from) ? 1 : -1, lifted);
    }
    return changed ? { nav: nav, panel: toPanel || null, previous: from || null, previousPanel: fromPanel || null } : null;
  }

  /* ==========  TAB PANEL TRANSITION  ========== */
  /* A tab switch moves the content with the indicator: the panel being left
     fades out as it moves a short way off, and the new one fades in from the
     other side, over the same duration and easing as the indicator, so the
     two arrive together. Choosing a tab to the right brings the content in
     from the right, as if the tabs were a row of pages (mirrored in a
     right-to-left page). data-tab-transition on the tab list picks the
     style: "slide" (the default), "fade" (no movement) or "none" (instant).
     --tab-transition-distance sets how far it moves (16px). Reduced motion,
     from the system or data-motion on <html>, makes the switch instant.
     Only transform and opacity animate; the page height changes at once. */

  function tabMotionMs(nav) {
    var v = window.getComputedStyle(nav).getPropertyValue('--duration-base').trim();
    var n = parseFloat(v);
    if (isNaN(n)) return 200;
    return /ms$/.test(v) ? n : n * 1000;
  }

  function tabTransitionReady(nav, fromPanel, toPanel) {
    /* a switch already running ends first, so a quick second click starts
       from a settled page */
    if (nav.wzTabDone) nav.wzTabDone();
    if (!fromPanel || !toPanel || fromPanel === toPanel) return false;
    if (!fromPanel.animate || nav.getAttribute('data-tab-transition') === 'none') return false;
    if (motionReduced() || tabMotionMs(nav) <= 0) return false;
    /* nothing to move from when the old panel is not on screen */
    return !fromPanel.classList.contains('hidden') && fromPanel.offsetParent !== null;
  }

  /* Lift the old panel out of the layout where it stands, so the new one
     takes its place at once and nothing below jumps twice. Measuring before
     and after placing it works whatever its containing block is. Returns
     the inline values to restore, read and written through the style API
     so a strict style-src policy never blocks them. */
  var LIFT_PROPS = ['position', 'top', 'left', 'width', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'pointer-events'];
  function tabLift(fromPanel) {
    var before = fromPanel.getBoundingClientRect();
    var saved = LIFT_PROPS.map(function (p) {
      return [p, fromPanel.style.getPropertyValue(p), fromPanel.style.getPropertyPriority(p)];
    });
    fromPanel.style.position = 'absolute';
    fromPanel.style.top = '0px';
    fromPanel.style.left = '0px';
    fromPanel.style.width = before.width + 'px';
    fromPanel.style.margin = '0';
    fromPanel.style.pointerEvents = 'none';
    var placed = fromPanel.getBoundingClientRect();
    fromPanel.style.top = (before.top - placed.top) + 'px';
    fromPanel.style.left = (before.left - placed.left) + 'px';
    fromPanel.setAttribute('aria-hidden', 'true');
    return saved;
  }

  function tabTransition(nav, fromPanel, toPanel, dir, saved) {
    var cs = window.getComputedStyle(nav);
    var ms = tabMotionMs(nav);
    var ease = cs.getPropertyValue('--ease-out').trim() || 'ease-out';
    var fade = nav.getAttribute('data-tab-transition') === 'fade';
    var dist = fade ? 0 : (parseFloat(cs.getPropertyValue('--tab-transition-distance')) || 16);
    if (cs.direction === 'rtl') dir = -dir;

    /* the short slide must not widen the page for a moment */
    var clipped = [fromPanel.parentElement, toPanel.parentElement].filter(function (el, i, all) {
      return el && all.indexOf(el) === i;
    }).map(function (el) {
      var prev = el.style.overflowX;
      el.style.overflowX = 'clip';
      return { el: el, prev: prev };
    });

    var out = fromPanel.animate([
      { opacity: 1, transform: 'translateX(0)' },
      { opacity: 0, transform: 'translateX(' + (-dir * dist) + 'px)' },
    ], { duration: ms * 0.6, easing: ease, fill: 'forwards' });
    var into = toPanel.animate([
      { opacity: 0, transform: 'translateX(' + (dir * dist) + 'px)' },
      { opacity: 1, transform: 'translateX(0)' },
    ], { duration: ms, easing: ease, fill: 'backwards' });

    var done = false;
    function finish() {
      if (done) return;
      done = true;
      nav.wzTabDone = null;
      out.cancel();
      into.cancel();
      fromPanel.classList.add('hidden');
      saved.forEach(function (s) {
        if (s[1]) fromPanel.style.setProperty(s[0], s[1], s[2]);
        else fromPanel.style.removeProperty(s[0]);
      });
      fromPanel.removeAttribute('aria-hidden');
      clipped.forEach(function (c) { c.el.style.overflowX = c.prev; });
    }
    nav.wzTabDone = finish;
    into.onfinish = finish;
    into.oncancel = finish;
  }

  /* a tab that cannot be chosen yet: disabled, or aria-disabled so it can
     keep a tooltip saying why */
  function tabUsable(b) {
    return !b.disabled && b.getAttribute('aria-disabled') !== 'true';
  }

  /* .tab-nav-vertical stands in a column only while its layout is wide
     enough; the arrows follow what is on screen */
  function tabVertical(nav) {
    return window.getComputedStyle(nav).flexDirection === 'column';
  }
  function tabOrientation(nav) {
    if (tabVertical(nav)) nav.setAttribute('aria-orientation', 'vertical');
    else nav.removeAttribute('aria-orientation');
  }

  /* A strip wider than its space scrolls sideways. Keep the chosen tab in
     view with a little room past it, so the next one shows, and mark the
     ends that have more for the stylesheet's fade. Deltas are physical, so
     right-to-left needs nothing extra. */
  function tabReveal(nav, btn, instant) {
    if (!nav.classList.contains('tab-nav') || nav.scrollWidth <= nav.clientWidth + 1) return;
    var n = nav.getBoundingClientRect();
    var b = btn.getBoundingClientRect();
    var room = Math.min(40, Math.max(0, (n.width - b.width) / 2));
    var d = b.left < n.left + room ? b.left - n.left - room
      : b.right > n.right - room ? b.right - n.right + room : 0;
    if (Math.abs(d) < 1) return;
    if (nav.scrollBy && !instant && !motionReduced()) nav.scrollBy({ left: d, behavior: 'smooth' });
    else nav.scrollLeft += d;
  }
  function tabEdges(nav) {
    var max = nav.scrollWidth - nav.clientWidth;
    var x = Math.abs(nav.scrollLeft);
    nav.classList.toggle('is-more-start', max > 1 && x > 1);
    nav.classList.toggle('is-more-end', max > 1 && x < max - 1);
  }

  function initTablist(nav) {
    if (nav.hasAttribute('data-wz-ready')) return;
    nav.setAttribute('data-wz-ready', '');
    nav.setAttribute('role', 'tablist');

    var buttons = tabsOf(nav);
    var current = buttons.filter(function (b) {
      return b.getAttribute('aria-selected') === 'true';
    })[0] || buttons.filter(tabUsable)[0] || buttons[0];
    buttons.forEach(function (b) {
      b.setAttribute('role', 'tab');
      var active = b === current;
      b.setAttribute('aria-selected', active ? 'true' : 'false');
      b.tabIndex = active ? 0 : -1;
      var targetId = b.getAttribute('data-tab-target');
      var panel = targetId && document.getElementById(targetId);
      if (panel) {
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', ensureId(b, 'wz-tab'));
        if (!panel.hasAttribute('tabindex')) panel.tabIndex = 0;
        panel.classList.toggle('hidden', !active);
      }
    });

    if (nav.classList.contains('tab-nav')) indicatorInit(nav, '.tab-btn[aria-selected="true"]');

    nav.addEventListener('click', function (e) {
      var btn = e.target.closest('.tab-btn, .pill-btn');
      if (btn && tabUsable(btn)) tabActivate(btn);
    });

    nav.addEventListener('keydown', function (e) {
      var btn = e.target.closest('.tab-btn, .pill-btn');
      if (!btn) return;
      var all = tabsOf(nav);
      var usable = all.filter(tabUsable);
      if (!usable.length) return;
      /* steps from where focus is, even on a tab that cannot be chosen
         (an aria-disabled tab takes focus when pointed at or clicked) */
      var at = all.indexOf(btn);
      var step = function (d) {
        for (var k = 1; k <= all.length; k++) {
          var c = all[((at + d * k) % all.length + all.length) % all.length];
          if (tabUsable(c)) return c;
        }
        return null;
      };
      var vertical = tabVertical(nav);
      var rtl = window.getComputedStyle(nav).direction === 'rtl';
      var fwd = vertical ? 'ArrowDown' : rtl ? 'ArrowLeft' : 'ArrowRight';
      var back = vertical ? 'ArrowUp' : rtl ? 'ArrowRight' : 'ArrowLeft';
      var next = null;
      if (e.key === fwd) next = step(1);
      else if (e.key === back) next = step(-1);
      else if (e.key === 'Home') next = usable[0];
      else if (e.key === 'End') next = usable[usable.length - 1];
      if (next) { e.preventDefault(); tabActivate(next); }
    });

    /* a vertical strip says so while it stands in a column */
    if (nav.classList.contains('tab-nav-vertical')) {
      tabOrientation(nav);
      nav.addEventListener('focusin', function () { tabOrientation(nav); });
    }

    if (nav.classList.contains('tab-nav')) {
      afterSetup(function () {
        tabReveal(nav, current, true);
        tabEdges(nav);
      });
      nav.addEventListener('scroll', function () { tabEdges(nav); }, { passive: true });
      if (window.ResizeObserver) {
        var ro = new ResizeObserver(function () {
          tabEdges(nav);
          if (nav.classList.contains('tab-nav-vertical')) tabOrientation(nav);
        });
        ro.observe(nav);
        onDestroy(nav, function () { ro.disconnect(); });
      }
    }
  }

  /* Small DOM builder: el('div', 'class-name', 'text content') */
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /* the SVG counterpart of el(): charts, the gauge, menus and the property
     grid draw with it */
  function svgEl(tag, attrs) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs) node.setAttribute(k, attrs[k]);
    return node;
  }

  /* Fade a node out (.is-dismissing), then remove it. The timeout is the
     safety net for browsers or states where the transition never fires
     (reduced motion collapses it to 0.01ms, which still fires). */
  function removeWithFade(node, remove) {
    if (!node.parentNode || node.wzDismissing) return;
    node.wzDismissing = true;
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      if (!node.parentNode) return;
      if (remove) remove();
      else node.parentNode.removeChild(node);
    }
    node.addEventListener('transitionend', finish, { once: true });
    setTimeout(finish, 250);
    node.classList.add('is-dismissing');
  }

  /* ==========  POPOVER LAYER (top-layer popups)  ========== */
  /* Menus, dropdowns, popovers and pickers render in the browser's top
     layer via the Popover API, so no ancestor's overflow, transform or
     z-index can clip or cover them — the classic "dropdown trapped in a
     card". popover="manual" is deliberate: the library keeps its own
     light-dismiss, Escape handling and focus management, so the behavior
     contracts are unchanged. Top-layer elements are out of flow, so the
     position is computed from the anchor here and kept in sync while the
     popup is open (it flips above the anchor when there is no room below
     and is clamped to the viewport). Browsers without the API fall back to
     the stylesheet's absolute positioning. */

  var popoverOK = typeof HTMLElement !== 'undefined'
    && Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'popover');
  var popupOpenList = [];

  function popupInit(panel) {
    if (popoverOK && panel && !panel.hasAttribute('popover')) panel.setAttribute('popover', 'manual');
  }

  function popupPlace(entry) {
    var panel = entry.panel;
    if (!panel.isConnected || !entry.anchor.isConnected) return;
    /* the fixed-position styles are written once per opening, not on every
       scroll, so a reposition reads the anchor first and writes only the
       position (and a matched width) */
    if (!entry.prepared) {
      panel.style.position = 'fixed';
      panel.style.margin = '0';
      panel.style.inset = 'auto';
      entry.prepared = true;
    }
    var a = entry.anchor.getBoundingClientRect();
    var vw = document.documentElement.clientWidth;
    var vh = document.documentElement.clientHeight;
    var edge = 8;
    if (entry.matchWidth) panel.style.width = a.width + 'px';
    /* minWidth: at least the anchor's width, free to grow to its content
       (the stylesheet caps it); measured afresh on every placement */
    if (entry.minWidth) {
      panel.style.width = '';
      panel.style.minWidth = Math.min(a.width, vw - edge * 2) + 'px';
    }
    /* fitHeight: a tall panel (a mega menu) gets the larger of the room
       below and above its anchor as its height, and scrolls inside */
    if (entry.fitHeight && entry.side !== 'right') {
      panel.style.maxHeight = '';
      var roomBelow = vh - a.bottom - entry.gap - edge;
      var roomAbove = a.top - entry.gap - edge;
      var natural = panel.getBoundingClientRect().height;
      var room = natural > roomBelow && roomAbove > roomBelow ? roomAbove : roomBelow;
      if (natural > room) panel.style.maxHeight = Math.max(160, Math.floor(room)) + 'px';
    }
    var p = panel.getBoundingClientRect();
    if (p.width > vw - edge * 2) {
      panel.style.width = (vw - edge * 2) + 'px';
      p = panel.getBoundingClientRect();
    }
    var top;
    var left;
    if (entry.side === 'right') {
      /* submenus sit beside the anchor, flipping to its left when short on
         room. With no room on either side (a phone), the panel would cover
         the item that opened it, so it drops below that item, indented,
         and the item stays in view. */
      left = a.right + entry.gap;
      top = a.top - 4;
      if (left + p.width > vw - edge) {
        left = a.left - entry.gap - p.width;
        if (left < edge) {
          left = a.left + 16;
          top = a.bottom + entry.gap;
          if (top + p.height > vh - edge && a.top - entry.gap - p.height > edge) top = a.top - entry.gap - p.height;
        }
      }
    } else {
      var below = a.bottom + entry.gap;
      var above = a.top - entry.gap - p.height;
      top = below;
      if (below + p.height > vh - edge && above >= edge) top = above;
      left = entry.align === 'end' ? a.right - p.width : a.left;
      /* a small trigger (an info tip) gets its pointer at the panel's corner
         rather than past the trigger's middle */
      if (entry.arrow && a.width < 28) left = a.left + a.width / 2 - 14;
    }
    top = Math.max(edge, Math.min(top, Math.max(edge, vh - p.height - edge)));
    left = Math.max(edge, Math.min(left, Math.max(edge, vw - p.width - edge)));
    panel.style.top = Math.round(top) + 'px';
    panel.style.left = Math.round(left) + 'px';
    /* a popover's pointer: which side it is on, and where along the edge
       the trigger's middle falls (the panel may have shifted to fit) */
    if (entry.arrow) {
      panel.setAttribute('data-placement', top < a.top ? 'top' : 'bottom');
      var x = Math.max(14, Math.min(p.width - 14, a.left + a.width / 2 - left));
      panel.style.setProperty('--popover-arrow-x', Math.round(x) + 'px');
    }
  }

  function popupForget(panel) {
    for (var i = popupOpenList.length - 1; i >= 0; i--) {
      if (popupOpenList[i].panel === panel) popupOpenList.splice(i, 1);
    }
  }

  /* Scroll and resize fire many times a frame; reposition at most once per
     frame, and not at all while nothing is open. */
  var popupFrame = 0;
  function popupReposition() {
    if (popupFrame || !popupOpenList.length) return;
    popupFrame = window.requestAnimationFrame(function () {
      popupFrame = 0;
      popupOpenList.slice().forEach(function (entry) {
        if (popupAway(entry)) popupGone(entry);
        else popupPlace(entry);
      });
    });
  }

  /* A popup follows its trigger while the page scrolls, and closes once the
     trigger has scrolled fully out of view, rather than staying pinned to
     the screen's edge with nothing beside it. */
  function popupAway(entry) {
    if (!entry.away || !entry.anchor.isConnected) return false;
    var a = entry.anchor.getBoundingClientRect();
    var vw = document.documentElement.clientWidth;
    var vh = document.documentElement.clientHeight;
    return a.bottom <= 0 || a.top >= vh || a.right <= 0 || a.left >= vw;
  }
  /* the component closes itself; focus that was in the panel goes back to
     the trigger without scrolling the page to it */
  function popupGone(entry) {
    var hadFocus = entry.panel.contains(document.activeElement);
    entry.away();
    popupForget(entry.panel);
    if (hadFocus && entry.returnTo && entry.returnTo.isConnected) {
      try { entry.returnTo.focus({ preventScroll: true }); } catch (e) { entry.returnTo.focus(); }
    }
  }

  if (popoverOK) {
    /* capture, so scrolling any ancestor keeps the popup on its anchor */
    window.addEventListener('scroll', popupReposition, true);
    window.addEventListener('resize', popupReposition);
  }

  /* Safari does not focus a button or checkbox when it is clicked, so after
     a mouse user opens a popup, focus can still be on <body> and an Escape
     never reaches the component's own handler. When Escape arrives at the
     document that way, replay it on the most recently opened popup, whose
     panel sits inside its component, so the component closes itself exactly
     as it would for a keyboard user. */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    var active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement) return;
    var top = popupOpenList[popupOpenList.length - 1];
    if (!top || !top.panel.isConnected) return;
    e.preventDefault();
    top.panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });

  function popupShow(panel, anchor, opts) {
    if (!popoverOK || !panel || !panel.hasAttribute('popover')) return;
    opts = opts || {};
    popupForget(panel);
    try {
      if (!panel.matches(':popover-open')) panel.showPopover();
    } catch (e) { return; /* disconnected or already showing */ }
    var entry = {
      panel: panel,
      anchor: anchor,
      gap: opts.gap === undefined ? 4 : opts.gap,
      align: opts.align || 'start',
      side: opts.side || 'bottom',
      matchWidth: !!opts.matchWidth,
      minWidth: !!opts.minWidth,
      fitHeight: !!opts.fitHeight,
      away: opts.away || null,
      returnTo: opts.returnTo || null,
      arrow: !!opts.arrow,
    };
    popupOpenList.push(entry);
    popupPlace(entry);
    /* An element entering the top layer may not be fully laid out in the
       same tick, so the first measurement can be taken against a stale
       box. Placing again on the next frame costs nothing and makes the
       first open land exactly where every later one does. */
    window.requestAnimationFrame(function () {
      if (popupOpenList.indexOf(entry) !== -1) popupPlace(entry);
    });
  }

  function popupHide(panel) {
    if (!panel) return;
    popupForget(panel);
    if (!popoverOK || !panel.hasAttribute('popover')) return;
    try {
      if (panel.matches(':popover-open')) panel.hidePopover();
    } catch (e) { /* not open */ }
  }

  /* ==========  TOAST (status messages with a managed live region)  ========== */

  var toastRegion = null;

  /* The page's region: one the page placed itself (to choose its position,
     e.g. <div class="toast-region toast-top-right">), else one made here at
     the default bottom-right. Contained regions belong to their parent and
     are only used when a toast names them. */
  function ensureToastRegion() {
    if (!toastRegion || !document.body.contains(toastRegion)) {
      toastRegion = document.querySelector('.toast-region:not(.toast-region-contained)');
      if (!toastRegion) {
        toastRegion = el('div', 'toast-region');
        document.body.appendChild(toastRegion);
      }
    }
    return toastRegion;
  }

  /* opts.region: an element or a selector naming another region, such as
     a contained one inside a panel; anything that does not resolve falls
     back to the page's region. */
  function toastRegionFor(region) {
    var r = typeof region === 'string' ? document.querySelector(region) : region;
    return r && r.nodeType === 1 ? r : ensureToastRegion();
  }

  /* toastShow('Saved.') or
     toastShow('Could not save.', {title: 'Error', variant: 'danger', duration: 0})
     toastShow('Filed.', {region: '#panel-toasts'})
     Each tone draws its icon (icon: false leaves it out); timer: true draws
     the time left along the bottom. A region holds at most data-toast-max
     toasts (4 by default), so the oldest leaves when one more arrives, and
     the same message shown again while the first is up counts up on it
     ("×2") instead of stacking. The handle's update() changes the toast in
     place, which is what toast.promise() does around a piece of work. */
  var TOAST_ICONS = {
    info: 'm11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z',
    success: 'M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    warning: 'M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z',
    danger: 'M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z',
  };
  var TOAST_VARIANTS = ['info', 'success', 'warning', 'danger'];

  function toastDuration(opts, action) {
    /* an action (Undo) needs time to reach, so it stays twice as long */
    return opts.duration === undefined ? (action ? 10000 : 5000) : opts.duration;
  }

  function toastShow(message, opts) {
    opts = opts || {};
    var region = toastRegionFor(opts.region);

    /* the same message already showing counts up instead of stacking */
    var same = Array.prototype.filter.call(region.children, function (t) {
      return t.wzToast && !t.wzDismissing && t.wzToast.key === [opts.variant || 'info', opts.title || '', message].join('|');
    })[0];
    if (same) {
      same.wzToast.repeat();
      return same.wzToast;
    }

    var variant = 'info';
    var action = null;
    var duration = 0;
    var toast = el('div', 'toast');
    var icon = null;
    var content = el('div', 'toast-content');
    var titleEl = null;
    var messageEl = el('div', 'toast-message');
    var count = null;
    var countSr = null;
    var shown = 1;
    var actionBtn = null;
    var closeBtn = null;
    var bar = null;
    var timer = null;
    var started = 0;
    var left = 0;
    var paused = false;
    var noIcon = false;
    content.appendChild(messageEl);
    toast.appendChild(content);

    function dismiss() {
      if (timer) clearTimeout(timer);
      removeWithFade(toast);
    }

    /* the countdown keeps what is left while it is paused, so a toast never
       starts its whole time over, and the bar pauses with it */
    function arm() {
      if (timer) clearTimeout(timer);
      timer = null;
      if (duration > 0 && !paused) {
        started = Date.now();
        timer = setTimeout(dismiss, left);
      }
    }
    function pause() {
      if (paused) return;
      paused = true;
      toast.classList.add('is-paused');
      if (timer) {
        clearTimeout(timer);
        timer = null;
        left = Math.max(0, left - (Date.now() - started));
      }
    }
    function resume() {
      if (!paused || toast.matches(':hover, :focus-within')) return;
      paused = false;
      toast.classList.remove('is-paused');
      arm();
    }
    function restart() {
      left = duration;
      if (bar) {
        /* a fresh bar, so its animation starts over at full */
        var fresh = el('div', 'toast-timer');
        fresh.setAttribute('aria-hidden', 'true');
        bar.replaceWith(fresh);
        bar = fresh;
        bar.style.setProperty('--toast-duration', duration + 'ms');
        bar.hidden = !(duration > 0);
      }
      arm();
    }

    /* everything a toast shows, set from show() and again from update() */
    function apply(text, opts, first) {
      if (TOAST_VARIANTS.indexOf(opts.variant) >= 0) variant = opts.variant;
      TOAST_VARIANTS.forEach(function (n) { toast.classList.toggle('toast-' + n, n === variant && n !== 'info'); });
      /* danger interrupts; everything else waits its turn */
      toast.setAttribute('role', variant === 'danger' ? 'alert' : 'status');

      if (first || opts.icon !== undefined) noIcon = opts.icon === false;
      if (icon) { icon.remove(); icon = null; }
      if (!noIcon) {
        icon = confirmIcon(null, TOAST_ICONS[variant]);
        icon.setAttribute('class', 'toast-icon');
        toast.insertBefore(icon, content);
      }

      if (first || opts.title !== undefined) {
        if (titleEl) { titleEl.remove(); titleEl = null; }
        if (opts.title) {
          titleEl = el('div', 'toast-title', opts.title);
          content.insertBefore(titleEl, messageEl);
        }
      }
      if (text !== undefined && text !== null) {
        messageEl.textContent = text;
        if (count) messageEl.appendChild(count);
      }

      if (first || opts.action !== undefined) {
        action = opts.action && opts.action.label ? opts.action : null;
        if (actionBtn) { actionBtn.remove(); actionBtn = null; }
        if (action) {
          actionBtn = el('button', 'btn btn-ghost btn-sm toast-action', action.label);
          actionBtn.type = 'button';
          var run = action.onClick;
          actionBtn.addEventListener('click', function () {
            dismiss();
            if (typeof run === 'function') run();
          });
          toast.insertBefore(actionBtn, closeBtn);
        }
      }
      if (first || opts.dismissible !== undefined) {
        var closable = opts.dismissible !== false;
        if (closable && !closeBtn) {
          closeBtn = el('button', 'btn-icon btn-sm toast-dismiss');
          closeBtn.type = 'button';
          closeBtn.setAttribute('aria-label', 'Dismiss notification');
          closeBtn.appendChild(confirmIcon(null, 'M6 18 18 6M6 6l12 12'));
          closeBtn.addEventListener('click', dismiss);
          toast.insertBefore(closeBtn, bar);
        } else if (!closable && closeBtn) {
          closeBtn.remove();
          closeBtn = null;
        }
      }
      if (first && opts.timer) {
        bar = el('div', 'toast-timer');
        bar.setAttribute('aria-hidden', 'true');
        toast.appendChild(bar);
      }
      /* an update keeps the time it has unless it names one */
      if (first) duration = toastDuration(opts, action);
      else if (opts.duration !== undefined) duration = opts.duration;
      handle.key = [variant, titleEl ? titleEl.textContent : '', messageEl.firstChild ? messageEl.firstChild.textContent : ''].join('|');
      restart();
    }

    var handle = {
      element: toast,
      dismiss: dismiss,
      /* changes the toast in place: the message (or null to keep it) and
         any of variant, title, action, dismissible, icon and duration */
      update: function (text, o) {
        if (toast.wzDismissing) return handle;
        apply(text, o || {}, false);
        return handle;
      },
      /* the same message again: a count, read as "shown 2 times" */
      repeat: function () {
        shown++;
        if (!count) {
          count = el('span', 'toast-count');
          countSr = el('span', 'sr-only');
          messageEl.appendChild(count);
        }
        count.textContent = '×' + shown;
        count.setAttribute('aria-hidden', 'true');
        countSr.textContent = ' (shown ' + shown + ' times)';
        if (!countSr.parentNode) messageEl.appendChild(countSr);
        restart();
        return handle;
      },
    };
    toast.wzToast = handle;

    /* pause auto-dismiss while the pointer or focus is on the toast */
    toast.addEventListener('mouseenter', pause);
    toast.addEventListener('mouseleave', function () { setTimeout(resume, 0); });
    toast.addEventListener('focusin', pause);
    toast.addEventListener('focusout', function () { setTimeout(resume, 0); });

    /* a full region lets its oldest toast go first */
    var max = parseInt(region.getAttribute('data-toast-max'), 10);
    if (!(max > 0)) max = 4;
    var live = Array.prototype.filter.call(region.children, function (t) { return t.wzToast && !t.wzDismissing; });
    while (live.length >= max) live.shift().wzToast.dismiss();

    region.appendChild(toast);
    apply(message, opts, true);
    return handle;
  }

  /* toast.promise(work, { loading, success, error }, opts): a toast that
     says the work is under way, then turns into its outcome in place.
     success and error may be functions of the result or the error; an
     error stays until dismissed. Returns the work's own promise. */
  function toastPromise(work, msgs, opts) {
    msgs = msgs || {};
    var t = toastShow(msgs.loading || 'Working…', Object.assign({}, opts, { duration: 0, dismissible: false }));
    var p = Promise.resolve(typeof work === 'function' ? work() : work);
    p.then(function (result) {
      var text = typeof msgs.success === 'function' ? msgs.success(result) : (msgs.success || 'Done.');
      t.update(text, { variant: 'success', dismissible: true, duration: opts && opts.duration !== undefined ? opts.duration : 5000 });
    }, function (err) {
      var text = typeof msgs.error === 'function' ? msgs.error(err) : (msgs.error || 'Something went wrong.');
      t.update(text, { variant: 'danger', dismissible: true, duration: 0 });
    });
    return p;
  }

  /* ==========  CONFIRM (promise-based alertdialog)  ========== */

  /* confirm({title, message, confirmLabel, cancelLabel, danger}) -> Promise<boolean> */
  /* WebziconUI.confirm({ title, message, confirmLabel, cancelLabel,
       variant: 'danger' | 'warning', onConfirm, pendingMessage, errorMessage })
     resolves true or false. variant 'danger' (or the older danger: true) and
     'warning' add an icon, color the confirm button and put focus on
     Cancel. onConfirm is work to finish before the dialog closes:
     a function returning a promise. While it runs the confirm button shows
     the loading state, Cancel is disabled, and Escape and the backdrop are
     ignored (the dialog is aria-busy); if it rejects, the dialog stays open
     with the error and the person can retry or cancel. The error line's
     space and the spinner's room in the button are kept from the start,
     so nothing moves when the work starts or fails.
     requireText asks the person to type a word or a name before the
     confirm button works (requireLabel words the prompt), and divided
     draws lines between the header, body and footer. */
  var CONFIRM_ICON = 'M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z';
  var CONFIRM_ERROR_ICON = 'M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z';

  function confirmIcon(variant, d) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    if (variant) svg.setAttribute('class', 'confirm-icon confirm-icon-' + variant);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS(ns, 'path');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('d', d || CONFIRM_ICON);
    svg.appendChild(path);
    return svg;
  }

  function confirmDialog(opts) {
    opts = opts || {};
    var variant = opts.variant || (opts.danger ? 'danger' : '');
    return new Promise(function (resolve) {
      var backdrop = el('div', 'modal-backdrop hidden');
      backdrop.setAttribute('data-static', ''); /* force an explicit choice */

      var modal = el('div', 'modal modal-sm' + (opts.divided ? ' modal-divided' : ''));
      modal.setAttribute('role', 'alertdialog');
      var hasWork = typeof opts.onConfirm === 'function';

      var header = el('div', 'modal-header confirm-header');
      if (variant === 'danger' || variant === 'warning') header.appendChild(confirmIcon(variant));
      var title = el('h2', 'modal-title', opts.title || 'Are you sure?');
      header.appendChild(title);

      var body = el('div', 'modal-body');
      var msg = el('p', null, opts.message || '');
      msg.style.margin = '0';
      msg.id = 'wz-confirm-msg-' + (++uid);
      body.appendChild(msg);
      modal.setAttribute('aria-describedby', msg.id);

      /* type-to-confirm: the button stays unavailable until the text matches */
      var required = opts.requireText == null ? '' : String(opts.requireText);
      var requireInput = null;
      if (required) {
        var field = el('div', 'confirm-require');
        var label = el('label', 'form-label');
        requireInput = el('input', 'form-input');
        requireInput.type = 'text';
        requireInput.id = 'wz-confirm-require-' + (++uid);
        requireInput.setAttribute('autocomplete', 'off');
        requireInput.setAttribute('spellcheck', 'false');
        requireInput.setAttribute('data-autofocus', '');
        label.htmlFor = requireInput.id;
        if (opts.requireLabel) label.textContent = opts.requireLabel;
        else {
          label.appendChild(document.createTextNode('Type '));
          label.appendChild(el('strong', null, required));
          label.appendChild(document.createTextNode(' to confirm.'));
        }
        field.appendChild(label);
        field.appendChild(requireInput);
        body.appendChild(field);
      }

      /* the error line exists only when there is work that can fail, and
         holds its space from the start (hidden until it has something to say) */
      var error = null;
      var errorText = null;
      if (hasWork) {
        error = el('p', 'confirm-error');
        error.setAttribute('role', 'alert');
        error.appendChild(confirmIcon('', CONFIRM_ERROR_ICON));
        errorText = el('span');
        error.appendChild(errorText);
        body.appendChild(error);
      }
      var status = el('span', 'sr-only');
      status.setAttribute('role', 'status');
      body.appendChild(status);

      var footer = el('div', 'modal-footer');
      var cancelBtn = el('button', 'btn btn-secondary', opts.cancelLabel || 'Cancel');
      var okClass = variant === 'danger' ? 'btn-danger' : variant === 'warning' ? 'btn-warning' : 'btn-primary';
      var okBtn = el('button', 'btn ' + okClass, opts.confirmLabel || 'Confirm');
      cancelBtn.type = 'button';
      okBtn.type = 'button';
      /* destructive and cautionary confirms default focus to the safe choice */
      (variant ? cancelBtn : okBtn).setAttribute('data-autofocus', '');
      footer.appendChild(cancelBtn);
      footer.appendChild(okBtn);

      modal.appendChild(header);
      modal.appendChild(body);
      modal.appendChild(footer);
      backdrop.appendChild(modal);

      var settled = false;
      function settle(value) {
        if (settled) return;
        settled = true;
        /* let the exit play before the node goes */
        modalClose(backdrop).then(function () {
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        });
        resolve(value);
      }
      var pending = false;
      function matches() {
        return !requireInput || requireInput.value.trim() === required;
      }
      /* the confirm button is unavailable while work runs or the typed
         text does not match yet */
      function syncOk() {
        if (pending || !matches()) okBtn.setAttribute('aria-disabled', 'true');
        else okBtn.removeAttribute('aria-disabled');
      }
      function setPending(on) {
        pending = on;
        [modal, okBtn].forEach(function (n) {
          if (on) n.setAttribute('aria-busy', 'true');
          else n.removeAttribute('aria-busy');
        });
        syncOk();
        cancelBtn.disabled = on;
        if (requireInput) requireInput.readOnly = on;
        status.textContent = on ? (opts.pendingMessage || 'Working…') : '';
      }
      cancelBtn.addEventListener('click', function () { settle(false); });
      okBtn.addEventListener('click', function () {
        if (pending || !matches()) return;
        if (!hasWork) { settle(true); return; }
        errorText.textContent = '';
        error.classList.remove('is-shown');
        setPending(true);
        Promise.resolve().then(opts.onConfirm).then(function () {
          setPending(false);
          settle(true);
        }, function (err) {
          setPending(false);
          errorText.textContent = opts.errorMessage || (err && err.message) || 'That did not work. Try again, or cancel.';
          error.classList.add('is-shown');
          okBtn.focus();
        });
      });
      if (requireInput) {
        requireInput.addEventListener('input', syncOk);
        requireInput.addEventListener('keydown', function (event) {
          if (event.key === 'Enter') { event.preventDefault(); okBtn.click(); }
        });
        syncOk();
      }
      /* the modal machinery fires this on Escape/backdrop close */
      backdrop.addEventListener('webzicon:modal-close', function () { settle(false); });

      document.body.appendChild(backdrop);
      modalOpen(backdrop);

      /* hold the dialog's size: room for the spinner in the confirm button
         (its icon and gap), and the height it opened at, so a long error
         scrolls inside the body instead of growing the dialog */
      if (hasWork) {
        var cs = getComputedStyle(okBtn);
        var room = (parseFloat(cs.fontSize) || 16) + (parseFloat(cs.columnGap) || 0);
        okBtn.style.minWidth = Math.ceil(okBtn.offsetWidth + room) + 'px';
        modal.style.height = Math.ceil(modal.offsetHeight) + 'px';
      }
    });
  }

  /* ==========  TOOLTIP (hover + focus, Escape dismisses)  ========== */

  /* <button data-tooltip="Copies the definition to the clipboard"
             data-tooltip-title="Copy">…</button>
     A themed bubble with a pointer, below the control and centered on it by
     default (data-tooltip-pos="top" prefers above). It flips to the other
     side when there is no room and shifts sideways to stay on screen, with
     the pointer still aimed at the control. Hover shows it after a short
     delay (immediately when moving from one tooltip to the next); keyboard
     focus shows it at once. It stays open while the pointer moves onto it
     (WCAG 1.4.13), closes on Escape, and is linked with aria-describedby.
     On touch, use the info tip, which opens on a tap. */

  var tooltipEl = null;
  var tooltipEscape = null; /* the Escape press that last closed a tooltip */
  var tooltipOwner = null;
  var tooltipTimer = null;
  var TOOLTIP_DELAY = 300;
  var TOOLTIP_GAP = 8;

  function tooltipPosition() {
    if (!tooltipEl || !tooltipOwner) return;
    var rect = tooltipOwner.getBoundingClientRect();
    var tip = tooltipEl.getBoundingClientRect();
    var preferTop = tooltipOwner.getAttribute('data-tooltip-pos') === 'top';
    /* the visible area: window.innerWidth and innerHeight include a classic
       scrollbar (about 15px on Windows), which would hide the bubble's edge
       under it */
    var viewW = document.documentElement.clientWidth || window.innerWidth;
    var viewH = document.documentElement.clientHeight || window.innerHeight;
    var fitsBelow = rect.bottom + TOOLTIP_GAP + tip.height <= viewH - 4;
    var fitsAbove = rect.top - TOOLTIP_GAP - tip.height >= 4;
    var above = preferTop ? (fitsAbove || !fitsBelow) : (!fitsBelow && fitsAbove);
    var top = above ? rect.top - tip.height - TOOLTIP_GAP : rect.bottom + TOOLTIP_GAP;
    var center = rect.left + rect.width / 2;
    var left = Math.max(8, Math.min(center - tip.width / 2, viewW - tip.width - 8));
    tooltipEl.style.top = top + 'px';
    tooltipEl.style.left = left + 'px';
    tooltipEl.setAttribute('data-placement', above ? 'top' : 'bottom');
    /* the pointer stays on the control even when the bubble has shifted */
    var arrow = Math.max(12, Math.min(center - left, tip.width - 12));
    tooltipEl.style.setProperty('--tooltip-arrow-x', arrow + 'px');
  }

  /* a tooltip may be a body, a title, or both (a title on its own is a
     short bold label). data-tooltip-overflow shows the element's own
     text, and only while it is cut short, as a truncated breadcrumb crumb
     or table cell is. Its value may name the child that is cut
     (data-tooltip-overflow=".tree-label"), when the control itself is a
     row around a shortened label. */
  var TOOLTIP_SEL = '[data-tooltip], [data-tooltip-title], [data-tooltip-overflow]';

  /* A framework may re-render the owner away while its tooltip shows
     (a menu that closes itself, a button that goes with a lost connection).
     While a tooltip is up, a watcher hides it once its owner leaves the
     document; it runs only then, so it costs nothing the rest of the time. */
  var tooltipWatch = null;

  function tooltipWatchStart() {
    if (!window.MutationObserver) return;
    if (!tooltipWatch) {
      tooltipWatch = new MutationObserver(function () {
        if (tooltipOwner && (!tooltipOwner.isConnected || ownerExpanded(tooltipOwner))) tooltipHide();
      });
    }
    tooltipWatch.observe(document.body, { childList: true, subtree: true });
    /* and once the owner opens its menu or panel, which would sit under the
       tooltip */
    if (tooltipOwner) tooltipWatch.observe(tooltipOwner, { attributes: true, attributeFilter: ['aria-expanded'] });
  }

  /* a control whose menu, dropdown or panel is open shows no tooltip: the
     open popup is what the person is reading, and the bubble would cover it.
     data-tooltip-expanded keeps it for a control whose expanded state opens
     nothing over it, such as a splitter's collapse button. */
  function ownerExpanded(owner) {
    return owner.getAttribute('aria-expanded') === 'true' && !owner.hasAttribute('data-tooltip-expanded');
  }

  function tooltipShow(owner) {
    clearTimeout(tooltipTimer);
    if (!owner.isConnected) return;
    var text = owner.getAttribute('data-tooltip');
    var title = owner.getAttribute('data-tooltip-title');
    /* the text is already the element's own, so it is not described again */
    var overflow = !text && !title && owner.hasAttribute('data-tooltip-overflow');
    if (overflow) {
      var part = owner.getAttribute('data-tooltip-overflow');
      var cut = owner;
      if (part) { try { cut = owner.querySelector(part); } catch (err) { cut = null; } }
      if (cut && cut.scrollWidth > cut.clientWidth) text = cut.textContent.trim();
    }
    /* hide first: an owner with nothing to show (an overflow owner that is
       not cut) still replaces the tooltip the pointer or focus came from */
    tooltipHide();
    if ((!text && !title) || ownerExpanded(owner)) return;

    tooltipEl = el('div', 'tooltip');
    if (title) {
      if (text) tooltipEl.classList.add('tooltip-rich');
      tooltipEl.appendChild(el('span', 'tooltip-title', title));
    }
    if (text) tooltipEl.appendChild(el('span', 'tooltip-body', text));
    tooltipEl.appendChild(el('span', 'tooltip-arrow'));
    tooltipEl.id = 'wz-tooltip-' + (++uid);
    tooltipEl.setAttribute('role', 'tooltip');
    document.body.appendChild(tooltipEl);
    if (!overflow) describedByAdd(owner, tooltipEl.id);
    tooltipOwner = owner;
    tooltipWatchStart();
    tooltipPosition();
    /* next frame, so the fade and slide run from the starting state */
    var shown = tooltipEl;
    requestAnimationFrame(function () { if (shown === tooltipEl) shown.classList.add('is-open'); });
  }

  function tooltipHide() {
    clearTimeout(tooltipTimer);
    if (tooltipWatch) tooltipWatch.disconnect();
    if (tooltipOwner && tooltipEl) describedByRemove(tooltipOwner, tooltipEl.id);
    if (tooltipEl && tooltipEl.parentNode) tooltipEl.parentNode.removeChild(tooltipEl);
    tooltipEl = null;
    tooltipOwner = null;
    tooltipByFocus = false;
  }

  /* Touch: a long press (500 ms without moving) shows the tooltip,
     and that press does not also count as a click or open the browser's
     context menu. A quick tap does not show it: touch browsers emulate a
     mouseover on tap, which would otherwise flash the hover tooltip. A tap
     anywhere else hides it. */
  var LONG_PRESS = 500;
  var pressTimer = null;
  var pressAt = null;
  var lastTouch = 0;
  var longPressed = null;

  document.addEventListener('pointerdown', function (e) {
    if (e.pointerType !== 'touch') return;
    lastTouch = Date.now();
    var owner = e.target.closest && e.target.closest(TOOLTIP_SEL);
    if (tooltipEl && !tooltipEl.contains(e.target) && owner !== tooltipOwner) tooltipHide();
    clearTimeout(pressTimer);
    if (!owner) return;
    pressAt = { x: e.clientX, y: e.clientY };
    pressTimer = setTimeout(function () {
      pressTimer = null;
      longPressed = owner;
      tooltipShow(owner);
    }, LONG_PRESS);
  });
  document.addEventListener('pointermove', function (e) {
    if (!pressTimer || !pressAt) return;
    if (Math.abs(e.clientX - pressAt.x) > 10 || Math.abs(e.clientY - pressAt.y) > 10) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
  });
  ['pointerup', 'pointercancel'].forEach(function (type) {
    document.addEventListener(type, function (e) {
      if (e.pointerType !== 'touch') return;
      lastTouch = Date.now();
      clearTimeout(pressTimer);
      pressTimer = null;
    });
  });
  /* the long press was for the tooltip, not for activating the control */
  document.addEventListener('click', function (e) {
    if (!longPressed) return;
    if (longPressed.contains(e.target)) {
      e.preventDefault();
      e.stopPropagation();
    }
    longPressed = null;
  }, true);
  document.addEventListener('contextmenu', function (e) {
    if (Date.now() - lastTouch < 1000 && e.target.closest && e.target.closest(TOOLTIP_SEL)) e.preventDefault();
  });

  /* Pressing a control is using it, so its tooltip goes and stays away
     until the pointer leaves the control: the person has what they came
     for, and the bubble would only cover the result (a copied check, an
     opened menu). Keyboard activation hides it the same way. */
  var tooltipUsed = null;
  function tooltipActivated(target) {
    var owner = target.closest && target.closest(TOOLTIP_SEL);
    if (!owner) return;
    tooltipUsed = owner;
    tooltipHide();
  }
  document.addEventListener('pointerdown', function (e) {
    if (e.pointerType !== 'touch') tooltipActivated(e.target);
  });
  /* an arrow key in a radio group checks the next radio with a click of
     its own (detail 0, no pointer); that is moving through the choices, as
     focus is, so the tooltip focus just showed for it stays */
  document.addEventListener('click', function (e) {
    if (e.detail === 0 && e.target.type === 'radio' && e.target === document.activeElement && keyboardFocus(e.target)) return;
    tooltipActivated(e.target);
  });

  /* focus shows a tooltip only when it is keyboard focus: a mouse click
     focuses a button too, and so does a menu returning focus to its
     trigger as it closes, and neither is a request for the tooltip */
  /* WebKit does not count a radio that an arrow key moved focus to as
     :focus-visible, so an arrow key pressed just before counts too */
  var arrowKeyAt = 0;
  document.addEventListener('keydown', function (e) {
    if (/^Arrow/.test(e.key)) arrowKeyAt = Date.now();
  }, true);
  function keyboardFocus(node) {
    if (node.type === 'radio' && Date.now() - arrowKeyAt < 300) return true;
    try { return node.matches(':focus-visible'); } catch (err) { return true; }
  }
  var tooltipByFocus = false;

  document.addEventListener('mouseover', function (e) {
    /* the pointer may rest on the tooltip itself (WCAG 1.4.13 hoverable) */
    if (tooltipEl && tooltipEl.contains(e.target)) return;
    /* a tap's emulated mouseover is not hover */
    if (Date.now() - lastTouch < 800) return;
    var owner = e.target.closest && e.target.closest(TOOLTIP_SEL);
    /* leaving a control that was just used makes it eligible again */
    if (tooltipUsed && owner !== tooltipUsed) tooltipUsed = null;
    if (owner && owner === tooltipUsed) return;
    if (owner && owner !== tooltipOwner) {
      clearTimeout(tooltipTimer);
      tooltipByFocus = false;
      /* moving straight from one tooltip to the next skips the delay */
      if (tooltipEl) tooltipShow(owner);
      else tooltipTimer = setTimeout(function () { tooltipShow(owner); }, TOOLTIP_DELAY);
    } else if (!owner) {
      clearTimeout(tooltipTimer);
      /* a hover tooltip goes with the pointer; a keyboard one stays with focus */
      if (tooltipOwner && !tooltipByFocus) tooltipHide();
    }
  });
  document.addEventListener('focusin', function (e) {
    /* a tap focuses the control too; only keyboard focus shows it */
    if (Date.now() - lastTouch < 800) return;
    var owner = e.target.closest && e.target.closest(TOOLTIP_SEL);
    if (owner && owner !== tooltipUsed && keyboardFocus(e.target)) {
      tooltipShow(owner);
      tooltipByFocus = true;
    } else if (tooltipOwner && owner !== tooltipOwner) tooltipHide();
  });
  document.addEventListener('focusout', function (e) {
    if (tooltipByFocus && tooltipOwner && tooltipOwner.contains(e.target)) tooltipByFocus = false;
    if (tooltipUsed && tooltipUsed.contains(e.target)) tooltipUsed = null;
  });
  /* Escape dismisses a showing tooltip and nothing else (WCAG 1.4.13): it
     runs in the capture phase, before the dialog's Escape, and the dialog
     leaves alone the press that closed a tooltip, so a tooltip inside a
     modal no longer takes the modal with it. */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && tooltipEl) { tooltipHide(); tooltipEscape = e; }
  }, true);
  /* keep the tooltip anchored while the page scrolls under it */
  document.addEventListener('scroll', function () {
    if (tooltipEl) window.requestAnimationFrame(tooltipPosition);
  }, true);

  /* ==========  AUTOCOMPLETE (APG combobox with list popup)  ========== */
  /* Markup: <div class="autocomplete" data-autocomplete data-options="A,B,C">
       <input class="form-input"></div>
     Or programmatic: WebziconUI.autocomplete.init(el, {options: [...]})
     Focus stays in the input; the active option is referenced with
     aria-activedescendant. Selection fires "webzicon:autocomplete-change". */

  /* ==========  AUTOCOMPLETE / COMBOBOX  ========== */
  /* <div class="autocomplete" data-autocomplete data-options="Alpha,Beta">
       <input type="text" class="form-input">
     </div>
     Options may also be objects ({value, label, description, group,
     disabled}) passed to WebziconUI.autocomplete.init, or read from a
     nested <select> — which keeps working without JavaScript and carries
     the value in form submissions. Markup options:
       data-autocomplete-strict       only a listed option may be entered
       data-autocomplete-create       offer "Add …" for unmatched text
       data-autocomplete-clear        show a clear button
       data-autocomplete-min-chars    characters before the list opens (default 0)
       data-autocomplete-max-results  cap the list (default 50)
       data-autocomplete-filter       "contains" (default) or "starts"
       data-autocomplete-empty        no-results text
       data-autocomplete-name         name for the generated hidden value field
       data-autocomplete-trigger      button that opens the whole list without typing
       data-autocomplete-autohighlight  make the first match active while typing
                                 (default on when data-autocomplete-strict is set)
     The field may also be a <textarea>: the list then completes the token
     at the caret (one value per line by default), opens on Ctrl+Space, and
     is anchored to the caret — context-sensitive completion for things
     like an address list. data-autocomplete-separator sets the token separator
     ("newline" by default, or "comma", or any literal), data-autocomplete-auto
     opens it as you type instead of on Ctrl+Space, and data-autocomplete-append
     adds the separator after a completion.
     JS-only: options, load(query) for async sources, filter(option, query),
     debounce. Instance: root.wzCombo = { getValue, setValue, setOptions,
     open, close, refresh, element }; fires webzicon:autocomplete-change (detail.value,
     detail.option) and webzicon:autocomplete-create (detail.value). */

  function comboNormalize(list) {
    return (list || []).map(function (o) {
      if (o === null || o === undefined) return null;
      if (typeof o !== 'object') return { value: String(o), label: String(o), description: '', group: '', disabled: false, icon: '' };
      return {
        value: o.value !== undefined ? o.value : o.label,
        label: o.label !== undefined ? String(o.label) : String(o.value),
        description: o.description || '',
        group: o.group || '',
        disabled: !!o.disabled,
        icon: comboIconName(o.icon),
      };
    }).filter(Boolean);
  }

  /* an option's icon is a name from webzicon-icons.css ("database" for
     .icon-database); anything else is ignored rather than written into a
     class attribute */
  function comboIconName(name) {
    return typeof name === 'string' && /^[a-z0-9-]+$/.test(name) ? name : '';
  }

  function comboFromSelect(select) {
    var out = [];
    Array.prototype.forEach.call(select.querySelectorAll('option'), function (o) {
      if (o.value === '' && !o.textContent.trim()) return;
      var group = o.parentNode.tagName === 'OPTGROUP' ? o.parentNode.label : '';
      out.push({
        value: o.value,
        label: o.textContent.trim(),
        description: o.getAttribute('data-description') || '',
        group: group,
        disabled: o.disabled,
        icon: comboIconName(o.getAttribute('data-icon')),
      });
    });
    return out;
  }

  /* label with the matched run wrapped in <mark> — built from text nodes */
  function comboLabel(text, query) {
    var span = el('span', 'dropdown-item-label');
    var at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
    if (at === -1) {
      span.textContent = text;
      return span;
    }
    span.appendChild(document.createTextNode(text.slice(0, at)));
    span.appendChild(el('mark', null, text.slice(at, at + query.length)));
    span.appendChild(document.createTextNode(text.slice(at + query.length)));
    return span;
  }

  /* Where the caret is, in viewport coordinates: a hidden mirror of the
     field is measured because textareas expose no caret geometry. */
  function comboCaretRect(field) {
    var cs = window.getComputedStyle(field);
    var mirror = el('div');
    ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing',
      'textTransform', 'wordSpacing', 'textIndent', 'lineHeight',
      'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
      'borderTopWidth', 'borderRightWidth', 'borderBottomWidth',
      'borderLeftWidth', 'boxSizing'].forEach(function (prop) {
      mirror.style[prop] = cs[prop];
    });
    mirror.style.position = 'absolute';
    mirror.style.top = '0';
    mirror.style.left = '-9999px';
    mirror.style.visibility = 'hidden';
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.overflowWrap = 'break-word';
    mirror.style.width = field.clientWidth + 'px';
    mirror.textContent = field.value.slice(0, field.selectionStart);
    var marker = el('span', null, '\u200b');
    mirror.appendChild(marker);
    document.body.appendChild(mirror);
    var mirrorBox = mirror.getBoundingClientRect();
    var markerBox = marker.getBoundingClientRect();
    var fieldBox = field.getBoundingClientRect();
    var height = markerBox.height || parseFloat(cs.lineHeight) || 16;
    var left = fieldBox.left + (markerBox.left - mirrorBox.left) - field.scrollLeft;
    var top = fieldBox.top + (markerBox.top - mirrorBox.top) - field.scrollTop;
    document.body.removeChild(mirror);
    /* keep it on the field even when the caret is scrolled out of view */
    top = Math.max(fieldBox.top, Math.min(top, fieldBox.bottom - height));
    return { left: left, right: left, top: top, bottom: top + height, width: 0, height: height };
  }

  function initAutocomplete(root, opts) {
    if (root.hasAttribute('data-wz-ready')) return root.wzCombo;
    root.setAttribute('data-wz-ready', '');
    opts = opts || {};

    var input = root.querySelector('input:not([type="hidden"]), textarea');
    if (!input) return null;
    var multiline = input.tagName === 'TEXTAREA';
    var native = root.querySelector('select');
    var attr = function (name) { return root.getAttribute(name); };

    var options = comboNormalize(
      opts.options
      || (native ? comboFromSelect(native) : null)
      || (attr('data-options') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean)
    );
    var strict = opts.strict !== undefined ? opts.strict : root.hasAttribute('data-autocomplete-strict');
    var allowCreate = opts.create !== undefined ? opts.create : root.hasAttribute('data-autocomplete-create');
    var minChars = parseInt(opts.minChars !== undefined ? opts.minChars : attr('data-autocomplete-min-chars'), 10) || 0;
    var maxResults = parseInt(opts.maxResults !== undefined ? opts.maxResults : attr('data-autocomplete-max-results'), 10) || 50;
    var filterMode = opts.filterMode || attr('data-autocomplete-filter') || 'contains';
    var emptyText = opts.emptyText || attr('data-autocomplete-empty') || 'No results';
    var load = typeof opts.load === 'function' ? opts.load : null;
    var sepAttr = opts.separator !== undefined ? opts.separator : attr('data-autocomplete-separator');
    var separator = sepAttr === 'comma' ? ', ' : (sepAttr && sepAttr !== 'newline' ? sepAttr : '\n');
    var autoOpen = opts.auto !== undefined ? opts.auto : (!multiline || root.hasAttribute('data-autocomplete-auto'));
    var appendSeparator = opts.appendSeparator !== undefined ? opts.appendSeparator : root.hasAttribute('data-autocomplete-append');
    /* auto-highlighting makes Enter take the first match. That is helpful
       when only listed values are allowed, and risky when free text is
       valid, so it follows strict mode unless set explicitly. */
    var autoHighlight = opts.autoHighlight !== undefined ? opts.autoHighlight
      : (root.hasAttribute('data-autocomplete-autohighlight') || strict);
    var debounceMs = opts.debounce === undefined ? 200 : opts.debounce;
    var matcher = typeof opts.filter === 'function' ? opts.filter : function (option, q) {
      var label = option.label.toLowerCase();
      return filterMode === 'starts' ? label.indexOf(q) === 0 : label.indexOf(q) !== -1;
    };

    /* the native select keeps the value in form submissions; without one a
       hidden field can be generated instead */
    var valueField = native;
    if (!native && (opts.name || attr('data-autocomplete-name'))) {
      valueField = el('input');
      valueField.type = 'hidden';
      valueField.name = opts.name || attr('data-autocomplete-name');
      root.appendChild(valueField);
    }
    if (native) {
      native.hidden = true;               /* still submits, still validates */
      native.tabIndex = -1;
      native.setAttribute('aria-hidden', 'true');
    }

    var menu = el('div', 'dropdown-menu hidden');
    var list = el('div', 'dropdown-items');
    list.setAttribute('role', 'listbox');
    ensureId(list, 'wz-autocomplete-list');
    menu.appendChild(list);
    root.appendChild(menu);

    /* A textarea keeps its own role: HTML-ARIA forbids role="combobox"
       there, and its implicit textbox role does not allow aria-expanded.
       textbox does support haspopup, controls, activedescendant and
       autocomplete, which is enough to announce the completion list. */
    if (multiline) {
      root.classList.add('autocomplete-multiline');
      input.setAttribute('aria-haspopup', 'listbox');
    } else {
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-expanded', 'false');
    }
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-autocomplete', 'list');
    input.autocomplete = 'off';
    popupInit(menu);

    var clearBtn = null;
    if (opts.clearable !== undefined ? opts.clearable : root.hasAttribute('data-autocomplete-clear')) {
      root.classList.add('autocomplete-clearable');
      clearBtn = el('button', 'autocomplete-clear hidden', '✕');
      clearBtn.type = 'button';
      clearBtn.setAttribute('aria-label', 'Clear');
      root.appendChild(clearBtn);
    }

    var toggleBtn = null;
    if (opts.trigger !== undefined ? opts.trigger : root.hasAttribute('data-autocomplete-trigger')) {
      root.classList.add('autocomplete-triggerable');
      toggleBtn = el('button', 'autocomplete-toggle');
      toggleBtn.type = 'button';
      /* APG keeps this button out of the tab order: ArrowDown on the field
         is the keyboard route to the same list */
      toggleBtn.tabIndex = -1;
      toggleBtn.setAttribute('aria-label', 'Show options');
      toggleBtn.setAttribute('aria-expanded', 'false');
      root.appendChild(toggleBtn);
    }

    var activeIndex = -1;
    var visibleItems = [];
    var selected = null;      /* last committed option */
    var dirty = false;        /* typed text no longer reflects the selection */
    var loadToken = 0;
    var debounceTimer = null;

    /* a disabled or read-only field shows no list and no clear button,
       and its caret is disabled with it */
    function locked() { return input.disabled || input.readOnly; }
    function syncChrome() {
      if (clearBtn) clearBtn.classList.toggle('hidden', input.value === '' || locked());
      if (toggleBtn) {
        toggleBtn.disabled = locked();
        toggleBtn.setAttribute('aria-expanded', !menu.classList.contains('hidden') ? 'true' : 'false');
      }
    }
    /* the buttons follow the field if it is disabled or enabled later */
    watchLock(root, input, function () {
      if (locked() && !menu.classList.contains('hidden')) close();
      syncChrome();
    });

    /* multiline: the query is the token at the caret, and completing it
       replaces just that token */
    function tokenStart() {
      var at = input.selectionStart;
      var before = input.value.slice(0, at);
      var cut = before.lastIndexOf(separator);
      return cut === -1 ? 0 : cut + separator.length;
    }

    function currentQuery() {
      if (!multiline) return input.value;
      return input.value.slice(tokenStart(), input.selectionStart);
    }

    function replaceToken(text) {
      var start = tokenStart();
      var end = input.selectionStart;
      var insert = text + (appendSeparator ? separator : '');
      input.value = input.value.slice(0, start) + insert + input.value.slice(end);
      var caret = start + insert.length;
      input.setSelectionRange(caret, caret);
    }

    function listAnchor() {
      if (!multiline) return input;
      var rect = comboCaretRect(input);
      return { isConnected: true, getBoundingClientRect: function () { return rect; } };
    }

    function showList() {
      if (locked()) return;
      menu.classList.remove('hidden');
      /* the dropdown's own width: 100% would resolve against the viewport
         once the panel is in the top layer, so a caret-anchored list gets
         an explicit width instead */
      if (multiline) menu.style.width = Math.min(320, Math.max(200, input.clientWidth)) + 'px';
      popupShow(menu, listAnchor(), { matchWidth: !multiline, away: close });
      if (!multiline) input.setAttribute('aria-expanded', 'true');
      syncChrome();
    }

    function writeValue(option) {
      selected = option || null;
      dirty = false;
      if (native) {
        native.value = option ? option.value : '';
      } else if (valueField) {
        valueField.value = option ? option.value : (strict ? '' : input.value);
      }
      syncChrome();
    }

    /* typing invalidates the current value without forgetting the last
       committed option — strict mode reverts to it on blur */
    function markDirty() {
      dirty = true;
      if (native) native.value = '';
      else if (valueField) valueField.value = strict ? '' : input.value;
      syncChrome();
    }

    /* the empty and loading rows are not options, so they sit beside the
       listbox, which may only hold options and groups */
    function setMessage(text) {
      var row = menu.querySelector(':scope > .dropdown-empty');
      if (row) row.remove();
      list.classList.toggle('hidden', !list.firstChild);
      if (text) menu.appendChild(el('div', 'dropdown-empty', text));
    }

    function close() {
      /* a closed list stays closed: a search still waiting on its debounce
         or its response must not open it again */
      loadToken++;
      if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null; }
      popupHide(menu);
      menu.classList.add('hidden');
      if (!multiline) input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      activeIndex = -1;
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
    }

    /* Two different states: aria-selected marks the value
       the field currently holds, .is-active is the keyboard cursor that
       aria-activedescendant points at. */
    function setActive(i, scroll) {
      visibleItems.forEach(function (item, n) {
        item.classList.toggle('is-active', n === i);
      });
      activeIndex = i;
      if (i >= 0) {
        input.setAttribute('aria-activedescendant', visibleItems[i].id);
        if (scroll !== false) visibleItems[i].scrollIntoView({ block: 'nearest' });
      } else {
        input.removeAttribute('aria-activedescendant');
      }
    }

    function select(item) {
      if (item.getAttribute('data-autocomplete-create') !== null) {
        var text = currentQuery().trim();
        var created = { value: text, label: text, description: '', group: '', disabled: false, icon: '' };
        options.push(created);
        if (multiline) replaceToken(text); else input.value = text;
        writeValue(created);
        close();
        root.dispatchEvent(new CustomEvent('webzicon:autocomplete-create', {
          bubbles: true, detail: { value: text, option: created },
        }));
        root.dispatchEvent(new CustomEvent('webzicon:autocomplete-change', {
          bubbles: true, detail: { value: text, option: created },
        }));
        return;
      }
      var option = item.wzOption;
      if (multiline) replaceToken(option.label); else input.value = option.label;
      writeValue(option);
      close();
      root.dispatchEvent(new CustomEvent('webzicon:autocomplete-change', {
        bubbles: true, detail: { value: option.value, option: option },
      }));
    }

    function buildItem(option, query) {
      var item = el('div', 'dropdown-item');
      item.setAttribute('role', 'option');
      var isCurrent = !dirty && selected && String(selected.value) === String(option.value);
      item.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
      ensureId(item, 'wz-autocomplete-opt');
      item.wzOption = option;
      /* with an icon, the label and description stack in one block beside
         it (the item lays a leading .icon out in a row) */
      var text = item;
      if (option.icon) {
        var icon = el('span', 'icon icon-' + option.icon);
        icon.setAttribute('aria-hidden', 'true');
        item.appendChild(icon);
        text = item.appendChild(el('span', 'dropdown-item-text'));
      }
      text.appendChild(comboLabel(option.label, query));
      if (option.description) text.appendChild(el('span', 'dropdown-item-description', option.description));
      if (option.disabled) {
        item.classList.add('is-disabled');
        item.setAttribute('aria-disabled', 'true');
      } else {
        item.addEventListener('mousedown', function (e) { e.preventDefault(); }); /* keep input focus */
        item.addEventListener('click', function () { select(item); });
      }
      return item;
    }

    function paint(matches, query) {
      while (list.firstChild) list.removeChild(list.firstChild);
      visibleItems = [];

      var groups = [];
      var byGroup = {};
      matches.forEach(function (o) {
        var key = o.group || '';
        if (!byGroup[key]) { byGroup[key] = []; groups.push(key); }
        byGroup[key].push(o);
      });

      groups.forEach(function (name) {
        var host = list;
        if (name) {
          var group = el('div', 'dropdown-group');
          group.setAttribute('role', 'group');
          var label = el('div', 'dropdown-group-label', name);
          group.setAttribute('aria-labelledby', ensureId(label, 'wz-autocomplete-group'));
          group.appendChild(label);
          list.appendChild(group);
          host = group;
        }
        byGroup[name].forEach(function (option) {
          var item = buildItem(option, query);
          host.appendChild(item);
          if (!option.disabled) visibleItems.push(item);
        });
      });

      var exact = matches.some(function (o) { return o.label.toLowerCase() === query.toLowerCase(); });
      if (allowCreate && query && !exact) {
        var createItem = el('div', 'dropdown-item dropdown-item-create');
        createItem.setAttribute('role', 'option');
        createItem.setAttribute('aria-selected', 'false');
        createItem.setAttribute('data-autocomplete-create', '');
        ensureId(createItem, 'wz-autocomplete-opt');
        createItem.appendChild(el('span', 'dropdown-item-label', 'Add “' + query + '”'));
        createItem.addEventListener('mousedown', function (e) { e.preventDefault(); });
        createItem.addEventListener('click', function () { select(createItem); });
        list.appendChild(createItem);
        visibleItems.push(createItem);
      }

      setMessage(visibleItems.length ? '' : emptyText);

      showList();

      /* opening on an existing value puts the cursor on it; typing puts it
         on the first match when auto-highlighting is on */
      activeIndex = -1;
      var current = -1;
      if (!dirty && selected) {
        visibleItems.forEach(function (item, n) {
          if (current === -1 && item.wzOption && String(item.wzOption.value) === String(selected.value)) current = n;
        });
      }
      if (current !== -1) setActive(current);
      else if (autoHighlight && query && visibleItems.length
        && visibleItems[0].getAttribute('data-autocomplete-create') === null) setActive(0, false);
    }

    function localMatches(query) {
      var q = query.trim().toLowerCase();
      return options.filter(function (o) {
        return q === '' || matcher(o, q);
      }).slice(0, maxResults);
    }

    function render(query) {
      var q = query.trim();
      if (q.length < minChars) { close(); return; }
      if (!load) { paint(localMatches(q), q); return; }

      /* async source: show a loading row, ignore stale responses */
      var token = ++loadToken;
      while (list.firstChild) list.removeChild(list.firstChild);
      visibleItems = [];
      setMessage('Loading…');
      showList();
      Promise.resolve(load(q)).then(function (result) {
        if (token !== loadToken) return;
        options = comboNormalize(result);
        paint(options.slice(0, maxResults), q);
      }).catch(function () {
        if (token !== loadToken) return;
        while (list.firstChild) list.removeChild(list.firstChild);
        setMessage(emptyText);
        visibleItems = [];
      });
    }

    function scheduleRender(query) {
      if (!load || !debounceMs) { render(query); return; }
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(function () { render(query); }, debounceMs);
    }

    input.addEventListener('input', function () {
      markDirty();
      if (autoOpen) scheduleRender(currentQuery());
      else if (!menu.classList.contains('hidden')) scheduleRender(currentQuery());
    });

    input.addEventListener('keydown', function (e) {
      var open = !menu.classList.contains('hidden');
      /* Ctrl+Space asks for completions — the editor convention, and the
         only way in for a textarea that does not open as you type */
      if (e.key === ' ' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        render(currentQuery());
        return;
      }
      /* in a textarea the arrows move the caret until the list is open;
         Ctrl+Space (above) or typing opens it */
      if (multiline && !open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!open) {
          render(currentQuery());
          /* the list may have opened with a highlight already on it */
          if (activeIndex >= 0) return;
        }
        if (visibleItems.length) setActive(activeIndex < visibleItems.length - 1 ? activeIndex + 1 : 0);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (open && visibleItems.length) setActive(activeIndex > 0 ? activeIndex - 1 : visibleItems.length - 1);
      } else if (e.key === 'Home' && open) {
        e.preventDefault();
        if (visibleItems.length) setActive(0);
      } else if (e.key === 'End' && open) {
        e.preventDefault();
        if (visibleItems.length) setActive(visibleItems.length - 1);
      } else if (e.key === 'Enter') {
        /* while the list is open Enter takes the option, not a newline */
        if (open && activeIndex >= 0) { e.preventDefault(); select(visibleItems[activeIndex]); }
      } else if (e.key === 'Escape') {
        if (open) { e.preventDefault(); e.stopPropagation(); close(); }
      } else if (e.key === 'Tab') {
        close();
      }
    });

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        input.value = '';
        writeValue(null);
        close();
        input.focus();
        root.dispatchEvent(new CustomEvent('webzicon:autocomplete-change', {
          bubbles: true, detail: { value: '', option: null },
        }));
      });
    }

    if (toggleBtn) {
      toggleBtn.addEventListener('mousedown', function (e) { e.preventDefault(); }); /* keep the field focused */
      toggleBtn.addEventListener('click', function () {
        if (menu.classList.contains('hidden')) {
          input.focus();
          /* the button shows everything on offer, not a filtered subset */
          if (multiline) render(currentQuery());
          else { paint(localMatches(''), ''); }
        } else {
          close();
          input.focus();
        }
      });
    }

    input.addEventListener('blur', function () {
      /* delay so option clicks land first */
      setTimeout(function () {
        close();
        if (strict && !multiline) {
          var typed = input.value.trim().toLowerCase();
          var hit = options.filter(function (o) { return o.label.toLowerCase() === typed && !o.disabled; })[0];
          if (hit) writeValue(hit);
          else {
            input.value = selected ? selected.label : '';
            writeValue(selected);
          }
        }
        syncChrome();
      }, 120);
    });

    syncChrome();

    root.wzCombo = {
      element: root,
      getValue: function () {
        if (!dirty && selected) return selected.value;
        return strict ? '' : input.value;
      },
      getOption: function () { return dirty ? null : selected; },
      setValue: function (value) {
        var hit = options.filter(function (o) { return String(o.value) === String(value); })[0];
        input.value = hit ? hit.label : (strict ? '' : String(value === null || value === undefined ? '' : value));
        writeValue(hit || null);
      },
      setOptions: function (next) { options = comboNormalize(next); },
      open: function () { render(input.value); },
      close: close,
      refresh: function () { render(input.value); },
    };
    return root.wzCombo;
  }

  /* ==========  ERROR SUMMARY (GOV.UK validation pattern)  ========== */
  /* errorSummaryShow(form, [{id: 'email', message: 'Enter your email'}], opts):
     renders a summary box at the top of the form whose links jump to each
     field, and marks the fields invalid. errorSummaryClear(form) removes
     everything.

     Focus goes to the summary by default (opts.focus 'summary'), so a screen
     reader reads every problem before the person starts fixing them, which
     is the GOV.UK pattern; opts.focus 'field' focuses the first failed field
     instead, and the summary, a role="alert", is still announced.

     Strict on the way in, forgiving on the way back: unless opts.live is
     false, a marked field that is edited until it passes its own checks
     (required, type, pattern) loses its error at once, its link leaves the
     summary, and the summary goes when nothing is left. */

  var summaryWatchers = typeof WeakMap === 'function' ? new WeakMap() : null;

  function errorSummaryShow(form, errors, opts) {
    opts = opts || {};
    errorSummaryClear(form);
    if (!errors || !errors.length) return null;
    var watchers = [];
    if (summaryWatchers) summaryWatchers.set(form, watchers);

    var box = el('div', 'error-summary');
    box.setAttribute('role', 'alert');
    box.tabIndex = -1;
    box.appendChild(el('h2', 'error-summary-title', opts.title || 'There is a problem'));

    var ul = el('ul');
    errors.forEach(function (err) {
      var field = document.getElementById(err.id);
      var li = el('li');
      var link = el('a', null, err.message);
      link.href = '#' + err.id;
      link.addEventListener('click', function (e) {
        e.preventDefault();
        if (field) field.focus();
      });
      li.appendChild(link);
      ul.appendChild(li);

      if (field) {
        field.classList.add('is-error');
        field.setAttribute('aria-invalid', 'true');
        var msg = el('p', 'form-error', err.message);
        msg.id = err.id + '-error';
        msg.setAttribute('data-wz-error', '');
        field.insertAdjacentElement('afterend', msg);
        var described = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
        if (described.indexOf(msg.id) === -1) described.push(msg.id);
        field.setAttribute('aria-describedby', described.join(' '));

        if (opts.live !== false) {
          var check = function () {
            var filled = field.type === 'checkbox' || field.type === 'radio' ? field.checked : String(field.value).trim() !== '';
            var valid = field.validity ? field.validity.valid : true;
            if (!filled || !valid) return;
            unmarkField(field);
            if (li.parentNode) li.parentNode.removeChild(li);
            if (!ul.children.length && box.parentNode) box.parentNode.removeChild(box);
            field.removeEventListener('input', check);
            field.removeEventListener('change', check);
          };
          field.addEventListener('input', check);
          field.addEventListener('change', check);
          watchers.push(function () {
            field.removeEventListener('input', check);
            field.removeEventListener('change', check);
          });
        }
      }
    });
    box.appendChild(ul);

    form.insertAdjacentElement('afterbegin', box);
    var first = opts.focus === 'field' && document.getElementById(errors[0].id);
    if (first) first.focus();
    else box.focus();
    return box;
  }

  /* take one field's error marking off: the class, aria-invalid and the
     message the summary added */
  function unmarkField(field) {
    field.classList.remove('is-error');
    field.removeAttribute('aria-invalid');
    var msg = document.getElementById(field.id + '-error');
    if (msg && msg.hasAttribute('data-wz-error')) {
      var described = (field.getAttribute('aria-describedby') || '').split(/\s+/)
        .filter(function (id) { return id && id !== msg.id; });
      if (described.length) field.setAttribute('aria-describedby', described.join(' '));
      else field.removeAttribute('aria-describedby');
      msg.parentNode.removeChild(msg);
    }
  }

  function errorSummaryClear(form) {
    var box = form.querySelector('.error-summary');
    if (box) box.parentNode.removeChild(box);
    /* stop watching the fields the last summary marked */
    var watchers = summaryWatchers && summaryWatchers.get(form);
    if (watchers) {
      watchers.forEach(function (stop) { stop(); });
      summaryWatchers.delete(form);
    }
    form.querySelectorAll('[aria-invalid="true"]').forEach(unmarkField);
  }

  /* ==========  STEPPER  ========== */
  /* WebziconUI.stepper.set(stepper, step, opts) marks step `step` (counting
     from 1) of an ol.stepper as the current one: the steps before it
     complete, with a hidden "Completed: " before their labels, and
     aria-current="step" on the current step alone. opts.errors lists the
     steps that need attention (.is-error, "Needs attention: " instead);
     without it, the steps already marked keep their mark. A finished step's
     label may be a link back to it: the link works only while its step is
     behind the current one. A wizard calls it on every move, so what the
     stepper shows and announces always matches the step on screen. */
  function stepperSet(idOrEl, step, opts) {
    var stepper = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
    if (!stepper) return;
    var errors = opts && opts.errors ? opts.errors.map(Number) : null;
    Array.prototype.forEach.call(stepper.querySelectorAll('.stepper-step'), function (item, i) {
      var n = i + 1;
      var error = errors ? errors.indexOf(n) !== -1 : item.classList.contains('is-error');
      var done = n < step && !error;
      item.classList.toggle('is-complete', done);
      item.classList.toggle('is-current', n === step);
      item.classList.toggle('is-error', error);
      if (n === step) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
      var label = item.querySelector('.stepper-label');
      if (!label) return;
      /* a link back works only to a step behind the current one */
      if (label.tagName === 'A') {
        if (n < step) {
          label.removeAttribute('aria-disabled');
          label.removeAttribute('tabindex');
        } else {
          label.setAttribute('aria-disabled', 'true');
          label.tabIndex = -1;
        }
      }
      var first = label.firstElementChild;
      var said = label.querySelector('.stepper-done')
        || (first && first.classList.contains('sr-only') ? first : null);
      var words = error ? 'Needs attention: ' : done ? 'Completed: ' : '';
      if (words && !said) {
        said = el('span', 'sr-only stepper-done');
        label.insertBefore(said, label.firstChild);
      }
      if (words) said.textContent = words;
      else if (said) said.remove();
    });
  }

  /* ==========  FILE DROP  ========== */
  /* Markup: <div class="file-drop" data-file-drop>
       <input type="file" class="file-drop-input" …> …prompt content… </div>
     The zone is click/keyboard-operable and accepts drag-and-drop; both
     paths fire a bubbling "webzicon:files-change" CustomEvent({files,
     rejected}), rejected being [{file, reason: 'type' | 'count'}]. A
     disabled input disables the zone. Upload transport is the consumer's
     job. */

  function initFileDrop(zone) {
    if (zone.hasAttribute('data-wz-ready')) return;
    zone.setAttribute('data-wz-ready', '');

    var input = zone.querySelector('input[type="file"]');
    if (!input) return;

    /* The visually hidden native input IS the focusable control (it opens
       the picker with Enter/Space natively); the zone styles :focus-within.
       Making the zone itself a button would nest interactive controls. */
    if (!input.hasAttribute('aria-label') && !input.hasAttribute('aria-labelledby')) {
      var text = zone.querySelector('.file-drop-text');
      if (text) input.setAttribute('aria-labelledby', ensureId(text, 'wz-filedrop'));
    }

    /* Sort what was chosen or dropped against the input's own rules: a
       file whose type is not in accept is rejected ('type'), and past the
       first when the input has no multiple ('count'), since a drop is not
       filtered the way the picker is. The input then holds exactly the
       accepted files, so a plain form post sends what the page shows. */
    function take(list, dropped) {
      var all = Array.prototype.slice.call(list || []);
      if (!all.length) return;
      var accept = input.getAttribute('accept');
      var files = [];
      var rejected = [];
      all.forEach(function (file) {
        if (!fileAccepts(accept, file)) rejected.push({ file: file, reason: 'type' });
        else if (!input.multiple && files.length) rejected.push({ file: file, reason: 'count' });
        else files.push(file);
      });
      if (dropped || rejected.length) {
        try {
          var dt = new DataTransfer();
          files.forEach(function (file) { dt.items.add(file); });
          input.files = dt.files;
        } catch (err) { /* an old browser keeps the input as it was */ }
      }
      zone.dispatchEvent(new CustomEvent('webzicon:files-change', {
        bubbles: true, detail: { files: files, rejected: rejected },
      }));
    }

    zone.addEventListener('click', function (e) {
      if (e.target !== input && !input.disabled) input.click();
    });
    input.addEventListener('change', function () { take(input.files, false); });

    /* the drag events are always taken, so a file dropped on a disabled
       zone is ignored rather than opened by the browser in place of the
       page */
    ['dragenter', 'dragover'].forEach(function (type) {
      zone.addEventListener(type, function (e) {
        e.preventDefault();
        if (input.disabled) {
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
          return;
        }
        zone.classList.add('is-dragover');
      });
    });
    zone.addEventListener('dragleave', function (e) {
      if (!zone.contains(e.relatedTarget)) zone.classList.remove('is-dragover');
    });
    zone.addEventListener('drop', function (e) {
      e.preventDefault();
      zone.classList.remove('is-dragover');
      if (!input.disabled) take(e.dataTransfer && e.dataTransfer.files, true);
    });
  }

  /* accept="…" as the picker reads it: extensions (.pdf), whole types
     (image/*) and exact types (application/pdf), any of which passes */
  function fileAccepts(accept, file) {
    if (!accept || !accept.trim()) return true;
    var name = String(file.name || '').toLowerCase();
    var type = String(file.type || '').toLowerCase();
    return accept.split(',').some(function (raw) {
      var rule = raw.trim().toLowerCase();
      if (!rule) return false;
      if (rule.charAt(0) === '.') return name.slice(-rule.length) === rule;
      if (rule.slice(-2) === '/*') return type.indexOf(rule.slice(0, -1)) === 0;
      return type === rule;
    });
  }

  /* ==========  ACTION MENU (APG menu-button)  ========== */
  /* For actions, not option selection. Markup: [data-menu] containing a
     .menu-trigger button and a .menu-list of .menu-item buttons. */

  function menuParts(menu) {
    return {
      trigger: menu.querySelector('.menu-trigger'),
      list: menu.querySelector('.menu-list'),
      items: menuItemsIn(menu.querySelector('.menu-list')),
    };
  }

  /* items belonging to one list — not those nested in its submenus, and
     not disabled ones (APG lets disabled items be skipped) */
  function menuItemsIn(list) {
    if (!list) return [];
    return Array.prototype.filter.call(list.querySelectorAll('.menu-item'), function (i) {
      return i.closest('.menu-list') === list
        && !i.disabled
        && i.getAttribute('aria-disabled') !== 'true';
    });
  }

  function menuSubOf(item) {
    var sub = item.closest('.menu-sub');
    return sub && sub.querySelector('.menu-item') === item ? sub : null;
  }

  function menuSubClose(sub, refocus) {
    var list = sub.querySelector('.menu-list');
    var parentItem = sub.querySelector('.menu-item');
    if (!list || list.classList.contains('hidden')) return;
    /* close deeper levels first */
    list.querySelectorAll('.menu-sub').forEach(function (deeper) { menuSubClose(deeper, false); });
    popupHide(list);
    list.classList.add('hidden');
    parentItem.setAttribute('aria-expanded', 'false');
    if (refocus) parentItem.focus();
  }

  function menuSubOpen(sub, focusFirst) {
    var list = sub.querySelector('.menu-list');
    var parentItem = sub.querySelector('.menu-item');
    if (!list) return;
    /* only one submenu open per level */
    var level = sub.parentNode;
    Array.prototype.forEach.call(level.querySelectorAll('.menu-sub'), function (other) {
      if (other !== sub && other.parentNode === level) menuSubClose(other, false);
    });
    list.classList.remove('hidden');
    popupShow(list, parentItem, { side: 'right', gap: 2 });
    parentItem.setAttribute('aria-expanded', 'true');
    if (focusFirst) {
      var items = menuItemsIn(list);
      if (items.length) items[0].focus();
    }
  }

  function menuClose(menu, refocus) {
    var p = menuParts(menu);
    if (!p.list || p.list.classList.contains('hidden')) return;
    menu.querySelectorAll('.menu-sub').forEach(function (sub) { menuSubClose(sub, false); });
    popupHide(p.list);
    p.list.classList.add('hidden');
    if (p.trigger) p.trigger.setAttribute('aria-expanded', 'false');
    if (refocus) {
      var target = p.trigger || menu.wzContextTarget;
      if (target) target.focus();
    }
  }

  function menuCloseAll(except) {
    document.querySelectorAll('[data-menu]').forEach(function (m) {
      if (m !== except) menuClose(m, false);
    });
  }

  function menuOpen(menu, focusLast) {
    menuSetupItems(menu.closest('[data-menu]') || menu);
    var p = menuParts(menu);
    if (!p.list || !p.items.length) return;
    menuCloseAll(menu);
    p.list.classList.remove('hidden');
    if (p.trigger) {
      /* a split button's menu lines up under the whole button, at least as
         wide as it, rather than starting under the arrow */
      var split = menu.classList.contains('split-btn');
      popupShow(p.list, split ? menu : p.trigger, {
        minWidth: split,
        /* data-menu-align="end": the list lines up with the trigger's end
           edge, for a menu at the end of a bar (an account menu) */
        align: menu.getAttribute('data-menu-align') === 'end' ? 'end' : 'start',
        away: function () { menuClose(menu, false); },
        returnTo: p.trigger,
      });
      p.trigger.setAttribute('aria-expanded', 'true');
    }
    /* a menu of choices opens on the current one, so the arrow keys start
       from where the person is; Up (focusLast) still starts at the end */
    var checked = null;
    for (var c = 0; c < p.items.length; c++) {
      if (p.items[c].getAttribute('role') === 'menuitemradio' && p.items[c].getAttribute('aria-checked') === 'true') { checked = p.items[c]; break; }
    }
    (focusLast ? p.items[p.items.length - 1] : (checked || p.items[0])).focus();
  }

  /* open at a point (context menus) — a virtual anchor of zero size */
  function menuOpenAt(menu, x, y) {
    menuSetupItems(menu.closest('[data-menu]') || menu);
    var p = menuParts(menu);
    if (!p.list || !p.items.length) return;
    menuCloseAll(menu);
    p.list.classList.remove('hidden');
    popupShow(p.list, {
      isConnected: true,
      getBoundingClientRect: function () {
        return { top: y, bottom: y, left: x, right: x, width: 0, height: 0 };
      },
    }, { gap: 0 });
    p.items[0].focus();
  }

  /* The text an item is found by when the user types: its label, without
     the shortcut hint, the description or an icon. */
  function menuItemText(item) {
    var label = item.querySelector('.menu-label') || item;
    var text = '';
    label.childNodes.forEach(function (n) {
      if (n.nodeType === 3) text += n.nodeValue;
      else if (n.nodeType === 1 && !n.matches('.menu-hint, .menu-description, .menu-icon')) text += n.textContent;
    });
    return text.trim().toLowerCase();
  }

  /* Type-to-jump (APG): a printable key moves to the next item whose label
     starts with what has been typed in the last half second; repeating one
     letter cycles through the items that start with it. */
  function menuTypeahead(list, items, current, key) {
    var now = Date.now();
    var buf = list.wzTypeAt && now - list.wzTypeAt < 500 ? list.wzTypeBuf + key : key;
    list.wzTypeAt = now;
    list.wzTypeBuf = buf;
    var same = buf.split('').every(function (c) { return c === buf[0]; });
    var search = same ? buf[0] : buf;
    var start = same || buf.length === 1 ? current + 1 : current;
    for (var n = 0; n < items.length; n++) {
      var item = items[(start + n) % items.length];
      if (menuItemText(item).indexOf(search) === 0) return item;
    }
    return null;
  }

  /* Roles, checked state and tabindex for every item. Idempotent, so it runs
     at setup, on refresh and at each open: items rendered after setup are
     covered without the app calling anything (JS-07). */
  function menuSetupItems(menu) {
    menu.querySelectorAll('.menu-item').forEach(function (i) {
      var radioGroup = i.getAttribute('data-menu-radio');
      var role = i.hasAttribute('data-menu-checkbox') ? 'menuitemcheckbox'
        : (radioGroup ? 'menuitemradio' : 'menuitem');
      i.setAttribute('role', role);
      if (role !== 'menuitem' && !i.hasAttribute('aria-checked')) i.setAttribute('aria-checked', 'false');
      if (i.disabled) i.setAttribute('aria-disabled', 'true');
      i.tabIndex = -1;
    });
  }

  function initMenu(menu) {
    if (menu.hasAttribute('data-wz-ready')) return;
    menu.setAttribute('data-wz-ready', '');
    var p = menuParts(menu);
    if (!p.list) return;

    if (p.trigger) {
      p.trigger.setAttribute('aria-haspopup', 'true');
      p.trigger.setAttribute('aria-expanded', 'false');
      p.trigger.setAttribute('aria-controls', ensureId(p.list, 'wz-menu'));
    }

    /* every list in the menu (root + submenus) is a popover-backed menu */
    menu.querySelectorAll('.menu-list').forEach(function (list) {
      popupInit(list);
      list.setAttribute('role', 'menu');
    });

    /* groups get a role and are labeled by their header */
    menu.querySelectorAll('.menu-group').forEach(function (group) {
      group.setAttribute('role', 'group');
      var header = group.querySelector('.menu-header');
      if (header && !group.getAttribute('aria-label')) {
        group.setAttribute('aria-labelledby', ensureId(header, 'wz-menu-group'));
      }
    });
    menu.querySelectorAll('.menu-separator').forEach(function (sep) {
      sep.setAttribute('role', 'separator');
    });
    menu.querySelectorAll('.menu-header').forEach(function (h) {
      if (!h.closest('.menu-group')) h.setAttribute('role', 'presentation');
    });

    menuSetupItems(menu);
    /* a framework that re-renders the items (a history menu, say) gets the
       new ones set up by refresh, and every open sets up what is there */
    onRefresh(menu, function () { menuSetupItems(menu); });

    /* submenu parents */
    menu.querySelectorAll('.menu-sub').forEach(function (sub) {
      var parentItem = sub.querySelector('.menu-item');
      var list = sub.querySelector('.menu-list');
      if (!parentItem || !list) return;
      parentItem.setAttribute('aria-haspopup', 'true');
      parentItem.setAttribute('aria-expanded', 'false');
      parentItem.setAttribute('aria-controls', ensureId(list, 'wz-submenu'));
      var hoverTimer = null;
      sub.addEventListener('mouseenter', function () {
        if (parentItem.disabled) return;
        hoverTimer = setTimeout(function () { menuSubOpen(sub, false); }, 120);
      });
      sub.addEventListener('mouseleave', function () {
        if (hoverTimer) clearTimeout(hoverTimer);
        menuSubClose(sub, false);
      });
      parentItem.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (list.classList.contains('hidden')) menuSubOpen(sub, true);
        else menuSubClose(sub, true);
      });
    });

    if (p.trigger) {
      p.trigger.addEventListener('click', function () {
        p.list.classList.contains('hidden') ? menuOpen(menu, false) : menuClose(menu, false);
      });
      p.trigger.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') { e.preventDefault(); menuOpen(menu, false); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); menuOpen(menu, true); }
      });
    }

    /* context menu: right-click (or the context-menu key) on a target */
    var contextSelector = menu.getAttribute('data-menu-context');
    if (contextSelector) {
      /* the menu reports its target, then opens at a point; every way of
         opening it (right-click, the keyboard, a long press) goes through
         here, so the app always hears which element it is for */
      var openFor = function (target, x, y) {
        menu.wzContextTarget = target;
        menu.dispatchEvent(new CustomEvent('webzicon:menu-context', {
          bubbles: true, detail: { target: target },
        }));
        menuOpenAt(menu, x, y);
      };
      var pressedAt = 0;
      listen(menu, document, 'contextmenu', function (e) {
        var target = e.target.closest(contextSelector);
        if (!target) return;
        e.preventDefault();
        /* Android also sends contextmenu for a long press: whichever comes
           first opens the menu, and the other stands down */
        cancelPress();
        if (Date.now() - pressedAt < 1000) return;
        openFor(target, e.clientX, e.clientY);
      });
      listen(menu, document, 'keydown', function (e) {
        if (e.key !== 'ContextMenu' && !(e.key === 'F10' && e.shiftKey)) return;
        var target = document.activeElement && document.activeElement.closest(contextSelector);
        if (!target) return;
        e.preventDefault();
        var r = target.getBoundingClientRect();
        openFor(target, r.left + 8, r.bottom - 4);
      });

      /* Touch has no right-click (iPhone Safari never sends contextmenu), so
         holding a finger on a target for half a second opens the menu.
         Moving the finger (a scroll) or lifting it early cancels; the click
         that follows the lift is swallowed so it cannot choose an item. */
      var press = null;
      var cancelPress = function () {
        if (press) clearTimeout(press.timer);
        press = null;
      };
      listen(menu, document, 'pointerdown', function (e) {
        if (e.pointerType !== 'touch') return;
        var target = e.target.closest(contextSelector);
        if (!target) return;
        cancelPress();
        press = {
          x: e.clientX,
          y: e.clientY,
          timer: setTimeout(function () {
            press = null;
            pressedAt = Date.now();
            var sel = window.getSelection && window.getSelection();
            if (sel) sel.removeAllRanges();
            openFor(target, e.clientX, e.clientY);
          }, 500),
        };
      });
      listen(menu, document, 'pointermove', function (e) {
        if (press && Math.abs(e.clientX - press.x) + Math.abs(e.clientY - press.y) > 10) cancelPress();
      });
      listen(menu, document, 'pointerup', cancelPress);
      listen(menu, document, 'pointercancel', cancelPress);
      listen(menu, document, 'click', function (e) {
        if (Date.now() - pressedAt < 700) {
          e.preventDefault();
          e.stopPropagation();
          pressedAt = 0;
        }
      }, true);
    }

    menu.addEventListener('keydown', function (e) {
      var list = e.target.closest('.menu-list');
      if (!list || !menu.contains(list)) return;
      var items = menuItemsIn(list);
      var idx = items.indexOf(e.target);
      if (idx === -1) return;
      var sub = menuSubOf(e.target);
      var parentSub = list.closest('.menu-sub');

      if (e.key === 'ArrowDown') { e.preventDefault(); items[(idx + 1) % items.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(idx - 1 + items.length) % items.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
      else if (e.key === 'ArrowRight' && sub) { e.preventDefault(); menuSubOpen(sub, true); }
      else if (e.key === 'ArrowLeft' && parentSub) { e.preventDefault(); menuSubClose(parentSub, true); }
      else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (parentSub) menuSubClose(parentSub, true);
        else menuClose(menu, true);
      } else if (e.key === 'Tab') { menuClose(menu, false); }
      else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        var hit = menuTypeahead(list, items, idx, e.key.toLowerCase());
        if (hit) { e.preventDefault(); hit.focus(); }
      }
    });

    /* activation: checkable items toggle, report the change and keep the
       menu open (data-menu-close closes it after reporting); everything
       else runs its own handler and closes the menu */
    menu.addEventListener('click', function (e) {
      var item = e.target.closest('.menu-item');
      if (!item || !menu.contains(item) || menuSubOf(item)) return;
      var role = item.getAttribute('role');
      if (role === 'menuitemcheckbox') {
        item.setAttribute('aria-checked', item.getAttribute('aria-checked') === 'true' ? 'false' : 'true');
      } else if (role === 'menuitemradio') {
        var group = item.getAttribute('data-menu-radio');
        item.closest('.menu-list').querySelectorAll('[data-menu-radio="' + cssEsc(group) + '"]').forEach(function (r) {
          r.setAttribute('aria-checked', String(r === item));
        });
      }
      if (role !== 'menuitem') {
        menu.dispatchEvent(new CustomEvent('webzicon:menu-change', {
          bubbles: true,
          detail: { item: item, checked: item.getAttribute('aria-checked') === 'true' },
        }));
        if (!item.hasAttribute('data-menu-close')) return;
      }
      menuClose(menu, true);
    });
  }

  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-menu]')) menuCloseAll(null);
  });

  /* ==========  MEGA MENU  ========== */
  /* Large multi-column navigation panels. Deliberately NOT role="menu":
     these hold links, so they follow the APG disclosure pattern — the
     trigger is a button with aria-expanded/aria-controls, the panel is a
     plain region, and Tab moves through the links normally. Menus of
     commands are the Action Menu component instead.
     <div class="mega" data-mega [data-mega-hover] [data-mega-full="selector"]>
       <button class="mega-trigger">Products</button>
       <div class="mega-panel hidden"> …columns, footer… </div>
     </div>
     Panels render in the top layer, so a nav bar can clip its overflow
     without trapping them. Fires webzicon:mega-toggle. */

  function megaParts(root) {
    return {
      trigger: root.querySelector('.mega-trigger'),
      panel: root.querySelector('.mega-panel'),
    };
  }

  function megaAnchor(root, trigger) {
    var sel = root.getAttribute('data-mega-full');
    if (sel === null) return trigger;
    /* bare, or "true" as React writes a bare attribute: the nearest bar */
    var box = sel && sel !== 'true' ? document.querySelector(sel) : root.closest('.navbar, .app-shell, body');
    if (!box) return trigger;
    /* vertical from the trigger, horizontal from the container, measured
       fresh on every reposition */
    return {
      isConnected: true,
      getBoundingClientRect: function () {
        var v = trigger.getBoundingClientRect();
        var h = box.getBoundingClientRect();
        return { top: v.top, bottom: v.bottom, height: v.height, left: h.left, right: h.right, width: h.width };
      },
    };
  }

  function megaClose(root, refocus) {
    var p = megaParts(root);
    if (!p.panel || p.panel.classList.contains('hidden')) return;
    popupHide(p.panel);
    p.panel.classList.add('hidden');
    p.trigger.setAttribute('aria-expanded', 'false');
    if (refocus) p.trigger.focus();
    root.dispatchEvent(new CustomEvent('webzicon:mega-toggle', {
      bubbles: true, detail: { open: false },
    }));
  }

  function megaCloseAll(except) {
    document.querySelectorAll('[data-mega]').forEach(function (m) {
      if (m !== except) megaClose(m, false);
    });
  }

  function megaOpen(root, focusFirst) {
    var p = megaParts(root);
    if (!p.panel || !p.trigger) return;
    megaCloseAll(root);
    p.panel.classList.remove('hidden');
    popupShow(p.panel, megaAnchor(root, p.trigger), {
      matchWidth: root.hasAttribute('data-mega-full'),
      fitHeight: true,
      away: function () { megaClose(root, false); },
      returnTo: p.trigger,
    });
    p.trigger.setAttribute('aria-expanded', 'true');
    if (focusFirst) {
      var first = p.panel.querySelector('a, button, [tabindex]:not([tabindex="-1"])');
      if (first) first.focus();
    }
    root.dispatchEvent(new CustomEvent('webzicon:mega-toggle', {
      bubbles: true, detail: { open: true },
    }));
  }

  function initMega(root) {
    if (root.hasAttribute('data-wz-ready')) return;
    root.setAttribute('data-wz-ready', '');
    var p = megaParts(root);
    if (!p.trigger || !p.panel) return;

    popupInit(p.panel);
    p.trigger.setAttribute('aria-expanded', 'false');
    p.trigger.setAttribute('aria-controls', ensureId(p.panel, 'wz-mega'));

    p.trigger.addEventListener('click', function () {
      if (p.panel.classList.contains('hidden')) megaOpen(root, false);
      else megaClose(root, false);
    });

    p.trigger.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); megaOpen(root, true); }
    });

    /* hover mode: open on intent, close on a short grace period. The panel
       is a DOM descendant even while it renders in the top layer, so
       pointer tracking on the root covers both. */
    if (root.hasAttribute('data-mega-hover')) {
      var openTimer = null;
      var closeTimer = null;
      root.addEventListener('mouseenter', function () {
        clearTimeout(closeTimer);
        /* switching between adjacent panels is instant */
        var sibling = document.querySelector('[data-mega] .mega-panel:not(.hidden)');
        var delay = sibling && !root.contains(sibling) ? 0 : 120;
        openTimer = setTimeout(function () { megaOpen(root, false); }, delay);
      });
      root.addEventListener('mouseleave', function () {
        clearTimeout(openTimer);
        closeTimer = setTimeout(function () { megaClose(root, false); }, 180);
      });
    }

    /* Escape closes from anywhere inside; Tabbing past the last link closes */
    root.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !p.panel.classList.contains('hidden')) {
        e.preventDefault();
        e.stopPropagation();
        megaClose(root, true);
      }
    });
    root.addEventListener('focusout', function (e) {
      if (p.panel.classList.contains('hidden')) return;
      if (focusLeft(root, e)) megaClose(root, false);
    });

    /* following a link closes the panel */
    p.panel.addEventListener('click', function (e) {
      if (e.target.closest('a')) megaClose(root, false);
    });
  }

  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-mega]')) megaCloseAll(null);
  });

  /* ==========  SORTABLE TABLE HEADERS  ========== */
  /* <table class="table" data-sortable> with data-sort on sortable <th>.
     Wraps header text in a button, manages aria-sort, sorts rows by cell
     text (numeric-aware), fires "webzicon:sort-change" on the table. */

  function initSortableTable(table) {
    /* its own marker: a table often carries several behaviors, and init marks
       the element data-wz-ready after the first one runs */
    if (table.hasAttribute('data-wz-sortable')) return;
    table.setAttribute('data-wz-sortable', '');
    var headers = Array.prototype.slice.call(table.querySelectorAll('thead th'));
    /* External sorting: the library owns the header state and the event, the
       application owns the rows. A framework that renders the rows (Blazor,
       React) must not have them moved under it, and a virtualized table only
       has a window of its rows in the DOM, so sorting what is there would be
       wrong as well as harmful. */
    var external = table.getAttribute('data-sortable') === 'external' || isVirtualTable(table);

    headers.forEach(function (th, colIndex) {
      if (!th.hasAttribute('data-sort')) return;
      /* A framework renders the button itself, so the header's content stays
         where the framework put it; only plain markup is restructured. */
      var btn = th.querySelector('.table-sort-btn');
      if (!btn) {
        btn = el('button', 'table-sort-btn');
        btn.type = 'button';
        while (th.firstChild) btn.appendChild(th.firstChild);
        th.appendChild(btn);
      }
      if (!th.hasAttribute('aria-sort')) th.setAttribute('aria-sort', 'none');

      btn.addEventListener('click', function () {
        var dir = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
        headers.forEach(function (h) {
          if (h.hasAttribute('data-sort')) h.setAttribute('aria-sort', h === th ? dir : 'none');
        });

        if (!external) {
          var tbody = table.querySelector('tbody');
          var rows = tableDataRows(table, true);
          var collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
          /* data-sort-value on a cell sorts by that instead of the text it
             shows, so "3 days ago" or "$1.2k" can sort by the real value */
          var key = function (row) {
            var cell = row.cells[colIndex];
            if (!cell) return '';
            var v = cell.getAttribute('data-sort-value');
            return (v !== null ? v : cell.textContent).trim();
          };
          rows.sort(function (a, b) {
            var av = key(a);
            var bv = key(b);
            return dir === 'ascending' ? collator.compare(av, bv) : collator.compare(bv, av);
          });
          rows.forEach(function (r) { tbody.appendChild(r); });
        }

        table.dispatchEvent(new CustomEvent('webzicon:sort-change', {
          bubbles: true,
          detail: { column: colIndex, key: th.getAttribute('data-sort') || null, direction: dir, external: external },
        }));
      });
    });
  }

  /* ==========  TABLE ROW HELPERS AND VIRTUAL TABLES  ========== */
  /* A virtual table (table[data-virtual]) renders a window onto a longer list:
     the framework keeps only the visible rows in the DOM and pads above and
     below with spacer rows (Blazor's <Virtualize> renders each spacer as an
     element with aria-hidden="true" and an inline height). Rows carry their
     position in the full list as aria-rowindex (the header row is 1), and the
     table carries the total as aria-rowcount. The behaviors below read those
     instead of DOM order wherever DOM order would lie. */
  function isVirtualTable(table) { return table.hasAttribute('data-virtual'); }

  function isSpacerRow(r) { return r.getAttribute('aria-hidden') === 'true' || !r.cells.length; }

  /* Rows that hold data: not spacers, and (unless includeHidden) not hidden
     or detail rows. */
  function tableDataRows(table, includeHidden) {
    var body = table.tBodies[0];
    if (!body) return [];
    return Array.prototype.filter.call(body.rows, function (r) {
      if (isSpacerRow(r)) return false;
      return includeHidden || (!r.classList.contains('hidden') && !r.classList.contains('table-detail-row'));
    });
  }

  function rowIndexOf(r) {
    var v = parseInt(r.getAttribute('aria-rowindex'), 10);
    return isNaN(v) ? null : v;
  }

  /* The element that scrolls the table: its .table-container when that is
     scrollable, otherwise the page. */
  function tableScrollBox(table) {
    var box = table.closest('.table-container');
    if (box && box.scrollHeight > box.clientHeight + 1) return box;
    return document.scrollingElement || document.documentElement;
  }

  /* Scroll a row into view inside its table's scroll box, below a sticky
     header rather than under it: scrollIntoView alone aligns the row with the
     box's top edge, where the header covers it, and a focused row must never
     be hidden (WCAG 2.4.11). */
  function revealRow(table, row) {
    var boxEl = tableScrollBox(table);
    var box = boxEl === document.scrollingElement || boxEl === document.documentElement
      ? { top: 0, bottom: window.innerHeight }
      : boxEl.getBoundingClientRect();
    /* the stuck header starts inside the container's top border, so its
       bottom edge is the border plus the header's height */
    var sticky = table.closest('.table-sticky') && table.tHead
      ? (boxEl.clientTop || 0) + table.tHead.getBoundingClientRect().height : 0;
    var at = row.getBoundingClientRect();
    if (at.top < box.top + sticky) boxEl.scrollTop -= (box.top + sticky) - at.top;
    else if (at.bottom > box.bottom) boxEl.scrollTop += at.bottom - box.bottom;
    /* and the container itself on screen, if the page has scrolled it away */
    if (boxEl.scrollIntoView && boxEl !== document.scrollingElement && boxEl !== document.documentElement) {
      var outer = boxEl.getBoundingClientRect();
      if (outer.top < 0 || outer.bottom > window.innerHeight) boxEl.scrollIntoView({ block: 'nearest' });
    }
  }

  /* Resolve with test()'s first truthy result, checked each frame, or with
     null after a timeout -- the framework renders newly scrolled rows on its
     own schedule, so code that scrolls a virtual table waits for them. */
  function waitFor(test, timeout) {
    return new Promise(function (resolve) {
      var start = Date.now();
      (function check() {
        var found = test();
        if (found) return resolve(found);
        if (Date.now() - start > (timeout || 1500)) return resolve(null);
        requestAnimationFrame(check);
      }());
    });
  }

  /* data-virtual: keep the row stripes tied to each row's place in the whole
     list (DOM order shifts by one every time the window moves an odd number
     of rows, which would make the stripes flicker), and keep exactly one row
     in the tab order for row navigation as rows come and go. */
  function initVirtualTable(table) {
    if (table.hasAttribute('data-wz-virtual')) return;
    table.setAttribute('data-wz-virtual', '');
    function sync() {
      var rows = tableDataRows(table);
      rows.forEach(function (r) {
        var i = rowIndexOf(r);
        /* the first data row is aria-rowindex 2 and is striped, matching
           .table-striped on an ordinary table */
        if (i === null) r.removeAttribute('data-wz-alt');
        else if (i % 2 === 0) r.setAttribute('data-wz-alt', '');
        else r.removeAttribute('data-wz-alt');
      });
      if (table.hasAttribute('data-row-nav') && rows.length) {
        /* The record that has the roving tab stop is remembered by list
           position (table.wzActiveRowIndex, set by row navigation). When a
           re-render moves that record to another element, or another record
           onto the focused element, move the tab stop -- and focus, if it is
           inside the table -- to the element now showing that record. */
        var want = table.wzActiveRowIndex;
        var owner = want != null ? rows.filter(function (r) { return rowIndexOf(r) === want; })[0] : null;
        var active = document.activeElement;
        var focusedHere = active && active.tagName === 'TR' && table.contains(active);
        if (owner) {
          rows.forEach(function (r) { r.tabIndex = r === owner ? 0 : -1; });
          if (focusedHere && active !== owner) {
            owner.focus({ preventScroll: true });
            /* the record may sit in the overscan rows just outside the visible
               part of the container */
            revealRow(table, owner);
          }
        } else {
          var current = rows.filter(function (r) { return r.getAttribute('tabindex') === '0'; });
          if (!current.length || (want != null && focusedHere)) {
            /* the remembered record is scrolled out of the window (the reader
               scrolled away with the wheel): keep one tab stop on a visible
               row; the next arrow key moves from whatever row has focus */
            rows.forEach(function (r) { r.tabIndex = -1; });
            rows[0].tabIndex = 0;
          } else {
            rows.forEach(function (r) { if (r.getAttribute('tabindex') !== '0') r.tabIndex = -1; });
          }
        }
      }
    }
    sync();
    if (window.MutationObserver) {
      var mo = new MutationObserver(sync);
      mo.observe(table, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-rowindex'] });
      onDestroy(table, function () { mo.disconnect(); });
    }
  }

  /* ==========  PASSWORD SHOW/HIDE  ========== */

  /* A .password-toggle button the app renders inside the wrapper is used
     as it is: the script writes only its aria-pressed and the input's
     type, never its content, so a framework that owns the wrapper keeps
     every node it rendered; give that button one fixed name, such as
     aria-label="Show password". Without one, the script adds its own: an
     eye (.password-toggle-eye) by default, or the words Show and Hide with
     data-password-toggle="text". The
     password is hidden again when its form resets or its dialog closes, so
     a reused dialog never shows the next person's password as it is typed. */
  function initPasswordToggle(wrap) {
    if (wrap.hasAttribute('data-wz-ready')) return;
    wrap.setAttribute('data-wz-ready', '');
    var input = wrap.querySelector('input');
    if (!input) return;

    /* the default toggle is an eye drawn by the CSS, named for a screen
       reader and explained by a tooltip; data-password-toggle="text" asks
       for the words Show and Hide instead */
    var words = wrap.getAttribute('data-password-toggle') === 'text';
    var btn = wrap.querySelector('.password-toggle');
    var adopted = !!btn;
    if (!adopted) {
      btn = el('button', 'btn-icon btn-sm password-toggle' + (words ? '' : ' password-toggle-eye'), words ? 'Show' : '');
      btn.type = 'button';
    }
    function label(on) {
      if (adopted) return;
      btn.setAttribute('aria-label', on ? 'Hide password' : 'Show password');
      if (words) { btn.textContent = on ? 'Hide' : 'Show'; return; }
      btn.setAttribute('data-tooltip-title', on ? 'Hide password' : 'Show password');
      btn.setAttribute('data-tooltip', on ? 'Hides it again before anyone nearby sees it.' : 'Shows what you typed, so you can check it.');
    }
    function show(on) {
      if (!input.isConnected) input = wrap.querySelector('input') || input;
      input.type = on ? 'text' : 'password';
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      label(on);
    }
    btn.setAttribute('aria-pressed', input.type === 'text' ? 'true' : 'false');
    label(input.type === 'text');
    btn.addEventListener('click', function () { show(input.type !== 'text'); });
    if (!adopted) wrap.appendChild(btn);

    /* a disabled field's toggle is disabled with it, so a managed password
       cannot be revealed; the toggle follows the field if that changes
       later, and a field disabled while it shows is hidden again */
    watchLock(wrap, input, function () {
      var off = input.disabled;
      if (btn.disabled !== off) btn.disabled = off;
      if (off && input.type === 'text') show(false);
    });

    if (input.form) listen(wrap, input.form, 'reset', function () { show(false); });
    function onClose(e) { if (e.target.contains && e.target.contains(wrap)) show(false); }
    listen(wrap, document, 'webzicon:modal-close', onClose);
    listen(wrap, document, 'webzicon:drawer-close', onClose);

    /* "Caps Lock is on" under the field while it has focus. A browser only
       reports Caps Lock with a key event, so the line appears at the first
       key pressed in the field and goes when the field loses focus. The
       line stays in the page and only its text changes, so the polite live
       region is announced reliably, and the field is described by it. A
       p.password-caps the app renders after the wrapper is used as it is;
       otherwise the script adds one. */
    var caps = wrap.nextElementSibling;
    var capsOwned = !(caps && caps.classList.contains('password-caps'));
    if (capsOwned) {
      caps = el('p', 'form-help password-caps');
      wrap.insertAdjacentElement('afterend', caps);
      onDestroy(wrap, function () { caps.remove(); });
    }
    caps.setAttribute('aria-live', 'polite');
    var capsId = ensureId(caps, 'wz-caps');
    describedByAdd(input, capsId);
    onDestroy(wrap, function () { describedByRemove(input, capsId); });
    function capsSay(text) { if (caps.textContent !== text) caps.textContent = text; }
    function capsCheck(e) {
      if (e.getModifierState) capsSay(e.getModifierState('CapsLock') ? 'Caps Lock is on.' : '');
    }
    listen(wrap, wrap, 'keydown', capsCheck);
    listen(wrap, wrap, 'keyup', capsCheck);
    listen(wrap, wrap, 'focusout', function (e) {
      if (!wrap.contains(e.relatedTarget)) capsSay('');
    });
  }

  /* ==========  CHARACTER COUNTER  ========== */
  /* On an input/textarea with maxlength + data-char-counter. The visible
     count updates with every keystroke; a screen reader hears it only once
     typing pauses (a hidden polite region, filled a second after the last
     key), so a fast typist is not followed by a queue of numbers. A paste
     that does not fit is cut by the browser, and the counter says how much
     was dropped. The count goes after any help text that follows the field,
     so the field's own help reads first. */

  var COUNTER_PAUSE = 1000;

  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

  function initCharCounter(field) {
    if (field.hasAttribute('data-wz-ready')) return;
    field.setAttribute('data-wz-ready', '');
    var max = parseInt(field.getAttribute('maxlength'), 10);
    if (!max) return;

    var msg = el('p', 'form-help char-counter');
    msg.id = ensureId(field, 'wz-field') + '-counter';
    var said = el('span', 'sr-only');
    said.setAttribute('aria-live', 'polite');
    var cut = el('span', 'char-counter-cut');
    var described = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
    described.push(msg.id);
    field.setAttribute('aria-describedby', described.join(' '));
    /* after the help text that follows the field, if any */
    var after = field;
    while (after.nextElementSibling && after.nextElementSibling.classList.contains('form-help')
      && !after.nextElementSibling.classList.contains('char-counter')) after = after.nextElementSibling;
    after.insertAdjacentElement('afterend', msg);
    msg.insertAdjacentElement('afterend', said);

    var pauseTimer = null;
    function text(left) {
      return 'You have ' + plural(left, 'character') + ' remaining';
    }
    function update() {
      var left = max - field.value.length;
      msg.textContent = text(left) + (cut.textContent ? '.' : '');
      if (cut.textContent) msg.appendChild(cut);
      msg.classList.toggle('char-counter-warn', left <= Math.max(5, Math.floor(max * 0.1)));
      clearTimeout(pauseTimer);
      pauseTimer = setTimeout(function () {
        said.textContent = text(max - field.value.length) + (cut.textContent ? '. ' + cut.textContent.trim() : '');
      }, COUNTER_PAUSE);
    }
    function onPaste(e) {
      var pasted = (e.clipboardData || window.clipboardData);
      pasted = pasted ? pasted.getData('text') : '';
      var selected = (field.selectionEnd || 0) - (field.selectionStart || 0);
      var room = max - field.value.length + selected;
      var over = pasted.length - room;
      cut.textContent = over > 0 ? ' ' + plural(over, 'character') + ' from your paste did not fit.' : '';
    }
    function onInput(e) {
      /* a note about a cut paste lasts until the next edit that is not that paste */
      if (e.inputType && e.inputType !== 'insertFromPaste') cut.textContent = '';
      update();
    }
    field.addEventListener('paste', onPaste);
    field.addEventListener('input', onInput);
    update();
  }

  /* ==========  COPY BUTTON  ========== */
  /* [data-copy="text"] or [data-copy-target="#selector"]. Announces the
     result in a shared polite live region and sets .is-copied for two
     seconds or until the button loses focus (a .copy-check inside swaps in
     for the .copy-icon meanwhile). With
     data-copy-toast the result is a toast instead, seen as well as heard,
     for a control that goes away when used, such as a menu item; a value
     replaces the success text (REQ-UI-34). */

  var copyRegion = null;
  function announceCopy(text) {
    if (!copyRegion || !document.body.contains(copyRegion)) {
      copyRegion = el('div', 'sr-only');
      copyRegion.setAttribute('role', 'status');
      document.body.appendChild(copyRegion);
    }
    copyRegion.textContent = '';
    setTimeout(function () { copyRegion.textContent = text; }, 50);
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-copy], [data-copy-target]');
    if (!btn) return;
    var text = btn.getAttribute('data-copy');
    var toast = btn.hasAttribute('data-copy-toast');
    /* the toast announces itself, so it replaces the live region rather
       than adding to it */
    function report(message, ok) {
      if (!toast) { announceCopy(message); return; }
      toastShow(ok && btn.getAttribute('data-copy-toast') || message, { variant: ok ? 'success' : 'danger' });
    }
    if (!text) {
      var target = document.querySelector(btn.getAttribute('data-copy-target') || '');
      if (!target) return;
      if ('value' in target && target.value !== undefined && target.tagName !== 'BUTTON') {
        text = target.value || target.textContent;
      } else if (target.querySelector('[data-copy-skip]')) {
        /* a code block copies the code, not its line numbers or the words
           it gives screen readers for a marked or changed line */
        var copy = target.cloneNode(true);
        copy.querySelectorAll('[data-copy-skip]').forEach(function (g) { g.remove(); });
        text = copy.textContent;
      } else if (target.closest('pre') || target.querySelector('pre')) {
        text = target.textContent;
      } else {
        /* the text as it reads on screen: an address keeps its line breaks
           and loses the indentation of the markup around it */
        text = (target.innerText || target.textContent).trim();
      }
    }
    if (!navigator.clipboard) { report('Copy is not available in this browser'); return; }
    navigator.clipboard.writeText(text).then(function () {
      /* .is-copied stays for two seconds, or until focus leaves the button,
         whichever comes first; a second copy restarts the clock */
      function settle() {
        clearTimeout(btn.wzCopyTimer);
        btn.classList.remove('is-copied');
        btn.removeEventListener('blur', settle);
      }
      settle();
      btn.classList.add('is-copied');
      report('Copied to clipboard', true);
      btn.wzCopyTimer = setTimeout(settle, 2000);
      btn.addEventListener('blur', settle);
    }).catch(function () {
      report('Copy failed');
    });
  });

  /* ==========  SEGMENTED BUTTON GROUP  ========== */
  /* <div class="btn-group" data-segmented role="group" aria-label="…">:
     exactly one button pressed at a time; clicking moves aria-pressed and
     fires webzicon:segment-change with the button. A .toolbar-group with
     data-segmented works the same way with icon buttons. */

  var SEGMENT = '.btn, .btn-icon';

  function initSegmented(group) {
    if (group.wzSegmented) return;
    group.wzSegmented = true;
    var buttons = group.querySelectorAll(SEGMENT);
    buttons.forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'true' : 'false');
    });
    function press(btn) {
      group.querySelectorAll(SEGMENT).forEach(function (b) {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      indicatorSync(group);
    }
    indicatorInit(group, ':is(' + SEGMENT + ')[aria-pressed="true"]');
    group.addEventListener('click', function (e) {
      var btn = e.target.closest(SEGMENT);
      if (!btn || !group.contains(btn) || btn.getAttribute('aria-pressed') === 'true') return;
      press(btn);
      btn.dispatchEvent(new CustomEvent('webzicon:segment-change', {
        bubbles: true,
        detail: { button: btn, value: btn.value || btn.textContent.trim() || btn.getAttribute('aria-label') },
      }));
    });
  }

  /* ==========  DISMISS (alerts, banners)  ========== */
  /* data-wz-dismiss.
     A filter .chip says what came off: webzicon:chip-remove (cancelable)
     fires on it first, focus moves to the next chip's button, or the one
     before, or the row's return target, and the chips left slide into
     place. A [data-wz-clear-chips] button in the .filter-chips row (or
     anywhere, naming the row by selector) takes every chip off with one
     webzicon:chips-clear (cancelable). */

  /* the filter a chip stands for: its data-value, or the words it shows */
  function chipValue(chip) {
    if (chip.hasAttribute('data-value')) return chip.getAttribute('data-value');
    var words = '';
    chip.childNodes.forEach(function (n) {
      if (n.nodeType === 3 || (n.nodeType === 1 && !n.classList.contains('chip-field') && !n.matches('button'))) words += n.textContent;
    });
    return words.replace(/\s+/g, ' ').trim();
  }

  /* where focus goes once no chip is left: data-chips-return names it,
     otherwise the search in the filter bar the row sits in or follows */
  function chipsReturn(row) {
    var sel = row.getAttribute('data-chips-return');
    var target = sel ? document.querySelector(sel) : null;
    if (!target) {
      var bar = row.closest('.filter-bar');
      for (var n = row.previousElementSibling; !bar && n; n = n.previousElementSibling) {
        bar = n.matches('.filter-bar') ? n : n.querySelector('.filter-bar');
      }
      target = bar && bar.querySelector('input[type="search"], .form-input');
    }
    return target;
  }

  /* the chip goes, and whatever came after it slides back into its place
     rather than jumping (transform only; reduced motion zeroes the time) */
  function removeChipNode(chip) {
    var row = chip.parentNode;
    removeWithFade(chip, function () {
      var rest = Array.prototype.filter.call(row.children, function (c) { return c !== chip; });
      var first = rest.map(function (c) { return c.getBoundingClientRect(); });
      row.removeChild(chip);
      rest.forEach(function (c, i) {
        var r = c.getBoundingClientRect();
        var dx = first[i].left - r.left;
        var dy = first[i].top - r.top;
        if (!dx && !dy) return;
        c.style.transition = 'none';
        c.style.transform = 'translate(' + dx + 'px, ' + dy + 'px)';
        c.getBoundingClientRect();
        c.style.transition = 'transform var(--duration-base) var(--ease-out)';
        c.style.transform = '';
        var tidy = function () { c.style.transition = ''; c.removeEventListener('transitionend', tidy); };
        c.addEventListener('transitionend', tidy);
        setTimeout(tidy, 400);
      });
    });
  }

  function liveChips(row) {
    return Array.prototype.filter.call(row.querySelectorAll('.chip'), function (c) { return !c.wzDismissing; });
  }

  function dismissChip(chip) {
    var row = chip.closest('.filter-chips') || chip.parentNode;
    var chips = liveChips(row);
    var i = chips.indexOf(chip);
    /* always carried on: the button is going, and a pointer click in Safari
       never focused it, so the focus would otherwise stay wherever it last
       was. After a pointer click the browser shows no ring for it. */
    var go = chip.dispatchEvent(new CustomEvent('webzicon:chip-remove', {
      bubbles: true, cancelable: true,
      detail: { chip: chip, value: chipValue(chip), remaining: chips.length - 1 },
    }));
    if (!go) return;
    var other = chips[i + 1] || chips[i - 1];
    var next = other && other.isConnected ? other.querySelector('.chip-remove, [data-wz-dismiss]') : chipsReturn(row);
    if (next) next.focus();
    /* a framework that re-rendered the row from the event has already
       taken the chip away */
    if (chip.isConnected) removeChipNode(chip);
  }

  /* the button sits in the row, or names it: data-wz-clear-chips="#chips" */
  function clearChips(btn) {
    var row = btn.closest('.filter-chips');
    var named = btn.getAttribute('data-wz-clear-chips');
    if (!row && named) row = document.querySelector(named);
    if (!row) return;
    var chips = liveChips(row);
    if (!chips.length) return;
    var go = row.dispatchEvent(new CustomEvent('webzicon:chips-clear', {
      bubbles: true, cancelable: true,
      detail: { chips: chips, values: chips.map(chipValue) },
    }));
    if (!go) return;
    var back = chipsReturn(row);
    if (back) back.focus();
    chips.forEach(function (c) { removeWithFade(c); });
  }

  document.addEventListener('click', function (e) {
    var clear = e.target.closest('[data-wz-clear-chips]');
    if (clear) clearChips(clear);
  });

  /* Where focus goes when a message it was in is dismissed: the element the
     message names with data-dismiss-return, or the next focusable element
     after it, or the one before it. Without this, focus would fall to the
     page body and a keyboard user would start again from the top. */
  function dismissReturn(target) {
    var sel = target.getAttribute('data-dismiss-return');
    var named = sel ? document.querySelector(sel) : null;
    if (named) return named;
    var all = Array.prototype.slice.call(document.querySelectorAll(FOCUSABLE)).filter(function (el) {
      return !target.contains(el) && el.getClientRects().length && !el.closest('[inert], [hidden]');
    });
    var after = all.filter(function (el) {
      return target.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING;
    });
    return after[0] || all.filter(function (el) {
      return target.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING;
    }).pop() || null;
  }

  /* An alert, banner or callout fires its own cancelable event on the
     message (webzicon:alert-dismiss, webzicon:site-banner-dismiss or
     webzicon:callout-dismiss), so the app can remember that it was closed
     or keep it; focus moves on before the message fades, if it was inside
     it. The names are literal so the API reference finds each one. */
  function dismissMessage(target, btn) {
    var detail = { button: btn };
    var ev = target.classList.contains('callout')
      ? new CustomEvent('webzicon:callout-dismiss', { bubbles: true, cancelable: true, detail: detail })
      : target.classList.contains('site-banner')
        ? new CustomEvent('webzicon:site-banner-dismiss', { bubbles: true, cancelable: true, detail: detail })
        : new CustomEvent('webzicon:alert-dismiss', { bubbles: true, cancelable: true, detail: detail });
    if (!target.dispatchEvent(ev)) return;
    var active = document.activeElement;
    if (active && target.contains(active)) {
      var next = dismissReturn(target);
      if (next) {
        if (!next.matches(FOCUSABLE) && !next.hasAttribute('tabindex')) next.setAttribute('tabindex', '-1');
        next.focus();
      }
    }
    removeWithFade(target);
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-wz-dismiss]');
    if (!btn) return;
    var target = btn.closest('.alert, .site-banner, .callout, .chip');
    if (!target) return;
    if (target.classList.contains('chip')) dismissChip(target);
    else dismissMessage(target, btn);
  });

  /* ==========  BACK TO TOP  ========== */
  /* [data-back-to-top]: revealed after a viewport of scrolling; sends
     focus back to #main (or data-back-to-top-target) so keyboard users
     actually land at the top. It watches whatever actually scrolls: the
     target itself or its nearest scrolling ancestor (an App Shell's
     .shell-workspace, a long side panel), or the window when nothing inside
     the page does. Placed inside the panel it watches, it gets .is-contained
     and sticks to that panel's bottom. The scroll back up is smooth, and
     instant under reduced motion. data-back-to-top-reveal="up" shows it
     only while the person scrolls back up; .back-to-top-progress draws how
     far down they are around its edge, from --back-to-top-progress (0 to 1). */

  function scrollerOf(el) {
    for (var n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      var oy = getComputedStyle(n).overflowY;
      if (oy === 'auto' || oy === 'scroll') return n;
    }
    return null;
  }

  function initBackToTop(btn) {
    if (btn.hasAttribute('data-wz-ready')) return;
    btn.setAttribute('data-wz-ready', '');

    var targetOf = function () {
      return document.querySelector(btn.getAttribute('data-back-to-top-target') || '#main');
    };
    var box = targetOf() ? scrollerOf(targetOf()) : null;
    btn.classList.toggle('is-contained', !!box && box.contains(btn) && !box.classList.contains('shell-workspace'));

    /* data-back-to-top-after="240" reveals it after that many pixels
       instead, for pages that scroll a little rather than a lot */
    var after = parseInt(btn.getAttribute('data-back-to-top-after'), 10);
    var lastTop = 0;
    var lastFull = -1;
    var goingUp = false;
    var ticking = false;
    function update() {
      ticking = false;
      var top = box ? box.scrollTop : window.scrollY;
      var view = box ? box.clientHeight : window.innerHeight;
      var full = box ? box.scrollHeight : document.documentElement.scrollHeight;
      /* Hiding the button at the end of a panel shortens it, and the
         browser pulls the scroll position back to the new end. That is not
         the person scrolling up, or an up-only button would flicker there.
         Otherwise a few pixels either way are not a change of direction. */
      var pulledBack = top < lastTop && full < lastFull && top >= full - view - 1;
      if (pulledBack) lastTop = top;
      else {
        if (top < lastTop - 4) goingUp = true;
        else if (top > lastTop + 4) goingUp = false;
        if (Math.abs(top - lastTop) > 4) lastTop = top;
      }
      lastFull = full;
      var past = top >= (after >= 0 ? after : view);
      /* a focused button never vanishes from under the keyboard */
      var upOnly = btn.getAttribute('data-back-to-top-reveal') === 'up';
      var show = past && (!upOnly || goingUp || document.activeElement === btn);
      btn.classList.toggle('hidden', !show);
      btn.style.setProperty('--back-to-top-progress', String(full > view ? Math.min(1, top / (full - view)) : 0));
    }
    listen(btn, box || document, 'scroll', function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    }, { passive: true });
    update();

    btn.addEventListener('click', function () {
      var how = { top: 0, behavior: motionReduced() ? 'auto' : 'smooth' };
      if (box) box.scrollTo(how);
      else window.scrollTo(how);
      var target = targetOf();
      if (target) {
        if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
    });
  }

  /* ==========  EXTERNAL LINKS  ========== */
  /* data-external-links on a container, such as an article made from
     Markdown, marks every link in it that leaves the site: .link-external
     draws the mark, and a hidden " (opens in new tab)" or " (external
     site)" says it to a screen reader. data-external-links="new-tab" also
     opens them in a new tab, with rel="noopener". Links to this site, links
     that are not http or https, and links already marked are left alone,
     and WebziconUI.init(container) marks links added later. */

  function initExternalLinks(box) {
    var newTab = box.getAttribute('data-external-links') === 'new-tab';
    box.querySelectorAll('a[href]').forEach(function (a) {
      if (a.classList.contains('link-external')) return;
      var url;
      try { url = new URL(a.getAttribute('href'), window.location.href); } catch (err) { return; }
      if (!/^https?:$/.test(url.protocol) || url.origin === window.location.origin) return;
      a.classList.add('link-external');
      if (newTab && !a.hasAttribute('target')) a.target = '_blank';
      var blank = a.target === '_blank';
      if (blank) {
        var rel = (a.getAttribute('rel') || '').split(/\s+/).filter(Boolean);
        if (rel.indexOf('noopener') < 0) rel.push('noopener');
        a.setAttribute('rel', rel.join(' '));
      }
      a.appendChild(el('span', 'sr-only', blank ? ' (opens in new tab)' : ' (external site)'));
    });
  }

  /* ==========  INPUT MASKING  ========== */
  /* [data-mask="ssn|ein|phone|zip"] or a pattern of your own in
     data-mask-pattern: # is a digit, A a letter (capitalized), * a letter
     or digit, and anything else is punctuation put in as the person
     reaches it. Fixed letters (WZ- in WZ-####) are punctuation too.
     Formats as typed or pasted, keeps the cursor where the person is
     typing, and with data-mask-raw="name" keeps a hidden field of that
     name holding only what went into the slots. */

  var MASKS = {
    ssn: '###-##-####',
    ein: '##-#######',
    phone: '(###) ###-####',
    zip: '#####-####',
  };
  var MASK_SLOTS = { '#': /\d/, 'A': /[A-Za-z]/, '*': /[A-Za-z0-9]/ };

  /* Walks the text against the pattern: a character that fits the next
     slot is kept, punctuation is put in where the pattern has it (and a
     typed copy of it counts as that punctuation), and anything else is
     dropped. Punctuation is only added before a kept character, so a
     partly typed value never ends in a dash the person has not reached.
     The walk goes left to right, so formatting the text before the cursor
     gives the cursor's new place. */
  function maskFormat(pattern, text) {
    var out = '';
    var raw = '';
    var pending = '';
    var p = 0;
    for (var i = 0; i < text.length && p < pattern.length; i++) {
      var c = text[i];
      while (p < pattern.length && !MASK_SLOTS[pattern[p]]) {
        pending += pattern[p++];
        if (c === pattern[p - 1]) { c = null; break; }
      }
      if (c === null || p >= pattern.length || !MASK_SLOTS[pattern[p]].test(c)) continue;
      if (pattern[p] === 'A') c = c.toUpperCase();
      out += pending + c;
      raw += c;
      pending = '';
      p++;
    }
    return { text: out, raw: raw };
  }

  function initMask(input) {
    if (input.hasAttribute('data-wz-ready')) return;
    input.setAttribute('data-wz-ready', '');
    var pattern = input.getAttribute('data-mask-pattern') || MASKS[input.getAttribute('data-mask')];
    if (!pattern) return;
    if (!input.hasAttribute('inputmode') && !/[A*]/.test(pattern)) input.setAttribute('inputmode', 'numeric');

    var raw = null;
    if (input.hasAttribute('data-mask-raw')) {
      raw = el('input');
      raw.type = 'hidden';
      raw.name = input.getAttribute('data-mask-raw');
      input.insertAdjacentElement('afterend', raw);
      onDestroy(input, function () { raw.remove(); });
    }

    function apply(keepCaret) {
      var caret = input.selectionStart;
      var before = caret === null ? '' : input.value.slice(0, caret);
      var atEnd = caret === null || caret === input.value.length;
      var formatted = maskFormat(pattern, input.value);
      if (raw) raw.value = formatted.raw;
      if (formatted.text !== input.value) input.value = formatted.text;
      /* typing at the end leaves the cursor at the end; an edit in the
         middle keeps it after the character just typed or deleted */
      if (keepCaret && !atEnd && document.activeElement === input) {
        var at = maskFormat(pattern, before).text.length;
        input.setSelectionRange(at, at);
      }
    }
    input.addEventListener('input', function () { apply(true); });
    /* a value written in the markup is formatted from the start */
    apply(false);
  }

  /* ==========  RANGE OUTPUT  ========== */
  /* [data-range-output] keeps a visible value beside its range: an
     <output> (data-range-prefix and data-range-suffix add a unit, such as
     $ or %), or an input[type=number] that is kept in step both ways, so
     the slider is the quick route and the field the exact one. Every
     .form-range also gets --range-pct, which fills the track up to the
     thumb. */

  function initRangeFill(range) {
    if (range.hasAttribute('data-wz-range')) return;
    range.setAttribute('data-wz-range', '');
    function paint() {
      var min = range.min === '' ? 0 : +range.min;
      var max = range.max === '' ? 100 : +range.max;
      var pct = max > min ? ((+range.value - min) / (max - min)) * 100 : 0;
      range.style.setProperty('--range-pct', pct + '%');
    }
    range.addEventListener('input', paint);
    range.addEventListener('change', paint);
    paint();
  }

  function initRangeOutput(root) {
    if (root.hasAttribute('data-wz-ready')) return;
    root.setAttribute('data-wz-ready', '');
    var range = root.querySelector('input[type="range"]');
    var output = root.querySelector('output');
    var number = root.querySelector('input[type="number"]');
    if (!range || (!output && !number)) return;
    var prefix = root.getAttribute('data-range-prefix') || '';
    var suffix = root.getAttribute('data-range-suffix') || '';
    function sync() {
      if (output) output.textContent = prefix + Number(range.value).toLocaleString() + suffix;
      if (number && document.activeElement !== number) number.value = range.value;
    }
    range.addEventListener('input', sync);
    if (number) {
      /* typing moves the slider at once; leaving the field puts the value
         the slider could take (inside its range, on its step) back in it */
      number.addEventListener('input', function () {
        if (number.value === '' || isNaN(number.valueAsNumber)) return;
        range.value = number.value;
        range.dispatchEvent(new Event('input', { bubbles: true }));
      });
      number.addEventListener('change', function () {
        number.value = range.value;
        range.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
    sync();
  }

  /* ==========  MULTI-SELECT  ========== */
  /* [data-multi-select]: dropdown-style trigger over a panel of native
     checkboxes. The trigger text reports the selection; with data-name a
     hidden input carries the comma-joined values. The panel is at least as
     wide as the trigger and grows to its labels; an optional
     .dropdown-search input in it filters the options. Fires
     "webzicon:multiselect-change". */

  function initMultiSelect(root) {
    if (root.hasAttribute('data-wz-ready')) return;
    root.setAttribute('data-wz-ready', '');
    var trigger = root.querySelector('.multi-select-trigger');
    var menu = root.querySelector('.dropdown-menu');
    if (!trigger || !menu) return;

    popupInit(menu);
    var placeholder = trigger.querySelector('.placeholder');
    var emptyText = placeholder ? placeholder.textContent : 'Select…';
    trigger.setAttribute('aria-haspopup', 'true');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', ensureId(menu, 'wz-multi'));

    var hidden = null;
    if (root.hasAttribute('data-name')) {
      hidden = el('input');
      hidden.type = 'hidden';
      hidden.name = root.getAttribute('data-name');
      root.appendChild(hidden);
    }

    function boxes() {
      return Array.prototype.slice.call(root.querySelectorAll('input[type="checkbox"]'));
    }

    var search = menu.querySelector('.dropdown-search input');

    /* data-select-all adds a row at the top of the panel that checks every
       option the search leaves showing, or clears them all */
    if (root.hasAttribute('data-select-all')) {
      var actions = el('div', 'multi-select-actions');
      var allBtn = el('button', 'btn-link', 'Select all');
      var noneBtn = el('button', 'btn-link', 'Clear');
      allBtn.type = noneBtn.type = 'button';
      actions.appendChild(allBtn);
      actions.appendChild(noneBtn);
      var optionsBox = menu.querySelector('.multi-select-options');
      menu.insertBefore(actions, optionsBox);
      actions.addEventListener('click', function (e) {
        var all = e.target === allBtn;
        if (!all && e.target !== noneBtn) return;
        boxes().forEach(function (b) {
          var row = b.closest('label') || b.parentNode;
          if (!b.disabled && (!all || !row.classList.contains('hidden'))) b.checked = all;
        });
        sync();
        announceCopy(all ? 'All shown options selected' : 'Selection cleared');
      });
    }
    /* hides each option whose text lacks the query; the option is the
       checkbox's label, or its parent when it has none */
    function filter() {
      var q = search ? search.value.trim().toLowerCase() : '';
      boxes().forEach(function (b) {
        var row = b.closest('label') || b.parentNode;
        row.classList.toggle('hidden', q !== '' && row.textContent.toLowerCase().indexOf(q) === -1);
      });
    }
    if (search) search.addEventListener('input', filter);

    /* the trigger shows what the options say; the hidden field and the
       event carry their values */
    function sync() {
      var on = boxes().filter(function (b) { return b.checked; });
      var picked = on.map(function (b) { return b.value || b.parentNode.textContent.trim(); });
      var said = on.map(function (b) { return (b.closest('label') || b.parentNode).textContent.trim() || b.value; });
      if (placeholder) {
        placeholder.textContent = picked.length === 0 ? emptyText
          : picked.length <= 2 ? said.join(', ')
          : picked.length + ' selected';
        placeholder.style.color = picked.length ? 'var(--text)' : '';
      }
      if (hidden) hidden.value = picked.join(',');
      root.dispatchEvent(new CustomEvent('webzicon:multiselect-change', {
        bubbles: true, detail: { values: picked },
      }));
    }

    function close(refocus) {
      if (menu.classList.contains('hidden')) return;
      popupHide(menu);
      menu.classList.add('hidden');
      trigger.setAttribute('aria-expanded', 'false');
      if (refocus) trigger.focus();
    }

    trigger.addEventListener('click', function () {
      var opening = menu.classList.contains('hidden');
      menu.classList.toggle('hidden', !opening);
      if (opening) {
        if (search) { search.value = ''; filter(); }
        popupShow(menu, trigger, {
          minWidth: true,
          away: function () { close(false); },
          returnTo: trigger,
        });
      } else popupHide(menu);
      trigger.setAttribute('aria-expanded', opening ? 'true' : 'false');
      if (opening) {
        var first = search || menu.querySelector('input[type="checkbox"]');
        if (first) first.focus();
      }
    });
    root.addEventListener('change', function (e) {
      if (e.target.type === 'checkbox') sync();
    });
    /* Up, Down, Home and End move between the options that are showing,
       from the search box too; Tab still walks them in order */
    root.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].indexOf(e.key) === -1 || !menu.contains(e.target)) return;
      if (e.target === search && (e.key === 'Home' || e.key === 'End')) return;
      var shown = boxes().filter(function (b) {
        var row = b.closest('label') || b.parentNode;
        return !b.disabled && !row.classList.contains('hidden');
      });
      if (!shown.length) return;
      var at = shown.indexOf(e.target);
      var next = e.key === 'Home' ? 0 : e.key === 'End' ? shown.length - 1
        : e.key === 'ArrowDown' ? Math.min(at + 1, shown.length - 1)
        : at <= 0 ? -1 : at - 1;
      e.preventDefault();
      if (next === -1) { if (search) search.focus(); return; }
      shown[next].focus();
    });
    listen(root, document, 'click', function (e) {
      if (!root.contains(e.target)) close(false);
    });
    sync();
  }

  /* ==========  NAVBAR TOGGLE  ========== */
  /* [data-navbar-toggle] shows/hides .navbar-nav when the navbar is narrow.
     The open menu closes on Escape (focus back to the toggle), when a link
     or a submenu item is chosen, and when focus leaves the navbar. */

  function initNavbarToggle(btn) {
    if (btn.hasAttribute('data-wz-ready')) return;
    btn.setAttribute('data-wz-ready', '');
    var bar = btn.closest('.navbar');
    var nav = bar && bar.querySelector('.navbar-nav');
    if (!nav) return;
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', ensureId(nav, 'wz-navbar'));
    function setOpen(open, refocus) {
      nav.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (!open && refocus) btn.focus();
    }
    function isOpen() { return nav.classList.contains('is-open'); }
    btn.addEventListener('click', function () { setOpen(!isOpen(), false); });
    bar.addEventListener('keydown', function (e) {
      /* a submenu's own Escape closes the submenu first */
      if (e.key !== 'Escape' || e.defaultPrevented || !isOpen()) return;
      e.preventDefault();
      setOpen(false, true);
    });
    nav.addEventListener('click', function (e) {
      if (isOpen() && e.target.closest('a[href], .menu-item')) setOpen(false, false);
    });
    bar.addEventListener('focusout', function (e) {
      if (isOpen() && focusLeft(bar, e)) setOpen(false, false);
    });
  }

  /* ==========  SIDEBAR GROUPS  ========== */
  /* <details class="sidebar-group"> opens when it holds the current link,
     so the way to the current page is never folded away. */
  function initSidebarGroup(group) {
    if (group.querySelector('.sidebar-link[aria-current]:not([aria-current="false"])')) group.open = true;
  }

  /* @standalone:start toc */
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

  /* @standalone:end toc */

  /* ==========  LOADING OVERLAY  ========== */
  /* loading.show(el, 'Refreshing orders…', opts) or loading.show(el, opts),
     where opts is { text, delay, cancel, cancelLabel, progress }.
     The region is aria-busy at once, but the overlay waits delay ms (300 by
     default) so a quick refresh never flashes, then fades in. While it
     shows, the covered content is inert, so the keyboard cannot reach what
     the pointer cannot, and focus that was inside moves to the overlay and
     comes back when it lifts. cancel adds a Cancel button that runs it and
     lifts the overlay; progress (0 to 100) adds a bar. loading.update(el,
     { text, progress }) changes them while it shows, and loading.hide(el)
     fades it out. */

  function loadingShow(host, text, opts) {
    if (text && typeof text === 'object') { opts = text; text = opts.text; }
    opts = opts || {};
    if (host.wzLoading) { loadingUpdate(host, { text: text, progress: opts.progress }); return; }
    host.classList.add('loading-host');
    host.setAttribute('aria-busy', 'true');
    var state = { opts: opts, text: text || 'Loading', overlay: null, inerted: [], back: null };
    host.wzLoading = state;
    var delay = opts.delay === undefined ? 300 : opts.delay;
    if (delay > 0) state.timer = setTimeout(function () { loadingCover(host); }, delay);
    else loadingCover(host);
  }

  function loadingCover(host) {
    var state = host.wzLoading;
    if (!state || state.overlay) return;
    state.timer = null;
    var opts = state.opts;
    var overlay = el('div', 'loading-overlay');
    overlay.tabIndex = -1;
    var spin = el('span', 'spinner');
    spin.setAttribute('aria-hidden', 'true');
    overlay.appendChild(spin);
    var msg = el('span', 'loading-message', state.text);
    msg.setAttribute('role', 'status');
    overlay.appendChild(msg);
    state.overlay = overlay;
    state.msg = msg;
    if (opts.progress !== undefined) loadingBar(state, opts.progress);
    if (typeof opts.cancel === 'function') {
      var cancel = el('button', 'btn btn-outline btn-sm loading-cancel', opts.cancelLabel || 'Cancel');
      cancel.type = 'button';
      cancel.addEventListener('click', function () {
        loadingHide(host);
        opts.cancel();
      });
      overlay.appendChild(cancel);
      state.cancel = cancel;
    }
    /* what lies under the overlay is out of reach for the keyboard too */
    var focusInside = host.contains(document.activeElement) ? document.activeElement : null;
    Array.prototype.forEach.call(host.children, function (child) {
      if (child.inert) return;
      child.inert = true;
      state.inerted.push(child);
    });
    host.appendChild(overlay);
    if (focusInside) {
      state.back = focusInside;
      (state.cancel || overlay).focus({ preventScroll: true });
    }
  }

  function loadingBar(state, value) {
    if (!state.bar) {
      var track = el('div', 'progress progress-sm loading-progress');
      track.setAttribute('role', 'progressbar');
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', '100');
      track.setAttribute('aria-labelledby', ensureId(state.msg, 'wz-loading'));
      track.appendChild(el('div', 'progress-fill'));
      state.overlay.insertBefore(track, state.msg.nextSibling);
      state.bar = track;
    }
    var v = Math.max(0, Math.min(100, Number(value) || 0));
    state.bar.setAttribute('aria-valuenow', String(Math.round(v)));
    state.bar.firstChild.style.setProperty('--progress', String(v));
  }

  function loadingUpdate(host, opts) {
    var state = host && host.wzLoading;
    if (!state || !opts) return;
    if (opts.text) {
      state.text = opts.text;
      if (state.msg) state.msg.textContent = opts.text;
    }
    if (opts.progress !== undefined && opts.progress !== null) {
      state.opts.progress = opts.progress;
      if (state.overlay) loadingBar(state, opts.progress);
    }
  }

  function loadingHide(host) {
    var state = host && host.wzLoading;
    host.removeAttribute('aria-busy');
    if (!state) return;
    host.wzLoading = null;
    if (state.timer) clearTimeout(state.timer);
    state.inerted.forEach(function (child) { child.inert = false; });
    var overlay = state.overlay;
    if (!overlay) return;
    var hadFocus = overlay.contains(document.activeElement);
    removeWithFade(overlay);
    /* focus goes back to where it was, if that is still there */
    if (hadFocus) {
      if (state.back && state.back.isConnected) state.back.focus({ preventScroll: true });
      else document.activeElement.blur();
    }
  }

  /* ==========  DATE PICKER (calendar dialog)  ========== */
  /* [data-date-picker]: text input + .date-picker-toggle button. The
     calendar grid follows the APG pattern: arrows move a day, PageUp/
     PageDown a month, Home/End to week start/end, Enter selects, Escape
     closes. The value is written in data-date-format (mm/dd/yyyy unless
     set; any order of mm, dd and yyyy with your own separators, such as
     dd/mm/yyyy, dd.mm.yyyy or yyyy-mm-dd), and the week starts on the day
     data-date-week-start names (0 Sunday, the default, to 6 Saturday).
     Month and day names are English. Fires "webzicon:date-change" with
     the value as written and as yyyy-mm-dd. */

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  var DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  function fmtDate(d) {
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    var dd = String(d.getDate()).padStart(2, '0');
    return mm + '/' + dd + '/' + d.getFullYear();
  }

  function parseDate(text) {
    var m = (text || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) return null;
    var d = new Date(+m[3], +m[1] - 1, +m[2]);
    return isNaN(d) ? null : d;
  }

  /* A field's date format: mm, dd and yyyy once each, in any order, with
     any separators. fmt writes a date in it; parse reads one back, or
     returns null (a real date only: no February 30). An unusable format
     falls back to mm/dd/yyyy. */
  function dateFormat(pattern) {
    var p = (pattern || '').trim().toLowerCase();
    var tokens = p.match(/yyyy|mm|dd/g) || [];
    var ok = tokens.length === 3 && ['yyyy', 'mm', 'dd'].every(function (t) { return tokens.indexOf(t) !== -1; }) &&
      !/[a-z0-9]/.test(p.replace(/yyyy|mm|dd/g, ''));
    if (!ok) p = 'mm/dd/yyyy';
    var order = p.match(/yyyy|mm|dd/g);
    var source = '^' + p.split(/(yyyy|mm|dd)/).map(function (part) {
      if (part === 'yyyy') return '(\\d{4})';
      if (part === 'mm' || part === 'dd') return '(\\d{1,2})';
      return part.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    }).join('') + '$';
    var re = new RegExp(source);
    return {
      pattern: p,
      fmt: function (d) {
        return p.replace('yyyy', String(d.getFullYear())).replace('mm', String(d.getMonth() + 1).padStart(2, '0'))
          .replace('dd', String(d.getDate()).padStart(2, '0'));
      },
      parse: function (text) {
        var m = (text || '').trim().match(re);
        if (!m) return null;
        var v = {};
        order.forEach(function (t, i) { v[t] = +m[i + 1]; });
        var d = new Date(v.yyyy, v.mm - 1, v.dd);
        return d.getFullYear() === v.yyyy && d.getMonth() === v.mm - 1 && d.getDate() === v.dd ? d : null;
      },
    };
  }
  var US_DATES = dateFormat('mm/dd/yyyy');
  var ISO_DATES = dateFormat('yyyy-mm-dd');

  function sameDay(a, b) {
    return a && b && a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  /* a date from an attribute: yyyy-mm-dd always, or the field's own
     format (mm/dd/yyyy unless data-date-format says otherwise), or null */
  function parseDateAttr(text, format) {
    return ISO_DATES.parse(text) || (format || US_DATES).parse(text);
  }

  /* data-date-min, data-date-max (yyyy-mm-dd or the field's format) and
     data-date-disabled ("weekends", and/or a comma list of dates) make days
     unavailable: dimmed, announced as unavailable, not chosen by a click
     or Enter, and skipped by the arrow keys. The calendar has a Today and a
     Clear button, keeps its header in place while the month changes (so an
     arrow can be clicked again and again), and its button is disabled with
     a disabled or read-only field. An empty .date-picker-toggle draws its
     own calendar icon. */
  function initDatePicker(root) {
    if (root.hasAttribute('data-wz-ready')) return;
    root.setAttribute('data-wz-ready', '');
    var input = root.querySelector('input');
    var toggle = root.querySelector('.date-picker-toggle');
    if (!input || !toggle) return;
    if (!toggle.children.length && !toggle.textContent.trim()) toggle.classList.add('date-picker-toggle-icon');

    var format = dateFormat(root.getAttribute('data-date-format'));
    var fmtDate = format.fmt;
    var parseDate = format.parse;
    var weekStart = Math.min(6, Math.max(0, parseInt(root.getAttribute('data-date-week-start'), 10) || 0));
    var weekday = function (d) { return (d.getDay() - weekStart + 7) % 7; };
    var minDate = parseDateAttr(root.getAttribute('data-date-min'), format);
    var maxDate = parseDateAttr(root.getAttribute('data-date-max'), format);
    var offRule = (root.getAttribute('data-date-disabled') || '').split(',').map(function (t) { return t.trim(); });
    var noWeekends = offRule.indexOf('weekends') !== -1;
    var offDays = offRule.map(function (t) { return parseDateAttr(t, format); }).filter(Boolean);
    function available(d) {
      if (minDate && d < minDate) return false;
      if (maxDate && d > maxDate) return false;
      if (noWeekends && (d.getDay() === 0 || d.getDay() === 6)) return false;
      return !offDays.some(function (o) { return sameDay(o, d); });
    }

    var dialog = el('div', 'date-picker-dialog hidden');
    popupInit(dialog);
    dialog.setAttribute('role', 'dialog');
    root.appendChild(dialog);
    toggle.setAttribute('aria-haspopup', 'dialog');
    toggle.setAttribute('aria-expanded', 'false');
    dialog.setAttribute('aria-label', toggle.getAttribute('aria-label') || 'Choose date');

    var view = new Date();  /* month being displayed */
    var focusDate = new Date();

    /* the header and footer are built once; a month change redraws only
       the label and the grid, so the arrow that was clicked stays put */
    var head = el('div', 'date-picker-head');
    var prev = el('button', 'btn-icon date-picker-nav date-picker-prev');
    prev.type = 'button';
    prev.setAttribute('aria-label', 'Previous month');
    var label = el('div', 'date-picker-label');
    label.setAttribute('aria-live', 'polite');
    var next = el('button', 'btn-icon date-picker-nav date-picker-next');
    next.type = 'button';
    next.setAttribute('aria-label', 'Next month');
    prev.addEventListener('click', function () { shiftMonth(-1, false); });
    next.addEventListener('click', function () { shiftMonth(1, false); });
    head.appendChild(prev); head.appendChild(label); head.appendChild(next);
    dialog.appendChild(head);
    var gridHost = el('div', 'date-picker-body');
    dialog.appendChild(gridHost);
    var foot = el('div', 'date-picker-foot');
    var todayBtn = el('button', 'btn-link date-picker-today', 'Today');
    todayBtn.type = 'button';
    var clearBtn = el('button', 'btn-link date-picker-clear', 'Clear');
    clearBtn.type = 'button';
    foot.appendChild(todayBtn); foot.appendChild(clearBtn);
    dialog.appendChild(foot);

    function build() {
      label.textContent = MONTHS[view.getMonth()] + ' ' + view.getFullYear();
      while (gridHost.firstChild) gridHost.removeChild(gridHost.firstChild);

      var table = el('table', 'date-picker-grid');
      table.setAttribute('role', 'grid');
      table.setAttribute('aria-label', label.textContent);
      var thead = el('thead');
      var hrow = el('tr');
      for (var k = 0; k < 7; k++) {
        var th = el('th', null, DAYS[(weekStart + k) % 7]);
        th.setAttribute('scope', 'col');
        hrow.appendChild(th);
      }
      thead.appendChild(hrow);
      table.appendChild(thead);

      var tbody = el('tbody');
      var first = new Date(view.getFullYear(), view.getMonth(), 1);
      var start = new Date(first);
      start.setDate(1 - weekday(first));
      var selected = parseDate(input.value);
      var today = new Date();

      for (var w = 0; w < 6; w++) {
        var tr = el('tr');
        for (var i = 0; i < 7; i++) {
          var d = new Date(start);
          d.setDate(start.getDate() + w * 7 + i);
          var td = el('td');
          var btn = el('button', 'date-picker-day', String(d.getDate()));
          btn.type = 'button';
          btn.setAttribute('data-date', fmtDate(d));
          var name = MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
          if (!available(d)) {
            btn.classList.add('is-unavailable');
            btn.setAttribute('aria-disabled', 'true');
            name += ', unavailable';
          }
          btn.setAttribute('aria-label', name);
          if (d.getMonth() !== view.getMonth()) btn.classList.add('is-outside');
          if (sameDay(d, today)) btn.classList.add('is-today');
          btn.setAttribute('aria-selected', sameDay(d, selected) ? 'true' : 'false');
          btn.tabIndex = sameDay(d, focusDate) ? 0 : -1;
          td.appendChild(btn);
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      gridHost.appendChild(table);
      todayBtn.disabled = !available(today);
    }

    function focusCell() {
      var target = gridHost.querySelector('[data-date="' + fmtDate(focusDate) + '"]');
      if (target) {
        gridHost.querySelectorAll('.date-picker-day').forEach(function (b) { b.tabIndex = -1; });
        target.tabIndex = 0;
        target.focus();
      }
    }

    function shiftMonth(delta, moveFocus) {
      view = new Date(view.getFullYear(), view.getMonth() + delta, 1);
      if (moveFocus) {
        /* the same day of the month, or that month's last day when it is
           shorter: March 31 goes to April 30, not April 28 */
        var lastDay = new Date(focusDate.getFullYear(), focusDate.getMonth() + delta + 1, 0).getDate();
        focusDate = new Date(focusDate.getFullYear(), focusDate.getMonth() + delta,
          Math.min(focusDate.getDate(), lastDay));
      }
      build();
      if (moveFocus) focusCell();
    }

    /* moves the focused day by `days`, stepping on past unavailable days
       (a month at most), and stays put when there is none */
    function moveBy(days) {
      var probe = new Date(focusDate);
      for (var n = 0; n < 31; n++) {
        probe.setDate(probe.getDate() + days);
        if ((minDate && probe < minDate && days < 0) || (maxDate && probe > maxDate && days > 0)) return;
        if (available(probe)) break;
      }
      if (!available(probe)) return;
      focusDate = probe;
      if (focusDate.getMonth() !== view.getMonth() || focusDate.getFullYear() !== view.getFullYear()) {
        view = new Date(focusDate.getFullYear(), focusDate.getMonth(), 1);
        build();
      }
      focusCell();
    }

    function locked() { return input.disabled || input.readOnly; }

    function open() {
      if (locked()) return;
      var selected = parseDate(input.value);
      focusDate = selected || new Date();
      view = new Date(focusDate.getFullYear(), focusDate.getMonth(), 1);
      build();
      dialog.classList.remove('hidden');
      popupShow(dialog, root, { away: function () { close(false); }, returnTo: toggle });
      toggle.setAttribute('aria-expanded', 'true');
      focusCell();
    }

    function close(refocus) {
      if (dialog.classList.contains('hidden')) return;
      popupHide(dialog);
      dialog.classList.add('hidden');
      toggle.setAttribute('aria-expanded', 'false');
      if (refocus) toggle.focus();
    }

    function select(dateStr) {
      input.value = dateStr;
      close(true);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      var chosen = parseDate(dateStr);
      root.dispatchEvent(new CustomEvent('webzicon:date-change', { bubbles: true, detail: {
        value: dateStr, iso: chosen ? ISO_DATES.fmt(chosen) : ''
      } }));
    }

    toggle.addEventListener('click', function () {
      dialog.classList.contains('hidden') ? open() : close(false);
    });
    todayBtn.addEventListener('click', function () { select(fmtDate(new Date())); });
    clearBtn.addEventListener('click', function () { select(''); });

    /* the button follows the field if it is disabled later */
    watchLock(root, input, function () {
      toggle.disabled = locked();
      if (locked()) close(false);
    });

    gridHost.addEventListener('click', function (e) {
      var day = e.target.closest('.date-picker-day');
      if (day && day.getAttribute('aria-disabled') !== 'true') select(day.getAttribute('data-date'));
    });

    dialog.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
      var day = e.target.closest && e.target.closest('.date-picker-day');
      if (!day) return;
      /* the keys start from the day that has focus */
      focusDate = parseDate(day.getAttribute('data-date')) || focusDate;
      /* left and right follow what the eye sees, so they swap in
         right-to-left text, where the week runs from the right */
      var rtl = getComputedStyle(dialog).direction === 'rtl';
      var moves = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1, ArrowUp: -7, ArrowDown: 7 };
      if (e.key in moves) {
        e.preventDefault();
        moveBy(moves[e.key]);
      } else if (e.key === 'PageUp') { e.preventDefault(); shiftMonth(-1, true); }
      else if (e.key === 'PageDown') { e.preventDefault(); shiftMonth(1, true); }
      else if (e.key === 'Home') {
        e.preventDefault();
        focusDate.setDate(focusDate.getDate() - weekday(focusDate));
        build(); focusCell();
      } else if (e.key === 'End') {
        e.preventDefault();
        focusDate.setDate(focusDate.getDate() + (6 - weekday(focusDate)));
        build(); focusCell();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (day.getAttribute('aria-disabled') !== 'true') select(day.getAttribute('data-date'));
      }
    });

    listen(root, document, 'click', function (e) {
      if (!root.contains(e.target)) close(false);
    });
  }

  /* ==========  DATE INPUT (three fields)  ========== */
  /* <fieldset class="form-fieldset" data-date-input data-date-name="date">
       … a .date-input holding inputs marked data-date-part="month",
       "day" and "year" … </fieldset>
     Reads the three fields as one answer: a hidden field named by
     data-date-name holds the date as yyyy-mm-dd once it is complete and
     real (no February 30), and webzicon:date-input-change reports
     { value, complete, valid } on every edit, so the app can say what is
     wrong. The fields themselves are left alone. */
  function initDateInput(root) {
    if (root.hasAttribute('data-wz-ready')) return;
    root.setAttribute('data-wz-ready', '');
    var part = function (name) { return root.querySelector('[data-date-part="' + name + '"]'); };
    var m = part('month');
    var d = part('day');
    var y = part('year');
    if (!m || !d || !y) return;
    var hidden = null;
    if (root.hasAttribute('data-date-name')) {
      hidden = el('input');
      hidden.type = 'hidden';
      hidden.name = root.getAttribute('data-date-name');
      root.appendChild(hidden);
    }
    function read() {
      var mm = m.value.trim();
      var dd = d.value.trim();
      var yy = y.value.trim();
      var complete = !!(mm && dd && yy);
      var valid = false;
      var value = '';
      if (complete && /^\d{1,2}$/.test(mm) && /^\d{1,2}$/.test(dd) && /^\d{4}$/.test(yy)) {
        var date = new Date(+yy, +mm - 1, +dd);
        valid = date.getFullYear() === +yy && date.getMonth() === +mm - 1 && date.getDate() === +dd;
        if (valid) value = yy + '-' + String(+mm).padStart(2, '0') + '-' + String(+dd).padStart(2, '0');
      }
      if (hidden) hidden.value = value;
      return { value: value, complete: complete, valid: valid };
    }
    root.addEventListener('input', function (e) {
      if (!e.target.hasAttribute('data-date-part')) return;
      root.dispatchEvent(new CustomEvent('webzicon:date-input-change', { bubbles: true, detail: read() }));
    });
    read();
  }

  /* ==========  POPOVER (focusable rich content)  ========== */
  /* [data-popover]: .popover-trigger button + .popover-panel. Focus moves
     into the panel on open; Escape or focus leaving closes it. A panel
     with a .popover-title is a non-modal dialog named by that title. */

  function initPopover(pop) {
    if (pop.hasAttribute('data-wz-ready')) return;
    pop.setAttribute('data-wz-ready', '');
    var trigger = pop.querySelector('.popover-trigger');
    var panel = pop.querySelector('.popover-panel');
    if (!trigger || !panel) return;
    var hover = pop.hasAttribute('data-popover-hover');

    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', ensureId(panel, 'wz-popover'));
    if (!panel.hasAttribute('tabindex')) panel.tabIndex = -1;
    var title = panel.querySelector('.popover-title');
    if (title && !panel.hasAttribute('role')) {
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-labelledby', ensureId(title, 'wz-popover-title'));
    }
    popupInit(panel);

    /* show without moving focus: a hover card, and the first step of open */
    function show() {
      if (!panel.classList.contains('hidden')) return;
      panel.classList.remove('hidden');
      popupShow(panel, trigger, { arrow: true, gap: 10, away: function () { close(false); }, returnTo: trigger });
      trigger.setAttribute('aria-expanded', 'true');
    }
    function open() {
      show();
      (panel.querySelector(FOCUSABLE) || panel).focus();
    }
    /* set while close() hands focus back, so a hover card's focus
       listener does not open the card again */
    var returning = false;
    function close(refocus) {
      /* a hover card's pending open must not bring it back: entering the card
         (drawn in the top layer, so WebKit can count it as re-entering the
         wrapper) starts the 200ms open timer, and an action clicked inside
         that time closed the card only for the timer to reopen it */
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
      if (panel.classList.contains('hidden')) return;
      /* focus inside the panel goes back to the trigger, never to <body> */
      var inside = panel.contains(document.activeElement);
      popupHide(panel);
      panel.classList.add('hidden');
      trigger.setAttribute('aria-expanded', 'false');
      returning = true;
      if (refocus) trigger.focus();
      else if (inside) {
        try { trigger.focus({ preventScroll: true }); } catch (e) { trigger.focus(); }
      }
      returning = false;
    }

    /* a click toggles a popover; on a hover card it only opens, because
       the pointer that clicks has usually opened the card already */
    trigger.addEventListener('click', function () {
      if (panel.classList.contains('hidden')) open();
      else if (!hover) close(false);
    });

    /* hover cards: open on pointer intent, with a grace period on the way
       out, and show on keyboard focus without taking it: the next Tab
       moves into the card. The panel is a DOM descendant even while it
       renders in the top layer, so tracking the wrapper covers both. */
    if (hover) {
      var openTimer = null;
      var closeTimer = null;
      pop.addEventListener('mouseenter', function () {
        clearTimeout(closeTimer);
        openTimer = setTimeout(show, 200);
      });
      pop.addEventListener('mouseleave', function () {
        clearTimeout(openTimer);
        closeTimer = setTimeout(function () { close(false); }, 200);
      });
      trigger.addEventListener('focus', function () {
        if (returning) return;
        clearTimeout(closeTimer);
        show();
      });
    }
    /* a button that finishes the panel's job carries data-popover-close */
    panel.addEventListener('click', function (e) {
      if (e.target.closest('[data-popover-close]')) close(true);
    });
    pop.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !panel.classList.contains('hidden')) {
        e.preventDefault(); e.stopPropagation(); close(true);
      }
    });
    pop.addEventListener('focusout', function (e) {
      if (focusLeft(pop, e)) close(false);
    });
    listen(pop, document, 'click', function (e) {
      if (!pop.contains(e.target)) close(false);
    });
  }

  /* ==========  NUMBER INPUT  ========== */

  function initNumberInput(root) {
    if (root.hasAttribute('data-wz-ready')) return;
    root.setAttribute('data-wz-ready', '');
    var input = root.querySelector('input[type="number"]');
    if (!input) return;

    /* a button is disabled at its limit, and both are while the field is
       disabled or read-only */
    function sync() {
      var v = input.valueAsNumber;
      var off = input.disabled || input.readOnly;
      root.querySelectorAll('.number-btn').forEach(function (btn) {
        var dir = parseInt(btn.getAttribute('data-step'), 10) || 1;
        var limit = dir < 0 ? input.min : input.max;
        btn.disabled = off || (limit !== '' && !isNaN(v) && (dir < 0 ? v <= +limit : v >= +limit));
      });
    }

    function step(btn) {
      if (!btn || btn.disabled) return false;
      var dir = parseInt(btn.getAttribute('data-step'), 10) || 1;
      if (input.value === '') input.value = input.min || 0;
      else if (dir < 0) input.stepDown();
      else input.stepUp();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return !btn.disabled;
    }

    /* Press and hold: one step at once, then repeats after a pause, a little
       faster as it goes, until the button is let go or reaches its limit.
       A held Enter or Space repeats through the keyboard's own repeat. A
       pointer press does the stepping, so its click is ignored; a click
       from script (detail 0) still steps once. */
    var repeat = null;
    function stopRepeat() { clearTimeout(repeat); repeat = null; }
    root.addEventListener('pointerdown', function (e) {
      var btn = e.target.closest('.number-btn');
      if (!btn || e.button !== 0) return;
      e.preventDefault();
      if (!step(btn)) return;
      var delay = 400;
      (function again() {
        repeat = setTimeout(function () {
          if (!step(btn)) return;
          delay = delay === 400 ? 120 : Math.max(40, delay * 0.85);
          again();
        }, delay);
      })();
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (type) {
      root.addEventListener(type, stopRepeat);
    });
    onDestroy(root, stopRepeat);
    root.addEventListener('click', function (e) {
      if (e.detail === 0) step(e.target.closest('.number-btn'));
    });
    root.addEventListener('keydown', function (e) {
      var btn = e.target.closest('.number-btn');
      if (!btn || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      step(btn);
    });
    root.addEventListener('keyup', function (e) {
      if (e.key === ' ' && e.target.closest('.number-btn')) e.preventDefault();
    });

    /* data-number-wheel="off": the wheel over the focused field scrolls the
       page instead of changing the number (the browser's own behavior is
       kept unless asked) */
    if (root.getAttribute('data-number-wheel') === 'off') {
      input.addEventListener('wheel', function (e) {
        if (document.activeElement !== input) return;
        e.preventDefault();
        var box = input.parentElement;
        while (box && box !== document.body) {
          var y = getComputedStyle(box).overflowY;
          if ((y === 'auto' || y === 'scroll') && box.scrollHeight > box.clientHeight) break;
          box = box.parentElement;
        }
        if (!box || box === document.body) box = document.scrollingElement || document.documentElement;
        box.scrollBy({ top: e.deltaY * (e.deltaMode === 1 ? 16 : 1), left: e.deltaX });
      }, { passive: false });
    }

    input.addEventListener('input', sync);
    watchLock(root, input, sync);
  }

  /* ==========  TAG INPUT (chips)  ========== */
  /* data-tag-input="controlled": for a framework that renders the
     chips itself. The script keeps the keyboard (Enter, comma, Backspace,
     the remove buttons) and the announcements, but never adds or removes a
     chip: webzicon:tags-change carries the proposed list in detail.tags, and
     the app renders it (or refuses it). No hidden input is made, since the
     app owns the form value. */

  function initTagInput(root) {
    if (root.hasAttribute('data-wz-ready')) return;
    root.setAttribute('data-wz-ready', '');
    var field = root.querySelector('.tag-input-field');
    if (!field) return;
    var controlled = root.getAttribute('data-tag-input') === 'controlled';

    var hidden = null;
    if (!controlled && root.hasAttribute('data-name')) {
      hidden = el('input');
      hidden.type = 'hidden';
      hidden.name = root.getAttribute('data-name');
      root.appendChild(hidden);
    }

    function values() {
      return Array.prototype.map.call(root.querySelectorAll('.tag-chip'), function (c) {
        return c.getAttribute('data-value');
      });
    }

    function emit(tags, added, removed) {
      if (hidden) hidden.value = tags.join(',');
      root.dispatchEvent(new CustomEvent('webzicon:tags-change', {
        bubbles: true, detail: { tags: tags, added: added, removed: removed, controlled: controlled },
      }));
    }
    /* chips written into the markup are values from the start, so a form
       posted before anyone edits the list still sends them */
    if (hidden) hidden.value = values().join(',');

    function addTag(text) {
      text = text.trim();
      if (!text || values().indexOf(text) !== -1) return;
      if (controlled) {
        announceCopy(text + ' added');
        emit(values().concat(text), text, null);
        return;
      }
      var chip = el('span', 'tag-chip');
      chip.setAttribute('data-value', text);
      chip.appendChild(document.createTextNode(text));
      var remove = el('button', 'tag-remove');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Remove ' + text);
      chip.appendChild(remove);
      root.insertBefore(chip, field);
      announceCopy(text + ' added');
      emit(values(), text, null);
    }

    function removeChip(chip) {
      var label = chip.getAttribute('data-value');
      var rest = values().filter(function (v) { return v !== label; });
      if (!controlled) chip.parentNode.removeChild(chip);
      announceCopy(label + ' removed');
      field.focus();
      emit(rest, null, label);
    }

    field.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        addTag(field.value);
        field.value = '';
      } else if (e.key === 'Backspace' && field.value === '') {
        var chips = root.querySelectorAll('.tag-chip');
        if (chips.length) removeChip(chips[chips.length - 1]);
      }
    });

    /* What was typed becomes a tag when the field loses focus, so it is
       never left behind unsent; data-tag-commit="enter" keeps Enter and
       the comma as the only ways in */
    if (root.getAttribute('data-tag-commit') !== 'enter') {
      field.addEventListener('blur', function () {
        if (!field.value.trim()) return;
        addTag(field.value);
        field.value = '';
      });
    }

    /* a pasted list (commas or new lines) becomes one tag per item */
    field.addEventListener('paste', function (e) {
      var text = e.clipboardData && e.clipboardData.getData('text');
      if (!text || !/[,\n]/.test(text)) return;
      e.preventDefault();
      var parts = (field.value + text).split(/[,\n]+/);
      var rest = parts.pop();
      parts.forEach(addTag);
      field.value = rest.trim();
    });

    root.addEventListener('click', function (e) {
      var remove = e.target.closest('.tag-remove');
      if (remove && !remove.disabled) removeChip(remove.closest('.tag-chip'));
      else if (e.target === root && !field.disabled) field.focus();
    });

    /* a disabled or read-only field's tags cannot be removed either */
    watchLock(root, field, function () {
      var off = field.disabled || field.readOnly;
      root.querySelectorAll('.tag-remove').forEach(function (b) { b.disabled = off; });
    });
  }

  /* ==========  TABLE ROW SELECTION  ========== */
  /* <table … data-selectable> with .table-select-all in the header and a
     labeled .table-select-row checkbox per row. */

  function initSelectableTable(table) {
    if (table.hasAttribute('data-wz-selectable')) return;
    table.setAttribute('data-wz-selectable', '');
    var all = table.querySelector('.table-select-all');

    function rows() {
      return Array.prototype.slice.call(table.querySelectorAll('.table-select-row'));
    }

    /* In a virtual table only the rendered window is in the DOM, so counting
       checkboxes cannot tell whether every row is selected. There the
       application owns the select-all state (checked and indeterminate) and
       the selection itself; the library reports what was clicked. */
    var virtual = isVirtualTable(table);

    /* rows ticked in the markup are highlighted, and select-all reflects
       them, from the start */
    function sync() {
      var selected = rows().filter(function (c) { return c.checked; });
      rows().forEach(function (c) {
        c.closest('tr').classList.toggle('is-selected', c.checked);
      });
      if (all && !virtual) {
        all.checked = selected.length > 0 && selected.length === rows().length;
        all.indeterminate = selected.length > 0 && selected.length < rows().length;
      }
      return selected;
    }
    sync();

    function emit(changed) {
      var selected = sync();
      var detail = { count: selected.length };
      if (virtual) {
        detail.virtual = true;
        detail.row = changed && changed !== all ? changed.closest('tr') : null;
        detail.checked = changed ? changed.checked : null;
      }
      table.dispatchEvent(new CustomEvent('webzicon:selection-change', { bubbles: true, detail: detail }));
    }

    table.addEventListener('change', function (e) {
      if (e.target === all) {
        rows().forEach(function (c) { c.checked = all.checked; });
        if (virtual) {
          table.dispatchEvent(new CustomEvent('webzicon:select-all-change', {
            bubbles: true, detail: { checked: all.checked },
          }));
        }
        emit(all);
      } else if (e.target.classList.contains('table-select-row')) {
        emit(e.target);
      }
    });
  }

  /* ==========  BULK ACTION BAR  ========== */
  /* <div class="bulk-bar hidden" data-bulk-for="#orders"> follows the
     selection in that table[data-selectable]: it shows while rows
     are selected, keeps .bulk-count current ("3 selected", or
     data-bulk-label with {n} and data-bulk-label-one for exactly one),
     announces the count, and [data-bulk-clear]
     clears the selection and returns focus to the select-all checkbox.
     With data-bulk-hint="…" the bar never hides: while nothing is selected
     it keeps its space, shows that hint (.is-empty), and the table below
     stays where it is. */

  function initBulkBar(bar) {
    if (bar.wzBulk) return;
    var table = document.querySelector(bar.getAttribute('data-bulk-for') || '');
    if (!table) return;
    bar.wzBulk = true;
    var count = bar.querySelector('.bulk-count');
    var label = bar.getAttribute('data-bulk-label') || '{n} selected';
    /* the wording for exactly one, so "1 file selected" is not "1 files" */
    var labelOne = bar.getAttribute('data-bulk-label-one') || label;
    var shown = -1;
    var hintText = bar.getAttribute('data-bulk-hint');
    var hint = bar.querySelector(':scope > .bulk-hint');
    var madeHint = false;
    if (hintText !== null && !hint) {
      hint = el('span', 'bulk-hint');
      hint.textContent = hintText;
      bar.insertBefore(hint, bar.firstChild);
      madeHint = true;
    }
    if (hint) bar.classList.remove('hidden');
    function selectAll() {
      return table.querySelector('.table-select-all') || table.querySelector('.table-select-row');
    }

    function checked() { return table.querySelectorAll('.table-select-row:checked').length; }
    function update(n, speak) {
      if (n === shown) return;
      shown = n;
      var text = (n === 1 ? labelOne : label).replace('{n}', String(n));
      if (count) count.textContent = text;
      /* focus on an action that is about to go would fall to the page */
      if (n === 0 && bar.contains(document.activeElement)) {
        var to = selectAll();
        if (to) to.focus();
      }
      bar.classList.toggle(hint ? 'is-empty' : 'hidden', n === 0);
      if (speak) announceCopy(n === 0 ? 'Selection cleared' : text);
    }
    function onChange(e) {
      update(e.detail && typeof e.detail.count === 'number' ? e.detail.count : checked(), true);
    }
    function onClick(e) {
      if (!e.target.closest('[data-bulk-clear]')) return;
      /* clear through the table's own handling, so it updates its rows and
         reports the change exactly as a click on select-all would */
      var all = table.querySelector('.table-select-all');
      var rows = table.querySelectorAll('.table-select-row');
      rows.forEach(function (c) { c.checked = false; });
      var source = all || rows[0];
      if (all) all.checked = false;
      if (source) source.dispatchEvent(new Event('change', { bubbles: true }));
      var back = selectAll();
      if (back) back.focus();
    }
    table.addEventListener('webzicon:selection-change', onChange);
    bar.addEventListener('click', onClick);
    update(checked(), false);
    onDestroy(bar, function () {
      table.removeEventListener('webzicon:selection-change', onChange);
      bar.removeEventListener('click', onClick);
      if (madeHint) hint.remove();
      bar.classList.remove('is-empty');
      bar.wzBulk = false;
    });
  }

  /* ==========  PERMISSION MATRIX  ========== */
  /* <table class="table table-matrix" data-matrix>. Without the
     attribute the matrix is a plain table of checkboxes; with it:
     - the row and column headers of the cell under the pointer or focus are
       marked (.matrix-cross), and its column is tinted;
     - a click anywhere in a cell toggles its checkbox;
     - the arrow keys move between the checkboxes of the body, Home and End
       to the ends of a row (Tab still visits each one);
     - <input type="checkbox" data-matrix-all> in a row header heads that
       role's cells, and in a column or group header heads that column or
       group: it shows checked, clear or partly checked, and sets them all;
     - a cell whose checkbox differs from how the page loaded it is marked
       .is-changed, and the table fires webzicon:matrix-change with
       { count, changes: [{ role, permission, checked, input }] }, read from
       the checkbox's aria-labelledby: the first id names the role, the rest
       the permission (a group and a name, say).
     table.wzMatrix = { changes, discard, accept, refresh }: discard() puts
     every checkbox back as it loaded, accept() takes the current state as
     the saved one (call it after saving), refresh() re-reads the boxes after
     the app changes them in code. Saving is the app's. A framework app that
     renders the checkboxes from its own state leaves out data-matrix-all,
     since React, for one, does not hear a script-sent change. */

  /* the header cells over each column, worked out from the thead's
     rowspans and colspans */
  function matrixColumns(table) {
    var cols = [];
    var taken = [];
    if (!table.tHead) return cols;
    Array.prototype.forEach.call(table.tHead.rows, function (tr, r) {
      taken[r] = taken[r] || [];
      var c = 0;
      Array.prototype.forEach.call(tr.cells, function (cell) {
        while (taken[r][c]) c++;
        for (var dr = 0; dr < Math.max(1, cell.rowSpan); dr++) {
          taken[r + dr] = taken[r + dr] || [];
          for (var dc = 0; dc < cell.colSpan; dc++) {
            taken[r + dr][c + dc] = true;
            cols[c + dc] = cols[c + dc] || [];
            if (cols[c + dc].indexOf(cell) === -1) cols[c + dc].push(cell);
          }
        }
        c += cell.colSpan;
      });
    });
    return cols;
  }

  function initMatrix(table) {
    if (table.wzMatrix) return;
    var body = table.tBodies[0];
    if (!body) return;
    var cols = matrixColumns(table);
    var cross = [];
    var busy = false;
    var hovering = false;

    function cellBox(cell) {
      return cell ? cell.querySelector('input[type="checkbox"]:not([data-matrix-all])') : null;
    }
    function boxes() {
      return Array.prototype.slice.call(body.querySelectorAll('td input[type="checkbox"]:not([data-matrix-all])'));
    }
    /* the cells an "all" checkbox heads: its row, or every column its
       header cell stands over */
    function members(all) {
      var head = all.closest('th');
      var out = [];
      if (!head) return out;
      if (head.closest('tbody')) {
        Array.prototype.forEach.call(head.parentNode.cells, function (cell) {
          var b = cell !== head && cellBox(cell);
          if (b) out.push(b);
        });
        return out;
      }
      cols.forEach(function (over, i) {
        if (over.indexOf(head) === -1) return;
        Array.prototype.forEach.call(body.rows, function (tr) {
          var b = cellBox(tr.cells[i]);
          if (b) out.push(b);
        });
      });
      return out;
    }
    function syncAll() {
      table.querySelectorAll('input[data-matrix-all]').forEach(function (all) {
        var every = members(all);
        var list = every.filter(function (b) { return !b.disabled; });
        /* a fully locked row or group shows what its cells hold, disabled */
        if (!list.length) list = every;
        var on = list.filter(function (b) { return b.checked; }).length;
        all.checked = list.length > 0 && on === list.length;
        all.indeterminate = on > 0 && on < list.length;
        all.disabled = every.every(function (b) { return b.disabled; });
      });
    }
    function headerText(id) {
      var node = id && document.getElementById(id);
      return node ? node.textContent.replace(/\s+/g, ' ').trim() : '';
    }
    function changes() {
      return boxes().filter(function (b) { return b.checked !== b.defaultChecked; }).map(function (b) {
        var ids = (b.getAttribute('aria-labelledby') || '').split(/\s+/);
        return { role: headerText(ids[0]), permission: ids.slice(1).map(headerText).join(' '), checked: b.checked, input: b };
      });
    }
    function mark() {
      boxes().forEach(function (b) {
        var cell = b.closest('td');
        if (cell) cell.classList.toggle('is-changed', b.checked !== b.defaultChecked);
      });
    }
    function emit() {
      var list = changes();
      table.dispatchEvent(new CustomEvent('webzicon:matrix-change', {
        bubbles: true,
        detail: { count: list.length, changes: list },
      }));
    }
    function matrixRefresh() { mark(); syncAll(); }

    function onChange(e) {
      var t = e.target;
      if (busy || !t || t.type !== 'checkbox' || !table.contains(t)) return;
      if (t.hasAttribute('data-matrix-all')) {
        var value = t.checked;
        busy = true;
        members(t).forEach(function (b) {
          if (b.disabled || b.checked === value) return;
          b.checked = value;
          b.dispatchEvent(new Event('change', { bubbles: true }));
        });
        busy = false;
      }
      matrixRefresh();
      emit();
    }

    /* the crosshair: the row header, the column's headers and its cells */
    function clearCross() {
      cross.forEach(function (n) { n.classList.remove('matrix-cross'); });
      cross = [];
    }
    function setCross(cell) {
      clearCross();
      if (!cell || !body.contains(cell)) return;
      var tr = cell.parentNode;
      var i = cell.cellIndex;
      var rowHead = tr.cells[0];
      if (rowHead && rowHead.tagName === 'TH') cross.push(rowHead);
      if (i > 0) {
        (cols[i] || []).forEach(function (h) { cross.push(h); });
        Array.prototype.forEach.call(body.rows, function (r) { if (r.cells[i]) cross.push(r.cells[i]); });
      }
      cross.forEach(function (n) { n.classList.add('matrix-cross'); });
    }
    function onOver(e) {
      hovering = true;
      setCross(e.target.closest && e.target.closest('td, th'));
    }
    function onLeave() {
      hovering = false;
      var f = document.activeElement;
      setCross(table.contains(f) ? f.closest('td, th') : null);
    }
    function onFocusIn(e) { setCross(e.target.closest('td, th')); }
    function onFocusOut(e) {
      if (!hovering && !table.contains(e.relatedTarget)) clearCross();
    }

    /* a click anywhere in a cell is a click on its checkbox */
    function onClick(e) {
      var cell = e.target.closest('td');
      if (!cell || e.target !== cell || !body.contains(cell)) return;
      var b = cellBox(cell);
      if (!b || b.disabled) return;
      b.focus({ preventScroll: true });
      b.click();
    }

    /* arrow keys between the body's checkboxes */
    function grid() {
      return Array.prototype.map.call(body.rows, function (tr) {
        return Array.prototype.map.call(tr.cells, function (cell) {
          var b = cell.querySelector('input[type="checkbox"]');
          return b && !b.disabled ? b : null;
        });
      });
    }
    function onKey(e) {
      var t = e.target;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (!t || t.type !== 'checkbox' || !body.contains(t)) return;
      var rows = grid();
      var r = t.closest('tr').sectionRowIndex;
      var c = t.closest('td, th').cellIndex;
      var rtl = getComputedStyle(table).direction === 'rtl';
      var step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
      var to = null;
      var i;
      if (step) {
        for (i = c + step; i >= 0 && i < rows[r].length && !to; i += step) to = rows[r][i];
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        var d = e.key === 'ArrowDown' ? 1 : -1;
        for (i = r + d; i >= 0 && i < rows.length && !to; i += d) to = rows[i][c];
      } else if (e.key === 'Home' || e.key === 'End') {
        var row = rows[r].slice();
        if (e.key === 'End') row.reverse();
        for (i = 0; i < row.length && !to; i++) to = row[i];
      } else return;
      e.preventDefault();
      if (to) to.focus();
    }

    table.addEventListener('change', onChange);
    table.addEventListener('pointerover', onOver);
    table.addEventListener('pointerleave', onLeave);
    table.addEventListener('focusin', onFocusIn);
    table.addEventListener('focusout', onFocusOut);
    table.addEventListener('click', onClick);
    table.addEventListener('keydown', onKey);
    matrixRefresh();
    onRefresh(table, matrixRefresh);

    table.wzMatrix = {
      changes: changes,
      discard: function () {
        boxes().forEach(function (b) { b.checked = b.defaultChecked; });
        matrixRefresh();
        emit();
      },
      accept: function () {
        boxes().forEach(function (b) { b.defaultChecked = b.checked; });
        matrixRefresh();
        emit();
      },
      refresh: matrixRefresh,
    };

    onDestroy(table, function () {
      table.removeEventListener('change', onChange);
      table.removeEventListener('pointerover', onOver);
      table.removeEventListener('pointerleave', onLeave);
      table.removeEventListener('focusin', onFocusIn);
      table.removeEventListener('focusout', onFocusOut);
      table.removeEventListener('click', onClick);
      table.removeEventListener('keydown', onKey);
      clearCross();
      table.querySelectorAll('td.is-changed').forEach(function (cell) { cell.classList.remove('is-changed'); });
      delete table.wzMatrix;
    });
  }

  /* ==========  EXPANDABLE TABLE ROWS  ========== */
  /* A .table-expand-btn inside a row toggles the following
     .table-detail-row. */

  function initExpandableRows(table) {
    if (table.hasAttribute('data-wz-expandable')) return;
    table.setAttribute('data-wz-expandable', '');
    table.querySelectorAll('.table-expand-btn').forEach(function (btn) {
      var detail = btn.closest('tr').nextElementSibling;
      if (!detail || !detail.classList.contains('table-detail-row')) return;
      btn.setAttribute('aria-expanded', detail.classList.contains('hidden') ? 'false' : 'true');
      btn.setAttribute('aria-controls', ensureId(detail, 'wz-detail'));
      btn.addEventListener('click', function () {
        var opening = detail.classList.contains('hidden');
        detail.classList.toggle('hidden', !opening);
        btn.setAttribute('aria-expanded', opening ? 'true' : 'false');
      });
    });
  }

  /* ==========  COMMAND PALETTE (Ctrl/Cmd+K)  ========== */
  /* WebziconUI.commandPalette.init({ commands, load, debounceMs, minChars,
     placeholder, label, emptyText, loadingText, hotkey, footer }). A command is
     { label, value, description, group, icon, hint, keywords, action }.
     commands are filtered here; load(query) adds results from elsewhere
     below them, and a late or closed search is thrown away. Choosing one
     fires a bubbling webzicon:palette-select (value, item, query), then runs
     its action. There is one palette: a second init replaces the first.
     open(), close(), setCommands(commands) and destroy() are also exposed.
     The typed text is marked in each label, a hint is drawn as keys
     ("Ctrl+N" a combination, "G S" a sequence), and footer: true adds a
     row naming the keys that work in the palette. */

  var palette = null;

  /* a label with the typed run marked, built from text nodes */
  function paletteLabel(text, query) {
    var span = el('span', 'command-palette-label');
    var at = query ? text.toLowerCase().indexOf(query) : -1;
    if (at === -1) {
      span.textContent = text;
      return span;
    }
    span.appendChild(document.createTextNode(text.slice(0, at)));
    span.appendChild(el('mark', null, text.slice(at, at + query.length)));
    span.appendChild(document.createTextNode(text.slice(at + query.length)));
    return span;
  }

  /* "Ctrl+N" is one combination, "G S" a sequence pressed in turn */
  function paletteKeys(hint) {
    var wrap = el('span', 'command-palette-hint');
    var steps = String(hint).trim().split(/\s+/);
    var holder = wrap;
    if (steps.length > 1) {
      holder = el('span', 'kbd-seq');
      wrap.appendChild(holder);
    }
    steps.forEach(function (step) {
      var keys = step.split('+').filter(Boolean);
      if (keys.length < 2) { holder.appendChild(el('kbd', null, step)); return; }
      var combo = el('kbd');
      keys.forEach(function (k) { combo.appendChild(el('kbd', null, k)); });
      holder.appendChild(combo);
    });
    return wrap;
  }

  function paletteNormalize(commands) {
    return (commands || []).map(function (c) {
      if (c === null || c === undefined) return null;
      var o = typeof c === 'object' ? c : { label: String(c) };
      return {
        value: o.value !== undefined ? o.value : o.label,
        label: String(o.label !== undefined ? o.label : o.value),
        description: o.description || '',
        group: o.group || '',
        /* a name from webzicon-icons.css; anything else never reaches a class */
        icon: typeof o.icon === 'string' && /^[a-z0-9-]+$/.test(o.icon) ? o.icon : '',
        hint: o.hint || '',
        keywords: o.keywords || '',
        action: o.action,
        source: c,
      };
    }).filter(Boolean);
  }

  function paletteInit(opts) {
    opts = opts || {};
    /* components come and go in a framework, so init can run again */
    if (palette) palette.destroy();

    var commands = paletteNormalize(opts.commands);
    var load = typeof opts.load === 'function' ? opts.load : null;
    var debounceMs = opts.debounceMs !== undefined ? opts.debounceMs : 200;
    var minChars = opts.minChars !== undefined ? opts.minChars : 1;
    var label = opts.label || 'Command palette';
    var emptyText = opts.emptyText || 'No matching commands';
    var loadingText = opts.loadingText || 'Loading…';

    var backdrop = el('div', 'modal-backdrop command-palette-backdrop hidden');
    var panel = el('div', 'command-palette');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', label);

    var field = el('div', 'command-palette-field');
    var input = el('input', 'command-palette-input');
    input.type = 'text';
    input.placeholder = opts.placeholder || 'Type a command…';
    input.setAttribute('aria-label', label);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-autocomplete', 'list');
    input.autocomplete = 'off';

    var list = el('div', 'command-palette-list');
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', label);
    input.setAttribute('aria-controls', ensureId(list, 'wz-palette'));

    /* the loading and empty rows are not options, so they sit beside the
       listbox and are announced here */
    var status = el('div', 'sr-only');
    status.setAttribute('role', 'status');

    field.appendChild(input);
    panel.appendChild(field);
    panel.appendChild(list);
    panel.appendChild(status);
    if (opts.footer) {
      /* the keys are already known to screen readers, so this row is for
         the eye only */
      var footer = el('div', 'command-palette-footer');
      footer.setAttribute('aria-hidden', 'true');
      [['↑', '↓', 'to move'], ['Enter', 'to choose'], ['Esc', 'to close']].forEach(function (part) {
        var group = el('span', 'command-palette-footer-item');
        part.forEach(function (bit, n) {
          group.appendChild(n === part.length - 1 ? document.createTextNode(bit) : el('kbd', null, bit));
        });
        footer.appendChild(group);
      });
      panel.appendChild(footer);
    }
    backdrop.appendChild(panel);
    document.body.appendChild(backdrop);

    var visible = [];
    var activeIndex = -1;
    var loaded = [];
    var pending = false;
    var loadToken = 0;
    var debounceTimer = null;

    function localMatches(q) {
      return commands.filter(function (c) {
        return q === '' ||
          c.label.toLowerCase().indexOf(q) !== -1 ||
          String(c.description).toLowerCase().indexOf(q) !== -1 ||
          String(c.keywords).toLowerCase().indexOf(q) !== -1;
      });
    }

    function paintItem(cmd, parent) {
      var item = el('div', 'command-palette-item');
      item.setAttribute('role', 'option');
      ensureId(item, 'wz-cmd');
      if (cmd.icon) {
        var icon = el('span', 'icon icon-' + cmd.icon);
        icon.setAttribute('aria-hidden', 'true');
        item.appendChild(icon);
      }
      var text = el('span', 'command-palette-text');
      text.appendChild(paletteLabel(cmd.label, input.value.trim().toLowerCase()));
      if (cmd.description) text.appendChild(el('span', 'command-palette-description', cmd.description));
      item.appendChild(text);
      if (cmd.hint) item.appendChild(paletteKeys(cmd.hint));
      item.addEventListener('click', function () { run(cmd); });
      item.wzCommand = cmd;
      parent.appendChild(item);
      visible.push(item);
    }

    /* the list in reading order: ungrouped commands first, then each group
       where it first appears, so the arrow keys follow what is on screen */
    function paint() {
      var kept = activeIndex >= 0 && visible[activeIndex] ? visible[activeIndex].wzCommand.value : undefined;
      while (list.firstChild) list.removeChild(list.firstChild);
      visible = [];
      var items = localMatches(input.value.trim().toLowerCase()).concat(loaded);
      var groups = [];
      items.forEach(function (cmd) {
        if (!cmd.group) { paintItem(cmd, list); return; }
        if (groups.indexOf(cmd.group) === -1) groups.push(cmd.group);
      });
      groups.forEach(function (name) {
        var box = el('div', 'command-palette-group');
        box.setAttribute('role', 'group');
        var heading = el('div', 'command-palette-group-label', name);
        box.setAttribute('aria-labelledby', ensureId(heading, 'wz-cmd-group'));
        box.appendChild(heading);
        items.forEach(function (cmd) { if (cmd.group === name) paintItem(cmd, box); });
        list.appendChild(box);
      });
      var message = pending ? loadingText : (visible.length ? '' : emptyText);
      var row = panel.querySelector('.command-palette-empty');
      if (row) row.remove();
      if (message) panel.insertBefore(el('div', 'command-palette-empty', message), list.nextSibling);
      list.classList.toggle('hidden', !visible.length);
      status.textContent = message;
      /* results landing must not move someone off the row they chose */
      var at = 0;
      visible.forEach(function (item, n) { if (item.wzCommand.value === kept) at = n; });
      setActive(visible.length ? at : -1);
    }

    /* whatever was in flight is no longer wanted */
    function cancelLoad() {
      loadToken++;
      if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null; }
      pending = false;
      loaded = [];
    }

    function search() {
      cancelLoad();
      var q = input.value.trim();
      if (load && q.length >= minChars) {
        var token = loadToken;
        pending = true;
        debounceTimer = setTimeout(function () {
          debounceTimer = null;
          Promise.resolve().then(function () { return load(q); }).then(function (result) {
            if (token !== loadToken) return;
            pending = false;
            loaded = paletteNormalize(result);
            paint();
          }).catch(function () {
            if (token !== loadToken) return;
            pending = false;
            paint();
          });
        }, debounceMs);
      }
      activeIndex = -1;
      paint();
    }

    function setActive(i) {
      visible.forEach(function (item, n) {
        item.setAttribute('aria-selected', n === i ? 'true' : 'false');
      });
      activeIndex = i;
      if (i >= 0) {
        input.setAttribute('aria-activedescendant', visible[i].id);
        visible[i].scrollIntoView({ block: 'nearest' });
      } else {
        input.removeAttribute('aria-activedescendant');
      }
    }

    function run(cmd) {
      var query = input.value.trim();
      close();
      backdrop.dispatchEvent(new CustomEvent('webzicon:palette-select', {
        bubbles: true, detail: { value: cmd.value, item: cmd.source, query: query },
      }));
      if (typeof cmd.action === 'function') cmd.action();
    }

    function isOpen() { return !backdrop.classList.contains('hidden'); }

    var opener = null;
    function open() {
      if (isOpen()) { input.focus(); return; }
      opener = document.activeElement;
      backdrop.classList.remove('hidden');
      input.value = '';
      search();
      input.focus();
    }
    function close() {
      if (!isOpen()) return;
      cancelLoad();
      backdrop.classList.add('hidden');
      if (opener && opener.focus) opener.focus();
      opener = null;
    }

    input.addEventListener('input', search);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (visible.length) setActive((activeIndex + 1) % visible.length); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (visible.length) setActive((activeIndex - 1 + visible.length) % visible.length); }
      else if (e.key === 'Enter') { e.preventDefault(); if (activeIndex >= 0) run(visible[activeIndex].wzCommand); }
      /* both stop here: a dialog beneath must not close, or take focus */
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      /* the input is the only stop in a modal dialog, so Tab stays on it */
      else if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); }
    });
    /* clicks in the list leave focus in the input; its scrollbar still drags */
    list.addEventListener('mousedown', function (e) { if (e.target !== list) e.preventDefault(); });
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) close(); });

    function hotkey(e) {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        /* a command could change the page behind an unfinished dialog, so
           the shortcut waits; an app's own open() call still works */
        if (isOpen()) close();
        else if (!topModal()) open();
      }
    }
    if (opts.hotkey !== false) document.addEventListener('keydown', hotkey);

    var self = {
      open: open,
      close: close,
      setCommands: function (next) {
        commands = paletteNormalize(next);
        if (isOpen()) paint();
      },
      destroy: function () {
        close();
        cancelLoad();
        document.removeEventListener('keydown', hotkey);
        backdrop.remove();
        if (palette === self) palette = null;
      },
    };
    palette = self;
    return self;
  }

  /* ==========  CHARTS (dependency-free SVG)  ========== */
  /* Quick, light charts for an application's own figures: donut and pie,
     bar, column, line and area, with the gauge and sparkline below. Bars
     and columns draw from zero, colors follow the theme through --chart-1
     to --chart-8, and nothing else is needed. Anything bigger (zooming,
     thousands of points, maps, live streams) is a job for a charting
     library such as Chart.js or D3, which can read the same tokens.

     WebziconUI.chart.donut(el, { data, label, centerText, centerLabel, hole })
     WebziconUI.chart.bar(el, { data | labels + series, max })
     WebziconUI.chart.column(el, { data | labels + series, stacked, height, axis })
     WebziconUI.chart.line(el, { data | labels + series, area, min, height, axis, endValue })
     WebziconUI.chart.area(el, …) is a line with area: true.
     One series is data: [{ label, value, tint }] (a line also takes plain
     numbers with labels); several are labels: ['Jul', …] with
     series: [{ label, data: [n, …], tint }]. A tint is a hue ('teal') or
     a status ('warning'). All take label (the spoken name), format
     (value → text), legend, headers and table (true, or 'hidden' for
     screen readers only). Each clears el and returns { update(opts) },
     also on el.wzChart: it redraws with the changed options and moves
     every bar, slice and point from where it was to where it now goes. */

  var CHART_STATUS = /^(success|warning|danger|info)$/;
  var CHART_HUES = ['blue', 'orange', 'teal', 'rose', 'violet', 'lime', 'fuchsia', 'gray'];

  /* a color: a status, a hue name, any CSS color, or the palette in order.
     The palette's own hues take its shade for the theme; other hues take
     their tint's text color, which every theme keeps readable. */
  function chartPaint(name, i) {
    var at = CHART_HUES.indexOf(name);
    if (!name || at >= 0) return 'var(--chart-' + ((at >= 0 ? at : i || 0) % 8 + 1) + ')';
    if (CHART_STATUS.test(name)) return 'var(--status-' + name + '-text)';
    if (/^[a-z]+$/.test(name)) return 'var(--tint-' + name + '-text, var(--chart-1))';
    return name;
  }

  function chartNum(opts, v) {
    return opts.format ? String(opts.format(v)) : Number(v).toLocaleString();
  }

  /* one series or several, as labels plus series with a color each */
  function chartSeries(opts) {
    if (opts.series) {
      return {
        labels: opts.labels || [],
        series: opts.series.map(function (s, i) {
          return { label: s.label || '', data: (s.data || []).map(Number), color: chartPaint(s.tint || s.color, i) };
        }),
      };
    }
    var data = opts.data || opts.values || [];
    var objs = data.length > 0 && typeof data[0] === 'object';
    return {
      labels: objs ? data.map(function (d) { return d.label; }) : (opts.labels || []),
      series: [{
        label: opts.seriesLabel || '',
        data: data.map(function (d) { return Number(objs ? d.value : d) || 0; }),
        color: chartPaint(opts.tint, 0),
        colors: objs ? data.map(function (d) { return d.tint || d.color ? chartPaint(d.tint || d.color) : null; }) : [],
      }],
    };
  }

  /* "nice" axis steps (1, 2, 2.5 or 5 times a power of ten), four to six */
  function chartTicks(lo, hi) {
    if (hi <= lo) hi = lo + 1;
    var raw = (hi - lo) / 5;
    var mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var step = mag * [1, 2, 2.5, 5, 10].filter(function (m) { return m * mag >= raw - 1e-9; })[0];
    var min = Math.floor(lo / step + 1e-9) * step;
    var max = Math.ceil(hi / step - 1e-9) * step;
    var ticks = [];
    for (var i = 0; i <= Math.round((max - min) / step); i++) ticks.push(Number((min + i * step).toPrecision(12)));
    return { min: min, max: max, ticks: ticks };
  }

  /* Each mark starts where the last drawing left it (or at its empty
     start) and moves to its new place once the browser has the start:
     transitions on transform (and a slice's dashes) do the rest, and
     reduced motion zeroes them. */
  function chartAnimate(host, list) {
    var prev = host.wzChartAt || {};
    var next = {};
    list.forEach(function (m) {
      var from = prev[m.key] || m.from || m.to;
      Object.keys(m.to).forEach(function (p) { m.node.style.setProperty(p, from[p] !== undefined ? from[p] : m.to[p]); });
      next[m.key] = m.to;
    });
    host.wzChartAt = next;
    if (!list.length) return;
    void host.offsetWidth;
    list.forEach(function (m) {
      Object.keys(m.to).forEach(function (p) { m.node.style.setProperty(p, m.to[p]); });
    });
  }

  /* a mark people can reach: one tab stop per chart, arrows between marks,
     and the library's tooltip on hover, long press and keyboard focus */
  function chartMark(ctx, node, key, title, body, tip) {
    node.classList.add('chart-mark');
    node.setAttribute('data-chart-key', key);
    node.setAttribute('role', 'img');
    node.setAttribute('tabindex', '-1');
    node.setAttribute('aria-label', (title ? title + ': ' : '') + body.replace(/\n/g, ', '));
    if (tip !== false) {
      if (title) node.setAttribute('data-tooltip-title', title);
      node.setAttribute('data-tooltip', body);
    }
    ctx.focus.push(node);
  }

  function chartKeys(host, ctx, had) {
    var list = ctx.focus;
    if (!list.length) return;
    var at = 0;
    list.forEach(function (n, i) { if (had && n.getAttribute('data-chart-key') === had) at = i; });
    list[at].setAttribute('tabindex', '0');
    if (had) list[at].focus();
    if (host.wzChartKeys) return;
    host.wzChartKeys = true;
    host.addEventListener('keydown', function (e) {
      var marks = Array.prototype.slice.call(host.querySelectorAll('.chart-mark'));
      var i = marks.indexOf(e.target);
      if (i < 0) return;
      /* a grid (the heatmap) moves a whole row with Up and Down */
      var step = host.wzChartStep || 1;
      var to = { ArrowRight: i + 1, ArrowDown: i + step, ArrowLeft: i - 1, ArrowUp: i - step, Home: 0, End: marks.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      to = Math.max(0, Math.min(marks.length - 1, to));
      marks[i].setAttribute('tabindex', '-1');
      marks[to].setAttribute('tabindex', '0');
      marks[to].focus();
    });
  }

  function chartLegend(host, items, cls) {
    var ul = el('ul', 'chart-legend' + (cls ? ' ' + cls : ''));
    items.forEach(function (d) {
      var li = el('li');
      var sw = el('span', 'chart-swatch');
      sw.style.background = d.color;
      li.appendChild(sw);
      li.appendChild(el('span', null, d.label));
      if (d.value !== undefined) li.appendChild(el('span', 'chart-value', d.value));
      ul.appendChild(li);
    });
    host.appendChild(ul);
  }

  /* the same figures as a table: on screen, or for screen readers only */
  function chartTable(host, opts, head, rows, colors) {
    if (!opts.table) return;
    var hidden = opts.table === 'hidden';
    var wrap = el('div', 'table-container chart-table' + (hidden ? ' sr-only' : ''));
    var table = el('table', 'table table-compact');
    if (opts.label) table.appendChild(el('caption', hidden ? null : 'sr-only', opts.label));
    var thead = el('thead');
    var tr = el('tr');
    head.forEach(function (h, i) {
      var th = el('th', i ? 'table-num' : null, h);
      th.setAttribute('scope', 'col');
      tr.appendChild(th);
    });
    thead.appendChild(tr);
    table.appendChild(thead);
    var tbody = el('tbody');
    rows.forEach(function (r, ri) {
      var row = el('tr');
      r.forEach(function (c, i) {
        var cell = el(i ? 'td' : 'th', i ? 'table-num' : null);
        if (!i) {
          cell.setAttribute('scope', 'row');
          if (colors && colors[ri]) {
            var sw = el('span', 'chart-swatch');
            sw.style.background = colors[ri];
            cell.appendChild(sw);
          }
        }
        cell.appendChild(document.createTextNode(c));
        row.appendChild(cell);
      });
      tbody.appendChild(row);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    host.appendChild(wrap);
  }

  function chartCopy(from, to) {
    to = to || {};
    Object.keys(from || {}).forEach(function (k) { to[k] = from[k]; });
    return to;
  }

  /* draw now, and again on update(), keeping focus on the same mark */
  function chartMount(host, type, opts, draw) {
    opts = chartCopy(opts);
    function render() {
      var active = document.activeElement;
      var had = active && host.contains(active) ? active.getAttribute('data-chart-key') : null;
      while (host.firstChild) host.removeChild(host.firstChild);
      if (type) host.classList.add('chart', 'chart-' + type);
      host.wzChartStep = 0;
      var ctx = { anim: [], focus: [] };
      draw(host, opts, ctx);
      chartAnimate(host, ctx.anim);
      chartKeys(host, ctx, had);
    }
    render();
    var api = { update: function (next) { chartCopy(next, opts); render(); return api; } };
    host.wzChart = api;
    return api;
  }

  function chartName(host, opts) {
    if (!opts.label) return;
    host.setAttribute('role', 'figure');
    host.setAttribute('aria-label', opts.label);
  }

  /* One slice of a donut or pie, clockwise from 12 o'clock, as a shape
     whose straight edges run half a gap (h) inside its two radii. So the
     gap between neighbors is the same width all the way from the rim to
     the middle, rather than a wedge that narrows to a point, and it stays
     transparent over any background. Near the middle the edges meet at a
     corner (a pie, or a donut slice too thin to reach its hole). The path
     always has the same commands, so a browser that can animate d moves a
     slice smoothly to its new size. */
  function chartSlice(a1, a2, inner, h) {
    var pt = function (rad, a) { return (21 + rad * Math.sin(a)).toFixed(3) + ' ' + (21 - rad * Math.cos(a)).toFixed(3); };
    var arc = function (rad, from, to, sweep) {
      return 'A' + rad + ' ' + rad + ' 0 ' + (Math.abs(to - from) > Math.PI ? 1 : 0) + ' ' + sweep + ' ' + pt(rad, to);
    };
    var span = a2 - a1;
    if (span >= 2 * Math.PI - 1e-6) {
      /* the whole ring: two half circles, with the hole cut by evenodd */
      var ring = 'M' + pt(20, 0) + ' ' + arc(20, 0, Math.PI, 1) + ' ' + arc(20, Math.PI, 2 * Math.PI, 1) + ' Z';
      return inner ? ring + ' M' + pt(inner, 0) + ' ' + arc(inner, 0, Math.PI, 0) + ' ' + arc(inner, Math.PI, 0, 0) + ' Z' : ring;
    }
    var shift = Math.asin(Math.min(1, h / 20));
    var o1 = a1 + shift;
    var o2 = a2 - shift;
    if (o2 <= o1) return null;
    var close;
    var innerShift = inner > h ? Math.asin(h / inner) : Infinity;
    if (a2 - a1 - 2 * innerShift > 0) {
      close = pt(inner, a2 - innerShift) + ' ' + arc(inner, a2 - innerShift, a1 + innerShift, 0);
    } else {
      /* where the two inset edges cross: p·t1 = h and p·t2 = -h, with t
         the clockwise tangent at each radius */
      var det = Math.sin(span);
      var x = Math.abs(det) < 1e-6 ? h * Math.cos(a1) : h * (Math.sin(a2) + Math.sin(a1)) / det;
      var y = Math.abs(det) < 1e-6 ? h * Math.sin(a1) : -h * (Math.cos(a1) + Math.cos(a2)) / det;
      var corner = (21 + x).toFixed(3) + ' ' + (21 + y).toFixed(3);
      close = corner + ' A0 0 0 0 0 ' + corner;
    }
    return 'M' + pt(20, o1) + ' ' + arc(20, o1, o2, 1) + ' L' + close + ' Z';
  }

  function drawDonut(host, opts, ctx) {
    chartName(host, opts);
    var data = opts.data || [];
    var total = data.reduce(function (s, d) { return s + Math.max(0, Number(d.value) || 0); }, 0);
    var hole = opts.hole === undefined ? 0.6 : Math.max(0, Math.min(0.9, opts.hole));
    var inner = 20 * hole;
    var drawn = data.filter(function (d) { return d.value > 0; }).length;
    var fig = el('div', 'chart-donut-figure');
    if (opts.size) fig.style.setProperty('--chart-donut-size', opts.size + 'px');
    var svg = svgEl('svg', { viewBox: '0 0 42 42' });
    var g = svgEl('g');
    var start = 0;
    var colors = [];
    data.forEach(function (d, i) {
      var v = Math.max(0, Number(d.value) || 0);
      var color = chartPaint(d.tint || d.color, i);
      colors.push(color);
      if (!v) return;
      var span = v / total * 2 * Math.PI;
      var shape = chartSlice(start, start + span, inner, drawn > 1 ? 0.4 : 0);
      start += span;
      if (!shape) return;
      var seg = svgEl('path', { d: shape, 'fill-rule': 'evenodd' });
      seg.setAttribute('class', 'chart-slice');
      seg.style.fill = color;
      g.appendChild(seg);
      ctx.anim.push({
        node: seg, key: 's' + d.label,
        from: { '--slice-in': '0', d: 'path("' + shape + '")' },
        to: { '--slice-in': '1', d: 'path("' + shape + '")' },
      });
      chartMark(ctx, seg, 's' + d.label, d.label, chartNum(opts, v) + ' (' + Math.round(v / total * 100) + '%)');
    });
    svg.appendChild(g);
    fig.appendChild(svg);
    if (hole > 0 && (opts.centerText || opts.centerLabel)) {
      var mid = el('div', 'chart-donut-center');
      if (opts.centerText) mid.appendChild(el('strong', null, String(opts.centerText)));
      if (opts.centerLabel) mid.appendChild(el('span', null, String(opts.centerLabel)));
      fig.appendChild(mid);
    }
    host.appendChild(fig);
    var share = function (d) { return Math.round(Math.max(0, d.value) / (total || 1) * 100) + '%'; };
    if (opts.legend !== undefined ? opts.legend : opts.table !== true) {
      chartLegend(host, data.map(function (d, i) {
        return { label: d.label, color: colors[i], value: chartNum(opts, d.value) + ' · ' + share(d) };
      }));
    }
    var head = opts.headers || [];
    chartTable(host, opts, [head[0] || '', head[1] || 'Value', head[2] || 'Share'],
      data.map(function (d) { return [d.label, chartNum(opts, d.value), share(d)]; }), colors);
  }

  /* Horizontal bars: a label, the bar and its value on each row. Several
     series stack along the row, with the total as its value. */
  function drawBar(host, opts, ctx) {
    chartName(host, opts);
    var d = chartSeries(opts);
    var stacked = d.series.length > 1;
    var totals = d.labels.map(function (_, j) {
      return d.series.reduce(function (s, se) { return s + Math.max(0, se.data[j] || 0); }, 0);
    });
    var max = opts.max || Math.max.apply(null, totals.concat([0])) || 1;
    var bare = d.labels.every(function (l) { return !l; });
    var rows = el('div', 'chart-rows' + (bare ? ' chart-rows-bare' : ''));
    d.labels.forEach(function (label, j) {
      var row = el('div', 'chart-row');
      row.appendChild(el('span', 'chart-row-label', label || ''));
      var track = el('span', 'chart-track');
      var off = 0;
      var parts = [];
      d.series.forEach(function (s, k) {
        var v = Math.max(0, s.data[j] || 0);
        var fill = el('span', 'chart-fill');
        fill.style.background = (s.colors && s.colors[j]) || s.color;
        track.appendChild(fill);
        var at = 'translateX(' + (off * 100) + '%) ';
        ctx.anim.push({ node: fill, key: j + '|' + k, from: { transform: at + 'scaleX(0)' }, to: { transform: at + 'scaleX(' + v / max + ')' } });
        off += v / max;
        parts.push(s.label + ': ' + chartNum(opts, v));
      });
      row.appendChild(track);
      row.appendChild(el('span', 'chart-row-value', chartNum(opts, totals[j])));
      chartMark(ctx, row, 'r' + j, label || '', stacked ? parts.join('\n') + '\nTotal: ' + chartNum(opts, totals[j]) : chartNum(opts, totals[j]), stacked);
      rows.appendChild(row);
    });
    host.appendChild(rows);
    if (stacked && opts.legend !== false) chartLegend(host, d.series.map(function (s) { return { label: s.label, color: s.color }; }));
    var head = opts.headers || [];
    chartTable(host, opts, [head[0] || ''].concat(stacked ? d.series.map(function (s) { return s.label; }).concat(['Total']) : [head[1] || 'Value']),
      d.labels.map(function (l, j) {
        return [l || ''].concat(stacked ? d.series.map(function (s) { return chartNum(opts, s.data[j] || 0); }).concat([chartNum(opts, totals[j])]) : [chartNum(opts, totals[j])]);
      }));
  }

  /* Columns and lines share a frame: value labels and gridlines up the
     side, one slot per category along the bottom. A slot is the mark: it
     takes focus and hover, and its tooltip lists every series there. */
  function drawXY(host, opts, ctx, kind) {
    chartName(host, opts);
    var d = chartSeries(opts);
    var n = Math.max(d.labels.length, d.series.reduce(function (m, s) { return Math.max(m, s.data.length); }, 0));
    var multi = d.series.length > 1;
    var stacked = kind === 'column' && opts.stacked && multi;
    var vals = [];
    var totals = [];
    for (var j = 0; j < n; j++) {
      var t = 0;
      d.series.forEach(function (s) { var v = s.data[j] || 0; vals.push(v); t += Math.max(0, v); });
      totals.push(t);
    }
    var lo = stacked ? 0 : Math.min(0, Math.min.apply(null, vals.concat([0])));
    if (kind === 'line' && opts.min !== undefined) lo = opts.min === 'auto' ? Math.min.apply(null, vals) : opts.min;
    var hi = opts.max !== undefined ? opts.max : Math.max.apply(null, (stacked ? totals : vals).concat([lo + 1e-9]));
    var scale = chartTicks(lo, hi);
    lo = scale.min;
    var span = scale.max - lo || 1;
    var pos = function (v) { return (Math.max(lo, Math.min(scale.max, v)) - lo) / span * 100; };
    var zero = pos(0);

    var frame = el('div', 'chart-frame' + (opts.axis === false ? ' chart-frame-bare' : ''));
    if (opts.height) frame.style.setProperty('--chart-height', opts.height + 'px');
    var yAxis = el('div', 'chart-y');
    yAxis.setAttribute('aria-hidden', 'true');
    var plot = el('div', 'chart-plot' + (kind === 'line' && n <= 24 ? ' chart-dots' : ''));
    var grid = el('div', 'chart-grid');
    grid.setAttribute('aria-hidden', 'true');
    var longest = '';
    scale.ticks.forEach(function (tick) {
      var at = pos(tick) + '%';
      var line = el('span', tick === 0 ? 'chart-zero' : null);
      line.style.bottom = at;
      grid.appendChild(line);
      var text = chartNum(opts, tick);
      if (text.length > longest.length) longest = text;
      var lab = el('span', null, text);
      lab.style.bottom = at;
      yAxis.appendChild(lab);
    });
    yAxis.appendChild(el('span', 'chart-y-size', longest));
    plot.appendChild(grid);

    if (kind === 'line') {
      var svg = svgEl('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
      svg.setAttribute('class', 'chart-lines');
      var base = (100 - zero).toFixed(2);
      d.series.forEach(function (s, k) {
        var xs = [];
        var line = [];
        var flat = [];
        for (var p = 0; p < n; p++) {
          var x = ((p + 0.5) / n * 100).toFixed(2);
          xs.push(x);
          line.push(x + ',' + (100 - pos(s.data[p] || 0)).toFixed(2));
          flat.push(x + ',' + base);
        }
        var tail = ' L' + xs[n - 1] + ',' + base + ' L' + xs[0] + ',' + base + ' Z';
        var shapes = [['chart-line', line.join(' L'), flat.join(' L')]];
        if (opts.area) shapes.unshift(['chart-area-fill', line.join(' L') + tail, flat.join(' L') + tail]);
        shapes.forEach(function (sh) {
          var path = svgEl('path', { d: 'M' + sh[1] });
          path.setAttribute('class', sh[0]);
          path.style.setProperty(sh[0] === 'chart-line' ? 'stroke' : 'fill', s.color);
          svg.appendChild(path);
          /* d moves where the browser can transition it; elsewhere the
             attribute simply holds the new shape */
          ctx.anim.push({ node: path, key: sh[0] + k, from: { d: 'path("M' + sh[2] + '")' }, to: { d: 'path("M' + sh[1] + '")' } });
        });
      });
      plot.appendChild(svg);
    }

    var slots = el('div', 'chart-slots');
    var xAxis = el('div', 'chart-x');
    xAxis.setAttribute('aria-hidden', 'true');
    var every = Math.ceil(n / 12);
    var shown = 0;
    for (var i = 0; i < n; i++) {
      var label = d.labels[i] !== undefined ? String(d.labels[i]) : String(i + 1);
      var xl = el('span', null, label);
      if (i % every) xl.className = 'chart-x-skip';
      else if (shown % 2) xl.className = 'chart-x-minor';
      else if (shown % 4) xl.className = 'chart-x-mid';
      if (!(i % every)) shown++;
      xAxis.appendChild(xl);
      var slot = el('div', 'chart-slot');
      var lines = [];
      if (kind === 'column') {
        var group = el('div', 'chart-group');
        var col = null;
        var off = 0;
        d.series.forEach(function (s, k) {
          var v = s.data[i] || 0;
          if (!col || !stacked) { col = el('div', 'chart-col'); group.appendChild(col); }
          var fill = el('span', 'chart-fill');
          fill.style.background = (s.colors && s.colors[i]) || s.color;
          var to;
          var at = '';
          if (stacked) {
            v = Math.max(0, v);
            at = 'translateY(' + (-off) + '%) ';
            to = at + 'scaleY(' + (v / span) + ')';
            off += v / span * 100;
          } else if (v >= 0) {
            fill.style.bottom = zero + '%';
            fill.style.height = (100 - zero) + '%';
            to = 'scaleY(' + ((pos(v) - zero) / ((100 - zero) || 1)) + ')';
          } else {
            fill.classList.add('is-negative');
            fill.style.top = (100 - zero) + '%';
            fill.style.height = zero + '%';
            to = 'scaleY(' + ((zero - pos(v)) / (zero || 1)) + ')';
          }
          col.appendChild(fill);
          ctx.anim.push({ node: fill, key: i + '|' + k, from: { transform: at + 'scaleY(0)' }, to: { transform: to } });
          lines.push((multi ? s.label + ': ' : '') + chartNum(opts, v));
        });
        slot.appendChild(group);
      } else {
        d.series.forEach(function (s, k) {
          var v = s.data[i] || 0;
          var rail = el('span', 'chart-rail');
          var dot = el('span', 'chart-dot');
          dot.style.background = s.color;
          rail.appendChild(dot);
          if (opts.endValue && i === n - 1) rail.appendChild(el('span', 'chart-end', chartNum(opts, v)));
          slot.appendChild(rail);
          ctx.anim.push({ node: rail, key: 'p' + k + '|' + i, from: { transform: 'translateY(' + (-zero) + '%)' }, to: { transform: 'translateY(' + (-pos(v)) + '%)' } });
          lines.push((multi ? s.label + ': ' : '') + chartNum(opts, v));
        });
      }
      if (stacked) lines.push('Total: ' + chartNum(opts, totals[i]));
      chartMark(ctx, slot, 'x' + label, label, lines.join('\n'));
      slots.appendChild(slot);
    }
    /* with more than six labels showing, a narrow chart thins them again */
    if (shown > 6) xAxis.classList.add('chart-x-crowded');
    plot.appendChild(slots);
    frame.appendChild(yAxis);
    frame.appendChild(plot);
    frame.appendChild(xAxis);
    host.appendChild(frame);

    if (opts.legend !== undefined ? opts.legend : multi) {
      chartLegend(host, d.series.map(function (s) { return { label: s.label, color: s.color }; }), kind === 'line' ? 'chart-legend-line' : null);
    }
    var head = opts.headers || [];
    var cols = multi ? d.series.map(function (s) { return s.label; }) : [head[1] || 'Value'];
    chartTable(host, opts, [head[0] || ''].concat(cols, stacked ? ['Total'] : []),
      d.labels.map(function (l, r) {
        return [String(l)].concat(d.series.map(function (s) { return chartNum(opts, s.data[r] || 0); }), stacked ? [chartNum(opts, totals[r])] : []);
      }));
  }

  function chartDonut(host, opts) { return chartMount(host, 'donut', opts, drawDonut); }
  function chartBar(host, opts) { return chartMount(host, 'bar', opts, drawBar); }
  function chartColumn(host, opts) {
    return chartMount(host, 'column', opts, function (h, o, c) { drawXY(h, o, c, 'column'); });
  }
  function chartLine(host, opts) {
    return chartMount(host, 'line', opts, function (h, o, c) { drawXY(h, o, c, 'line'); });
  }
  function chartArea(host, opts) {
    return chartLine(host, chartCopy(opts, { area: true }));
  }

  /* ==========  MORE CHARTS (treemap, scatter, heatmap, radar)  ========== */
  /* Four less common shapes on the same base as the charts above: the
     theme's colors, named marks reached by the arrow keys with tooltips,
     format, legend, table and headers, and { update } on every one.

     WebziconUI.chart.treemap(el, { data: [{ label, value, tint, children }], height })
     WebziconUI.chart.scatter(el, { data | series: [{ label, data: [{ x, y, size, label }] }],
                                    xLabel, yLabel, sizeLabel, xFormat, xMin, yMin })
     WebziconUI.chart.heatmap(el, { rows, columns, data: [[n, …], …], tint, min, max })
     WebziconUI.chart.radar(el, { labels, series | data, max }) */

  /* Squarified treemap layout (Bruls, Huizing and van Wijk): lay the
     biggest items first in rows along the shorter side, adding to a row
     while that keeps its tiles closer to square. Sizes are in pixels of the
     box, so the tiles come out square on the screen. */
  function chartSquarify(items, x, y, w, h) {
    var out = [];
    var total = items.reduce(function (s, it) { return s + it.value; }, 0);
    if (!total || w <= 0 || h <= 0) return out;
    var rest = items.map(function (it) { return { it: it, a: it.value * w * h / total }; });
    var worst = function (row, side) {
      var sum = 0;
      var max = 0;
      var min = Infinity;
      row.forEach(function (r) { sum += r.a; max = Math.max(max, r.a); min = Math.min(min, r.a); });
      return Math.max(side * side * max / (sum * sum), sum * sum / (side * side * min));
    };
    while (rest.length) {
      var side = Math.min(w, h);
      var row = [rest[0]];
      var k = 1;
      while (k < rest.length && worst(row.concat([rest[k]]), side) <= worst(row, side)) row.push(rest[k++]);
      var thick = row.reduce(function (s, r) { return s + r.a; }, 0) / side;
      var off = 0;
      row.forEach(function (r) {
        var len = r.a / thick;
        out.push(w >= h ? { it: r.it, x: x, y: y + off, w: thick, h: len } : { it: r.it, x: x + off, y: y, w: len, h: thick });
        off += len;
      });
      if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
      rest = rest.slice(k);
    }
    return out;
  }

  /* A treemap: rectangles sized by value, biggest first. An item with
     children is a group in one color, its children tiled inside it under
     its name. A tile too small for its words still shows its color, and
     its tooltip and name carry the figures. */
  function drawTreemap(host, opts, ctx) {
    chartName(host, opts);
    var data = (opts.data || []).map(function (d, i) {
      var kids = (d.children || []).map(function (c) { return { label: c.label, value: Math.max(0, Number(c.value) || 0) }; })
        .filter(function (c) { return c.value > 0; }).sort(function (a, b) { return b.value - a.value; });
      var value = kids.length ? kids.reduce(function (s, c) { return s + c.value; }, 0) : Math.max(0, Number(d.value) || 0);
      return { label: d.label, value: value, children: kids, color: chartPaint(d.tint || d.color, i) };
    });
    var total = data.reduce(function (s, d) { return s + d.value; }, 0) || 1;
    var plot = el('div', 'chart-treemap-plot');
    if (opts.height) plot.style.setProperty('--chart-height', opts.height + 'px');
    host.appendChild(plot);
    /* measured, so the tiles are square on screen; 16:9 if not shown yet */
    var W = plot.clientWidth || 640;
    var H = plot.clientHeight || 360;
    var head = 22;
    var pct = function (r) {
      return { left: r.x / W * 100 + '%', top: r.y / H * 100 + '%', width: r.w / W * 100 + '%', height: r.h / H * 100 + '%' };
    };
    var place = function (node, r) { var p = pct(r); Object.keys(p).forEach(function (k) { node.style[k] = p[k]; }); };
    var share = function (v) { return Math.round(v / total * 100) + '%'; };
    var tile = function (label, value, color, r, group) {
      var t = el('div', 'chart-tile');
      t.style.setProperty('--chart-tile', color);
      place(t, r);
      t.appendChild(el('span', 'chart-tile-label', label));
      t.appendChild(el('span', 'chart-tile-value', chartNum(opts, value)));
      plot.appendChild(t);
      chartMark(ctx, t, 't' + (group ? group + '|' : '') + label, (group ? group + ' › ' : '') + label, chartNum(opts, value) + ' (' + share(value) + ')');
    };
    var sorted = data.filter(function (d) { return d.value > 0; }).sort(function (a, b) { return b.value - a.value; });
    chartSquarify(sorted, 0, 0, W, H).forEach(function (r) {
      var d = r.it;
      if (!d.children.length) { tile(d.label, d.value, d.color, r); return; }
      var g = el('div', 'chart-tile-group');
      g.style.setProperty('--chart-tile', d.color);
      place(g, r);
      g.appendChild(el('span', 'chart-tile-group-label', d.label + ' · ' + chartNum(opts, d.value)));
      plot.appendChild(g);
      var room = r.h > head * 2 ? head : 0;
      chartSquarify(d.children, r.x, r.y + room, r.w, r.h - room).forEach(function (c) {
        tile(c.it.label, c.it.value, d.color, c, d.label);
      });
    });
    ctx.anim.push({ node: plot, key: 'plot', from: { '--chart-in': '0' }, to: { '--chart-in': '1' } });
    var rows = [];
    var colors = [];
    data.forEach(function (d) {
      if (!d.children.length) { rows.push([d.label, chartNum(opts, d.value), share(d.value)]); colors.push(d.color); return; }
      d.children.forEach(function (c) { rows.push([d.label + ' › ' + c.label, chartNum(opts, c.value), share(c.value)]); colors.push(d.color); });
    });
    var headers = opts.headers || [];
    chartTable(host, opts, [headers[0] || '', headers[1] || 'Value', headers[2] || 'Share'], rows, colors);
  }

  /* A scatter: one point per item on two value scales, optionally sized
     by a third value (a bubble). Each point is a mark; it moves to a new
     place along both scales on update. */
  function drawScatter(host, opts, ctx) {
    chartName(host, opts);
    var series = opts.series
      ? opts.series.map(function (s, i) { return { label: s.label || '', data: s.data || [], color: chartPaint(s.tint || s.color, i) }; })
      : [{ label: opts.seriesLabel || '', data: opts.data || [], color: chartPaint(opts.tint, 0) }];
    var all = [];
    series.forEach(function (s) { s.data.forEach(function (p) { all.push(p); }); });
    var xs = all.map(function (p) { return Number(p.x) || 0; });
    var ys = all.map(function (p) { return Number(p.y) || 0; });
    var sizes = all.map(function (p) { return Number(p.size) || 0; });
    var bound = function (given, values) { return given === 'auto' ? Math.min.apply(null, values) : given !== undefined ? given : Math.min.apply(null, values.concat([0])); };
    var sx = chartTicks(bound(opts.xMin, xs), Math.max.apply(null, xs.concat([0])));
    var sy = chartTicks(bound(opts.yMin, ys), Math.max.apply(null, ys.concat([0])));
    var maxSize = Math.max.apply(null, sizes.concat([0]));
    var px = function (v) { return (v - sx.min) / (sx.max - sx.min || 1) * 100; };
    var py = function (v) { return (v - sy.min) / (sy.max - sy.min || 1) * 100; };
    var fx = function (v) { return opts.xFormat ? String(opts.xFormat(v)) : Number(v).toLocaleString(); };
    var fs = function (v) { return opts.sizeFormat ? String(opts.sizeFormat(v)) : Number(v).toLocaleString(); };

    var frame = el('div', 'chart-frame chart-frame-xy');
    if (opts.height) frame.style.setProperty('--chart-height', opts.height + 'px');
    var yAxis = el('div', 'chart-y');
    yAxis.setAttribute('aria-hidden', 'true');
    var plot = el('div', 'chart-plot');
    var grid = el('div', 'chart-grid');
    grid.setAttribute('aria-hidden', 'true');
    var longest = '';
    sy.ticks.forEach(function (t) {
      var line = el('span', t === 0 ? 'chart-zero' : null);
      line.style.bottom = py(t) + '%';
      grid.appendChild(line);
      var text = chartNum(opts, t);
      if (text.length > longest.length) longest = text;
      var lab = el('span', null, text);
      lab.style.bottom = py(t) + '%';
      yAxis.appendChild(lab);
    });
    yAxis.appendChild(el('span', 'chart-y-size', longest));
    var xAxis = el('div', 'chart-x chart-x-num');
    xAxis.setAttribute('aria-hidden', 'true');
    sx.ticks.forEach(function (t) {
      var lab = el('span', null, fx(t));
      lab.style.left = px(t) + '%';
      xAxis.appendChild(lab);
    });
    plot.appendChild(grid);
    var points = el('div', 'chart-points');
    series.forEach(function (s, k) {
      s.data.forEach(function (p, i) {
        var across = el('span', 'chart-px');
        var up = el('span', 'chart-py');
        var dot = el('span', 'chart-point');
        dot.style.background = s.color;
        /* on the rail, so the point and its name both know its size */
        if (maxSize && p.size) up.style.setProperty('--chart-r', String(Math.sqrt(Math.max(0, p.size) / maxSize)));
        up.appendChild(dot);
        /* a dozen points or fewer carry their names beside them */
        if (p.label && opts.pointLabels !== false && all.length <= 12) up.appendChild(el('span', 'chart-point-label', p.label));
        across.appendChild(up);
        points.appendChild(across);
        var key = k + '|' + (p.label || i);
        ctx.anim.push({ node: across, key: 'x' + key, from: { transform: 'translateX(' + px(sx.min) + '%)' }, to: { transform: 'translateX(' + px(p.x) + '%)' } });
        ctx.anim.push({ node: up, key: 'y' + key, from: { transform: 'translateY(0%)' }, to: { transform: 'translateY(' + (-py(p.y)) + '%)' } });
        var lines = [(opts.xLabel || 'x') + ': ' + fx(p.x), (opts.yLabel || 'y') + ': ' + chartNum(opts, p.y)];
        if (p.size !== undefined) lines.push((opts.sizeLabel || 'Size') + ': ' + fs(p.size));
        if (series.length > 1 && p.label) lines.unshift(s.label);
        chartMark(ctx, dot, 'p' + key, p.label || s.label, lines.join('\n'));
      });
    });
    plot.appendChild(points);
    frame.appendChild(yAxis);
    frame.appendChild(plot);
    frame.appendChild(xAxis);
    /* the axis names: above the value labels, and under the x scale */
    if (opts.yLabel) host.appendChild(el('div', 'chart-axis-title', opts.yLabel));
    host.appendChild(frame);
    if (opts.xLabel) host.appendChild(el('div', 'chart-axis-title chart-axis-x', opts.xLabel));
    if (opts.legend !== undefined ? opts.legend : series.length > 1) {
      chartLegend(host, series.map(function (s) { return { label: s.label, color: s.color }; }));
    }
    var head = opts.headers || [];
    var cols = [head[0] || '', opts.xLabel || 'x', opts.yLabel || 'y'].concat(maxSize ? [opts.sizeLabel || 'Size'] : []);
    var rows = [];
    series.forEach(function (s) {
      s.data.forEach(function (p) {
        rows.push([p.label || s.label, fx(p.x), chartNum(opts, p.y)].concat(maxSize ? [fs(p.size || 0)] : []));
      });
    });
    chartTable(host, opts, cols, rows);
  }

  /* A heatmap: a grid of rows by columns, each cell shaded by its value
     from faint to the full color, with a scale beneath. The arrow keys
     move across a row and up and down a column. */
  function drawHeatmap(host, opts, ctx) {
    chartName(host, opts);
    var rows = opts.rows || [];
    var cols = opts.columns || [];
    var data = opts.data || [];
    var vals = [];
    data.forEach(function (r) { (r || []).forEach(function (v) { vals.push(Number(v) || 0); }); });
    var lo = opts.min !== undefined ? opts.min : Math.min.apply(null, vals.concat([0]));
    var hi = opts.max !== undefined ? opts.max : Math.max.apply(null, vals.concat([lo + 1]));
    var grid = el('div', 'chart-heat');
    grid.style.setProperty('--chart-heat', chartPaint(opts.tint, 0));
    grid.style.gridTemplateColumns = 'auto repeat(' + cols.length + ', minmax(0, 1fr))';
    host.wzChartStep = cols.length;
    rows.forEach(function (row, r) {
      grid.appendChild(el('span', 'chart-heat-row', row));
      cols.forEach(function (col, c) {
        var v = Number((data[r] || [])[c]) || 0;
        var cell = el('div', 'chart-heat-cell');
        grid.appendChild(cell);
        ctx.anim.push({ node: cell, key: r + '|' + c, from: { '--chart-level': '0' }, to: { '--chart-level': String(Math.max(0, Math.min(1, (v - lo) / (hi - lo || 1)))) } });
        chartMark(ctx, cell, 'c' + r + '|' + c, row + ', ' + col, chartNum(opts, v));
      });
    });
    grid.appendChild(el('span'));
    var every = Math.ceil(cols.length / 12);
    var shown = 0;
    cols.forEach(function (col, c) {
      var lab = el('span', 'chart-heat-col', col);
      lab.setAttribute('aria-hidden', 'true');
      if (c % every) lab.classList.add('chart-x-skip');
      else if (shown++ % 2) lab.classList.add('chart-x-minor');
      grid.appendChild(lab);
    });
    if (shown > 6) grid.classList.add('chart-x-crowded');
    host.appendChild(grid);
    if (opts.legend !== false) {
      var scale = el('div', 'chart-heat-scale');
      scale.setAttribute('aria-hidden', 'true');
      scale.style.setProperty('--chart-heat', chartPaint(opts.tint, 0));
      scale.appendChild(el('span', null, chartNum(opts, lo)));
      scale.appendChild(el('span', 'chart-heat-ramp'));
      scale.appendChild(el('span', null, chartNum(opts, hi)));
      host.appendChild(scale);
    }
    var head = opts.headers || [];
    chartTable(host, opts, [head[0] || ''].concat(cols), rows.map(function (row, r) {
      return [row].concat(cols.map(function (_, c) { return chartNum(opts, (data[r] || [])[c] || 0); }));
    }));
  }

  /* A radar: one spoke per measure, each series a shape joining its
     values. The measure names around it are the marks, each listing every
     series' value on its spoke. */
  function drawRadar(host, opts, ctx) {
    chartName(host, opts);
    var d = chartSeries(opts);
    var n = d.labels.length;
    if (n < 3) return;
    var top = 0;
    d.series.forEach(function (s) { s.data.forEach(function (v) { top = Math.max(top, v); }); });
    var scale = chartTicks(0, opts.max || top || 1);
    var max = scale.max;
    var at = function (i, r) {
      var a = i / n * 2 * Math.PI;
      return [50 + r * Math.sin(a), 50 - r * Math.cos(a)];
    };
    var shape = function (radii) {
      return 'M' + radii.map(function (r, i) { var p = at(i, r); return p[0].toFixed(2) + ' ' + p[1].toFixed(2); }).join(' L') + ' Z';
    };
    var fig = el('div', 'chart-radar-figure');
    var plot = el('div', 'chart-radar-plot');
    var svg = svgEl('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' });
    var spokes = [];
    for (var i = 0; i < n; i++) spokes.push(40);
    scale.ticks.slice(1).forEach(function (t) {
      var ring = svgEl('path', { d: shape(spokes.map(function () { return 40 * t / max; })) });
      ring.setAttribute('class', 'chart-radar-ring');
      svg.appendChild(ring);
      var lab = el('span', 'chart-radar-tick', chartNum(opts, t));
      lab.setAttribute('aria-hidden', 'true');
      lab.style.top = (50 - 40 * t / max) + '%';
      plot.appendChild(lab);
    });
    spokes.forEach(function (_, s) {
      var p = at(s, 40);
      var line = svgEl('line', { x1: 50, y1: 50, x2: p[0], y2: p[1] });
      line.setAttribute('class', 'chart-radar-spoke');
      svg.appendChild(line);
    });
    var center = shape(spokes.map(function () { return 0; }));
    d.series.forEach(function (s, k) {
      var radii = d.labels.map(function (_, j) { return 40 * Math.max(0, Math.min(max, s.data[j] || 0)) / max; });
      var path = svgEl('path', { d: shape(radii) });
      path.setAttribute('class', 'chart-radar-shape');
      path.style.setProperty('--chart-tile', s.color);
      svg.appendChild(path);
      ctx.anim.push({ node: path, key: 'shape' + k, from: { d: 'path("' + center + '")' }, to: { d: 'path("' + shape(radii) + '")' } });
    });
    plot.appendChild(svg);
    d.labels.forEach(function (label, j) {
      var p = at(j, 46);
      var a = j / n * 2 * Math.PI;
      var lab = el('span', 'chart-radar-label', label);
      lab.style.left = p[0] + '%';
      lab.style.top = p[1] + '%';
      lab.style.setProperty('--chart-ax', Math.abs(Math.sin(a)) < 0.2 ? '-50%' : Math.sin(a) > 0 ? '0%' : '-100%');
      lab.style.setProperty('--chart-ay', Math.cos(a) > 0.2 ? '-100%' : Math.cos(a) < -0.2 ? '0%' : '-50%');
      plot.appendChild(lab);
      var lines = d.series.map(function (s) { return (d.series.length > 1 ? s.label + ': ' : '') + chartNum(opts, s.data[j] || 0); });
      chartMark(ctx, lab, 'a' + label, label, lines.join('\n'));
    });
    fig.appendChild(plot);
    host.appendChild(fig);
    if (opts.legend !== undefined ? opts.legend : d.series.length > 1) {
      chartLegend(host, d.series.map(function (s) { return { label: s.label, color: s.color }; }));
    }
    var head = opts.headers || [];
    chartTable(host, opts, [head[0] || ''].concat(d.series.length > 1 ? d.series.map(function (s) { return s.label; }) : [head[1] || 'Value']),
      d.labels.map(function (l, j) { return [l].concat(d.series.map(function (s) { return chartNum(opts, s.data[j] || 0); })); }));
  }

  function chartTreemap(host, opts) { return chartMount(host, 'treemap', opts, drawTreemap); }
  function chartScatter(host, opts) { return chartMount(host, 'scatter', opts, drawScatter); }
  function chartHeatmap(host, opts) { return chartMount(host, 'heatmap', opts, drawHeatmap); }
  function chartRadar(host, opts) { return chartMount(host, 'radar', opts, drawRadar); }

  /* ==========  SESSION TIMEOUT  ========== */
  /* WebziconUI.sessionTimeout.init({ timeout, warning, onExtend, onTimeout }):
     the session ends `timeout` ms after the last activity; `warning` ms
     before that an alertdialog counts down, says what will happen, and
     offers "Stay signed in" (also Escape) and "Sign out now". At zero, or
     on Sign out now, onTimeout runs once with { reason: 'timeout' | 'signout' }
     and the handle is finished: nothing restarts it.
     - The countdown runs to a deadline, so a tab the browser slowed down in
       the background ends on time, and one that wakes after the deadline
       ends at once instead of showing a stale warning.
     - onExtend may return a promise: Stay signed in waits for it, and a
       failure keeps the warning open with extendError instead of claiming
       the session was kept.
     - extendOnActivity (ms, or true for 5 minutes) also calls onExtend while
       somebody works without talking to the server, such as typing a long
       form, at most that often.
     - Tabs of one app share activity, extensions and the end over a
       BroadcastChannel named by `channel` (false keeps each tab apart).
     - The visible countdown is not a live region; a hidden status line says
       the time left at one minute, 30 seconds and 10 seconds. */

  var SESSION_ICON = 'M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z';

  function sessionTimeoutInit(opts) {
    opts = opts || {};
    var timeout = opts.timeout || 20 * 60 * 1000;
    var warning = Math.min(opts.warning || 2 * 60 * 1000, timeout);
    var extendEvery = opts.extendOnActivity === true ? 5 * 60 * 1000 : (+opts.extendOnActivity || 0);
    var state = 'running'; /* 'running', 'warning' or 'ended' */
    var deadline = Date.now() + timeout;
    var lastActivity = 0;
    var lastExtend = Date.now();
    var timer = null;
    var tick = null;
    var said = {};
    var busy = false;

    var backdrop = el('div', 'modal-backdrop hidden');
    backdrop.setAttribute('data-static', '');
    var modal = el('div', 'modal modal-sm session-timeout');
    modal.setAttribute('role', 'alertdialog');
    var header = el('div', 'modal-header confirm-header');
    header.appendChild(confirmIcon('warning', SESSION_ICON));
    header.appendChild(el('h2', 'modal-title', opts.title || 'Are you still there?'));
    var body = el('div', 'modal-body');
    var msg = el('p', 'session-timeout-message');
    msg.id = 'wz-session-msg-' + (++uid);
    var time = el('strong', 'session-timeout-time');
    /* the message's {time} becomes the countdown; without one, the
       countdown leads */
    var template = opts.message || 'You will be signed out in {time}, and any changes you have not saved will be lost.';
    var parts = String(template).split('{time}');
    msg.appendChild(document.createTextNode(parts[0]));
    if (parts.length > 1) {
      msg.appendChild(time);
      msg.appendChild(document.createTextNode(parts.slice(1).join('')));
    } else {
      msg.insertBefore(time, msg.firstChild);
      msg.insertBefore(document.createTextNode(' '), time.nextSibling);
    }
    body.appendChild(msg);
    modal.setAttribute('aria-describedby', msg.id);
    var error = el('p', 'confirm-error');
    error.setAttribute('role', 'alert');
    error.appendChild(confirmIcon('', CONFIRM_ERROR_ICON));
    var errorText = el('span');
    error.appendChild(errorText);
    body.appendChild(error);
    var status = el('span', 'sr-only');
    status.setAttribute('role', 'status');
    body.appendChild(status);
    var footer = el('div', 'modal-footer');
    var out = null;
    if (opts.signOutLabel !== false) {
      out = el('button', 'btn btn-outline', opts.signOutLabel || 'Sign out now');
      out.type = 'button';
      footer.appendChild(out);
    }
    var stay = el('button', 'btn btn-primary', opts.stayLabel || 'Stay signed in');
    stay.type = 'button';
    stay.setAttribute('data-autofocus', '');
    footer.appendChild(stay);
    modal.appendChild(header); modal.appendChild(body); modal.appendChild(footer);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    var channel = null;
    if (opts.channel !== false && typeof BroadcastChannel === 'function') {
      try { channel = new BroadcastChannel(opts.channel || 'webzicon-session'); } catch (e) { channel = null; }
    }
    function send(type) {
      if (channel) try { channel.postMessage({ type: type, deadline: deadline }); } catch (e) { /* closed */ }
    }

    function fmt(ms) {
      var s = Math.max(0, Math.ceil(ms / 1000));
      return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    }
    function spoken(s) {
      return s >= 60 ? '1 minute left.' : s + ' seconds left.';
    }

    function schedule() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(check, Math.max(0, deadline - warning - Date.now()));
    }
    function check() {
      if (state === 'ended') return;
      var left = deadline - Date.now();
      if (left <= 0) end('timeout');
      else if (left <= warning) { if (state !== 'warning') openWarning(); }
      else if (state === 'running') schedule();
    }

    function update() {
      var left = deadline - Date.now();
      if (left <= 0) { end('timeout'); return; }
      time.textContent = fmt(left);
      var s = Math.ceil(left / 1000);
      [60, 30, 10].forEach(function (mark) {
        if (s <= mark && !said[mark] && warning > mark * 1000) {
          said[mark] = true;
          status.textContent = spoken(mark);
        }
      });
    }

    function openWarning() {
      state = 'warning';
      said = {};
      status.textContent = '';
      errorText.textContent = '';
      error.classList.remove('is-shown');
      update();
      modalOpen(backdrop);
      tick = setInterval(update, 1000);
    }
    function closeWarning() {
      if (tick) clearInterval(tick);
      tick = null;
      setBusy(false);
      if (!backdrop.classList.contains('hidden')) modalClose(backdrop);
    }

    function restart() {
      state = 'running';
      deadline = Date.now() + timeout;
      lastExtend = Date.now();
      schedule();
    }

    function setBusy(on) {
      busy = on;
      [modal, stay].forEach(function (n) {
        if (on) n.setAttribute('aria-busy', 'true');
        else n.removeAttribute('aria-busy');
      });
      if (out) out.disabled = on;
    }

    function extend() {
      if (state !== 'warning' || busy) return;
      var result = opts.onExtend ? opts.onExtend() : null;
      function kept() {
        if (state === 'ended') return;
        closeWarning();
        restart();
        send('extend');
      }
      if (result && typeof result.then === 'function') {
        setBusy(true);
        errorText.textContent = '';
        error.classList.remove('is-shown');
        result.then(kept, function () {
          setBusy(false);
          if (state === 'ended') return;
          errorText.textContent = opts.extendError || 'We could not keep you signed in. Check your connection and try again.';
          error.classList.add('is-shown');
          stay.focus();
        });
      } else kept();
    }

    function end(reason, quiet) {
      if (state === 'ended') return;
      state = 'ended';
      if (timer) clearTimeout(timer);
      timer = null;
      closeWarning();
      /* tell the other tabs before the channel closes */
      if (!quiet) send(reason === 'signout' ? 'signout' : 'end');
      stopListening();
      if (opts.onTimeout) opts.onTimeout({ reason: reason });
    }

    stay.addEventListener('click', extend);
    if (out) out.addEventListener('click', function () { if (!busy) end('signout'); });
    /* Escape is the safe answer: it keeps the session, the same as the
       Stay button, rather than closing the warning and leaving the clock
       running underneath */
    backdrop.addEventListener('webzicon:modal-before-close', function (e) {
      e.preventDefault();
      extend();
    });

    function onActivity() {
      if (state !== 'running') return; /* once warned, only Stay keeps it */
      var now = Date.now();
      if (now - lastActivity < 1000) return;
      lastActivity = now;
      deadline = now + timeout;
      schedule();
      send('activity');
      if (extendEvery && opts.onExtend && now - lastExtend >= extendEvery) {
        lastExtend = now;
        var r = opts.onExtend();
        if (r && typeof r.catch === 'function') r.catch(function () { /* the warning still comes */ });
      }
    }
    function onVisible() {
      if (document.visibilityState === 'visible') check();
    }
    function onMessage(e) {
      var data = e.data || {};
      if (state === 'ended') return;
      if (data.type === 'end' || data.type === 'signout') { end(data.type === 'signout' ? 'signout' : 'timeout', true); return; }
      if (typeof data.deadline !== 'number' || data.deadline <= deadline) return;
      deadline = data.deadline;
      if (data.type === 'extend') lastExtend = Date.now();
      if (state === 'warning') { closeWarning(); state = 'running'; }
      schedule();
    }

    var ACTIVITY = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'];
    var LISTEN = { passive: true, capture: true };
    ACTIVITY.forEach(function (type) { document.addEventListener(type, onActivity, LISTEN); });
    document.addEventListener('visibilitychange', onVisible);
    if (channel) channel.addEventListener('message', onMessage);
    function stopListening() {
      ACTIVITY.forEach(function (type) { document.removeEventListener(type, onActivity, LISTEN); });
      document.removeEventListener('visibilitychange', onVisible);
      if (channel) { channel.removeEventListener('message', onMessage); channel.close(); channel = null; }
    }
    schedule();

    return {
      /* starts the clock again, as activity does: call it after your own
         requests that extend the session on the server. Does nothing once
         the warning shows or the session has ended. */
      reset: function () { lastActivity = 0; onActivity(); },
      /* ends the session now, as Sign out now does */
      signOut: function () { end('signout'); },
      /* Takes everything init added back out without running onTimeout:
         the timers, the listeners, the channel and the dialog. */
      destroy: function () {
        if (timer) clearTimeout(timer);
        timer = null;
        var wasOpen = state === 'warning';
        state = 'ended';
        if (tick) clearInterval(tick);
        tick = null;
        stopListening();
        if (wasOpen) modalClose(backdrop);
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      },
    };
  }

  /* ==========  EXIT THIS PAGE  ========== */
  /* [data-exit-page]: instantly blanks the page and replaces it (no Back
     trail) with data-exit-href, without telling that site where the person
     came from. Pressing Shift three times, each a separate press within two
     seconds of the last, also exits; after the first and second press the
     button shows how many and a status line says so. */

  function exitNow(href) {
    try {
      /* the neutral site is not told which page the person was on */
      var meta = document.createElement('meta');
      meta.name = 'referrer';
      meta.content = 'no-referrer';
      document.head.appendChild(meta);
      document.title = '';
      document.body.replaceChildren();
    } catch (e) { /* keep going */ }
    window.location.replace(href || 'https://www.weather.gov');
  }

  function initExitPage(btn) {
    if (btn.hasAttribute('data-wz-ready')) return;
    btn.setAttribute('data-wz-ready', '');
    var href = btn.getAttribute('data-exit-href') || btn.getAttribute('href');
    if (btn.tagName === 'A') {
      var rel = (btn.getAttribute('rel') || '').split(/\s+/);
      ['noreferrer', 'nofollow'].forEach(function (r) { if (rel.indexOf(r) < 0) rel.push(r); });
      btn.setAttribute('rel', rel.join(' ').trim());
    }
    var dots = btn.querySelector('.exit-page-dots');
    if (!dots) {
      dots = el('span', 'exit-page-dots');
      dots.setAttribute('aria-hidden', 'true');
      for (var i = 0; i < 3; i++) dots.appendChild(el('span'));
      btn.appendChild(dots);
    }
    var status = el('span', 'sr-only');
    status.setAttribute('role', 'status');
    btn.insertAdjacentElement('afterend', status);
    onDestroy(btn, function () { if (status.parentNode) status.parentNode.removeChild(status); });

    btn.addEventListener('click', function (e) {
      e.preventDefault();
      exitNow(href);
    });

    var shiftCount = 0;
    var shiftTimer = null;
    function show(n) {
      shiftCount = n;
      btn.classList.toggle('is-counting', n > 0);
      Array.prototype.forEach.call(dots.children, function (d, k) { d.classList.toggle('is-on', k < n); });
      status.textContent = n === 1 ? 'Shift pressed once. Press it 2 more times to exit this page.'
        : n === 2 ? 'Shift pressed twice. Press it once more to exit this page.' : '';
    }
    onDestroy(btn, function () { if (shiftTimer) clearTimeout(shiftTimer); });
    listen(btn, document, 'keydown', function (e) {
      if (e.key !== 'Shift') { if (shiftCount) show(0); return; }
      if (e.repeat) return; /* a held key repeats; only separate presses count */
      if (shiftTimer) clearTimeout(shiftTimer);
      shiftTimer = setTimeout(function () { show(0); }, 2000);
      show(shiftCount + 1);
      if (shiftCount >= 3) exitNow(href);
    });
  }

  /* ==========  PAGINATION  ========== */
  /* <nav class="pagination" aria-label="Order pages" data-pagination
       data-total="12" data-current="1"></nav>
     draws Previous, the page numbers and Next: the first and last pages, a
     window of data-window pages (1) each side of the current one and an
     ellipsis for each gap, every number named "Page N" (data-page-label,
     "Page {page}"; data-prev-label and data-next-label rename the steps).
     Choosing a page moves the bar and fires a bubbling
     "webzicon:page-change" with { page, previous, total }. With data-href
     ("/orders/{page}") the pages are links, the event is cancelable before
     the browser follows one, and canceling it keeps the reader here, for a
     script that loads the page itself. data-pagination-focus names an
     element to focus after a change (the list's heading); otherwise focus
     stays on the step or page that was chosen. A bar too narrow for its
     window drops to the current page alone between the first and last.
     WebziconUI.pagination.set(nav, page, total) moves it from script
     without firing the event. */

  function pagerPages(total, current, win) {
    var pages = [1];
    var lo = Math.max(2, current - win);
    var hi = Math.min(total - 1, current + win);
    var i;
    /* a gap of one page shows that page rather than an ellipsis */
    if (lo > 3) pages.push(null);
    else for (i = 2; i < lo; i++) pages.push(i);
    for (i = lo; i <= hi; i++) pages.push(i);
    if (hi < total - 2) pages.push(null);
    else for (i = hi + 1; i < total; i++) pages.push(i);
    if (total > 1) pages.push(total);
    return pages;
  }

  function pagerItem(nav, page, cls, off) {
    var href = nav.getAttribute('data-href');
    var node;
    if (href && !off) {
      node = el('a', cls);
      node.href = href.split('{page}').join(String(page));
    } else if (href) {
      node = el('span', cls);
      node.setAttribute('aria-disabled', 'true');
    } else {
      node = el('button', cls);
      node.type = 'button';
      node.disabled = !!off;
    }
    node.setAttribute('data-page', String(page));
    return node;
  }

  function pagerDraw(nav, win) {
    var st = nav.wzPager;
    var parts = [];
    var prev = pagerItem(nav, st.page - 1, 'page-btn page-prev', st.page <= 1);
    prev.appendChild(el('span', 'page-label', nav.getAttribute('data-prev-label') || 'Previous'));
    parts.push(prev);
    var name = nav.getAttribute('data-page-label') || 'Page {page}';
    pagerPages(st.total, st.page, win).forEach(function (p) {
      if (p === null) {
        var gap = el('span', 'page-ellipsis', '…');
        gap.setAttribute('aria-hidden', 'true');
        parts.push(gap);
        return;
      }
      var b = pagerItem(nav, p, 'page-btn', false);
      b.textContent = String(p);
      b.setAttribute('aria-label', name.split('{page}').join(String(p)));
      if (p === st.page) b.setAttribute('aria-current', 'page');
      parts.push(b);
    });
    var next = pagerItem(nav, st.page + 1, 'page-btn page-next', st.page >= st.total);
    next.appendChild(el('span', 'page-label', nav.getAttribute('data-next-label') || 'Next'));
    parts.push(next);
    while (nav.firstChild) nav.removeChild(nav.firstChild);
    parts.forEach(function (n) { nav.appendChild(n); });
    st.drawn = win;
  }

  function pagerWindow(nav) {
    var w = parseInt(nav.getAttribute('data-window'), 10);
    return isNaN(w) ? 1 : Math.max(0, w);
  }

  /* Draw at the preferred window, or at none when that overflows. Focus
     inside the bar stays on the same step or page across the redraw, or
     lands on the current page when that step has gone or cannot be used. */
  function pagerFit(nav, force) {
    var st = nav.wzPager;
    var win = pagerWindow(nav);
    var active = document.activeElement;
    var key = null;
    if (active && active !== nav && nav.contains(active)) {
      key = active.classList.contains('page-prev') ? '.page-prev'
        : active.classList.contains('page-next') ? '.page-next'
        : '.page-btn:not(.page-prev):not(.page-next)[data-page="' + active.getAttribute('data-page') + '"]';
    }
    if (force || st.drawn !== win) pagerDraw(nav, win);
    if (win > 0 && nav.scrollWidth > nav.clientWidth + 1) pagerDraw(nav, 0);
    if (key && !nav.contains(active)) {
      var again = nav.querySelector(key);
      if (!again || again.disabled || again.getAttribute('aria-disabled') === 'true') again = nav.querySelector('[aria-current="page"]');
      if (again) again.focus();
    }
  }

  function pagerGo(nav, page) {
    var st = nav.wzPager;
    page = Math.min(st.total, Math.max(1, page));
    if (page === st.page) return;
    st.page = page;
    nav.setAttribute('data-current', String(page));
    pagerFit(nav, true);
    var sel = nav.getAttribute('data-pagination-focus');
    var target = sel && document.querySelector(sel);
    if (target) {
      if (!target.hasAttribute('tabindex') && !target.matches('a[href], button, input, select, textarea')) target.tabIndex = -1;
      target.focus();
    }
  }

  function initPagination(nav) {
    if (nav.wzPager) return;
    var total = Math.max(1, parseInt(nav.getAttribute('data-total'), 10) || 1);
    var page = Math.min(total, Math.max(1, parseInt(nav.getAttribute('data-current'), 10) || 1));
    nav.wzPager = { total: total, page: page, drawn: -1 };
    pagerFit(nav, true);

    nav.addEventListener('click', function (e) {
      var b = e.target.closest('.page-btn');
      if (!b || !nav.contains(b) || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
      var page = parseInt(b.getAttribute('data-page'), 10);
      if (isNaN(page) || page === nav.wzPager.page) return;
      var links = !!nav.getAttribute('data-href');
      /* a new tab or window is the browser's business */
      if (links && (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button)) return;
      var change = new CustomEvent('webzicon:page-change', {
        bubbles: true,
        cancelable: links,
        detail: { page: page, previous: nav.wzPager.page, total: nav.wzPager.total },
      });
      /* WebKit does not focus a clicked button; focus it so the redraw
         keeps the reader's place */
      if (document.activeElement !== b) b.focus();
      if (links) {
        /* a link is followed unless the page's own script takes it over */
        if (nav.dispatchEvent(change)) return;
        e.preventDefault();
        pagerGo(nav, page);
        return;
      }
      pagerGo(nav, page);
      nav.dispatchEvent(change);
    });

    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function () { pagerFit(nav, false); });
      ro.observe(nav);
      onDestroy(nav, function () { ro.disconnect(); });
    }
  }

  function paginationSet(idOrEl, page, total) {
    var nav = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
    if (!nav) return;
    if (!nav.wzPager) initPagination(nav);
    var st = nav.wzPager;
    if (total != null) {
      st.total = Math.max(1, parseInt(total, 10) || 1);
      nav.setAttribute('data-total', String(st.total));
    }
    st.page = Math.min(st.total, Math.max(1, parseInt(page, 10) || 1));
    nav.setAttribute('data-current', String(st.page));
    pagerFit(nav, true);
  }

  /* ==========  TREE VIEW (APG tree)  ========== */
  /* <ul class="tree" data-tree aria-label="…"><li><button class="tree-item">…
     Nested <ul> groups collapse; arrows navigate; activating a leaf fires
     webzicon:tree-activate.

     The item's aria-expanded is the state, and CSS hides a group from it, so
     a framework that renders aria-expanded itself is respected. An item with
     aria-expanded and no group yet is expandable but not loaded: opening it
     fires webzicon:tree-toggle (cancelable) for the app to load its children.
     With data-tree-controlled the script never writes aria-expanded at all
     and only asks, through that event, for the state the app should render.
     The script writes nothing inside an item and no classes on the app's
     elements: the arrow is CSS, and leaves are items without
     aria-expanded. A watcher on the tree sets up nodes added later and keeps
     exactly one tab stop. */

  function treeRoot(item) { return item && item.closest('[data-tree]'); }
  function treeValue(item) { return item.getAttribute('data-value'); }
  function treeLabel(item) { return item.textContent.trim(); }
  function treeGroup(item) { return item.parentElement ? item.parentElement.querySelector(':scope > ul') : null; }
  function treeExpandable(item) { return item.hasAttribute('aria-expanded') || !!treeGroup(item); }
  function treeIsOpen(item) { return item.getAttribute('aria-expanded') === 'true'; }
  /* the item whose group holds this one, or null at the top level */
  function treeParentItem(item, root) {
    var group = item.closest('ul');
    if (!group || group === root || !group.parentElement) return null;
    return group.parentElement.querySelector(':scope > .tree-item');
  }
  /* visible = every ancestor item is open, and no group is hidden */
  function treeVisible(item, root) {
    for (var g = item.closest('ul'); g && g !== root; g = g.parentElement.closest('ul')) {
      if (g.classList.contains('hidden')) return false;
      var owner = g.parentElement.querySelector(':scope > .tree-item');
      if (owner && owner.getAttribute('aria-expanded') === 'false') return false;
    }
    return true;
  }
  function setAttr(el, name, value) {
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }

  function initTree(root) {
    if (root.hasAttribute('data-wz-ready')) return;
    root.setAttribute('data-wz-ready', '');
    var stop = null;        /* the item that is the tab stop */
    var stopParent = null;  /* its parent item, where the stop goes if it is removed */
    var focused = null;     /* the item last focused, while focus may still be in the tree */

    function controlled() { return root.hasAttribute('data-tree-controlled'); }

    /* data-tree-persist="key" keeps which groups are open on the device,
       under webzicon-ui-tree-<key>, naming each item by its data-value or
       its path of labels. Uncontrolled trees only: a controlled app renders
       aria-expanded from its own state, so it remembers that itself. A lazy
       item that was open comes back closed, since its children are the
       app's to load. */
    var rememberKey = root.getAttribute('data-tree-persist');
    var storeKey = rememberKey ? 'webzicon-ui-tree-' + rememberKey : null;
    var restored = !storeKey;
    function itemKey(item) {
      var v = treeValue(item);
      if (v) return v;
      var path = [];
      for (var i = item; i; i = treeParentItem(i, root)) path.unshift(treeLabel(i));
      return path.join('/');
    }
    function remember() {
      if (!storeKey || controlled()) return;
      if (!restored) {
        restored = true;
        var saved = null;
        try { saved = JSON.parse(localStorage.getItem(storeKey) || 'null'); } catch (e) { saved = null; }
        if (Array.isArray(saved)) {
          allItems().forEach(function (item) {
            if (!treeGroup(item)) return;
            var open = saved.indexOf(itemKey(item)) !== -1 ? 'true' : 'false';
            if (item.getAttribute('aria-expanded') !== open) item.setAttribute('aria-expanded', open);
          });
        }
      }
      var openKeys = allItems().filter(function (item) { return treeIsOpen(item) && treeGroup(item); }).map(itemKey);
      try { localStorage.setItem(storeKey, JSON.stringify(openKeys)); } catch (e) { /* private mode */ }
    }
    function allItems() { return Array.prototype.slice.call(root.querySelectorAll('.tree-item')); }
    function items() { return allItems().filter(function (i) { return treeVisible(i, root); }); }

    function setStop(item) {
      stop = item;
      stopParent = treeParentItem(item, root);
      allItems().forEach(function (i) {
        var t = i === item ? 0 : -1;
        if (i.tabIndex !== t || !i.hasAttribute('tabindex')) i.tabIndex = t;
      });
    }

    /* roles on every node, the starting state in uncontrolled mode, and one
       tab stop; writes only what differs, so running it again is free */
    function sync() {
      setAttr(root, 'role', 'tree');
      root.querySelectorAll('ul').forEach(function (g) { setAttr(g, 'role', 'group'); });
      root.querySelectorAll('li').forEach(function (li) { setAttr(li, 'role', 'none'); });
      var list = allItems();
      list.forEach(function (item) {
        setAttr(item, 'role', 'treeitem');
        /* a .tree-label that is cut short shows its whole text in a tooltip;
           an open group opens nothing over its item, so the tooltip stays */
        if (item.querySelector(':scope > .tree-label') && !item.hasAttribute('data-tooltip-overflow') &&
            !item.hasAttribute('data-tooltip') && !item.hasAttribute('data-tooltip-title')) {
          item.setAttribute('data-tooltip-overflow', '.tree-label');
          item.setAttribute('data-tooltip-expanded', '');
        }
        if (!controlled() && !item.hasAttribute('aria-expanded')) {
          var group = treeGroup(item);
          if (group) item.setAttribute('aria-expanded', group.classList.contains('is-open') ? 'true' : 'false');
        }
      });
      if (!list.length) { stop = null; return; }
      remember();
      var next = stop;
      if (!next || !root.contains(next)) {
        next = stopParent && root.contains(stopParent) ? stopParent : null;
      }
      /* a stop inside a group that closed climbs to the nearest visible item */
      while (next && !treeVisible(next, root)) next = treeParentItem(next, root);
      if (!next) next = items()[0] || list[0];
      var lost = focused && focused !== next && !root.contains(focused) &&
        (!document.activeElement || document.activeElement === document.body);
      setStop(next);
      if (lost) { focused = next; next.focus({ preventScroll: true }); }
    }

    function focusItem(item) {
      setStop(item);
      focused = item;
      item.focus();
    }

    /* asks to open or close an item; true when the item can take the request */
    function request(item, expand) {
      if (!treeExpandable(item) || treeIsOpen(item) === expand) return false;
      var go = item.dispatchEvent(new CustomEvent('webzicon:tree-toggle', {
        bubbles: true, cancelable: true,
        detail: { item: item, value: treeValue(item), label: treeLabel(item), expanded: expand },
      }));
      if (go && !controlled()) item.setAttribute('aria-expanded', expand ? 'true' : 'false');
      return true;
    }

    function activate(item) {
      item.dispatchEvent(new CustomEvent('webzicon:tree-activate', {
        bubbles: true, detail: { item: item, value: treeValue(item), label: treeLabel(item) },
      }));
    }

    root.addEventListener('focusin', function (e) {
      var item = e.target.closest('.tree-item');
      if (item && root.contains(item)) { focused = item; if (item !== stop) setStop(item); }
    });
    root.addEventListener('focusout', function (e) {
      /* a null relatedTarget may be the focused item being removed: keep it,
         so sync() can hand focus to the item that takes over the tab stop */
      if (e.relatedTarget && !root.contains(e.relatedTarget)) focused = null;
    });

    /* opening a folder and choosing it are different intentions: a click on
       an expandable item toggles it, and only a leaf is activated */
    root.addEventListener('click', function (e) {
      var item = e.target.closest('.tree-item');
      if (!item || !root.contains(item)) return;
      focusItem(item);
      if (treeExpandable(item)) request(item, !treeIsOpen(item));
      else activate(item);
    });

    /* type-ahead (TYPE-AHEAD above) */
    var seek = typeAheader();
    function typeAhead(item, ch) {
      var hit = seek(items(), item, ch, treeLabel);
      if (hit) focusItem(hit);
    }

    root.addEventListener('keydown', function (e) {
      var item = e.target.closest('.tree-item');
      if (!item) return;
      var list = items();
      var idx = list.indexOf(item);
      /* in right-to-left text the tree opens toward the left, so Left and
         Right trade places, as the APG tree pattern asks */
      var key = e.key;
      if (window.getComputedStyle(root).direction === 'rtl') {
        if (key === 'ArrowRight') key = 'ArrowLeft';
        else if (key === 'ArrowLeft') key = 'ArrowRight';
      }
      if (key === 'ArrowDown') { e.preventDefault(); if (idx < list.length - 1) focusItem(list[idx + 1]); }
      else if (key === 'ArrowUp') { e.preventDefault(); if (idx > 0) focusItem(list[idx - 1]); }
      else if (key === 'Home') { e.preventDefault(); if (list.length) focusItem(list[0]); }
      else if (key === 'End') { e.preventDefault(); if (list.length) focusItem(list[list.length - 1]); }
      else if (key === 'ArrowRight') {
        e.preventDefault();
        if (treeExpandable(item) && !treeIsOpen(item)) request(item, true);
        else {
          var group = treeGroup(item);
          var first = group && group.querySelector('.tree-item');
          if (first && treeIsOpen(item)) focusItem(first);
        }
      } else if (key === 'ArrowLeft') {
        e.preventDefault();
        if (treeExpandable(item) && treeIsOpen(item)) request(item, false);
        else {
          var parentItem = treeParentItem(item, root);
          if (parentItem) focusItem(parentItem);
        }
      } else if ((key === 'Enter' || key === ' ') && item.tagName !== 'BUTTON') {
        /* a button already turns these into a click */
        e.preventDefault();
        item.click();
      } else if (key === '*' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        /* the APG shortcut: open every group beside this one */
        e.preventDefault();
        var li = item.closest('li');
        var siblings = li && li.parentElement ? li.parentElement.children : [];
        Array.prototype.forEach.call(siblings, function (sib) {
          var sibItem = sib.querySelector(':scope > .tree-item');
          if (sibItem) request(sibItem, true);
        });
      } else if (key.length === 1 && key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        typeAhead(item, key.toLowerCase());
      }
    });

    sync();
    if (window.MutationObserver) {
      var mo = new MutationObserver(sync);
      mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });
      onDestroy(root, function () { mo.disconnect(); });
    }
    onRefresh(root, sync);
    root.wzTreeStop = setStop;
  }

  /* Opens or closes an item without asking: the call an app makes when it
     changes the state itself. In controlled mode the app usually renders
     aria-expanded instead, but the call still works. */
  function treeExpand(item) {
    if (item && treeExpandable(item)) item.setAttribute('aria-expanded', 'true');
    return item;
  }
  function treeCollapse(item) {
    if (item && treeExpandable(item)) item.setAttribute('aria-expanded', 'false');
    return item;
  }
  /* Shows an item: opens its ancestors (uncontrolled mode only, since a
     controlled app opens them itself, loading them if it has to), scrolls it
     into view and makes it the tab stop, without moving focus. */
  function treeReveal(item) {
    var root = treeRoot(item);
    if (!root) return item;
    if (!root.hasAttribute('data-tree-controlled')) {
      for (var p = treeParentItem(item, root); p; p = treeParentItem(p, root)) treeExpand(p);
    }
    if (root.wzTreeStop) root.wzTreeStop(item);
    item.scrollIntoView({ block: 'nearest' });
    return item;
  }

  /* ==========  TABLE KEYBOARD ROW NAVIGATION  ========== */
  /* <table … data-row-nav>: rows are one tab stop; Up/Down/Home/End move,
     Enter/Space activates (webzicon:row-activate). */

  function initRowNav(table) {
    if (table.hasAttribute('data-wz-rownav')) return;
    table.setAttribute('data-wz-rownav', '');

    var virtual = isVirtualTable(table);
    function rows() { return tableDataRows(table); }
    rows().forEach(function (r, i) { r.tabIndex = i === 0 ? 0 : -1; });

    function focusRow(row) {
      rows().forEach(function (r) { r.tabIndex = -1; });
      row.tabIndex = 0;
      /* remembered by list position, so a virtual table can put focus back
         on this record if re-rendering moves it to another element */
      table.wzActiveRowIndex = rowIndexOf(row);
      row.focus({ preventScroll: true });
      revealRow(table, row);
    }

    function findRow(list, index) {
      return list.filter(function (r) { return rowIndexOf(r) === index; })[0] || null;
    }

    function activate(row) {
      table.dispatchEvent(new CustomEvent('webzicon:row-activate', {
        bubbles: true, detail: { row: row },
      }));
    }

    /* Move by one row. In a virtual table the neighbor may not be rendered
       yet: scroll by one row so the framework renders it, then wait for it,
       found by aria-rowindex when rows carry it and by position otherwise. */
    function step(row, delta) {
      var list = rows();
      var from = rowIndexOf(row);
      /* With positions available, move by position: a framework that reuses
         row elements in place (Blazor without @key) changes which record an
         element shows as the window moves, so the element after this one is
         not necessarily the next record. */
      var target = from !== null ? findRow(list, from + delta) : list[list.indexOf(row) + delta];
      if (target) return focusRow(target);
      if (!virtual) return;
      if (from !== null) {
        var total = parseInt(table.getAttribute('aria-rowcount'), 10);
        if (from + delta < 2 || (!isNaN(total) && from + delta > total)) return;
      }
      tableScrollBox(table).scrollTop += delta * row.offsetHeight;
      waitFor(function () {
        var l = rows();
        if (from !== null) return findRow(l, from + delta);
        var i = l.indexOf(row);
        return i >= 0 ? l[i + delta] || null : null;
      }).then(function (r) { if (r) focusRow(r); });
    }

    /* Home and End. In a virtual table, scroll to the edge and wait until the
       spacer on that side has collapsed: then the first or last rendered row
       really is the first or last row of the list. */
    function edge(toEnd) {
      var list = rows();
      if (!virtual) { if (list.length) focusRow(toEnd ? list[list.length - 1] : list[0]); return; }
      var box = tableScrollBox(table);
      box.scrollTop = toEnd ? box.scrollHeight : 0;
      waitFor(function () {
        var l = rows();
        if (!l.length) return null;
        var end = toEnd ? l[l.length - 1] : l[0];
        var sib = toEnd ? 'nextElementSibling' : 'previousElementSibling';
        for (var s = end[sib]; s; s = s[sib]) {
          if (isSpacerRow(s) && s.offsetHeight > 1) return null;
        }
        return end;
      }).then(function (r) { if (r) focusRow(r); });
    }

    table.addEventListener('keydown', function (e) {
      var row = e.target.closest('tbody tr');
      if (!row || e.target !== row) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); step(row, 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); step(row, -1); }
      else if (e.key === 'Home') { e.preventDefault(); edge(false); }
      else if (e.key === 'End') { e.preventDefault(); edge(true); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(row); }
    });
    table.addEventListener('click', function (e) {
      var row = e.target.closest('tbody tr');
      if (row && !e.target.closest('button, a, input, select, textarea')) {
        focusRow(row);
        activate(row);
      }
    });
  }

  /* ==========  THEME PICKER & FONT-SIZE CONTROL  ========== */
  /* <select class="form-select" data-theme-picker aria-label="Theme">
       <option value="light">Light</option> …built-ins or custom themes…
     </select>
     <select class="form-select" data-font-size-control aria-label="Text size">…
     <div class="segmented" role="radiogroup" data-font-control>…radios…</div>
     All sync with WebziconTheme and reflect outside changes. */

  /* With an option valued "system" the select shows the preference, so
     System stays chosen while the page follows the operating system;
     without one it shows the theme on screen. It follows every other
     control through webzicon:theme-change, and a direct data-theme change
     through the observer. */
  function initThemePicker(select) {
    if (select.hasAttribute('data-wz-ready') || !window.WebziconTheme) return;
    select.setAttribute('data-wz-ready', '');
    function has(value) {
      return Array.prototype.some.call(select.options, function (o) { return o.value === value; });
    }
    function sync() {
      var T = window.WebziconTheme;
      var pref = T.preference ? T.preference() : T.current();
      select.value = has(pref) ? pref : T.current();
    }
    sync();
    select.addEventListener('change', function () {
      window.WebziconTheme.set(select.value);
    });
    document.addEventListener('webzicon:theme-change', sync);
    new MutationObserver(sync)
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  /* <div class="theme-switch" role="radiogroup" data-theme-switch> with
     native radios valued system / light / dark (or any theme name), and
     the same markup with data-motion-switch for system / full / reduced.
     The radios get a shared name, reflect the stored preference, and stay
     in sync with every other control through webzicon:theme-change. */
  function initPreferenceSwitch(group, kind) {
    if (group.hasAttribute('data-wz-ready') || !window.WebziconTheme) return;
    group.setAttribute('data-wz-ready', '');
    if (!group.hasAttribute('role')) group.setAttribute('role', 'radiogroup');
    var name = 'wz-' + kind + '-' + (++uid);
    var radios = group.querySelectorAll('input[type="radio"]');
    radios.forEach(function (r) { if (!r.name) r.name = name; });
    function sync() {
      var T = window.WebziconTheme;
      var value = kind === 'motion'
        ? T.currentMotion()
        : (T.preference ? T.preference() : T.current());
      radios.forEach(function (r) { r.checked = r.value === value; });
    }
    sync();
    group.addEventListener('change', function (e) {
      var r = e.target;
      if (!r || r.type !== 'radio' || !r.checked) return;
      if (kind === 'motion') window.WebziconTheme.setMotion(r.value);
      else window.WebziconTheme.set(r.value);
    });
    listen(group, document, 'webzicon:theme-change', sync);
  }

  function initThemeSwitch(group) { initPreferenceSwitch(group, 'theme'); }
  function initMotionSwitch(group) { initPreferenceSwitch(group, 'motion'); }

  /* <button class="btn btn-ghost theme-cycle" data-theme-cycle> holding one
     .theme-cycle-state per theme, each with data-value (system, light, dark,
     high-contrast or a custom theme name) and an icon and/or a
     .theme-cycle-label. A press moves to the next state in markup order and
     wraps. Only the current state shows; the button is named "Theme: Dark"
     (data-theme-cycle="Appearance" renames the prefix), its tooltip names
     the next one, and the change is announced in the shared polite region,
     because a screen reader does not reliably speak a new name on a focused
     button. With a system state the button shows the stored preference;
     without one it shows the theme on screen. */
  function initThemeCycle(btn) {
    if (btn.hasAttribute('data-wz-ready') || !window.WebziconTheme) return;
    var states = Array.prototype.slice.call(btn.querySelectorAll('.theme-cycle-state[data-value]'));
    if (!states.length) return;
    btn.setAttribute('data-wz-ready', '');
    if (btn.tagName === 'BUTTON' && !btn.hasAttribute('type')) btn.type = 'button';
    var values = states.map(function (s) { return s.getAttribute('data-value'); });
    var prefix = btn.getAttribute('data-theme-cycle') || 'Theme';
    /* data-theme-cycle-show="next": the button shows the theme a press
       switches to (the moon while the page is light), the way most
       two-theme icon toggles work, and is named for that action */
    var showNext = btn.getAttribute('data-theme-cycle-show') === 'next';
    var at = 0;
    function nameOf(i) {
      var text = (states[i].textContent || '').trim();
      return text || values[i].charAt(0).toUpperCase() + values[i].slice(1).replace(/-/g, ' ');
    }
    function sync() {
      var T = window.WebziconTheme;
      at = values.indexOf(T.preference ? T.preference() : T.current());
      if (at === -1) at = values.indexOf(T.current());
      if (at === -1) at = 0;
      var next = (at + 1) % states.length;
      var shown = showNext ? next : at;
      states.forEach(function (s, i) { s.setAttribute('aria-hidden', String(i !== shown)); });
      if (showNext) {
        btn.setAttribute('aria-label', prefix + ': switch to ' + nameOf(next));
        btn.setAttribute('data-tooltip-title', 'Switch to ' + nameOf(next));
        btn.setAttribute('data-tooltip', 'Now: ' + nameOf(at));
        return;
      }
      var label = prefix + ': ' + nameOf(at);
      btn.setAttribute('aria-label', label);
      btn.setAttribute('data-tooltip-title', label);
      btn.setAttribute('data-tooltip', 'Next: ' + nameOf(next));
    }
    sync();
    btn.addEventListener('click', function () {
      var next = (at + 1) % values.length;
      window.WebziconTheme.set(values[next]);
      sync();
      announceCopy(prefix + ': ' + nameOf(at));
    });
    listen(btn, document, 'webzicon:theme-change', sync);
  }

  /* The text size, reading font and density controls. Each takes one of
     three forms with data-font-size-control, data-font-control or
     data-density-control: a labeled <select>; a radio group such as a
     .segmented one; or a .menu whose radio items carry data-value (the
     icon-only text size button). Each applies and remembers the choice and
     follows a change made anywhere else through webzicon:theme-change. */
  function initPreferenceControl(el, kind) {
    if (el.hasAttribute('data-wz-ready') || !window.WebziconTheme) return;
    el.setAttribute('data-wz-ready', '');
    var T = window.WebziconTheme;
    var get = { font: T.currentFont, fontSize: T.currentFontSize, density: T.currentDensity }[kind];
    var put = { font: T.setFont, fontSize: T.setFontSize, density: T.setDensity }[kind];
    if (!get || !put) return;
    var isSelect = el.tagName === 'SELECT';
    var items = isSelect ? [] : el.querySelectorAll('.menu-item[data-value]');
    var isMenu = items.length > 0;
    var radios = isSelect || isMenu ? [] : el.querySelectorAll('input[type="radio"]');
    if (radios.length) {
      var name = 'wz-' + kind + '-' + (++uid);
      radios.forEach(function (r) { if (!r.name) r.name = name; });
    }
    function sync() {
      var value = get();
      if (isSelect) el.value = value;
      else if (isMenu) items.forEach(function (i) { i.setAttribute('aria-checked', String(i.getAttribute('data-value') === value)); });
      else radios.forEach(function (r) { r.checked = r.value === value; });
    }
    sync();
    if (isMenu) {
      el.addEventListener('click', function (e) {
        var item = e.target.closest('.menu-item[data-value]');
        if (item && el.contains(item)) put(item.getAttribute('data-value'));
      });
    } else {
      el.addEventListener('change', function (e) {
        var t = isSelect ? el : e.target;
        if (!isSelect && (!t || t.type !== 'radio' || !t.checked)) return;
        put(t.value);
      });
    }
    listen(el, document, 'webzicon:theme-change', sync);
  }

  function initFontSizeControl(el) { initPreferenceControl(el, 'fontSize'); }
  function initFontControl(el) { initPreferenceControl(el, 'font'); }
  function initDensityControl(el) { initPreferenceControl(el, 'density'); }

  /* ==========  OFFLINE BANNER  ========== */
  /* [data-offline-banner] on a (hidden) .site-banner: shown while the
     browser is offline. Or WebziconUI.offlineBanner.init({message}) to
     create one at the top of <body>. */

  function initOfflineBanner(banner) {
    if (banner.hasAttribute('data-wz-ready')) return;
    banner.setAttribute('data-wz-ready', '');
    if (!banner.hasAttribute('role')) banner.setAttribute('role', 'status');
    function sync() {
      banner.classList.toggle('hidden', navigator.onLine);
    }
    listen(banner, window, 'online', sync);
    listen(banner, window, 'offline', sync);
    sync();
  }

  function offlineBannerCreate(opts) {
    opts = opts || {};
    var banner = el('div', 'site-banner site-banner-warning hidden',
      opts.message || 'You’re offline. Changes you make now may not be saved.');
    banner.setAttribute('data-offline-banner', '');
    document.body.insertAdjacentElement('afterbegin', banner);
    initOfflineBanner(banner);
    return banner;
  }

  /* ==========  KEYBOARD SHORTCUTS OVERLAY  ========== */
  /* WebziconUI.shortcuts.init({ title, shortcuts, groups, hotkeys, hotkey,
     filter, singleKeyToggle }). A shortcut is { keys, description, run }.
     keys is a combination written as an array (['Ctrl', 'K']) or a string:
     'Ctrl+K' is a combination pressed together and 'G then O' a sequence
     pressed one after another. They are drawn with the library's own key
     markup, and Ctrl, Alt and Shift show as ⌘, ⌥ and ⇧ on an Apple device.
     groups are [{ title, shortcuts }], listed after any ungrouped
     shortcuts as titled sections, in two columns when the list is long.

     A shortcut with run is bound as well as listed: a key with no Ctrl or
     Alt never fires while someone types in a field, nothing fires over a
     dialog, and the steps of a sequence come within a second of each
     other. hotkeys (default ['?']) toggle the reference under the same
     rules; hotkey: false binds none (REQ-UI-19). Single-key shortcuts, the
     bare hotkeys among them, can be turned off with a switch in the dialog,
     remembered on this device (WCAG 2.1.4); singleKeyToggle: false leaves
     the switch out. filter: true adds a box that narrows the list. There is
     one reference: a second init replaces the first. open(), close(),
     singleKeys(on) and destroy(). */

  var shortcutsRef = null;
  var SHORTCUTS_SINGLE_KEY = 'webzicon-ui-shortcuts-single-keys';
  var SC_KEY_NAMES = { esc: 'escape', space: ' ', spacebar: ' ', up: 'arrowup', down: 'arrowdown',
    left: 'arrowleft', right: 'arrowright', del: 'delete', 'return': 'enter' };
  var SC_MODS = { ctrl: 'mod', cmd: 'mod', command: 'mod', meta: 'mod', mod: 'mod', alt: 'alt', option: 'alt', shift: 'shift' };

  /* 'Ctrl+/' -> ['Ctrl', '/'], keeping a + that is itself the key */
  function shortcutsSplit(step) {
    var parts = [];
    var rest = String(step).trim();
    for (;;) {
      var i = rest.indexOf('+', 1);
      if (i < 0) { parts.push(rest); break; }
      parts.push(rest.slice(0, i));
      rest = rest.slice(i + 1);
    }
    return parts.map(function (p) { return p.trim(); }).filter(Boolean);
  }

  /* the steps of a shortcut, each the list of key names pressed together */
  function shortcutsSteps(keys) {
    if (Array.isArray(keys)) return [keys.map(String)];
    return String(keys).split(/\s+then\s+/i).map(shortcutsSplit);
  }

  /* ['Ctrl', '/'] -> { key: '/', ctrl: true }; "Ctrl" also matches Meta (Cmd) */
  function shortcutsCombo(names) {
    var combo = { key: '', ctrl: false, alt: false, shift: false };
    names.forEach(function (n) {
      var lower = n.toLowerCase();
      var mod = SC_MODS[lower];
      if (mod === 'mod') combo.ctrl = true;
      else if (mod === 'alt') combo.alt = true;
      else if (mod === 'shift' && names.length > 1) combo.shift = true;
      else combo.key = SC_KEY_NAMES[lower] || lower;
    });
    return combo;
  }

  function shortcutsParse(spec) {
    return shortcutsCombo(shortcutsSplit(spec));
  }

  function shortcutsMatch(combo, e) {
    if ((e.key || '').toLowerCase() !== combo.key) return false;
    if (combo.ctrl !== (e.ctrlKey || e.metaKey) || combo.alt !== e.altKey) return false;
    /* Shift is part of typing "?" itself, so it only counts when named */
    return !combo.shift || e.shiftKey;
  }

  /* one key, shown as this device names it */
  function shortcutsKbd(name) {
    var k = el('kbd', null, name);
    var mod = SC_MODS[name.toLowerCase()];
    if (mod) {
      k.setAttribute('data-kbd', mod === 'mod' ? 'mod' : mod);
      initKbd(k);
    }
    return k;
  }

  /* <kbd><kbd>Ctrl</kbd><kbd>K</kbd></kbd> for a combination, a .kbd-seq
     of keys or combinations for a sequence */
  function shortcutsKeys(keys) {
    var steps = shortcutsSteps(keys).map(function (step) {
      if (step.length === 1) return shortcutsKbd(step[0]);
      var combo = el('kbd');
      step.forEach(function (k) { combo.appendChild(shortcutsKbd(k)); });
      return combo;
    });
    if (steps.length === 1) return steps[0];
    var seq = el('span', 'kbd-seq');
    steps.forEach(function (n) { seq.appendChild(n); });
    return seq;
  }

  function shortcutsSingle(keys) {
    var first = shortcutsCombo(shortcutsSteps(keys)[0] || []);
    return !first.ctrl && !first.alt;
  }

  function shortcutsList(items) {
    var list = el('dl', 'shortcuts-list');
    (items || []).forEach(function (s) {
      if (!s) return;
      var row = el('div', 'shortcuts-row');
      if (shortcutsSingle(s.keys)) row.setAttribute('data-single-key', '');
      row.appendChild(el('dt', null, s.description));
      var keys = el('dd', 'shortcuts-keys');
      keys.appendChild(shortcutsKeys(s.keys));
      row.appendChild(keys);
      list.appendChild(row);
    });
    return list;
  }

  function shortcutsSingleOn() {
    try { return localStorage.getItem(SHORTCUTS_SINGLE_KEY) !== 'off'; } catch (e) { return true; }
  }

  function shortcutsInit(opts) {
    opts = opts || {};
    /* components come and go in a framework, so init can run again */
    if (shortcutsRef) shortcutsRef.destroy();

    var groups = (opts.groups || []).filter(Boolean);
    var all = [].concat.apply(opts.shortcuts || [], groups.map(function (g) { return g.shortcuts || []; })).filter(Boolean);
    /* a long list of groups gets a wider dialog and two columns */
    var wide = groups.length > 1 && all.length > 8;

    var backdrop = el('div', 'modal-backdrop hidden');
    var modal = el('div', 'modal shortcuts-dialog ' + (wide ? 'modal-lg is-wide' : 'modal-sm'));
    var header = el('div', 'modal-header');
    header.appendChild(el('h2', 'modal-title', opts.title || 'Keyboard shortcuts'));
    var closeBtn = el('button', 'btn-icon btn-sm');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.appendChild(confirmIcon(null, 'M6 18 18 6M6 6l12 12'));
    closeBtn.addEventListener('click', function () { modalClose(backdrop); });
    header.appendChild(closeBtn);
    var body = el('div', 'modal-body');

    var filterBox = null;
    var empty = null;
    if (opts.filter) {
      filterBox = el('input', 'form-input form-input-sm shortcuts-filter');
      filterBox.type = 'search';
      filterBox.placeholder = 'Filter shortcuts';
      filterBox.setAttribute('aria-label', 'Filter shortcuts');
      filterBox.setAttribute('autocomplete', 'off');
      body.appendChild(filterBox);
      empty = el('p', 'shortcuts-empty', 'No shortcuts match.');
      empty.setAttribute('role', 'status');
      empty.hidden = true;
    }

    var columns = el('div', 'shortcuts-columns');
    if (opts.shortcuts && opts.shortcuts.length) columns.appendChild(shortcutsList(opts.shortcuts));
    groups.forEach(function (g) {
      var section = el('section', 'shortcuts-group');
      var heading = el('h3', 'shortcuts-group-title', g.title);
      section.setAttribute('aria-labelledby', ensureId(heading, 'wz-shortcuts-group'));
      section.appendChild(heading);
      section.appendChild(shortcutsList(g.shortcuts));
      columns.appendChild(section);
    });
    body.appendChild(columns);
    if (empty) body.appendChild(empty);
    modal.appendChild(header);
    modal.appendChild(body);

    /* the bound shortcuts, each as its steps */
    var bound = all.filter(function (s) { return typeof s.run === 'function'; }).map(function (s) {
      return { s: s, steps: shortcutsSteps(s.keys).map(shortcutsCombo), single: shortcutsSingle(s.keys) };
    });
    var combos = (opts.hotkeys || ['?']).map(shortcutsParse);
    var bareHotkey = opts.hotkey !== false && combos.some(function (c) { return !c.ctrl && !c.alt; });

    /* the switch for single-key shortcuts (WCAG 2.1.4) */
    var singleOn = shortcutsSingleOn();
    var toggle = null;
    function applySingle() {
      modal.classList.toggle('is-single-off', !singleOn);
      if (toggle) toggle.checked = singleOn;
    }
    if (opts.singleKeyToggle !== false && (bareHotkey || bound.some(function (b) { return b.single; }))) {
      var footer = el('div', 'modal-footer shortcuts-footer');
      var label = el('label', 'switch');
      toggle = el('input', 'switch-input');
      toggle.type = 'checkbox';
      toggle.setAttribute('role', 'switch');
      label.appendChild(toggle);
      label.appendChild(el('span', 'switch-track'));
      label.appendChild(document.createTextNode(' Single-key shortcuts'));
      var hint = el('p', 'shortcuts-footer-hint', 'Keys pressed on their own, such as ?. Turn them off if you use speech input.');
      toggle.setAttribute('aria-describedby', ensureId(hint, 'wz-shortcuts-hint'));
      toggle.addEventListener('change', function () { self.singleKeys(toggle.checked); });
      footer.appendChild(label);
      footer.appendChild(hint);
      modal.appendChild(footer);
    }
    applySingle();

    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    if (filterBox) {
      filterBox.addEventListener('input', function () {
        var q = filterBox.value.trim().toLowerCase();
        var shown = 0;
        modal.querySelectorAll('.shortcuts-row').forEach(function (row) {
          var hit = !q || row.textContent.toLowerCase().indexOf(q) !== -1;
          row.hidden = !hit;
          if (hit) shown++;
        });
        modal.querySelectorAll('.shortcuts-group, .shortcuts-columns > .shortcuts-list').forEach(function (part) {
          part.hidden = !part.querySelector('.shortcuts-row:not([hidden])');
        });
        empty.hidden = shown > 0;
      });
    }

    function isOpen() { return !backdrop.classList.contains('hidden'); }
    /* another dialog is open: one of the library's, the palette, or a native one */
    function otherOpen() {
      var top = topModal();
      return (top && top.backdrop !== backdrop) ||
        !!document.querySelector('.command-palette-backdrop:not(.hidden), dialog[open]');
    }
    function inField(t) {
      return t.closest && t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
    }

    function hotkey(e) {
      for (var i = 0; i < combos.length; i++) {
        var c = combos[i];
        if (!shortcutsMatch(c, e)) continue;
        if (!c.ctrl && !c.alt && (inField(e.target) || !singleOn)) return false;
        if (otherOpen()) return true; /* it waits, as the palette's shortcut does */
        e.preventDefault();
        if (isOpen()) modalClose(backdrop); else modalOpen(backdrop);
        return true;
      }
      return false;
    }

    /* a sequence under way: the shortcuts still possible, how far in, and
       the one to run if nothing follows */
    var pending = null;
    function reset() {
      if (pending) clearTimeout(pending.timer);
      pending = null;
    }
    function fire(b, e) {
      b.s.run.call(b.s, e);
    }
    function step(e, pool, at) {
      var typing = inField(e.target);
      return pool.filter(function (b) {
        var c = b.steps[at];
        if (!c || !shortcutsMatch(c, e)) return false;
        if (b.single && !singleOn) return false;
        return c.ctrl || c.alt || !typing;
      });
    }
    function runKeys(e) {
      if (!bound.length || e.repeat || /^(shift|control|alt|meta)$/i.test(e.key || '')) return;
      if (isOpen() || otherOpen()) { reset(); return; }
      var at = pending ? pending.at : 0;
      var hits = pending ? step(e, pending.list, at) : [];
      /* a key that does not continue the sequence starts a new one */
      if (!hits.length) { at = 0; hits = step(e, bound, 0); }
      reset();
      if (!hits.length) return;
      e.preventDefault();
      var done = hits.filter(function (b) { return b.steps.length === at + 1; });
      var longer = hits.filter(function (b) { return b.steps.length > at + 1; });
      if (!longer.length) { fire(done[0], e); return; }
      pending = {
        list: longer,
        at: at + 1,
        timer: setTimeout(function () {
          pending = null;
          if (done.length) fire(done[0], e);
        }, 1000),
      };
    }

    function onKey(e) {
      if (e.defaultPrevented) return;
      if (opts.hotkey !== false && hotkey(e)) { reset(); return; }
      runKeys(e);
    }
    document.addEventListener('keydown', onKey);

    var self = {
      open: function () { modalOpen(backdrop); },
      close: function () { modalClose(backdrop); },
      /* turns single-key shortcuts on or off and remembers it; with no
         argument, says whether they are on */
      singleKeys: function (on) {
        if (on === undefined) return singleOn;
        singleOn = !!on;
        try {
          if (singleOn) localStorage.removeItem(SHORTCUTS_SINGLE_KEY);
          else localStorage.setItem(SHORTCUTS_SINGLE_KEY, 'off');
        } catch (err) { /* storage unavailable: it lasts for this page */ }
        applySingle();
        return singleOn;
      },
      destroy: function () {
        document.removeEventListener('keydown', onKey);
        reset();
        if (isOpen()) modalClose(backdrop);
        backdrop.remove();
        if (shortcutsRef === self) shortcutsRef = null;
      },
    };
    shortcutsRef = self;
    return self;
  }

  /* ==========  TIME PICKER  ========== */
  /* [data-time-picker] wrapping an input: a filterable combobox of times.
     data-step-minutes (default 30), data-min / data-max ("8:00 AM"). */

  /* Minutes after midnight from what people type: "9:30 AM", "9:30a",
     "930", "9.30pm", "9 pm", "14:00", "noon" or "midnight"; null when it
     cannot be read. Without am or pm, an hour of 13 or more is the 24-hour
     clock and anything else is read as written. */
  function parseTimeStr(text) {
    var t = (text || '').trim().toLowerCase();
    if (t === 'noon') return 12 * 60;
    if (t === 'midnight') return 0;
    var m = t.match(/^(\d{1,2})(?:[:.]?(\d{2}))?\s*([ap])\.?\s*m?\.?$/) || t.match(/^(\d{1,2})(?:[:.]?(\d{2}))?$/);
    if (!m) return null;
    var h = +m[1];
    var mins = m[2] === undefined ? 0 : +m[2];
    if (mins > 59) return null;
    if (m[3]) {
      if (h < 1 || h > 12) return null;
      h = h % 12 + (m[3] === 'p' ? 12 : 0);
    } else if (h > 23) return null;
    return h * 60 + mins;
  }

  function fmtTime(mins, h24) {
    var hour = Math.floor(mins / 60);
    var mm = String(mins % 60).padStart(2, '0');
    if (h24) return String(hour).padStart(2, '0') + ':' + mm;
    return (hour % 12 || 12) + ':' + mm + ' ' + (hour < 12 ? 'AM' : 'PM');
  }

  /* data-time-format="24" lists and writes 14:30; data-time-disabled
     ("10:00 AM,2:30 PM") dims slots that are taken, which the arrow keys
     skip. A time typed in another form is rewritten in the list's form
     when the field loses focus; text that is not a time is left for
     validation to report. */
  function initTimePicker(root) {
    if (root.hasAttribute('data-wz-ready')) return;
    var h24 = root.getAttribute('data-time-format') === '24';
    var step = parseInt(root.getAttribute('data-step-minutes'), 10) || 30;
    var min = parseTimeStr(root.getAttribute('data-min'));
    var max = parseTimeStr(root.getAttribute('data-max'));
    if (min === null) min = 0;
    if (max === null) max = 24 * 60 - 1;
    var taken = (root.getAttribute('data-time-disabled') || '').split(',')
      .map(parseTimeStr).filter(function (v) { return v !== null; });
    var options = [];
    for (var t = min; t <= max; t += step) {
      var label = fmtTime(t, h24);
      options.push(taken.indexOf(t) === -1 ? label : { value: label, label: label, disabled: true, description: 'Unavailable' });
    }
    initAutocomplete(root, { options: options });
    var input = root.querySelector('input');
    if (!input) return;
    input.addEventListener('blur', function () {
      var mins = parseTimeStr(input.value);
      if (mins === null) return;
      var tidy = fmtTime(mins, h24);
      if (tidy === input.value) return;
      input.value = tidy;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  /* ==========  CALENDAR (month view)  ========== */
  /* WebziconUI.calendar.init(el, { events: [{date: 'mm/dd/yyyy', label,
     tint}], month, year, firstDay, today, selected, onDayClick,
     onMonthChange }) — a display grid, unlike the date picker. Day activation
     fires "webzicon:calendar-select"; showing another month fires
     "webzicon:calendar-month" with that month's dates, so an app can load its
     events and hand them to setEvents. */

  var calendarCount = 0;

  /* a 1rem chevron, the same stroke as the property grid's, pointing back
     (dir < 0) or forward */
  function calendarChevron(dir) {
    var svg = svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true', 'class': 'calendar-chevron' });
    svg.appendChild(svgEl('path', {
      d: dir < 0 ? 'M15.75 19.5 8.25 12l7.5-7.5' : 'm8.25 4.5 7.5 7.5-7.5 7.5',
      stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    }));
    return svg;
  }

  /* an event's chip: its own tint (any .tint-<hue> name), else the older
     variant names, else whatever tint the calendar or the page sets */
  function calendarEventClass(ev) {
    if (ev.tint && /^[a-z]+$/.test(ev.tint)) return 'calendar-event tint-' + ev.tint;
    if (ev.variant && /^[a-z]+$/.test(ev.variant)) return 'calendar-event event-' + ev.variant;
    return 'calendar-event';
  }

  function calendarInit(host, opts) {
    if (host.hasAttribute('data-wz-ready')) return null;
    host.setAttribute('data-wz-ready', '');
    opts = opts || {};
    /* a plain div's aria-label is ignored by most screen readers; a group
       role lets a name such as "Shipping schedule" be spoken */
    if (!host.hasAttribute('role') && (host.hasAttribute('aria-label') || host.hasAttribute('aria-labelledby'))) {
      host.setAttribute('role', 'group');
    }

    var firstDay = Math.min(6, Math.max(0, opts.firstDay | 0));
    var today = (opts.today && parseDate(opts.today)) || new Date();
    var selected = (opts.selected && parseDate(opts.selected)) || null;
    var view = new Date(
      opts.year !== undefined ? opts.year : today.getFullYear(),
      opts.month !== undefined ? opts.month : today.getMonth(), 1);
    var inView = function (d) { return d && d.getFullYear() === view.getFullYear() && d.getMonth() === view.getMonth(); };
    var focusDate = new Date(inView(selected) ? selected : inView(today) ? today : view);
    var labelId = (host.id || 'wz-calendar-' + (++calendarCount)) + '-label';
    var eventsByDate = {};
    var fadeUntil = 0;

    function index(events) {
      eventsByDate = {};
      (events || []).forEach(function (ev) {
        (eventsByDate[ev.date] = eventsByDate[ev.date] || []).push(ev);
      });
    }

    /* The head is built once and kept, so a month button keeps focus when
       it is pressed and the polite month label is a live region that
       already exists when its text changes (one created with its text is
       not announced). Only the grid is drawn again. */
    while (host.firstChild) host.removeChild(host.firstChild);
    var head = el('div', 'calendar-head');
    var label = el('div', 'calendar-label');
    label.id = labelId;
    label.setAttribute('aria-live', 'polite');
    var nav = el('div', 'calendar-nav');
    var todayBtn = el('button', 'btn btn-secondary btn-sm', 'Today');
    todayBtn.type = 'button';
    todayBtn.addEventListener('click', function () {
      show(today.getFullYear(), today.getMonth(), today.getDate());
    });
    var prev = el('button', 'btn-icon btn-sm');
    prev.type = 'button';
    prev.setAttribute('aria-label', 'Previous month');
    prev.appendChild(calendarChevron(-1));
    prev.addEventListener('click', function () { show(view.getFullYear(), view.getMonth() - 1, focusDate.getDate()); });
    var next = el('button', 'btn-icon btn-sm');
    next.type = 'button';
    next.setAttribute('aria-label', 'Next month');
    next.appendChild(calendarChevron(1));
    next.addEventListener('click', function () { show(view.getFullYear(), view.getMonth() + 1, focusDate.getDate()); });
    nav.appendChild(todayBtn); nav.appendChild(prev); nav.appendChild(next);
    head.appendChild(label); head.appendChild(nav);
    host.appendChild(head);
    var table = null;

    function render() {
      label.textContent = MONTHS[view.getMonth()] + ' ' + view.getFullYear();
      var fresh = el('table', 'calendar-grid' + (Date.now() < fadeUntil ? ' is-changing' : ''));
      fresh.setAttribute('role', 'grid');
      fresh.setAttribute('aria-labelledby', labelId);
      var thead = el('thead');
      var hrow = el('tr');
      for (var k = 0; k < 7; k++) {
        var th = el('th', null, DAYS[(firstDay + k) % 7]);
        th.setAttribute('scope', 'col');
        hrow.appendChild(th);
      }
      thead.appendChild(hrow);
      fresh.appendChild(thead);

      var tbody = el('tbody');
      var first = new Date(view.getFullYear(), view.getMonth(), 1);
      var start = new Date(first);
      start.setDate(1 - (first.getDay() - firstDay + 7) % 7);

      for (var w = 0; w < 6; w++) {
        var tr = el('tr');
        for (var i = 0; i < 7; i++) {
          var d = new Date(start);
          d.setDate(start.getDate() + w * 7 + i);
          var key = fmtDate(d);
          var evs = eventsByDate[key] || [];
          var td = el('td');
          var btn = el('button', 'calendar-day');
          btn.type = 'button';
          btn.setAttribute('data-date', key);
          if (d.getMonth() !== view.getMonth()) btn.classList.add('is-outside');
          if (sameDay(d, today)) btn.classList.add('is-today');
          if (sameDay(d, selected)) {
            btn.classList.add('is-selected');
            td.setAttribute('aria-selected', 'true');
          }
          btn.tabIndex = sameDay(d, focusDate) ? 0 : -1;
          /* The day is named by its own content, so the name contains what
             the cell shows (WCAG 2.5.3, Label in Name): visually hidden text
             adds the month, year and event count around the visible number
             and chips, giving "September 5, 2026, 1 event: Site visit". */
          var num = el('span', 'calendar-day-num');
          num.appendChild(el('span', 'sr-only', MONTHS[d.getMonth()] + ' '));
          num.appendChild(document.createTextNode(String(d.getDate())));
          num.appendChild(el('span', 'sr-only', ', ' + d.getFullYear() +
            (evs.length ? ', ' + evs.length + ' event' + (evs.length === 1 ? '' : 's') + ': ' : '')));
          btn.appendChild(num);
          evs.slice(0, 3).forEach(function (ev, n) {
            if (n) btn.appendChild(el('span', 'sr-only', ', '));
            btn.appendChild(el('span', calendarEventClass(ev), ev.label));
          });
          if (evs.length > 3) {
            btn.appendChild(el('span', 'sr-only', ', '));
            /* "+2 more"; a narrow calendar shows only "+2", and the word
               stays in the spoken name */
            var more = el('span', 'calendar-more', '+' + (evs.length - 3));
            more.appendChild(el('span', 'calendar-more-word', ' more'));
            btn.appendChild(more);
            /* the events past the third are not drawn, but are still spoken */
            btn.appendChild(el('span', 'sr-only', ': ' +
              evs.slice(3).map(function (e2) { return e2.label; }).join(', ')));
          }
          td.appendChild(btn);
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      fresh.appendChild(tbody);
      if (table) host.replaceChild(fresh, table); else host.appendChild(fresh);
      table = fresh;
    }

    function focusCell() {
      var target = host.querySelector('[data-date="' + fmtDate(focusDate) + '"]');
      if (target) {
        host.querySelectorAll('.calendar-day').forEach(function (b) { b.tabIndex = -1; });
        target.tabIndex = 0;
        target.focus();
      }
    }

    /* show a month, keeping the day of the month where it can; a change of
       month fires webzicon:calendar-month after the grid is drawn */
    function show(year, month, day) {
      var shown = new Date(year, month, 1);
      var changed = shown.getFullYear() !== view.getFullYear() || shown.getMonth() !== view.getMonth();
      view = shown;
      var last = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
      focusDate = new Date(view.getFullYear(), view.getMonth(), Math.min(day || 1, last));
      if (changed) fadeUntil = Date.now() + 100;
      render();
      if (!changed) return;
      var y = view.getFullYear();
      var m = view.getMonth();
      var cells = host.querySelectorAll('.calendar-day');
      var detail = {
        year: y, month: m,
        first: fmtDate(new Date(y, m, 1)), last: fmtDate(new Date(y, m + 1, 0)),
        from: cells[0].getAttribute('data-date'), to: cells[cells.length - 1].getAttribute('data-date'),
      };
      host.dispatchEvent(new CustomEvent('webzicon:calendar-month', { bubbles: true, detail: detail }));
      if (opts.onMonthChange) opts.onMonthChange(detail);
    }

    host.addEventListener('click', function (e) {
      var day = e.target.closest('.calendar-day');
      if (!day) return;
      var key = day.getAttribute('data-date');
      focusDate = parseDate(key);
      selected = parseDate(key);
      /* mark the choice in place, so the pressed button keeps focus */
      host.querySelectorAll('.calendar-day.is-selected').forEach(function (b) {
        b.classList.remove('is-selected');
        b.parentNode.removeAttribute('aria-selected');
      });
      day.classList.add('is-selected');
      day.parentNode.setAttribute('aria-selected', 'true');
      host.querySelectorAll('.calendar-day').forEach(function (b) { b.tabIndex = b === day ? 0 : -1; });
      var detail = { date: key, events: eventsByDate[key] || [] };
      host.dispatchEvent(new CustomEvent('webzicon:calendar-select', { bubbles: true, detail: detail }));
      if (opts.onDayClick) opts.onDayClick(detail);
    });

    host.addEventListener('keydown', function (e) {
      var day = e.target.closest && e.target.closest('.calendar-day');
      if (!day) return;
      var moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
      var weekday = (focusDate.getDay() - firstDay + 7) % 7;
      if (e.key in moves) {
        e.preventDefault();
        focusDate.setDate(focusDate.getDate() + moves[e.key]);
        if (!inView(focusDate)) show(focusDate.getFullYear(), focusDate.getMonth(), focusDate.getDate());
        focusCell();
      } else if (e.key === 'PageUp' || e.key === 'PageDown') {
        e.preventDefault();
        show(view.getFullYear(), view.getMonth() + (e.key === 'PageUp' ? -1 : 1), focusDate.getDate());
        focusCell();
      } else if (e.key === 'Home' || e.key === 'End') {
        /* to the first or last day of the week as this calendar draws it */
        e.preventDefault();
        focusDate.setDate(focusDate.getDate() + (e.key === 'Home' ? -weekday : 6 - weekday));
        focusCell();
      }
    });

    index(opts.events);
    render();
    return {
      setEvents: function (events) {
        index(events);
        render();
      },
      goTo: function (year, month) {
        show(year, month, 1);
      },
    };
  }

  /* ==========  APP SHELL: RESIZABLE DRAWERS  ========== */
  /* data-resizable on .shell-left/.shell-right injects an APG window
     splitter: drag, ArrowLeft/ArrowRight (visual direction), Home/End
     (min/max), Enter (reset). data-min-width / data-max-width in px
     (defaults 160/560); data-resize-persist="key" remembers the width. */

  function initShellResize(drawer) {
    if (drawer.hasAttribute('data-wz-resizable')) return;
    drawer.setAttribute('data-wz-resizable', '');
    var shell = drawer.closest('.app-shell');
    if (!shell) return;
    var isLeft = drawer.classList.contains('shell-left');
    var cssVar = isLeft ? '--shell-left-width' : '--shell-right-width';
    var min = parseInt(drawer.getAttribute('data-min-width'), 10) || 160;
    var max = parseInt(drawer.getAttribute('data-max-width'), 10) || 560;
    var persistKey = drawer.getAttribute('data-resize-persist');
    var defaultWidth = drawer.getBoundingClientRect().width || 256;
    /* an inline width (common as the initial size) would override the
       resize variable — absorb it as the default and clear it */
    drawer.style.width = '';

    /* The splitter is a grid item of the SHELL, placed in the workspace's
       leading gutter beside the drawer — never over the drawer's edge, so
       it can't cover the drawer's scrollbar and doesn't scroll away with
       the drawer's content.
       A framework that owns the shell's children (Blazor, React) renders the
       splitter itself, <div class="shell-splitter shell-splitter-left">, and
       the script adopts it rather than inserting a node the framework does
       not know about; only when none is present is one created. */
    var sideClass = isLeft ? 'shell-splitter-left' : 'shell-splitter-right';
    var splitter = null;
    Array.prototype.forEach.call(shell.children, function (child) {
      if (!splitter && child.classList.contains(sideClass)) splitter = child;
    });
    if (!splitter) {
      splitter = el('div', 'shell-splitter ' + sideClass);
      shell.appendChild(splitter);
    }
    splitter.classList.add('shell-splitter');
    splitter.setAttribute('role', 'separator');
    splitter.setAttribute('aria-orientation', 'vertical');
    if (!splitter.hasAttribute('tabindex')) splitter.tabIndex = 0;
    if (!splitter.hasAttribute('aria-label') && !splitter.hasAttribute('aria-labelledby')) {
      splitter.setAttribute('aria-label', 'Resize ' + (isLeft ? 'left' : 'right') + ' drawer');
    }
    splitter.setAttribute('aria-controls', ensureId(drawer, 'wz-drawer'));
    splitter.setAttribute('aria-valuemin', String(min));
    splitter.setAttribute('aria-valuemax', String(max));

    function set(width, persist) {
      width = Math.max(min, Math.min(max, Math.round(width)));
      shell.style.setProperty(cssVar, width + 'px');
      splitter.setAttribute('aria-valuenow', String(width));
      if (persist !== false && persistKey) {
        try { localStorage.setItem('webzicon-ui-resize-' + persistKey, String(width)); } catch (e) { /* private mode */ }
      }
      return width;
    }

    var initial = defaultWidth;
    if (persistKey) {
      try {
        var saved = parseInt(localStorage.getItem('webzicon-ui-resize-' + persistKey), 10);
        if (saved) initial = saved;
      } catch (e) { /* private mode */ }
    }
    set(initial, false);

    var startX = 0;
    var startW = 0;
    splitter.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      splitter.classList.add('is-dragging');
      startX = e.clientX;
      startW = drawer.getBoundingClientRect().width;
      try { splitter.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointers */ }
    });
    splitter.addEventListener('pointermove', function (e) {
      if (!splitter.classList.contains('is-dragging')) return;
      var delta = e.clientX - startX;
      set(startW + (isLeft ? delta : -delta));
    });
    ['pointerup', 'pointercancel'].forEach(function (type) {
      splitter.addEventListener(type, function () {
        splitter.classList.remove('is-dragging');
      });
    });

    splitter.addEventListener('keydown', function (e) {
      var w = drawer.getBoundingClientRect().width;
      /* arrows move the splitter visually: right = left drawer grows,
         right drawer shrinks */
      if (e.key === 'ArrowRight') { e.preventDefault(); set(w + (isLeft ? 16 : -16)); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); set(w + (isLeft ? -16 : 16)); }
      else if (e.key === 'Home') { e.preventDefault(); set(min); }
      else if (e.key === 'End') { e.preventDefault(); set(max); }
      else if (e.key === 'Enter') { e.preventDefault(); set(defaultWidth); }
    });

    splitter.addEventListener('dblclick', function () { set(defaultWidth); });
  }

  /* ==========  PROPERTY GRID (object inspector)  ========== */
  /* WebziconUI.propertyGrid.init(el, {
       objects: [{id, label}], onObjectChange(id),
       tabs: [{id, label, properties: [...]}] or properties: [...],
       properties: [{key, label, type, value, default, options, group,
                     description, readOnly, render, min, max, step, unit}],
                     // type: text|number|select|boolean|color|date|time|
                     // set|custom
       showObjectSelector, showSearch, showTabs, showDescription, readOnly,
       dividerPersistKey })
     Fires "webzicon:property-change" {object, key, value, reset}; API: get,
     set, values, load, filter, setObject, reset. Every value is in the Tab
     order, as in a form (a one-stop grid would need an edit mode, since the
     real controls sit in the cells); Up/Down also move between rows from a
     text field, a checkbox or a color, and Ctrl+Up/Down from any editor.
     A property with a default marks itself changed while its value differs
     and offers a Reset button; one without marks itself once edited. A
     number keeps to min, max and step, and a blank or out-of-range entry is
     refused with a message rather than saved. Selects are themed
     (a .form-select, which themes its own list), and the divider follows the page's direction. */

  function propertyGridInit(host, opts) {
    if (host.hasAttribute('data-wz-ready')) return null;
    host.setAttribute('data-wz-ready', '');
    opts = opts || {};
    host.classList.add('property-grid');

    var tabs = opts.tabs || [{ id: 'main', label: 'Properties', properties: opts.properties || [] }];
    var currentTab = tabs[0].id;
    var currentObject = opts.objects && opts.objects.length ? opts.objects[0].id : null;
    var query = '';
    var state = {}; /* key -> current value for the active tab set */
    var propByKey = {};

    /* ----- chrome ----- */
    var toolbar = el('div', 'pg-toolbar');
    var objectSelect = null;
    if (opts.objects && opts.objects.length && opts.showObjectSelector !== false) {
      objectSelect = el('select', 'form-select');
      objectSelect.setAttribute('aria-label', 'Object');
      opts.objects.forEach(function (o) {
        var opt = el('option', null, o.label);
        opt.value = o.id;
        objectSelect.appendChild(opt);
      });
      objectSelect.addEventListener('change', function () {
        currentObject = objectSelect.value;
        if (opts.onObjectChange) opts.onObjectChange(currentObject);
        host.dispatchEvent(new CustomEvent('webzicon:object-change', {
          bubbles: true, detail: { object: currentObject },
        }));
      });
      toolbar.appendChild(objectSelect);
    }
    var searchInput = null;
    if (opts.showSearch !== false) {
      var searchWrap = el('div', 'pg-search');
      searchInput = el('input', 'form-input');
      searchInput.type = 'text';
      searchInput.placeholder = 'Search properties…';
      searchInput.setAttribute('aria-label', 'Search properties');
      var searchClear = el('button', 'pg-search-clear hidden');
      searchClear.type = 'button';
      searchClear.setAttribute('aria-label', 'Clear search');

      function syncSearch() {
        query = searchInput.value.trim().toLowerCase();
        searchClear.classList.toggle('hidden', searchInput.value === '');
        applyFilter();
      }
      searchInput.addEventListener('input', syncSearch);
      searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && searchInput.value !== '') {
          e.preventDefault();
          e.stopPropagation();
          searchInput.value = '';
          syncSearch();
        }
      });
      searchClear.addEventListener('click', function () {
        searchInput.value = '';
        syncSearch();
        searchInput.focus();
      });
      searchWrap.appendChild(searchInput);
      searchWrap.appendChild(searchClear);
      toolbar.appendChild(searchWrap);
    }
    if (toolbar.childNodes.length) host.appendChild(toolbar);

    var tabNav = null;
    var tabWrap = null;
    var rows = null;
    /* built again by load(), since another object has its own tabs */
    function buildTabs() {
      if (tabWrap) tabWrap.remove();
      tabWrap = null;
      tabNav = null;
      if (tabs.length < 2 || opts.showTabs === false) return;
      tabWrap = el('div', 'pg-tabs');
      tabNav = el('div', 'pill-nav');
      tabs.forEach(function (t, i) {
        var b = el('button', 'pill-btn' + (i === 0 ? ' active' : ''), t.label);
        b.type = 'button';
        b.setAttribute('data-pg-tab', t.id);
        tabNav.appendChild(b);
      });
      tabWrap.appendChild(tabNav);
      if (rows) host.insertBefore(tabWrap, rows);
      else host.appendChild(tabWrap);
      initTablist(tabNav);
      tabNav.addEventListener('click', function (e) {
        var b = e.target.closest('[data-pg-tab]');
        if (b && b.getAttribute('data-pg-tab') !== currentTab) {
          currentTab = b.getAttribute('data-pg-tab');
          renderRows();
        }
      });
    }
    buildTabs();

    rows = el('div', 'pg-rows');
    var grid = el('div');
    /* a table, not an ARIA grid: a grid promises one tab stop and arrow
       keys between cells, and here every editor is in the Tab order */
    grid.setAttribute('role', 'table');
    grid.setAttribute('aria-label', opts.label || 'Properties');
    rows.appendChild(grid);
    host.appendChild(rows);

    var description = null;
    if (opts.showDescription !== false) {
      description = el('div', 'pg-description');
      host.appendChild(description);
    }
    /* before a row is chosen the bar says what it is for, rather than
       sitting empty */
    function describeNothing() {
      if (!description) return;
      while (description.firstChild) description.removeChild(description.firstChild);
      description.appendChild(el('span', 'pg-description-empty', opts.descriptionHint || 'Select a property to see what it does.'));
    }
    describeNothing();

    /* ----- editors ----- */

    var edited = {}; /* key -> true once edited, for properties without a default */

    function sameValue(a, b) {
      if (Array.isArray(a) || Array.isArray(b)) {
        return Array.isArray(a) && Array.isArray(b) && a.length === b.length &&
          a.every(function (v) { return b.indexOf(v) !== -1; });
      }
      return a === b;
    }
    function hasDefault(prop) { return Object.prototype.hasOwnProperty.call(prop, 'default'); }
    function isModified(prop) {
      return hasDefault(prop) ? !sameValue(state[prop.key], prop['default']) : !!edited[prop.key];
    }
    function markModified(row, prop) {
      var on = isModified(prop);
      row.classList.toggle('is-changed', on);
      row.querySelector('.pg-name').classList.toggle('pg-modified', on);
    }

    function commit(prop, value, row, reset) {
      state[prop.key] = value;
      /* kept on the property, so switching tabs and back keeps the edit */
      prop.value = value;
      edited[prop.key] = !reset;
      if (row) markModified(row, prop);
      host.dispatchEvent(new CustomEvent('webzicon:property-change', {
        bubbles: true, detail: { object: currentObject, key: prop.key, value: value, reset: !!reset },
      }));
    }

    /* Reset: back to the default, with focus kept on the row's editor */
    function resetProp(prop) {
      if (!hasDefault(prop)) return;
      var value = Array.isArray(prop['default']) ? prop['default'].slice() : prop['default'];
      var key = prop.key;
      commit(prop, value, null, true);
      renderRows();
      var row = grid.querySelector('.pg-row[data-pg-key="' + cssEsc(key) + '"]');
      if (row) {
        selectRow(row);
        var c = primaryControl(row);
        if (c) c.focus();
      }
      announceCopy(prop.label + ' reset');
    }

    /* a number outside its range, or blank, is refused with a message */
    function numberProblem(prop, input) {
      var name = prop.label || prop.key;
      var unit = prop.unit ? ' ' + prop.unit : '';
      if (input.value.trim() === '' || isNaN(input.valueAsNumber)) return name + ' needs a number.';
      var v = input.valueAsNumber;
      var lo = typeof prop.min === 'number' ? prop.min : null;
      var hi = typeof prop.max === 'number' ? prop.max : null;
      if ((lo !== null && v < lo) || (hi !== null && v > hi)) {
        if (lo !== null && hi !== null) return name + ' must be from ' + lo + unit + ' to ' + hi + unit + '.';
        if (lo !== null) return name + ' must be ' + lo + unit + ' or more.';
        return name + ' must be ' + hi + unit + ' or less.';
      }
      if (typeof prop.step === 'number' && input.validity && input.validity.stepMismatch) {
        return name + ' goes in steps of ' + prop.step + unit + '.';
      }
      return '';
    }
    function showProblem(row, input, message) {
      row.classList.toggle('is-error', !!message);
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
      if (description) {
        while (description.firstChild) description.removeChild(description.firstChild);
        if (message) description.appendChild(el('strong', 'pg-description-error', message));
        else {
          var prop = propByKey[row.getAttribute('data-pg-key')] || {};
          description.appendChild(el('strong', null, prop.label || ''));
          description.appendChild(document.createTextNode(prop.description || ''));
        }
      }
      if (message) announceCopy(message);
    }

    function buildEditor(prop, row, labelId) {
      var ro = opts.readOnly || prop.readOnly;
      var value = state[prop.key];

      function label(ctrl) {
        ctrl.setAttribute('aria-labelledby', labelId);
        if (ro) ctrl.disabled = true;
        return ctrl;
      }

      if (prop.type === 'custom' && prop.render) {
        return prop.render(prop, function (v) { commit(prop, v, row); }) || el('span');
      }
      if (prop.type === 'boolean') {
        var cb = label(el('input', 'form-checkbox'));
        cb.type = 'checkbox';
        cb.checked = !!value;
        cb.addEventListener('change', function () { commit(prop, cb.checked, row); });
        return cb;
      }
      if (prop.type === 'select') {
        var sel = label(el('select', 'form-select'));
        (prop.options || []).forEach(function (o) {
          var opt = el('option', null, String(o));
          opt.value = String(o);
          sel.appendChild(opt);
        });
        sel.value = String(value != null ? value : '');
        sel.addEventListener('change', function () { commit(prop, sel.value, row); });
        return sel;
      }
      if (prop.type === 'color') {
        var wrap = el('span', 'pg-color');
        var color = label(el('input', 'form-color'));
        color.type = 'color';
        color.value = value || '#000000';
        var hex = el('span', 'pg-color-hex', color.value);
        hex.setAttribute('aria-hidden', 'true');
        color.addEventListener('input', function () {
          hex.textContent = color.value;
          commit(prop, color.value, row);
        });
        wrap.appendChild(color);
        wrap.appendChild(hex);
        return wrap;
      }
      if (prop.type === 'set') {
        var ms = el('div', 'multi-select');
        ms.setAttribute('data-multi-select', '');
        var trigger = el('button', 'dropdown-trigger multi-select-trigger');
        trigger.type = 'button';
        /* named by the row's label and then its own text, so the name
           contains the value it shows (WCAG 2.5.3, Label in Name) */
        trigger.id = labelId + '-value';
        trigger.setAttribute('aria-labelledby', labelId + ' ' + trigger.id);
        trigger.appendChild(el('span', 'placeholder', '[]'));
        ms.appendChild(trigger);
        var menu = el('div', 'dropdown-menu hidden');
        var box = el('div', 'multi-select-options');
        (prop.options || []).forEach(function (o) {
          var lab = el('label', 'form-checkbox-label');
          var c = el('input', 'form-checkbox');
          c.type = 'checkbox';
          c.value = String(o);
          c.checked = (value || []).indexOf(o) !== -1;
          if (ro) c.disabled = true;
          lab.appendChild(c);
          lab.appendChild(document.createTextNode(' ' + o));
          box.appendChild(lab);
        });
        menu.appendChild(box);
        ms.appendChild(menu);
        if (ro) trigger.disabled = true;
        initMultiSelect(ms);
        ms.addEventListener('webzicon:multiselect-change', function (e) {
          e.stopPropagation();
          commit(prop, e.detail.values, row);
        });
        return ms;
      }
      if (prop.type === 'date') {
        var dp = el('div', 'date-picker');
        dp.setAttribute('data-date-picker', '');
        var di = label(el('input', 'form-input'));
        di.type = 'text';
        di.value = value || '';
        di.placeholder = 'mm/dd/yyyy';
        dp.appendChild(di);
        var tog = el('button', 'btn-icon btn-sm date-picker-toggle', '📅');
        tog.type = 'button';
        tog.setAttribute('aria-label', 'Choose date');
        tog.tabIndex = -1;
        dp.appendChild(tog);
        initDatePicker(dp);
        di.addEventListener('change', function () { commit(prop, di.value, row); });
        dp.addEventListener('webzicon:date-change', function (e) {
          e.stopPropagation();
          commit(prop, e.detail.value, row);
        });
        return dp;
      }
      if (prop.type === 'time') {
        var tp = el('div', 'time-picker autocomplete');
        tp.setAttribute('data-time-picker', '');
        var ti = label(el('input', 'form-input'));
        ti.type = 'text';
        ti.value = value || '';
        tp.appendChild(ti);
        initTimePicker(tp);
        ti.addEventListener('change', function () { commit(prop, ti.value, row); });
        tp.addEventListener('webzicon:autocomplete-change', function (e) {
          e.stopPropagation();
          commit(prop, e.detail.value, row);
        });
        return tp;
      }
      /* text / number */
      var input = label(el('input', 'form-input'));
      input.type = prop.type === 'number' ? 'number' : 'text';
      input.value = value != null ? value : '';
      if (prop.type !== 'number') {
        input.addEventListener('change', function () { commit(prop, input.value, row); });
        return input;
      }
      ['min', 'max', 'step'].forEach(function (k) {
        if (typeof prop[k] === 'number') input[k] = String(prop[k]);
      });
      input.inputMode = 'decimal';
      input.addEventListener('change', function () {
        var problem = numberProblem(prop, input);
        showProblem(row, input, problem);
        if (!problem) commit(prop, input.valueAsNumber, row);
      });
      if (!prop.unit) return input;
      /* the unit sits after the number and is part of its description */
      var holder = el('span', 'pg-number');
      var unit = el('span', 'pg-unit', prop.unit);
      unit.id = labelId + '-unit';
      input.setAttribute('aria-describedby', unit.id);
      holder.appendChild(input);
      holder.appendChild(unit);
      return holder;
    }

    /* ----- rows ----- */

    function activeProps() {
      var tab = tabs.filter(function (t) { return t.id === currentTab; })[0] || tabs[0];
      return tab.properties || [];
    }

    function renderRows() {
      while (grid.firstChild) grid.removeChild(grid.firstChild);
      state = {};
      propByKey = {};
      describeNothing();
      var props = activeProps();
      var lastGroup = null;
      var rowgroup = null;

      function newRowgroup() {
        rowgroup = el('div');
        rowgroup.setAttribute('role', 'rowgroup');
        grid.appendChild(rowgroup);
        return rowgroup;
      }

      if (!props.length) {
        var emptyRow = el('div', null);
        emptyRow.setAttribute('role', 'row');
        var emptyCell = el('div', 'pg-empty', 'No properties');
        emptyCell.setAttribute('role', 'cell');
        emptyRow.appendChild(emptyCell);
        newRowgroup().appendChild(emptyRow);
        return;
      }

      props.forEach(function (prop) {
        state[prop.key] = prop.value;
        propByKey[prop.key] = prop;
        if (prop.group && prop.group !== lastGroup) {
          lastGroup = prop.group;
          newRowgroup();
          var headerRow = el('div');
          headerRow.setAttribute('role', 'row');
          var headerCell = el('div');
          headerCell.setAttribute('role', 'cell');
          headerCell.setAttribute('aria-colspan', '2');
          var gh = el('button', 'pg-group');
          gh.type = 'button';
          gh.setAttribute('aria-expanded', 'true');
          gh.setAttribute('data-pg-group', prop.group);
          var chev = svgEl('svg', { viewBox: '0 0 24 24', fill: 'none' });
          chev.setAttribute('class', 'chevron');
          chev.setAttribute('aria-hidden', 'true');
          var cp = svgEl('path', { d: 'm19.5 8.25-7.5 7.5-7.5-7.5', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
          cp.style.stroke = 'currentColor';
          chev.appendChild(cp);
          gh.appendChild(chev);
          gh.appendChild(document.createTextNode(prop.group));
          gh.addEventListener('click', function () {
            var open = gh.getAttribute('aria-expanded') === 'true';
            gh.setAttribute('aria-expanded', open ? 'false' : 'true');
            var members = grid.querySelectorAll('[data-pg-in-group="' + cssEsc(gh.getAttribute('data-pg-group')) + '"]');
            /* rows fade and rise in as a group opens, and fade out as it
               closes; reduced motion makes both instant */
            members.forEach(function (r) {
              if (open) {
                if (r.classList.contains('hidden')) return;
                r.classList.add('pg-leaving');
                afterTransition(r).then(function () {
                  r.classList.remove('pg-leaving');
                  if (gh.getAttribute('aria-expanded') === 'false') r.classList.add('hidden');
                });
              } else {
                r.classList.remove('pg-leaving');
                r.classList.remove('hidden');
                r.classList.remove('pg-entering');
                void r.offsetWidth;
                r.classList.add('pg-entering');
              }
            });
            if (!open) applyFilter();
          });
          headerCell.appendChild(gh);
          headerRow.appendChild(headerCell);
          rowgroup.appendChild(headerRow);
        } else if (!prop.group && lastGroup !== null) {
          lastGroup = null;
          rowgroup = null;
        }
        if (!rowgroup) newRowgroup();
        var row = el('div', 'pg-row');
        row.setAttribute('role', 'row');
        row.setAttribute('data-pg-key', prop.key);
        if (prop.group) row.setAttribute('data-pg-in-group', prop.group);
        var name = el('span', 'pg-name', prop.label);
        name.setAttribute('role', 'rowheader');
        var labelId = ensureId(name, 'wz-pg');
        var cell = el('div', 'pg-value');
        cell.setAttribute('role', 'cell');
        cell.appendChild(buildEditor(prop, row, labelId));
        if (hasDefault(prop) && !(opts.readOnly || prop.readOnly)) {
          var reset = el('button', 'pg-reset');
          reset.type = 'button';
          reset.setAttribute('aria-label', 'Reset ' + prop.label);
          reset.setAttribute('data-tooltip-title', 'Reset');
          reset.setAttribute('data-tooltip', 'Back to ' + (Array.isArray(prop['default']) ? prop['default'].join(', ') || 'none' : String(prop['default'])));
          reset.addEventListener('click', function () { resetProp(prop); });
          cell.appendChild(reset);
        }
        row.appendChild(name);
        row.appendChild(cell);
        rowgroup.appendChild(row);
        markModified(row, prop);
      });
      applyFilter();
    }

    function applyFilter() {
      grid.querySelectorAll('.pg-row').forEach(function (row) {
        var prop = propByKey[row.getAttribute('data-pg-key')] || {};
        var hit = query === '' || (prop.label || '').toLowerCase().indexOf(query) !== -1 ||
          (prop.key || '').toLowerCase().indexOf(query) !== -1;
        var collapsed = false;
        if (prop.group) {
          var gh = grid.querySelector('[data-pg-group="' + cssEsc(prop.group) + '"]');
          collapsed = gh && gh.getAttribute('aria-expanded') === 'false' && query === '';
        }
        row.classList.toggle('hidden', !hit || collapsed);
      });
      grid.querySelectorAll('.pg-group').forEach(function (gh) {
        var any = grid.querySelector('[data-pg-in-group="' + cssEsc(gh.getAttribute('data-pg-group')) + '"]:not(.hidden)');
        gh.classList.toggle('hidden', query !== '' && !any);
      });
    }

    /* ----- keyboard: Tab through the values; Up/Down between rows ----- */

    function primaryControl(row) {
      return row.querySelector(FOCUSABLE);
    }

    function visibleRows() {
      return Array.prototype.filter.call(grid.querySelectorAll('.pg-row'), function (r) {
        return !r.classList.contains('hidden');
      });
    }

    /* selection: persistent highlight, set by focusing a row's editor or
       clicking the name column */
    function selectRow(row) {
      grid.querySelectorAll('.pg-row.is-selected').forEach(function (r) {
        r.classList.remove('is-selected');
      });
      row.classList.add('is-selected');
      if (description) {
        var prop = propByKey[row.getAttribute('data-pg-key')] || {};
        while (description.firstChild) description.removeChild(description.firstChild);
        var bad = row.classList.contains('is-error') && row.querySelector('input[aria-invalid]');
        if (bad) description.appendChild(el('strong', 'pg-description-error', numberProblem(prop, bad)));
        else {
          description.appendChild(el('strong', null, prop.label || ''));
          description.appendChild(document.createTextNode(prop.description || ''));
        }
      }
    }

    grid.addEventListener('focusin', function (e) {
      var row = e.target.closest('.pg-row');
      if (row) selectRow(row);
    });

    grid.addEventListener('click', function (e) {
      var name = e.target.closest('.pg-name');
      if (!name) return;
      var row = name.closest('.pg-row');
      selectRow(row);
      var c = primaryControl(row);
      if (c) c.focus();
    });

    function moveRow(row, down) {
      var list = visibleRows();
      var idx = list.indexOf(row);
      var next = down ? list[idx + 1] : list[idx - 1];
      var c = next && primaryControl(next);
      if (c) c.focus();
    }
    /* Ctrl+Up/Down is caught on the way down, before a time list, a date
       field or a select can take the arrow for itself */
    grid.addEventListener('keydown', function (e) {
      if (!e.ctrlKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      var row = e.target.closest('.pg-row');
      if (!row) return;
      e.preventDefault();
      e.stopPropagation();
      moveRow(row, e.key === 'ArrowDown');
    }, true);
    grid.addEventListener('keydown', function (e) {
      if (e.ctrlKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      if (e.defaultPrevented) return; /* a combobox/date grid consumed it */
      var row = e.target.closest('.pg-row');
      if (!row) return;
      /* a number keeps its arrows for stepping its value */
      if (!e.target.matches('input[type="text"], input[type="checkbox"], input[type="color"]')) return;
      e.preventDefault();
      moveRow(row, e.key === 'ArrowDown');
    });

    /* ----- divider (window splitter on --pg-label-width) ----- */

    var divider = el('div', 'pg-divider');
    divider.setAttribute('role', 'separator');
    divider.setAttribute('aria-orientation', 'vertical');
    divider.tabIndex = 0;
    divider.setAttribute('aria-label', 'Resize name column');
    var dMin = 96;
    var dValueReserve = 128; /* the value column always keeps this much —
      sized for the widest native editor minimum across platforms (Linux
      Chromium date/time inputs refuse to shrink below ~100px, which
      overflowed the old 96px reserve on CI) */
    divider.setAttribute('aria-valuemin', String(dMin));

    function dMax() {
      /* live limit: the divider can never push the value column out */
      return Math.max(dMin, (rows.clientWidth || 480) - dValueReserve);
    }

    function dSet(w, persist) {
      var limit = dMax();
      divider.setAttribute('aria-valuemax', String(limit));
      w = Math.max(dMin, Math.min(limit, Math.round(w)));
      host.style.setProperty('--pg-label-width', w + 'px');
      divider.setAttribute('aria-valuenow', String(w));
      if (persist !== false && opts.dividerPersistKey) {
        try { localStorage.setItem('webzicon-ui-resize-' + opts.dividerPersistKey, String(w)); } catch (err) { /* private */ }
      }
    }
    /* the name column starts at 11rem, or less than half the grid on a
       narrow one, so values keep room on a phone. Until someone moves the
       divider it follows the grid's width, since the grid may still be
       settling into its layout when it is built. */
    function dDefault() { return Math.round(Math.min(176, (rows.clientWidth || 400) * 0.45)); }
    var dMoved = false;
    var dInitial = dDefault();
    if (opts.dividerPersistKey) {
      try {
        var dSaved = parseInt(localStorage.getItem('webzicon-ui-resize-' + opts.dividerPersistKey), 10);
        if (dSaved) { dInitial = dSaved; dMoved = true; }
      } catch (err) { /* private */ }
    }
    dSet(dInitial, false);

    var dStartX = 0;
    var dStartW = 0;
    divider.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      divider.classList.add('is-dragging');
      dStartX = e.clientX;
      dStartW = parseInt(divider.getAttribute('aria-valuenow'), 10);
      dMoved = true;
      try { divider.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ }
    });
    /* in a right-to-left page the name column is on the right, so moving
       the pointer left widens it */
    function dDir() { return getComputedStyle(host).direction === 'rtl' ? -1 : 1; }
    divider.addEventListener('pointermove', function (e) {
      if (divider.classList.contains('is-dragging')) dSet(dStartW + dDir() * (e.clientX - dStartX));
    });
    ['pointerup', 'pointercancel'].forEach(function (type) {
      divider.addEventListener(type, function () { divider.classList.remove('is-dragging'); });
    });
    divider.addEventListener('keydown', function (e) {
      var w = parseInt(divider.getAttribute('aria-valuenow'), 10);
      if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].indexOf(e.key) !== -1) dMoved = true;
      if (e.key === 'Enter') dMoved = false;
      if (e.key === 'ArrowRight') { e.preventDefault(); dSet(w + 16 * dDir()); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); dSet(w - 16 * dDir()); }
      else if (e.key === 'Home') { e.preventDefault(); dSet(dMin); }
      else if (e.key === 'End') { e.preventDefault(); dSet(dMax()); }
      else if (e.key === 'Enter') { e.preventDefault(); dSet(dDefault()); }
    });
    rows.appendChild(divider);

    /* re-clamp when the grid itself is resized (corner grip, layout);
       keep the observer referenced so it can't be garbage-collected */
    if (window.ResizeObserver) {
      var dObserver = new ResizeObserver(function () {
        var w = parseInt(divider.getAttribute('aria-valuenow'), 10);
        if (!dMoved) dSet(dDefault(), false);
        else if (w) dSet(w, false);
      });
      dObserver.observe(rows);
      host.wzPgResizeObserver = dObserver;
    }

    renderRows();

    return {
      get: function (key) { return state[key]; },
      set: function (key, value) {
        var prop = propByKey[key];
        if (!prop) return;
        prop.value = value;
        renderRows();
      },
      values: function () {
        var out = {};
        for (var k in state) out[k] = state[k];
        return out;
      },
      load: function (data) {
        tabs = data.tabs || [{ id: 'main', label: 'Properties', properties: data.properties || [] }];
        currentTab = tabs[0].id;
        buildTabs();
        renderRows();
      },
      filter: function (q) {
        query = (q || '').toLowerCase();
        if (searchInput) searchInput.value = q || '';
        applyFilter();
      },
      setObject: function (id) {
        currentObject = id;
        if (objectSelect) objectSelect.value = id;
      },
      reset: function (key) {
        activeProps().forEach(function (prop) {
          if ((key === undefined || prop.key === key) && hasDefault(prop) && isModified(prop)) {
            commit(prop, Array.isArray(prop['default']) ? prop['default'].slice() : prop['default'], null, true);
          }
        });
        renderRows();
      },
      element: host,
    };
  }

  /* ==========  CODE BLOCK SYNTAX HIGHLIGHTING  ========== */
  /* Dependency-free, display-only highlighting for documentation samples.
     A language is an ordered list of [className, regexSource] rules; the
     engine joins them into one alternation and walks the leftmost matches,
     so earlier-starting tokens (e.g. a string) swallow anything inside
     them (e.g. "//" in a URL). Rule sources must use only non-capturing
     groups "(?:...)" — each rule owns exactly one capture slot.
     Output is built from text nodes and spans (never markup strings), so
     untrusted sample text can never inject markup. */

  var codeLanguages = {};

  function codeRegisterLanguage(names, rules, flags) {
    var classes = [];
    var sources = [];
    rules.forEach(function (r) {
      classes.push(r[0]);
      sources.push('(' + r[1] + ')');
    });
    var def = {
      pattern: new RegExp(sources.join('|'), flags || 'gm'),
      classes: classes,
    };
    (Array.isArray(names) ? names : [names]).forEach(function (n) {
      codeLanguages[String(n).toLowerCase()] = def;
    });
  }

  /* Shared rule fragments */
  var reBlockComment = '\\/\\*[\\s\\S]*?\\*\\/';
  var reLineComment = '\\/\\/[^\\n]*';
  var reHashComment = '#[^\\n]*';
  var reDquote = '"(?:[^"\\\\\\n]|\\\\.)*"';
  var reSquote = "'(?:[^'\\\\\\n]|\\\\.)*'";
  var reBacktick = '`(?:[^`\\\\]|\\\\.)*`';
  var reNumber = '\\b0x[0-9a-fA-F]+\\b|\\b\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?\\b';
  /* Punctuation/operators. Registered last in every language so strings,
     comments, and tags always win at the same position; excludes # and @
     (comments, at-rules, decorators own those). */
  var reSymbol = '[{}()\\[\\];,.:=<>+\\-*/!&|?%^~]+';
  var reJsKeywords = '\\b(?:const|let|var|function|return|if|else|for|while|do|switch|case|default|break|continue|new|class|extends|super|this|typeof|instanceof|in|of|try|catch|finally|throw|await|async|yield|import|export|from|delete|void|get|set|static|interface|type|enum|implements|declare|readonly|as|true|false|null|undefined)\\b';

  codeRegisterLanguage(['html', 'xml', 'markup'], [
    ['hl-comment', '<!--[\\s\\S]*?-->'],
    ['hl-comment', reBlockComment],
    ['hl-comment', reLineComment],
    ['hl-string', reDquote],
    ['hl-string', reSquote],
    ['hl-string', reBacktick],
    ['hl-tag', '<\\/?[a-zA-Z][\\w-]*|\\/?>'],
    ['hl-attr', '[a-zA-Z_][\\w-]*(?==)'],
    ['hl-keyword', reJsKeywords],
    ['hl-number', reNumber],
    ['hl-symbol', reSymbol],
  ]);

  codeRegisterLanguage(['js', 'javascript', 'ts', 'typescript'], [
    ['hl-comment', reBlockComment],
    ['hl-comment', reLineComment],
    ['hl-string', reDquote],
    ['hl-string', reSquote],
    ['hl-string', reBacktick],
    ['hl-keyword', reJsKeywords],
    ['hl-number', reNumber],
    ['hl-symbol', reSymbol],
  ]);

  codeRegisterLanguage(['css'], [
    ['hl-comment', reBlockComment],
    ['hl-string', reDquote],
    ['hl-string', reSquote],
    ['hl-keyword', '@[\\w-]+|!important'],
    ['hl-variable', '--[\\w-]+'],
    ['hl-attr', '(?:^|(?<=[;{]))\\s*[a-zA-Z-]+(?=\\s*:)'],
    ['hl-tag', '[.#][a-zA-Z][\\w-]*'],
    ['hl-number', '#[0-9a-fA-F]{3,8}\\b|\\b\\d+(?:\\.\\d+)?[a-z%]*'],
    ['hl-symbol', reSymbol],
  ]);

  codeRegisterLanguage(['json'], [
    ['hl-attr', '"(?:[^"\\\\]|\\\\.)*"(?=\\s*:)'],
    ['hl-string', '"(?:[^"\\\\]|\\\\.)*"'],
    ['hl-keyword', '\\b(?:true|false|null)\\b'],
    ['hl-number', '-?\\b\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?\\b'],
    ['hl-symbol', reSymbol],
  ]);

  codeRegisterLanguage(['csharp', 'cs', 'c#'], [
    ['hl-comment', reBlockComment],
    ['hl-comment', reLineComment],
    ['hl-string', '@"(?:[^"]|"")*"'],
    ['hl-string', '\\$?' + reDquote],
    ['hl-string', reSquote],
    ['hl-keyword', '\\b(?:abstract|as|base|bool|break|byte|case|catch|char|checked|class|const|continue|decimal|default|delegate|do|double|else|enum|event|explicit|extern|false|finally|fixed|float|for|foreach|get|goto|if|implicit|in|init|int|interface|internal|is|lock|long|namespace|new|null|object|operator|out|override|params|partial|private|protected|public|readonly|record|ref|required|return|sbyte|sealed|set|short|sizeof|static|string|struct|switch|this|throw|true|try|typeof|uint|ulong|unchecked|unsafe|ushort|using|value|var|virtual|void|volatile|when|where|while|yield|async|await)\\b'],
    ['hl-number', '\\b0x[0-9a-fA-F]+\\b|\\b\\d+(?:\\.\\d+)?[fFdDmMuUlL]{0,2}\\b'],
    ['hl-symbol', reSymbol],
  ]);

  codeRegisterLanguage(['python', 'py'], [
    ['hl-string', '[rbfuRBFU]{0,2}"""[\\s\\S]*?"""'],
    ['hl-string', "[rbfuRBFU]{0,2}'''[\\s\\S]*?'''"],
    ['hl-comment', reHashComment],
    ['hl-string', '[rbfuRBFU]{0,2}' + reDquote],
    ['hl-string', '[rbfuRBFU]{0,2}' + reSquote],
    ['hl-attr', '@[\\w.]+'],
    ['hl-keyword', '\\b(?:def|class|return|if|elif|else|for|while|in|not|and|or|is|None|True|False|import|from|as|with|try|except|finally|raise|lambda|pass|break|continue|global|nonlocal|yield|async|await|del|assert|match|case|self)\\b'],
    ['hl-number', reNumber],
    ['hl-symbol', reSymbol],
  ]);

  codeRegisterLanguage(['powershell', 'ps', 'ps1', 'pwsh'], [
    ['hl-comment', '<#[\\s\\S]*?#>'],
    ['hl-comment', reHashComment],
    ['hl-string', '"(?:[^"`]|`[\\s\\S])*"'],
    ['hl-string', "'(?:[^']|'')*'"],
    ['hl-variable', '\\$(?:[\\w:]+|\\{[^}]+\\})'],
    ['hl-tag', '\\b[A-Z][a-z]+(?:[A-Z][a-z]+)*-[A-Z][\\w]+\\b'],
    ['hl-attr', '(?:^|(?<=[\\s(]))-{1,2}[A-Za-z][\\w-]*'],
    ['hl-keyword', '\\b(?:function|param|begin|process|end|filter|if|elseif|else|switch|foreach|for|while|do|until|break|continue|return|try|catch|finally|throw|trap|in|using|class|enum|static|hidden)\\b'],
    ['hl-number', reNumber],
    ['hl-symbol', reSymbol],
  ]);

  codeRegisterLanguage(['bash', 'sh', 'shell', 'zsh'], [
    ['hl-comment', reHashComment],
    ['hl-string', reDquote],
    ['hl-string', "'[^']*'"],
    ['hl-variable', '\\$(?:\\w+|\\{[^}]*\\})'],
    ['hl-keyword', '\\b(?:if|then|else|elif|fi|for|in|do|done|while|until|case|esac|function|return|local|export|source|set|shift|exit|echo|cd)\\b'],
    ['hl-number', reNumber],
    ['hl-symbol', reSymbol],
  ]);

  /* the file types a repository browser meets most often */
  codeRegisterLanguage(['yaml', 'yml'], [
    ['hl-comment', '(?:^|(?<=\\s))#[^\\n]*'],
    ['hl-keyword', '^(?:---|\\.\\.\\.)\\s*$'],
    ['hl-string', reDquote],
    ['hl-string', reSquote],
    /* a key: at the start of a line, after any indent and a list dash */
    ['hl-attr', '(?<=^[ \\t]*(?:- )?)[\\w.\\-/]+(?=[ \\t]*:(?:\\s|$))'],
    ['hl-variable', '[&*][\\w-]+'],
    ['hl-tag', '!!?[\\w-]+'],
    ['hl-keyword', '\\b(?:true|false|yes|no|on|off|null)\\b|~'],
    ['hl-number', '(?<=:\\s*|-\\s+)-?\\d+(?:\\.\\d+)?\\b'],
    ['hl-symbol', '[\\[\\]{},|>]'],
  ], 'gim');

  codeRegisterLanguage(['markdown', 'md'], [
    ['hl-comment', '<!--[\\s\\S]*?-->'],
    /* no capturing groups inside a rule: the registry finds the matching rule
       by group number, so an extra group would shift every rule after it */
    ['hl-string', '^```[^\\n]*\\n[\\s\\S]*?^```[ \\t]*$|^~~~[^\\n]*\\n[\\s\\S]*?^~~~[ \\t]*$'],
    ['hl-string', '`[^`\\n]+`'],
    ['hl-keyword', '^#{1,6}[ \\t][^\\n]*'],
    ['hl-comment', '^>[^\\n]*'],
    ['hl-attr', '\\[[ xX]\\](?= )'],
    ['hl-symbol', '^[ \\t]*(?:[-*+]|\\d+[.)])(?=[ \\t])'],
    ['hl-variable', '!?\\[[^\\]\\n]*\\]\\([^)\\n]*\\)'],
    ['hl-tag', '\\*\\*[^*\\n]+\\*\\*|__[^_\\n]+__'],
    ['hl-symbol', '^(?:-{3,}|\\*{3,}|_{3,})[ \\t]*$'],
  ]);

  codeRegisterLanguage(['dockerfile', 'docker'], [
    ['hl-comment', '^[ \\t]*#[^\\n]*'],
    ['hl-keyword', '^[ \\t]*(?:FROM|RUN|CMD|LABEL|EXPOSE|ENV|ADD|COPY|ENTRYPOINT|VOLUME|USER|WORKDIR|ARG|ONBUILD|STOPSIGNAL|HEALTHCHECK|SHELL|MAINTAINER)\\b|\\bAS\\b'],
    ['hl-string', reDquote],
    ['hl-string', reSquote],
    ['hl-variable', '\\$(?:\\w+|\\{[^}]*\\})'],
    ['hl-attr', '--[\\w-]+(?:=[^\\s]*)?'],
    ['hl-number', reNumber],
    ['hl-symbol', '[\\[\\]{},=&|\\\\]+'],
  ], 'gim');

  codeRegisterLanguage(['scss'], [
    ['hl-comment', reBlockComment],
    ['hl-comment', reLineComment],
    ['hl-string', reDquote],
    ['hl-string', reSquote],
    ['hl-keyword', '@[\\w-]+|!(?:important|default|global)'],
    ['hl-variable', '\\$[\\w-]+|--[\\w-]+'],
    ['hl-attr', '(?:^|(?<=[;{]))\\s*[a-zA-Z-]+(?=\\s*:[^:])'],
    ['hl-tag', '[.#%][a-zA-Z][\\w-]*|&'],
    ['hl-number', '#[0-9a-fA-F]{3,8}\\b|\\b\\d+(?:\\.\\d+)?[a-z%]*'],
    ['hl-symbol', reSymbol],
  ]);

  /* JavaScript or TypeScript with JSX: tags inside script */
  codeRegisterLanguage(['jsx', 'tsx'], [
    ['hl-comment', reBlockComment],
    ['hl-comment', reLineComment],
    ['hl-string', reDquote],
    ['hl-string', reSquote],
    ['hl-string', reBacktick],
    ['hl-tag', '<\\/?[A-Za-z][\\w.]*|\\/>|(?<=[\\w"}])>'],
    ['hl-attr', '(?<=\\s)[a-zA-Z_][\\w-]*(?==["\'{])'],
    ['hl-keyword', reJsKeywords],
    ['hl-number', reNumber],
    ['hl-symbol', reSymbol],
  ]);

  /* SQL, with T-SQL (SQL Server) handled properly because it is the dialect
     line-of-business applications often display. Order matters: at any position the
     first rule that matches wins, so comments, strings and quoted names come
     before keywords, which keeps a keyword inside [Order Key] or "Date" from
     being colored. */
  codeRegisterLanguage(['sql', 'tsql', 't-sql', 'mssql'], [
    ['hl-comment', '--[^\\n]*'],
    /* T-SQL block comments nest; this follows one level of nesting, which
       covers commenting out a block that already holds a comment. Every
       character has exactly one way to match (a run of stars is taken whole
       and must not end the comment), so an unclosed comment fails in linear
       time. An earlier form with a lazy inner match backtracked
       exponentially in Safari's regular-expression engine and froze the
       page on a long definition with an unclosed comment. */
    ['hl-comment', '\\/\\*(?:[^*/]|\\*+(?![*/])|\\/(?!\\*)|\\/\\*(?:[^*]|\\*+(?![*/]))*\\*+\\/)*\\*+\\/'],
    /* N'...' is a Unicode string; '' is an escaped quote */
    ['hl-string', "(?:\\bN)?'(?:[^']|'')*'"],
    /* quoted names: [bracketed] (]] escapes ]), "double-quoted", `backticked`.
       They are names, so they keep the text color (hl-ident). */
    ['hl-ident', '\\[(?:[^\\]\\n]|\\]\\])*\\]'],
    ['hl-ident', '"(?:[^"\\n]|"")*"'],
    ['hl-ident', '`[^`\\n]*`'],
    /* @local variables and parameters, @@system functions */
    ['hl-variable', '@@?[A-Za-z_][\\w@$#]*'],
    /* #local and ##global temporary tables */
    ['hl-ident', '##?[A-Za-z_][\\w@$#]*'],
    ['hl-keyword', '\\b(?:' + [
      /* statements and clauses */
      'select|from|where|and|or|not|in|is|null|insert|into|values|update|set|delete|create|alter|drop|truncate',
      'table|view|index|join|inner|left|right|full|outer|cross|apply|on|as|order|by|group|having|distinct',
      'union|intersect|except|all|any|some|top|percent|ties|limit|offset|fetch|next|rows|row|only',
      'case|when|then|else|end|exists|between|like|escape|primary|key|foreign|references|constraint|check',
      'unique|default|identity|clustered|nonclustered|include|with|nolock|readpast|updlock|holdlock|rowlock|tablock',
      /* procedural T-SQL */
      'begin|commit|rollback|save|transaction|tran|declare|exec|execute|procedure|proc|function|returns|return',
      'trigger|after|instead|of|for|each|schema|database|use|go|if|while|break|continue|goto|waitfor|delay',
      'print|raiserror|throw|try|catch|merge|using|matched|output|inserted|deleted|over|partition|within',
      'pivot|unpivot|cursor|open|close|deallocate|local|global|forward_only|read_only|fast_forward|option|recompile',
      'nocount|xact_abort|quoted_identifier|ansi_nulls|off|grant|revoke|deny|to|asc|desc|collate|replace|returning',
      /* built-in functions people read as part of the language */
      'cast|convert|try_cast|try_convert|coalesce|nullif|iif|isnull|count|sum|avg|min|max',
      'row_number|rank|dense_rank|ntile|lag|lead|first_value|last_value',
      /* types */
      'int|bigint|smallint|tinyint|bit|decimal|numeric|money|smallmoney|float|real|date|time|datetime|datetime2',
      'datetimeoffset|smalldatetime|char|varchar|nchar|nvarchar|text|ntext|binary|varbinary|image|uniqueidentifier',
      'xml|sql_variant|rowversion|timestamp|hierarchyid|geography|geometry|sysname|true|false',
    ].join('|') + ')\\b'],
    ['hl-number', reNumber],
    /* punctuation without [ and ]: in SQL a bracket always opens or closes a
       quoted name, so a run like .[ must not be swallowed as one symbol */
    ['hl-symbol', '[{}();,.:=<>+\\-*/!&|?%^~]+'],
  ], 'gim');

  /* A unified diff: file and hunk headers, and the + or - that opens a
     changed line. The added and removed lines themselves are drawn as rows
     (codeRows), so the line's color says what changed. */
  codeRegisterLanguage(['diff', 'patch'], [
    ['hl-comment', '^(?:diff |index |--- |\\+\\+\\+ )[^\\n]*'],
    ['hl-keyword', '^@@[^\\n]*'],
    ['hl-string', '^\\+'],
    ['hl-variable', '^-'],
  ]);

  /* The pure half of highlighting: splits source text into tokens without
     touching the DOM, so a framework can render them itself (React keys,
     Blazor markup) instead of letting codeHighlight rewrite a node it owns.
     Returns [{ text, className }] (className '' for plain text), or null for
     a language that is not registered. */
  function codeTokens(src, lang) {
    var def = codeLanguages[String(lang || '').toLowerCase()];
    if (!def) return null;
    src = String(src);
    var tokens = [];
    var last = 0;
    Array.from(src.matchAll(def.pattern)).forEach(function (m) {
      if (m.index < last || !m[0]) return;
      if (m.index > last) tokens.push({ text: src.slice(last, m.index), className: '' });
      var gi = 0;
      while (gi < def.classes.length && m[gi + 1] === undefined) gi++;
      tokens.push({ text: m[0], className: def.classes[gi] || '' });
      last = m.index + m[0].length;
    });
    if (last < src.length) tokens.push({ text: src.slice(last), className: '' });
    return tokens;
  }

  function codeHighlight(target, lang) {
    if (target.getAttribute('data-highlighted') !== null) return false;
    var tokens = codeTokens(target.textContent, lang);
    if (!tokens) return false;
    var frag = document.createDocumentFragment();
    tokens.forEach(function (t) {
      frag.appendChild(t.className ? el('span', t.className, t.text) : document.createTextNode(t.text));
    });
    target.textContent = '';
    target.appendChild(frag);
    target.setAttribute('data-highlighted', '');
    return true;
  }

  var codeBlockUid = 0;
  /* the copy button's two icons: a clipboard, and the check that replaces
     it once the copy handler has copied (.copy-icon / .copy-check) */
  var CODE_COPY_ICONS = [
    ['copy-icon', '1.5', 'M16.5 8.25V6a2.25 2.25 0 0 0-2.25-2.25H6A2.25 2.25 0 0 0 3.75 6v8.25A2.25 2.25 0 0 0 6 16.5h2.25m8.25-8.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-7.5A2.25 2.25 0 0 1 8.25 18v-1.5m8.25-8.25h-6a2.25 2.25 0 0 0-2.25 2.25v6'],
    ['copy-check', '2', 'm4.5 12.75 6 6 9-13.5'],
  ];

  /* the name a framed block shows in its header when it has no label */
  var CODE_LANGUAGE_NAMES = {
    html: 'HTML', xml: 'XML', js: 'JavaScript', javascript: 'JavaScript', ts: 'TypeScript', typescript: 'TypeScript',
    css: 'CSS', json: 'JSON', csharp: 'C#', cs: 'C#', 'c#': 'C#', python: 'Python', py: 'Python',
    powershell: 'PowerShell', ps: 'PowerShell', ps1: 'PowerShell', pwsh: 'PowerShell', bash: 'Bash', sh: 'Shell',
    shell: 'Shell', zsh: 'Zsh', sql: 'SQL', tsql: 'T-SQL', 't-sql': 'T-SQL', mssql: 'T-SQL', yaml: 'YAML', yml: 'YAML',
    markdown: 'Markdown', md: 'Markdown', dockerfile: 'Dockerfile', docker: 'Dockerfile', scss: 'SCSS',
    jsx: 'JSX', tsx: 'TSX', diff: 'Diff', patch: 'Diff',
  };

  /* "3,5-7" → { 3: true, 5: true, 6: true, 7: true } */
  function codeLineSet(spec) {
    var on = {};
    String(spec || '').split(',').forEach(function (part) {
      var m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!m) return;
      for (var i = Number(m[1]); i <= Number(m[2] || m[1]); i++) on[i] = true;
    });
    return on;
  }

  /* Draw the code as one .code-line per source line, from its tokens (or
     its plain text), with a number, a mark or a diff state on each line as
     asked. The words a screen reader hears for a marked, added or removed
     line, and the numbers, carry data-copy-skip, so a copy is the code. */
  function codeRows(pre, tokens, opts) {
    var lines = [[]];
    tokens.forEach(function (t) {
      String(t.text).split('\n').forEach(function (part, i) {
        if (i) lines.push([]);
        if (part) lines[lines.length - 1].push(t.className ? el('span', t.className, part) : document.createTextNode(part));
      });
    });
    if (lines.length > 1 && !lines[lines.length - 1].length) lines.pop();
    var code = el('code', 'code-rows');
    if (opts.numbers) code.style.setProperty('--code-digits', String(String(lines.length).length));
    lines.forEach(function (parts, i) {
      var n = i + 1;
      var text = parts.map(function (p) { return p.textContent; }).join('');
      var kind = opts.diff ? (/^\+(?!\+\+)/.test(text) ? 'added' : /^-(?!--)/.test(text) ? 'removed' : '') : '';
      var row = el('span', 'code-line');
      if (kind) row.classList.add('is-' + kind);
      if (opts.marked[n]) row.classList.add('is-marked');
      if (opts.numbers) {
        var num = el('span', 'code-num', String(n));
        num.setAttribute('aria-hidden', 'true');
        num.setAttribute('data-copy-skip', '');
        row.appendChild(num);
      }
      var body = el('span', 'code-text');
      var word = kind === 'added' ? 'Added: ' : kind === 'removed' ? 'Removed: ' : opts.marked[n] ? 'Highlighted: ' : '';
      if (word) {
        var said = el('span', 'sr-only', word);
        said.setAttribute('data-copy-skip', '');
        body.appendChild(said);
      }
      parts.forEach(function (p) { body.appendChild(p); });
      row.appendChild(body);
      code.appendChild(row);
      if (i < lines.length - 1) code.appendChild(document.createTextNode('\n'));
    });
    pre.textContent = '';
    pre.appendChild(code);
    pre.setAttribute('data-highlighted', '');
    return lines.length;
  }

  function codeCopyButton(pre) {
    if (!pre.id) pre.id = 'code-block-' + (++codeBlockUid);
    var btn = el('button', 'btn-icon btn-sm code-block-copy');
    btn.type = 'button';
    CODE_COPY_ICONS.forEach(function (icon) {
      var svg = svgEl('svg', { fill: 'none', viewBox: '0 0 24 24', 'stroke-width': icon[1], stroke: 'currentColor', 'aria-hidden': 'true' });
      svg.setAttribute('class', icon[0]);
      svg.appendChild(svgEl('path', { 'stroke-linecap': 'round', 'stroke-linejoin': 'round', d: icon[2] }));
      btn.appendChild(svg);
    });
    btn.setAttribute('data-copy-target', '#' + cssEsc(pre.id));
    btn.setAttribute('aria-label', 'Copy code');
    btn.setAttribute('data-tooltip-title', 'Copy code');
    btn.setAttribute('data-tooltip', 'Puts this code on the clipboard');
    return btn;
  }

  function codeBlockInit(host) {
    if (host.wzCodeBlock) return;
    host.wzCodeBlock = true;
    var pre = host.tagName === 'PRE' ? host : host.querySelector('pre');
    if (!pre) return;
    var lang = (host.getAttribute('data-code-block') || '').toLowerCase();
    var label = host.getAttribute('data-code-label');
    var name = CODE_LANGUAGE_NAMES[lang] || lang;
    var copy = host.hasAttribute('data-code-copy');

    /* Framed form: a header with the label, or the language's name, and
       an optional copy button (it delegates to the data-copy-target
       handler). A bare block with data-code-copy gets the button in its
       top corner instead. */
    if (host !== pre && (label || name || copy) && !host.querySelector('.code-block-header')) {
      var header = el('div', 'code-block-header');
      header.appendChild(el('span', 'code-block-label', label || name));
      if (copy) header.appendChild(codeCopyButton(pre));
      host.insertBefore(header, host.firstChild);
    } else if (host === pre && copy && pre.parentNode && !pre.parentNode.classList.contains('code-block-float')) {
      var float = el('div', 'code-block-float');
      pre.parentNode.insertBefore(float, pre);
      float.appendChild(pre);
      float.appendChild(codeCopyButton(pre));
    }

    /* Scrollable region must be keyboard-reachable. */
    pre.tabIndex = 0;
    pre.setAttribute('role', 'region');
    pre.setAttribute('aria-label', label ? label + ' code sample' : name ? name + ' code sample' : 'Code sample');

    var source = (pre.querySelector('code') || pre).textContent;
    var tokens = host.hasAttribute('data-no-highlight') ? null : codeTokens(source, lang);
    var marked = codeLineSet(host.getAttribute('data-code-highlight'));
    var numbers = host.hasAttribute('data-code-lines');
    var diff = lang === 'diff' || lang === 'patch';
    var count = source.replace(/\n$/, '').split('\n').length;
    if (pre.getAttribute('data-highlighted') === null) {
      if (numbers || diff || Object.keys(marked).length) {
        count = codeRows(pre, tokens || [{ text: source, className: '' }], { numbers: numbers, marked: marked, diff: diff });
      } else if (tokens) {
        codeHighlight(pre.querySelector('code') || pre, lang);
      }
    }

    /* data-code-max-lines: a long sample folds under a fade, with a
       button beneath it to show the rest (not worth it for a line or two) */
    var max = parseInt(host.getAttribute('data-code-max-lines'), 10);
    if (max > 0 && count > max + 2 && !pre.classList.contains('is-collapsible')) {
      if (!pre.id) pre.id = 'code-block-' + (++codeBlockUid);
      pre.classList.add('is-collapsible', 'is-collapsed');
      pre.style.setProperty('--code-max-lines', String(max));
      var more = el('button', 'btn btn-ghost btn-sm code-block-more', 'Show all ' + count + ' lines');
      more.type = 'button';
      more.setAttribute('aria-expanded', 'false');
      more.setAttribute('aria-controls', pre.id);
      more.addEventListener('click', function () {
        var open = pre.classList.toggle('is-collapsed') === false;
        more.setAttribute('aria-expanded', String(open));
        more.textContent = open ? 'Show fewer lines' : 'Show all ' + count + ' lines';
      });
      var after = pre.parentNode.classList.contains('code-block-float') ? pre.parentNode : pre;
      after.parentNode.insertBefore(more, after.nextSibling);
    }
  }

  /* ==========  KBD (platform keys)  ========== */
  /* <kbd data-kbd="mod">Ctrl</kbd> shows the key a shortcut uses on this
     device: ⌘ (read "Command") on an Apple device, Ctrl elsewhere. Also
     alt (⌥ Option), shift (⇧) and ctrl (⌃ Control). The written text is
     what shows without the script. */
  var KBD_APPLE = /mac|iphone|ipad|ipod/i.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '');
  var KBD_KEYS = {
    mod: ['⌘', 'Command', 'Ctrl', 'Ctrl'],
    alt: ['⌥', 'Option', 'Alt', 'Alt'],
    shift: ['⇧', 'Shift', 'Shift', 'Shift'],
    ctrl: ['⌃', 'Control', 'Ctrl', 'Ctrl'],
  };

  function initKbd(k) {
    var key = KBD_KEYS[k.getAttribute('data-kbd')];
    if (!key || k.hasAttribute('data-wz-ready')) return;
    k.setAttribute('data-wz-ready', '');
    var shown = KBD_APPLE ? key[0] : key[2];
    var said = KBD_APPLE ? key[1] : key[3];
    k.textContent = '';
    if (shown === said) {
      k.textContent = shown;
      return;
    }
    var face = el('span', null, shown);
    face.setAttribute('aria-hidden', 'true');
    k.appendChild(face);
    k.appendChild(el('span', 'sr-only', said));
  }

  /* ==========  ICON PICKER  ========== */
  /* <div class="icon-picker" data-icon-picker>
       <input type="search" class="form-input icon-picker-search" aria-label="Search icons">
       <div class="icon-picker-grid" role="radiogroup" aria-label="Icon">
         <label class="icon-picker-option" data-keywords="database storage data">
           <input type="radio" name="project-icon" value="database">
           <span class="icon icon-database" aria-hidden="true"></span>
           <span class="sr-only">Database</span></label> …
       </div>
       <p class="icon-picker-empty" hidden>No icons match.</p>
     </div>
   Native radios carry the choice and the left and right arrows; the script
   adds up and down by a row, and filters on the search text (label and
   data-keywords), and gives each option a tooltip with its name, since
   the grid shows only the glyphs (an option that sets its own data-tooltip
   or data-tooltip-title keeps it). The options are plain markup, so a framework renders
   them from webzicon-icons.json itself; iconPicker.render(host, icons,
   {name, value}) builds them for a page without one. The script never
   fetches the catalog (JS-06). */
  function iconPickerOptions(picker) {
    return Array.prototype.slice.call(picker.querySelectorAll('.icon-picker-option'));
  }

  /* the name a sighted person cannot read from the glyph: the option's own
     text, which is its screen-reader name. On the label, not the radio, so
     the radio's name is not read a second time as its description. */
  function iconPickerNames(picker) {
    iconPickerOptions(picker).forEach(function (opt) {
      if (opt.hasAttribute('data-tooltip') || opt.hasAttribute('data-tooltip-title')) return;
      var name = opt.textContent.trim();
      if (name) opt.setAttribute('data-tooltip-title', name);
    });
  }

  function iconPickerFilter(picker) {
    var search = picker.querySelector('.icon-picker-search');
    var q = search ? search.value.trim().toLowerCase() : '';
    var shown = 0;
    iconPickerOptions(picker).forEach(function (opt) {
      var hay = (opt.textContent + ' ' + (opt.getAttribute('data-keywords') || '')).toLowerCase();
      var match = !q || q.split(/\s+/).every(function (w) { return hay.indexOf(w) !== -1; });
      opt.hidden = !match;
      if (match) shown++;
    });
    var empty = picker.querySelector('.icon-picker-empty');
    if (empty) empty.hidden = shown > 0;
  }

  function initIconPicker(picker) {
    if (picker.wzIconPicker) return;
    picker.wzIconPicker = true;
    /* Firefox makes the scrolling grid a tab stop of its own, an extra stop
       with nothing to show; the radios inside are what the keyboard reaches */
    var grid = picker.querySelector('.icon-picker-grid');
    if (grid && !grid.hasAttribute('tabindex')) grid.setAttribute('tabindex', '-1');
    var search = picker.querySelector('.icon-picker-search');
    if (search) search.addEventListener('input', function () { iconPickerFilter(picker); });
    picker.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      var current = e.target;
      if (!current || current.type !== 'radio') return;
      var visible = iconPickerOptions(picker).filter(function (o) { return !o.hidden; });
      var index = visible.indexOf(current.closest('.icon-picker-option'));
      if (index === -1 || !visible.length) return;
      /* columns: options on the first option's row */
      var top = visible[0].offsetTop;
      var columns = visible.filter(function (o) { return o.offsetTop === top; }).length || 1;
      var next = visible[index + (e.key === 'ArrowDown' ? columns : -columns)];
      e.preventDefault();
      if (!next) return;
      var radio = next.querySelector('input[type="radio"]');
      radio.checked = true;
      radio.focus();
      radio.dispatchEvent(new Event('change', { bubbles: true }));
    });
    iconPickerNames(picker);
    iconPickerFilter(picker);
    onRefresh(picker, function () { iconPickerNames(picker); iconPickerFilter(picker); });
  }

  function iconPickerRender(picker, icons, opts) {
    opts = opts || {};
    var grid = picker.querySelector('.icon-picker-grid') || picker;
    var name = opts.name || 'icon';
    grid.textContent = '';
    (icons || []).forEach(function (icon) {
      var opt = el('label', 'icon-picker-option');
      opt.setAttribute('data-keywords', (icon.keywords || []).join(' '));
      var radio = el('input');
      radio.type = 'radio';
      radio.name = name;
      radio.value = icon.name;
      if (icon.name === opts.value) radio.checked = true;
      var glyph = el('span', 'icon icon-' + icon.name);
      glyph.setAttribute('aria-hidden', 'true');
      opt.appendChild(radio);
      opt.appendChild(glyph);
      opt.appendChild(el('span', 'sr-only', icon.label || icon.name));
      grid.appendChild(opt);
    });
    iconPickerNames(picker);
    iconPickerFilter(picker);
    return picker;
  }

  /* ==========  READINESS CHECKLIST  ========== */
  /* WebziconUI.checklist.set(item, state, opts) changes one check:
     state is 'pass', 'warn', 'fail', 'pending' (still running) or 'skip'
     (not needed); opts.label replaces the state word (Passed, Needs
     attention, Missing, Checking, Not needed) and opts.detail the detail
     line. The item's .checklist-action shows only while there is something
     to fix. When the list carries data-checklist-sort, the items reorder so
     the work to do stays on top (missing, then needs attention, checking,
     passed and not needed), sliding to their new places; when it names a
     summary in data-checklist-summary ("#id"), that line is rewritten.
     WebziconUI.checklist.summary(list) returns the counts. */

  var CHECKLIST_WORDS = { pass: 'Passed', warn: 'Needs attention', fail: 'Missing', pending: 'Checking', skip: 'Not needed' };
  var CHECKLIST_ORDER = ['fail', 'warn', 'pending', 'pass', 'skip'];

  function checklistState(item) {
    for (var i = 0; i < CHECKLIST_ORDER.length; i++) {
      if (item.classList.contains('checklist-item-' + CHECKLIST_ORDER[i])) return CHECKLIST_ORDER[i];
    }
    return 'pass';
  }

  function checklistSummary(list) {
    list = typeof list === 'string' ? document.querySelector(list) : list;
    var counts = { total: 0, pass: 0, warn: 0, fail: 0, pending: 0, skip: 0 };
    if (!list) return counts;
    list.querySelectorAll(':scope > .checklist-item').forEach(function (item) {
      counts[checklistState(item)]++;
    });
    counts.total = counts.pass + counts.warn + counts.fail + counts.pending;
    counts.ready = counts.total > 0 && counts.pass === counts.total;
    var id = list.getAttribute('data-checklist-summary');
    var line = id ? document.querySelector(id) : null;
    if (line) {
      var rest = [];
      if (counts.fail) rest.push(counts.fail + ' missing');
      if (counts.warn) rest.push(counts.warn + (counts.warn === 1 ? ' needs' : ' need') + ' attention');
      if (counts.pending) rest.push(counts.pending + ' still checking');
      line.replaceChildren();
      line.appendChild(el('strong', null, counts.pass + ' of ' + counts.total + ' checks passed.'));
      line.appendChild(document.createTextNode(rest.length ? ' ' + rest.join(', ').replace(/^./, function (c) { return c.toUpperCase(); }) + '.' : ' Ready to go.'));
    }
    return counts;
  }

  function checklistSet(item, state, opts) {
    opts = opts || {};
    item = typeof item === 'string' ? document.querySelector(item) : item;
    if (!item || !CHECKLIST_WORDS[state]) return item;
    var list = item.parentElement;
    var before = checklistState(item);
    CHECKLIST_ORDER.forEach(function (s) { item.classList.toggle('checklist-item-' + s, s === state); });
    var word = item.querySelector('.checklist-state');
    if (word) {
      word.textContent = opts.label || CHECKLIST_WORDS[state];
      if (before !== state) {
        word.classList.remove('is-changed');
        void word.offsetWidth; /* restart the fade */
        word.classList.add('is-changed');
      }
    }
    if (opts.detail != null) {
      var detail = item.querySelector('.checklist-detail');
      if (detail) detail.textContent = opts.detail;
    }
    var action = item.querySelector('.checklist-action');
    if (action) {
      var hide = state === 'pass' || state === 'skip' || state === 'pending';
      /* the link someone just used goes away: focus stays on its check
         instead of dropping to the page */
      if (hide && action.contains(document.activeElement)) {
        if (!item.hasAttribute('tabindex')) item.setAttribute('tabindex', '-1');
        item.focus({ preventScroll: true });
      }
      action.hidden = hide;
    }
    if (list && list.hasAttribute('data-checklist-sort')) checklistSort(list);
    if (list) checklistSummary(list);
    return item;
  }

  function checklistSort(list) {
    var items = Array.prototype.slice.call(list.querySelectorAll(':scope > .checklist-item'));
    var sorted = items.slice().sort(function (a, b) {
      return CHECKLIST_ORDER.indexOf(checklistState(a)) - CHECKLIST_ORDER.indexOf(checklistState(b));
    });
    if (sorted.every(function (item, i) { return item === items[i]; })) return;
    var animate = !motionReduced() && typeof Element.prototype.animate === 'function';
    var tops = animate ? items.map(function (item) { return item.getBoundingClientRect().top; }) : null;
    /* focus inside a moving item stays where it is: append moves the node
       without blurring it in current browsers, and the item keeps its own id */
    sorted.forEach(function (item) { list.appendChild(item); });
    if (!animate) return;
    items.forEach(function (item, i) {
      var dy = tops[i] - item.getBoundingClientRect().top;
      if (!dy) return;
      item.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }],
        { duration: 250, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
    });
  }

  /* ==========  EXPANDER  ========== */
  /* <section class="expander" data-expander> with a .expander-toggle button
     carrying aria-expanded: a click flips the attribute, and the stylesheet
     shows or hides .expander-body from it. Delegated from document, so markup
     a framework renders works without init, and a framework that manages
     aria-expanded itself can leave data-expander off. */
  document.addEventListener('click', function (e) {
    var toggle = e.target.closest && e.target.closest('[data-expander] .expander-toggle');
    if (!toggle || toggle.closest('[data-expander]') !== toggle.closest('.expander')) return;
    toggle.setAttribute('aria-expanded', toggle.getAttribute('aria-expanded') === 'true' ? 'false' : 'true');
  });

  /* ==========  GROUP SELECT-ALL  ========== */
  /* <input type="checkbox" data-select-all="tables"> heads the checkboxes
     marked data-select-group="tables". Checking it checks the group,
     clearing it clears the group, and it shows checked, clear or
     indeterminate (some checked) as the group changes. Members it sets fire
     a bubbling change event, so the app hears about them. refresh() re-reads
     the group after the app changes it in code. It is for plain markup: a
     framework app keeps the group in its own state and sets the header's
     checked and indeterminate itself, since React, for one, does
     not hear a script-sent change on a checkbox. */
  function selectGroupOf(head) {
    var name = head.getAttribute('data-select-all');
    return Array.prototype.filter.call(
      document.querySelectorAll('input[type="checkbox"][data-select-group]'),
      function (box) { return box.getAttribute('data-select-group') === name && !box.disabled; });
  }

  function selectAllSync(head) {
    var boxes = selectGroupOf(head);
    var on = boxes.filter(function (b) { return b.checked; }).length;
    head.checked = boxes.length > 0 && on === boxes.length;
    head.indeterminate = on > 0 && on < boxes.length;
  }

  function initSelectAll(head) {
    selectAllSync(head);
    onRefresh(head, function () { selectAllSync(head); });
  }

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || t.type !== 'checkbox') return;
    if (t.hasAttribute('data-select-all')) {
      var value = t.checked;
      selectGroupOf(t).forEach(function (box) {
        if (box.checked === value) return;
        box.checked = value;
        box.dispatchEvent(new Event('change', { bubbles: true }));
      });
      selectAllSync(t);
    } else if (t.hasAttribute('data-select-group')) {
      var name = t.getAttribute('data-select-group');
      Array.prototype.forEach.call(document.querySelectorAll('input[type="checkbox"][data-select-all]'), function (head) {
        if (head.getAttribute('data-select-all') === name) selectAllSync(head);
      });
    }
  });

  /* ==========  ACCORDION (always one open)  ========== */
  /* <div class="accordion" data-accordion-always-open>: at least one section
     stays open — closing the only open item re-opens it. Give the items a
     shared name attribute as well for "exactly one open at a time". */

  function initAccordion(acc) {
    if (acc.hasAttribute('data-wz-ready')) return;
    acc.setAttribute('data-wz-ready', '');
    var items = Array.prototype.filter.call(acc.children, function (c) {
      return c.classList.contains('accordion-item');
    });
    if (!items.length) return;
    if (!items.some(function (d) { return d.open; })) items[0].open = true;
    items.forEach(function (d) {
      d.addEventListener('toggle', function () {
        if (d.open) return;
        if (!items.some(function (o) { return o.open; })) d.open = true;
      });
    });
  }

  /* ==========  SPLITTER (resizable panes)  ========== */
  /* <div class="split" data-splitter="horizontal|vertical"
          [data-splitter-persist="key"] [data-splitter-disabled] [data-splitter-label="…"]
          [data-splitter-stack="48rem"]>
       <div class="splitter-pane" [data-size="240"|"30%"] [data-min="120"] [data-max="600"] [data-collapsible]>…</div>
       <div class="splitter-pane" [data-min="160"] [data-collapsible]>…</div>
     </div>
     The first pane carries the size (px basis); the second fills the rest.
     A zero-width gutter holding an APG window-splitter handle is injected
     between them (the handle overlays the seam, so the panes touch and a
     collapsed pane leaves no strip behind): drag, arrow keys (16px),
     Home/End, Enter or double-click to
     reset. Either or both panes may be data-collapsible: each gets its own
     collapse button on the gutter, offset from the grip (side by side:
     first pane's above / second's below the middle; stacked: left /
     right), and at most one pane is collapsed at a time. Sizes are
     re-clamped when the container resizes. A side-by-side splitter with
     data-splitter-stack (px or rem) stacks its panes while the container is
     narrower than that: .is-stacked, the inline sizes are cleared so
     each pane takes its natural height, and the gutter is hidden (so the
     handle leaves the tab order); size and collapsed state are kept and
     come back when it widens. Looks are
     modifier classes on .splitter: splitter-bar-hidden, splitter-bar-solid,
     splitter-primary, splitter-no-highlight, splitter-grip-dots | splitter-grip-lines |
     splitter-grip-pill. Splits nest freely. Instance: container.wzSplitter =
     { getSize, setSize, collapse('a'|'b'), expand, toggle('a'|'b'), reset,
       setDisabled, isStacked, destroy, element }; fires webzicon:splitter-change
       {size, collapsed, collapsedPane, stacked}, also when it stacks or unstacks. */

  function initSplitter(container, opts) {
    if (container.wzSplitter) return container.wzSplitter;
    opts = opts || {};
    var panes = Array.prototype.filter.call(container.children, function (c) {
      return c.classList.contains('splitter-pane');
    });
    if (panes.length < 2) return null;
    var a = panes[0];
    var b = panes[1];
    var vertical = (opts.orientation || container.getAttribute('data-splitter')) === 'vertical';
    var dim = vertical ? 'height' : 'width';
    container.classList.add('splitter', vertical ? 'splitter-vertical' : 'splitter-horizontal');

    var persistKey = opts.persist || container.getAttribute('data-splitter-persist');
    var storeKey = persistKey ? 'webzicon-ui-split-' + persistKey : null;
    var minA = parseInt(a.getAttribute('data-min'), 10) || 0;
    var maxAttr = parseInt(a.getAttribute('data-max'), 10) || 0;
    var minB = parseInt(b.getAttribute('data-min'), 10) || 0;
    var canCollapseA = a.hasAttribute('data-collapsible');
    var canCollapseB = b.hasAttribute('data-collapsible');
    var disabled = !!opts.disabled || container.hasAttribute('data-splitter-disabled');
    var stackAt = vertical ? null : (opts.stack || container.getAttribute('data-splitter-stack'));
    var stacked = false;

    /* ----- gutter + handle (an authored .splitter-gutter is reused) ----- */
    var gutter = null;
    Array.prototype.forEach.call(container.children, function (c) {
      if (c.classList.contains('splitter-gutter')) gutter = c;
    });
    var handle;
    if (!gutter) {
      gutter = el('div', 'splitter-gutter');
      handle = el('div', 'splitter-handle');
      handle.appendChild(el('span', 'splitter-grip'));
      gutter.appendChild(handle);
      container.insertBefore(gutter, b);
    } else {
      handle = gutter.querySelector('.splitter-handle');
      if (!handle) { handle = el('div', 'splitter-handle'); gutter.appendChild(handle); }
      if (!handle.querySelector('.splitter-grip')) handle.appendChild(el('span', 'splitter-grip'));
    }
    handle.setAttribute('role', 'separator');
    /* a separator between side-by-side panes is drawn vertically */
    handle.setAttribute('aria-orientation', vertical ? 'horizontal' : 'vertical');
    handle.setAttribute('aria-controls', ensureId(a, 'wz-pane'));
    handle.setAttribute('aria-label', opts.label || container.getAttribute('data-splitter-label') || 'Resize panes');
    handle.tabIndex = 0;

    /* one collapse button per collapsible pane, offset from the grip so
       the handle stays visible: side by side → A's above / B's below the
       middle; stacked → A's left / B's right of it */
    var collapseBtns = {};
    function makeCollapseBtn(which, pane) {
      var btn = el('button', 'splitter-collapse splitter-collapse-' + which);
      btn.type = 'button';
      btn.setAttribute('aria-controls', ensureId(pane, 'wz-pane'));
      btn.setAttribute('data-pane', which);
      /* the pane it expands sits beside it, so the tooltip stays */
      btn.setAttribute('data-tooltip-expanded', '');
      btn.addEventListener('click', function () { if (!disabled) toggle(which); });
      gutter.appendChild(btn);
      collapseBtns[which] = btn;
    }
    if (canCollapseA) makeCollapseBtn('a', a);
    if (canCollapseB) makeCollapseBtn('b', b);

    /* ----- geometry ----- */
    function containerSize() { return container.getBoundingClientRect()[dim]; }
    function gutterSize() { return gutter.getBoundingClientRect()[dim]; }
    function boxMin(pane) {
      /* a pane can never be narrower than its own padding + border, even
         with min-width 0 — without this the row overflows its container */
      var cs = window.getComputedStyle(pane);
      return vertical
        ? parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth)
        : parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
    }
    function maxA() {
      var room = containerSize() - gutterSize() - Math.max(minB, boxMin(b) || 0);
      return Math.max(minA, maxAttr ? Math.min(maxAttr, room) : room);
    }
    function parseSize(value) {
      if (!value) return null;
      if (/%$/.test(value)) return (parseFloat(value) / 100) * (containerSize() - gutterSize());
      return parseFloat(value);
    }

    var size = 0;
    var collapsed = null; /* 'a' | 'b' | null — at most one pane at a time */
    var defaultSize = 0;

    function chevron(which) {
      /* points toward the pane the button will collapse; reversed while
         that pane is collapsed (the button now restores it) */
      var towardA = (which === 'a') !== (collapsed === which);
      if (vertical) return towardA ? 'up' : 'down';
      return towardA ? 'left' : 'right';
    }

    function stackPx() {
      var m = /^\s*([\d.]+)\s*(px|rem|em)?\s*$/.exec(String(stackAt || ''));
      if (!m) return 0;
      var n = parseFloat(m[1]);
      return m[2] === 'rem' || m[2] === 'em'
        ? n * (parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16)
        : n;
    }
    /* true when the layout switched (and apply has run) */
    function checkStack() {
      var limit = stackPx();
      var next = limit > 0 && container.getBoundingClientRect().width < limit;
      if (next === stacked) return false;
      stacked = next;
      if (!stacked && deferredSize) {
        deferredSize = false;
        var fresh = Math.round(parseSize(sizeAttr));
        if (size === defaultSize) size = fresh;
        defaultSize = fresh;
      }
      apply();
      return true;
    }

    function apply(emit) {
      container.classList.toggle('is-stacked', stacked);
      handle.tabIndex = disabled || stacked ? -1 : 0;
      if (stacked) {
        /* both panes show at their natural height; size and collapsed
           state are left as they are for when the container widens */
        a.style.flex = '';
        b.style.flex = '';
        a.classList.remove('is-collapsed');
        b.classList.remove('is-collapsed');
        container.classList.remove('is-collapsed');
        if (emit !== false) dispatchChange();
        return;
      }
      var limit = maxA();
      handle.setAttribute('aria-valuemin', String(minA));
      handle.setAttribute('aria-valuemax', String(Math.round(limit)));
      a.classList.remove('is-collapsed');
      b.classList.remove('is-collapsed');
      var now;
      if (collapsed === 'b') {
        a.style.flex = '1 1 0px';
        b.style.flex = '0 0 0px';
        b.classList.add('is-collapsed');
        now = Math.round(limit);
      } else if (collapsed === 'a') {
        a.style.flex = '0 0 0px';
        a.classList.add('is-collapsed');
        b.style.flex = '1 1 0px';
        now = 0;
      } else {
        size = Math.max(minA, Math.min(limit, Math.round(size)));
        a.style.flex = '0 0 ' + size + 'px';
        b.style.flex = '1 1 0px';
        now = size;
      }
      container.classList.toggle('is-collapsed', collapsed !== null);
      handle.setAttribute('aria-valuenow', String(now));
      ['a', 'b'].forEach(function (which) {
        var btn = collapseBtns[which];
        if (!btn) return;
        var isCollapsed = collapsed === which;
        var side = vertical ? (which === 'a' ? 'top' : 'bottom') : (which === 'a' ? 'left' : 'right');
        btn.setAttribute('aria-expanded', String(!isCollapsed));
        btn.setAttribute('aria-label', (isCollapsed ? 'Expand ' : 'Collapse ') + side + ' pane');
        /* the arrow has no text, so a rich tooltip shows its name */
        btn.setAttribute('data-tooltip-title', btn.getAttribute('aria-label'));
        btn.setAttribute('data-dir', chevron(which));
        btn.classList.toggle('is-active', isCollapsed);
      });
      if (storeKey) {
        try { localStorage.setItem(storeKey, JSON.stringify({ size: size, collapsed: collapsed })); } catch (e) { /* private mode */ }
      }
      if (emit !== false) dispatchChange();
    }
    function dispatchChange() {
      container.dispatchEvent(new CustomEvent('webzicon:splitter-change', {
        bubbles: true,
        detail: { size: size, collapsed: collapsed !== null, collapsedPane: collapsed, stacked: stacked, pane: a },
      }));
    }

    /* ----- initial size: data-size, else the rendered size ----- */
    var sizeAttr = opts.size || a.getAttribute('data-size');
    var initial = parseSize(sizeAttr);
    if (initial === null) initial = a.getBoundingClientRect()[dim];
    defaultSize = Math.round(initial);
    size = defaultSize;
    stacked = stackPx() > 0 && container.getBoundingClientRect().width < stackPx();
    /* a percentage taken while stacked would be of the narrow width, so
       it is worked out again when the panes first sit side by side */
    var deferredSize = stacked && /%$/.test(String(sizeAttr || ''));
    if (storeKey) {
      try {
        var saved = JSON.parse(localStorage.getItem(storeKey) || 'null');
        if (saved && typeof saved.size === 'number') {
          size = saved.size;
          var which = saved.collapsed === true ? 'a' : saved.collapsed;
          collapsed = (which === 'a' && canCollapseA) || (which === 'b' && canCollapseB) ? which : null;
        }
      } catch (e) { /* ignore bad storage */ }
    }
    apply(false);

    /* ----- pointer drag ----- */
    var startPos = 0;
    var startSize = 0;
    function pointerPos(e) { return vertical ? e.clientY : e.clientX; }
    handle.addEventListener('pointerdown', function (e) {
      if (disabled) return;
      e.preventDefault();
      handle.classList.add('is-dragging');
      startPos = pointerPos(e);
      startSize = collapsed ? (collapsed === 'a' ? 0 : maxA()) : size;
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointers */ }
    });
    handle.addEventListener('pointermove', function (e) {
      if (!handle.classList.contains('is-dragging')) return;
      collapsed = null;
      size = startSize + (pointerPos(e) - startPos);
      apply();
    });
    ['pointerup', 'pointercancel'].forEach(function (type) {
      handle.addEventListener(type, function () { handle.classList.remove('is-dragging'); });
    });
    handle.addEventListener('dblclick', function () { if (!disabled) reset(); });

    /* ----- keyboard (APG window splitter) ----- */
    handle.addEventListener('keydown', function (e) {
      if (disabled) return;
      var grow = vertical ? 'ArrowDown' : 'ArrowRight';
      var shrink = vertical ? 'ArrowUp' : 'ArrowLeft';
      var base = collapsed ? (collapsed === 'a' ? 0 : maxA()) : size;
      if (e.key === grow || e.key === shrink) {
        e.preventDefault();
        collapsed = null;
        size = base + (e.key === grow ? 16 : -16);
        apply();
      } else if (e.key === 'Home') { e.preventDefault(); collapsed = null; size = minA; apply(); }
      else if (e.key === 'End') { e.preventDefault(); collapsed = null; size = maxA(); apply(); }
      else if (e.key === 'Enter') { e.preventDefault(); reset(); }
    });

    /* ----- re-clamp when the container resizes ----- */
    var observer = null;
    if (window.ResizeObserver) {
      observer = new ResizeObserver(function () { if (!checkStack()) apply(false); });
      observer.observe(container);
    }

    function paneKey(which) {
      if (which === 'b' || which === b) return 'b';
      if (which === 'a' || which === a) return 'a';
      return canCollapseA ? 'a' : 'b';
    }
    function reset() { collapsed = null; size = defaultSize; apply(); }
    function collapse(which) {
      which = paneKey(which);
      if ((which === 'a' && !canCollapseA) || (which === 'b' && !canCollapseB)) return;
      collapsed = which;
      apply();
    }
    function expand() { collapsed = null; apply(); }
    function toggle(which) {
      which = paneKey(which);
      if (collapsed === which) expand(); else collapse(which);
    }
    function setDisabled(value) {
      disabled = !!value;
      container.classList.toggle('is-disabled', disabled);
      handle.tabIndex = disabled || stacked ? -1 : 0;
      handle.setAttribute('aria-disabled', disabled ? 'true' : 'false');
      Object.keys(collapseBtns).forEach(function (k) { collapseBtns[k].disabled = disabled; });
    }
    setDisabled(disabled);

    container.wzSplitter = {
      element: container,
      getSize: function () { return collapsed === 'a' ? 0 : size; },
      setSize: function (px) { collapsed = null; size = px; apply(); },
      collapse: collapse,
      expand: expand,
      toggle: toggle,
      reset: reset,
      setDisabled: setDisabled,
      isStacked: function () { return stacked; },
      destroy: function () {
        if (observer) observer.disconnect();
        if (gutter.parentNode) gutter.parentNode.removeChild(gutter);
        a.style.flex = '';
        b.style.flex = '';
        a.classList.remove('is-collapsed');
        b.classList.remove('is-collapsed');
        container.classList.remove('is-collapsed', 'is-disabled', 'is-stacked');
        container.wzSplitter = null;
      },
    };
    container.wzSplitterObserver = observer;
    return container.wzSplitter;
  }

  /* ==========  TOGGLE BUTTON  ========== */
  /* <button class="btn btn-outline" data-wz-toggle>Bold</button> — a button
     that stays pressed, reporting state with aria-pressed (not a checkbox:
     use this when the press takes effect immediately). Fires
     webzicon:toggle-change with detail.pressed. */

  function initToggle(btn) {
    if (btn.hasAttribute('data-wz-ready')) return;
    btn.setAttribute('data-wz-ready', '');
    var pressed = btn.getAttribute('aria-pressed') === 'true';
    btn.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    btn.addEventListener('click', function () {
      if (btn.disabled) return;
      pressed = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', pressed ? 'true' : 'false');
      btn.dispatchEvent(new CustomEvent('webzicon:toggle-change', {
        bubbles: true, detail: { pressed: pressed },
      }));
    });
  }

  /* ==========  COUNT-UP (statistics)  ========== */
  /* <div class="stat-value" data-count-up>$1,284</div> — counts from zero
     to the number already in the element, keeping any prefix, suffix and
     thousands separators. Skipped entirely under reduced motion, and
     started when the value scrolls into view. */

  function initCountUp(el) {
    if (el.hasAttribute('data-wz-ready')) return;
    el.setAttribute('data-wz-ready', '');
    var text = el.textContent.trim();
    var match = text.match(/-?[\d,]+(\.\d+)?/);
    if (!match) return;
    var target = parseFloat(match[0].replace(/,/g, ''));
    if (isNaN(target)) return;
    var prefix = text.slice(0, match.index);
    var suffix = text.slice(match.index + match[0].length);
    var decimals = match[1] ? match[1].length - 1 : 0;
    var grouped = match[0].indexOf(',') !== -1;
    var duration = parseInt(el.getAttribute('data-count-up'), 10) || 900;

    if (motionReduced()) return;

    function format(value) {
      var fixed = value.toFixed(decimals);
      if (!grouped) return prefix + fixed + suffix;
      var parts = fixed.split('.');
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return prefix + parts.join('.') + suffix;
    }

    function run() {
      var start = null;
      function frame(now) {
        if (start === null) start = now;
        var t = Math.min(1, (now - start) / duration);
        var eased = 1 - Math.pow(1 - t, 3); /* ease-out */
        el.textContent = format(target * eased);
        if (t < 1) window.requestAnimationFrame(frame);
        else el.textContent = text; /* land exactly on the authored value */
      }
      el.textContent = format(0);
      window.requestAnimationFrame(frame);
    }

    if (window.IntersectionObserver) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) { io.disconnect(); run(); }
        });
      }, { threshold: 0.4 });
      io.observe(el);
      el.wzCountObserver = io;
    } else {
      run();
    }
  }

  /* ==========  INFO TIP  ========== */
  /* <button class="info-tip" data-info-tip="Gross pay before deductions.">
     — a small help affordance that opens a popover on click. Unlike a
     tooltip it can hold links and stays open until dismissed, so the
     content is reachable by keyboard and on touch. Rich content: point
     data-info-tip at a selector holding the markup. */

  function initInfoTip(btn) {
    if (btn.hasAttribute('data-wz-ready')) return;
    btn.setAttribute('data-wz-ready', '');
    var source = btn.getAttribute('data-info-tip') || '';
    var wrapper = el('span', 'popover info-tip-wrap');
    var panel = el('div', 'popover-panel popover-panel-sm hidden');

    /* "#id" moves that element into the panel; it may be written hidden,
       so it does not show on the page before the script runs */
    var rich = source && source.charAt(0) === '#' ? document.querySelector(source) : null;
    if (rich) { rich.hidden = false; panel.appendChild(rich); }
    else panel.appendChild(document.createTextNode(source));

    btn.parentNode.insertBefore(wrapper, btn);
    btn.classList.add('popover-trigger');
    btn.type = btn.type || 'button';
    if (!btn.getAttribute('aria-label') && !btn.textContent.trim()) {
      btn.setAttribute('aria-label', 'More information');
    }
    wrapper.appendChild(btn);
    wrapper.appendChild(panel);
    initPopover(wrapper);
  }

  /* ==========  GAUGE  ========== */
  /* WebziconUI.chart.gauge(el, { value, min, max, label, unit, tint, size,
     needle, thresholds: [{ at: 0.7, color: 'warning' }] }) — a
     semicircular dial that sizes to its container (up to size px, 192 by
     default). A tint or threshold color is a status, a hue name or any CSS
     color. The host carries role="meter" with the value, so assistive tech
     reads the number rather than describing the drawing. Returns
     { update(opts) }; the arc and needle move to the new value. */

  function chartGauge(host, opts) {
    return chartMount(host, null, opts, function (h, opts, ctx) {
      var min = opts.min === undefined ? 0 : opts.min;
      var max = opts.max === undefined ? 100 : opts.max;
      var value = Math.max(min, Math.min(max, opts.value === undefined ? 0 : opts.value));
      var pct = max === min ? 0 : (value - min) / (max - min);
      var unit = opts.unit || '';

      var color = chartPaint(opts.tint || opts.color, 0);
      (opts.thresholds || []).forEach(function (t) {
        if (pct >= t.at) color = chartPaint(t.tint || t.color, 0);
      });

      h.classList.add('gauge');
      if (opts.size) h.style.setProperty('--gauge-size', opts.size + 'px');
      h.setAttribute('role', 'meter');
      h.setAttribute('aria-valuenow', String(value));
      h.setAttribute('aria-valuemin', String(min));
      h.setAttribute('aria-valuemax', String(max));
      h.setAttribute('aria-valuetext', value + unit + (opts.label ? ' ' + opts.label : ''));
      if (opts.label) h.setAttribute('aria-label', opts.label);

      var svg = svgEl('svg', { viewBox: '0 0 100 58' });
      svg.setAttribute('aria-hidden', 'true');
      var d = 'M 8 50 A 42 42 0 0 1 92 50';
      var length = Math.PI * 42;
      svg.appendChild(svgEl('path', {
        d: d, fill: 'none', 'stroke-width': 8, 'stroke-linecap': 'round',
        stroke: 'var(--gauge-track, var(--border-strong))',
      }));
      var fill = svgEl('path', { d: d, fill: 'none', 'stroke-width': 8, 'stroke-linecap': 'round' });
      fill.setAttribute('class', 'gauge-fill');
      fill.style.stroke = color;
      svg.appendChild(fill);
      ctx.anim.push({ node: fill, key: 'arc', from: { 'stroke-dasharray': '0 ' + length }, to: { 'stroke-dasharray': (length * pct) + ' ' + length } });

      h.classList.toggle('gauge-needle', !!opts.needle);
      if (opts.needle) {
        /* drawn pointing at the minimum and turned to the value */
        var needle = svgEl('g');
        needle.setAttribute('class', 'gauge-pointer');
        needle.appendChild(svgEl('line', {
          x1: 50, y1: 50, x2: 18, y2: 50,
          stroke: 'var(--text)', 'stroke-width': 2, 'stroke-linecap': 'round',
        }));
        svg.appendChild(needle);
        svg.appendChild(svgEl('circle', { cx: 50, cy: 50, r: 3.5, fill: 'var(--text)' }));
        ctx.anim.push({ node: needle, key: 'needle', from: { transform: 'rotate(0deg)' }, to: { transform: 'rotate(' + (pct * 180) + 'deg)' } });
      }
      h.appendChild(svg);

      var readout = el('div', 'gauge-readout');
      readout.appendChild(el('div', 'gauge-value', value + unit));
      if (opts.label) readout.appendChild(el('div', 'gauge-label', opts.label));
      h.appendChild(readout);
    });
  }

  /* ==========  SPARKLINE  ========== */
  /* WebziconUI.chart.spark(el, { data: [1,4,2,…], tint, width, height }) —
     a tiny trend line for stat cards, ending in a dot on the latest value.
     Decorative by default: give it a label to have it announced. Returns
     { update(opts) }. */

  function chartSpark(host, opts) {
    return chartMount(host, null, opts, function (h, opts) {
      var data = (opts.data || []).map(Number);
      if (data.length < 2) return;
      var w = opts.width || 96;
      var ht = opts.height || 28;
      var min = Math.min.apply(null, data);
      var max = Math.max.apply(null, data);
      var span = max - min || 1;
      var step = w / (data.length - 1);
      var points = data.map(function (v, i) {
        return (i * step).toFixed(2) + ',' + (ht - ((v - min) / span) * (ht - 4) - 2).toFixed(2);
      });
      var color = chartPaint(opts.tint || opts.color, 0);

      h.classList.add('stat-spark');
      var svg = svgEl('svg', { viewBox: '0 0 ' + w + ' ' + ht, width: w, height: ht });
      if (opts.label) {
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', opts.label);
      } else {
        svg.setAttribute('aria-hidden', 'true');
      }
      var line = svgEl('polyline', {
        points: points.join(' '), fill: 'none', 'stroke-width': 1.5,
        'stroke-linejoin': 'round', 'stroke-linecap': 'round',
      });
      line.style.stroke = color;
      svg.appendChild(line);
      var last = points[points.length - 1].split(',');
      var dot = svgEl('circle', { cx: last[0], cy: last[1], r: 2 });
      dot.style.fill = color;
      svg.appendChild(dot);
      h.appendChild(svg);
    });
  }

  /* ==========  COLOR PICKER  ========== */
  /* <div class="color-picker" data-color-picker>
       <input type="text" class="form-input" name="brand" value="#2563eb">
     </div>
     The input keeps the value (so the field submits and validates like any
     other); the library adds a swatch button that opens a popover holding a
     saturation/brightness area, a hue slider, an optional alpha slider, a
     hex field, preset swatches, and the eyedropper where the browser has
     one. Options: data-color-alpha, data-color-swatches="#111,#222,…",
     data-color-label. Instance: root.wzColor = { get, set, open, close };
     fires webzicon:color-change with { value, rgb, alpha }.
     For a plain single control the native <input type="color"> styled with
     .form-color is still the simpler choice. */

  function clamp01(n) { return Math.max(0, Math.min(1, n)); }

  function colorParse(text) {
    var value = String(text || '').trim();
    var m = value.match(/^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
    if (m) {
      var hex = m[1];
      if (hex.length <= 4) hex = hex.split('').map(function (c) { return c + c; }).join('');
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
      };
    }
    var rgb = value.match(/^rgba?\(([^)]+)\)$/i);
    if (rgb) {
      var parts = rgb[1].split(',').map(function (p) { return parseFloat(p); });
      if (parts.length >= 3 && parts.every(function (p) { return !isNaN(p); })) {
        return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? clamp01(parts[3]) : 1 };
      }
    }
    return null;
  }

  function colorToHex(rgb, withAlpha) {
    function pair(n) {
      var v = Math.max(0, Math.min(255, Math.round(n))).toString(16);
      return v.length === 1 ? '0' + v : v;
    }
    return '#' + pair(rgb.r) + pair(rgb.g) + pair(rgb.b)
      + (withAlpha && rgb.a < 1 ? pair(rgb.a * 255) : '');
  }

  function rgbToHsv(rgb) {
    var r = rgb.r / 255, g = rgb.g / 255, b = rgb.b / 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    var h = 0;
    if (d !== 0) {
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return { h: h, s: max === 0 ? 0 : d / max, v: max };
  }

  function hsvToRgb(h, s, v) {
    var c = v * s;
    var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    var m = v - c;
    var t = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor((h % 360) / 60)];
    return { r: Math.round((t[0] + m) * 255), g: Math.round((t[1] + m) * 255), b: Math.round((t[2] + m) * 255) };
  }

  var COLOR_DEFAULT_SWATCHES = ['#111827', '#374151', '#6b7280', '#dc2626', '#ea580c',
    '#d97706', '#16a34a', '#0891b2', '#2563eb', '#7c3aed', '#db2777', '#ffffff'];

  function initColorPicker(root, opts) {
    if (root.wzColor) return root.wzColor;
    opts = opts || {};
    var field = root.querySelector('input');
    if (!field) return null;
    var useAlpha = opts.alpha !== undefined ? opts.alpha : root.hasAttribute('data-color-alpha');
    var swatches = opts.swatches
      || (root.getAttribute('data-color-swatches') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    if (!swatches.length) swatches = COLOR_DEFAULT_SWATCHES;
    var label = opts.label || root.getAttribute('data-color-label') || 'Choose color';

    var rgb = colorParse(field.value) || { r: 0, g: 0, b: 0, a: 1 };
    var hsv = rgbToHsv(rgb);
    var alpha = rgb.a;

    root.classList.add('color-picker');

    /* trigger: a swatch button that reports the current value */
    var trigger = el('button', 'color-swatch-btn');
    trigger.type = 'button';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-label', label);
    var triggerFill = el('span', 'color-swatch-fill');
    trigger.appendChild(triggerFill);
    root.insertBefore(trigger, field);

    var panel = el('div', 'color-panel hidden');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', label);
    trigger.setAttribute('aria-controls', ensureId(panel, 'wz-color'));
    popupInit(panel);

    /* saturation / brightness area */
    var area = el('div', 'color-area');
    area.tabIndex = 0;
    area.setAttribute('role', 'group');
    area.setAttribute('aria-label', 'Saturation and brightness. Use the arrow keys to adjust.');
    var areaThumb = el('span', 'color-area-thumb');
    area.appendChild(areaThumb);
    panel.appendChild(area);

    /* hue and alpha are native range inputs, so they are accessible as-is */
    var sliders = el('div', 'color-sliders');
    var hue = el('input', 'color-hue');
    hue.type = 'range';
    hue.min = '0';
    hue.max = '360';
    hue.step = '1';
    hue.setAttribute('aria-label', 'Hue');
    sliders.appendChild(hue);
    var alphaInput = null;
    if (useAlpha) {
      alphaInput = el('input', 'color-alpha');
      alphaInput.type = 'range';
      alphaInput.min = '0';
      alphaInput.max = '100';
      alphaInput.step = '1';
      alphaInput.setAttribute('aria-label', 'Opacity');
      sliders.appendChild(alphaInput);
    }
    panel.appendChild(sliders);

    /* hex field — the canonical way in for keyboard and screen readers */
    var fields = el('div', 'color-fields');
    var hexInput = el('input', 'form-input color-hex');
    hexInput.type = 'text';
    hexInput.spellcheck = false;
    hexInput.setAttribute('aria-label', 'Hex color value');
    fields.appendChild(hexInput);
    if (window.EyeDropper) {
      var dropper = el('button', 'btn btn-secondary btn-sm color-dropper');
      dropper.type = 'button';
      dropper.setAttribute('aria-label', 'Pick a color from the screen');
      dropper.addEventListener('click', function () {
        new window.EyeDropper().open().then(function (result) {
          var picked = colorParse(result.sRGBColor);
          if (picked) { setRgb(picked, true); }
        }).catch(function () { /* dismissed */ });
      });
      fields.appendChild(dropper);
    }
    panel.appendChild(fields);

    /* presets */
    if (swatches.length) {
      var list = el('div', 'color-swatches');
      list.setAttribute('role', 'group');
      list.setAttribute('aria-label', 'Preset colors');
      swatches.forEach(function (hex) {
        var swatch = el('button', 'color-swatch');
        swatch.type = 'button';
        swatch.style.setProperty('--swatch', hex);
        swatch.setAttribute('aria-label', hex);
        swatch.addEventListener('click', function () {
          var parsed = colorParse(hex);
          if (parsed) setRgb(parsed, true);
        });
        list.appendChild(swatch);
      });
      panel.appendChild(list);
    }

    /* data-color-contrast="#ffffff": the chosen color's contrast against
       that background, shown under the swatches and announced with it */
    var against = colorParse(opts.contrast || root.getAttribute('data-color-contrast'));
    var contrastLine = null;
    if (against) {
      contrastLine = el('p', 'color-contrast');
      panel.appendChild(contrastLine);
    }
    function luminance(c) {
      return [c.r, c.g, c.b].map(function (v) {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      }).reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
    }
    function contrastText(c) {
      var a = luminance(c);
      var b = luminance(against);
      var ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      var shown = Math.floor(ratio * 10) / 10;
      var verdict = ratio >= 7 ? 'passes AAA for text'
        : ratio >= 4.5 ? 'passes AA for text'
        : ratio >= 3 ? 'passes AA for large text and controls only'
        : 'fails AA';
      return shown + ':1 against ' + colorToHex(against, false) + ', ' + verdict;
    }

    /* what the color is, announced politely for the area's keyboard use */
    var status = el('div', 'sr-only');
    status.setAttribute('role', 'status');
    panel.appendChild(status);
    root.appendChild(panel);

    /* the swatch is disabled with a disabled or read-only field */
    watchLock(root, field, function () {
      trigger.disabled = field.disabled || field.readOnly;
      if (trigger.disabled) close(false);
    });

    function current() {
      var out = hsvToRgb(hsv.h, hsv.s, hsv.v);
      out.a = alpha;
      return out;
    }

    function paint(silent) {
      var out = current();
      var hex = colorToHex(out, useAlpha);
      area.style.setProperty('--hue', hsv.h);
      areaThumb.style.left = (hsv.s * 100) + '%';
      areaThumb.style.top = ((1 - hsv.v) * 100) + '%';
      areaThumb.style.setProperty('--swatch', colorToHex(out, false));
      hue.value = String(Math.round(hsv.h));
      if (alphaInput) alphaInput.value = String(Math.round(alpha * 100));
      panel.style.setProperty('--color-current', colorToHex(out, false));
      triggerFill.style.setProperty('--swatch', hex);
      triggerFill.style.opacity = String(alpha);
      trigger.setAttribute('aria-label', label + ': ' + hex);
      if (document.activeElement !== hexInput) hexInput.value = hex;
      if (field.value !== hex) {
        field.value = hex;
        if (!silent) {
          field.dispatchEvent(new Event('input', { bubbles: true }));
          field.dispatchEvent(new Event('change', { bubbles: true }));
          root.dispatchEvent(new CustomEvent('webzicon:color-change', {
            bubbles: true, detail: { value: hex, rgb: out, alpha: alpha },
          }));
        }
      }
      var said = hex;
      if (contrastLine) {
        contrastLine.textContent = contrastText(out);
        said += ', ' + contrastLine.textContent;
      }
      status.textContent = said;
    }

    function setRgb(next, emit) {
      hsv = rgbToHsv(next);
      alpha = next.a === undefined ? alpha : next.a;
      paint(!emit);
    }

    /* pointer + keyboard on the saturation/brightness area */
    function pointToHsv(e) {
      var box = area.getBoundingClientRect();
      hsv.s = clamp01((e.clientX - box.left) / box.width);
      hsv.v = 1 - clamp01((e.clientY - box.top) / box.height);
      paint();
    }
    area.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      area.focus();
      area.setAttribute('data-dragging', '');
      try { area.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ }
      pointToHsv(e);
    });
    area.addEventListener('pointermove', function (e) {
      if (area.hasAttribute('data-dragging')) pointToHsv(e);
    });
    ['pointerup', 'pointercancel'].forEach(function (type) {
      area.addEventListener(type, function () { area.removeAttribute('data-dragging'); });
    });
    area.addEventListener('keydown', function (e) {
      var step = e.shiftKey ? 0.1 : 0.01;
      if (e.key === 'ArrowRight') { hsv.s = clamp01(hsv.s + step); }
      else if (e.key === 'ArrowLeft') { hsv.s = clamp01(hsv.s - step); }
      else if (e.key === 'ArrowUp') { hsv.v = clamp01(hsv.v + step); }
      else if (e.key === 'ArrowDown') { hsv.v = clamp01(hsv.v - step); }
      else if (e.key === 'Home') { hsv.s = 0; }
      else if (e.key === 'End') { hsv.s = 1; }
      else return;
      e.preventDefault();
      paint();
    });

    hue.addEventListener('input', function () { hsv.h = parseFloat(hue.value); paint(); });
    if (alphaInput) {
      alphaInput.addEventListener('input', function () { alpha = parseFloat(alphaInput.value) / 100; paint(); });
    }
    hexInput.addEventListener('input', function () {
      var parsed = colorParse(hexInput.value);
      if (parsed) setRgb(parsed, true);
    });
    /* a typed color that cannot be read marks the field invalid (once the
       person has left it, so typing is not interrupted) and the swatch
       keeps the last good color; a readable one clears the mark at once */
    var markedBad = false;
    function markField(bad) {
      if (bad === markedBad) return;
      markedBad = bad;
      if (bad) field.setAttribute('aria-invalid', 'true');
      else field.removeAttribute('aria-invalid');
    }
    field.addEventListener('input', function () {
      if (document.activeElement === field) {
        var parsed = colorParse(field.value);
        if (parsed) { hsv = rgbToHsv(parsed); alpha = parsed.a; paint(true); markField(false); }
      }
    });
    field.addEventListener('change', function () {
      markField(field.value.trim() !== '' && !colorParse(field.value));
    });

    function open() {
      if (trigger.disabled) return;
      panel.classList.remove('hidden');
      popupShow(panel, root, { away: function () { close(false); }, returnTo: trigger });
      trigger.setAttribute('aria-expanded', 'true');
      area.focus();
    }
    function close(refocus) {
      if (panel.classList.contains('hidden')) return;
      popupHide(panel);
      panel.classList.add('hidden');
      trigger.setAttribute('aria-expanded', 'false');
      if (refocus) trigger.focus();
    }

    trigger.addEventListener('click', function () {
      panel.classList.contains('hidden') ? open() : close(false);
    });
    root.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !panel.classList.contains('hidden')) {
        e.preventDefault();
        e.stopPropagation();
        close(true);
      }
    });
    root.addEventListener('focusout', function (e) {
      if (!panel.classList.contains('hidden') && focusLeft(root, e)) close(false);
    });
    listen(root, document, 'click', function (e) {
      if (!root.contains(e.target)) close(false);
    });

    paint(true);

    root.wzColor = {
      element: root,
      get: function () { return colorToHex(current(), useAlpha); },
      set: function (value) {
        var parsed = colorParse(value);
        if (parsed) setRgb(parsed, true);
      },
      open: open,
      close: close,
    };
    return root.wzColor;
  }

  /* ==========  RATING  ========== */
  /* <fieldset class="rating" data-rating>
       <legend class="form-label">Rate this</legend>
       <label class="rating-star"><input type="radio" name="q" value="1">
         <span class="sr-only">1 star</span></label> …five of them…
     </fieldset>
     Real radios do the work: keyboard, screen readers and form submission
     come from the browser, and the group still works with no JavaScript.
     The library only tracks the value and the hover preview so the stars
     can fill. Read-only display: <div class="rating rating-readonly"
     data-value="4" role="img" aria-label="4 out of 5"> with plain spans.
     Fires webzicon:rating-change with detail.value. */

  /* A read-only rating shows halves: data-value="3.5" draws three and a
     half stars in the stylesheet alone, and the script rounds any other
     decimal (3.7, "4.0") to the nearest half within 0 to 5. */
  function initRatingDisplay(root) {
    var v = parseFloat(root.getAttribute('data-value'));
    if (isNaN(v)) return;
    var half = String(Math.max(0, Math.min(5, Math.round(v * 2) / 2)));
    if (root.getAttribute('data-value') !== half) root.setAttribute('data-value', half);
  }

  /* data-rating-clearable: clicking the chosen star again, or Delete or
     Backspace on a star, takes the rating back. data-rating-labels gives a
     word per star ("Poor,Fair,Good,Very good,Excellent"): the word for the
     previewed or chosen star shows beside the stars, and each star's name
     ends with its word, so a screen reader hears it too. */
  function initRating(root) {
    if (root.hasAttribute('data-wz-ready')) return;
    root.setAttribute('data-wz-ready', '');
    var radios = Array.prototype.slice.call(root.querySelectorAll('input[type="radio"]'));
    if (!radios.length) return;
    var clearable = root.hasAttribute('data-rating-clearable');
    var words = root.hasAttribute('data-rating-labels')
      ? root.getAttribute('data-rating-labels').split(',').map(function (w) { return w.trim(); }) : null;
    var word = null;
    if (words) {
      word = el('span', 'rating-word');
      word.setAttribute('aria-hidden', 'true');
      root.appendChild(word);
      radios.forEach(function (r, i) {
        var name = r.closest('.rating-star') && r.closest('.rating-star').querySelector('.sr-only');
        if (name && words[i] && name.textContent.indexOf(words[i]) === -1) name.textContent += ', ' + words[i];
      });
    }
    function say(v) {
      if (!word) return;
      var n = parseInt(v, 10);
      word.textContent = n ? n + ' of ' + radios.length + ': ' + (words[n - 1] || '') : '';
    }

    function sync() {
      var checked = radios.filter(function (r) { return r.checked; })[0];
      root.setAttribute('data-value', checked ? checked.value : '0');
      if (!root.hasAttribute('data-hover')) say(root.getAttribute('data-value'));
    }
    function changed() {
      sync();
      root.dispatchEvent(new CustomEvent('webzicon:rating-change', {
        bubbles: true, detail: { value: parseFloat(root.getAttribute('data-value')) },
      }));
    }
    function clear() {
      radios.forEach(function (r) { r.checked = false; });
      changed();
      announceCopy('Rating cleared');
    }

    root.addEventListener('change', changed);

    /* hover and keyboard focus preview the value without committing it;
       a disabled rating previews nothing */
    function preview(v) {
      if (root.disabled) return;
      root.setAttribute('data-hover', v);
      say(v);
    }
    function unpreview() {
      root.removeAttribute('data-hover');
      say(root.getAttribute('data-value'));
    }
    radios.forEach(function (radio) {
      var star = radio.closest('.rating-star');
      if (!star) return;
      var wasChecked = false;
      star.addEventListener('mouseenter', function () { preview(radio.value); });
      radio.addEventListener('focus', function () { preview(radio.value); });
      radio.addEventListener('blur', unpreview);
      if (!clearable) return;
      star.addEventListener('pointerdown', function () { wasChecked = radio.checked; });
      radio.addEventListener('click', function () {
        if (wasChecked) { wasChecked = false; clear(); }
      });
      radio.addEventListener('keydown', function (e) {
        if ((e.key === 'Delete' || e.key === 'Backspace') && radios.some(function (r) { return r.checked; })) {
          e.preventDefault();
          clear();
        }
      });
    });
    root.addEventListener('mouseleave', unpreview);

    sync();
  }

  /* ==========  PIN / ONE-TIME CODE INPUT  ========== */
  /* <div class="pin-input" data-pin="6" data-pin-name="code"
          data-pin-label="Verification code"></div>
     Builds one box per character with the SMS autofill hint on the first,
     moves between them as you type or delete, spreads a pasted code across
     all of them, and keeps the whole value in a hidden field so the form
     submits one string. data-pin-type="text" allows letters.
     Fires webzicon:pin-change and webzicon:pin-complete. */

  function initPinInput(root) {
    if (root.hasAttribute('data-wz-ready')) return;
    root.setAttribute('data-wz-ready', '');
    var length = parseInt(root.getAttribute('data-pin'), 10) || 6;
    var numeric = root.getAttribute('data-pin-type') !== 'text';
    var label = root.getAttribute('data-pin-label') || 'Verification code';
    /* data-pin-mask hides a PIN someone chose; data-pin-group="3" leaves a
       gap after every third box (the value stays one string) */
    var masked = root.hasAttribute('data-pin-mask');
    var group = parseInt(root.getAttribute('data-pin-group'), 10) || 0;

    root.setAttribute('role', 'group');
    /* data-pin-labelledby names the row by its visible label, so what a
       screen reader says matches what is on screen */
    if (root.hasAttribute('data-pin-labelledby')) root.setAttribute('aria-labelledby', root.getAttribute('data-pin-labelledby'));
    else root.setAttribute('aria-label', label);

    var hidden = el('input');
    hidden.type = 'hidden';
    if (root.getAttribute('data-pin-name')) hidden.name = root.getAttribute('data-pin-name');
    root.appendChild(hidden);

    var boxes = [];
    function value() {
      return boxes.map(function (b) { return b.value; }).join('');
    }
    function publish() {
      var code = value();
      hidden.value = code;
      root.setAttribute('data-complete', code.length === length ? 'true' : 'false');
      root.dispatchEvent(new CustomEvent('webzicon:pin-change', {
        bubbles: true, detail: { value: code, complete: code.length === length },
      }));
      if (code.length === length) {
        root.dispatchEvent(new CustomEvent('webzicon:pin-complete', {
          bubbles: true, detail: { value: code },
        }));
      }
    }

    function fill(text, from) {
      var chars = String(text).replace(numeric ? /\D/g : /\s/g, '').split('');
      var at = from;
      while (chars.length && at < length) {
        boxes[at].value = chars.shift().slice(0, 1);
        at++;
      }
      boxes[Math.min(at, length - 1)].focus();
      publish();
    }

    for (var i = 0; i < length; i++) {
      var box = el('input', 'pin-box' + (group && (i + 1) % group === 0 && i < length - 1 ? ' pin-box-gap' : ''));
      box.type = masked ? 'password' : 'text';
      box.maxLength = 1;
      box.autocomplete = i === 0 && !masked ? 'one-time-code' : 'off';
      if (numeric) {
        box.inputMode = 'numeric';
        box.pattern = '[0-9]*';
      }
      box.setAttribute('aria-label', 'Character ' + (i + 1) + ' of ' + length);
      root.appendChild(box);
      boxes.push(box);
    }

    boxes.forEach(function (box, index) {
      box.addEventListener('input', function () {
        var typed = box.value;
        if (numeric) box.value = typed.replace(/\D/g, '').slice(0, 1);
        else box.value = typed.slice(0, 1);
        if (box.value && index < length - 1) boxes[index + 1].focus();
        publish();
      });
      box.addEventListener('keydown', function (e) {
        if (e.key === 'Backspace' && !box.value && index > 0) {
          e.preventDefault();
          boxes[index - 1].value = '';
          boxes[index - 1].focus();
          publish();
        } else if (e.key === 'ArrowLeft' && index > 0) {
          e.preventDefault();
          boxes[index - 1].focus();
        } else if (e.key === 'ArrowRight' && index < length - 1) {
          e.preventDefault();
          boxes[index + 1].focus();
        }
      });
      box.addEventListener('paste', function (e) {
        e.preventDefault();
        fill((e.clipboardData || window.clipboardData).getData('text'), index);
      });
      box.addEventListener('focus', function () { box.select(); });
    });

    /* data-pin-disabled disables every box, and data-pin-invalid marks
       every box invalid (aria-invalid belongs on the boxes, not the
       group); both follow the attribute if it changes later */
    function syncState() {
      var off = root.hasAttribute('data-pin-disabled');
      var bad = root.hasAttribute('data-pin-invalid');
      boxes.forEach(function (b) {
        b.disabled = off;
        if (bad) b.setAttribute('aria-invalid', 'true');
        else b.removeAttribute('aria-invalid');
      });
    }
    syncState();
    if (window.MutationObserver) {
      var stateWatch = new MutationObserver(syncState);
      stateWatch.observe(root, { attributes: true, attributeFilter: ['data-pin-disabled', 'data-pin-invalid'] });
      onDestroy(root, function () { stateWatch.disconnect(); });
    }

    root.wzPin = {
      element: root,
      get: value,
      set: function (text) {
        boxes.forEach(function (b) { b.value = ''; });
        fill(text, 0);
      },
      clear: function () {
        boxes.forEach(function (b) { b.value = ''; });
        boxes[0].focus();
        publish();
      },
      disable: function () { root.setAttribute('data-pin-disabled', ''); syncState(); },
      enable: function () { root.removeAttribute('data-pin-disabled'); syncState(); },
      invalid: function (on) {
        if (on === false) root.removeAttribute('data-pin-invalid');
        else root.setAttribute('data-pin-invalid', '');
        syncState();
      },
    };
    publish();
    return root.wzPin;
  }

  /* ==========  TOOLBAR  ========== */
  /* <div class="toolbar" data-toolbar aria-label="Formatting">
       <div class="toolbar-group">…buttons…</div>
       <div class="toolbar-separator"></div>
       …
     </div>
     The APG toolbar pattern: one tab stop for the whole strip, arrow keys
     between controls, Home/End to the ends. Text fields inside keep their
     own arrow keys — only the toolbar's cross-axis arrows move focus past
     them. data-toolbar="vertical" swaps the axis. */

  function toolbarItems(bar) {
    return Array.prototype.filter.call(
      bar.querySelectorAll('button, [href], input:not([type="hidden"]), select, textarea, [tabindex]'),
      function (node) {
        return !node.disabled && node.getAttribute('aria-disabled') !== 'true'
          /* an open popover, menu or list keeps its own arrow keys */
          && node.offsetParent !== null && !node.closest('[popover], .dropdown-menu, [role="menu"], [role="listbox"]');
      }
    );
  }

  function initToolbar(bar) {
    if (bar.hasAttribute('data-wz-ready')) return;
    bar.setAttribute('data-wz-ready', '');
    var vertical = bar.getAttribute('data-toolbar') === 'vertical';
    bar.setAttribute('role', 'toolbar');
    if (vertical) bar.setAttribute('aria-orientation', 'vertical');
    bar.querySelectorAll('.toolbar-separator').forEach(function (sep) {
      sep.setAttribute('role', 'separator');
      sep.setAttribute('aria-orientation', vertical ? 'horizontal' : 'vertical');
    });

    function refresh(active) {
      var items = toolbarItems(bar);
      if (!items.length) return items;
      var current = items.indexOf(active);
      if (current === -1) {
        current = items.findIndex(function (i) { return i.tabIndex === 0; });
        if (current === -1) current = 0;
      }
      items.forEach(function (item, i) { item.tabIndex = i === current ? 0 : -1; });
      return items;
    }

    refresh(null);

    bar.addEventListener('keydown', function (e) {
      var items = toolbarItems(bar);
      var index = items.indexOf(document.activeElement);
      if (index === -1) return;
      var next = e.key === (vertical ? 'ArrowDown' : 'ArrowRight');
      var prev = e.key === (vertical ? 'ArrowUp' : 'ArrowLeft');
      /* a text field keeps the arrows that move its caret */
      var editing = /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)
        && !/^(checkbox|radio|button|color|range)$/.test(document.activeElement.type);
      if (editing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !vertical) return;
      if (editing && (e.key === 'Home' || e.key === 'End')) return;

      if (next) { e.preventDefault(); items[(index + 1) % items.length].focus(); }
      else if (prev) { e.preventDefault(); items[(index - 1 + items.length) % items.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
      else return;
      refresh(document.activeElement);
    });

    bar.addEventListener('focusin', function (e) {
      if (toolbarItems(bar).indexOf(e.target) !== -1) refresh(e.target);
    });
  }

  /* ==========  FLIP CARD  ========== */
  /* <div class="flip-card" data-flip>
       <div class="flip-card-face flip-card-front">…</div>
       <div class="flip-card-face flip-card-back">…</div>
     </div>
     The two faces are moved into a .flip-card-inner wrapper, which is what
     rotates — the whole card turns as one object over --flip-duration
     (500ms by default), and because both faces share one grid cell the
     taller of them sizes the card with no height declared. A button is
     added to turn it, outside the rotating wrapper so it stays put.
     data-flip="hover" also turns the card on pointer hover, and
     data-flip="click" on a click anywhere on it. Both are pointer
     conveniences layered on top of the button, which stays the real control
     -- neither hovering nor clicking a div is reachable from a keyboard, so
     removing the button would leave the back face unreadable without a
     mouse. The hidden face is made inert, so nothing on it can be tabbed
     into or read out while it is turned away. Reduced motion swaps the
     rotation for a cross-fade. */

  function initFlipCard(card) {
    if (card.hasAttribute('data-wz-ready')) return;
    card.setAttribute('data-wz-ready', '');
    var faces = card.querySelectorAll('.flip-card-face');
    if (faces.length < 2) return;
    var front = faces[0];
    var back = faces[1];
    var flipped = card.classList.contains('is-flipped');

    /* The card turns as one solid object, so the two faces move into a
       rotating wrapper. Authors do not have to write it: both faces land in
       a single grid cell there, which is what lets the taller one size the
       card instead of a height being declared up front. */
    var inner = card.querySelector('.flip-card-inner');
    if (!inner) {
      inner = el('div', 'flip-card-inner');
      front.parentNode.insertBefore(inner, front);
      inner.appendChild(front);
      inner.appendChild(back);
    }

    var btn = card.querySelector('.flip-card-toggle');
    if (!btn) {
      btn = el('button', 'flip-card-toggle');
      btn.type = 'button';
      card.appendChild(btn);
    }
    btn.setAttribute('aria-expanded', flipped ? 'true' : 'false');
    btn.setAttribute('aria-controls', ensureId(back, 'wz-flip-back'));
    if (!btn.getAttribute('aria-label')) {
      btn.setAttribute('aria-label', card.getAttribute('data-flip-label') || 'Turn card over');
    }

    function apply() {
      card.classList.toggle('is-flipped', flipped);
      btn.setAttribute('aria-expanded', flipped ? 'true' : 'false');
      /* the face turned away must not be focusable or readable */
      if ('inert' in HTMLElement.prototype) {
        front.inert = flipped;
        back.inert = !flipped;
      }
      front.setAttribute('aria-hidden', flipped ? 'true' : 'false');
      back.setAttribute('aria-hidden', flipped ? 'false' : 'true');
      card.dispatchEvent(new CustomEvent('webzicon:flip-change', {
        bubbles: true, detail: { flipped: flipped },
      }));
    }

    btn.addEventListener('click', function () { flipped = !flipped; apply(); });

    var mode = card.getAttribute('data-flip');

    if (mode === 'hover') {
      card.addEventListener('mouseenter', function () { if (!flipped) { flipped = true; apply(); } });
      card.addEventListener('mouseleave', function () { if (flipped) { flipped = false; apply(); } });
    }

    if (mode === 'click') {
      card.addEventListener('click', function (e) {
        /* Anything the reader could have meant to operate wins over the
           turn: a link on the face should follow, and the toggle button
           already handles its own click -- letting it bubble here would
           turn the card twice and land it back where it started. */
        if (e.target.closest('a[href], button, input, select, textarea, label, summary, [tabindex]')) return;
        /* A drag that selected text is not a click on the card. Turning it
           away mid-selection loses what the reader just highlighted. */
        var sel = window.getSelection && window.getSelection();
        if (sel && !sel.isCollapsed && sel.anchorNode && card.contains(sel.anchorNode)) return;
        flipped = !flipped;
        apply();
      });
    }

    apply();
    card.wzFlip = {
      element: card,
      flip: function () { flipped = !flipped; apply(); },
      isFlipped: function () { return flipped; },
    };
  }

  /* ==========  DRAG AND DROP (sortable lists)  ========== */
  /* <ul data-drag-list="board"> lets people drag its items: to a new place in
     the list, or into any other list with the same name (the columns of a
     board). An unnamed list only reorders itself.
       - The whole item is the grip, unless it holds a [data-drag-handle];
         then only the handle is. Buttons, fields and menus inside an item
         keep working, and a link (a card's stretched title) still opens on a
         plain click, because a mouse drag starts only after a few pixels.
       - A finger presses and holds an item for a moment to lift it, so a
         swipe still scrolls the page or a board's strip of columns; a handle
         lifts at once.
       - A handle that is a button also drags from the keyboard: Space or
         Enter picks the item up, the arrow keys move it (Left and Right to
         the neighboring list), Space or Enter drops it, and Escape or leaving
         the handle puts it back. Each step is announced.
       - Near the edge of a scrolling area (the columns' strip, the page)
         the area scrolls. Items with .hidden or [data-drag-ignore] stay put.
     Before an item moves into a list other than its own, webzicon:drag-enter
     asks once per drag; cancel it to keep the item out of that list, which
     is then never outlined. A drop fires webzicon:drag-drop on the item,
     which an app cancels with preventDefault() to send the item back (when
     its server says no, say);
     webzicon:drag-start can be canceled too, and webzicon:drag-end always
     follows. The other items slide aside, instantly under reduced motion.
     Dragging must never be the only way to move something (WCAG 2.5.7):
     keep a menu or buttons that do the same. */

  var dragNow = null; /* the drag in progress; there is only ever one */
  var dragLive = null;

  function dragAnnounce(text) {
    if (!dragLive) return;
    dragLive.textContent = '';
    setTimeout(function () { dragLive.textContent = text; }, 50);
  }

  /* the items that take part: children that are shown and not held in place */
  function dragItems(list) {
    return Array.prototype.filter.call(list.children, function (c) {
      return !c.classList.contains('hidden') && !c.hasAttribute('data-drag-ignore');
    });
  }

  function dragGroup(list) {
    var name = list.getAttribute('data-drag-list');
    if (!name) return [list];
    return Array.prototype.filter.call(document.querySelectorAll('[data-drag-list]'), function (l) {
      return l.getAttribute('data-drag-list') === name;
    });
  }

  /* what a list and an item are called, for the announcements: the list's
     aria-label, or the heading that names it or its column; the item's
     data-drag-label, or its first heading, link or title (.list-group-title,
     .card-title), or else its text without its buttons */
  function dragListName(list) {
    var label = list.getAttribute('aria-label');
    if (label) return label;
    var holder = list.closest('[aria-labelledby]');
    var heading = holder && document.getElementById(holder.getAttribute('aria-labelledby').split(/\s+/)[0]);
    return heading ? heading.textContent.replace(/\s+/g, ' ').trim() : '';
  }
  function dragItemName(item) {
    var label = item.getAttribute('data-drag-label');
    if (label) return label;
    var named = item.querySelector('h1, h2, h3, h4, h5, h6, a[href], [class*="title"]');
    if (!named) {
      /* the item's own words, without its buttons' */
      named = item.cloneNode(true);
      named.querySelectorAll('button, input, select, textarea, [aria-hidden="true"]').forEach(function (n) { n.remove(); });
    }
    return named.textContent.replace(/\s+/g, ' ').trim().slice(0, 80);
  }
  function dragWhere(item) {
    var list = item.parentNode;
    var items = dragItems(list);
    var name = dragListName(list);
    return 'position ' + (items.indexOf(item) + 1) + ' of ' + items.length + (name ? ' in ' + name : '');
  }

  /* the list a point is over: the list itself, or the one list inside the
     column (or other box) the point is in, so an empty column still takes a
     drop. A box holding several lists of the group is not a target. */
  function dragListAt(x, y, group) {
    for (var el = document.elementFromPoint(x, y); el && el !== document.body; el = el.parentElement) {
      var inside = group.filter(function (l) { return el.contains(l); });
      if (inside.length === 1) return inside[0];
      if (inside.length > 1) return null;
    }
    return null;
  }

  /* the node the item goes before for a point in a list (null: the end). In
     a list that sets items side by side (a wide board column), the point's
     side of the nearest item decides; in a single column, its half. */
  function dragSlot(list, item, x, y) {
    /* over its own place it stays: in a grid the nearest other item can be
       the one in the row below, which would move it to the end of the row */
    if (item.parentNode === list) {
      var own = item.getBoundingClientRect();
      if (x >= own.left && x <= own.right && y >= own.top && y <= own.bottom) return item;
    }
    var near = null;
    var nearest = Infinity;
    var rects = [];
    dragItems(list).forEach(function (c) {
      if (c === item) return;
      var r = c.getBoundingClientRect();
      rects.push(r);
      var d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
      if (d < nearest) { nearest = d; near = { el: c, r: r }; }
    });
    if (!near) return null;
    var r = near.r;
    var row = rects.some(function (o) { return o !== r && o.top < r.bottom && o.bottom > r.top; });
    var before = y < r.top || (y <= r.bottom && (row ? x < r.left + r.width / 2 : y < r.top + r.height / 2));
    return before ? near.el : near.el.nextElementSibling;
  }

  /* make a change and slide the other items from where they were */
  function dragShift(lists, skip, change) {
    var still = motionReduced();
    var was = new Map();
    if (!still) {
      lists.forEach(function (l) {
        dragItems(l).forEach(function (c) { if (c !== skip) was.set(c, c.getBoundingClientRect()); });
      });
    }
    change();
    if (still) return 0;
    var timing = dragTiming();
    was.forEach(function (r, c) {
      var now = c.getBoundingClientRect();
      var dx = r.left - now.left;
      var dy = r.top - now.top;
      if ((dx || dy) && c.animate) {
        c.animate([{ transform: 'translate(' + dx + 'px, ' + dy + 'px)' }, { transform: 'none' }], timing);
      }
    });
    return timing.duration;
  }
  function dragTiming() {
    var style = getComputedStyle(document.documentElement);
    return {
      duration: parseFloat(style.getPropertyValue('--duration-base')) || 200,
      easing: style.getPropertyValue('--ease-out').trim() || 'ease-out',
    };
  }

  /* scroll an area whose edge the pointer is near, or just past (sideways
     only while the pointer is level with the area, and up or down only while
     it is above or below it); true when it moved */
  function dragEdge(el, r, x, y, sideways, upDown) {
    var zone = 48;
    var left = el.scrollLeft;
    var top = el.scrollTop;
    function step(d) { return Math.ceil(((zone - Math.max(d, 0)) / zone) * 16); }
    if (sideways && el.scrollWidth > el.clientWidth && y >= r.top && y <= r.bottom && x > r.left - zone && x < r.right + zone) {
      if (x - r.left < zone) el.scrollLeft -= step(x - r.left);
      else if (r.right - x < zone) el.scrollLeft += step(r.right - x);
    }
    if (upDown && el.scrollHeight > el.clientHeight && x >= r.left && x <= r.right && y > r.top - zone && y < r.bottom + zone) {
      if (y - r.top < zone) el.scrollTop -= step(y - r.top);
      else if (r.bottom - y < zone) el.scrollTop += step(r.bottom - y);
    }
    return el.scrollLeft !== left || el.scrollTop !== top;
  }

  function initDragList(list) {
    if (list.hasAttribute('data-wz-ready')) return;
    list.setAttribute('data-wz-ready', '');

    if (!dragLive) {
      dragLive = document.createElement('div');
      dragLive.className = 'sr-only';
      dragLive.setAttribute('role', 'status');
      document.body.appendChild(dragLive);
    }
    var help = document.getElementById('wz-drag-help');
    if (!help) {
      help = document.createElement('span');
      help.id = 'wz-drag-help';
      help.className = 'sr-only';
      help.textContent = 'Press Space to pick up, the arrow keys to move, Space to drop, Escape to cancel.';
      document.body.appendChild(help);
    }

    function itemOf(node) {
      for (; node && node !== list; node = node.parentNode) {
        if (node.parentNode === list) return dragItems(list).indexOf(node) === -1 ? null : node;
      }
      return null;
    }

    /* a link or image would start the browser's own drag */
    list.addEventListener('dragstart', function (e) { if (itemOf(e.target)) e.preventDefault(); });

    list.addEventListener('focusin', function (e) {
      var handle = e.target.closest && e.target.closest('[data-drag-handle]');
      if (handle && list.contains(handle)) describedByAdd(handle, 'wz-drag-help');
    });

    function start(item, keyboard) {
      var from = item.parentNode;
      var index = dragItems(from).indexOf(item);
      if (!item.dispatchEvent(new CustomEvent('webzicon:drag-start', { bubbles: true, cancelable: true, detail: { item: item, from: from, index: index } }))) return null;
      dragNow = {
        item: item, from: from, fromIndex: index, fromNext: item.nextSibling,
        group: dragGroup(from), keyboard: keyboard, wait: 0,
      };
      document.documentElement.classList.add('drag-active');
      return dragNow;
    }

    function over(target) {
      var d = dragNow;
      if (d.over === target) return;
      if (d.over) d.over.classList.remove('drag-over');
      d.over = target;
      if (target) target.classList.add('drag-over');
    }

    /* may the item go into this list? The list it came from always; any
       other is asked once per drag with webzicon:drag-enter, which the page
       cancels to keep the item out (a column that must stay shown, a list
       that is full). A refused list is never outlined and the item never
       moves into it, so nothing has to snap back on the drop. */
    function refusal(target) {
      return dragItemName(dragNow.item) + " can't go to " + dragListName(target) + '.';
    }
    function mayEnter(target) {
      var d = dragNow;
      if (target === d.from || target === d.item.parentNode) return true;
      if (!d.asked) d.asked = new Map();
      if (!d.asked.has(target)) {
        var ok = d.item.dispatchEvent(new CustomEvent('webzicon:drag-enter', {
          bubbles: true, cancelable: true, detail: { item: d.item, from: d.from, to: target },
        }));
        d.asked.set(target, ok);
        if (!ok && !d.keyboard) dragAnnounce(refusal(target));
      }
      return d.asked.get(target);
    }

    /* the pointer moved to x, y: carry the copy there and, when it is over a
       list of the group, move the item to the matching place */
    function follow(x, y) {
      var d = dragNow;
      d.x = x;
      d.y = y;
      d.ghost.style.transform = 'translate(' + (x - d.dx) + 'px, ' + (y - d.dy) + 'px)';
      var target = dragListAt(x, y, d.group);
      var refused = !!target && !mayEnter(target);
      if (refused) target = null;
      document.documentElement.classList.toggle('drag-refused', refused);
      over(target);
      if (!target) return;
      /* the others are still sliding: look again once they settle, so an
         item whose pointer has stopped still lands where the pointer rests */
      var wait = d.wait - Date.now();
      clearTimeout(d.again);
      if (wait > 0) {
        d.again = setTimeout(function () { if (dragNow === d) follow(d.x, d.y); }, wait);
        return;
      }
      var next = dragSlot(target, d.item, x, y);
      if (d.item.parentNode === target && (next === d.item || next === d.item.nextElementSibling)) return;
      var lists = d.item.parentNode === target ? [target] : [d.item.parentNode, target];
      var took = dragShift(lists, d.item, function () { target.insertBefore(d.item, next); });
      /* let the others finish sliding before measuring them again */
      d.wait = Date.now() + took;
    }

    /* the areas that scroll: those under the pointer and those around the
       item, so a pointer just past the edge of a board's strip of columns
       still scrolls it */
    function autoScroll() {
      var d = dragNow;
      if (!d || d.keyboard) return;
      var moved = false;
      var seen = [];
      [document.elementFromPoint(d.x, d.y), d.item.parentNode].forEach(function (el) {
        for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
          if (seen.indexOf(el) !== -1) continue;
          seen.push(el);
          var s = getComputedStyle(el);
          moved = dragEdge(el, el.getBoundingClientRect(), d.x, d.y, /auto|scroll/.test(s.overflowX), /auto|scroll/.test(s.overflowY)) || moved;
        }
      });
      var page = document.scrollingElement || document.documentElement;
      moved = dragEdge(page, { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }, d.x, d.y, true, true) || moved;
      if (moved) follow(d.x, d.y);
      d.frame = requestAnimationFrame(autoScroll);
    }

    function finish(cancel) {
      var d = dragNow;
      if (!d) return;
      dragNow = null;
      clearTimeout(d.again);
      document.documentElement.classList.remove('drag-refused');
      if (d.frame) cancelAnimationFrame(d.frame);
      var item = d.item;
      var to = item.parentNode;
      var index = dragItems(to).indexOf(item);
      var moved = to !== d.from || index !== d.fromIndex;
      var name = dragItemName(item);
      if (moved && !cancel) {
        cancel = !item.dispatchEvent(new CustomEvent('webzicon:drag-drop', {
          bubbles: true, cancelable: true,
          detail: { item: item, from: d.from, to: to, fromIndex: d.fromIndex, index: index },
        }));
      }
      if (moved && cancel) {
        var back = [d.from];
        if (to !== d.from) back.push(to);
        dragShift(back, d.keyboard ? null : item, function () {
          d.from.insertBefore(item, d.fromNext && d.fromNext.parentNode === d.from ? d.fromNext : null);
        });
      }
      if (d.over) d.over.classList.remove('drag-over');
      document.documentElement.classList.remove('drag-active');
      item.classList.remove('drag-source', 'drag-lifted');
      if (d.ghost) {
        /* settle: the item slides from where the copy was let go */
        var from = d.ghost.getBoundingClientRect();
        d.ghost.remove();
        var now = item.getBoundingClientRect();
        if (!motionReduced() && item.animate) {
          item.classList.add('drag-landing');
          var landing = item.animate([
            { transform: 'translate(' + (from.left - now.left) + 'px, ' + (from.top - now.top) + 'px)' },
            { transform: 'none' }], dragTiming());
          landing.onfinish = landing.oncancel = function () { item.classList.remove('drag-landing'); };
        }
      }
      if (d.handle && d.handle.isConnected) d.handle.focus({ preventScroll: true });
      dragAnnounce(cancel || !moved
        ? name + (moved ? ' went back to ' : ' stayed in ') + dragWhere(item) + '.'
        : 'Moved ' + name + ' to ' + dragWhere(item) + '.');
      item.dispatchEvent(new CustomEvent('webzicon:drag-end', { bubbles: true, detail: { item: item, dropped: moved && !cancel } }));
    }

    /* ----------  pointer: mouse, pen and touch  ---------- */
    list.addEventListener('pointerdown', function (e) {
      if (dragNow || e.button !== 0 || !e.isPrimary) return;
      var item = itemOf(e.target);
      if (!item) return;
      var handle = item.querySelector('[data-drag-handle]');
      var onHandle = !!handle && handle.contains(e.target);
      if (handle && !onHandle) return;
      var control = e.target.closest('button, input, select, textarea, label, summary, [contenteditable], [role="button"], .menu');
      if (!onHandle && control && item.contains(control)) return;

      var x0 = e.clientX;
      var y0 = e.clientY;
      var hold = e.pointerType === 'touch' && !onHandle;
      var timer = hold ? setTimeout(function () { timer = null; lift(x0, y0); }, 400) : null;

      function lift(x, y) {
        if (!start(item, false)) { done(); return; }
        var r = item.getBoundingClientRect();
        var ghost = item.cloneNode(true);
        ghost.removeAttribute('id');
        ghost.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id'); });
        ghost.classList.add('drag-ghost');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.style.width = r.width + 'px';
        ghost.style.height = r.height + 'px';
        /* a list row often has no background of its own (the list has it);
           the copy takes the nearest one so it does not float see-through */
        var bg = 'transparent';
        for (var el = item; el && /^(transparent|rgba\(0, 0, 0, 0\))$/.test(bg); el = el.parentElement) bg = getComputedStyle(el).backgroundColor;
        ghost.style.backgroundColor = bg;
        dragNow.ghost = ghost;
        dragNow.dx = x0 - r.left;
        dragNow.dy = y0 - r.top;
        document.body.appendChild(ghost);
        item.classList.add('drag-source');
        follow(x, y);
        dragNow.frame = requestAnimationFrame(autoScroll);
      }
      function move(ev) {
        if (ev.pointerId !== e.pointerId) return;
        if (!dragNow) {
          var dist = Math.hypot(ev.clientX - x0, ev.clientY - y0);
          if (hold) { if (dist > 8) done(); return; }
          if (dist < 6) return;
          lift(ev.clientX, ev.clientY);
          return;
        }
        if (dragNow.item === item) follow(ev.clientX, ev.clientY);
      }
      function up(ev) {
        if (ev.pointerId !== e.pointerId) return;
        var dragged = dragNow && dragNow.item === item;
        done();
        if (!dragged) return;
        finish(ev.type === 'pointercancel');
        /* the press ended on the card's link: do not open it */
        var swallow = function (c) { c.preventDefault(); c.stopPropagation(); };
        window.addEventListener('click', swallow, true);
        setTimeout(function () { window.removeEventListener('click', swallow, true); }, 0);
      }
      /* once lifted, a finger moves the item, not the page */
      function noScroll(ev) { if (dragNow && dragNow.item === item && ev.cancelable) ev.preventDefault(); }
      function noMenu(ev) { if (hold) ev.preventDefault(); }
      function done() {
        if (timer) clearTimeout(timer);
        timer = null;
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', up);
        document.removeEventListener('pointercancel', up);
        document.removeEventListener('touchmove', noScroll);
        document.removeEventListener('contextmenu', noMenu);
      }
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', up);
      document.addEventListener('pointercancel', up);
      document.addEventListener('touchmove', noScroll, { passive: false });
      document.addEventListener('contextmenu', noMenu);
    });

    /* ----------  keyboard: a handle that is a button  ---------- */
    function step(key) {
      var d = dragNow;
      var item = d.item;
      var here = item.parentNode;
      var items = dragItems(here);
      var at = items.indexOf(item);
      var lists = d.group.filter(function (l) { return !l.closest('.hidden'); });
      var li = lists.indexOf(here);
      var across = lists.length > 1 && (key === 'ArrowLeft' || key === 'ArrowRight');
      var target = here;
      var next;
      if (across) {
        target = lists[li + (key === 'ArrowLeft' ? -1 : 1)];
        if (!target) return;
        if (!mayEnter(target)) { dragAnnounce(refusal(target)); return; }
        var there = dragItems(target);
        next = there[Math.min(at, there.length)] || null;
      } else {
        var down = key === 'ArrowDown' || key === 'ArrowRight';
        if (key === 'Home') next = items[0];
        else if (key === 'End') next = null;
        else if (down) { if (at === items.length - 1) return; next = items[at + 1].nextElementSibling; }
        else { if (at === 0) return; next = items[at - 1]; }
        if (next === item) return;
      }
      d.moving = true;
      dragShift(target === here ? [here] : [here, target], null, function () { target.insertBefore(item, next); });
      d.handle.focus({ preventScroll: true });
      item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      d.moving = false;
      dragAnnounce(dragWhere(item) + '.');
    }

    list.addEventListener('keydown', function (e) {
      var handle = e.target.closest && e.target.closest('[data-drag-handle]');
      var item = handle && itemOf(handle);
      if (!item) return;
      var key = e.key;
      if (!dragNow) {
        if (key !== ' ' && key !== 'Enter') return;
        e.preventDefault();
        if (!start(item, true)) return;
        dragNow.handle = handle;
        item.classList.add('drag-lifted');
        dragAnnounce('Picked up ' + dragItemName(item) + ', ' + dragWhere(item) + '. Use the arrow keys to move it, Space to drop it, Escape to cancel.');
        return;
      }
      if (dragNow.item !== item || !dragNow.keyboard) return;
      if (key === ' ' || key === 'Enter') { e.preventDefault(); finish(false); }
      else if (key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(true); }
      else if (/^(Arrow(Up|Down|Left|Right)|Home|End)$/.test(key)) { e.preventDefault(); step(key); }
    });

    /* tabbing away from a lifted item puts it back */
    list.addEventListener('focusout', function (e) {
      if (!dragNow || !dragNow.keyboard || dragNow.moving || e.target !== dragNow.handle) return;
      setTimeout(function () {
        if (dragNow && dragNow.keyboard && document.activeElement !== dragNow.handle) finish(true);
      }, 0);
    });
  }

  /* ==========  BORDER BEAM (pointer following)  ========== */
  /* <div class="card beam beam-glow" data-beam-follow> turns the beam's light
     toward the pointer instead of sending it round the edge, and
     <hr class="divider divider-beam" data-beam-follow> moves a divider's
     light under it. On every pointer
     move (once per frame) the script sets two custom properties on the box,
     which the stylesheet turns into the light and its glow:
       --beam-aim    the pointer's direction from the box's center, an angle
                     that keeps counting past 360 so the light always takes
                     the short way round
       --beam-near   1 with the pointer on or beside the box, falling to 0
                     at the distance data-beam-follow gives (160 pixels when
                     it has no value)
       --beam-x      the pointer's place across the box, 0 at its left edge
                     and 1 at its right, which a divider beam follows
     A finger has no pointer to follow between taps, so touch is ignored and,
     on a screen without hover, the light rests at the top at full strength;
     under reduced motion the box keeps the still look. */
  function initBeamFollow(box) {
    if (box.hasAttribute('data-wz-ready')) return;
    box.setAttribute('data-wz-ready', '');
    var aim = null;
    var at = null;
    var frame = 0;
    /* a touch screen: the light rests at the top, at full strength */
    if (window.matchMedia && window.matchMedia('(hover: none)').matches) box.style.setProperty('--beam-near', '1');
    function update() {
      frame = 0;
      var r = box.getBoundingClientRect();
      var angle = (Math.atan2(at.y - (r.top + r.height / 2), at.x - (r.left + r.width / 2)) * 180) / Math.PI + 90;
      aim = aim === null ? angle : aim + ((((angle - aim) % 360) + 540) % 360) - 180;
      var away = Math.hypot(Math.max(r.left - at.x, 0, at.x - r.right), Math.max(r.top - at.y, 0, at.y - r.bottom));
      var reach = parseFloat(box.getAttribute('data-beam-follow')) || 160;
      box.style.setProperty('--beam-aim', aim.toFixed(1) + 'deg');
      box.style.setProperty('--beam-x', Math.min(1, Math.max(0, (at.x - r.left) / (r.width || 1))).toFixed(3));
      box.style.setProperty('--beam-near', Math.max(0, 1 - away / reach).toFixed(3));
    }
    listen(box, document, 'pointermove', function (e) {
      if (e.pointerType === 'touch' || motionReduced()) return;
      at = { x: e.clientX, y: e.clientY };
      if (!frame) frame = requestAnimationFrame(update);
    }, { passive: true });
    /* the pointer left the window: the light dims where it was */
    listen(box, document.documentElement, 'pointerleave', function () {
      box.style.setProperty('--beam-near', '0');
    });
  }

  /* ==========  LIFECYCLE: destroy / observe  ========== */
  /* The contract a DOM-owning framework needs (JS-01):
       init(root)      initializes root and everything inside it; calling it
                       again is a no-op for nodes already initialized
       destroy(root)   undoes shared-target listeners, observers and timers
                       for root and everything inside it, and clears the
                       initialized markers so the nodes count as fresh markup
       observe(root)   watches root with a MutationObserver and calls init on
                       added subtrees and destroy on removed ones — one call
                       at startup covers a whole single-page application
     destroy does not restore markup a component restructured (a sortable
     header's button, a built table of contents); replace the node rather
     than re-initializing it when that matters. */
  var ALT_MARKERS = ['data-wz-expandable', 'data-wz-rownav', 'data-wz-selectable', 'data-wz-resizable', 'data-wz-virtual', 'data-wz-sortable'];

  function destroyOne(el) {
    var list = cleanups && cleanups.get(el);
    if (list) {
      cleanups.delete(el);
      list.forEach(function (fn) { try { fn(); } catch (err) { /* keep going */ } });
    }
    /* instance APIs hung on the element (el.wzToc, el.wzSplitter, ...) may
       carry their own destroy or an observer with disconnect */
    Object.keys(el).forEach(function (k) {
      if (!/^wz[A-Z]/.test(k)) return;
      var v = el[k];
      try {
        if (v && typeof v.destroy === 'function') v.destroy();
        else if (v && typeof v.disconnect === 'function') v.disconnect();
      } catch (err) { /* keep going */ }
      try { delete el[k]; } catch (err) { /* non-configurable: ignore */ }
    });
    el.removeAttribute('data-wz-ready');
    ALT_MARKERS.forEach(function (a) { el.removeAttribute(a); });
  }

  function destroy(root) {
    root = root || document;
    if (root.nodeType === 1 && (root.hasAttribute('data-wz-ready') || (cleanups && cleanups.has(root)))) destroyOne(root);
    Array.prototype.forEach.call(root.querySelectorAll('[data-wz-ready]'), destroyOne);
    return root;
  }

  var observers = typeof WeakMap === 'function' ? new WeakMap() : null;

  /* observe() first initializes what is already inside root, because a
     framework usually starts observing after it has rendered (or replaced
     prerendered markup), and those nodes would otherwise never be seen. */
  function observe(root) {
    root = root || document.body;
    if (!window.MutationObserver || !observers || observers.has(root)) return root;
    init(root);
    /* A framework that renders a table row by row adds hundreds of nodes, so
       each batch is handled cheaply: removals first (a moved node is torn down
       and set up again, as before), nodes inside another node of the same
       batch are left to their ancestor, and a node is initialized only when
       it or something inside it matches one of the hooks: two queries against
       the combined hook selector instead of one per hook. */
    var mo = new MutationObserver(function (records) {
      var removed = [];
      var added = [];
      records.forEach(function (r) {
        Array.prototype.forEach.call(r.removedNodes, function (n) { if (n.nodeType === 1) removed.push(n); });
        Array.prototype.forEach.call(r.addedNodes, function (n) { if (n.nodeType === 1) added.push(n); });
      });
      outermost(removed).forEach(function (n) {
        if (n.hasAttribute('data-wz-ready') || n.querySelector('[data-wz-ready]') || (cleanups && cleanups.has(n))) destroy(n);
      });
      var sel = hookSelector();
      outermost(added).forEach(function (n) {
        if (n.isConnected && (n.matches(sel) || n.querySelector(sel))) init(n);
      });
    });
    mo.observe(root, { childList: true, subtree: true });
    observers.set(root, mo);
    return root;
  }

  function unobserve(root) {
    root = root || document.body;
    var mo = observers && observers.get(root);
    if (mo) { mo.disconnect(); observers.delete(root); }
    return root;
  }

  /* init() scans through this view of the root so that the root element
     itself is initialized when it matches a hook (querySelectorAll only sees
     descendants), and so every initialized node carries data-wz-ready,
     whichever guard its component uses internally. The querySelectorAll
     lines below keep their shape on purpose: build/api.mjs reads them to
     generate the JavaScript reference. */
  /* hookSelector() is every hook selector joined into one, learned by running
     init() once against a recording stand-in, so it can never drift from the
     list init() actually uses. addHook() clears it so packages are included. */
  var RECORD = {};
  var recorded = null;
  var hookSelectorCache = null;
  function hookSelector() {
    if (hookSelectorCache === null) {
      recorded = [];
      init(RECORD);
      hookSelectorCache = recorded.join(', ');
      recorded = null;
    }
    return hookSelectorCache;
  }

  /* the nodes of a batch that are not inside another node of the same batch */
  function outermost(nodes) {
    if (nodes.length < 2) return nodes;
    var set = new Set(nodes);
    return nodes.filter(function (n) {
      for (var p = n.parentNode; p; p = p.parentNode) if (set.has(p)) return false;
      return true;
    });
  }

  function scanner(node) {
    return {
      querySelectorAll: function (sel) {
        if (node === RECORD) {
          recorded.push(sel);
          return { forEach: function () {} };
        }
        var list = Array.prototype.slice.call(node.querySelectorAll(sel));
        if (node.nodeType === 1 && node.matches(sel)) list.unshift(node);
        return {
          forEach: function (fn) {
            list.forEach(function (el) {
              fn(el);
              if (!el.hasAttribute('data-wz-ready')) el.setAttribute('data-wz-ready', '');
            });
          },
        };
      },
    };
  }

  /* The packages (packages/webzicon-<id>.js) add their components'
     initializers here instead of to the list below, which in the core build
     holds core components only. A package that loads after the page has been
     initialized runs its initializers on the document at once. In the
     all-in-one bundle the list below has everything and this stays empty. */
  var hooks = [];
  var pageInitialized = false;
  /* Unused in this all-in-one file; build/packages.mjs exposes it to the
     package files as W._.addHook. */
  // eslint-disable-next-line no-unused-vars
  function addHook(sel, fn) {
    hooks.push([sel, fn]);
    hookSelectorCache = null;
    if (pageInitialized) scanner(document).querySelectorAll(sel).forEach(fn);
  }

  /* ==========  SCROLLING REGIONS THE KEYBOARD CAN REACH  ========== */
  /* A region that scrolls with nothing focusable inside it cannot be scrolled
     from the keyboard, so while that is true it joins the tab order,
     and it goes back as it was when it is not. A table container also needs a
     name once it can take focus. Only what was added here is taken away again,
     so a tabindex or label the app wrote is left alone, and tabindex="-1" on
     <main> still serves the skip link.
     One observer on the document rather than one per region: a framework
     replaces these elements freely, and nothing here then has to be torn down.
     A timer rather than a frame, so it also runs in a page that is not painting. */
  var SCROLL_REGIONS = '.table-container, .shell-workspace';
  var scrollRegionTimer = null;

  function scrollRegionNeedsFocus(box) {
    var style = getComputedStyle(box);
    var scrolls =
      (/auto|scroll/.test(style.overflowX) && box.scrollWidth > box.clientWidth + 1) ||
      (/auto|scroll/.test(style.overflowY) && box.scrollHeight > box.clientHeight + 1);
    return scrolls && !Array.prototype.some.call(box.querySelectorAll(FOCUSABLE), visible);
  }

  function scrollRegionName(box) {
    var table = box.querySelector('table');
    var caption = table && table.querySelector('caption');
    return (caption && caption.textContent.trim()) ||
      (table && table.getAttribute('aria-label')) || 'Scrollable table';
  }

  function scrollRegionAdd(box) {
    var tabindex = box.getAttribute('tabindex');
    if (tabindex !== null && tabindex !== '-1') return;
    var added = { tabindex: tabindex, role: false, label: false };
    box.tabIndex = 0;
    if (box.classList.contains('table-container')) {
      if (!box.hasAttribute('role')) {
        box.setAttribute('role', 'region');
        added.role = true;
      }
      if (!box.hasAttribute('aria-label') && !box.hasAttribute('aria-labelledby')) {
        box.setAttribute('aria-label', scrollRegionName(box));
        added.label = true;
      }
    }
    box.wzScrollRegion = added;
  }

  function scrollRegionRemove(box) {
    /* taking focus away from where the person is would drop them on the body */
    if (document.activeElement === box) {
      box.addEventListener('blur', scrollRegionQueue, { once: true });
      return;
    }
    var added = box.wzScrollRegion;
    if (added.tabindex === null) box.removeAttribute('tabindex');
    else box.setAttribute('tabindex', added.tabindex);
    if (added.role) box.removeAttribute('role');
    if (added.label) box.removeAttribute('aria-label');
    box.wzScrollRegion = null;
  }

  function scrollRegionsSync() {
    scrollRegionTimer = null;
    /* innermost first: a table that joins the tab order is what a workspace
       around it then finds focusable */
    Array.prototype.slice.call(document.querySelectorAll(SCROLL_REGIONS)).reverse().forEach(function (box) {
      var needs = scrollRegionNeedsFocus(box);
      if (needs && !box.wzScrollRegion) scrollRegionAdd(box);
      else if (!needs && box.wzScrollRegion) scrollRegionRemove(box);
    });
  }

  function scrollRegionQueue() {
    if (scrollRegionTimer === null) scrollRegionTimer = setTimeout(scrollRegionsSync, 100);
  }

  function scrollRegionsWatch() {
    scrollRegionsSync();
    window.addEventListener('resize', scrollRegionQueue);
    document.addEventListener('load', scrollRegionQueue, true); /* images change a page's height */
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(scrollRegionQueue);
    if (window.MutationObserver) {
      new MutationObserver(scrollRegionQueue).observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style', 'hidden', 'disabled', 'open'],
      });
    }
  }

  /* ==========  INIT  ========== */

  function init(root) {
    /* (hookSelector() passes RECORD: the scanner then only notes selectors) */
    if (!root) pageInitialized = true;
    var node = root || document;
    root = scanner(node);
    hooks.forEach(function (h) { root.querySelectorAll(h[0]).forEach(h[1]); });
    root.querySelectorAll('[data-dropdown]').forEach(initDropdown);
    root.querySelectorAll('.tab-nav, .pill-nav').forEach(initTablist);
    root.querySelectorAll('[data-autocomplete]').forEach(function (n) { initAutocomplete(n); });
    root.querySelectorAll('[data-file-drop]').forEach(initFileDrop);
    root.querySelectorAll('[data-date-input]').forEach(initDateInput);
    root.querySelectorAll('[data-menu]').forEach(initMenu);
    root.querySelectorAll('[data-mega]').forEach(initMega);
    root.querySelectorAll('table[data-virtual]').forEach(initVirtualTable);
    root.querySelectorAll('table[data-sortable]').forEach(initSortableTable);
    root.querySelectorAll('[data-password-toggle]').forEach(initPasswordToggle);
    root.querySelectorAll('[data-char-counter]').forEach(initCharCounter);
    root.querySelectorAll('[data-date-picker]').forEach(initDatePicker);
    root.querySelectorAll('[data-popover]').forEach(initPopover);
    root.querySelectorAll('[data-wz-toggle]').forEach(initToggle);
    root.querySelectorAll('[data-info-tip]').forEach(initInfoTip);
    root.querySelectorAll('[data-color-picker]').forEach(function (n) { initColorPicker(n); });
    root.querySelectorAll('[data-rating]').forEach(initRating);
    root.querySelectorAll('[data-pin]').forEach(function (n) { initPinInput(n); });
    root.querySelectorAll('[data-toolbar]').forEach(initToolbar);
    root.querySelectorAll('[data-flip]').forEach(initFlipCard);
    root.querySelectorAll('[data-count-up]').forEach(initCountUp);
    root.querySelectorAll('[data-number-input]').forEach(initNumberInput);
    root.querySelectorAll('[data-tag-input]').forEach(initTagInput);
    root.querySelectorAll('table[data-selectable]').forEach(initSelectableTable);
    root.querySelectorAll('table[data-expandable]').forEach(initExpandableRows);
    root.querySelectorAll('[data-bulk-for]').forEach(initBulkBar);
    root.querySelectorAll('table[data-matrix]').forEach(initMatrix);
    root.querySelectorAll('[data-back-to-top]').forEach(initBackToTop);
    root.querySelectorAll('[data-external-links]').forEach(initExternalLinks);
    root.querySelectorAll('[data-mask], [data-mask-pattern]').forEach(initMask);
    root.querySelectorAll('[data-range-output]').forEach(initRangeOutput);
    root.querySelectorAll('input.form-range').forEach(initRangeFill);
    root.querySelectorAll('.rating-readonly[data-value]').forEach(initRatingDisplay);
    root.querySelectorAll('[data-multi-select]').forEach(initMultiSelect);
    root.querySelectorAll('[data-navbar-toggle]').forEach(initNavbarToggle);
    root.querySelectorAll('details.sidebar-group').forEach(initSidebarGroup);
    root.querySelectorAll('[data-toc]').forEach(function (n) { tocInit(n); });
    root.querySelectorAll('[data-exit-page]').forEach(initExitPage);
    root.querySelectorAll('[data-tree]').forEach(initTree);
    root.querySelectorAll('[data-pagination]').forEach(initPagination);
    root.querySelectorAll('table[data-row-nav]').forEach(initRowNav);
    root.querySelectorAll('[data-theme-picker]').forEach(initThemePicker);
    root.querySelectorAll('[data-theme-switch]').forEach(initThemeSwitch);
    root.querySelectorAll('[data-theme-cycle]').forEach(initThemeCycle);
    root.querySelectorAll('[data-motion-switch]').forEach(initMotionSwitch);
    root.querySelectorAll('[data-font-size-control]').forEach(initFontSizeControl);
    root.querySelectorAll('[data-font-control]').forEach(initFontControl);
    root.querySelectorAll('[data-density-control]').forEach(initDensityControl);
    root.querySelectorAll('[data-offline-banner]').forEach(initOfflineBanner);
    root.querySelectorAll('[data-time-picker]').forEach(initTimePicker);
    root.querySelectorAll('.shell-left[data-resizable], .shell-right[data-resizable]').forEach(initShellResize);
    root.querySelectorAll('[data-code-block]').forEach(codeBlockInit);
    root.querySelectorAll('kbd[data-kbd]').forEach(initKbd);
    root.querySelectorAll('.btn-group[data-segmented], .toolbar-group[data-segmented]').forEach(initSegmented);
    root.querySelectorAll('[data-splitter]').forEach(function (n) { initSplitter(n); });
    root.querySelectorAll('[data-accordion-always-open]').forEach(initAccordion);
    root.querySelectorAll('input[data-select-all]').forEach(initSelectAll);
    root.querySelectorAll('[data-icon-picker]').forEach(initIconPicker);
    root.querySelectorAll('[data-drag-list]').forEach(initDragList);
    root.querySelectorAll('[data-beam-follow]').forEach(initBeamFollow);
    return node;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { init(); scrollRegionsWatch(); });
  } else {
    init();
    scrollRegionsWatch();
  }

  /* version is the release this file came from; build/build.mjs writes it */
  window.WebziconUI = {
    version: '1.0.0',
    init: init,
    destroy: destroy,
    observe: observe,
    unobserve: unobserve,
    refresh: refresh,
    leave: leave,
    modal: { open: modalOpen, close: modalClose },
    dropdown: { select: ddSelect, open: ddOpen, close: ddClose },
    tabs: { activate: tabActivate },
    toast: { show: toastShow, promise: toastPromise },
    confirm: confirmDialog,
    tooltip: { hide: tooltipHide },
    autocomplete: { init: initAutocomplete },
    errorSummary: { show: errorSummaryShow, clear: errorSummaryClear },
    fileDrop: { init: initFileDrop },
    stepper: { set: stepperSet },
    drawer: { open: modalOpen, close: modalClose },
    menu: { open: menuOpen, close: menuClose },
    megaMenu: { init: initMega, open: megaOpen, close: megaClose },
    table: {
      initSortable: initSortableTable,
      initSelectable: initSelectableTable,
      initExpandable: initExpandableRows,
      initMatrix: initMatrix,
    },
    datePicker: { init: initDatePicker },
    popover: { init: initPopover },
    numberInput: { init: initNumberInput },
    tagInput: { init: initTagInput },
    multiSelect: { init: initMultiSelect },
    toc: { init: tocInit },
    loading: { show: loadingShow, update: loadingUpdate, hide: loadingHide },
    commandPalette: {
      init: paletteInit,
      open: function () { if (palette) palette.open(); },
      close: function () { if (palette) palette.close(); },
      setCommands: function (commands) { if (palette) palette.setCommands(commands); },
      destroy: function () { if (palette) palette.destroy(); },
    },
    chart: {
      donut: chartDonut, bar: chartBar, column: chartColumn, line: chartLine, area: chartArea,
      gauge: chartGauge, spark: chartSpark,
      treemap: chartTreemap, scatter: chartScatter, heatmap: chartHeatmap, radar: chartRadar,
    },
    toggle: { init: initToggle },
    infoTip: { init: initInfoTip },
    colorPicker: { init: initColorPicker },
    rating: { init: initRating },
    pinInput: { init: initPinInput },
    toolbar: { init: initToolbar },
    flipCard: { init: initFlipCard },
    countUp: { init: initCountUp },
    sessionTimeout: { init: sessionTimeoutInit },
    tree: { init: initTree, expand: treeExpand, collapse: treeCollapse, reveal: treeReveal },
    pagination: { init: initPagination, set: paginationSet },
    offlineBanner: { init: offlineBannerCreate },
    shortcuts: {
      init: shortcutsInit,
      open: function () { if (shortcutsRef) shortcutsRef.open(); },
      close: function () { if (shortcutsRef) shortcutsRef.close(); },
      destroy: function () { if (shortcutsRef) shortcutsRef.destroy(); },
      singleKeys: function (on) { return shortcutsRef ? shortcutsRef.singleKeys(on) : shortcutsSingleOn(); },
    },
    timePicker: { init: initTimePicker },
    calendar: { init: calendarInit },
    shell: { initResize: initShellResize },
    propertyGrid: { init: propertyGridInit },
    buttonGroup: { initSegmented: initSegmented },
    splitter: { init: initSplitter },
    accordion: { init: initAccordion },
    drag: { init: initDragList },
    beam: { init: initBeamFollow },
    iconPicker: { init: initIconPicker, render: iconPickerRender, filter: iconPickerFilter },
    checklist: { set: checklistSet, summary: checklistSummary },
    codeBlock: {
      init: codeBlockInit,
      highlight: codeHighlight,
      tokens: codeTokens,
      registerLanguage: codeRegisterLanguage,
      languages: function () { return Object.keys(codeLanguages); },
    },
    kbd: { init: initKbd },
  };
})();
