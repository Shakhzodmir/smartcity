/**
 * ov.callRow - one line of the emergency info window: a bullet, an emoji, an optional bold number and a text (Figma 1:33678: 64 px text,
 * the number in Bold, bullets 18 x 18). In the demo each line is a button: it "calls" (nothing is ever dialled) and opens a small detail
 * under the line (PROPOSAL: the ringing state, the instruction text, the "End call" button). In the default state it is exactly the design line.
 *
 * props: {id ('rescue' | 'fire' | 'hospital' | 'police' | 'city' ...), emoji, number (string, shown bold), sep (text between the number and the
 *         label, ' – ' by default), labelKey, infoKey, targetKey | target (what is "called", for the ringing text; default: the number),
 *         state: 'idle' | 'ringing' | 'ended', qa (prefix, default overlay.emergency), onCall(id), onHangup(id)}
 * The element is the <li>; it has .ovCall = {button, setState(state), state(), refresh()}.
 *   data-qa: <qa>.call.<id> (the line), <qa>.hangup.<id> (End call, only while it rings)
 * refresh() recomputes the texts that contain a name (the accessible name of the line and the "Calling ..." text), call it after a language change;
 * every other text is data-i18n and follows the language by itself.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  A.ui.register('ov.callRow', {
    build: function (p) {
      var id = p.id || 'line';
      var qa = p.qa || 'overlay.emergency';
      var state = 'idle';
      var detailId = 'ov-call-detail-' + id;

      function labelText() { return A.i18n.t(p.labelKey); }
      function targetText() { return p.targetKey ? A.i18n.t(p.targetKey) : p.target || p.number || labelText(); }
      function nameText() { return (p.number ? p.number + ' ' : '') + labelText(); }

      var label = h('span', { class: 'ov-call__label', attrs: { 'data-i18n': p.labelKey }, text: labelText() });
      var line = h('span', { class: 'ov-call__line' },
        h('span', { class: 'ov-call__emoji', attrs: { 'aria-hidden': 'true' }, text: p.emoji || '' }),
        p.number ? h('b', { class: 'ov-call__num', text: p.number }) : null,
        p.number ? (p.sep === undefined ? ' – ' : p.sep) : null,
        label);
      var button = h('button', {
        class: 'ov-call',
        qa: qa + '.call.' + id,
        attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': detailId }
      }, line);

      var statusText = h('span', { class: 'ov-callrow__status-text' });
      var status = h('p', { class: 'ov-callrow__status' }, h('span', { class: 'ov-callrow__dot', attrs: { 'aria-hidden': 'true' } }), statusText);
      var info = h('p', { class: 'ov-callrow__info', attrs: p.infoKey ? { 'data-i18n': p.infoKey } : undefined, text: p.infoKey ? A.i18n.t(p.infoKey) : '' });
      var hangup = A.ui.build('ui.pill', {
        key: 'emergency.hangup',
        qa: qa + '.hangup.' + id,
        class: 'ov-callrow__hangup',
        onClick: function () { if (p.onHangup) p.onHangup(id); }
      });
      var detail = h('div', { class: 'ov-callrow__detail', id: detailId, attrs: { hidden: true } }, status, info, hangup);
      var el = h('li', { class: 'ov-callrow', data: { call: id, state: 'idle' } }, button, detail);

      button.addEventListener('click', function () { if (p.onCall) p.onCall(id); });

      function refresh() {
        button.setAttribute('aria-label', A.i18n.t('emergency.call.aria', { name: nameText() }));
        if (state === 'ringing') statusText.textContent = A.i18n.t('emergency.ringing', { target: targetText() });
        else if (state === 'ended') statusText.textContent = A.i18n.t('emergency.ended');
      }

      function setState(next) {
        if (next !== 'idle' && next !== 'ringing' && next !== 'ended') return;
        state = next;
        el.setAttribute('data-state', next);
        button.setAttribute('aria-expanded', next === 'idle' ? 'false' : 'true');
        detail.hidden = next === 'idle';
        hangup.hidden = next !== 'ringing';
        refresh();
      }

      el.ovCall = { button: button, setState: setState, state: function () { return state; }, refresh: refresh };
      setState(p.state || 'idle');
      refresh();
      return el;
    },
    kit: {
      group: 'Windows',
      title: 'Emergency line (call row)',
      proposal: false,
      notes: 'Figma 1:33678: a bullet, an emoji, a bold number and a 64 px text. In the demo the line is a button that only pretends to call; the ringing detail, the instruction text and the End call button are PROPOSALs. No line ever dials anything.',
      examples: [
        { label: 'With number (119)', props: { id: 'kit-rescue', emoji: '📞', number: '119', sep: ' – ', labelKey: 'emergency.row.rescue', infoKey: 'emergency.info.rescue', qa: 'kit.emergency' } },
        { label: 'Without number', props: { id: 'kit-fire', emoji: '🚒', labelKey: 'emergency.row.fire', infoKey: 'emergency.info.fire', qa: 'kit.emergency' } }
      ],
      states: [
        { name: 'ringing', props: { id: 'kit-ring', emoji: '⚠️', number: '112', sep: ' - ', labelKey: 'emergency.row.police', infoKey: 'emergency.info.police', state: 'ringing', qa: 'kit.emergency' } },
        { name: 'ended', props: { id: 'kit-end', emoji: '🏥', labelKey: 'emergency.row.hospital', targetKey: 'emergency.target.hospital', infoKey: 'emergency.info.hospital', state: 'ended', qa: 'kit.emergency' } }
      ]
    }
  });
})(window.AION);
