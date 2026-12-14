/**
 * CULTURE tab, shared parts (loaded first of the cu-*.js files): helpers on AION.cu and the small components
 *   cu.demoTag   the "Demo" pill (a plain label, not a button)                                                   PROPOSAL (Figma has no label)
 *   cu.status    "Open now . until 22:00" chip, recomputed from AION.clock and on a language change             PROPOSAL
 *   cu.tag       a small tag (signature dishes)                                                                  PROPOSAL
 *
 * The cards (cu-sight.js, cu-tips.js, cu-quote.js, cu-place.js) share one pattern, written once here:
 *   <article class="cu-card ui-glass">
 *     <button class="cu-card__main" aria-expanded ...>   the whole upper part of the card is ONE button (the Figma cards are links as a whole)
 *     <div class="cu-card__details" hidden>               the opened part; its buttons (route) are siblings of the main button, never inside it
 *   AION.cu.bindToggle(card, button, details) makes the button open and close the details with a height animation.
 * Everything a card shows is text with data-i18n, so a language switch (AION.i18n.apply, done by the shell) needs no re-render;
 * only cu.status has text with a variable and keeps itself up to date.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var seq = 0;

  var cu = (A.cu = A.cu || {});

  /** A page-unique id for aria-labelledby and friends. */
  cu.uid = function (prefix) {
    seq += 1;
    return (prefix || 'cu') + '-' + seq;
  };

  /** An element whose text is an i18n key (re-translated by AION.i18n.apply on a language change). */
  cu.tx = function (tag, cls, key, extra) {
    var attrs = { 'data-i18n': key };
    var props = { class: cls, attrs: attrs, text: A.i18n.t(key) };
    if (extra) {
      if (extra.id) props.id = extra.id;
      if (extra.attrs) for (var k in extra.attrs) if (Object.prototype.hasOwnProperty.call(extra.attrs, k)) attrs[k] = extra.attrs[k];
    }
    return h(tag, props);
  };

  /** The visually hidden part of a button name (the rest of the name comes from the card's own title via aria-labelledby). */
  cu.srLabel = function (id, key) {
    return cu.tx('span', 'ui-sr-only', key, { id: id });
  };

  /** Open the search window with a place name (the "show route" buttons). The window itself belongs to the search area. */
  cu.openRoute = function (nameKey) {
    var query = A.i18n.t(nameKey);
    return A.overlay && typeof A.overlay.open === 'function' ? A.overlay.open('search', { query: query }) : false;
  };

  /** Scroll the content region just enough to show a card that was opened (not at all when it is visible; instant when motion is reduced). */
  cu.reveal = function (el) {
    if (!el || typeof el.scrollIntoView !== 'function') return;
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: A.motion.reduced() ? 'auto' : 'smooth' });
  };

  /**
   * Height animation of the details, safe against quick toggling. AION.motion.expand() sets `hidden` when ITS close animation ends, which
   * would hide the details again after a quick re-open; here every change has a token and only the newest one may finish the job.
   */
  function collapsible(details) {
    var token = 0;
    var running = null;
    return function set(open, done) {
      token += 1;
      var mine = token;
      // the height on screen right now (also while an animation runs), so a quick reversal continues from where the card is
      var now = details.hidden ? 0 : details.offsetHeight;
      if (running) {
        running.cancel();
        running = null;
      }
      function finish() {
        if (mine !== token) return;
        running = null;
        details.hidden = !open;
        if (done) done();
      }
      if (A.motion.immediate()) {
        finish();
        return;
      }
      var dur = A.motion.dur.base;
      var p;
      if (open) {
        details.hidden = false;
        var to = details.scrollHeight;
        p = A.motion.animate(details, [{ height: now + 'px', overflow: 'hidden' }, { height: to + 'px', overflow: 'hidden' }], { duration: dur });
      } else {
        p = A.motion.animate(details, [{ height: now + 'px', overflow: 'hidden' }, { height: '0px', overflow: 'hidden' }], { duration: dur, fill: 'forwards' });
      }
      running = p;
      p.then(function () {
        if (p.animation && !open) p.animation.cancel();
        finish();
      });
    };
  }

  /**
   * The open/close behaviour of a card. button: the main button (aria-expanded, aria-controls), details: the opened part.
   * Returns {open(), close(), toggle(), isOpen()}; the state lives in aria-expanded. onChange(open) is called after every change.
   */
  cu.bindToggle = function (card, button, details, onChange) {
    var animate = collapsible(details);
    function isOpen() { return button.getAttribute('aria-expanded') === 'true'; }
    function set(open) {
      open = !!open;
      if (open === isOpen()) return;
      button.setAttribute('aria-expanded', open ? 'true' : 'false');
      card.classList.toggle('is-open', open);
      animate(open, function () { if (open) cu.reveal(card); });
      if (onChange) onChange(open);
    }
    button.addEventListener('click', function () { set(!isOpen()); });
    return {
      open: function () { set(true); },
      close: function () { set(false); },
      toggle: function () { set(!isOpen()); },
      isOpen: isOpen
    };
  };

  // ---- cu.demoTag ---------------------------------------------------------------------------------------------------------------
  A.ui.register('cu.demoTag', {
    build: function (p) {
      var tag = cu.tx('span', ['cu-demo', 'ui-glass', 'ui-glass--round', p.class], 'culture.demo', {
        attrs: { 'data-i18n-attr': 'title:culture.demo.title' }
      });
      tag.setAttribute('title', A.i18n.t('culture.demo.title'));
      if (p.qa) tag.setAttribute('data-qa', p.qa);
      return tag;
    },
    kit: {
      group: 'Culture',
      title: 'Demo tag',
      proposal: true,
      examples: [{ label: 'Default', props: {} }],
      states: []
    }
  });

  // ---- cu.status ----------------------------------------------------------------------------------------------------------------
  function statusText(status) {
    var L = A.cuLogic;
    var t = A.i18n.t;
    if (status.state === 'open') return t('culture.status.open') + ' · ' + t('culture.status.until', { time: L.clockText(status.untilMin) });
    if (status.state === 'closedToday') return t('culture.status.closedToday');
    if (status.opensMin !== undefined) return t('culture.status.closed') + ' · ' + t('culture.status.opensAt', { time: L.clockText(status.opensMin) });
    return t('culture.status.closed');
  }

  /** props: {hours: {open, close, closedDays?}, now?: {hour, minute, weekday} (fixed time for the UI Kit), class, qa} */
  A.ui.register('cu.status', {
    build: function (p) {
      var dot = h('span', { class: 'cu-status__dot', attrs: { 'aria-hidden': 'true' } });
      var text = h('span', { class: 'cu-status__text' });
      var el = h('span', { class: ['cu-status', p.class], qa: p.qa }, dot, text);
      function refresh() {
        var now = p.now || A.clock.parts();
        var status = A.cuLogic.openStatus(p.hours, now);
        var s = statusText(status);
        if (text.textContent !== s) text.textContent = s;
        if (el.getAttribute('data-state') !== status.state) el.setAttribute('data-state', status.state);
      }
      refresh();
      el.cuRefresh = refresh;
      if (!p.now) {
        // keeps itself current (minute change, setTime, language); lets go of the listeners once it is no longer in the page
        var offs = [];
        var onEvent = function () {
          if (!el.isConnected) {
            offs.forEach(function (off) { off(); });
            offs = [];
            return;
          }
          refresh();
        };
        offs.push(A.store.on('lang', onEvent));
        offs.push(A.clock.on('tick', onEvent));
      }
      return el;
    },
    kit: {
      group: 'Culture',
      title: 'Opening status chip',
      proposal: true,
      examples: [
        { label: 'Open (Friday 14:30)', props: { hours: { open: '11:30', close: '22:00' }, now: { hour: 14, minute: 30, weekday: 5 } } },
        { label: 'Closed, opens later', props: { hours: { open: '11:30', close: '22:00' }, now: { hour: 9, minute: 0, weekday: 5 } } },
        { label: 'Closed for the day', props: { hours: { open: '11:30', close: '22:00' }, now: { hour: 23, minute: 0, weekday: 5 } } },
        { label: 'Closed day (Tuesday)', props: { hours: { open: '09:00', close: '18:00', closedDays: [2] }, now: { hour: 14, minute: 30, weekday: 2 } } }
      ],
      states: []
    }
  });

  // ---- cu.tag -------------------------------------------------------------------------------------------------------------------
  /** props: {key (i18n key) | text, class} */
  A.ui.register('cu.tag', {
    build: function (p) {
      if (p.key) return cu.tx('span', ['cu-tag', p.class], p.key);
      return h('span', { class: ['cu-tag', p.class], text: p.text === undefined ? '' : p.text });
    },
    kit: {
      group: 'Culture',
      title: 'Tag (signature dish)',
      proposal: true,
      examples: [{ label: 'Default', props: { key: 'culture.place.eats1.dish1' } }],
      states: []
    }
  });
})(window.AION);
