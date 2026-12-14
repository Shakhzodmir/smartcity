/**
 * Settings window, 3/3 (Figma: "Settings" / "설정", ICONS frame 1:34109, MAIN 1:4266). The designed part: three checkbox rows (Auto Refresh, Show Notifications,
 * Sound Effect) and the Language select. Below it, a PROPOSAL block with the display settings the store knows: text size, day and night, effects quality,
 * reduced motion, and "Reset to start".
 *
 * Wiring (every change is applied at once and visible behind the window):
 *   language          store.lang (ko | en)                     text size    store.textScale (1 | 1.15 | 1.3), applied by css/overlays/settings-textscale.css
 *   day and night     store.dayMode (auto | day | night)       effects      store.fx (high | low | off)
 *   reduced motion    store.reduced                            reset        AION.reset() + fx + reduced + the three options (the window closes, as every reset closes windows)
 *   auto refresh / notifications / sound    AION.prefs (js/overlays/settings-prefs.js; they have no store key)
 * The persisted keys (lang, dayMode, textScale, reduced, fx) persist through the store; the three options persist as aion.pref.*.
 * The window follows the store while it is open (the presenter panel, the moon and the flag button change the same keys).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  var LANG = [{ value: 'ko', id: 'ko', labelKey: 'settings.lang.ko' }, { value: 'en', id: 'en', labelKey: 'settings.lang.en' }];
  var SIZE = [
    { value: 1, id: 's', labelKey: 'settings.textSize.s' },
    { value: 1.15, id: 'm', labelKey: 'settings.textSize.m' },
    { value: 1.3, id: 'l', labelKey: 'settings.textSize.l' }
  ];
  var DAY = [
    { value: 'auto', id: 'auto', labelKey: 'settings.dayMode.auto' },
    { value: 'day', id: 'day', labelKey: 'settings.dayMode.day' },
    { value: 'night', id: 'night', labelKey: 'settings.dayMode.night' }
  ];
  var FX = [
    { value: 'high', id: 'high', labelKey: 'settings.fx.high' },
    { value: 'low', id: 'low', labelKey: 'settings.fx.low' },
    { value: 'off', id: 'off', labelKey: 'settings.fx.off' }
  ];

  A.overlay.register('settings', {
    create: function (ctx) {
      var S = ctx.store;
      var P = A.prefs;
      var offs = [];

      var cAuto = ctx.ui.build('ov.check', { labelKey: 'settings.autoRefresh', checked: P.get('autoRefresh'), qa: 'overlay.settings.autoRefresh', onChange: function (v) { P.set('autoRefresh', v); } });
      var cNotify = ctx.ui.build('ov.check', { labelKey: 'settings.notifications', checked: P.get('notifications'), qa: 'overlay.settings.notifications', onChange: function (v) { P.set('notifications', v); } });
      var cSound = ctx.ui.build('ov.check', { labelKey: 'settings.sound', checked: P.get('sound'), qa: 'overlay.settings.sound', onChange: function (v) { P.set('sound', v); } });
      var sLang = ctx.ui.build('ov.select', {
        id: 'ov-set-lang',
        labelKey: 'settings.language',
        options: LANG,
        value: S.get('lang'),
        qa: 'overlay.settings.language',
        optionQa: 'overlay.settings.lang',
        onChange: function (v) { S.set('lang', v); }
      });

      var segSize = ctx.ui.build('ov.segmented', { id: 'ov-set-size', labelKey: 'settings.textSize', options: SIZE, value: S.get('textScale'), qa: 'overlay.settings.textSize', onChange: function (v) { S.set('textScale', v); } });
      var segDay = ctx.ui.build('ov.segmented', { id: 'ov-set-day', labelKey: 'settings.dayMode', options: DAY, value: S.get('dayMode'), qa: 'overlay.settings.dayMode', onChange: function (v) { S.set('dayMode', v); } });
      var segFx = ctx.ui.build('ov.segmented', { id: 'ov-set-fx', labelKey: 'settings.fx', options: FX, value: S.get('fx'), qa: 'overlay.settings.fx', onChange: function (v) { S.set('fx', v); } });
      var cReduced = ctx.ui.build('ov.check', { labelKey: 'settings.reduced', checked: S.get('reduced'), qa: 'overlay.settings.reduced', onChange: function (v) { S.set('reduced', v); } });
      var reset = ctx.ui.build('ui.pill', { key: 'settings.reset', qa: 'overlay.settings.reset', class: 'ov-settings__reset', onClick: doReset });
      var hint = h('p', { class: 'ov-settings__hint', attrs: { 'data-i18n': 'settings.reset.hint' }, text: ctx.t('settings.reset.hint') });

      var body = h('div', { class: 'ov-settings' },
        h('div', { class: 'ov-settings__checks' }, cAuto, cNotify, cSound),
        h('div', { class: 'ov-settings__lang' }, sLang),
        h('div', { class: 'ov-settings__more' },
          h('h3', { class: 'ov-settings__heading', attrs: { 'data-i18n': 'settings.display' }, text: ctx.t('settings.display') }),
          segSize, segDay, segFx,
          h('div', { class: 'ov-settings__reduced' }, cReduced),
          h('div', { class: 'ov-settings__resetrow' }, reset, hint)));
      var el = ctx.ui.build('ov.window', { id: 'settings', titleKey: 'overlay.settings.title', children: body });

      /** Put every control on the value it stands for now (the store and the options may have been changed from elsewhere). */
      function sync() {
        cAuto.ovCheck.set(P.get('autoRefresh'));
        cNotify.ovCheck.set(P.get('notifications'));
        cSound.ovCheck.set(P.get('sound'));
        sLang.ovSelect.set(S.get('lang'));
        segSize.ovSegmented.set(S.get('textScale'));
        segDay.ovSegmented.set(S.get('dayMode'));
        segFx.ovSegmented.set(S.get('fx'));
        cReduced.ovCheck.set(S.get('reduced'));
      }

      function doReset() {
        A.reset(); // language, tab, text size, day and night, weather mode...; it also closes the window
        S.reset(['fx', 'reduced']); // the persisted display settings the session reset keeps
        P.reset();
        ctx.toast.show({ key: 'settings.reset.done', kind: 'ok' });
      }

      return {
        el: el,
        onOpen: function () {
          sync();
          ['lang', 'textScale', 'dayMode', 'fx', 'reduced'].forEach(function (k) { offs.push(S.on(k, sync)); });
          offs.push(P.on(sync));
        },
        onClose: function () {
          sLang.ovSelect.close();
          offs.forEach(function (off) { off(); });
          offs = [];
        }
      };
    }
  });
})(window.AION);
