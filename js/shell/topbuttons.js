/**
 * Shell part: the two round buttons at the top right (Figma: 46 px, at stage x 1782, y 100 and y 161).
 *   moon  toggles the day part (store.dayMode day <-> night, starting from what is shown); the whole screen gets the night look
 *   flag  toggles the language ko <-> en (the flag shows the active language; en is a PROPOSAL: Figma only has the Korean flag)
 * PROPOSAL: the buttons are 46 px as designed, but each button element is an 80 x 80 touch area (the visible disc sits in it,
 * the two areas do not overlap), because the contract asks for 80 px targets.
 */
(function (A) {
  'use strict';

  var S = (A.shell = A.shell || {});
  var h = A.dom.h;

  S.mountTopButtons = function (stage) {
    var store = A.store;
    var t = A.i18n.t;

    var glyph = h('span', { class: 'sh-topbtn__glyph', text: '🌙', attrs: { 'aria-hidden': 'true' } });
    var nightBtn = h('button', {
      class: 'sh-topbtn sh-topbtn--night',
      qa: 'header.daynight',
      attrs: { type: 'button', 'aria-pressed': 'false' },
      on: {
        click: function () {
          var night = store.get('daypart') === 'night';
          store.set('dayMode', night ? 'day' : 'night'); // the change is announced by the daypart subscription below, whoever causes it
        }
      }
    }, h('span', { class: 'sh-topbtn__disc' }, glyph));

    var flag = h('img', { class: 'sh-topbtn__flag', attrs: { src: 'assets/icons/sh-flag-ko.png', alt: '', draggable: 'false' } });
    var langBtn = h('button', {
      class: 'sh-topbtn sh-topbtn--lang',
      qa: 'header.lang',
      attrs: { type: 'button' },
      on: {
        click: function () {
          store.set('lang', store.get('lang') === 'ko' ? 'en' : 'ko'); // announced by the lang subscription below
        }
      }
    }, h('span', { class: 'sh-topbtn__disc sh-topbtn__disc--flat' }, flag));

    stage.appendChild(nightBtn);
    stage.appendChild(langBtn);
    S.nightBtn = nightBtn;
    S.langBtn = langBtn;

    function renderNight() {
      var night = store.get('daypart') === 'night';
      nightBtn.setAttribute('aria-pressed', night ? 'true' : 'false');
      // a toggle button keeps ONE name and says its state with aria-pressed (RT-08): "Night mode, toggle button, pressed"
      nightBtn.setAttribute('aria-label', t('announce.night'));
    }
    function renderLang() {
      var lang = store.get('lang');
      langBtn.setAttribute('data-lang', lang);
      langBtn.setAttribute('aria-label', t(lang === 'ko' ? 'header.lang.toEn' : 'header.lang.toKo'));
      flag.setAttribute('src', lang === 'ko' ? 'assets/icons/sh-flag-ko.png' : 'assets/icons/sh-flag-en.svg');
    }
    renderNight();
    renderLang();
    // The announcements follow the state, not the click: a change from the presenter panel, from the idle reset or from the clock is spoken too (RT-07).
    store.on('daypart', function (daypart) {
      renderNight();
      A.a11y.announce(t(daypart === 'night' ? 'announce.night' : 'announce.day'));
    });
    store.on('lang', function () {
      renderNight();
      renderLang();
      A.a11y.announce(t('announce.lang'));
    });
  };
})(window.AION);
