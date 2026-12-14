/**
 * Voice area components 2/8: vo.mic - the round microphone button of the command panel (Figma "Group 211", 124 px, fill #f5f5f5).
 *
 * props: {listening: bool, busy: bool (thinking or speaking: the button stays pressable, a tap stops everything), qa, onClick}
 * While `listening` the halo pulses (Figma: a 188 px ring, #f5f5f580, one pulse every 1.4 s: 0.8 s hidden, 0.3 s out, 0.3 s back; css keyframes, off with
 * reduced motion and in QA mode). aria-pressed follows `listening`; the label switches between "start" and "stop".
 * el.voUpdate({listening, busy}) changes the state without rebuilding.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  function label(on) { return A.i18n.t(on ? 'voice.mic.stop' : 'voice.mic.start'); }

  A.ui.register('vo.mic', {
    build: function (p) {
      var btn = h('button', {
        class: ['vo-mic', p.class],
        qa: p.qa || 'voice.mic',
        attrs: { type: 'button', 'aria-pressed': 'false', 'aria-label': label(false) },
        on: { click: function (e) { if (typeof p.onClick === 'function') p.onClick(e); } }
      }, h('span', { class: 'vo-mic__halo', attrs: { 'aria-hidden': 'true' } }), h('span', { class: 'vo-mic__disc' }, A.voUi.micSvg()));
      btn.voUpdate = function (np) {
        var on = !!np.listening;
        btn.classList.toggle('is-listening', on);
        btn.classList.toggle('is-busy', !!np.busy);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.setAttribute('aria-label', label(on));
      };
      btn.voUpdate(p);
      return btn;
    },
    kit: {
      group: 'Voice',
      title: 'Mic button',
      proposal: false,
      notes: 'The round microphone button of the voice command panel (Figma 124 px circle). Listening: the halo pulses once every 1.4 s.',
      examples: [
        { label: 'Ready', props: { listening: false } },
        { label: 'Listening (halo pulses)', props: { listening: true } }
      ],
      states: [{ name: 'busy', props: { busy: true } }]
    }
  });
})(window.AION);
