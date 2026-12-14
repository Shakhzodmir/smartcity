/**
 * Shell part: the rail (Figma "Nav - Quick Access Panel": four 80.7 px buttons at stage x 147, y 195).
 *   search, emergency, settings  open the window with the same id (AION.overlay; js/overlays/zz-placeholder.js fills in ids nobody registered)
 *   refresh                      toast + scroll the content to the top + refresh() on all data providers (Figma interaction 18 only scrolls)
 */
(function (A) {
  'use strict';

  var S = (A.shell = A.shell || {});
  var h = A.dom.h;

  S.mountRail = function (stage) {
    var items = [
      { id: 'search', emoji: '🔍', open: 'search' },
      { id: 'emergency', emoji: '🚨', open: 'emergency' },
      { id: 'settings', emoji: '⚙️', open: 'settings' },
      { id: 'refresh', emoji: '🔄', open: null }
    ];
    var buttons = items.map(function (it) {
      return A.ui.build('ui.railButton', {
        emoji: it.emoji,
        labelKey: 'rail.' + it.id,
        qa: 'rail.' + it.id,
        onClick: function () {
          if (it.open) A.overlay.open(it.open);
          else S.refresh();
        }
      });
    });
    var rail = h('nav', {
      class: 'sh-rail',
      qa: 'rail',
      attrs: { 'aria-label': A.i18n.t('rail.label'), 'data-i18n-attr': 'aria-label:rail.label' }
    }, buttons);
    stage.appendChild(rail);
    S.rail = rail;
  };
})(window.AION);
