/**
 * Shell part: the content region (addendum item 3). .sh-content is stage x 239..1682, y 518..3370; it scrolls vertically (hidden scrollbar,
 * wheel, touch drag, keyboard) when a tab is taller than the region. The tab panels are stacked in one grid cell (.sh-panels) so that the
 * 190 ms dissolve can fade one over the other. This is a deliberate PROPOSAL: in Figma the whole frame scrolls.
 */
(function (A) {
  'use strict';

  var S = (A.shell = A.shell || {});
  var h = A.dom.h;

  S.mountContent = function (stage) {
    var panels = h('div', { class: 'sh-panels' });
    var content = h('div', {
      class: 'sh-content',
      qa: 'shell.content',
      attrs: {
        tabindex: '0',
        role: 'main', // the main landmark of the page (RT-13); it keeps its name and its tab stop
        'aria-label': A.i18n.t('shell.content.label'),
        'data-i18n-attr': 'aria-label:shell.content.label'
      }
    }, panels);
    stage.appendChild(content);
    S.content = content;
    S.panels = panels;
  };
})(window.AION);
