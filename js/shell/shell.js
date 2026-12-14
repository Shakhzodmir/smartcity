/**
 * The shell: sky, header, tab bar, rail, the two top-right buttons, the scrolling content region.
 * Every part lives in its own file (js/shell/*.js) and defines S.mount<Part>(stage); this file starts them in order once the core is ready.
 * A part that fails to mount is reported and skipped: the others still work.
 *
 *   AION.shell.root         the #stage element          AION.shell.content    the scrolling region .sh-content (stage x 239..1682, y 518..3370)
 *   AION.shell.panels       the grid that holds the tab panels
 *   AION.shell.tabIds()     ids of the tabs in order    AION.shell.scrollTop(smooth)   scroll the content region to the top
 *   AION.shell.refresh()    toast, scroll to top and refresh() of all data providers (what the refresh button does)
 */
(function (A) {
  'use strict';

  var S = (A.shell = A.shell || {});

  S.root = null;
  S.content = null;
  S.panels = null;

  S.scrollTop = function (smooth) {
    var c = S.content;
    if (!c) return;
    if (smooth && !A.motion.reduced() && typeof c.scrollTo === 'function') c.scrollTo({ top: 0, behavior: 'smooth' });
    else c.scrollTop = 0;
  };

  S.refresh = function () {
    A.toast.show({ key: 'toast.refresh', kind: 'ok' });
    S.scrollTop(true);
    A.data.refreshAll();
    A.bus.emit('refresh');
  };

  S.tabIds = function () {
    return S.tabList ? S.tabList() : ['transit', 'weather', 'news', 'culture'];
  };

  // The mount order: Tabs needs the panels grid that Content creates. The DOM order of the finished page is a different one (keyboardOrder).
  var PARTS = ['Background', 'Content', 'Header', 'Tabs', 'Rail', 'TopButtons'];

  /**
   * Tab order is DOM order (WCAG 2.4.3). The reading order of the screen is: header, the two top buttons, the tab bar, the rail, and then the
   * content of the selected tab. The parts do not overlap and their stacking is done by the --z-* tokens, so moving the nodes changes nothing
   * that is painted (RT-01).
   */
  function keyboardOrder(stage) {
    if (S.tabbar && S.tabbar.parentNode === stage) {
      [S.nightBtn, S.langBtn].forEach(function (btn) {
        if (btn && btn.parentNode === stage) stage.insertBefore(btn, S.tabbar);
      });
    }
    if (S.content && S.content.parentNode === stage) stage.appendChild(S.content);
  }

  S.start = function () {
    if (A.page !== 'demo') return;
    var stage = A.stage && A.stage.el;
    if (!stage) return;
    S.root = stage;
    PARTS.forEach(function (name) {
      var fn = S['mount' + name];
      if (typeof fn !== 'function') {
        A.report('shell', name, new Error('missing S.mount' + name));
        return;
      }
      A.guard('shell', name, function () { return fn(stage); });
    });
    A.guard('shell', 'keyboardOrder', function () { keyboardOrder(stage); });
    A.i18n.apply(stage);
    A.bus.on('reset', function () {
      S.scrollTop(false);
      A.toast.clear();
    });
  };

  A.ready(S.start);
})(window.AION);
