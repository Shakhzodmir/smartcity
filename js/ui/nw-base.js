/**
 * NEWS tab, shared parts (loaded first of the nw-*.js files, "nw-b" sorts before "nw-c"): helpers on AION.nw and the small component
 *   nw.demoTag   the "Demo" pill (a plain label, not a button)                                  PROPOSAL (Figma has no label)
 *
 * The components of the news tab (js/ui/nw-*.js, css/ui/nw-*.css) take their data as props, so each one also builds from its UI Kit example
 * alone (ui-kit.html loads no shell and no data provider). Everything that is text is an element with data-i18n (translated by
 * AION.i18n.apply when the language changes); text with a variable (year, date, time) is written by the tab again on a language change.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var seq = 0;

  var nw = (A.nw = A.nw || {});

  /** The art files in assets/news (vector scenes made for this demo; no photos of people). */
  nw.ART = ['heritage', 'market', 'summit', 'gallery', 'notice', 'transit', 'city'];

  /** Path of an art file; an unknown name falls back to "city" so a bad data row never asks the server for a file that is not there. */
  nw.artUrl = function (art) {
    return 'assets/news/nw-art-' + (nw.ART.indexOf(art) >= 0 ? art : 'city') + '.svg';
  };

  /** A page-unique id for aria-labelledby, aria-controls and friends. */
  nw.uid = function (prefix) {
    seq += 1;
    return (prefix || 'nw') + '-' + seq;
  };

  /** An element whose text is an i18n key (re-translated by AION.i18n.apply on a language change). extra: {id, attrs{}, qa}. */
  nw.tx = function (tag, cls, key, extra) {
    var attrs = { 'data-i18n': key };
    var props = { class: cls, attrs: attrs, text: A.i18n.t(key) };
    if (extra) {
      if (extra.id) props.id = extra.id;
      if (extra.qa) props.qa = extra.qa;
      if (extra.attrs) for (var k in extra.attrs) if (Object.prototype.hasOwnProperty.call(extra.attrs, k)) attrs[k] = extra.attrs[k];
    }
    return h(tag, props);
  };

  // ---- text with Latin runs ----------------------------------------------------------------------------------------------------------
  // The Korean text of this tab is set a little tighter than the system gothic (css/tabs/news.css: negative letter-spacing, see there); letters and digits
  // inside it must keep their normal spacing. So the texts that mix both are not plain data-i18n elements: nw.rich() writes the text with every run of
  // Latin letters and digits in a <span class="nw-lat"> (English text stays one text node), and nw.refreshText() writes them again after a language change.
  var LATIN_RUN = /[A-Za-z0-9][A-Za-z0-9.,:%+\/'()\u2019-]*/g;

  /** Write `text` into el (replacing its content); in Korean the Latin runs get a span. */
  nw.fill = function (el, text) {
    A.dom.clear(el);
    var s = text === undefined || text === null ? '' : String(text);
    if (!A.store || A.store.get('lang') !== 'ko') {
      el.appendChild(document.createTextNode(s));
      return el;
    }
    var last = 0;
    var m;
    LATIN_RUN.lastIndex = 0;
    while ((m = LATIN_RUN.exec(s)) !== null) {
      if (m.index > last) el.appendChild(document.createTextNode(s.slice(last, m.index)));
      el.appendChild(h('span', { class: 'nw-lat', text: m[0] }));
      last = m.index + m[0].length;
    }
    if (last < s.length) el.appendChild(document.createTextNode(s.slice(last)));
    return el;
  };

  /** Like nw.tx, for a text that mixes Hangul with letters or digits: the key stays in data-nw-text and nw.refreshText() translates it again. */
  nw.rich = function (tag, cls, key, extra) {
    var attrs = { 'data-nw-text': key };
    var props = { class: cls, attrs: attrs };
    if (extra) {
      if (extra.id) props.id = extra.id;
      if (extra.qa) props.qa = extra.qa;
    }
    return nw.fill(h(tag, props), A.i18n.t(key));
  };

  /** Write every nw.rich text inside root again (after a language change). */
  nw.refreshText = function (root) {
    A.dom.qsa('[data-nw-text]', root).forEach(function (el) {
      nw.fill(el, A.i18n.t(el.getAttribute('data-nw-text')));
    });
  };

  /**
   * Height animation of a block that opens and closes (the "read more" part of a card), safe against quick toggling.
   * AION.motion.expand() hides the block when ITS close animation ends, which would hide it again after a quick re-open;
   * here every change has a token and only the newest one may finish the job. Returns set(open, done): the final state
   * (`hidden`) is written by the last change only, and at once when motion is reduced (always in QA mode).
   */
  nw.collapsible = function (block) {
    var token = 0;
    var running = null;
    return function set(open, done) {
      token += 1;
      var mine = token;
      if (running) {
        running.cancel();
        running = null;
      }
      function finish() {
        if (mine !== token) return;
        running = null;
        block.hidden = !open;
        if (done) done();
      }
      if (A.motion.immediate()) {
        finish();
        return;
      }
      var dur = A.motion.dur.base;
      var p;
      if (open) {
        block.hidden = false;
        var to = block.scrollHeight;
        p = A.motion.animate(block, [{ height: '0px', overflow: 'hidden' }, { height: to + 'px', overflow: 'hidden' }], { duration: dur });
      } else {
        var from = block.offsetHeight;
        p = A.motion.animate(block, [{ height: from + 'px', overflow: 'hidden' }, { height: '0px', overflow: 'hidden' }], { duration: dur, fill: 'forwards' });
      }
      running = p;
      p.then(function () {
        if (p.animation && !open) p.animation.cancel();
        finish();
      });
    };
  };

  // ---- nw.demoTag -------------------------------------------------------------------------------------------------------------------
  /** props: {class, qa}. A small static glass pill: the news and the quotes of this tab are simulated. */
  A.ui.register('nw.demoTag', {
    build: function (p) {
      var tag = nw.tx('span', ['nw-demo', 'ui-glass', 'ui-glass--round', p.class], 'news.demo', {
        qa: p.qa,
        attrs: { 'data-i18n-attr': 'title:news.demo.hint' }
      });
      tag.setAttribute('title', A.i18n.t('news.demo.hint'));
      return tag;
    },
    kit: {
      group: 'News',
      title: 'Demo tag',
      proposal: true,
      notes: 'The Demo pill: simulated data are labelled as such (PROPOSAL, the Figma frame has no label). A plain label, not a button.',
      examples: [{ label: 'Default', props: {} }],
      states: []
    }
  });
})(window.AION);
