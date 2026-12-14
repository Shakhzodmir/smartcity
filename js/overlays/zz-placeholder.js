/**
 * Placeholder windows for the three overlay ids nobody has registered yet (search, emergency, settings): a window frame with a title,
 * a short note and a close button. The check runs at READY time, after every file has registered its overlays, so a real window always wins.
 * A real AION.overlay.register() that comes later (a feature may register in its own ready callback) replaces the placeholder.
 */
(function (A) {
  'use strict';

  var IDS = ['search', 'emergency', 'settings'];

  A.ready(function registerPlaceholderOverlays() {
    IDS.forEach(function (id) {
      if (A.overlay.has(id)) return;
      A.overlay.register(id, {
        placeholder: true,
        create: function (ctx) {
          var el = ctx.ui.build('ui.window', {
            id: id,
            titleKey: 'overlay.' + id + '.title',
            children: ctx.dom.h('p', {
              class: 'ui-window__note',
              qa: 'overlay.' + id + '.placeholder',
              attrs: { 'data-i18n': 'overlay.placeholder.text' },
              text: ctx.t('overlay.placeholder.text')
            })
          });
          return { el: el };
        }
      });
    });
  });
})(window.AION);
