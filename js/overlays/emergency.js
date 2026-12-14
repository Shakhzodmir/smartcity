/**
 * Emergency info window (Figma: "Emergency info" / "비상 안내", ICONS frame 1:33673, MAIN 1:3971 / 1:4201): the four emergency lines of the design.
 *
 * The lines are buttons (PROPOSAL; Figma shows plain text): a tap NEVER dials anything. It shows a toast "Demo: this would call 119" (both languages)
 * and a short ringing state under the line (a pulsing bullet, "Calling 119...", the instruction, an End call button). The ringing ends by itself after
 * about 3 seconds (the clock ticks, so a test moves it with __AION.tick), and the line then says that nothing was dialled. A second tap on the same
 * line (or another line) closes the detail. Only the public numbers 119, 112, 120 and 110 appear (js/overlays/emergency-data.js).
 * Opened with AION.overlay.open('emergency', {line: 'rescue' | 'fire' | 'hospital' | 'police'}) it puts the focus on that line (used by the search window).
 * Everything around the window (backdrop, focus trap, Escape, outside click, focus return) is the overlay manager's.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var RING_MS = 3000;

  A.overlay.register('emergency', {
    create: function (ctx) {
      var D = A.emergencyData;
      var rows = {};
      var active = null;
      var deadline = 0;
      var offTick = null;
      var offLang = null;

      function now() { return ctx.clock.now().getTime(); }

      var items = D.LINES.map(function (line) {
        var li = ctx.ui.build('ov.callRow', {
          id: line.id,
          emoji: line.emoji,
          number: line.number,
          sep: line.sep,
          labelKey: line.labelKey,
          infoKey: line.infoKey,
          target: line.target,
          targetKey: line.targetKey,
          onCall: call,
          onHangup: hangup
        });
        rows[line.id] = li;
        return li;
      });

      var note = h('span', { class: 'ui-sr-only', id: 'ov-emergency-demo', attrs: { 'data-i18n': 'emergency.demo' }, text: ctx.t('emergency.demo') });
      var list = h('ul', {
        class: 'ov-emergency__list',
        attrs: { role: 'list', 'aria-describedby': 'ov-emergency-demo', 'aria-label': ctx.t('emergency.list.aria'), 'data-i18n-attr': 'aria-label:emergency.list.aria' }
      }, items);
      var el = ctx.ui.build('ov.window', { id: 'emergency', titleKey: 'emergency.title', children: [note, list] });

      function targetText(id) {
        var line = D.find(id);
        if (!line) return '';
        return line.targetKey ? ctx.t(line.targetKey) : line.target || line.number || '';
      }

      function setActive(id, state) {
        active = id;
        D.LINES.forEach(function (l) { rows[l.id].ovCall.setState(l.id === id ? state : 'idle'); });
      }

      function call(id) {
        if (active === id) {
          setActive(null);
          return;
        }
        var target = targetText(id);
        setActive(id, 'ringing');
        deadline = now() + RING_MS;
        ctx.toast.show({ key: 'emergency.call.toast', vars: { target: target }, kind: 'info', ms: 3200 });
        A.a11y.announce(ctx.t('emergency.ringing', { target: target }));
        if (A.sound) A.sound.play('ring');
      }

      function hangup(id) {
        if (active !== id) return;
        setActive(id, 'ended');
        A.a11y.announce(ctx.t('emergency.ended'));
        rows[id].ovCall.button.focus({ preventScroll: true });
      }

      function onTick() {
        if (active && rows[active].ovCall.state() === 'ringing' && now() >= deadline) {
          setActive(active, 'ended');
          A.a11y.announce(ctx.t('emergency.ended'));
        }
      }

      return {
        el: el,
        onOpen: function (args) {
          setActive(null);
          var first = args && D.find(args.line) && rows[args.line] ? args.line : D.LINES[0].id;
          D.LINES.forEach(function (l) {
            var b = rows[l.id].ovCall.button;
            if (l.id === first) b.setAttribute('data-autofocus', '');
            else b.removeAttribute('data-autofocus');
          });
          offTick = ctx.clock.on('tick', onTick);
          offLang = ctx.store.on('lang', function () {
            D.LINES.forEach(function (l) { rows[l.id].ovCall.refresh(); });
          });
        },
        onClose: function () {
          if (offTick) offTick();
          if (offLang) offLang();
          offTick = null;
          offLang = null;
          setActive(null);
        }
      };
    }
  });
})(window.AION);
